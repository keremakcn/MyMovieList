package com.moviewatchlist;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.view.autofill.AutofillManager;
import android.view.inputmethod.EditorInfo;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import com.chaquo.python.Python;
import com.chaquo.python.android.AndroidPlatform;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.util.Collections;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Native lifecycle and navigation around the shared, on-device film library. */
public class MainActivity extends Activity {
    private static final ExecutorService STARTUP = Executors.newSingleThreadExecutor();
    private static final ExecutorService AUTH_EXEC = Executors.newSingleThreadExecutor();
    private static final int FILE_CHOOSER_REQUEST = 4011;
    private static final int NOTIF_PERM_REQUEST = 4012;
    private static volatile MainActivity activeInstance;
    private WebView web;
    private ValueCallback<Uri[]> filePathCallback;
    private FrameLayout root;
    private LinearLayout feedback;
    private Dialog signInDialog;
    private volatile String origin;
    private volatile Uri pendingAuthUri;
    private volatile String pendingPushRoute;
    private boolean destroyed;
    private boolean failedLoad;
    private int insetTopDp;
    private int insetRightDp;
    private int insetBottomDp;
    private int insetLeftDp;

    @SuppressWarnings("deprecation")
    private void configureEdgeToEdge() {
        Window win = getWindow();
        if (win == null) return;
        win.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        win.setStatusBarColor(Color.TRANSPARENT);
        win.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = win.getAttributes();
            lp.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            win.setAttributes(lp);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            win.setStatusBarContrastEnforced(false);
            win.setNavigationBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            win.setDecorFitsSystemWindows(false);
            WindowInsetsController ctrl = win.getInsetsController();
            if (ctrl != null) {
                ctrl.setSystemBarsAppearance(
                    0,
                    WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                );
            }
        } else {
            View decor = win.getDecorView();
            decor.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            );
        }
    }

    private void pushSafeAreaInsetsToWeb() {
        if (destroyed || web == null) return;
        String currentUrl = web.getUrl();
        if (currentUrl == null || !currentUrl.startsWith("http://127.0.0.1:")) return;
        String js = String.format(
            Locale.US,
            "if(document.documentElement){var s=document.documentElement.style;"
                + "s.setProperty('--native-safe-top','%dpx');"
                + "s.setProperty('--native-safe-right','%dpx');"
                + "s.setProperty('--native-safe-bottom','%dpx');"
                + "s.setProperty('--native-safe-left','%dpx');}",
            insetTopDp, insetRightDp, insetBottomDp, insetLeftDp
        );
        web.evaluateJavascript(js, null);
    }

    private void pushNotificationStateToWeb() {
        if (destroyed || web == null) return;
        String currentUrl = web.getUrl();
        if (currentUrl == null || !currentUrl.startsWith("http://127.0.0.1:")) return;
        boolean granted = PushTokenStore.hasPermission(this);
        String token = PushTokenStore.getToken(this);
        String quotedToken = JSONObject.quote(token != null ? token : "");
        String js = "(function(){"
            + "var g=" + (granted ? "true" : "false") + ",t=" + quotedToken + ";"
            + "window.MMLNativePush={hasPermission:function(){return g;},getToken:function(){return t;},"
            + "requestPermission:function(){location.assign('/_native/push-permission');}};"
            + "if(t){window.dispatchEvent(new CustomEvent('mml-push-token',{detail:{token:t}}));}"
            + "})();";
        web.evaluateJavascript(js, null);
    }

    private void fetchFcmTokenIfAvailable() {
        try {
            Class<?> fmCls = Class.forName("com.google.firebase.messaging.FirebaseMessaging");
            Object inst = fmCls.getMethod("getInstance").invoke(null);
            Object task = fmCls.getMethod("getToken").invoke(inst);
            if (task != null) {
                Class<?> listenerCls = Class.forName("com.google.android.gms.tasks.OnSuccessListener");
                Object proxy = java.lang.reflect.Proxy.newProxyInstance(
                    listenerCls.getClassLoader(),
                    new Class<?>[] { listenerCls },
                    (p, m, args) -> {
                        if ("onSuccess".equals(m.getName()) && args != null && args.length == 1 && args[0] instanceof String) {
                            PushTokenStore.saveToken(getApplicationContext(), (String) args[0]);
                        }
                        return null;
                    }
                );
                task.getClass().getMethod("addOnSuccessListener", listenerCls).invoke(task, proxy);
            }
        } catch (Throwable ignored) {
            // Firebase Messaging is optional until android/app/google-services.json is provided.
        }
    }

    static void onPushTokenUpdated(String token) {
        MainActivity act = activeInstance;
        if (act != null && !act.destroyed && !act.isFinishing()) {
            act.runOnUiThread(act::pushNotificationStateToWeb);
        }
    }

    static void onPushReceived() {
        MainActivity act = activeInstance;
        if (act != null && !act.destroyed && !act.isFinishing()) {
            act.runOnUiThread(() -> {
                if (act.web != null && act.web.getUrl() != null && act.web.getUrl().startsWith("http://127.0.0.1:")) {
                    act.web.evaluateJavascript("window.dispatchEvent(new Event('mml-push-received'));", null);
                }
            });
        }
    }

    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33 && !PushTokenStore.hasPermission(this)) {
            requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, NOTIF_PERM_REQUEST);
        } else {
            fetchFcmTokenIfAvailable();
            pushNotificationStateToWeb();
        }
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == NOTIF_PERM_REQUEST) {
            if (PushTokenStore.hasPermission(this)) {
                fetchFcmTokenIfAvailable();
            }
            pushNotificationStateToWeb();
        }
    }

    private String extractPushRoute(Intent intent) {
        if (intent == null) return null;
        String route = intent.getStringExtra(PushTokenStore.EXTRA_ROUTE);
        if (route == null) route = intent.getStringExtra("route");
        if (route != null && route.startsWith("/") && !route.startsWith("//") && route.length() <= 160) {
            return route;
        }
        return null;
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        activeInstance = this;
        PushTokenStore.ensureChannels(this);
        fetchFcmTokenIfAvailable();
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(9, 10, 17));
        setContentView(root);
        configureEdgeToEdge();
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            float density = Math.max(1f, getResources().getDisplayMetrics().density);
            int safeTopPx;
            int safeRightPx;
            int safeBottomPx;
            int safeLeftPx;
            int imeBottomPx;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Insets bars = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()
                );
                Insets ime = insets.getInsets(WindowInsets.Type.ime());
                safeTopPx = bars.top;
                safeRightPx = bars.right;
                safeBottomPx = bars.bottom;
                safeLeftPx = bars.left;
                imeBottomPx = ime.bottom;
            } else {
                safeTopPx = insets.getSystemWindowInsetTop();
                safeRightPx = insets.getSystemWindowInsetRight();
                safeBottomPx = insets.getSystemWindowInsetBottom();
                safeLeftPx = insets.getSystemWindowInsetLeft();
                // On API < 30, large bottom inset indicates the soft keyboard is open.
                imeBottomPx = safeBottomPx > dp(120) ? safeBottomPx : 0;
            }
            // Keep WebView full-bleed behind status bar, nav bar, and landscape camera cutout;
            // only lift bottom above the soft keyboard when IME is open.
            view.setPadding(0, 0, 0, imeBottomPx);
            insetTopDp = Math.round(safeTopPx / density);
            insetRightDp = Math.round(safeRightPx / density);
            insetBottomDp = imeBottomPx > 0 ? 0 : Math.round(safeBottomPx / density);
            insetLeftDp = Math.round(safeLeftPx / density);
            pushSafeAreaInsetsToWeb();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                return WindowInsets.CONSUMED;
            }
            return insets.consumeSystemWindowInsets();
        });
        configureWebView();
        pendingAuthUri = extractAuthCallbackUri(getIntent());
        pendingPushRoute = extractPushRoute(getIntent());
        showFeedback("Opening your library…", false);
        startLibrary();
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::navigateBack);
        }
    }

    @Override public void onConfigurationChanged(android.content.res.Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (root != null) root.requestApplyInsets();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        Uri authUri = extractAuthCallbackUri(intent);
        if (authUri != null) {
            if (origin != null) {
                completeGoogleAuthCallback(authUri);
            } else {
                pendingAuthUri = authUri;
            }
        }
        String pushRoute = extractPushRoute(intent);
        if (pushRoute != null) {
            if (origin != null && web != null) {
                web.loadUrl(origin + pushRoute);
            } else {
                pendingPushRoute = pushRoute;
            }
        }
    }

    private Uri extractAuthCallbackUri(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return null;
        Uri uri = intent.getData();
        if (uri == null) return null;
        String scheme = uri.getScheme();
        String host = uri.getHost();
        String path = uri.getPath();
        if (path == null) return null;
        if ("cloud.myshelf.mymovielist".equals(scheme) && "auth".equals(host) && path.startsWith("/google/callback/")) {
            return uri;
        }
        if ("https".equals(scheme) && "myshelf.cloud".equals(host) && path.startsWith("/auth/app-callback/")) {
            return uri;
        }
        return null;
    }

    private void completeGoogleAuthCallback(Uri uri) {
        String path = uri.getPath();
        if (path == null) return;
        String prefix = path.startsWith("/google/callback/") ? "/google/callback/" : "/auth/app-callback/";
        String key = path.substring(prefix.length());
        String code = uri.getQueryParameter("code");
        String err = uri.getQueryParameter("error");
        String langCode = normalizeUiLang(Locale.getDefault().getLanguage());
        showFeedback(uiText(langCode, "google_completing"), false);
        AUTH_EXEC.execute(() -> {
            boolean ok = false;
            String nextPath = "/account";
            String errorMsg = uiText(langCode, "google_failed");
            try {
                String raw = Python.getInstance().getModule("android_bridge")
                    .callAttr(
                        "complete_google_callback",
                        key,
                        code != null ? code : "",
                        err != null ? err : "",
                        langCode
                    ).toString();
                JSONObject res = new JSONObject(raw);
                ok = res.optBoolean("ok", false);
                if (ok) {
                    String candidate = res.optString("next", "/account");
                    if (candidate.startsWith("/") && !candidate.startsWith("//")) nextPath = candidate;
                } else if (res.has("error")) {
                    errorMsg = res.optString("error", errorMsg);
                }
            } catch (Exception ex) {
                android.util.Log.e("MovieWatchlist", "Google callback failed", ex);
            }
            final boolean success = ok;
            final String destination = nextPath;
            final String failure = errorMsg;
            runOnUiThread(() -> {
                if (destroyed || isFinishing()) return;
                if (success) {
                    if (web != null && origin != null) web.loadUrl(origin + destination);
                } else {
                    hideFeedback();
                    Toast.makeText(MainActivity.this, failure, Toast.LENGTH_LONG).show();
                    if (web != null && origin != null) web.loadUrl(origin + "/account?flow=signin");
                }
            });
        });
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(9, 10, 17));
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        // Prevent Google Password Manager from associating credentials with 127.0.0.1.
        // Native sign-in uses Android views bound to myshelf.cloud via Digital Asset Links.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        }
        // Prevent Android WebView from starting native link/image drags or callouts on long-press,
        // while keeping native paste/select-all inside text inputs and textareas.
        web.setHapticFeedbackEnabled(false);
        web.setOnLongClickListener(v -> {
            WebView.HitTestResult hit = web.getHitTestResult();
            return hit == null || hit.getType() != WebView.HitTestResult.EDIT_TEXT_TYPE;
        });
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        if (Build.VERSION.SDK_INT >= 26) settings.setSafeBrowsingEnabled(true);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        // No JavaScript-to-native bridge is exposed to page content.
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                failedLoad = false;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isLocal(uri)) {
                    if ("/_native/signin".equals(uri.getPath())) {
                        String lang = uri.getQueryParameter("lang");
                        showNativeSignInDialog(normalizeUiLang(lang));
                        return true;
                    }
                    if ("/_native/push-permission".equals(uri.getPath())) {
                        requestNotificationPermissionIfNeeded();
                        return true;
                    }
                    return false;
                }
                if (request.isForMainFrame() && "https".equals(uri.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                    catch (ActivityNotFoundException e) {
                        Toast.makeText(MainActivity.this, "No browser is available to open this link.", Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isLocal(uri) || isAllowedRemoteMedia(uri)) return null;
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (!failedLoad && origin != null && url.startsWith(origin + "/") && !url.contains("/_native/start")) {
                    pushSafeAreaInsetsToWeb();
                    pushNotificationStateToWeb();
                    hideFeedback();
                    // Bootstrap must not become a Back destination: it requires a native-only header.
                    if (view.getTag() == null) { view.clearHistory(); view.setTag(Boolean.TRUE); }
                    Uri queuedAuth = pendingAuthUri;
                    if (queuedAuth != null) {
                        pendingAuthUri = null;
                        completeGoogleAuthCallback(queuedAuth);
                    } else if (pendingPushRoute != null) {
                        String dest = pendingPushRoute;
                        pendingPushRoute = null;
                        view.loadUrl(origin + dest);
                    }
                }
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    failedLoad = true;
                    showFeedback("Your library could not be opened. Please try again.", true);
                }
            }
            @Override public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                root.removeView(web);
                web.destroy();
                configureWebView();
                showFeedback("The screen was closed by Android. Tap Retry to reopen your library.", true);
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(
                WebView view,
                ValueCallback<Uri[]> callback,
                FileChooserParams params
            ) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                    filePathCallback = null;
                }
                filePathCallback = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[] {
                    "application/zip",
                    "application/x-zip-compressed",
                    "text/csv",
                    "text/comma-separated-values",
                    "application/csv",
                    "application/vnd.ms-excel",
                    "application/json",
                    "text/plain"
                });
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try {
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                    return true;
                } catch (ActivityNotFoundException e) {
                    filePathCallback = null;
                    callback.onReceiveValue(null);
                    String langCode = normalizeUiLang(Locale.getDefault().getLanguage());
                    Toast.makeText(
                        MainActivity.this,
                        uiText(langCode, "file_chooser_error"),
                        Toast.LENGTH_SHORT
                    ).show();
                    return false;
                }
            }
        });
        root.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
    }

    private boolean isLocal(Uri uri) {
        if (origin == null) return false;
        Uri base = Uri.parse(origin);
        return "http".equals(uri.getScheme()) && "127.0.0.1".equals(uri.getHost())
            && uri.getPort() == base.getPort() && uri.getUserInfo() == null;
    }

    private boolean isAllowedRemoteMedia(Uri uri) {
        if (!"https".equals(uri.getScheme()) || uri.getUserInfo() != null) return false;
        String host = uri.getHost();
        if (host == null) return false;
        if ("image.tmdb.org".equals(host) || "i.giphy.com".equals(host) || "static.klipy.com".equals(host)) return true;
        return host.matches("^media[0-9]?\\.giphy\\.com$");
    }

    private void startLibrary() {
        showFeedback("Opening your library…", false);
        STARTUP.execute(() -> {
            try {
                if (!Python.isStarted()) Python.start(new AndroidPlatform(getApplicationContext()));
                JSONObject connection = new JSONObject(Python.getInstance().getModule("android_bridge")
                    .callAttr("start", getFilesDir().getAbsolutePath()).toString());
                String url = connection.getString("url");
                String token = connection.getString("token");
                runOnUiThread(() -> {
                    if (destroyed) return;
                    origin = url;
                    web.setTag(null);
                    web.loadUrl(origin + "/_native/start", Collections.singletonMap("X-Native-Token", token));
                });
            } catch (Exception error) {
                android.util.Log.e("MovieWatchlist", "Library startup failed", error);
                runOnUiThread(() -> {
                    if (!destroyed) showFeedback("Your library could not be opened. Please try again.", true);
                });
            }
        });
    }

    private void showFeedback(String message, boolean retry) {
        hideFeedback();
        feedback = new LinearLayout(this);
        feedback.setOrientation(LinearLayout.VERTICAL);
        feedback.setGravity(Gravity.CENTER);
        feedback.setPadding(32, 32, 32, 32);
        feedback.setBackgroundColor(Color.rgb(16, 17, 22));
        TextView text = new TextView(this);
        text.setText(message);
        text.setTextColor(Color.rgb(244, 241, 236));
        text.setTextSize(18);
        text.setGravity(Gravity.CENTER);
        text.setPadding(0, 24, 0, 24);
        feedback.addView(text);
        if (retry) {
            Button button = new Button(this);
            button.setText(R.string.retry);
            button.setOnClickListener(v -> startLibrary());
            feedback.addView(button);
        } else feedback.addView(new ProgressBar(this));
        root.addView(feedback, new FrameLayout.LayoutParams(-1, -1));
    }

    private void hideFeedback() {
        if (feedback != null) { root.removeView(feedback); feedback = null; }
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }

    private GradientDrawable roundedBox(int fillColor, int strokeColor, int radiusDp) {
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(fillColor);
        bg.setCornerRadius(dp(radiusDp));
        if (strokeColor != 0) bg.setStroke(dp(1), strokeColor);
        return bg;
    }

    private static String normalizeUiLang(String raw) {
        String s = raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
        if (s.length() >= 2) s = s.substring(0, 2);
        switch (s) {
            case "tr": case "es": case "de": case "pt": case "fr": case "it": case "sv":
                return s;
            default:
                return "en";
        }
    }

    private static String uiText(String lang, String key) {
        String l = normalizeUiLang(lang);
        switch (key) {
            case "google_completing":
                switch (l) {
                    case "tr": return "Google girişi tamamlanıyor…";
                    case "es": return "Completando inicio de sesión con Google…";
                    case "de": return "Google-Anmeldung wird abgeschlossen…";
                    case "pt": return "Concluindo login com Google…";
                    case "fr": return "Finalisation de la connexion Google…";
                    case "it": return "Completamento accesso Google…";
                    case "sv": return "Slutför Google-inloggning…";
                    default: return "Completing Google sign-in…";
                }
            case "google_failed":
                switch (l) {
                    case "tr": return "Google ile giriş tamamlanamadı. Lütfen tekrar dene.";
                    case "es": return "No se pudo completar el inicio con Google. Inténtalo de nuevo.";
                    case "de": return "Google-Anmeldung fehlgeschlagen. Bitte versuche es erneut.";
                    case "pt": return "O login com Google não foi concluído. Tente novamente.";
                    case "fr": return "La connexion Google a échoué. Veuillez réessayer.";
                    case "it": return "Accesso Google non completato. Riprova.";
                    case "sv": return "Google-inloggningen misslyckades. Försök igen.";
                    default: return "Google sign-in did not finish. Please try again.";
                }
            case "file_chooser_error":
                switch (l) {
                    case "tr": return "Dosya seçici açılamadı.";
                    case "es": return "No se pudo abrir el selector de archivos.";
                    case "de": return "Dateiauswahl konnte nicht geöffnet werden.";
                    case "pt": return "Não foi possível abrir o seletor de arquivos.";
                    case "fr": return "Impossible d’ouvrir le sélecteur de fichiers.";
                    case "it": return "Impossibile aprire il selettore file.";
                    case "sv": return "Kunde inte öppna filväljaren.";
                    default: return "Could not open file chooser.";
                }
            case "welcome_back":
                switch (l) {
                    case "tr": return "Tekrar hoş geldin";
                    case "es": return "Bienvenido de nuevo";
                    case "de": return "Willkommen zurück";
                    case "pt": return "Bem-vindo de volta";
                    case "fr": return "Bon retour";
                    case "it": return "Bentornato";
                    case "sv": return "Välkommen tillbaka";
                    default: return "Welcome back";
                }
            case "signin_sub":
                switch (l) {
                    case "tr": return "MyMovieList hesabınla giriş yap. Kayıtlı myshelf.cloud şifrenle otomatik doldurabilirsin.";
                    case "es": return "Inicia sesión en tu cuenta MyMovieList. Las contraseñas guardadas de myshelf.cloud se completan automáticamente.";
                    case "de": return "Melde dich bei deinem MyMovieList-Konto an. Gespeicherte myshelf.cloud-Passwörter werden automatisch ausgefüllt.";
                    case "pt": return "Entre na sua conta MyMovieList. Senhas salvas de myshelf.cloud são preenchidas automaticamente.";
                    case "fr": return "Connectez-vous à votre compte MyMovieList. Vos mots de passe myshelf.cloud enregistrés se remplissent automatiquement.";
                    case "it": return "Accedi al tuo account MyMovieList. Le password salvate di myshelf.cloud si compilano automaticamente.";
                    case "sv": return "Logga in på ditt MyMovieList-konto. Sparade myshelf.cloud-lösenord fylls i automatiskt.";
                    default: return "Sign in to your MyMovieList account. Saved myshelf.cloud passwords autofill automatically.";
                }
            case "email":
                switch (l) {
                    case "tr": return "E-posta adresi";
                    case "es": return "Correo electrónico";
                    case "de": return "E-Mail-Adresse";
                    case "pt": return "Endereço de e-mail";
                    case "fr": return "Adresse e-mail";
                    case "it": return "Indirizzo email";
                    case "sv": return "E-postadress";
                    default: return "Email address";
                }
            case "password":
                switch (l) {
                    case "tr": return "Şifre";
                    case "es": return "Contraseña";
                    case "de": return "Passwort";
                    case "pt": return "Senha";
                    case "fr": return "Mot de passe";
                    case "it": return "Password";
                    case "sv": return "Lösenord";
                    default: return "Password";
                }
            case "show":
                switch (l) {
                    case "tr": return "Göster";
                    case "es": return "Mostrar";
                    case "de": return "Anzeigen";
                    case "pt": return "Mostrar";
                    case "fr": return "Afficher";
                    case "it": return "Mostra";
                    case "sv": return "Visa";
                    default: return "Show";
                }
            case "hide":
                switch (l) {
                    case "tr": return "Gizle";
                    case "es": return "Ocultar";
                    case "de": return "Verbergen";
                    case "pt": return "Ocultar";
                    case "fr": return "Masquer";
                    case "it": return "Nascondi";
                    case "sv": return "Dölj";
                    default: return "Hide";
                }
            case "signin":
                switch (l) {
                    case "tr": return "Giriş yap";
                    case "es": return "Iniciar sesión";
                    case "de": return "Anmelden";
                    case "pt": return "Entrar";
                    case "fr": return "Se connecter";
                    case "it": return "Accedi";
                    case "sv": return "Logga in";
                    default: return "Sign in";
                }
            case "signing_in":
                switch (l) {
                    case "tr": return "Giriş yapılıyor…";
                    case "es": return "Iniciando sesión…";
                    case "de": return "Anmeldung läuft…";
                    case "pt": return "Entrando…";
                    case "fr": return "Connexion…";
                    case "it": return "Accesso in corso…";
                    case "sv": return "Loggar in…";
                    default: return "Signing in…";
                }
            case "cancel":
                switch (l) {
                    case "tr": return "İptal";
                    case "es": return "Cancelar";
                    case "de": return "Abbrechen";
                    case "pt": return "Cancelar";
                    case "fr": return "Annuler";
                    case "it": return "Annulla";
                    case "sv": return "Avbryt";
                    default: return "Cancel";
                }
            case "signin_failed":
                switch (l) {
                    case "tr": return "Giriş yapılamadı. Tekrar dene.";
                    case "es": return "No se pudo iniciar sesión. Inténtalo de nuevo.";
                    case "de": return "Anmeldung fehlgeschlagen. Bitte versuche es erneut.";
                    case "pt": return "Não foi possível entrar. Tente novamente.";
                    case "fr": return "Connexion impossible. Veuillez réessayer.";
                    case "it": return "Accesso non riuscito. Riprova.";
                    case "sv": return "Kunde inte logga in. Försök igen.";
                    default: return "Could not sign in. Please try again.";
                }
            default:
                return key;
        }
    }

    private void showNativeSignInDialog(String langCode) {
        final String lang = normalizeUiLang(langCode);
        if (destroyed || isFinishing()) return;
        if (signInDialog != null && signInDialog.isShowing()) return;

        Dialog dialog = new Dialog(this);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        dialog.setCanceledOnTouchOutside(true);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(22), dp(24), dp(22), dp(20));
        card.setBackground(roundedBox(Color.rgb(20, 21, 36), Color.argb(95, 196, 177, 255), 22));

        TextView kicker = new TextView(this);
        kicker.setText("MYMOVIELIST · MYSHELF.CLOUD");
        kicker.setTextColor(Color.rgb(235, 208, 150));
        kicker.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        kicker.setTypeface(Typeface.DEFAULT_BOLD);
        kicker.setLetterSpacing(0.12f);
        card.addView(kicker);

        TextView title = new TextView(this);
        title.setText(uiText(lang, "welcome_back"));
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        title.setTypeface(Typeface.SERIF);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(-1, -2);
        titleLp.topMargin = dp(4);
        card.addView(title, titleLp);

        TextView sub = new TextView(this);
        sub.setText(uiText(lang, "signin_sub"));
        sub.setTextColor(Color.rgb(186, 182, 208));
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(-1, -2);
        subLp.topMargin = dp(6);
        subLp.bottomMargin = dp(16);
        card.addView(sub, subLp);

        TextView emailLabel = new TextView(this);
        emailLabel.setText(uiText(lang, "email"));
        emailLabel.setTextColor(Color.rgb(228, 224, 245));
        emailLabel.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        card.addView(emailLabel);

        EditText emailInput = new EditText(this);
        emailInput.setId(View.generateViewId());
        emailInput.setHint("tr".equals(lang) ? "ornek@mail.com" : "you@example.com");
        emailInput.setHintTextColor(Color.rgb(122, 120, 146));
        emailInput.setTextColor(Color.WHITE);
        emailInput.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        emailInput.setSingleLine(true);
        emailInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        emailInput.setImeOptions(EditorInfo.IME_ACTION_NEXT);
        emailInput.setPadding(dp(14), dp(12), dp(14), dp(12));
        emailInput.setBackground(roundedBox(Color.rgb(12, 13, 22), Color.argb(70, 255, 255, 255), 12));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            emailInput.setAutofillHints(View.AUTOFILL_HINT_EMAIL_ADDRESS, View.AUTOFILL_HINT_USERNAME);
            emailInput.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_YES);
        }
        LinearLayout.LayoutParams emailLp = new LinearLayout.LayoutParams(-1, -2);
        emailLp.topMargin = dp(6);
        emailLp.bottomMargin = dp(14);
        card.addView(emailInput, emailLp);

        TextView passLabel = new TextView(this);
        passLabel.setText(uiText(lang, "password"));
        passLabel.setTextColor(Color.rgb(228, 224, 245));
        passLabel.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        card.addView(passLabel);

        LinearLayout passRow = new LinearLayout(this);
        passRow.setOrientation(LinearLayout.HORIZONTAL);
        passRow.setGravity(Gravity.CENTER_VERTICAL);
        passRow.setBackground(roundedBox(Color.rgb(12, 13, 22), Color.argb(70, 255, 255, 255), 12));

        EditText passInput = new EditText(this);
        passInput.setId(View.generateViewId());
        passInput.setHint("••••••••");
        passInput.setHintTextColor(Color.rgb(122, 120, 146));
        passInput.setTextColor(Color.WHITE);
        passInput.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        passInput.setSingleLine(true);
        passInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        passInput.setTypeface(Typeface.DEFAULT);
        passInput.setImeOptions(EditorInfo.IME_ACTION_DONE);
        passInput.setPadding(dp(14), dp(12), dp(8), dp(12));
        passInput.setBackground(null);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            passInput.setAutofillHints(View.AUTOFILL_HINT_PASSWORD);
            passInput.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_YES);
        }
        passRow.addView(passInput, new LinearLayout.LayoutParams(0, -2, 1f));

        Button toggleBtn = new Button(this);
        toggleBtn.setText(uiText(lang, "show"));
        toggleBtn.setAllCaps(false);
        toggleBtn.setTextColor(Color.rgb(186, 182, 208));
        toggleBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        toggleBtn.setBackground(null);
        toggleBtn.setMinWidth(0);
        toggleBtn.setMinimumWidth(0);
        toggleBtn.setPadding(dp(10), dp(10), dp(12), dp(10));
        final boolean[] visible = {false};
        toggleBtn.setOnClickListener(v -> {
            visible[0] = !visible[0];
            int cursor = passInput.getSelectionEnd();
            passInput.setInputType(visible[0]
                ? (InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD)
                : (InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD));
            passInput.setTypeface(Typeface.DEFAULT);
            if (cursor >= 0) passInput.setSelection(cursor);
            toggleBtn.setText(visible[0] ? uiText(lang, "hide") : uiText(lang, "show"));
        });
        passRow.addView(toggleBtn, new LinearLayout.LayoutParams(-2, -2));

        LinearLayout.LayoutParams passRowLp = new LinearLayout.LayoutParams(-1, -2);
        passRowLp.topMargin = dp(6);
        passRowLp.bottomMargin = dp(10);
        card.addView(passRow, passRowLp);

        TextView errorView = new TextView(this);
        errorView.setTextColor(Color.rgb(251, 113, 133));
        errorView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        errorView.setVisibility(View.GONE);
        LinearLayout.LayoutParams errLp = new LinearLayout.LayoutParams(-1, -2);
        errLp.bottomMargin = dp(10);
        card.addView(errorView, errLp);

        Button submitBtn = new Button(this);
        submitBtn.setText(uiText(lang, "signin"));
        submitBtn.setAllCaps(false);
        submitBtn.setTextColor(Color.rgb(14, 14, 24));
        submitBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        submitBtn.setTypeface(Typeface.DEFAULT_BOLD);
        submitBtn.setBackground(roundedBox(Color.rgb(196, 177, 255), Color.rgb(235, 208, 150), 14));
        submitBtn.setPadding(dp(16), dp(13), dp(16), dp(13));
        LinearLayout.LayoutParams subBtnLp = new LinearLayout.LayoutParams(-1, -2);
        subBtnLp.topMargin = dp(6);
        card.addView(submitBtn, subBtnLp);

        Button cancelBtn = new Button(this);
        cancelBtn.setText(uiText(lang, "cancel"));
        cancelBtn.setAllCaps(false);
        cancelBtn.setTextColor(Color.rgb(186, 182, 208));
        cancelBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        cancelBtn.setBackground(null);
        cancelBtn.setOnClickListener(v -> dialog.dismiss());
        LinearLayout.LayoutParams cancelLp = new LinearLayout.LayoutParams(-1, -2);
        cancelLp.topMargin = dp(4);
        card.addView(cancelBtn, cancelLp);

        final boolean[] inFlight = {false};
        Runnable doSignIn = () -> {
            if (inFlight[0]) return;
            inFlight[0] = true;
            String email = emailInput.getText().toString().trim();
            String password = passInput.getText().toString();
            errorView.setVisibility(View.GONE);
            submitBtn.setEnabled(false);
            submitBtn.setText(uiText(lang, "signing_in"));
            AUTH_EXEC.execute(() -> {
                boolean ok = false;
                String err = uiText(lang, "signin_failed");
                try {
                    String raw = Python.getInstance().getModule("android_bridge")
                        .callAttr("sign_in", email, password, lang).toString();
                    JSONObject res = new JSONObject(raw);
                    ok = res.optBoolean("ok", false);
                    if (!ok && res.has("error")) err = res.optString("error", err);
                } catch (Exception ex) {
                    android.util.Log.e("MovieWatchlist", "Native sign-in failed", ex);
                }
                final boolean success = ok;
                final String errorMsg = err;
                runOnUiThread(() -> {
                    if (destroyed || isFinishing()) return;
                    inFlight[0] = false;
                    if (success) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            AutofillManager afm = getSystemService(AutofillManager.class);
                            if (afm != null) afm.commit();
                        }
                        if (dialog.isShowing()) dialog.dismiss();
                        if (web != null && origin != null) web.loadUrl(origin + "/account");
                    } else {
                        errorView.setText(errorMsg);
                        errorView.setVisibility(View.VISIBLE);
                        submitBtn.setEnabled(true);
                        submitBtn.setText(uiText(lang, "signin"));
                    }
                });
            });
        };

        submitBtn.setOnClickListener(v -> doSignIn.run());
        passInput.setOnEditorActionListener((v, actionId, event) -> {
            if (actionId == EditorInfo.IME_ACTION_DONE) {
                doSignIn.run();
                return true;
            }
            return false;
        });

        dialog.setContentView(card);
        Window win = dialog.getWindow();
        if (win != null) {
            win.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            win.setLayout(Math.min(getResources().getDisplayMetrics().widthPixels - dp(32), dp(420)),
                WindowManager.LayoutParams.WRAP_CONTENT);
            win.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE);
        }
        dialog.setOnDismissListener(d -> { if (signInDialog == dialog) signInDialog = null; });
        signInDialog = dialog;
        dialog.show();
        emailInput.requestFocus();
    }

    @SuppressWarnings("deprecation")
    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != FILE_CHOOSER_REQUEST) return;
        ValueCallback<Uri[]> callback = filePathCallback;
        filePathCallback = null;
        if (callback == null) return;
        Uri[] results = null;
        if (resultCode == Activity.RESULT_OK && data != null) {
            Uri single = data.getData();
            if (single != null) {
                results = new Uri[] { single };
            } else {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    results = new Uri[clip.getItemCount()];
                    for (int i = 0; i < clip.getItemCount(); i++) {
                        results[i] = clip.getItemAt(i).getUri();
                    }
                }
            }
        }
        callback.onReceiveValue(results);
    }

    private void navigateBack() {
        if (web != null && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    // API 33+ uses the OnBackInvokedCallback registered in onCreate.
    // This fallback is required only for Android 7 through 12.
    @SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed() { navigateBack(); }
    @Override protected void onPause() { super.onPause(); if (web != null) web.onPause(); }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
    @Override protected void onDestroy() {
        destroyed = true;
        if (activeInstance == this) activeInstance = null;
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(null);
            filePathCallback = null;
        }
        if (signInDialog != null && signInDialog.isShowing()) signInDialog.dismiss();
        signInDialog = null;
        if (web != null) { root.removeView(web); web.destroy(); }
        super.onDestroy();
    }
}
