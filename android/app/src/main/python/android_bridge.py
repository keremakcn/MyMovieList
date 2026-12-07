"""Run the shared library entirely on-device, behind a per-process local token."""

import json
from pathlib import Path
import re
import secrets
import threading

_lock = threading.Lock()
_app = None
_server = None
_connection = None


def create_android_app(data_directory, token):
    from flask import abort, redirect, request
    from app import create_app

    folder = Path(data_directory) / "library"
    app = create_app({
        "DATA_DIR": str(folder),
        "DATABASE": str(folder / "movies.db"),
        "SESSION_COOKIE_NAME": "movie_watchlist_android",
        "ANDROID_APP": True,
    })

    @app.before_request
    def require_native_session():
        if request.endpoint in ("native_bootstrap", "accounts.google_callback"):
            return None
        if not secrets.compare_digest(request.cookies.get("native_access", "").encode("utf-8"), token.encode("ascii")):
            abort(403)

    @app.get("/_native/start")
    def native_bootstrap():
        if not secrets.compare_digest(request.headers.get("X-Native-Token", "").encode("utf-8"), token.encode("ascii")):
            abort(403)
        response = redirect("/")
        response.set_cookie("native_access", token, httponly=True, samesite="Strict")
        return response

    return app


def start(data_directory):
    global _app, _server, _connection
    from waitress import create_server

    with _lock:
        if _server is None:
            token = secrets.token_urlsafe(32)
            app = create_android_app(data_directory, token)
            _app = app
            _server = create_server(app, host="127.0.0.1", port=0, threads=4)
            threading.Thread(target=_server.run, daemon=True, name="library-http").start()
            _connection = {"url": f"http://127.0.0.1:{_server.effective_port}", "token": token}
        return json.dumps(_connection)


def _bridge_translate(lang, message):
    try:
        from i18n import get_translations, normalize_language
        code = normalize_language(lang)
        return get_translations(code).get(message, message)
    except ImportError:
        return message


def sign_in(email_raw, password_raw, lang="en"):
    """Authenticate from the native Android sign-in dialog without touching WebView autofill."""
    def translate(message):
        return _bridge_translate(lang, message)

    app = _app
    if app is None:
        return json.dumps({
            "ok": False,
            "error": translate("The app is still starting. Please try again."),
        })
    address = (email_raw or "").strip()
    secret = password_raw or ""
    if len(address) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", address):
        return json.dumps({"ok": False, "error": translate("Enter a valid email address.")})
    if not 8 <= len(secret) <= 512:
        return json.dumps({"ok": False, "error": translate("Use a password of 8–512 characters.")})
    from cloud_client import CloudError

    cloud = app.extensions["cloud"]
    if not cloud.ready or not cloud.client:
        return json.dumps({
            "ok": False,
            "error": translate("Cloud accounts are being prepared. You can keep using your local library."),
        })
    try:
        cloud.client.health()
        cloud.accept_session(cloud.client.sign_in(address, secret))
        cloud.wake.set()
        return json.dumps({"ok": True})
    except (CloudError, ValueError) as error:
        return json.dumps({"ok": False, "error": translate(str(error))})
    except OSError:
        return json.dumps({
            "ok": False,
            "error": translate("Could not protect the account session. Your library is unchanged."),
        })


def complete_google_callback(key_raw, code_raw, error_raw="", lang="en"):
    """Finish an Android deep-link Google OAuth callback directly inside the app process."""
    fail_msg = _bridge_translate(lang, "Google sign-in did not finish. Please try again.")
    app = _app
    if app is None:
        return json.dumps({"ok": False, "error": fail_msg})
    key = (key_raw or "").strip()
    code = (code_raw or "").strip()
    err = (error_raw or "").strip()
    if err or not re.fullmatch(r"[A-Za-z0-9_-]{16,128}", key) or not re.fullmatch(r"[A-Za-z0-9_.-]{1,4096}", code):
        return json.dumps({"ok": False, "error": fail_msg})
    from cloud_client import CloudError

    cloud = app.extensions["cloud"]
    flows = app.extensions.get("auth_flows")
    if not cloud.ready or not cloud.client or flows is None:
        return json.dumps({"ok": False, "error": fail_msg})
    try:
        with flows.use(key, cloud.scope(), "google", "code") as step:
            if "result" in step:
                raise ValueError("Callback already used.")
            verifier = step["verifier"]
            scope = step["scope"]
            step["result"] = code
        value = cloud.client.exchange_google_code(code, verifier)
        with cloud.lock:
            if cloud.epoch != scope:
                raise ValueError("Session changed during sign-in.")
            cloud.accept_session(value)
        flows.discard(key)
        active_lib = cloud.active()
        username_checker = getattr(cloud.client, "username_status", None)
        if callable(username_checker):
            try:
                handle = username_checker(value["access_token"])
                active_lib.username.receive(handle)
            except (CloudError, ValueError, TypeError):
                pass
        has_username = bool(active_lib.username.view().get("username"))
        has_display_name = bool((active_lib.profile.snapshot()["profile"].get("display_name") or "").strip())
        next_url = "/account?flow=google-setup" if (not has_username or not has_display_name) else "/account"
        cloud.wake.set()
        return json.dumps({"ok": True, "next": next_url})
    except (CloudError, ValueError, OSError):
        try:
            flows.discard(key)
        except Exception:
            pass
        return json.dumps({"ok": False, "error": fail_msg})
