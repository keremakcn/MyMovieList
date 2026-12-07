"""MyMovieList: local library and TMDB discovery, shared by web and desktop."""

import json
import os
import re
import secrets
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from itertools import zip_longest
from pathlib import Path
from threading import Lock, Thread
from urllib.parse import urlencode, urlsplit
from urllib.request import Request as UrlRequest, urlopen

from dotenv import load_dotenv
from flask import (
    Flask,
    abort,
    flash,
    g,
    jsonify,
    redirect,
    render_template,
    request,
    send_from_directory,
    session,
    url_for,
)

from achievements import (
    ACHIEVEMENT_IDS,
    MAX_SHOWCASE_BADGES,
    compute_achievements,
    load_showcase_badge_ids,
    resolve_showcase_badges,
    save_showcase_badge_ids,
)
from catalog import display_summary
from cinema_stats import build_stats_view_extras, compute_cinema_stats, decade_label
from country_flags import country_flag_html, country_options
from external_import import (
    MAX_UPLOAD_BYTES,
    import_external_library,
    parse_external_upload,
)
from i18n import LOCALE_META, SUPPORTED_LANGUAGES, get_locale_meta, register_i18n
from media_cache import MediaCache
from sample_library import (
    filter_sample_movies,
    sample_library_stats,
    sample_movies,
    sample_shelves,
)
from starter import fetch_starter_films, save_starter_selections
from storage import (
    MAX_SHELVES,
    Database,
    ShelfConflictError,
    close_request_connections,
)
from tmdb_client import (
    TMDBClient,
    TMDBError,
    image_url,
    movie_summary,
    safe_backdrop_url,
)
from version import APP_VERSION

BASE_DIR = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))


def default_data_dir():
    """Installed data belongs outside the application bundle on every platform."""
    if not getattr(sys, "frozen", False):
        return BASE_DIR
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "MyMovieList"
    # Keep the established Windows directory so updates retain existing libraries.
    return Path(os.environ.get("APPDATA", str(Path.home()))) / "MovieWatchlist"


DEFAULT_DATA_DIR = default_data_dir()
SORTS = {
    "": "Library order",
    "added_desc": "Recently added",
    "added_asc": "First added",
    "rating_desc": "Your rating: high to low",
    "rating_asc": "Your rating: low to high",
    "tmdb_desc": "TMDB score: high to low",
    "tmdb_asc": "TMDB score: low to high",
    "year_desc": "Release year: newest",
    "year_asc": "Release year: oldest",
    "watched_desc": "Recently watched",
    "watched_asc": "Watched: oldest",
}
SORT_SQL = {
    "": "CASE WHEN shelf_position IS NOT NULL THEN 0 ELSE 1 END, shelf_position ASC, CASE WHEN favorite=1 THEN 1 WHEN status='Watched' THEN 2 ELSE 3 END, order_key DESC",
    "added_desc": "order_key DESC",
    "added_asc": "order_key ASC",
}
for field, column in [
    ("rating", "rating"),
    ("tmdb", "score_percent"),
    ("year", "year"),
    ("watched", "watched_date"),
]:
    for direction in ("asc", "desc"):
        SORT_SQL[f"{field}_{direction}"] = (
            f"({column} IS NULL), {column} {direction}, order_key DESC"
        )


def safe_path(value, default="/"):
    if (
        not value
        or not value.startswith("/")
        or value.startswith("//")
        or "\\" in value
        or any(ord(c) < 32 for c in value)
    ):
        return default
    parts = urlsplit(value)
    return value if not parts.scheme and not parts.netloc else default


