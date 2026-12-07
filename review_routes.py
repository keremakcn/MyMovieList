"""Community reviews, replies, likes, Social Feed, trends, GIF search, reports and user blocks."""

import base64
import json
import os
import re
import time
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from uuid import UUID

from flask import Blueprint, jsonify, request

from catalog import is_latin_title
from cloud_client import CloudError
from content_policy import check_review_text
from i18n import SUPPORTED_LANGUAGES, get_locale_meta
from public_catalog import present_public_movies
from social import normalize_query
from tmdb_client import TMDBError, image_url

_USERNAME_RE = re.compile(r"^[a-z][a-z0-9_]{2,23}$")
_FEED_TAG_RE = re.compile(r"^[^\W\d_][\w]{1,29}$", re.UNICODE)
_VERIFIED_GIF_URL_RE = re.compile(
    r"^https://(?:media[0-9]?\.giphy\.com/media|static\.klipy\.com)/[A-Za-z0-9_./-]+\.(?:gif|webp)(?:\?[A-Za-z0-9_=&%.+-]+)?$"
)
_MYSHELF_GIF_PROXY = "https://myshelf.cloud/api/gif/search"
_MYSHELF_TRANSLATE_PROXY = "https://myshelf.cloud/api/translate"
_VALID_TRANSLATE_TARGETS = frozenset(("en", "tr", "es", "de", "pt", "fr", "it", "sv"))
_TR_LOWER_MAP = str.maketrans("İIŞĞÇÖÜ", "iışğçöü")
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


def _normalize_feed_tag(raw):
    if not isinstance(raw, str):
        return ""
    cleaned = raw.strip().lstrip("#")
    return cleaned.translate(_TR_LOWER_MAP).lower()


def _validate_gif_url(raw):
    if raw in (None, ""):
        return None
    if not isinstance(raw, str):
        raise ValueError("invalid_gif")
    cleaned = raw.strip()
    if not cleaned:
        return None
    if len(cleaned) > 360 or not _VERIFIED_GIF_URL_RE.fullmatch(cleaned):
        raise ValueError("invalid_gif")
    return cleaned


def _parse_giphy_items(raw_items):
    items = []
    for g in raw_items or []:
        if not isinstance(g, dict):
            continue
        imgs = g.get("images") if isinstance(g.get("images"), dict) else {}
        fw = imgs.get("fixed_width") if isinstance(imgs.get("fixed_width"), dict) else {}
        fws = imgs.get("fixed_width_small") if isinstance(imgs.get("fixed_width_small"), dict) else {}
        dm = imgs.get("downsized_medium") if isinstance(imgs.get("downsized_medium"), dict) else {}
        full = str(fw.get("webp") or dm.get("url") or fw.get("url") or "")
        preview = str(fws.get("webp") or fw.get("webp") or fws.get("url") or full)
        if not full or len(full) > 360 or len(preview) > 360 or not _VERIFIED_GIF_URL_RE.fullmatch(full) or not _VERIFIED_GIF_URL_RE.fullmatch(preview):
            continue
        try:
            width = int(fw.get("width") or 200)
        except (TypeError, ValueError):
            width = 200
        try:
            height = int(fw.get("height") or 140)
        except (TypeError, ValueError):
            height = 140
        items.append(
            {
                "id": "g:" + str(g.get("id") or "")[:44],
                "title": str(g.get("title") or "")[:120],
                "preview_url": preview,
                "url": full,
                "width": width,
                "height": height,
                "provider": "giphy",
            }
        )
        if len(items) >= 16:
            break
    return items


