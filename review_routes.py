"""Community reviews, replies, likes, Social Feed, reports and user blocks."""

import base64
import json
import re
import time
from threading import Lock
from uuid import UUID

from flask import Blueprint, jsonify, request

from cloud_client import CloudError
from content_policy import check_review_text
from public_catalog import present_public_movies
from social import normalize_query
from tmdb_client import TMDBError, image_url

_USERNAME_RE = re.compile(r"^[a-z][a-z0-9_]{2,23}$")
_VALID_REASONS = frozenset(
    ("unmarked_spoiler", "hate_speech", "profanity", "spam", "other")
)
_LIMIT_CODES = frozenset(
    (
        "temporarily_limited",
        "daily_review_limit",
        "daily_feed_limit",
        "daily_same_film_feed",
        "daily_reply_limit",
    )
)
_FORBIDDEN_CODES = frozenset(
    ("comment_banned", "forbidden", "blocked_user", "review_removed")
)


def _decode_cursor(raw, field):
    if not raw:
        return None
    if not isinstance(raw, str) or len(raw) > 240:
        raise ValueError("invalid_request")
    padded = raw + "=" * (-len(raw) % 4)
    try:
        parsed = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
    except Exception:
        raise ValueError("invalid_request") from None
    if (
        not isinstance(parsed, dict)
        or not isinstance(parsed.get(field), str)
        or not isinstance(parsed.get("id"), str)
    ):
        raise ValueError("invalid_request")
    UUID(parsed["id"])
    return {field: parsed[field], "id": parsed["id"]}


