"""Direct Messages routes (Text + Emoji + Film Card recommendation; zero uploads/GIFs)."""

import re
from uuid import UUID

from flask import Blueprint, jsonify, render_template, request

from account_username import normalize_username
from cloud_client import CloudError
from content_policy import check_profile_bio
from i18n import get_locale_meta

_DM_POLICIES = frozenset(("everyone", "mutual", "off"))
_DM_REACTIONS = frozenset(("", "❤️", "😂", "😮", "😢", "🔥", "👏", "🎬"))
_REPORT_REASONS = frozenset(("harassment", "hate_speech", "spam", "inappropriate", "other"))
_POSTER_PATH_RE = re.compile(r"^/[A-Za-z0-9_.-]{4,140}\.(?:jpg|jpeg|png|webp)$")
_ISO_TS_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$")
_TMDB_POSTER_BASE = "https://image.tmdb.org/t/p/w185"


def _clean_poster_path(raw):
    text = str(raw or "").strip()
    if text.startswith("https://image.tmdb.org/t/p/"):
        parts = text.split("/", 6)
        text = "/" + parts[-1] if len(parts) >= 6 else ""
    return text if _POSTER_PATH_RE.match(text) else ""


def _dm_error(error):
    if isinstance(error, CloudError):
        if error.kind == "community":
            code = str(error)
            status = (
                429
                if code == "temporarily_limited"
                else 403
                if code in ("blocked_user", "forbidden", "comment_banned", "dm_closed", "dm_mutual_required")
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


def register_direct_messages(app, cloud, tmdb=None):
    bp = Blueprint("dm", __name__)

    def _require_token():
        owner = cloud.current().owner
        if not owner:
            return None
        try:
            return cloud.token(owner)
        except Exception:
            return None

    def _json_body():
        data = request.get_json(silent=True)
        return data if isinstance(data, dict) else {}

    def _enrich_message_movies(messages):
        tmdb_ids = [
            m["movie_tmdb_id"]
            for m in messages
            if isinstance(m, dict) and isinstance(m.get("movie_tmdb_id"), int) and m["movie_tmdb_id"] > 0
        ]
        local_map = {}
        if tmdb_ids:
            unique_ids = list(dict.fromkeys(tmdb_ids))
            placeholders = ",".join("?" for _ in unique_ids)
            rows = cloud.current().db.query(
                f"SELECT id, tmdb_id, status FROM movies WHERE deleted_at IS NULL AND tmdb_id IN ({placeholders})",
                *unique_ids,
            )
            local_map = {int(r["tmdb_id"]): {"id": r["id"], "status": r["status"]} for r in rows}
        enriched = []
        for msg in messages:
            if not isinstance(msg, dict):
                continue
            item = dict(msg)
            tid = item.get("movie_tmdb_id")
            if isinstance(tid, int) and tid > 0:
                p = _clean_poster_path(item.get("movie_poster_path"))
                item["movie_poster_path"] = p
                item["movie_poster_url"] = f"{_TMDB_POSTER_BASE}{p}" if p else ""
                loc = local_map.get(tid)
                item["movie_in_library"] = bool(loc)
                item["movie_local_id"] = loc["id"] if loc else None
                item["movie_local_status"] = loc["status"] if loc else None
                item["movie_href"] = f"/movie/{loc['id']}" if loc else f"/catalog/movie/{tid}"
            enriched.append(item)
        return enriched

    @bp.get("/messages")
    @bp.get("/messages/<username>")
    def messages_page(username=""):
        active_peer = ""
        if username:
            try:
                active_peer = normalize_username(username)
            except ValueError:
                active_peer = ""
        return render_template("messages.html", active_peer=active_peer)

    @bp.get("/api/dm/unread")
    def dm_unread():
        if not cloud.ready or not cloud.client:
            return jsonify(unread_count=0, dm_policy="mutual", dm_push=True)
        token = _require_token()
        if not token:
            return jsonify(unread_count=0, dm_policy="mutual", dm_push=True)
        try:
            data = cloud.client.dm_unread_count(token)
            return jsonify(data if isinstance(data, dict) else {"unread_count": 0})
        except CloudError as err:
            if err.kind == "setup":
                return jsonify(unread_count=0, dm_policy="mutual", dm_push=True, setup_required=True)
            return jsonify(unread_count=0)

    @bp.get("/api/dm/can-message")
    def dm_can_message():
        raw_user = (request.args.get("username") or "").strip()
        try:
            handle = normalize_username(raw_user)
        except ValueError:
            return jsonify(error="invalid_username"), 422
        if not cloud.ready or not cloud.client:
            return jsonify(allowed=False, reason="setup_required", setup_required=True)
        token = _require_token()
        if not token:
            return jsonify(allowed=False, reason="sign_in_required")
        try:
            return jsonify(cloud.client.dm_can_message(token, handle))
        except CloudError as err:
            if err.kind == "setup":
                return jsonify(allowed=False, reason="setup_required", setup_required=True)
            return _dm_error(err)

    @bp.get("/api/dm/threads")
    def dm_threads():
        if not cloud.ready or not cloud.client:
            return jsonify(unread_count=0, dm_policy="mutual", dm_push=True, threads=[], setup_required=True)
        token = _require_token()
        if not token:
            return jsonify(error="sign_in_required"), 401
        try:
            limit = max(1, min(int(request.args.get("limit") or 40), 60))
        except ValueError:
            limit = 40
        try:
            data = cloud.client.dm_list_threads(token, limit=limit)
            return jsonify(data)
        except CloudError as err:
            if err.kind == "setup":
                return jsonify(unread_count=0, dm_policy="mutual", dm_push=True, threads=[], setup_required=True)
            return _dm_error(err)

    @bp.get("/api/dm/messages")
    def dm_messages():
        raw_user = (request.args.get("username") or "").strip()
        try:
            handle = normalize_username(raw_user)
        except ValueError:
            return jsonify(error="invalid_username"), 422
        if not cloud.ready or not cloud.client:
            return jsonify(error="setup_required"), 503
        token = _require_token()
        if not token:
            return jsonify(error="sign_in_required"), 401
        after = (request.args.get("after") or "").strip()
        if after and not _ISO_TS_RE.match(after):
            return jsonify(error="invalid_request"), 400
        try:
            limit = max(1, min(int(request.args.get("limit") or 50), 80))
        except ValueError:
            limit = 50
        try:
            data = cloud.client.dm_get_messages(token, handle, after=after or None, limit=limit)
            if isinstance(data, dict) and isinstance(data.get("messages"), list):
                data = dict(data, messages=_enrich_message_movies(data["messages"]))
            return jsonify(data)
        except CloudError as err:
            return _dm_error(err)

    @bp.post("/api/dm/send")
    def dm_send():
        if not cloud.ready or not cloud.client:
            return jsonify(error="setup_required"), 503
        token = _require_token()
        if not token:
            return jsonify(error="sign_in_required"), 401
        data = _json_body()
        try:
            handle = normalize_username(str(data.get("username") or ""))
        except ValueError:
            return jsonify(error="invalid_username"), 422

        raw_body = str(data.get("body") or "")
        ok, code, cleaned_body = check_profile_bio(raw_body, max_length=1000)
        if not ok:
            return jsonify(error=code), 422

        raw_tmdb = data.get("movie_tmdb_id")
        tmdb_id = None
        movie_title = ""
        movie_year = None
        movie_poster_path = ""
        if raw_tmdb not in (None, "", 0, "0"):
            try:
                tmdb_id = int(raw_tmdb)
            except (TypeError, ValueError):
                return jsonify(error="invalid_fields"), 422
            if tmdb_id < 1 or tmdb_id > 9999999999:
                return jsonify(error="invalid_fields"), 422
            movie_title = re.sub(r"[\x00-\x1f\x7f]", "", str(data.get("movie_title") or "")).strip()[:180]
            raw_year = data.get("movie_year")
            if raw_year not in (None, ""):
                try:
                    y = int(raw_year)
                    if 1870 <= y <= 2100:
                        movie_year = y
                except (TypeError, ValueError):
                    pass
            movie_poster_path = _clean_poster_path(data.get("movie_poster_path"))
            # Fill missing metadata from local library if available
            if not movie_title or not movie_poster_path:
                local = cloud.current().db.query(
                    "SELECT title, year, poster_path FROM movies WHERE deleted_at IS NULL AND tmdb_id = ? LIMIT 1",
                    tmdb_id,
                )
                if local:
                    if not movie_title:
                        movie_title = str(local[0]["title"] or "")[:180]
                    if movie_year is None and local[0]["year"]:
                        movie_year = int(local[0]["year"])
                    if not movie_poster_path:
                        movie_poster_path = _clean_poster_path(local[0]["poster_path"])

        if not cleaned_body and tmdb_id is None:
            return jsonify(error="empty_message"), 422

        try:
            res = cloud.client.dm_send_message(
                token,
                handle,
                body=cleaned_body,
                movie_tmdb_id=tmdb_id,
                movie_title=movie_title,
                movie_year=movie_year,
                movie_poster_path=movie_poster_path,
            )
            if isinstance(res, dict) and isinstance(res.get("message"), dict):
                res = dict(res, message=_enrich_message_movies([res["message"]])[0])
            return jsonify(res)
        except CloudError as err:
            return _dm_error(err)

    @bp.post("/api/dm/read")
    def dm_read():
        if not cloud.ready or not cloud.client:
            return jsonify(ok=True, unread_count=0)
        token = _require_token()
        if not token:
            return jsonify(error="sign_in_required"), 401
        data = _json_body()
        try:
            handle = normalize_username(str(data.get("username") or ""))
        except ValueError:
            return jsonify(error="invalid_username"), 422
        try:
            return jsonify(cloud.client.dm_mark_read(token, handle))
        except CloudError as err:
            return _dm_error(err)

    @bp.post("/api/dm/hide")
    def dm_hide():
        if not cloud.ready or not cloud.client:
            return jsonify(error="setup_required"), 503
        token = _require_token()
        if not token:
            return jsonify(error="sign_in_required"), 401
        data = _json_body()
        try:
            handle = normalize_username(str(data.get("username") or ""))
        except ValueError:
            return jsonify(error="invalid_username"), 422
        try:
            return jsonify(cloud.client.dm_hide_thread(token, handle))
        except CloudError as err:
            return _dm_error(err)

    @bp.post("/api/dm/report")
    def dm_report():
        if not cloud.ready or not cloud.client:
            return jsonify(error="setup_required"), 503
        token = _require_token()
        if not token:
            return jsonify(error="sign_in_required"), 401
        data = _json_body()
        raw_id = str(data.get("message_id") or "").strip()
        try:
            msg_id = str(UUID(raw_id))
        except ValueError:
            return jsonify(error="invalid_request"), 400
        reason = str(data.get("reason") or "").strip().lower()
        if reason not in _REPORT_REASONS:
            return jsonify(error="invalid_fields"), 422
        details = re.sub(r"[\x00-\x1f\x7f]", "", str(data.get("details") or "")).strip()[:300]
        try:
            return jsonify(cloud.client.dm_report_message(token, msg_id, reason, details=details))
        except CloudError as err:
            return _dm_error(err)

    @bp.post("/api/dm/settings")
    def dm_settings():
        if not cloud.ready or not cloud.client:
            return jsonify(error="setup_required"), 503
        token = _require_token()
        if not token:
            return jsonify(error="sign_in_required"), 401
        data = _json_body()
        dm_policy = None
        if "dm_policy" in data and data.get("dm_policy") is not None:
            pol = str(data.get("dm_policy") or "").strip().lower()
            if pol not in _DM_POLICIES:
                return jsonify(error="invalid_fields"), 422
            dm_policy = pol
        dm_push = None
        if "dm_push" in data and data.get("dm_push") is not None:
            dm_push = bool(data.get("dm_push"))
        if dm_policy is None and dm_push is None:
            return jsonify(error="invalid_fields"), 422
        try:
            return jsonify(cloud.client.dm_update_settings(token, dm_policy=dm_policy, dm_push=dm_push))
        except CloudError as err:
            return _dm_error(err)

    @bp.post("/api/dm/react")
    def dm_react():
        if not cloud.ready or not cloud.client:
            return jsonify(error="setup_required"), 503
        token = _require_token()
        if not token:
            return jsonify(error="sign_in_required"), 401
        data = _json_body()
        raw_id = str(data.get("message_id") or "").strip()
        try:
            msg_id = str(UUID(raw_id))
        except ValueError:
            return jsonify(error="invalid_request"), 400
        emoji = str(data.get("emoji", "❤️") if data.get("emoji") is not None else "❤️").strip()
        if emoji not in _DM_REACTIONS:
            return jsonify(error="invalid_fields"), 422
        try:
            return jsonify(cloud.client.dm_toggle_reaction(token, msg_id, emoji=emoji))
        except CloudError as err:
            return _dm_error(err)

    @bp.get("/api/dm/film-search")
    def dm_film_search():
        """Search user's own library first, then TMDB catalog, for 1-click film card sharing in chat."""
        q = re.sub(r"[\x00-\x1f\x7f]", "", (request.args.get("q") or "")).strip()[:80]
        db = cloud.current().db
        results = []
        seen = set()

        if q:
            like = f"%{q}%"
            local_rows = db.query(
                "SELECT tmdb_id, title, year, poster_path, rating FROM movies "
                "WHERE deleted_at IS NULL AND tmdb_id IS NOT NULL AND title LIKE ? "
                "ORDER BY favorite DESC, rating DESC NULLS LAST, id DESC LIMIT 8",
                like,
            )
        else:
            local_rows = db.query(
                "SELECT tmdb_id, title, year, poster_path, rating FROM movies "
                "WHERE deleted_at IS NULL AND tmdb_id IS NOT NULL "
                "ORDER BY favorite DESC, rating DESC NULLS LAST, id DESC LIMIT 12"
            )
        for r in local_rows:
            tid = int(r["tmdb_id"])
            if tid in seen:
                continue
            seen.add(tid)
            pp = _clean_poster_path(r["poster_path"])
            results.append(
                {
                    "tmdb_id": tid,
                    "title": r["title"],
                    "year": r["year"],
                    "poster_path": pp,
                    "poster_url": f"{_TMDB_POSTER_BASE}{pp}" if pp else "",
                    "in_library": True,
                }
            )

        if len(q) >= 2 and tmdb is not None and len(results) < 12:
            try:
                p_lang_fn = app.extensions.get("provider_language")
                if callable(p_lang_fn):
                    lang = p_lang_fn()
                else:
                    lang = get_locale_meta(app.extensions["i18n"]["language"]())["tmdb"]
                remote = tmdb.search_movies(q, language=lang, page=1) or {}
                for item in (remote.get("results") or [])[:12]:
                    tid = item.get("id")
                    if not isinstance(tid, int) or tid < 1 or tid in seen:
                        continue
                    seen.add(tid)
                    pp = _clean_poster_path(item.get("poster_path"))
                    rd = str(item.get("release_date") or "")
                    yr = int(rd[:4]) if len(rd) >= 4 and rd[:4].isdigit() else None
                    results.append(
                        {
                            "tmdb_id": tid,
                            "title": str(item.get("title") or item.get("original_title") or "")[:180],
                            "year": yr,
                            "poster_path": pp,
                            "poster_url": f"{_TMDB_POSTER_BASE}{pp}" if pp else "",
                            "in_library": False,
                        }
                    )
                    if len(results) >= 12:
                        break
            except Exception:
                pass

        return jsonify(items=results[:12])

    app.register_blueprint(bp)
