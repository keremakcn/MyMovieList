"""Follow system, per-user 3-level notification bell, notification center & FCM push token routes."""

import re
from uuid import UUID

from flask import Blueprint, jsonify, request

from account_username import normalize_username
from cloud_client import CloudError
from i18n import SUPPORTED_LANGUAGES

_NOTIFY_LEVELS = frozenset(("off", "in_app", "push"))
_TOKEN_RE = re.compile(r"^[^\s\x00-\x1f\x7f]{20,512}$")


def _error_response(error):
    if isinstance(error, CloudError):
        if error.kind == "community":
            code = str(error)
            status = (
                403
                if code in ("blocked_user", "forbidden")
                else 404
                if code == "not_found"
                else 422
            )
            return jsonify(error=code), status
        if error.kind == "auth":
            return jsonify(error="sign_in_required"), 401
        if error.kind == "setup":
            return jsonify(error="setup_required"), 503
        if error.kind == "limited":
            return jsonify(error="temporarily_limited"), 429
        return jsonify(error="cloud_unavailable"), 503
    return jsonify(error="invalid_request"), 400


def register_follows_and_notifications(app, cloud):
    bp = Blueprint("follows", __name__)

    def _optional_token():
        owner = cloud.current().owner
        if not owner:
            return None
        try:
            return cloud.token(owner)
        except Exception:
            return None

    def _require_token():
        owner = cloud.current().owner
        if not owner:
            return None
        return cloud.token(owner)

    def _json_body():
        data = request.get_json(silent=True)
        return data if isinstance(data, dict) else {}

    def _route_for_notification(item):
        kind = item.get("kind")
        actor = item.get("actor") if isinstance(item.get("actor"), dict) else {}
        username = actor.get("username") or ""
        tmdb_id = item.get("target_tmdb_id")
        if kind == "follow" and username:
            return f"/profiles/u/{username}"
        if kind in ("dm", "dm_reaction") and username:
            return f"/messages/{username}"
        if kind in ("reply", "thread_reply", "like", "review") and isinstance(tmdb_id, int) and tmdb_id > 0:
            library = cloud.current()
            local = library.db.query(
                "SELECT id FROM movies WHERE deleted_at IS NULL AND tmdb_id = ? LIMIT 1",
                tmdb_id,
            )
            if local:
                return f"/movie/{local[0]['id']}"
            return f"/catalog/movie/{tmdb_id}"
        return "/feed"

    @bp.get("/api/follows/status")
    def follow_status():
        raw_user = (request.args.get("username") or "").strip()
        try:
            handle = normalize_username(raw_user)
        except ValueError:
            return jsonify(error="invalid_username"), 422
        if not cloud.public_ready or not cloud.client:
            return jsonify(
                username=handle,
                following=False,
                notify_level="in_app",
                follower_count=0,
                following_count=0,
                can_follow=False,
                is_self=False,
                blocked=False,
                setup_required=True,
            )
        try:
            data = cloud.client.follow_status(handle, token=_optional_token())
            return jsonify(data)
        except CloudError as err:
            if err.kind == "setup":
                return jsonify(
                    username=handle,
                    following=False,
                    notify_level="in_app",
                    follower_count=0,
                    following_count=0,
                    can_follow=False,
                    is_self=False,
                    blocked=False,
                    setup_required=True,
                )
            return _error_response(err)

    @bp.post("/api/follows/set")
    def set_follow():
        if not cloud.ready or not cloud.client:
            return jsonify(error="setup_required"), 503
        token = _require_token()
        if not token:
            return jsonify(error="sign_in_required"), 401
        body = _json_body()
        try:
            handle = normalize_username(body.get("username") or "")
        except ValueError:
            return jsonify(error="invalid_username"), 422
        following = body.get("following", True) is not False
        raw_level = body.get("notify_level")
        level = None
        if raw_level is not None and raw_level != "":
            level = str(raw_level).strip().lower()
            if level not in _NOTIFY_LEVELS:
                return jsonify(error="invalid_notify_level"), 422
        try:
            data = cloud.client.set_follow(
                token, handle, following=following, notify_level=level
            )
            return jsonify(data)
        except CloudError as err:
            return _error_response(err)

    @bp.get("/api/follows/mine")
    def my_follows():
        if not cloud.ready or not cloud.client:
            return jsonify(
                tab="following",
                follower_count=0,
                following_count=0,
                rows=[],
                setup_required=True,
            )
        token = _require_token()
        if not token:
            return jsonify(error="sign_in_required"), 401
        tab = "followers" if request.args.get("tab") == "followers" else "following"
        try:
            limit = max(1, min(int(request.args.get("limit", 60)), 100))
            offset = max(0, int(request.args.get("offset", 0)))
        except (TypeError, ValueError):
            limit, offset = 60, 0
        try:
            data = cloud.client.my_follow_lists(
                token, tab=tab, limit=limit, offset=offset
            )
            return jsonify(data)
        except CloudError as err:
            if err.kind == "setup":
                return jsonify(
                    tab=tab,
                    follower_count=0,
                    following_count=0,
                    rows=[],
                    setup_required=True,
                )
            return _error_response(err)

    @bp.get("/api/notifications/unread")
    def unread_count():
        if not cloud.ready or not cloud.client:
            return jsonify(unread_count=0, setup_required=True)
        token = _optional_token()
        if not token:
            return jsonify(unread_count=0)
        try:
            data = cloud.client.unread_notification_count(token)
            return jsonify(unread_count=int(data.get("unread_count") or 0))
        except CloudError as err:
            if err.kind == "setup":
                return jsonify(unread_count=0, setup_required=True)
            return jsonify(unread_count=0)

    @bp.get("/api/notifications")
    def list_notifications():
        if not cloud.ready or not cloud.client:
            return jsonify(
                unread_count=0,
                prefs={"reply_push": True, "reply_in_app": True, "follow_in_app": True},
                items=[],
                setup_required=True,
            )
        token = _require_token()
        if not token:
            return jsonify(error="sign_in_required"), 401
        try:
            limit = max(1, min(int(request.args.get("limit", 30)), 60))
        except (TypeError, ValueError):
            limit = 30
        unread_only = request.args.get("unread_only") in ("1", "true", "yes")
        try:
            data = cloud.client.list_notifications(
                token, limit=limit, unread_only=unread_only
            )
            items = data.get("items") if isinstance(data, dict) else []
            enriched = []
            for item in items or []:
                if isinstance(item, dict):
                    row = dict(item)
                    row["route"] = _route_for_notification(row)
                    enriched.append(row)
            return jsonify(
                unread_count=int((data or {}).get("unread_count") or 0),
                prefs=(data or {}).get("prefs")
                or {"reply_push": True, "reply_in_app": True, "follow_in_app": True},
                items=enriched,
            )
        except CloudError as err:
            if err.kind == "setup":
                return jsonify(
                    unread_count=0,
                    prefs={
                        "reply_push": True,
                        "reply_in_app": True,
                        "follow_in_app": True,
                    },
                    items=[],
                    setup_required=True,
                )
            return _error_response(err)

    @bp.post("/api/notifications/read")
    def mark_read():
        if not cloud.ready or not cloud.client:
            return jsonify(ok=True, unread_count=0, setup_required=True)
        token = _require_token()
        if not token:
            return jsonify(error="sign_in_required"), 401
        body = _json_body()
        raw_ids = body.get("ids")
        ids = None
        if raw_ids is not None:
            if not isinstance(raw_ids, list):
                return jsonify(error="invalid_request"), 400
            try:
                ids = [str(UUID(str(x))) for x in raw_ids[:60]]
            except ValueError:
                return jsonify(error="invalid_request"), 400
        try:
            data = cloud.client.mark_notifications_read(token, ids=ids)
            return jsonify(data)
        except CloudError as err:
            if err.kind == "setup":
                return jsonify(ok=True, unread_count=0, setup_required=True)
            return _error_response(err)

    @bp.post("/api/notifications/prefs")
    def update_prefs():
        if not cloud.ready or not cloud.client:
            return jsonify(error="setup_required"), 503
        token = _require_token()
        if not token:
            return jsonify(error="sign_in_required"), 401
        body = _json_body()
        pref_keys = (
            "reply_push",
            "reply_in_app",
            "follow_in_app",
            "follow_push",
            "like_in_app",
            "like_push",
            "thread_reply_in_app",
            "thread_reply_push",
            "dm_push",
            "dm_reaction_push",
        )
        kwargs = {k: bool(body[k]) for k in pref_keys if k in body and body[k] is not None}
        if not kwargs:
            return jsonify(error="invalid_fields"), 422
        try:
            data = cloud.client.update_notification_prefs(token, **kwargs)
            return jsonify(data)
        except CloudError as err:
            return _error_response(err)

    @bp.post("/api/push/register")
    def register_push():
        if not cloud.ready or not cloud.client:
            return jsonify(registered=False, setup_required=True)
        token = _require_token()
        if not token:
            return jsonify(error="sign_in_required"), 401
        body = _json_body()
        device_token = str(body.get("token") or "").strip()
        if not _TOKEN_RE.fullmatch(device_token):
            return jsonify(error="invalid_token"), 422
        platform = "web" if body.get("platform") == "web" else "android"
        raw_locale = str(body.get("locale") or app.extensions["i18n"]["language"]()).strip().lower()
        locale = raw_locale if raw_locale in SUPPORTED_LANGUAGES else "en"
        try:
            data = cloud.client.register_push_token(
                token, device_token, platform=platform, locale=locale
            )
            return jsonify(data)
        except CloudError as err:
            if err.kind == "setup":
                return jsonify(registered=False, setup_required=True)
            return _error_response(err)

    @bp.post("/api/push/unregister")
    def unregister_push():
        if not cloud.ready or not cloud.client:
            return jsonify(unregistered=True)
        token = _require_token()
        if not token:
            return jsonify(error="sign_in_required"), 401
        body = _json_body()
        device_token = str(body.get("token") or "").strip()
        if not device_token:
            return jsonify(unregistered=True)
        try:
            data = cloud.client.unregister_push_token(token, device_token)
            return jsonify(data)
        except CloudError as err:
            if err.kind == "setup":
                return jsonify(unregistered=True)
            return _error_response(err)

    app.register_blueprint(bp)