def _parse_klipy_items(raw_payload):
    data_obj = raw_payload.get("data") if isinstance(raw_payload, dict) else None
    raw_items = (
        data_obj.get("data")
        if isinstance(data_obj, dict) and isinstance(data_obj.get("data"), list)
        else data_obj
        if isinstance(data_obj, list)
        else []
    )
    items = []
    for g in raw_items:
        if not isinstance(g, dict):
            continue
        if g.get("type") and str(g.get("type")).lower() != "gif":
            continue
        f = g.get("file") if isinstance(g.get("file"), dict) else {}
        fs = g.get("files") if isinstance(g.get("files"), dict) else {}
        md = f.get("md") if isinstance(f.get("md"), dict) else {}
        hd = f.get("hd") if isinstance(f.get("hd"), dict) else {}
        sm = f.get("sm") if isinstance(f.get("sm"), dict) else {}
        xs = f.get("xs") if isinstance(f.get("xs"), dict) else {}
        full_obj = md.get("webp") or md.get("gif") or hd.get("webp") or hd.get("gif") or sm.get("webp") or fs.get("webp") or fs.get("gif") or {}
        prev_obj = sm.get("webp") or xs.get("webp") or sm.get("gif") or fs.get("preview") or full_obj
        if not isinstance(full_obj, dict):
            full_obj = {}
        if not isinstance(prev_obj, dict):
            prev_obj = full_obj
        full = str(full_obj.get("url") or "")
        preview = str(prev_obj.get("url") or full)
        if not full or len(full) > 360 or len(preview) > 360 or not _VERIFIED_GIF_URL_RE.fullmatch(full) or not _VERIFIED_GIF_URL_RE.fullmatch(preview):
            continue
        try:
            width = int(full_obj.get("width") or 200)
        except (TypeError, ValueError):
            width = 200
        try:
            height = int(full_obj.get("height") or 140)
        except (TypeError, ValueError):
            height = 140
        items.append(
            {
                "id": "k:" + str(g.get("id") or g.get("slug") or len(items))[:44],
                "title": str(g.get("title") or g.get("slug") or "")[:120],
                "preview_url": preview,
                "url": full,
                "width": width,
                "height": height,
                "provider": "klipy",
            }
        )
        if len(items) >= 16:
            break
    return items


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
    _trends_cache = {}
    _gif_cache = {}
    _limits_cache = {}
    _FEED_TTL = 60.0
    _TRENDS_TTL = 90.0
    _GIF_TTL = 600.0
    _LIMITS_TTL = 120.0
    _DEFAULT_LIMITS = {
        "is_founder": False,
        "feed_max_length": 600,
        "review_max_length": 1000,
        "reply_max_length": 500,
    }

    def _community_limits(token):
        if not token or not hasattr(cloud.client, "community_limits"):
            return dict(_DEFAULT_LIMITS)
        owner = cloud.current().owner or ""
        use_cache = bool(owner) and not app.config.get("TESTING")
        if use_cache:
            now = time.monotonic()
            with _feed_lock:
                hit = _limits_cache.get(owner)
                if hit and hit[0] > now:
                    return dict(hit[1])
        try:
            raw = cloud.client.community_limits(token)
        except Exception:
            return dict(_DEFAULT_LIMITS)
        if not isinstance(raw, dict):
            return dict(_DEFAULT_LIMITS)
        is_founder = bool(raw.get("is_founder"))
        result = {
            "is_founder": is_founder,
            "feed_max_length": min(20000, max(600, int(raw.get("feed_max_length") or 20000))) if is_founder else 600,
            "review_max_length": min(20000, max(1000, int(raw.get("review_max_length") or 20000))) if is_founder else 1000,
            "reply_max_length": min(10000, max(500, int(raw.get("reply_max_length") or 10000))) if is_founder else 500,
        }
        if use_cache:
            with _feed_lock:
                _limits_cache[owner] = (time.monotonic() + _LIMITS_TTL, result)
        return dict(result)

    def _check_text_for_token(token, text, kind):
        base_max = 600 if kind == "feed" else (500 if kind == "reply" else 1000)
        ok, code, cleaned = check_review_text(text, max_length=base_max)
        if not ok and code == "too_long":
            limits = _community_limits(token)
            key = "feed_max_length" if kind == "feed" else ("reply_max_length" if kind == "reply" else "review_max_length")
            max_len = limits[key]
            if max_len > base_max:
                ok, code, cleaned = check_review_text(text, max_length=max_len)
        return ok, code, cleaned

    def _invalidate_feed_cache():
        with _feed_lock:
            _feed_cache.clear()
            _trends_cache.clear()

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

    def _movie_card_dict(mv, tid):
        lib = mv.get("library")
        return {
            "tmdb_id": tid,
            "title": mv.get("title") or f"TMDB #{tid}",
            "year": mv.get("year") or "",
            "poster_url": mv.get("poster_url") or "",
            "backdrop_url": mv.get("backdrop_url") or "",
            "local_id": lib["id"] if isinstance(lib, dict) else None,
        }

    def _load_feed_payload(
        query="",
        cursor=None,
        tag="",
        tmdb_id=None,
        locale=None,
        title_language=None,
    ):
        library = cloud.current()
        owner = library.owner or "guest"
        loc = locale or app.extensions["i18n"]["language"]()
        t_lang = title_language or app.extensions["title_language"]()
        use_cache = (
            cursor is None
            and not query
            and not tag
            and tmdb_id is None
            and not app.config.get("TESTING")
        )
        cache_key = (owner, loc, t_lang)
        if use_cache:
            now = time.monotonic()
            with _feed_lock:
                hit = _feed_cache.get(cache_key)
                if hit and hit[0] > now:
                    return hit[1]
        token = _optional_token()
        feed_kwargs = {"query": query, "cursor": cursor, "token": token}
        if tag:
            feed_kwargs["tag"] = tag
        if tmdb_id is not None:
            feed_kwargs["tmdb_id"] = tmdb_id
        data = cloud.client.review_feed(**feed_kwargs)
        rows = data.get("rows") or []
        movie_refs = [r for r in rows if r.get("tmdb_id")]
        if tmdb_id is not None:
            movie_refs = list(movie_refs) + [{"tmdb_id": tmdb_id}]
        movies = (
            present_public_movies(
                library,
                movie_refs,
                loc,
                title_language=t_lang,
            )
            if movie_refs
            else {}
        )
        if rows:
            enriched = []
            for row in rows:
                tid = row.get("tmdb_id")
                if tid:
                    enriched.append(
                        dict(row, movie=_movie_card_dict(movies.get(tid) or {}, tid))
                    )
                else:
                    enriched.append(dict(row, movie=None))
            data = dict(data, rows=enriched)
        if tmdb_id is not None:
            data = dict(
                data,
                active_movie=_movie_card_dict(movies.get(tmdb_id) or {}, tmdb_id),
            )
        if use_cache:
            with _feed_lock:
                _feed_cache[cache_key] = (time.monotonic() + _FEED_TTL, data)
        return data

    def _load_trends_payload(locale=None, title_language=None):
        empty = {"tags": [], "movies": [], "window_days": 7}
        if not cloud.public_ready or not hasattr(cloud.client, "feed_trends"):
            return empty
        library = cloud.current()
        owner = library.owner or "guest"
        loc = locale or app.extensions["i18n"]["language"]()
        t_lang = title_language or app.extensions["title_language"]()
        use_cache = not app.config.get("TESTING")
        cache_key = (owner, loc, t_lang)
        if use_cache:
            now = time.monotonic()
            with _feed_lock:
                hit = _trends_cache.get(cache_key)
                if hit and hit[0] > now:
                    return hit[1]
        token = _optional_token()
        try:
            raw = cloud.client.feed_trends(token=token)
        except CloudError as error:
            if error.kind == "setup":
                return empty
            raise
        raw_tags = raw.get("tags") if isinstance(raw, dict) else []
        raw_movies = raw.get("movies") if isinstance(raw, dict) else []
        movie_refs = [
            m for m in (raw_movies or []) if isinstance(m, dict) and m.get("tmdb_id")
        ]
        presented = (
            present_public_movies(library, movie_refs, loc, title_language=t_lang)
            if movie_refs
            else {}
        )
        enriched_movies = []
        for item in movie_refs[:5]:
            tid = int(item["tmdb_id"])
            card = _movie_card_dict(presented.get(tid) or {}, tid)
            card["post_count"] = int(item.get("post_count") or 0)
            enriched_movies.append(card)
        clean_tags = []
        for t in (raw_tags or [])[:5]:
            if not isinstance(t, dict) or not t.get("tag"):
                continue
            cnt = int(t.get("count") or t.get("post_count") or 0)
            if cnt > 0:
                clean_tags.append({"tag": str(t["tag"]), "count": cnt, "post_count": cnt})
        result = {
            "tags": clean_tags,
            "movies": enriched_movies,
            "window_days": int(raw.get("window_days") or 7) if isinstance(raw, dict) else 7,
        }
        if use_cache:
            with _feed_lock:
                _trends_cache[cache_key] = (time.monotonic() + _TRENDS_TTL, result)
        return result

    def _prewarm_feed(locale="en", title_language="original"):
        if not cloud.public_ready or not hasattr(cloud.client, "review_feed"):
            return
        try:
            _load_feed_payload(query="", cursor=None, locale=locale, title_language=title_language)
            _load_trends_payload(locale=locale, title_language=title_language)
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
            if isinstance(data, dict) and cloud.current().owner:
                sharing_view = cloud.current().sharing.view()
                data = dict(
                    data,
                    is_public=bool(sharing_view.get("is_public")),
                    community_limits=_community_limits(token),
                )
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
        raw_tag = request.args.get("tag") or ""
        tag = _normalize_feed_tag(raw_tag) if raw_tag else ""
        if tag and not _FEED_TAG_RE.fullmatch(tag):
            return jsonify(error="invalid_request"), 400
        raw_movie = (request.args.get("tmdb_id") or "").strip()
        tmdb_id = None
        if raw_movie:
            if not raw_movie.isascii() or not raw_movie.isdecimal():
                return jsonify(error="invalid_request"), 400
            tmdb_id = int(raw_movie)
            if not 1 <= tmdb_id <= 9_999_999_999:
                return jsonify(error="invalid_request"), 400
        if not cloud.public_ready or not hasattr(cloud.client, "review_feed"):
            return jsonify(error="setup_required"), 503
        try:
            data = _load_feed_payload(query=query, cursor=cursor, tag=tag, tmdb_id=tmdb_id)
            if isinstance(data, dict) and cloud.current().owner:
                sharing_view = cloud.current().sharing.view()
                data = dict(
                    data,
                    is_public=bool(sharing_view.get("is_public")),
                    community_limits=_community_limits(_optional_token()),
                )
            return jsonify(data)
        except (CloudError, ValueError, KeyError) as error:
            return _community_error_response(error)

    @bp.get("/api/reviews/trends")
    def get_review_trends():
        if not cloud.public_ready or not hasattr(cloud.client, "feed_trends"):
            return jsonify(tags=[], movies=[], window_days=7)
        try:
            return jsonify(_load_trends_payload())
        except (CloudError, ValueError, KeyError) as error:
            return _community_error_response(error)

    @bp.get("/api/gif/search")
    def search_gifs():
        raw_q = re.sub(r"[\x00-\x1f\x7f]", "", request.args.get("q") or "").strip()[:60]
        raw_lang = (request.args.get("lang") or app.extensions["i18n"]["language"]()).strip().lower()
        lang = get_locale_meta(raw_lang)["giphy"] if raw_lang in SUPPORTED_LANGUAGES else "en"
        cache_key = (raw_q.lower(), lang)
        now = time.monotonic()
        if not app.config.get("TESTING"):
            with _feed_lock:
                hit = _gif_cache.get(cache_key)
                if hit and hit[0] > now:
                    return jsonify(hit[1])
        giphy_key = (os.environ.get("GIPHY_API_KEY") or "").strip()
        klipy_key = (os.environ.get("KLIPY_API_KEY") or "").strip()
        if giphy_key or klipy_key:
            payload = None
            last_err_status = 503
            if giphy_key:
                endpoint = (
                    "https://api.giphy.com/v1/gifs/search"
                    if raw_q
                    else "https://api.giphy.com/v1/gifs/trending"
                )
                params = {"api_key": giphy_key, "limit": "18", "rating": "pg-13"}
                if raw_q:
                    params["q"] = raw_q
                    params["lang"] = lang
                req = Request(
                    f"{endpoint}?{urlencode(params)}",
                    headers={"Accept": "application/json", "User-Agent": "MyMovieList-desktop"},
                )
                try:
                    with urlopen(req, timeout=6) as resp:
                        raw_payload = json.loads(resp.read(1024 * 1024).decode("utf-8"))
                    g_items = _parse_giphy_items(raw_payload.get("data"))
                    if g_items or not klipy_key:
                        payload = {"configured": True, "provider": "giphy", "items": g_items}
                except HTTPError as err:
                    last_err_status = 429 if err.code == 429 else 503
                except (URLError, ValueError, OSError):
                    last_err_status = 503
            if payload is None and klipy_key:
                endpoint = (
                    f"https://api.klipy.com/api/v1/{klipy_key}/gifs/search"
                    if raw_q
                    else f"https://api.klipy.com/api/v1/{klipy_key}/gifs/trending"
                )
                params = {
                    "per_page": "18",
                    "content_filter": "medium",
                    "locale": lang,
                    "customer_id": "myshelf-community",
                }
                if raw_q:
                    params["q"] = raw_q
                req = Request(
                    f"{endpoint}?{urlencode(params)}",
                    headers={"Accept": "application/json", "User-Agent": "MyMovieList-desktop"},
                )
                try:
                    with urlopen(req, timeout=6) as resp:
                        raw_payload = json.loads(resp.read(1024 * 1024).decode("utf-8"))
                    payload = {"configured": True, "provider": "klipy", "items": _parse_klipy_items(raw_payload)}
                except HTTPError as err:
                    last_err_status = 429 if err.code == 429 else 503
                except (URLError, ValueError, OSError):
                    last_err_status = 503
            if payload is None:
                return jsonify(configured=True, items=[]), last_err_status
        elif not app.config.get("TESTING") or app.config.get("GIF_PROXY_URL"):
            proxy_base = app.config.get("GIF_PROXY_URL") or _MYSHELF_GIF_PROXY
            params = {"lang": lang}
            if raw_q:
                params["q"] = raw_q
            req = Request(
                f"{proxy_base}?{urlencode(params)}",
                headers={"Accept": "application/json", "User-Agent": "MyMovieList-desktop"},
            )
            try:
                with urlopen(req, timeout=6) as resp:
                    raw_payload = json.loads(resp.read(512 * 1024).decode("utf-8"))
                if not isinstance(raw_payload, dict) or not raw_payload.get("configured"):
                    payload = {"configured": False, "items": []}
                else:
                    safe_items = []
                    for item in raw_payload.get("items") or []:
                        if not isinstance(item, dict):
                            continue
                        full = str(item.get("url") or "")
                        prev = str(item.get("preview_url") or full)
                        if not full or len(full) > 360 or len(prev) > 360 or not _VERIFIED_GIF_URL_RE.fullmatch(full) or not _VERIFIED_GIF_URL_RE.fullmatch(prev):
                            continue
                        prov = str(item.get("provider") or ("klipy" if "static.klipy.com" in full else "giphy"))
                        safe_items.append(
                            {
                                "id": str(item.get("id") or "")[:48],
                                "title": str(item.get("title") or "")[:120],
                                "preview_url": prev,
                                "url": full,
                                "width": int(item.get("width") or 200),
                                "height": int(item.get("height") or 140),
                                "provider": prov,
                            }
                        )
                        if len(safe_items) >= 16:
                            break
                    payload = {
                        "configured": True,
                        "provider": str(raw_payload.get("provider") or (safe_items[0]["provider"] if safe_items else "giphy")),
                        "items": safe_items,
                    }
            except (HTTPError, URLError, ValueError, OSError):
                return jsonify(configured=False, items=[])
        else:
            return jsonify(configured=False, items=[])
        if not app.config.get("TESTING") and payload.get("configured"):
            with _feed_lock:
                if len(_gif_cache) >= 64:
                    _gif_cache.clear()
                _gif_cache[cache_key] = (time.monotonic() + _GIF_TTL, payload)
        return jsonify(payload)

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
        lang_param = (
            get_locale_meta(locale)["tmdb"]
            if (locale != "en" and title_language == "localized")
            else "en-US"
        )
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
            orig_title = str(m.get("original_title") or "").strip()
            orig_lang = str(m.get("original_language") or "").lower()
            if title_language == "original":
                if orig_title and (orig_lang == locale or is_latin_title(orig_title)):
                    title = orig_title
                else:
                    title = str(m.get("title") or orig_title or f"TMDB #{tid}")
            else:
                title = str(m.get("title") or orig_title or f"TMDB #{tid}")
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
        ok, code, cleaned = _check_text_for_token(token, payload.get("body", ""), "review")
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
        tmdb_id = None
        if raw_id not in (None, ""):
            if type(raw_id) is not int or not 1 <= raw_id <= 9_999_999_999:
                return jsonify(error="invalid_request"), 400
            tmdb_id = raw_id
        raw_rating = payload.get("rating")
        rating = None
        if raw_rating not in (None, ""):
            if type(raw_rating) is int and 1 <= raw_rating <= 10:
                rating = raw_rating if tmdb_id is not None else None
            else:
                return jsonify(error="invalid_fields"), 422
        try:
            gif_url = _validate_gif_url(payload.get("gif_url"))
        except ValueError:
            return jsonify(error="invalid_gif"), 422
        ok, code, cleaned = _check_text_for_token(token, payload.get("body", ""), "feed")
        if not ok:
            return jsonify(error=code), 422
        try:
            post_kwargs = {
                "is_spoiler": bool(payload.get("is_spoiler")),
                "rating": rating,
                "accept_ugc": bool(payload.get("accept_ugc")),
            }
            if gif_url:
                post_kwargs["gif_url"] = gif_url
            result = cloud.client.create_feed_post(
                token,
                tmdb_id,
                cleaned,
                **post_kwargs,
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
        ok, code, cleaned = _check_text_for_token(token, payload.get("body", ""), "reply")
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

    translate_cache = {}
    translate_lock = Lock()

    @bp.post("/api/reviews/translate")
    def translate_community_text():
        payload = _json_body()
        raw_text = payload.get("text")
        if not isinstance(raw_text, str):
            return jsonify(error="invalid_request"), 400
        cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", raw_text).strip()
        if len(cleaned) < 2 or len(cleaned) > 2000:
            return jsonify(error="invalid_request"), 400
        raw_target = str(
            payload.get("target") or app.extensions["i18n"]["language"]()
        ).strip().lower()[:5].split("-")[0]
        if raw_target not in _VALID_TRANSLATE_TARGETS:
            return jsonify(error="invalid_request"), 400
        cache_key = (raw_target, cleaned)
        now = time.monotonic()
        with translate_lock:
            hit = translate_cache.get(cache_key)
            if hit and now - hit[0] < 86400:
                return jsonify({**hit[1], "cached": True})
        proxy_url = (
            os.environ.get("MYSHELF_TRANSLATE_PROXY_URL", "").strip()
            or _MYSHELF_TRANSLATE_PROXY
        )
        req_body = json.dumps({"text": cleaned, "target": raw_target}).encode("utf-8")
        req = Request(
            proxy_url,
            data=req_body,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json",
                "X-MyShelf-Client": "native-v1",
                "User-Agent": "MyMovieList/4.5",
            },
        )
        try:
            with urlopen(req, timeout=14) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except HTTPError as err:
            if err.code == 429:
                return jsonify(error="temporarily_limited"), 429
            return jsonify(error="translation_unavailable"), 503
        except (URLError, TimeoutError, OSError, ValueError):
            return jsonify(error="translation_unavailable"), 503
        translated = str(data.get("translated") or "").strip()
        if not translated:
            return jsonify(error="translation_unavailable"), 503
        detected_lang = str(data.get("detected_lang") or "").strip().lower()[:5]
        result = {
            "translated": translated,
            "target": raw_target,
            "provider": str(data.get("provider") or "cloud"),
            "same": bool(data.get("same")),
            "cached": bool(data.get("cached")),
        }
        if detected_lang:
            result["detected_lang"] = detected_lang
        with translate_lock:
            if len(translate_cache) >= 256:
                translate_cache.clear()
            translate_cache[cache_key] = (now, result)
        return jsonify(result)

    app.register_blueprint(bp)