def _community_error_response(error):
    if isinstance(error, CloudError):
        if error.kind == "community":
            code = str(error)
            status = (
                429
                if code in _LIMIT_CODES
                else 403
                if code in _FORBIDDEN_CODES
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


def register_reviews(app, cloud, tmdb=None):
    bp = Blueprint("reviews", __name__)
    _feed_lock = Lock()
    _feed_cache = {}
    _FEED_TTL = 60.0

    def _invalidate_feed_cache():
        with _feed_lock:
            _feed_cache.clear()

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

    def _load_feed_payload(query="", cursor=None, locale=None, title_language=None):
        library = cloud.current()
        owner = library.owner or "guest"
        loc = locale or app.extensions["i18n"]["language"]()
        t_lang = title_language or app.extensions["title_language"]()
        use_cache = cursor is None and not query and not app.config.get("TESTING")
        cache_key = (owner, loc, t_lang)
        if use_cache:
            now = time.monotonic()
            with _feed_lock:
                hit = _feed_cache.get(cache_key)
                if hit and hit[0] > now:
                    return hit[1]
        token = _optional_token()
        data = cloud.client.review_feed(query=query, cursor=cursor, token=token)
        rows = data.get("rows") or []
        if rows:
            movies = present_public_movies(
                library,
                rows,
                loc,
                title_language=t_lang,
            )
            enriched = []
            for row in rows:
                mv = movies.get(row.get("tmdb_id")) or {}
                lib = mv.get("library")
                enriched.append(
                    dict(
                        row,
                        movie={
                            "tmdb_id": row.get("tmdb_id"),
                            "title": mv.get("title") or f"TMDB #{row.get('tmdb_id')}",
                            "year": mv.get("year") or "",
                            "poster_url": mv.get("poster_url") or "",
                            "local_id": lib["id"] if isinstance(lib, dict) else None,
                        },
                    )
                )
            data = dict(data, rows=enriched)
        if use_cache:
            with _feed_lock:
                _feed_cache[cache_key] = (time.monotonic() + _FEED_TTL, data)
        return data

    def _prewarm_feed(locale="en", title_language="original"):
        if not cloud.public_ready or not hasattr(cloud.client, "review_feed"):
            return
        try:
            _load_feed_payload(query="", cursor=None, locale=locale, title_language=title_language)
        except Exception:
            pass

    app.extensions["prewarm_feed"] = _prewarm_feed

    @bp.get("/api/reviews/movie")
    def get_movie_reviews():
        raw_id = (request.args.get("tmdb_id") or "").strip()
        if not raw_id.isascii() or not raw_id.isdecimal():
            return jsonify(error="invalid_request"), 400
        tmdb_id = int(raw_id)
        if not 1 <= tmdb_id <= 9_999_999_999:
            return jsonify(error="invalid_request"), 400
        try:
            cursor = _decode_cursor(request.args.get("cursor"), "created_at")
        except ValueError:
            return jsonify(error="invalid_request"), 400
        if not cloud.public_ready or not hasattr(cloud.client, "movie_reviews"):
            return jsonify(error="setup_required"), 503
        try:
            token = _optional_token()
            data = cloud.client.movie_reviews(tmdb_id, cursor=cursor, token=token)
            return jsonify(data)
        except (CloudError, ValueError, KeyError) as error:
            return _community_error_response(error)

    @bp.get("/api/reviews/feed")
    def get_review_feed():
        try:
            query = normalize_query(request.args.get("q", ""))
            cursor = _decode_cursor(request.args.get("cursor"), "shared_at")
        except ValueError:
            return jsonify(error="invalid_request"), 400
        if not cloud.public_ready or not hasattr(cloud.client, "review_feed"):
            return jsonify(error="setup_required"), 503
        try:
            data = _load_feed_payload(query=query, cursor=cursor)
            return jsonify(data)
        except (CloudError, ValueError, KeyError) as error:
            return _community_error_response(error)

    @bp.get("/api/reviews/film-picker")
    def feed_film_picker():
        q = (request.args.get("q") or "").strip()[:80]
        library = cloud.current()
        locale = app.extensions["i18n"]["language"]()
        title_language = app.extensions["title_language"]()
        if len(q) < 2:
            rows = library.db.query(
                "SELECT id, tmdb_id, title, year, poster_path, rating "
                "FROM movies WHERE deleted_at IS NULL AND tmdb_id IS NOT NULL "
                "ORDER BY COALESCE(watched_date, '') DESC, COALESCE(updated_at, '') DESC, id DESC "
                "LIMIT 6"
            )
            presented = (
                library.catalog.present(rows, locale, title_language=title_language)
                if rows
                else []
            )
            items = []
            for mv in presented:
                poster = mv.get("poster_url") or ""
                if not poster and mv.get("poster_path"):
                    raw_p = str(mv.get("poster_path"))
                    if raw_p.startswith("/"):
                        poster = image_url(raw_p, "w185") or ""
                    else:
                        poster = f"/posters/{raw_p}"
                items.append(
                    {
                        "tmdb_id": int(mv["tmdb_id"]),
                        "title": mv.get("title") or f"TMDB #{mv['tmdb_id']}",
                        "year": str(mv.get("year") or ""),
                        "poster_url": poster,
                        "rating": mv.get("rating"),
                    }
                )
            return jsonify(items=items)
        client = tmdb or getattr(library.catalog, "tmdb", None)
        if client is None:
            return jsonify(items=[])
        lang_param = "tr-TR" if (locale == "tr" and title_language == "localized") else "en-US"
        try:
            raw = client.get(
                "search/movie",
                query=q,
                language=lang_param,
                include_adult="false",
                page=1,
            )
        except TMDBError:
            return jsonify(error="catalog_unavailable", items=[]), 503
        results = [
            m
            for m in (raw.get("results") or [])
            if isinstance(m, dict)
            and isinstance(m.get("id"), int)
            and m["id"] > 0
            and not m.get("adult")
        ][:6]
        ids = [m["id"] for m in results]
        owned_ratings = (
            {
                row["tmdb_id"]: row["rating"]
                for row in library.db.query(
                    "SELECT tmdb_id, rating FROM movies WHERE deleted_at IS NULL AND tmdb_id IN ("
                    + ",".join("?" for _ in ids)
                    + ")",
                    *ids,
                )
            }
            if ids
            else {}
        )
        items = []
        for m in results:
            tid = int(m["id"])
            if title_language == "original":
                if str(m.get("original_language") or "").lower() == "tr" and m.get("original_title"):
                    title = str(m["original_title"])
                else:
                    title = str(m.get("title") or m.get("original_title") or f"TMDB #{tid}")
            else:
                title = str(m.get("title") or m.get("original_title") or f"TMDB #{tid}")
            items.append(
                {
                    "tmdb_id": tid,
                    "title": title,
                    "year": str(m.get("release_date") or "")[:4],
                    "poster_url": image_url(m.get("poster_path"), "w185") or "",
                    "rating": owned_ratings.get(tid),
                }
            )
        return jsonify(items=items)

    @bp.post("/api/reviews/upsert")
    def upsert_review():
        if not cloud.ready or not hasattr(cloud.client, "upsert_movie_review"):
            return jsonify(error="setup_required"), 503
        try:
            token = _require_token()
        except CloudError as error:
            return _community_error_response(error)
        if not token:
            return jsonify(error="sign_in_required"), 401
        payload = _json_body()
        raw_id = payload.get("tmdb_id")
        if type(raw_id) is not int or not 1 <= raw_id <= 9_999_999_999:
            return jsonify(error="invalid_request"), 400
        raw_rating = payload.get("rating")
        rating = None
        if raw_rating not in (None, ""):
            if type(raw_rating) is int and 1 <= raw_rating <= 10:
                rating = raw_rating
            else:
                return jsonify(error="invalid_fields"), 422
        ok, code, cleaned = check_review_text(payload.get("body", ""), max_length=1000)
        if not ok:
            return jsonify(error=code), 422
        try:
            result = cloud.client.upsert_movie_review(
                token,
                raw_id,
                cleaned,
                is_spoiler=bool(payload.get("is_spoiler")),
                rating=rating,
                share_to_feed=bool(payload.get("share_to_feed")),
                accept_ugc=bool(payload.get("accept_ugc")),
            )
            _invalidate_feed_cache()
            return jsonify(result)
        except (CloudError, ValueError) as error:
            return _community_error_response(error)

    @bp.post("/api/reviews/feed-post")
    def create_feed_post():
        if not cloud.ready or not hasattr(cloud.client, "create_feed_post"):
            return jsonify(error="setup_required"), 503
        try:
            token = _require_token()
        except CloudError as error:
            return _community_error_response(error)
        if not token:
            return jsonify(error="sign_in_required"), 401
        payload = _json_body()
        raw_id = payload.get("tmdb_id")
        if type(raw_id) is not int or not 1 <= raw_id <= 9_999_999_999:
            return jsonify(error="invalid_request"), 400
        raw_rating = payload.get("rating")
        rating = None
        if raw_rating not in (None, ""):
            if type(raw_rating) is int and 1 <= raw_rating <= 10:
                rating = raw_rating
            else:
                return jsonify(error="invalid_fields"), 422
        ok, code, cleaned = check_review_text(payload.get("body", ""), max_length=1000)
        if not ok:
            return jsonify(error=code), 422
        try:
            result = cloud.client.create_feed_post(
                token,
                raw_id,
                cleaned,
                is_spoiler=bool(payload.get("is_spoiler")),
                rating=rating,
                accept_ugc=bool(payload.get("accept_ugc")),
            )
            _invalidate_feed_cache()
            return jsonify(result)
        except (CloudError, ValueError) as error:
            return _community_error_response(error)

    @bp.post("/api/reviews/delete")
    def delete_review():
        if not cloud.ready or not hasattr(cloud.client, "delete_movie_review"):
            return jsonify(error="setup_required"), 503
        try:
            token = _require_token()
        except CloudError as error:
            return _community_error_response(error)
        if not token:
            return jsonify(error="sign_in_required"), 401
        payload = _json_body()
        try:
            review_id = str(UUID(str(payload.get("review_id") or "")))
            result = cloud.client.delete_movie_review(token, review_id)
            _invalidate_feed_cache()
            return jsonify(result)
        except (CloudError, ValueError) as error:
            return _community_error_response(error)

    @bp.post("/api/reviews/reply")
    def create_reply():
        if not cloud.ready or not hasattr(cloud.client, "create_review_reply"):
            return jsonify(error="setup_required"), 503
        try:
            token = _require_token()
        except CloudError as error:
            return _community_error_response(error)
        if not token:
            return jsonify(error="sign_in_required"), 401
        payload = _json_body()
        ok, code, cleaned = check_review_text(payload.get("body", ""), max_length=500)
        if not ok:
            return jsonify(error=code), 422
        origin = "feed" if payload.get("origin") == "feed" else "detail"
        try:
            review_id = str(UUID(str(payload.get("review_id") or "")))
            result = cloud.client.create_review_reply(
                token,
                review_id,
                cleaned,
                is_spoiler=bool(payload.get("is_spoiler")),
                origin=origin,
                accept_ugc=bool(payload.get("accept_ugc")),
            )
            _invalidate_feed_cache()
            return jsonify(result)
        except (CloudError, ValueError) as error:
            return _community_error_response(error)

    @bp.post("/api/reviews/reply-delete")
    def delete_reply():
        if not cloud.ready or not hasattr(cloud.client, "delete_review_reply"):
            return jsonify(error="setup_required"), 503
        try:
            token = _require_token()
        except CloudError as error:
            return _community_error_response(error)
        if not token:
            return jsonify(error="sign_in_required"), 401
        payload = _json_body()
        try:
            reply_id = str(UUID(str(payload.get("reply_id") or "")))
            result = cloud.client.delete_review_reply(token, reply_id)
            _invalidate_feed_cache()
            return jsonify(result)
        except (CloudError, ValueError) as error:
            return _community_error_response(error)

    @bp.post("/api/reviews/like")
    def toggle_like():
        if not cloud.ready or not hasattr(cloud.client, "toggle_review_like"):
            return jsonify(error="setup_required"), 503
        try:
            token = _require_token()
        except CloudError as error:
            return _community_error_response(error)
        if not token:
            return jsonify(error="sign_in_required"), 401
        payload = _json_body()
        try:
            review_id = str(UUID(str(payload.get("review_id") or "")))
            result = cloud.client.toggle_review_like(token, review_id)
            _invalidate_feed_cache()
            return jsonify(result)
        except (CloudError, ValueError) as error:
            return _community_error_response(error)

    @bp.post("/api/reviews/report")
    def report_content():
        if not cloud.ready or not hasattr(cloud.client, "report_community_content"):
            return jsonify(error="setup_required"), 503
        try:
            token = _require_token()
        except CloudError as error:
            return _community_error_response(error)
        if not token:
            return jsonify(error="sign_in_required"), 401
        payload = _json_body()
        target_type = payload.get("target_type")
        reason = payload.get("reason")
        if target_type not in ("review", "reply") or reason not in _VALID_REASONS:
            return jsonify(error="invalid_request"), 400
        details = str(payload.get("details") or "").strip()[:300]
        try:
            target_id = str(UUID(str(payload.get("target_id") or "")))
            result = cloud.client.report_community_content(
                token, target_type, target_id, reason, details
            )
            _invalidate_feed_cache()
            return jsonify(result)
        except (CloudError, ValueError) as error:
            return _community_error_response(error)

    @bp.get("/api/blocks")
    def get_blocks():
        if not cloud.ready or not hasattr(cloud.client, "list_blocked_users"):
            return jsonify(blocked=[])
        try:
            token = _require_token()
        except CloudError as error:
            return _community_error_response(error)
        if not token:
            return jsonify(blocked=[])
        try:
            return jsonify(cloud.client.list_blocked_users(token))
        except CloudError as error:
            return _community_error_response(error)

    @bp.post("/api/blocks/set")
    def set_block():
        if not cloud.ready or not hasattr(cloud.client, "set_user_block"):
            return jsonify(error="setup_required"), 503
        try:
            token = _require_token()
        except CloudError as error:
            return _community_error_response(error)
        if not token:
            return jsonify(error="sign_in_required"), 401
        payload = _json_body()
        username = str(payload.get("username") or "").strip().lower()
        if not _USERNAME_RE.fullmatch(username):
            return jsonify(error="invalid_username"), 422
        try:
            result = cloud.client.set_user_block(
                token, username, blocked=payload.get("blocked") is not False
            )
            _invalidate_feed_cache()
            return jsonify(result)
        except (CloudError, ValueError) as error:
            return _community_error_response(error)

    app.register_blueprint(bp)