def create_app(config=None):
    app = Flask(
        __name__,
        template_folder=str(BASE_DIR / "templates"),
        static_folder=str(BASE_DIR / "static"),
    )
    data_dir = Path(
        (config or {}).get("DATA_DIR")
        or os.environ.get("MOVIE_WATCHLIST_DATA_DIR", DEFAULT_DATA_DIR)
    )
    load_dotenv(data_dir / ".env")
    app.config.update(
        SECRET_KEY=os.environ.get("FLASK_SECRET_KEY") or secrets.token_hex(32),
        DATA_DIR=str(data_dir),
        DATABASE=str(data_dir / "movies.db"),
        MAX_CONTENT_LENGTH=1024 * 1024,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Strict",
        TRUSTED_HOSTS=["localhost", "127.0.0.1", "[::1]"],
    )
    if config:
        app.config.update(config)
    device_db = Database(app.config["DATABASE"])
    device_db.migrate()
    register_i18n(app, device_db)
    t = app.extensions["i18n"]["translate"]
    locks = [Lock() for _ in range(32)]

    tmdb = TMDBClient()
    app.extensions["tmdb"] = tmdb
    from cloud_sync import CloudWorkspace

    media = MediaCache(app.config["DATA_DIR"], enabled=not app.config.get("TESTING"))
    app.extensions["media"] = media
    cloud = CloudWorkspace(app, device_db, tmdb)
    app.extensions["cloud"] = cloud
    db, catalog = cloud.db, cloud.catalog
    app.extensions["db"] = db
    app.extensions["catalog"] = catalog
    _warmed_media_lock = Lock()

    @app.before_request
    def bind_library():
        cloud.bind()
        if request.path == "/account/import":
            request.max_content_length = 50 * 1024 * 1024
        elif request.path == "/settings/import-external":
            request.max_content_length = MAX_UPLOAD_BYTES

    @app.teardown_appcontext
    def _close_db_connections(exc=None):
        close_request_connections(exc)

    def content_locale():
        return app.extensions["i18n"]["language"]()

    def title_language_raw():
        if hasattr(g, "_mml_title_lang_raw"):
            return g._mml_title_lang_raw
        rows = device_db.query("SELECT value FROM settings WHERE key='title_language'")
        val = rows[0]["value"] if rows else None
        raw = val if val in ("original", "localized") else None
        g._mml_title_lang_raw = raw
        return raw

    def title_language():
        return title_language_raw() or "original"

    def provider_language():
        locale = content_locale()
        if locale == "en":
            return "en-US"
        if title_language_raw() == "original":
            return "en-US"
        return get_locale_meta(locale)["tmdb"]

    app.extensions["title_language"] = title_language
    app.extensions["provider_language"] = provider_language

    _asset_files = (
        BASE_DIR / "static/style.css",
        BASE_DIR / "static/social.css",
        BASE_DIR / "static/social.js",
        BASE_DIR / "static/script.js",
        BASE_DIR / "static/recommendations.js",
        BASE_DIR / "static/discovery.js",
        BASE_DIR / "static/i18n.js",
        BASE_DIR / "static/account.js",
        BASE_DIR / "static/showcase.js",
        BASE_DIR / "static/stats_card.js",
        BASE_DIR / "static/cinema_engine.js",
        BASE_DIR / "static/reviews.js",
        BASE_DIR / "static/welcome_tour.js",
        BASE_DIR / "static/starter.js",
        *(BASE_DIR / f"static/locales/{code}.json" for code in SUPPORTED_LANGUAGES if code != "en"),
    )
    _asset_cache = {"value": None, "expires": 0.0}
    _welcome_seen = [False]
    _is_frozen = bool(getattr(sys, "frozen", False))

    def asset_version_value():
        now = time.monotonic()
        if _asset_cache["value"] is not None and (_is_frozen or now < _asset_cache["expires"]):
            return _asset_cache["value"]
        latest = 0
        for path in _asset_files:
            try:
                latest = max(latest, path.stat().st_mtime_ns)
            except OSError:
                continue
        version = str(latest)
        _asset_cache["value"] = version
        _asset_cache["expires"] = now + 2.0
        return version

    app.jinja_env.filters["safe_back"] = safe_path

    def csrf_token():
        if "csrf_token" not in session or session.get("csrf_scope") != cloud.scope():
            session["csrf_token"] = secrets.token_urlsafe(32)
            session["csrf_scope"] = cloud.scope()
        return session["csrf_token"]

    def wants_json():
        return (
            request.path.startswith("/api/")
            or request.headers.get("Accept") == "application/json"
        )

    @app.context_processor
    def shared_context():
        def page_url(page):
            args = request.args.to_dict(flat=False)
            args.update(request.view_args or {})
            args["page"] = page
            return url_for(request.endpoint, **args)

        # Keep one return destination; do not recursively embed an entire browsing history.
        navigation_args = [
            (key, value)
            for key, value in request.args.items(multi=True)
            if key not in ("back", "next")
        ]
        current_url = request.path + (
            "?" + urlencode(navigation_args) if navigation_args else ""
        )
        if not hasattr(g, "_mml_account_status"):
            g._mml_account_status = cloud.status()
        if not hasattr(g, "_mml_favorite_people"):
            g._mml_favorite_people = cloud.current().people.keys()
        locale = content_locale()
        raw_title_lang = title_language_raw()
        is_android_app = bool(app.config.get("ANDROID_APP"))
        is_desktop_app = bool(app.config.get("DESKTOP_APP"))
        is_native_app = is_android_app or is_desktop_app
        welcome_query = request.args.get("welcome") == "1"
        is_signed_in = bool(g._mml_account_status.get("signed_in"))
        lib_total = None
        show_android_welcome = False
        if welcome_query:
            show_android_welcome = True
        elif (
            is_native_app
            and not _welcome_seen[0]
            and not is_signed_in
            and request.blueprint != "accounts"
            and request.endpoint != "starter_page"
        ):
            seen_rows = device_db.query(
                "SELECT value FROM settings WHERE key='welcome_onboarding_seen'"
            )
            if seen_rows and seen_rows[0]["value"] == "1":
                _welcome_seen[0] = True
            else:
                lib_total = cloud.current().db.library_stats()["total"]
                if lib_total == 0:
                    show_android_welcome = True
                else:
                    _welcome_seen[0] = True
        starter_seen_rows = device_db.query(
            "SELECT value FROM settings WHERE key='starter_picker_seen'"
        )
        starter_picker_seen = bool(
            starter_seen_rows and starter_seen_rows[0]["value"] == "1"
        )
        should_launch_starter = False
        if not starter_picker_seen and not is_signed_in:
            if lib_total is None:
                lib_total = cloud.current().db.library_stats()["total"]
            should_launch_starter = lib_total == 0
        return {
            "app_version": APP_VERSION,
            "is_android_app": is_android_app,
            "include_welcome_tour": is_native_app or welcome_query,
            "show_android_welcome": show_android_welcome,
            "starter_picker_seen": starter_picker_seen,
            "should_launch_starter": should_launch_starter,
            "country_flag": lambda code, size="md": country_flag_html(code, locale, size),
            "country_options": lambda: country_options(locale),
            "decade_label": lambda dec: decade_label(dec, locale),
            "primary_modifier": "⌘" if sys.platform == "darwin" else "Ctrl",
            "library_scope": cloud.scope(),
            "account_status": g._mml_account_status,
            "favorite_people": g._mml_favorite_people,
            "title_language": raw_title_lang or "original",
            "title_language_prompt": (
                locale != "en"
                and raw_title_lang is None
                and request.endpoint not in ("settings", "terms", "privacy", "starter_page")
                and request.blueprint != "accounts"
            ),
            "csrf_token": csrf_token,
            "current_url": current_url,
            "page_url": page_url,
            "entity_page_url": page_url,
            "back_url": safe_path(request.args.get("back"), "/search"),
            "asset_version": asset_version_value(),
        }

    @app.before_request
    def protect_writes():
        scope = request.headers.get("X-Library-Scope")
        if scope and scope != cloud.scope():
            abort(409, "Your account changed. Reload the page before continuing.")
        if request.method == "POST":
            supplied = request.headers.get("X-CSRF-Token") or request.form.get(
                "csrf_token", ""
            )
            if (
                session.get("csrf_scope") != cloud.scope()
                or not supplied
                or not secrets.compare_digest(supplied, session.get("csrf_token", ""))
            ):
                abort(400, "This page has expired. Refresh it and try again.")
            origin = request.headers.get("Origin")
            if origin and origin != request.host_url.rstrip("/"):
                abort(403, "This request came from another site.")

    @app.after_request
    def security_headers(response):
        if request.method == "POST" and response.status_code < 400:
            _bump_library_revision()
            cloud.wake.set()
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' https://image.tmdb.org https://*.giphy.com https://static.klipy.com data:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
        )
        if request.endpoint == "static":
            if request.args.get("v"):
                response.headers["Cache-Control"] = (
                    "public, max-age=31536000, immutable"
                )
            else:
                response.headers["Cache-Control"] = "public, max-age=86400"
        elif request.endpoint == "poster_file":
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.errorhandler(TMDBError)
    def tmdb_error(error):
        if wants_json():
            return jsonify(error=t(str(error))), error.status
        return render_template("error.html", message=str(error)), error.status

    from werkzeug.exceptions import HTTPException, SecurityError

    @app.errorhandler(HTTPException)
    def http_error(error):
        if isinstance(error, SecurityError):
            return "Untrusted host.", 400
        if wants_json():
            return jsonify(error=t(error.description)), error.code
        return render_template("error.html", message=error.description), error.code

    @app.errorhandler(500)
    def internal_error(error):
        message = "Something went wrong. Your library is safe. Please try again."
        if wants_json():
            return jsonify(error=t(message)), 500
        return render_template("error.html", message=message), 500

    def integer(value, default=1, maximum=500):
        try:
            return max(1, min(int(value), maximum))
        except (ValueError, TypeError):
            return default

    def annotate(movies):
        membership = db.membership([m["tmdb_id"] for m in movies])
        for movie in movies:
            movie["library"] = membership.get(movie["tmdb_id"])
        return movies

    def unique_movies(items, locale=None, title_lang=None):
        seen, result = set(), []
        for item in items:
            if item.get("id") and item["id"] not in seen:
                seen.add(item["id"])
                result.append(movie_summary(item))
        return catalog.present(
            result,
            locale or content_locale(),
            title_language=title_lang or title_language(),
        )

    _warmed_media_at = {}
    _warm_inflight = set()
    _prewarm_lock = Lock()
    _prewarm_at = {}
    _prewarm_inflight = set()
    _stats_cache_lock = Lock()
    _stats_cache = {}
    _library_rev = [0]

    def _bump_library_revision():
        with _stats_cache_lock:
            _library_rev[0] += 1
            _stats_cache.clear()

    def _schedule_app_prewarm():
        if app.config.get("TESTING"):
            return
        scope = cloud.scope()
        locale = content_locale()
        t_lang = title_language()
        p_lang = provider_language()
        key = (scope, locale, t_lang)
        now = time.monotonic()
        with _prewarm_lock:
            if (now - _prewarm_at.get(key, 0.0)) < 480.0 or key in _prewarm_inflight:
                return
            _prewarm_at[key] = now
            _prewarm_inflight.add(key)
        target_lib = cloud.current()
        target_db = target_lib.db
        target_catalog = target_lib.catalog
        target_rec = target_lib.recommender

        def _warm_all():
            try:
                # Runs only after the initial screen finishes loading (/api/prewarm).
                # 1. Pre-warm Explore (DiscoveryService rails into TMDB 30-min TTL cache)
                try:
                    from discovery import DiscoveryService

                    local_discovery = DiscoveryService(tmdb, target_db)

                    def _warm_col(col):
                        try:
                            local_discovery.feed(
                                col, language=p_lang, page=1, limit=16
                            )
                        except Exception:
                            pass

                    with ThreadPoolExecutor(
                        max_workers=4, thread_name_prefix="prewarm-disc"
                    ) as pool:
                        list(
                            pool.map(
                                _warm_col,
                                (
                                    "trending",
                                    "popular",
                                    "top-rated",
                                    "classics",
                                    "new-releases",
                                ),
                            )
                        )
                except Exception:
                    pass

                # 2. Pre-warm Cinema Stats & studio logo cache
                try:
                    rev_before = _library_rev[0]
                    data = compute_cinema_stats(target_db, year=None, scope="all")
                    stats_view = build_stats_view_extras(target_db, data)
                    top_studio_ids = [
                        s["id"]
                        for s in (data.get("top_studios") or [])
                        if type(s.get("id")) is int and s["id"] > 0
                    ]
                    if top_studio_ids:
                        logo_cache = {}
                        cached_row = target_db.query(
                            "SELECT value FROM settings WHERE key='studio_logo_cache'"
                        )
                        if cached_row:
                            try:
                                parsed = json.loads(cached_row[0]["value"] or "{}")
                                if isinstance(parsed, dict):
                                    logo_cache = parsed
                            except (TypeError, ValueError):
                                logo_cache = {}
                        missing_ids = [
                            sid
                            for sid in top_studio_ids
                            if str(sid) not in logo_cache
                            and not (
                                stats_view["studio_visuals"].get(str(sid), {}).get("logo_url")
                            )
                        ]
                        if missing_ids:
                            def _fetch_logo(sid):
                                try:
                                    prof = tmdb.get(f"company/{sid}")
                                    return str(sid), (image_url(prof.get("logo_path"), "w185") or "")
                                except TMDBError:
                                    return str(sid), None
                            with ThreadPoolExecutor(max_workers=4) as lp:
                                fetched = list(lp.map(_fetch_logo, missing_ids))
                            dirty = False
                            for sid_k, lurl in fetched:
                                if lurl is not None:
                                    logo_cache[sid_k] = lurl
                                    dirty = True
                            if dirty:
                                target_db.execute(
                                    "INSERT OR REPLACE INTO settings(key, value) VALUES('studio_logo_cache', ?)",
                                    json.dumps(logo_cache),
                                )
                    with _stats_cache_lock:
                        if _library_rev[0] == rev_before:
                            _stats_cache[(scope, None, locale, t_lang)] = (
                                rev_before,
                                time.monotonic() + 300.0,
                                data,
                                stats_view,
                            )
                except Exception:
                    pass

                # 3. Pre-warm For You recommendations & lookahead next batch
                if target_rec is not None:
                    try:
                        m_rows = target_db.query(
                            "SELECT value FROM settings WHERE key='recommendation_mode'"
                        )
                        mode = m_rows[0]["value"] if m_rows else "balanced"
                        if mode not in ("familiar", "balanced", "explore"):
                            mode = "balanced"
                        rec_data = target_rec.recommend(mode, refresh=False)
                        if rec_data and rec_data.get("movies"):
                            target_catalog.present(
                                rec_data["movies"],
                                locale,
                                fetch=(locale != "en"),
                                title_language=t_lang,
                            )
                        target_rec.prepare_next(mode)
                        if locale != "en":
                            with target_rec.session_lock:
                                buffered = target_rec.next_picks.get(mode)
                                picks = list(buffered[1][:10]) if buffered else []
                            if picks:
                                target_catalog.present(
                                    picks,
                                    locale,
                                    fetch=True,
                                    title_language=t_lang,
                                )
                    except Exception:
                        pass

                # 4. Pre-warm Social directory & Community Feed
                try:
                    prewarm_social = app.extensions.get("prewarm_social")
                    if callable(prewarm_social):
                        prewarm_social()
                except Exception:
                    pass
                try:
                    prewarm_feed = app.extensions.get("prewarm_feed")
                    if callable(prewarm_feed):
                        prewarm_feed(locale=locale, title_language=t_lang)
                except Exception:
                    pass
            finally:
                with _prewarm_lock:
                    _prewarm_inflight.discard(key)

        Thread(target=_warm_all, name="app-startup-prewarm", daemon=True).start()

    def _auto_warm_media(*, force=False):
        if not media.enabled:
            return
        locale = content_locale()
        t_lang = title_language()
        scope_key = (cloud.scope(), locale, t_lang)
        now = time.monotonic()
        with _warmed_media_lock:
            last = _warmed_media_at.get(scope_key, 0.0)
            if not force and (now - last) < 90.0:
                return
            if scope_key in _warm_inflight:
                return
            _warmed_media_at[scope_key] = now
            _warm_inflight.add(scope_key)
        target_db = cloud.current().db
        target_catalog = cloud.current().catalog
        poster_locale = locale if (locale != "en" and t_lang == "localized") else None

        def _bg_warm():
            try:
                media.warm_library(target_db, target_catalog, poster_locale=poster_locale)
            except Exception:
                pass
            finally:
                with _warmed_media_lock:
                    _warm_inflight.discard(scope_key)

        Thread(target=_bg_warm, name="media-auto-warm", daemon=True).start()

    _HOME_TMDB_PATHS = (
        "trending/movie/day",
        "trending/movie/week",
        "movie/popular",
        "movie/now_playing",
        "movie/top_rated",
    )
    _HOME_FEED_SOFT_TTL = 1800.0
    _HOME_FEED_MAX_AGE = 7 * 86400.0
    _home_pool = ThreadPoolExecutor(max_workers=5, thread_name_prefix="home-tmdb")
    _home_bg_pool = ThreadPoolExecutor(max_workers=5, thread_name_prefix="home-bg")
    _home_feeds_lock = Lock()
    _home_feeds_mem = {}
    _home_feeds_refreshing = set()

    def _compact_feed_items(items, limit=12):
        compact = []
        seen = set()
        for item in items:
            if not isinstance(item, dict):
                continue
            mid = item.get("id")
            if type(mid) is not int or mid <= 0 or mid in seen:
                continue
            seen.add(mid)
            compact.append(
                {
                    "id": mid,
                    "title": item.get("title") or "",
                    "original_title": item.get("original_title") or "",
                    "original_language": item.get("original_language") or "",
                    "release_date": item.get("release_date") or "",
                    "poster_path": item.get("poster_path"),
                    "backdrop_path": item.get("backdrop_path"),
                    "overview": (item.get("overview") or "")[:360],
                    "genre_ids": item.get("genre_ids") or [],
                    "vote_average": item.get("vote_average"),
                    "vote_count": item.get("vote_count"),
                }
            )
            if len(compact) >= limit:
                break
        return compact

    def _read_home_feeds_disk(lang):
        try:
            rows = device_db.query(
                "SELECT value FROM settings WHERE key=?",
                f"home_feeds_v1:{lang}",
            )
            if not rows:
                return None
            payload = json.loads(rows[0]["value"])
            ts = float(payload.get("ts") or 0)
            feeds = payload.get("feeds")
            if (
                isinstance(feeds, dict)
                and ts > 0
                and (time.time() - ts) < _HOME_FEED_MAX_AGE
                and any(feeds.get(p) for p in _HOME_TMDB_PATHS)
            ):
                return ts, feeds
        except Exception:
            pass
        return None

    def _write_home_feeds_disk(lang, ts, feeds):
        try:
            compact_feeds = {
                p: _compact_feed_items(feeds.get(p) or [], 12) for p in _HOME_TMDB_PATHS
            }
            if not any(compact_feeds.values()):
                return
            device_db.execute(
                "INSERT INTO settings(key, value) VALUES(?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                f"home_feeds_v1:{lang}",
                json.dumps({"ts": ts, "feeds": compact_feeds}, separators=(",", ":")),
            )
        except Exception:
            pass

    def _fetch_home_list(path, lang):
        try:
            data = tmdb.get(
                path,
                language=lang,
                include_adult="false",
                page=1,
            )
            return data.get("results", []) if isinstance(data, dict) else []
        except TMDBError:
            return []

    def _fetch_all_home_feeds(lang, pool, timeout=6.0):
        futs = {p: pool.submit(_fetch_home_list, p, lang) for p in _HOME_TMDB_PATHS}
        feeds = {}
        for p, fut in futs.items():
            try:
                feeds[p] = fut.result(timeout=timeout)
            except Exception:
                feeds[p] = []
        return feeds

    def _schedule_home_feeds_refresh(lang):
        with _home_feeds_lock:
            if lang in _home_feeds_refreshing:
                return
            _home_feeds_refreshing.add(lang)

        def _bg():
            try:
                feeds = _fetch_all_home_feeds(lang, _home_bg_pool, timeout=12.0)
                if any(feeds.values()):
                    now_ts = time.time()
                    with _home_feeds_lock:
                        _home_feeds_mem[lang] = (now_ts, feeds)
                    _write_home_feeds_disk(lang, now_ts, feeds)
            except Exception:
                pass
            finally:
                with _home_feeds_lock:
                    _home_feeds_refreshing.discard(lang)

        Thread(target=_bg, name="home-feeds-refresh", daemon=True).start()

    def _get_home_feeds(lang):
        # Always use direct tmdb.get when testing or monkeypatched.
        if app.config.get("TESTING") or getattr(tmdb.get, "__func__", None) is not TMDBClient.get:
            return _fetch_all_home_feeds(lang, _home_pool, timeout=12.0)
        now_ts = time.time()
        with _home_feeds_lock:
            mem = _home_feeds_mem.get(lang)
        if mem is not None:
            ts, feeds = mem
            if (now_ts - ts) >= _HOME_FEED_SOFT_TTL:
                _schedule_home_feeds_refresh(lang)
            return feeds
        disk = _read_home_feeds_disk(lang)
        if disk is not None:
            ts, feeds = disk
            with _home_feeds_lock:
                _home_feeds_mem[lang] = (ts, feeds)
            if (now_ts - ts) >= _HOME_FEED_SOFT_TTL:
                _schedule_home_feeds_refresh(lang)
            return feeds
        feeds = _fetch_all_home_feeds(lang, _home_pool, timeout=5.0)
        if any(feeds.values()):
            with _home_feeds_lock:
                _home_feeds_mem[lang] = (now_ts, feeds)
            _write_home_feeds_disk(lang, now_ts, feeds)
        return feeds

    if not app.config.get("TESTING"):
        def _startup_prewarm_home():
            try:
                rows = device_db.query(
                    "SELECT key, value FROM settings WHERE key IN ('ui_language', 'language', 'title_language')"
                )
                cfg = {r["key"]: r["value"] for r in rows}
                loc = cfg.get("ui_language") or cfg.get("language") or "en"
                tl = cfg.get("title_language")
                p_lang = (
                    "en-US"
                    if (loc == "en" or loc not in LOCALE_META or tl == "original")
                    else get_locale_meta(loc)["tmdb"]
                )
                disk = _read_home_feeds_disk(p_lang)
                if disk is not None:
                    ts, feeds = disk
                    with _home_feeds_lock:
                        _home_feeds_mem[p_lang] = (ts, feeds)
                    if (time.time() - ts) >= _HOME_FEED_SOFT_TTL:
                        _schedule_home_feeds_refresh(p_lang)
                else:
                    _schedule_home_feeds_refresh(p_lang)
            except Exception:
                pass

        Thread(target=_startup_prewarm_home, name="home-prewarm", daemon=True).start()

    @app.get("/api/prewarm")
    def api_prewarm():
        _auto_warm_media()
        _schedule_app_prewarm()
        return jsonify(ok=True), 202

    @app.get("/home")
    def home():
        locale = content_locale()
        t_lang = title_language()
        p_lang = provider_language()

        feeds = _get_home_feeds(p_lang)
        raw_day = feeds.get("trending/movie/day") or []
        raw_week = feeds.get("trending/movie/week") or []
        raw_pop = feeds.get("movie/popular") or []
        raw_now = feeds.get("movie/now_playing") or []
        raw_top = feeds.get("movie/top_rated") or []

        def _extract_summaries(raw_items, limit):
            seen, summaries = set(), []
            for item in raw_items:
                mid = item.get("id")
                if type(mid) is int and mid > 0 and mid not in seen:
                    seen.add(mid)
                    summaries.append(movie_summary(item))
                if len(summaries) >= limit:
                    break
            return summaries

        raw_rails = (
            _extract_summaries(raw_day, 4),
            _extract_summaries(raw_week, 12),
            _extract_summaries(raw_pop, 12),
            _extract_summaries(raw_now, 12),
            _extract_summaries(raw_top, 12),
        )
        recent_rows = db.query(
            "SELECT id,title,year,status,rating,favorite,tmdb_id,poster_path,catalog_pending "
            "FROM movies WHERE deleted_at IS NULL ORDER BY order_key DESC, id DESC LIMIT 6"
        )
        watchlist_rows = db.query(
            "SELECT id,title,year,status,rating,favorite,tmdb_id,poster_path,catalog_pending "
            "FROM movies WHERE deleted_at IS NULL AND status='Watchlist' "
            "ORDER BY order_key DESC, id DESC LIMIT 6"
        )
        top_library_rows = db.query(
            "SELECT id,title,year,status,rating,favorite,tmdb_id,poster_path,catalog_pending "
            "FROM movies WHERE deleted_at IS NULL AND rating >= 8 "
            "ORDER BY rating DESC, favorite DESC, order_key DESC, id DESC LIMIT 6"
        )
        all_ids = [
            m.get("tmdb_id")
            for group in (*raw_rails, recent_rows, watchlist_rows, top_library_rows)
            for m in group
            if m.get("tmdb_id")
        ]
        rail_ids = [
            m.get("tmdb_id")
            for group in raw_rails
            for m in group
            if m.get("tmdb_id")
        ]
        preloaded = catalog.cached(all_ids)
        membership = db.membership(rail_ids)

        def _prepare_home_films(summaries, *, fetch_localized=False):
            presented = catalog.present(
                summaries,
                locale,
                fetch=fetch_localized,
                preloaded=None if fetch_localized else preloaded,
                title_language=t_lang,
            )
            prepared = []
            for m in presented:
                lib = membership.get(m["tmdb_id"])
                score = m.get("score_percent")
                prepared.append(
                    dict(
                        m,
                        id=m["tmdb_id"],
                        vote_average=round(score / 10.0, 1) if score else None,
                        in_library=bool(lib),
                        local_id=lib["id"] if lib else None,
                    )
                )
            return prepared

        spotlight_films = _prepare_home_films(
            raw_rails[0], fetch_localized=(locale != "en" and not app.config.get("TESTING"))
        )
        trending_films, popular_films, now_playing_films, top_rated_films = (
            _prepare_home_films(s) for s in raw_rails[1:]
        )
        if not spotlight_films and trending_films:
            spotlight_films = trending_films[:4]

        recent_library = catalog.present(
            recent_rows, locale, preloaded=preloaded, title_language=t_lang
        )
        watchlist_films = catalog.present(
            watchlist_rows, locale, preloaded=preloaded, title_language=t_lang
        )
        top_library_films = catalog.present(
            top_library_rows, locale, preloaded=preloaded, title_language=t_lang
        )
        library_stats = db.library_stats()
        home_backdrop = None
        if spotlight_films:
            first = spotlight_films[0]
            if first.get("backdrop_url") or first.get("poster_url"):
                home_backdrop = {
                    "url": first.get("backdrop_url") or first.get("poster_url"),
                    "title": first["title"],
                }
        if not home_backdrop and recent_library:
            for item in recent_library:
                if item.get("backdrop_url"):
                    home_backdrop = {"url": item["backdrop_url"], "title": item["title"]}
                    break
        return render_template(
            "home.html",
            spotlight_films=spotlight_films,
            trending_films=trending_films,
            popular_films=popular_films,
            now_playing_films=now_playing_films,
            top_rated_films=top_rated_films,
            recent_library=recent_library,
            watchlist_films=watchlist_films,
            top_library_films=top_library_films,
            library_stats=library_stats,
            home_backdrop=home_backdrop,
        )

    def is_sample_mode_active():
        # Retired automatic sample preview on first launch; replaced by the
        # user-driven Starter Film Picker (/starter). Keep opt-in ?sample=1 only.
        if request.args.get("sample") != "1":
            return False
        if cloud.current().owner is not None:
            return False
        if db.query("SELECT 1 FROM movies LIMIT 1"):
            return False
        return True

    def mark_starter_seen():
        device_db.execute(
            "INSERT OR REPLACE INTO settings(key,value) VALUES ('starter_picker_seen','1')"
        )
        device_db.execute(
            "INSERT OR REPLACE INTO settings(key,value) VALUES ('sample_library_dismissed','1')"
        )
        _bump_library_revision()

    def dismiss_sample_mode():
        if app.config.get("ANDROID_APP") or app.config.get("DESKTOP_APP"):
            device_db.execute(
                "INSERT OR REPLACE INTO settings(key,value) VALUES ('sample_library_dismissed','1')"
            )
            _bump_library_revision()

    @app.get("/")
    def index():
        if request.args.get("guest") == "1" and app.config.get("ANDROID_APP"):
            dismiss_sample_mode()
            return redirect(url_for("index"), code=303)
        status = request.args.get("status", "all")
        status = (
            status
            if status in ("all", "Watchlist", "Watched", "favorite", "trash")
            else "all"
        )
        sort = request.args.get("sort", "")
        sort = sort if sort in SORT_SQL else ""
        query = request.args.get("q", "").strip()[:200]
        if is_sample_mode_active() and status != "trash":
            locale = content_locale()
            t_lang = title_language()
            all_sample = sample_movies(locale, title_language=t_lang)
            custom_shelves = sample_shelves(locale)
            raw_shelf = request.args.get("shelf", "").strip()
            active_shelf_id = None
            if raw_shelf.isascii() and raw_shelf.isdecimal():
                cand_shelf = int(raw_shelf)
                if any(sh["id"] == cand_shelf for sh in custom_shelves):
                    active_shelf_id = cand_shelf
            filtered_sample = filter_sample_movies(
                all_sample,
                custom_shelves,
                status=status,
                shelf_id=active_shelf_id,
                query=query,
                sort=sort,
            )
            hero_pick = all_sample[0]
            library_backdrop = {
                "url": hero_pick["backdrop_url"],
                "title": hero_pick["title"],
                "year": hero_pick.get("year"),
                "movie_id": hero_pick["id"],
                "tmdb_id": hero_pick["tmdb_id"],
            }
            cookie_view = request.cookies.get("mml_view", "cards")
            library_view = (
                cookie_view if cookie_view in ("shelf", "posters", "cards") else "cards"
            )
            return render_template(
                "index.html",
                movies=filtered_sample,
                stats=sample_library_stats(all_sample),
                status_filter=status,
                sort=sort,
                sorts=SORTS,
                query=query,
                count=len(filtered_sample),
                page=1,
                pages=1,
                library_backdrop=library_backdrop,
                custom_shelves=custom_shelves,
                active_shelf_id=active_shelf_id,
                library_view=library_view,
                is_sample_mode=True,
            )
        custom_shelves = db.list_shelves() if status != "trash" else []
        raw_shelf = request.args.get("shelf", "").strip()
        active_shelf_id = None
        if status != "trash" and raw_shelf.isascii() and raw_shelf.isdecimal():
            cand_shelf = int(raw_shelf)
            if any(sh["id"] == cand_shelf for sh in custom_shelves):
                active_shelf_id = cand_shelf
        clauses = [
            "deleted_at IS NOT NULL" if status == "trash" else "deleted_at IS NULL"
        ]
        params = []
        if status in ("Watchlist", "Watched"):
            clauses.append("status=?")
            params.append(status)
        elif status == "favorite":
            clauses.append("favorite=1")
        if active_shelf_id is not None:
            clauses.append(
                "id IN (SELECT movie_id FROM shelf_movies WHERE shelf_id=?)"
            )
            params.append(active_shelf_id)
        locale = content_locale()
        if query:
            if locale != "en" and locale in LOCALE_META:
                json_path = f"$.locales.{locale}.title"
                clauses.append("""(search_fold(title) LIKE search_fold(?) ESCAPE '\\' OR EXISTS (
                    SELECT 1 FROM movie_metadata c WHERE c.tmdb_id=movies.tmdb_id AND (
                    search_fold(c.english_title) LIKE search_fold(?) ESCAPE '\\' OR
                    search_fold(c.original_title) LIKE search_fold(?) ESCAPE '\\' OR
                    search_fold(c.turkish_title) LIKE search_fold(?) ESCAPE '\\' OR
                    search_fold(json_extract(c.data_json, ?)) LIKE search_fold(?) ESCAPE '\\')))""")
                pattern = (
                    "%"
                    + query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
                    + "%"
                )
                params.extend([pattern, pattern, pattern, pattern, json_path, pattern])
            else:
                clauses.append("""(search_fold(title) LIKE search_fold(?) ESCAPE '\\' OR EXISTS (
                    SELECT 1 FROM movie_metadata c WHERE c.tmdb_id=movies.tmdb_id AND (
                    search_fold(c.english_title) LIKE search_fold(?) ESCAPE '\\' OR
                    search_fold(c.original_title) LIKE search_fold(?) ESCAPE '\\' OR
                    search_fold(c.turkish_title) LIKE search_fold(?) ESCAPE '\\')))""")
                pattern = (
                    "%"
                    + query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
                    + "%"
                )
                params.extend([pattern] * 4)
        where = " AND ".join(clauses)
        count = db.query("SELECT COUNT(*) total FROM movies WHERE " + where, *params)[
            0
        ]["total"]
        page_size = 120 if active_shelf_id is not None else 36
        pages = max(1, (count + page_size - 1) // page_size)
        page = integer(request.args.get("page"), maximum=pages)
        if active_shelf_id is not None and not sort:
            order_clause = (
                "(SELECT sm.position FROM shelf_movies sm "
                "WHERE sm.shelf_id=? AND sm.movie_id=movies.id) ASC, id ASC"
            )
            movie_query_params = [*params, active_shelf_id, page_size, (page - 1) * page_size]
        else:
            order_clause = SORT_SQL[sort]
            movie_query_params = [*params, page_size, (page - 1) * page_size]
        movies = db.query(
            "SELECT * FROM movies WHERE "
            + where
            + " ORDER BY "
            + order_clause
            + " LIMIT ? OFFSET ?",
            *movie_query_params,
        )
        shelf_extra_ids = set()
        if status != "trash" and active_shelf_id is None and page == 1 and custom_shelves:
            loaded_ids = {m["id"] for m in movies}
            wanted_ids = []
            seen_wanted = set()
            for sh in custom_shelves:
                for mid in sh.get("movie_ids") or ():
                    if mid not in loaded_ids and mid not in seen_wanted:
                        seen_wanted.add(mid)
                        wanted_ids.append(mid)
            if wanted_ids:
                placeholders = ",".join("?" for _ in wanted_ids)
                extra_movies = db.query(
                    "SELECT * FROM movies WHERE "
                    + where
                    + f" AND id IN ({placeholders}) ORDER BY "
                    + order_clause,
                    *params,
                    *wanted_ids,
                )
                for em in extra_movies:
                    shelf_extra_ids.add(em["id"])
                    movies.append(em)
        t_lang = title_language()
        poster_locale = locale if (locale != "en" and t_lang == "localized") else None
        stats = db.library_stats()
        pool = []
        library_backdrop = None
        if status != "trash":
            pool = db.query(
                "SELECT id,title,year,tmdb_id,poster_path FROM movies "
                "WHERE deleted_at IS NULL AND (favorite=1 OR rating>=8) "
                "ORDER BY favorite DESC, COALESCE(rating,0) DESC, id DESC LIMIT 16"
            )
        all_ids = [
            m.get("tmdb_id")
            for m in (*movies, *pool)
            if m.get("tmdb_id")
        ]
        preloaded = catalog.cached(all_ids)
        pending = catalog.schedule(
            movies, preloaded=preloaded, poster_locale=poster_locale
        )
        if pool:
            catalog.schedule(pool, preloaded=preloaded, poster_locale=None)
            candidates = [
                m
                for m in catalog.present(
                    pool, locale, preloaded=preloaded, title_language=t_lang
                )
                if m.get("backdrop_url")
            ]
            if candidates:
                last_id = session.get("last_library_backdrop_id")
                fresh = [m for m in candidates if m["id"] != last_id]
                chosen = secrets.choice(fresh or candidates)
                session["last_library_backdrop_id"] = chosen["id"]
                library_backdrop = {
                    "url": chosen["backdrop_url"],
                    "title": chosen["title"],
                    "year": chosen.get("year"),
                    "movie_id": chosen["id"],
                }
        _auto_warm_media()
        cookie_view = request.cookies.get("mml_view", "cards")
        library_view = cookie_view if cookie_view in ("shelf", "posters", "cards") else "cards"
        return render_template(
            "index.html",
            movies=[
                dict(
                    m,
                    metadata_pending=(
                        m.get("tmdb_id") in pending
                        or bool(m.get("catalog_pending"))
                        or (bool(m.get("tmdb_id")) and m.get("tmdb_id") not in preloaded)
                    ),
                    shelf_extra=m["id"] in shelf_extra_ids,
                )
                for m in catalog.present(
                    movies, locale, preloaded=preloaded, title_language=t_lang
                )
            ],
            stats=stats,
            status_filter=status,
            sort=sort,
            sorts=SORTS,
            query=query,
            count=count,
            page=page,
            pages=pages,
            library_backdrop=library_backdrop,
            custom_shelves=custom_shelves,
            active_shelf_id=active_shelf_id,
            library_view=library_view,
        )

    @app.get("/api/shelves")
    def api_shelves():
        locale = content_locale()
        t_lang = title_language()
        rows = db.query(
            "SELECT id,title,year,genre,status,rating,favorite,tmdb_id,poster_path,catalog_pending "
            "FROM movies WHERE deleted_at IS NULL ORDER BY order_key DESC, id DESC LIMIT 500"
        )
        presented = catalog.present(rows, locale, title_language=t_lang)
        cat_info = db.genre_shelf_buckets(locale=locale)
        return jsonify(
            shelves=db.list_shelves(),
            max_shelves=MAX_SHELVES,
            categories=cat_info["categories"],
            unplaced_total=cat_info["unplaced_total"],
            placed_total=cat_info["placed_total"],
            movies=[
                {
                    "id": m["id"],
                    "title": m["title"],
                    "search_title": m.get("search_title") or m["title"],
                    "year": m.get("year"),
                    "genre": m.get("genre") or "",
                    "rating": m.get("rating"),
                    "poster_path": m.get("poster_path") or "",
                }
                for m in presented
            ],
        )

    def _mark_shelves_dirty():
        try:
            library = cloud.current()
            if library.owner:
                library.shelves.mark_dirty()
                cloud.wake.set()
        except Exception:
            pass

    @app.post("/shelves")
    def create_shelf():
        payload = request.get_json(silent=True) if request.is_json else None
        name = (
            payload.get("name", "")
            if isinstance(payload, dict)
            else request.form.get("name", "")
        )
        try:
            shelf = db.create_shelf(name)
        except ValueError as error:
            return jsonify(error=t(str(error))), 422
        _mark_shelves_dirty()
        cat_info = db.genre_shelf_buckets(locale=content_locale())
        return (
            jsonify(
                ok=True,
                shelf=shelf,
                shelves=db.list_shelves(),
                categories=cat_info["categories"],
                unplaced_total=cat_info["unplaced_total"],
                placed_total=cat_info["placed_total"],
            ),
            201,
        )

    def _sync_shared_shelves_if_public():
        _mark_shelves_dirty()
        try:
            status = cloud.status()
            library = cloud.current()
            if (
                status.get("signed_in")
                and library.owner
                and library.sharing.ready
                and status.get("sharing", {}).get("is_public")
                and (status.get("profile") or {}).get("showcase", {}).get("show_shelves")
            ):
                library.sharing.queue("update", status["profile"])
                cloud.wake.set()
        except Exception:
            pass

    @app.post("/shelves/<int:shelf_id>/rename")
    def rename_shelf(shelf_id):
        payload = request.get_json(silent=True) if request.is_json else None
        name = (
            payload.get("name", "")
            if isinstance(payload, dict)
            else request.form.get("name", "")
        )
        try:
            shelf = db.rename_shelf(shelf_id, name)
        except ValueError as error:
            code = 404 if "not found" in str(error).lower() else 422
            return jsonify(error=t(str(error))), code
        _sync_shared_shelves_if_public()
        return jsonify(ok=True, shelf=shelf, shelves=db.list_shelves())

    @app.post("/shelves/<int:shelf_id>/delete")
    def delete_shelf(shelf_id):
        if not db.delete_shelf(shelf_id):
            return jsonify(error=t("Shelf not found.")), 404
        _sync_shared_shelves_if_public()
        cat_info = db.genre_shelf_buckets(locale=content_locale())
        return jsonify(
            ok=True,
            shelves=db.list_shelves(),
            categories=cat_info["categories"],
            unplaced_total=cat_info["unplaced_total"],
            placed_total=cat_info["placed_total"],
        )

    @app.post("/shelves/auto-categorize")
    def auto_categorize_shelves():
        payload = request.get_json(silent=True) if request.is_json else None
        raw_genres = (
            payload.get("genres", [])
            if isinstance(payload, dict)
            else request.form.getlist("genres")
        )
        if not isinstance(raw_genres, list):
            return jsonify(error=t("Choose at least one genre.")), 422
        locale = content_locale()
        try:
            result = db.create_category_shelves(raw_genres, locale=locale)
        except ValueError as error:
            return jsonify(error=t(str(error))), 422
        _sync_shared_shelves_if_public()
        cat_info = db.genre_shelf_buckets(locale=locale)
        return (
            jsonify(
                ok=True,
                created_count=result["created_count"],
                assigned_count=result["assigned_count"],
                first_shelf_id=result["first_shelf_id"],
                shelves=result["shelves"],
                categories=cat_info["categories"],
                unplaced_total=cat_info["unplaced_total"],
                placed_total=cat_info["placed_total"],
            ),
            201,
        )

    @app.post("/shelves/<int:shelf_id>/movies")
    def set_shelf_movies(shelf_id):
        payload = request.get_json(silent=True) if request.is_json else None
        move = False
        if isinstance(payload, dict):
            raw_ids = payload.get("movie_ids", [])
            move = bool(payload.get("move"))
        else:
            raw_text = request.form.get("movie_ids", "[]")
            move = request.form.get("move") in ("1", "true", "yes")
            try:
                raw_ids = json.loads(raw_text)
            except ValueError:
                return jsonify(error=t("Invalid movie list.")), 422
        if not isinstance(raw_ids, list):
            return jsonify(error=t("Invalid movie list.")), 422
        try:
            shelf = db.set_shelf_movies(shelf_id, raw_ids, move=move)
        except ShelfConflictError as error:
            return jsonify(error=str(error), conflicts=error.conflicts), 409
        except ValueError as error:
            return jsonify(error=t(str(error))), 404
        _sync_shared_shelves_if_public()
        cat_info = db.genre_shelf_buckets(locale=content_locale())
        return jsonify(
            ok=True,
            shelf=shelf,
            shelves=db.list_shelves(),
            categories=cat_info["categories"],
            unplaced_total=cat_info["unplaced_total"],
            placed_total=cat_info["placed_total"],
        )

    @app.post("/shelves/reorder")
    def reorder_shelves():
        payload = request.get_json(silent=True) if request.is_json else None
        if isinstance(payload, dict):
            raw_ids = payload.get("shelf_ids", [])
        else:
            try:
                raw_ids = json.loads(request.form.get("shelf_ids", "[]"))
            except ValueError:
                return jsonify(error=t("Invalid shelf order.")), 422
        if not isinstance(raw_ids, list):
            return jsonify(error=t("Invalid shelf order.")), 422
        shelves = db.reorder_shelves(raw_ids)
        _sync_shared_shelves_if_public()
        return jsonify(ok=True, shelves=shelves)

    @app.post("/api/library/reorder")
    def reorder_library():
        payload = request.get_json(silent=True) if request.is_json else None
        if not isinstance(payload, dict) or not isinstance(payload.get("movie_ids"), list):
            return jsonify(error=t("Invalid movie list.")), 422
        raw_ids = payload.get("movie_ids") or []
        raw_shelf = payload.get("shelf_id")
        if raw_shelf not in (None, ""):
            try:
                shelf_id = int(raw_shelf)
                if shelf_id < 1:
                    raise ValueError
            except (TypeError, ValueError):
                return jsonify(error=t("Shelf not found.")), 404
            try:
                shelf = db.set_shelf_movies(shelf_id, raw_ids)
            except ValueError as error:
                return jsonify(error=t(str(error))), 404
            _sync_shared_shelves_if_public()
            return jsonify(ok=True, shelf=shelf)
        db.reorder_library_movies(raw_ids)
        _mark_shelves_dirty()
        return jsonify(ok=True)

    @app.get("/api/library/metadata")
    def library_metadata():
        raw_ids = request.args.getlist("id")
        if (
            not raw_ids
            or len(raw_ids) > 36
            or any(
                not value.isascii() or not value.isdecimal() or len(value) > 10
                for value in raw_ids
            )
        ):
            abort(400, "Choose a valid movie.")
        ids = list(dict.fromkeys(int(value) for value in raw_ids))
        rows = db.query(
            "SELECT * FROM movies WHERE deleted_at IS NULL AND id IN ("
            + ",".join("?" for _ in ids)
            + ")",
            *ids,
        )
        locale = content_locale()
        t_lang = title_language()
        poster_locale = locale if (locale != "en" and t_lang == "localized") else None
        preloaded = catalog.cached([r["tmdb_id"] for r in rows if r.get("tmdb_id")])
        scheduled = catalog.schedule(rows, preloaded=preloaded, poster_locale=poster_locale)
        # Re-read rows if schedule() immediately backfilled cached metadata
        if any(r.get("catalog_pending") and r.get("tmdb_id") in preloaded for r in rows):
            rows = db.query(
                "SELECT * FROM movies WHERE deleted_at IS NULL AND id IN ("
                + ",".join("?" for _ in ids)
                + ")",
                *ids,
            )
        with catalog.state_lock:
            pending = set(catalog.pending) | set(scheduled)
        return jsonify(
            language=locale,
            movies=[
                {
                    "id": m["id"],
                    "title": m["title"],
                    "search_title": m["search_title"],
                    "year": m.get("year"),
                    "poster_url": m.get("poster_path") or "",
                    "backdrop_url": m.get("backdrop_url") or "",
                    "score_percent": m.get("score_percent"),
                    "pending": (
                        m.get("tmdb_id") in pending
                        or bool(m.get("catalog_pending"))
                    ),
                }
                for m in catalog.present(
                    rows, locale, preloaded=preloaded, title_language=t_lang
                )
            ],
        )

    def profession(department):
        return {
            "Acting": "Actor",
            "Directing": "Director",
            "Production": "Producer",
            "Writing": "Writer",
            "Sound": "Sound",
            "Camera": "Cinematographer",
            "Editing": "Editor",
        }.get(department, department or "Film professional")

    def selected_categories():
        allowed = ("movie", "actor", "director", "company")
        if "filters" in request.args:
            return [key for key in allowed if key in request.args.getlist("category")]
        return {
            "movie": ["movie"],
            "person": ["actor", "director"],
            "company": ["company"],
        }.get(request.args.get("type"), ["movie", "actor", "director"])

    def _overlay_localized_overviews(primary_items, loc_items, locale="tr"):
        loc_by_id = {
            m.get("id"): m
            for m in (loc_items or [])
            if isinstance(m, dict) and m.get("id")
        }
        if not loc_by_id:
            return primary_items
        merged = []
        for item in primary_items or []:
            if not isinstance(item, dict):
                merged.append(item)
                continue
            loc_item = loc_by_id.get(item.get("id"))
            if loc_item:
                copy = dict(item)
                loc_ov = (loc_item.get("overview") or "").strip()
                if loc_ov:
                    copy["overview"] = loc_ov
                if (copy.get("original_language") or "").lower() == locale:
                    if loc_item.get("title"):
                        copy["title"] = loc_item["title"]
                    if loc_item.get("poster_path"):
                        copy["poster_path"] = loc_item["poster_path"]
                merged.append(copy)
            else:
                merged.append(item)
        return merged

    def search_data(query, kind, page, categories=None, locale=None, title_lang=None, p_lang=None, need_overviews=True):
        locale = locale or content_locale()
        title_lang = title_lang or title_language()
        p_lang = p_lang or provider_language()
        if kind == "all":
            # All shares the same role filter and cache as Actors & Directors.
            categories = (
                categories if categories is not None else ["movie", "actor", "director"]
            )
            sources = []
            if "movie" in categories:
                sources.append(("movie", "Movies"))
            if "actor" in categories or "director" in categories:
                sources.append(("person", "Actors & Directors"))
            if "company" in categories:
                sources.append(("company", "Companies"))
            if not sources:
                return {
                    "results": [],
                    "page": page,
                    "pages": 0,
                    "total": 0,
                    "warnings": [],
                }
            groups, warnings, failures = [], [], []
            with ThreadPoolExecutor(max_workers=len(sources)) as pool:
                searches = [
                    (
                        label,
                        pool.submit(
                            search_data,
                            query,
                            source,
                            page,
                            categories,
                            locale,
                            title_lang,
                            p_lang,
                            need_overviews,
                        ),
                    )
                    for source, label in sources
                ]
                for label, future in searches:
                    try:
                        groups.append(future.result())
                    except TMDBError as exc:
                        failures.append(exc)
                        warnings.append(f"{t(label)}: {t(str(exc))}")
            if not groups:
                raise failures[0]
            results = [
                item
                for row in zip_longest(*(group["results"] for group in groups))
                for item in row
                if item is not None
            ]
            return {
                "results": results,
                "page": page,
                "pages": max(group["pages"] for group in groups),
                "total": len(results),
                "warnings": warnings,
            }
        if kind not in ("movie", "person", "company"):
            abort(400, "Choose All, Movies, Actors & Directors or Companies.")
        departments = ()
        if kind == "person":
            categories = categories if categories is not None else ["actor", "director"]
            departments = tuple(
                role
                for key, role in (("actor", "Acting"), ("director", "Directing"))
                if key in categories
            )
        source = kind
        params = {"query": query, "page": page}
        if kind != "company":
            params.update(language=p_lang, include_adult="false")
        if kind == "movie" and need_overviews and locale != "en" and p_lang == "en-US":
            loc_params = dict(params, language=get_locale_meta(locale)["tmdb"])
            with ThreadPoolExecutor(max_workers=2) as pool:
                fut_en = pool.submit(tmdb.get, "search/" + source, **params)
                fut_loc = pool.submit(tmdb.get, "search/" + source, **loc_params)
                data = fut_en.result()
                try:
                    loc_data = fut_loc.result()
                except TMDBError:
                    loc_data = {}
            raw_movies = _overlay_localized_overviews(
                data.get("results", []), loc_data.get("results", []), locale=locale
            )
        else:
            data = tmdb.get("search/" + source, **params)
            raw_movies = data.get("results", [])
        if kind == "movie":
            results = annotate(
                unique_movies(raw_movies, locale, title_lang)
            )
        else:
            results, seen = [], set()
            for item in data.get("results", []):
                if departments and item.get("known_for_department") not in departments:
                    continue
                if item["id"] in seen:
                    continue
                seen.add(item["id"])
                results.append(
                    {
                        "id": item["id"],
                        "name": item["name"],
                        "role_label": profession(item.get("known_for_department"))
                        if source == "person"
                        else "Company",
                        "image": image_url(
                            item.get("profile_path") or item.get("logo_path"), "w185"
                        ),
                        "description": ", ".join(
                            display_summary(
                                dict(m, title=m.get("title", "")),
                                locale,
                                title_language=title_lang,
                            )["title"]
                            for m in item.get("known_for", [])
                            if m.get("media_type") == "movie"
                        ),
                    }
                )
        for result in results:
            result["kind"] = source
        return {
            "results": results,
            "page": page,
            "pages": min(data.get("total_pages", 1), 500),
            "total": len(results) if departments else data.get("total_results", 0),
            "warnings": [],
        }

    @app.get("/search")
    def search():
        query = request.args.get("q", "").strip()[:200]
        kind = request.args.get("type", "all")
        if kind not in ("all", "movie", "person", "company"):
            kind = "all"
        data, error = (
            {"results": [], "page": 1, "pages": 0, "total": 0, "warnings": []},
            None,
        )
        selected = selected_categories()
        if "filters" in request.args:
            kind = "all"
        if query and not selected:
            error = "Select at least one category to search."
        elif query:
            try:
                data = search_data(
                    query, kind, integer(request.args.get("page")), selected
                )
            except TMDBError as exc:
                error = str(exc)
        return render_template(
            "search.html",
            query=query,
            kind=kind,
            selected_categories=selected,
            error=error,
            **data,
        )

    @app.get("/api/suggestions")
    def suggestions():
        query = request.args.get("q", "").strip()[:200]
        if len(query) < 2:
            return jsonify(results=[])
        kind = request.args.get("type", "all")
        if "filters" in request.args:
            kind = "all"
        data = search_data(query, kind, 1, selected_categories(), need_overviews=False)
        return jsonify(
            results=[
                {
                    "kind": m.get("kind", "movie"),
                    "label": m.get("title") or m.get("name"),
                    "subtitle": t(m.get("role_label", "Movie"))
                    + (
                        " · " + str(m.get("year") or m.get("description"))
                        if m.get("year") or m.get("description")
                        else ""
                    ),
                    "image": m.get("poster_url") or m.get("image") or "",
                    "url": url_for("catalog_movie", tmdb_id=m["tmdb_id"])
                    if m["kind"] == "movie"
                    else url_for("entity", kind=m["kind"], entity_id=m["id"]),
                }
                for m in data["results"][:6]
            ]
        )

    @app.get("/api/command-search")
    def command_search():
        query = request.args.get("q", "").strip()[:200]
        if len(query) < 2:
            return jsonify(library=[], catalog=[])
        pattern = (
            "%"
            + query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            + "%"
        )
        locale = content_locale()
        if locale != "en" and locale in LOCALE_META:
            local_rows = db.query(
                """SELECT * FROM movies WHERE deleted_at IS NULL AND (
                    search_fold(title) LIKE search_fold(?) ESCAPE '\\' OR EXISTS (
                        SELECT 1 FROM movie_metadata c WHERE c.tmdb_id=movies.tmdb_id AND (
                            search_fold(c.english_title) LIKE search_fold(?) ESCAPE '\\' OR
                            search_fold(c.original_title) LIKE search_fold(?) ESCAPE '\\' OR
                            search_fold(c.turkish_title) LIKE search_fold(?) ESCAPE '\\' OR
                            search_fold(json_extract(c.data_json, ?)) LIKE search_fold(?) ESCAPE '\\'
                        )
                    )
                ) ORDER BY favorite DESC, order_key DESC LIMIT 6""",
                pattern,
                pattern,
                pattern,
                pattern,
                f"$.locales.{locale}.title",
                pattern,
            )
        else:
            local_rows = db.query(
                """SELECT * FROM movies WHERE deleted_at IS NULL AND (
                    search_fold(title) LIKE search_fold(?) ESCAPE '\\' OR EXISTS (
                        SELECT 1 FROM movie_metadata c WHERE c.tmdb_id=movies.tmdb_id AND (
                            search_fold(c.english_title) LIKE search_fold(?) ESCAPE '\\' OR
                            search_fold(c.original_title) LIKE search_fold(?) ESCAPE '\\' OR
                            search_fold(c.turkish_title) LIKE search_fold(?) ESCAPE '\\'
                        )
                    )
                ) ORDER BY favorite DESC, order_key DESC LIMIT 6""",
                pattern,
                pattern,
                pattern,
                pattern,
            )
        local_items = [
            {
                "id": m["id"],
                "tmdb_id": m.get("tmdb_id"),
                "title": m["title"],
                "year": m.get("year"),
                "status": m["status"],
                "rating": m.get("rating"),
                "favorite": bool(m.get("favorite")),
                "poster_path": m.get("poster_path"),
                "url": url_for("movie", movie_id=m["id"]),
            }
            for m in catalog.present(
                local_rows, content_locale(), title_language=title_language()
            )
        ]
        catalog_items = []
        try:
            remote_data = search_data(
                query, "all", 1, ["movie", "actor", "director", "company"]
            )
            for item in remote_data.get("results", [])[:8]:
                if item.get("kind") == "movie":
                    lib = item.get("library")
                    catalog_items.append(
                        {
                            "kind": "movie",
                            "tmdb_id": item["tmdb_id"],
                            "title": item["title"],
                            "year": item.get("year"),
                            "score_percent": item.get("score_percent"),
                            "poster_url": item.get("poster_url"),
                            "url": url_for("catalog_movie", tmdb_id=item["tmdb_id"]),
                            "library": {"id": lib["id"], "status": lib["status"]}
                            if lib
                            else None,
                        }
                    )
                else:
                    catalog_items.append(
                        {
                            "kind": item["kind"],
                            "id": item["id"],
                            "name": item["name"],
                            "role_label": t(item.get("role_label", "Person")),
                            "subtitle": item.get("description") or "",
                            "image": item.get("image"),
                            "url": url_for(
                                "entity", kind=item["kind"], entity_id=item["id"]
                            ),
                        }
                    )
        except TMDBError:
            pass
        return jsonify(library=local_items, catalog=catalog_items)

    def download_poster(tmdb_id, remote):
        if not remote:
            return None
        folder = Path(app.config["DATA_DIR"]) / "posters"
        folder.mkdir(parents=True, exist_ok=True)
        target = folder / f"{tmdb_id}.jpg"
        if target.exists():
            return f"/posters/{target.name}"
        temp = None
        try:
            with urlopen(remote, timeout=5) as response:
                image = response.read(5 * 1024 * 1024 + 1)
                if len(image) > 5 * 1024 * 1024 or not response.headers.get(
                    "Content-Type", ""
                ).startswith("image/"):
                    return remote
            with tempfile.NamedTemporaryFile(dir=folder, delete=False) as output:
                temp = Path(output.name)
                output.write(image)
            os.replace(temp, target)
            media.note_saved(target.name)
            return f"/posters/{target.name}"
        except OSError:
            return remote
        finally:
            if temp and temp.exists():
                temp.unlink()

    @app.get("/posters/<path:filename>")
    def poster_file(filename):
        return send_from_directory(
            Path(app.config["DATA_DIR"]) / "posters", filename, max_age=2592000
        )

    def catalog_details(tmdb_id):
        return catalog.details(tmdb_id)

    poster_executor = None
    poster_executor_lock = Lock()

    def queue_poster_download(target_db, movie_id, tmdb_id, remote):
        nonlocal poster_executor
        if not remote:
            return
        if app.config.get("TESTING"):
            return

        def _cache():
            local_path = download_poster(tmdb_id, remote)
            if local_path and local_path.startswith("/posters/"):
                try:
                    target_db.execute(
                        "UPDATE movies SET poster_path=? WHERE id=? AND poster_path=?",
                        local_path,
                        movie_id,
                        remote,
                    )
                except Exception:
                    pass

        try:
            with poster_executor_lock:
                if poster_executor is None:
                    poster_executor = ThreadPoolExecutor(
                        max_workers=2, thread_name_prefix="poster-cache"
                    )
                poster_executor.submit(_cache)
        except RuntimeError:
            pass

    def add_from_tmdb(status):
        try:
            tmdb_id = int(request.form.get("movie_id", ""))
            if tmdb_id < 1:
                raise ValueError
        except ValueError:
            abort(400, "Choose a valid movie.")
        active_db = cloud.current().db
        with locks[tmdb_id % len(locks)]:
            existing = db.query("SELECT * FROM movies WHERE tmdb_id=?", tmdb_id)
            if existing:
                db.restore(existing[0]["id"])
                movie_id, created = existing[0]["id"], False
            else:
                details = catalog_details(tmdb_id)
                remote_poster = details["poster_url"]
                poster_value = (
                    download_poster(tmdb_id, remote_poster)
                    if app.config.get("TESTING")
                    else remote_poster
                )
                values = {
                    k: details.get(k)
                    for k in (
                        "title",
                        "year",
                        "genre",
                        "overview",
                        "runtime",
                        "director",
                        "score_percent",
                    )
                }
                dateless = request.form.get("dateless") == "1"
                values.update(
                    tmdb_id=tmdb_id,
                    status=status,
                    watched_date=None
                    if (status != "Watched" or dateless)
                    else date.today().isoformat(),
                    poster_path=poster_value,
                    cast_list=", ".join(details["cast"]),
                    entities_json=json.dumps(details["entities"]),
                )
                movie_id, created = db.add_tmdb(values)
                dismiss_sample_mode()
                if created and not app.config.get("TESTING"):
                    if remote_poster:
                        queue_poster_download(active_db, movie_id, tmdb_id, remote_poster)
                    if details.get("backdrop_url"):
                        media.queue("backdrop", tmdb_id, details["backdrop_url"])
        if wants_json():
            saved_row = db.movie(movie_id)
            return jsonify(
                id=movie_id,
                created=created,
                status=saved_row["status"],
                watched_date=saved_row["watched_date"],
                title=saved_row["title"],
                edit_url=url_for(
                    "edit", movie_id=movie_id, next=safe_path(request.form.get("next"))
                ),
            )
        flash(
            "Movie added to your library."
            if created
            else "Movie is already in your library."
        )
        return redirect(safe_path(request.form.get("next"), f"/movie/{movie_id}"))

    @app.post("/add_from_catalog")
    def add_from_catalog():
        return add_from_tmdb("Watchlist")

    @app.post("/add_watched_from_catalog")
    def add_watched_from_catalog():
        return add_from_tmdb("Watched")

    @app.get("/catalog_movie/<int:tmdb_id>")
    def catalog_movie(tmdb_id):
        locale = content_locale()
        t_lang = title_language()
        raw_details = catalog_details(tmdb_id)
        if locale != "en" and t_lang == "localized" and catalog.background:
            catalog.localized_poster(tmdb_id, locale)
        details = catalog.present([raw_details], locale, title_language=t_lang)[0]
        details["library"] = db.membership([tmdb_id]).get(tmdb_id)
        details["backdrop_url"] = safe_backdrop_url(details.get("backdrop_url"))
        return render_template("catalog_movie.html", movie=details, tmdb=details)

    @app.get("/movie/<int:movie_id>")
    def movie(movie_id):
        row = db.movie(movie_id)
        if not row:
            abort(404, "This movie is not in your active library.")
        row, details = catalog.library_detail(
            row, content_locale(), title_language=title_language()
        )
        details["backdrop_url"] = safe_backdrop_url(details.get("backdrop_url"))
        return render_template("movie.html", movie=row, tmdb=details)

    @app.get("/stats")
    def stats():
        # `db` always resolves to the library bound for this request (account or guest).
        raw_year = (request.args.get("year") or "").strip().lower()
        selected_year = None
        if raw_year.isdigit():
            parsed = int(raw_year)
            if 1800 <= parsed <= 2200:
                selected_year = parsed
        stats_scope = "year" if selected_year is not None else "all"
        if is_sample_mode_active():
            locale = content_locale()
            sample_rows = sample_movies(locale, title_language=title_language())
            data = compute_cinema_stats(db, year=selected_year, rows=sample_rows, scope=stats_scope)
            stats_view = build_stats_view_extras(db, data, rows=sample_rows)
            sample_by_id = {m["id"]: m for m in sample_rows}
            for film in (data.get("records") or {}).values():
                if isinstance(film, dict) and film.get("id") in sample_by_id:
                    film["backdrop_url"] = sample_by_id[film["id"]].get("backdrop_url")
            hero_pick = sample_rows[0]
            stats_backdrop = {
                "url": hero_pick["backdrop_url"],
                "title": hero_pick["title"],
                "year": hero_pick.get("year"),
                "movie_id": hero_pick["id"],
                "tmdb_id": hero_pick["tmdb_id"],
            }
            sample_achievements = compute_achievements(
                db,
                stats=data if stats_scope == "all" else None,
                rows=sample_rows,
                custom_shelves_count=0,
            )
            return render_template(
                "stats.html",
                stats=data,
                stats_backdrop=stats_backdrop,
                stats_view=stats_view,
                achievements=sample_achievements,
                pinned_badges=[],
                max_showcase_badges=MAX_SHOWCASE_BADGES,
                signed_in=False,
                is_sample_mode=True,
            )
        locale = content_locale()
        t_lang = title_language()
        stats_cache_key = (cloud.scope(), stats_scope, selected_year, locale, t_lang)
        cached_stats = None
        if not app.config.get("TESTING"):
            with _stats_cache_lock:
                entry = _stats_cache.get(stats_cache_key)
                if entry and entry[0] == _library_rev[0] and entry[1] > time.monotonic():
                    cached_stats = (entry[2], entry[3])
        if cached_stats is not None:
            data, stats_view = cached_stats
        else:
            data = compute_cinema_stats(db, year=selected_year, scope=stats_scope)
            stats_view = build_stats_view_extras(db, data)
            if not app.config.get("TESTING"):
                with _stats_cache_lock:
                    _stats_cache[stats_cache_key] = (
                        _library_rev[0],
                        time.monotonic() + 300.0,
                        data,
                        stats_view,
                    )
        # Enrich archive milestone records with cached backdrops (zero network calls).
        record_ids = [
            film["id"]
            for film in (data.get("records") or {}).values()
            if isinstance(film, dict) and film.get("id")
        ]
        if record_ids:
            rows = db.query(
                "SELECT id,title,year,tmdb_id,poster_path FROM movies WHERE deleted_at IS NULL AND id IN ("
                + ",".join("?" for _ in record_ids)
                + ")",
                *record_ids,
            )
            by_id = {
                m["id"]: m
                for m in catalog.present(rows, locale, title_language=t_lang)
            }
            for film in (data.get("records") or {}).values():
                if isinstance(film, dict) and film.get("id") in by_id:
                    film["backdrop_url"] = by_id[film["id"]].get("backdrop_url")
                    film["title"] = by_id[film["id"]].get("title") or film.get("title")
        stats_backdrop = None
        pool = db.query(
            "SELECT id,title,year,tmdb_id,poster_path FROM movies "
            "WHERE deleted_at IS NULL AND (favorite=1 OR rating>=8) "
            "ORDER BY favorite DESC, COALESCE(rating,0) DESC, id DESC LIMIT 80"
        )
        if pool:
            candidates = [
                m
                for m in catalog.present(pool, locale, title_language=t_lang)
                if m.get("backdrop_url")
            ]
            if candidates:
                last_id = session.get("last_library_backdrop_id")
                fresh = [m for m in candidates if m["id"] != last_id]
                chosen = secrets.choice(fresh or candidates)
                session["last_library_backdrop_id"] = chosen["id"]
                stats_backdrop = {
                    "url": chosen["backdrop_url"],
                    "title": chosen["title"],
                    "year": chosen.get("year"),
                    "movie_id": chosen["id"],
                }
        top_studio_ids = [
            s["id"]
            for s in (data.get("top_studios") or [])
            if type(s.get("id")) is int and s["id"] > 0
        ]
        if top_studio_ids:
            logo_cache = {}
            cached_row = db.query(
                "SELECT value FROM settings WHERE key='studio_logo_cache'"
            )
            if cached_row:
                try:
                    parsed_cache = json.loads(cached_row[0]["value"] or "{}")
                    if isinstance(parsed_cache, dict):
                        logo_cache = parsed_cache
                except (TypeError, ValueError):
                    logo_cache = {}
            missing_ids = [
                sid
                for sid in top_studio_ids
                if str(sid) not in logo_cache
                and not (
                    stats_view["studio_visuals"]
                    .get(str(sid), {})
                    .get("logo_url")
                )
            ]
            if missing_ids and not app.config.get("TESTING"):

                def fetch_studio_logo(sid):
                    try:
                        profile = tmdb.get(f"company/{sid}")
                        return str(sid), (
                            image_url(profile.get("logo_path"), "w185") or ""
                        )
                    except TMDBError:
                        return str(sid), None

                with ThreadPoolExecutor(max_workers=4) as logo_pool:
                    fetched = list(logo_pool.map(fetch_studio_logo, missing_ids))
                dirty = False
                for sid_key, url in fetched:
                    if url is not None:
                        logo_cache[sid_key] = url
                        dirty = True
                if dirty:
                    db.execute(
                        "INSERT OR REPLACE INTO settings(key, value) VALUES('studio_logo_cache', ?)",
                        json.dumps(logo_cache),
                    )
            for sid in top_studio_ids:
                sid_key = str(sid)
                cached_url = logo_cache.get(sid_key)
                if (
                    isinstance(cached_url, str)
                    and cached_url.startswith("https://image.tmdb.org/t/p/")
                    and sid_key in stats_view["studio_visuals"]
                ):
                    stats_view["studio_visuals"][sid_key]["logo_url"] = cached_url
        social_badge_data = cloud.social_badge_stats()
        ach_data = compute_achievements(
            db,
            stats=data if stats_scope == "all" else None,
            social_stats=social_badge_data,
        )
        pinned_badges = load_showcase_badge_ids(db)
        return render_template(
            "stats.html",
            stats=data,
            stats_backdrop=stats_backdrop,
            stats_view=stats_view,
            achievements=ach_data,
            pinned_badges=pinned_badges,
            max_showcase_badges=MAX_SHOWCASE_BADGES,
            signed_in=bool(cloud.current().owner),
        )

    @app.get("/api/achievements/check")
    def api_achievements_check():
        if is_sample_mode_active():
            return jsonify({"owner": "sample", "unlocked": [], "items": [], "unlocked_count": 0, "total_count": len(ACHIEVEMENT_IDS)})
        t_fn = app.extensions["i18n"]["translate"]
        tier_labels = {
            "bronze": t_fn("Bronze"),
            "silver": t_fn("Silver"),
            "gold": t_fn("Gold"),
            "secret": t_fn("Secret"),
        }
        ach = compute_achievements(db, social_stats=cloud.social_badge_stats())
        unlocked_items = [
            {
                "id": item["id"],
                "tier": item["tier"],
                "tier_label": tier_labels.get(item["tier"], item["tier"]),
                "title": t_fn(item["title"]),
                "description": t_fn(item["description"]),
            }
            for item in ach["items"]
            if item["unlocked"]
        ]
        return jsonify(
            {
                "owner": cloud.scope() or "guest",
                "unlocked": [i["id"] for i in unlocked_items],
                "items": unlocked_items,
                "unlocked_count": ach["unlocked_count"],
                "total_count": ach["total_count"],
            }
        )

    @app.post("/api/achievements/showcase")
    def api_achievements_showcase():
        if is_sample_mode_active():
            return jsonify({"ok": False, "error": "sample_mode"}), 400
        payload = request.get_json(silent=True) or {}
        ach = compute_achievements(db, social_stats=cloud.social_badge_stats())
        unlocked_set = {i["id"] for i in ach["items"] if i["unlocked"]}
        if "badge_id" in payload:
            bid = str(payload.get("badge_id") or "").strip()
            if bid not in ACHIEVEMENT_IDS or bid not in unlocked_set:
                return jsonify({"ok": False, "error": "invalid_badge"}), 400
            current = [x for x in load_showcase_badge_ids(db) if x in unlocked_set]
            if bid in current:
                next_ids = [x for x in current if x != bid]
                save_showcase_badge_ids(db, next_ids)
                return jsonify({"ok": True, "action": "unpinned", "pinned": next_ids})
            if len(current) >= MAX_SHOWCASE_BADGES:
                return jsonify({"ok": True, "action": "full", "pinned": current, "max": MAX_SHOWCASE_BADGES})
            next_ids = current + [bid]
            save_showcase_badge_ids(db, next_ids)
            return jsonify({"ok": True, "action": "pinned", "pinned": next_ids})
        raw_ids = payload.get("badge_ids")
        if not isinstance(raw_ids, list):
            return jsonify({"ok": False, "error": "invalid_payload"}), 400
        filtered = [x for x in raw_ids if isinstance(x, str) and x in unlocked_set]
        saved = save_showcase_badge_ids(db, filtered)
        return jsonify({"ok": True, "action": "updated", "pinned": saved})

    @app.post("/movie/<int:movie_id>/refresh")
    def refresh_movie(movie_id):
        row = db.movie(movie_id)
        if not row or not row["tmdb_id"]:
            abort(404)
        details = catalog.details(row["tmdb_id"], force=True)
        db.execute(
            "UPDATE movies SET entities_json=?, overview=?, runtime=?, director=?, cast_list=?, score_percent=?, poster_path=? WHERE id=? AND deleted_at IS NULL",
            json.dumps(details["entities"]),
            details["overview"],
            details["runtime"],
            details["director"],
            ", ".join(details["cast"]),
            details["score_percent"],
            download_poster(row["tmdb_id"], details["poster_url"]),
            movie_id,
        )
        flash("Movie information updated. Your notes and rating are unchanged.")
        return redirect(url_for("movie", movie_id=movie_id))

    @app.get("/explore/<kind>/<int:entity_id>")
    def entity(kind, entity_id):
        if kind not in ("person", "company"):
            abort(404)
        page = integer(request.args.get("page"))
        locale = content_locale()
        p_lang = provider_language()
        loc_tmdb = get_locale_meta(locale)["tmdb"]
        need_loc_overlay = locale != "en" and p_lang == "en-US"
        loc_profile = None
        try:
            if kind == "person" and need_loc_overlay:
                with ThreadPoolExecutor(max_workers=2) as pool:
                    fut_en = pool.submit(
                        tmdb.get,
                        f"person/{entity_id}",
                        language="en-US",
                        append_to_response="movie_credits",
                    )
                    fut_loc = pool.submit(
                        tmdb.get,
                        f"person/{entity_id}",
                        language=loc_tmdb,
                        append_to_response="movie_credits",
                    )
                    profile = fut_en.result()
                    try:
                        loc_profile = fut_loc.result()
                    except TMDBError:
                        loc_profile = None
            else:
                profile = tmdb.get(
                    f"{kind}/{entity_id}",
                    **(
                        {"language": p_lang, "append_to_response": "movie_credits"}
                        if kind == "person"
                        else {}
                    ),
                )
            if kind == "person" and profile.get("id") != entity_id:
                raise TMDBError("Could not load this person. Please try again.")
        except TMDBError:
            profile = cloud.current().people.metadata(entity_id, locale) if kind == "person" else None
            if not profile:
                raise
        if kind == "person":
            if isinstance(loc_profile, dict) and loc_profile.get("id") == entity_id:
                loc_bio = (loc_profile.get("biography") or "").strip()
                if loc_bio:
                    profile = dict(profile, biography=loc_bio)
            cloud.current().people.cache(entity_id, profile, locale)
            credits = profile.get("movie_credits", {})
            loc_credits = (
                loc_profile.get("movie_credits", {})
                if isinstance(loc_profile, dict)
                else {}
            )
            cast_items = _overlay_localized_overviews(
                credits.get("cast", []), loc_credits.get("cast", []), locale=locale
            )
            crew_items = _overlay_localized_overviews(
                credits.get("crew", []), loc_credits.get("crew", []), locale=locale
            )
            items = cast_items + crew_items
            items.sort(key=lambda m: m.get("popularity", 0), reverse=True)
            all_movies = unique_movies(items)
            total = len(all_movies)
            pages = max(1, (total + 23) // 24)
            page = min(page, pages)
            movies = all_movies[(page - 1) * 24 : page * 24]
        else:
            if need_loc_overlay:
                with ThreadPoolExecutor(max_workers=2) as pool:
                    fut_en = pool.submit(
                        tmdb.get,
                        "discover/movie",
                        with_companies=entity_id,
                        language="en-US",
                        include_adult="false",
                        sort_by="popularity.desc",
                        page=page,
                    )
                    fut_loc = pool.submit(
                        tmdb.get,
                        "discover/movie",
                        with_companies=entity_id,
                        language=loc_tmdb,
                        include_adult="false",
                        sort_by="popularity.desc",
                        page=page,
                    )
                    data = fut_en.result()
                    try:
                        loc_data = fut_loc.result()
                    except TMDBError:
                        loc_data = {}
                raw_company_movies = _overlay_localized_overviews(
                    data.get("results", []), loc_data.get("results", []), locale=locale
                )
            else:
                data = tmdb.get(
                    "discover/movie",
                    with_companies=entity_id,
                    language=p_lang,
                    include_adult="false",
                    sort_by="popularity.desc",
                    page=page,
                )
                raw_company_movies = data.get("results", [])
            movies = unique_movies(raw_company_movies)
            pages, total = (
                min(data.get("total_pages", 1), 500),
                data.get("total_results", 0),
            )
        return render_template(
            "entity.html",
            profile=profile,
            role_label=profession(profile.get("known_for_department"))
            if kind == "person"
            else "Company",
            kind=kind,
            entity_id=entity_id,
            person_roles=(["actor"] if credits.get("cast") or profile.get("known_for_department")=="Acting" else []) + (["director"] if any(m.get("job")=="Director" for m in credits.get("crew",[])) or profile.get("known_for_department")=="Directing" else []) if kind=="person" else [],
            movies=annotate(movies),
            page=page,
            pages=pages,
            total=total,
            profile_image=image_url(
                profile.get("profile_path") or profile.get("logo_path")
            ),
        )

    def validate_form(form, manual=False):
        values = {
            "note": form.get("note", "").strip() or None,
            "watched_date": form.get("watched_date", "").strip() or None,
            "rating": None,
        }
        if len(values["note"] or "") > 20000:
            raise ValueError("Keep notes under 20,000 characters.")
        if form.get("rating", "").strip():
            try:
                values["rating"] = int(form["rating"])
            except ValueError:
                raise ValueError("Rating must be a whole number from 1 to 10.")
            if not 1 <= values["rating"] <= 10:
                raise ValueError("Rating must be between 1 and 10.")
        if values["watched_date"]:
            try:
                datetime.strptime(values["watched_date"], "%Y-%m-%d")
            except ValueError:
                raise ValueError("Enter a valid watched date.")
        if manual:
            values.update(
                title=form.get("title", "").strip(),
                genre=form.get("genre", "").strip() or None,
                year=None,
                status=form.get("status", "Watchlist"),
            )
            if not values["title"] or len(values["title"]) > 300:
                raise ValueError("Enter a title of 1–300 characters.")
            if values["status"] not in ("Watchlist", "Watched"):
                raise ValueError("Choose a valid status.")
            if form.get("year", "").strip():
                try:
                    values["year"] = int(form["year"])
                except ValueError:
                    raise ValueError("Enter a valid release year.")
                if not 1800 <= values["year"] <= 2200:
                    raise ValueError("Release year must be between 1800 and 2200.")
            if (
                values["status"] == "Watched"
                and not values["watched_date"]
                and form.get("dateless") != "1"
            ):
                values["watched_date"] = date.today().isoformat()
        return values

    @app.route("/add", methods=["GET", "POST"])
    def add():
        error = None
        if request.method == "POST":
            try:
                values = validate_form(request.form, manual=True)
                movie_id = db.add_custom(values)
                dismiss_sample_mode()
                return redirect(url_for("movie", movie_id=movie_id))
            except ValueError as exc:
                error = str(exc)
        return render_template(
            "add.html", error=error, values=request.form
        ), 422 if error else 200

    @app.route("/edit/<int:movie_id>", methods=["GET", "POST"])
    def edit(movie_id):
        row = db.movie(movie_id)
        if not row:
            abort(404)
        next_url = safe_path(request.args.get("next"), f"/movie/{movie_id}")
        error = None
        if request.method == "POST":
            try:
                values = validate_form(request.form)
                db.update_personal(movie_id, values)
                flash("Changes saved.")
                return redirect(next_url)
            except ValueError as exc:
                error = str(exc)
                row.update(
                    {
                        k: request.form.get(k, "")
                        for k in ("rating", "note", "watched_date")
                    }
                )
        return render_template(
            "edit.html",
            movie=catalog.present(
                [row], content_locale(), title_language=title_language()
            )[0],
            next_url=next_url,
            error=error,
        ), 422 if error else 200

    def mutation_result(movie_id):
        row = db.movie(movie_id)
        if not row:
            abort(404)
        if wants_json():
            return jsonify(
                id=movie_id,
                status=row["status"],
                favorite=row["favorite"],
                watched_date=row["watched_date"],
                rating=row["rating"],
            )
        return redirect(safe_path(request.form.get("next")))

    @app.post("/rate/<int:movie_id>")
    def rate_movie(movie_id):
        row = db.movie(movie_id)
        if not row:
            abort(404)
        raw = (request.form.get("value") or "").strip()
        if raw == "":
            rating = None
        else:
            try:
                rating = int(raw)
            except ValueError:
                abort(400, "Rating must be a whole number from 1 to 10.")
            if not 1 <= rating <= 10:
                abort(400, "Rating must be between 1 and 10.")
        db.update_personal(movie_id, {"rating": rating})
        return mutation_result(movie_id)

    @app.post("/note/<int:movie_id>")
    def autosave_note(movie_id):
        row = db.movie(movie_id)
        if not row:
            abort(404)
        note = request.form.get("note", "").strip() or None
        if len(note or "") > 20000:
            abort(400, "Keep notes under 20,000 characters.")
        db.update_personal(movie_id, {"note": note})
        return jsonify(ok=True, id=movie_id, note=note)

    @app.post("/favorite/<int:movie_id>")
    def favorite(movie_id):
        value = request.form.get("value")
        if value not in ("0", "1"):
            abort(400, "Choose the desired favorite state.")
        db.update_personal(movie_id, {"favorite": int(value)})
        return mutation_result(movie_id)

    @app.post("/status/<int:movie_id>")
    def change_status(movie_id):
        value = request.form.get("value")
        if value not in ("Watchlist", "Watched"):
            abort(400, "Choose a valid watch status.")
        row = db.movie(movie_id)
        if not row:
            abort(404)
        dateless = request.form.get("dateless") == "1"
        db.update_personal(
            movie_id,
            {
                "status": value,
                "watched_date": None
                if (value != "Watched" or dateless)
                else (row["watched_date"] or date.today().isoformat()),
            },
        )
        return mutation_result(movie_id)

    @app.post("/movies/clear-date")
    def clear_watched_dates():
        payload = request.get_json(silent=True) if request.is_json else None
        raw_date = (
            (payload.get("date") if isinstance(payload, dict) else None)
            or request.form.get("date")
            or ""
        ).strip()
        raw_ids = (
            payload.get("movie_ids")
            if isinstance(payload, dict) and isinstance(payload.get("movie_ids"), list)
            else None
        )
        if raw_ids is None and request.form.get("movie_ids"):
            raw_ids = [x.strip() for x in request.form.get("movie_ids", "").split(",") if x.strip()]
        targets = []
        if raw_date:
            try:
                datetime.strptime(raw_date, "%Y-%m-%d")
            except ValueError:
                abort(400, "Enter a valid watched date.")
            targets = db.query(
                "SELECT id FROM movies WHERE deleted_at IS NULL AND status='Watched' AND watched_date=?",
                raw_date,
            )
        elif raw_ids:
            clean_ids = []
            for item in raw_ids[:100]:
                try:
                    val = int(item)
                    if val > 0:
                        clean_ids.append(val)
                except (TypeError, ValueError):
                    continue
            if clean_ids:
                placeholders = ",".join("?" for _ in clean_ids)
                targets = db.query(
                    f"SELECT id FROM movies WHERE deleted_at IS NULL AND status='Watched' AND id IN ({placeholders})",
                    *clean_ids,
                )
        else:
            abort(400, "Choose a valid watched date.")
        updated = 0
        for item in targets:
            db.update_personal(item["id"], {"watched_date": None})
            updated += 1
        return jsonify(ok=True, count=updated, date=raw_date or None)

    @app.get("/api/archive-wall")
    def archive_wall_catalog():
        preset = (request.args.get("preset") or "top_rated").strip()
        q = (request.args.get("q") or "").strip()[:120]
        try:
            page = max(1, min(10, int(request.args.get("page") or "1")))
        except ValueError:
            page = 1
        lang_tag = content_locale() if title_language() == "localized" else "en-US"
        try:
            if q:
                data = tmdb.get("search/movie", query=q, page=page, language=lang_tag)
            elif preset == "popular":
                data = tmdb.get("trending/movie/week", page=page, language=lang_tag)
            elif preset in ("scifi", "thriller", "drama", "animation"):
                gmap = {"scifi": 878, "thriller": 53, "drama": 18, "animation": 16}
                data = tmdb.get(
                    "discover/movie",
                    sort_by="popularity.desc",
                    **{"vote_count.gte": 250, "with_genres": gmap[preset]},
                    page=page,
                    language=lang_tag,
                )
            else:
                data = tmdb.get(
                    "discover/movie",
                    sort_by="vote_average.desc",
                    **{"vote_count.gte": 1000},
                    page=page,
                    language=lang_tag,
                )
        except TMDBError as exc:
            return jsonify(error=str(exc)), exc.status
        watched_rows = db.query(
            "SELECT tmdb_id FROM movies WHERE deleted_at IS NULL AND status='Watched' AND tmdb_id IS NOT NULL"
        )
        watched_ids = [r["tmdb_id"] for r in watched_rows]
        results = []
        for m in data.get("results") or []:
            if m.get("adult") or not isinstance(m.get("id"), int):
                continue
            pp = m.get("poster_path")
            results.append(
                {
                    "id": m["id"],
                    "title": m.get("title") or m.get("original_title") or f"TMDB #{m['id']}",
                    "year": (m.get("release_date") or "")[:4],
                    "poster_url": f"https://image.tmdb.org/t/p/w342{pp}" if pp else "",
                }
            )
        return jsonify(
            results=results,
            page=page,
            total_pages=min(10, int(data.get("total_pages") or 1)),
            watched_ids=watched_ids,
        )

    @app.post("/movies/bulk-add-watched")
    def bulk_add_watched_dateless():
        payload = request.get_json(silent=True) if request.is_json else None
        raw_ids = payload.get("tmdb_ids") if isinstance(payload, dict) else None
        if not isinstance(raw_ids, list) or not raw_ids:
            abort(400, "Choose at least one movie.")
        clean_ids = []
        seen = set()
        for item in raw_ids[:50]:
            try:
                val = int(item)
                if val > 0 and val not in seen:
                    seen.add(val)
                    clean_ids.append(val)
            except (TypeError, ValueError):
                continue
        if not clean_ids:
            abort(400, "Choose at least one movie.")
        active_db = cloud.current().db
        added = 0
        for tmdb_id in clean_ids:
            with locks[tmdb_id % len(locks)]:
                existing = db.query("SELECT * FROM movies WHERE tmdb_id=?", tmdb_id)
                if existing:
                    row = existing[0]
                    if row["deleted_at"]:
                        db.restore(row["id"])
                    if row["status"] != "Watched" or row["deleted_at"]:
                        db.update_personal(
                            row["id"], {"status": "Watched", "watched_date": None}
                        )
                        added += 1
                    continue
                try:
                    details = catalog_details(tmdb_id)
                except TMDBError:
                    continue
                remote_poster = details["poster_url"]
                poster_value = (
                    download_poster(tmdb_id, remote_poster)
                    if app.config.get("TESTING")
                    else remote_poster
                )
                values = {
                    k: details.get(k)
                    for k in (
                        "title",
                        "year",
                        "genre",
                        "overview",
                        "runtime",
                        "director",
                        "score_percent",
                    )
                }
                values.update(
                    tmdb_id=tmdb_id,
                    status="Watched",
                    watched_date=None,
                    poster_path=poster_value,
                    cast_list=", ".join(details["cast"]),
                    entities_json=json.dumps(details["entities"]),
                )
                movie_id, created = db.add_tmdb(values)
                added += 1
                if created and not app.config.get("TESTING"):
                    if remote_poster:
                        queue_poster_download(active_db, movie_id, tmdb_id, remote_poster)
                    if details.get("backdrop_url"):
                        media.queue("backdrop", tmdb_id, details["backdrop_url"])
        if added:
            dismiss_sample_mode()
        return jsonify(ok=True, count=added)

    @app.post("/delete/<int:movie_id>")
    def delete(movie_id):
        marker = db.remove(movie_id)
        if not marker:
            abort(404)
        if wants_json():
            return jsonify(id=movie_id, marker=marker)
        flash("Movie removed. You can restore it from Recently removed.")
        return redirect(safe_path(request.form.get("next")))

    @app.post("/restore/<int:movie_id>")
    def restore(movie_id):
        if not db.restore(movie_id, request.form.get("marker")):
            abort(
                409,
                "This movie changed since that notification. Restore it from Recently removed.",
            )
        if wants_json():
            return jsonify(id=movie_id)
        flash("Movie restored with its original notes, rating and position.")
        return redirect(safe_path(request.form.get("next")))

    @app.get("/settings")
    def settings():
        _auto_warm_media()
        return render_template("settings.html", offline_media=media.stats(db))

    @app.post("/settings/cache-media")
    def cache_library_media():
        locale = content_locale()
        poster_locale = locale if (locale != "en" and title_language() == "localized") else None
        queued = media.warm_library(db, catalog, poster_locale=poster_locale)
        if wants_json():
            return jsonify(ok=True, queued=queued, stats=media.stats(db))
        flash(
            t(
                "Caching {count} posters and backdrops to this device in the background.",
                count=queued,
            )
            if queued
            else t(
                "All library posters and backdrops are already cached offline on this device."
            )
        )
        return redirect(url_for("settings"), code=303)

    @app.get("/terms")
    def terms_page():
        return render_template("legal.html", doc="terms")

    @app.get("/privacy")
    def privacy_page():
        return render_template("legal.html", doc="privacy")

    @app.get("/api/ui-language")
    def ui_language():
        return jsonify(language=app.extensions["i18n"]["language"]())

    update_lock = Lock()
    update_cache = {"expires": 0.0, "payload": None}
    releases_fallback = "https://github.com/keremakcn/MyMovieList/releases/latest"

    def parse_semver(value):
        if not isinstance(value, str):
            return None
        match = re.fullmatch(r"v?(\d+)\.(\d+)\.(\d+)", value.strip())
        return tuple(int(part) for part in match.groups()) if match else None

    @app.get("/api/update-check")
    def update_check():
        now = time.monotonic()
        with update_lock:
            if update_cache["payload"] is not None and now < update_cache["expires"]:
                response = jsonify(update_cache["payload"])
                response.headers["Cache-Control"] = "no-store"
                return response

        fetcher = app.config.get("UPDATE_CHECK_FETCHER")
        payload = {
            "available": False,
            "current": APP_VERSION,
            "latest": None,
            "url": releases_fallback,
        }
        ttl = 900.0
        if fetcher is not None or not app.config.get("TESTING"):
            try:
                if fetcher is not None:
                    data = fetcher()
                else:
                    req = UrlRequest(
                        "https://myshelf.cloud/api/releases",
                        headers={
                            "Accept": "application/json",
                            "User-Agent": f"MyMovieList/{APP_VERSION}",
                        },
                    )
                    with urlopen(req, timeout=3) as resp:
                        data = json.loads(resp.read(65536).decode("utf-8"))
                tag = data.get("tag") if isinstance(data, dict) else None
                latest_tuple = parse_semver(tag)
                current_tuple = parse_semver(APP_VERSION)
                url = data.get("url") if isinstance(data, dict) else None
                safe_url = (
                    url
                    if isinstance(url, str)
                    and url.startswith("https://github.com/keremakcn/MyMovieList/releases")
                    else releases_fallback
                )
                if latest_tuple and current_tuple:
                    latest_str = ".".join(str(p) for p in latest_tuple)
                    payload = {
                        "available": latest_tuple > current_tuple,
                        "current": APP_VERSION,
                        "latest": latest_str,
                        "url": safe_url,
                    }
                    ttl = 6 * 3600.0
            except Exception:
                pass

        with update_lock:
            update_cache["payload"] = payload
            update_cache["expires"] = time.monotonic() + ttl
        response = jsonify(payload)
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.post("/settings/language")
    def change_language():
        choice = request.form.get("language")
        if choice not in SUPPORTED_LANGUAGES:
            abort(400, "Choose a supported language.")
        device_db.execute(
            "INSERT OR REPLACE INTO settings(key,value) VALUES ('ui_language',?)",
            choice,
        )
        # Capture the new locale for the confirmation and response headers.
        g.ui_language = choice
        if request.form.get("stay") == "1":
            return jsonify(language=choice, ok=True)
        flash(t("Language saved."))
        return redirect(url_for("settings"), code=303)

    @app.post("/api/welcome-seen")
    def mark_welcome_seen():
        device_db.execute(
            "INSERT OR REPLACE INTO settings(key,value) VALUES ('welcome_onboarding_seen','1')"
        )
        _welcome_seen[0] = True
        return jsonify(ok=True)

    @app.post("/api/sample-dismiss")
    def api_dismiss_sample():
        dismiss_sample_mode()
        return jsonify(ok=True)

    @app.get("/starter")
    def starter_page():
        locale = content_locale()
        meta = get_locale_meta(locale)
        return render_template(
            "starter.html",
            initial_tab="popular",
            show_turkish_tab=(locale == "tr"),
            show_local_cinema_tab=bool(meta["has_local_cinema"]),
            local_cinema_label=meta["local_cinema_label"],
        )

    @app.get("/api/starter/films")
    def api_starter_films():
        tab = request.args.get("tab", "popular").strip().lower()
        q = request.args.get("q", "").strip()
        raw_page = request.args.get("page", "1").strip()
        if not raw_page.isascii() or not raw_page.isdecimal():
            abort(400, "Choose a valid page.")
        page = max(1, min(int(raw_page), 10))
        locale = content_locale()
        return jsonify(
            fetch_starter_films(
                tmdb,
                catalog,
                db,
                t,
                tab=tab,
                query=q,
                page=page,
                locale=locale,
                title_lang=title_language(),
                provider_lang=provider_language(),
            )
        )

    @app.post("/api/starter/save")
    def api_starter_save():
        payload = request.get_json(silent=True) or {}
        items = payload.get("items")
        try:
            current_lib = cloud.current()
            summary = save_starter_selections(
                items,
                db=db,
                active_db=current_lib.db,
                active_catalog=current_lib.catalog,
                media=media,
                queue_poster_download=queue_poster_download,
                testing=bool(app.config.get("TESTING")),
            )
        except ValueError as error:
            return jsonify(ok=False, error=t(str(error))), 400
        mark_starter_seen()
        cloud.wake.set()
        next_dest = "/feed" if session.get("first_post_pending") else "/"
        return jsonify(ok=True, next=next_dest, **summary)

    @app.post("/api/starter/skip")
    def api_starter_skip():
        mark_starter_seen()
        next_dest = "/feed" if session.get("first_post_pending") else "/"
        return jsonify(ok=True, next=next_dest)

    @app.post("/api/refresh")
    def trigger_refresh():
        _bump_library_revision()
        library = cloud.current()
        owner = library.owner
        if owner:
            state = cloud.states.get(owner, {})
            if state.get("kind") != "limited":
                state["retry_at"] = 0
            cloud.wake.set()
        hydrate = getattr(library.catalog, "hydrate_all_pending", None)
        if callable(hydrate):
            try:
                hydrate(limit=24)
            except Exception:
                pass
        return jsonify(ok=True, signed_in=bool(owner))

    @app.post("/settings/title-language")
    def change_title_language():
        mode = request.form.get("mode", "").strip()
        if mode not in ("original", "localized"):
            abort(400, "Choose original or localized titles.")
        device_db.execute(
            "INSERT OR REPLACE INTO settings(key,value) VALUES ('title_language',?)",
            mode,
        )
        g._mml_title_lang_raw = mode
        _auto_warm_media(force=True)
        if wants_json() or request.form.get("stay") == "1":
            return jsonify(ok=True, title_language=mode)
        flash(t("Title and poster language saved."))
        return redirect(safe_path(request.form.get("next"), "/settings"), code=303)

    @app.post("/settings/import-external")
    def import_external():
        try:
            uploaded = request.files.get("import_file")
            if not uploaded or not (uploaded.filename or "").strip():
                raise ValueError(
                    "Choose a Letterboxd (.zip or .csv) or IMDb (.csv) file."
                )
            source = request.form.get("source", "auto").strip().lower()
            if source not in ("auto", "letterboxd", "imdb"):
                source = "auto"
            raw = uploaded.read(MAX_UPLOAD_BYTES + 1)
            if len(raw) > MAX_UPLOAD_BYTES:
                raise ValueError("Choose a file under 25 MB.")
            parsed = parse_external_upload(raw, uploaded.filename, source=source)
            summary = import_external_library(parsed, db, tmdb)
            dismiss_sample_mode()
        except ValueError as error:
            return (
                render_template(
                    "settings.html",
                    external_import_error=str(error),
                ),
                422,
            )
        if summary["skipped_non_films"]:
            flash(
                t(
                    "{imported} films imported ({matched_tmdb} matched on TMDB, {added_custom} custom). {skipped_existing} existing kept, {skipped_non_films} non-films skipped.",
                    **summary,
                )
            )
        else:
            flash(
                t(
                    "{imported} films imported ({matched_tmdb} matched on TMDB, {added_custom} custom). {skipped_existing} existing kept.",
                    **summary,
                )
            )
        return redirect(url_for("settings") + "#external-import", code=303)

    from recommendation_routes import register_recommendations

    register_recommendations(app, db, tmdb, download_poster, service=cloud.recommender)
    from discovery_routes import register_discovery

    register_discovery(app, db, tmdb)
    from account_routes import register_accounts

    register_accounts(app, cloud)
    from people_routes import register_people
    register_people(app, cloud)
    from public_profile_routes import register_public_profiles
    register_public_profiles(app, cloud)
    from social_routes import register_social

    register_social(app, cloud)
    from review_routes import register_reviews

    register_reviews(app, cloud, tmdb=tmdb)
    from follow_routes import register_follows_and_notifications

    register_follows_and_notifications(app, cloud)
    from dm_routes import register_direct_messages

    register_direct_messages(app, cloud, tmdb=tmdb)
    return app


if __name__ == "__main__":
    import threading
    import webbrowser

    from waitress import serve

    application = create_app()
    threading.Timer(1, lambda: webbrowser.open("http://127.0.0.1:5000")).start()
    serve(application, host="127.0.0.1", port=5000)
