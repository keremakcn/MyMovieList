package com.moviewatchlist;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import java.util.Locale;

/** Stores device FCM token locally and renders Android push notifications cleanly. */
public final class PushTokenStore {
    public static final String CHANNEL_REPLIES = "mml_replies";
    public static final String CHANNEL_FOLLOWING = "mml_following";
    public static final String CHANNEL_MESSAGES = "mml_messages";
    public static final String EXTRA_ROUTE = "mml_route";
    private static final String PREFS = "mml_push_prefs";
    private static final String KEY_TOKEN = "fcm_token";

    private PushTokenStore() {}

    public static void ensureChannels(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        String code = Locale.getDefault().getLanguage().toLowerCase(Locale.ROOT);
        String repliesTitle, repliesDesc, followTitle, followDesc, dmTitle, dmDesc;
        switch (code) {
            case "tr":
                repliesTitle = "Gönderi Yanıtları";
                repliesDesc = "Gönderilerine ve film yorumlarına gelen yanıtlar";
                followTitle = "Takip Edilenler";
                followDesc = "Bildirim zilini açtığın kişilerin yeni paylaşımları";
                dmTitle = "Direkt Mesajlar";
                dmDesc = "Arkadaşlarından gelen özel mesajlar ve film önerileri";
                break;
            case "es":
                repliesTitle = "Respuestas";
                repliesDesc = "Respuestas a tus publicaciones y reseñas";
                followTitle = "Siguiendo";
                followDesc = "Nuevas publicaciones de personas con alertas activas";
                dmTitle = "Mensajes directos";
                dmDesc = "Mensajes privados y recomendaciones de amigos";
                break;
            case "de":
                repliesTitle = "Antworten";
                repliesDesc = "Antworten auf deine Beiträge und Filmkritiken";
                followTitle = "Gefolgt";
                followDesc = "Neue Beiträge von Personen mit aktivierter Glocke";
                dmTitle = "Direktnachrichten";
                dmDesc = "Private Nachrichten und Filmempfehlungen von Freunden";
                break;
            case "pt":
                repliesTitle = "Respostas";
                repliesDesc = "Respostas às suas publicações e resenhas";
                followTitle = "Seguindo";
                followDesc = "Novas publicações de pessoas com alertas ativados";
                dmTitle = "Mensagens diretas";
                dmDesc = "Mensagens privadas e recomendações de amigos";
                break;
            case "fr":
                repliesTitle = "Réponses";
                repliesDesc = "Réponses à vos publications et critiques";
                followTitle = "Abonnements";
                followDesc = "Nouvelles publications des personnes suivies avec alertes";
                dmTitle = "Messages privés";
                dmDesc = "Messages privés et recommandations d’amis";
                break;
            case "it":
                repliesTitle = "Risposte";
                repliesDesc = "Risposte ai tuoi post e recensioni";
                followTitle = "Seguiti";
                followDesc = "Nuovi post dalle persone con avvisi attivi";
                dmTitle = "Messaggi diretti";
                dmDesc = "Messaggi privati e consigli di film dagli amici";
                break;
            case "sv":
                repliesTitle = "Svar";
                repliesDesc = "Svar på dina inlägg och filmrecensioner";
                followTitle = "Följer";
                followDesc = "Nya inlägg från personer med aviseringar på";
                dmTitle = "Direktmeddelanden";
                dmDesc = "Privata meddelanden och filmtips från vänner";
                break;
            default:
                repliesTitle = "Post Replies";
                repliesDesc = "Replies to your feed posts and movie reviews";
                followTitle = "Following";
                followDesc = "New posts and reviews from people with bell alerts enabled";
                dmTitle = "Direct Messages";
                dmDesc = "Private messages and film recommendations from friends";
                break;
        }
        NotificationChannel replies = new NotificationChannel(
            CHANNEL_REPLIES,
            repliesTitle,
            NotificationManager.IMPORTANCE_HIGH
        );
        replies.setDescription(repliesDesc);
        NotificationChannel following = new NotificationChannel(
            CHANNEL_FOLLOWING,
            followTitle,
            NotificationManager.IMPORTANCE_DEFAULT
        );
        following.setDescription(followDesc);
        NotificationChannel messages = new NotificationChannel(
            CHANNEL_MESSAGES,
            dmTitle,
            NotificationManager.IMPORTANCE_HIGH
        );
        messages.setDescription(dmDesc);
        nm.createNotificationChannel(replies);
        nm.createNotificationChannel(following);
        nm.createNotificationChannel(messages);
    }

    public static boolean hasPermission(Context ctx) {
        if (Build.VERSION.SDK_INT < 33) return true;
        return ctx.checkSelfPermission("android.permission.POST_NOTIFICATIONS")
            == PackageManager.PERMISSION_GRANTED;
    }

    public static void saveToken(Context ctx, String token) {
        if (ctx == null || token == null) return;
        String clean = token.trim();
        if (clean.length() < 20) return;
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        sp.edit().putString(KEY_TOKEN, clean).apply();
        MainActivity.onPushTokenUpdated(clean);
    }

    public static String getToken(Context ctx) {
        if (ctx == null) return "";
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        return sp.getString(KEY_TOKEN, "");
    }

    public static void showNotification(Context ctx, String channelId, String title, String body, String route) {
        if (ctx == null || !hasPermission(ctx)) return;
        ensureChannels(ctx);
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;

        String safeRoute = (route != null && route.startsWith("/") && !route.startsWith("//"))
            ? route
            : "/feed";
        Intent tapIntent = new Intent(ctx, MainActivity.class);
        tapIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        tapIntent.putExtra(EXTRA_ROUTE, safeRoute);

        int reqCode = (int) (System.currentTimeMillis() & 0x7fffffff);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT
            | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getActivity(ctx, reqCode, tapIntent, flags);

        String ch = CHANNEL_MESSAGES.equals(channelId)
            ? CHANNEL_MESSAGES
            : CHANNEL_REPLIES.equals(channelId)
                ? CHANNEL_REPLIES
                : CHANNEL_FOLLOWING;
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(ctx, ch)
            : new Notification.Builder(ctx);
        builder
            .setSmallIcon(ctx.getApplicationInfo().icon)
            .setContentTitle(title != null && !title.isEmpty() ? title : "MyMovieList")
            .setContentText(body != null ? body : "")
            .setAutoCancel(true)
            .setContentIntent(pi);
        if (body != null && body.length() > 48) {
            builder.setStyle(new Notification.BigTextStyle().bigText(body));
        }
        nm.notify(reqCode, builder.build());
        MainActivity.onPushReceived();
    }
}
