"""Verified film metadata, persistent bilingual content and safe library presentation.

English library columns remain canonical. Language affects copied display values,
never movie identity or personal fields. Credits and translations share one request.
"""

import json
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from threading import Lock

from i18n import LOCALE_META, SUPPORTED_LANGUAGES
from storage import utcnow
from tmdb_client import (
    RECOMMENDATION_FEATURES_VERSION,
    TMDBError,
    image_url,
    movie_details,
    safe_backdrop_url,
)

NON_EN_LOCALES = tuple(code for code in SUPPORTED_LANGUAGES if code != "en")


def text(value):
    return value.strip() if isinstance(value, str) else ""


def is_latin_title(value):
    cleaned = text(value)
    if not cleaned:
        return False
    has_letter = False
    for ch in cleaned:
        cat = unicodedata.category(ch)
        if cat.startswith("L"):
            has_letter = True
            if "LATIN" not in unicodedata.name(ch, ""):
                return False
    return has_letter


def translated_content(raw, lang="tr"):
    """Prefer the target language + primary region translation, with field-by-field fallback."""
    if lang not in LOCALE_META or lang == "en":
        return {"title": "", "overview": ""}
    preferred_region = LOCALE_META[lang]["tmdb"].split("-")[-1]
    translations = raw.get("translations") or {}
    items = translations.get("translations", [])
    candidates = [
        item
        for item in items
        if isinstance(item, dict) and item.get("iso_639_1") == lang
    ]
    candidates.sort(key=lambda item: item.get("iso_3166_1") != preferred_region)
    result = {"title": "", "overview": ""}
    for item in candidates:
        data = item.get("data")
        if isinstance(data, dict):
            for field in result:
                if not result[field]:
                    result[field] = text(data.get(field))
    return result


def _locale_entry(payload, lang):
    if not isinstance(payload, dict) or lang not in LOCALE_META or lang == "en":
        return {}
    locales = payload.get("locales")
    if isinstance(locales, dict) and isinstance(locales.get(lang), dict):
        return locales[lang]
    if lang == "tr" and isinstance(payload.get("tr"), dict):
        return payload["tr"]
    return {}


def display_summary(movie, locale, title_language="original"):
    result = dict(movie)
    if locale in LOCALE_META and locale != "en":
        orig_lang = movie.get("original_language")
        orig_title = text(movie.get("original_title"))
        if orig_lang == locale:
            result["title"] = orig_title or movie["title"]
        elif title_language == "localized":
            if "translations" in movie:
                loc_title = translated_content(movie, locale).get("title")
                if loc_title:
                    result["title"] = loc_title
        else:
            if orig_lang == "en" or (orig_title and is_latin_title(orig_title)):
                result["title"] = orig_title or movie["title"]
    return result


class CatalogService:
    def __init__(self, db, tmdb, *, background=True, media=None):
        self.db, self.tmdb = db, tmdb
        self.locks = [Lock() for _ in range(32)]
        self.background = background
        self.media = media
        self.executor = None
        self.state_lock = Lock()
        self.pending = set()
        self.retry_at = {}
        self.failures = {}

    def cached(self, ids):
        ids = list(dict.fromkeys(mid for mid in ids if type(mid) is int and mid > 0))
        if not ids:
            return {}
        records = self.db.query(
            "SELECT tmdb_id,data_json FROM movie_metadata WHERE tmdb_id IN ("
            + ",".join("?" for _ in ids)
            + ")",
            *ids,
        )
        found = {}
        for record in records:
            try:
                payload = json.loads(record["data_json"])
                details = payload["details"]
                if (
                    type(details["tmdb_id"]) is int
                    and details["tmdb_id"] == record["tmdb_id"]
                    and isinstance(details["title"], str)
                    and isinstance(details["entities"], dict)
                    and isinstance(details["overview"], str)
                    and isinstance(payload["tr"], dict)
                ):
                    found[record["tmdb_id"]] = payload
            except (ValueError, KeyError, TypeError):
                # A damaged metadata cache must never make the personal library fail.
                continue
        return found

    def details(self, tmdb_id, *, force=False, features=False):
        if type(tmdb_id) is not int or not 1 <= tmdb_id <= 9_999_999_999:
            raise TMDBError("The movie could not be verified. Please try again.", 502)
        with self.locks[tmdb_id % len(self.locks)]:
            cached = self.cached([tmdb_id]).get(tmdb_id)
            if (
                cached
                and not force
                and cached["details"].get("recommendation_features_version")
                == RECOMMENDATION_FEATURES_VERSION
                and "backdrop_url" in cached["details"]
            ):
                return cached["details"]
            if not force and self.retry_at.get(tmdb_id, 0) > time.monotonic():
                if cached:
                    return cached["details"]
                message, status = self.failures[tmdb_id]
                raise TMDBError(
                    message, status, self.retry_at[tmdb_id] - time.monotonic()
                )
            if force:
                self.tmdb.invalidate(f"movie/{tmdb_id}")
            try:
                raw = self.tmdb.get(
                    f"movie/{tmdb_id}",
                    language="en-US",
                    append_to_response="credits,keywords,translations",
                )
                if (
                    not isinstance(raw, dict)
                    or type(raw.get("id")) is not int
                    or raw["id"] != tmdb_id
                ):
                    raise TMDBError(
                        "The movie could not be verified. Please try again.", 502
                    )
                credits = raw.get("credits")
                translations = raw.get("translations", {})
                if (
                    not isinstance(credits, dict)
                    or not isinstance(credits.get("cast"), list)
                    or not isinstance(credits.get("crew"), list)
                    or not isinstance(translations, dict)
                    or not isinstance(translations.get("translations", []), list)
                    or (
                        "id" in translations
                        and (
                            type(translations["id"]) is not int
                            or translations["id"] != tmdb_id
                        )
                    )
                ):
                    raise TMDBError(
                        "Movie discovery returned an unexpected response. Please try again.",
                        502,
                    )
                groups = [
                    credits["cast"],
                    credits["crew"],
                    raw.get("production_companies", []),
                ]
                keywords = raw.get("keywords")
                collection = raw.get("belongs_to_collection")
                if (
                    keywords is not None
                    and (
                        not isinstance(keywords, dict)
                        or (
                            "id" in keywords
                            and (
                                type(keywords["id"]) is not int
                                or keywords["id"] != tmdb_id
                            )
                        )
                        or not isinstance(keywords.get("keywords"), list)
                        or any(
                            not isinstance(k, dict)
                            or type(k.get("id")) is not int
                            or k["id"] < 1
                            for k in keywords.get("keywords", [])
                        )
                    )
                    or collection is not None
                    and (
                        not isinstance(collection, dict)
                        or type(collection.get("id")) is not int
                        or collection["id"] < 1
                    )
                ):
                    raise TMDBError(
                        "Movie discovery returned an unexpected response. Please try again.",
                        502,
                    )
                if (
                    any(not isinstance(group, list) for group in groups)
                    or any(
                        not isinstance(item, dict)
                        or type(item.get("id")) is not int
                        or item["id"] < 1
                        or not isinstance(item.get("name"), str)
                        for group in groups
                        for item in group
                    )
                    or not isinstance(raw.get("title"), str)
                    or not isinstance(raw.get("overview") or "", str)
                ):
                    raise TMDBError(
                        "Movie discovery returned an unexpected response. Please try again.",
                        502,
                    )
                details = movie_details(raw)
                locales = {
                    lang: translated_content(raw, lang) for lang in NON_EN_LOCALES
                }
                orig_lang = text(raw.get("original_language")).lower()
                if orig_lang in NON_EN_LOCALES:
                    try:
                        loc_raw = self.tmdb.get(
                            f"movie/{tmdb_id}",
                            language=LOCALE_META[orig_lang]["tmdb"],
                        )
                        if isinstance(loc_raw, dict) and loc_raw.get("id") == tmdb_id:
                            loc_p = image_url(loc_raw.get("poster_path")) or ""
                            if loc_p:
                                locales[orig_lang]["poster_url"] = loc_p
                            if not locales[orig_lang].get("overview"):
                                loc_ov = text(loc_raw.get("overview"))
                                if loc_ov:
                                    locales[orig_lang]["overview"] = loc_ov
                    except TMDBError:
                        pass
                payload = {"details": details, "tr": locales["tr"], "locales": locales}
                original_title = text(raw.get("original_title"))
                turkish_title = (
                    original_title
                    if orig_lang == "tr"
                    else locales["tr"]["title"]
                )
                self.db.execute(
                    """INSERT INTO movie_metadata(tmdb_id,english_title,original_title,turkish_title,data_json,fetched_at)
                    VALUES(?,?,?,?,?,?) ON CONFLICT(tmdb_id) DO UPDATE SET
                    english_title=excluded.english_title,original_title=excluded.original_title,
                    turkish_title=excluded.turkish_title,data_json=excluded.data_json,fetched_at=excluded.fetched_at""",
                    tmdb_id,
                    details["title"],
                    original_title,
                    turkish_title,
                    json.dumps(payload, ensure_ascii=False),
                    utcnow(),
                )
                self.retry_at.pop(tmdb_id, None)
                self.failures.pop(tmdb_id, None)
                return details
            except TMDBError as error:
                self.failures[tmdb_id] = (str(error), error.status)
                self.retry_at[tmdb_id] = time.monotonic() + min(
                    60, max(3, error.retry_after or 3)
                )
                # An optional upgrade must never hide previously verified credits
                # or bilingual content when discovery is offline.
                if cached and not force:
                    return cached["details"]
                raise

    def localized_poster(self, tmdb_id, lang="tr"):
        """Lazily hydrate & cache the localized poster URL (and title/overview if missing)."""
        if (
            type(tmdb_id) is not int
            or not 1 <= tmdb_id <= 9_999_999_999
            or lang not in NON_EN_LOCALES
        ):
            return None
        with self.locks[tmdb_id % len(self.locks)]:
            cached = self.cached([tmdb_id]).get(tmdb_id)
            if not cached:
                return None
            loc_data = dict(_locale_entry(cached, lang))
            if "poster_url" in loc_data:
                return loc_data["poster_url"] or None
            if self.retry_at.get(tmdb_id, 0) > time.monotonic():
                return None
            try:
                raw = self.tmdb.get(
                    f"movie/{tmdb_id}", language=LOCALE_META[lang]["tmdb"]
                )
            except TMDBError:
                return None
            if not isinstance(raw, dict) or raw.get("id") != tmdb_id:
                return None
            poster = image_url(raw.get("poster_path")) or ""
            loc_data["poster_url"] = poster
            if not loc_data.get("title"):
                fetched_title = text(raw.get("title"))
                if fetched_title:
                    loc_data["title"] = fetched_title
            if not loc_data.get("overview"):
                fetched_ov = text(raw.get("overview"))
                if fetched_ov:
                    loc_data["overview"] = fetched_ov
            locales = dict(cached.get("locales") or {})
            if "tr" not in locales and isinstance(cached.get("tr"), dict):
                locales["tr"] = dict(cached["tr"])
            locales[lang] = loc_data
            updated = dict(cached, locales=locales)
            if lang == "tr":
                updated["tr"] = dict(loc_data)
            self.db.execute(
                "UPDATE movie_metadata SET data_json=? WHERE tmdb_id=?",
                json.dumps(updated, ensure_ascii=False),
                tmdb_id,
            )
            return poster or None

    def turkish_poster(self, tmdb_id):
        """Backwards-compatible wrapper for localized_poster(tmdb_id, 'tr')."""
        return self.localized_poster(tmdb_id, "tr")

    def present(self, movies, locale, *, fetch=False, preloaded=None, title_language="original"):
        movies = list(movies)
        if preloaded is not None and not fetch:
            cached = preloaded
        else:
            cached = self.cached([m.get("tmdb_id") for m in movies])
        if fetch:
            missing = [
                m["tmdb_id"]
                for m in movies
                if m.get("tmdb_id") and m["tmdb_id"] not in cached
            ]

            def prepare(mid):
                try:
                    self.details(mid)
                except TMDBError:
                    pass  # Display English content when localized metadata isn't available offline.

            with ThreadPoolExecutor(max_workers=4) as pool:
                list(pool.map(prepare, dict.fromkeys(missing)))
            cached = self.cached([m.get("tmdb_id") for m in movies])
        results = []
        is_non_en = locale in NON_EN_LOCALES
        for movie in movies:
            result = display_summary(movie, locale, title_language=title_language)
            payload = cached.get(movie.get("tmdb_id"))
            aliases = [movie.get("title", ""), movie.get("original_title", "")]
            loc_data = _locale_entry(payload, locale) if (payload and is_non_en) else {}
            if payload:
                canonical = payload["details"]
                if movie.get("catalog_pending"):
                    result["title"] = canonical["title"]
                tr_entry = _locale_entry(payload, "tr")
                aliases.extend(
                    [
                        canonical["title"],
                        canonical.get("original_title", ""),
                        tr_entry.get("title", ""),
                        loc_data.get("title", ""),
                    ]
                )
                orig_lang = canonical.get("original_language")
                orig_title = text(canonical.get("original_title"))
                if is_non_en:
                    loc_title = text(loc_data.get("title"))
                    loc_poster = loc_data.get("poster_url") or None
                    if orig_lang == locale:
                        result["title"] = orig_title or loc_title or movie["title"]
                        if loc_poster:
                            result["poster_url"] = loc_poster
                            if "poster_path" in result:
                                result["poster_path"] = loc_poster
                    elif title_language == "localized":
                        if loc_title:
                            result["title"] = loc_title
                        if loc_poster:
                            result["poster_url"] = loc_poster
                            if "poster_path" in result:
                                result["poster_path"] = loc_poster
                    else:
                        if (
                            orig_title
                            and orig_lang != "en"
                            and is_latin_title(orig_title)
                            and result.get("title") in (canonical["title"], loc_title)
                        ):
                            result["title"] = orig_title
                        elif loc_title and result.get("title") == loc_title and canonical.get("title"):
                            result["title"] = canonical["title"]
                        if canonical.get("poster_url"):
                            if "poster_url" in result:
                                result["poster_url"] = canonical["poster_url"]
                    result["overview"] = (
                        text(loc_data.get("overview"))
                        or canonical["overview"]
                        or movie.get("overview", "")
                    )
            mid = movie.get("tmdb_id")
            if self.media and type(mid) is int and mid > 0:
                is_native_film = bool(
                    is_non_en
                    and payload
                    and payload["details"].get("original_language") == locale
                )
                want_loc = is_non_en and (
                    is_native_film or title_language == "localized"
                )
                loc_poster_remote = loc_data.get("poster_url") if payload else None
                poster_kind = f"{locale}_poster" if is_non_en else "poster"
                local_loc = self.media.local_url(poster_kind, mid) if want_loc else None
                if local_loc:
                    local_poster = local_loc
                elif want_loc and loc_poster_remote:
                    # Keep the authentic localized poster URL until it finishes caching locally;
                    # never fall back to the cached English poster for native/localized films.
                    local_poster = None
                else:
                    local_poster = self.media.local_url("poster", mid)
                if local_poster:
                    if "poster_path" in result:
                        result["poster_path"] = local_poster
                    if "poster_url" in result:
                        result["poster_url"] = local_poster
                local_bg = self.media.local_url("backdrop", mid)
            else:
                local_bg = None
            result["backdrop_url"] = local_bg or safe_backdrop_url(
                (payload["details"].get("backdrop_url") or payload["details"].get("backdrop_path"))
                if payload
                else (movie.get("backdrop_url") or movie.get("backdrop_path"))
            )
            result["search_title"] = " ".join(
                dict.fromkeys(alias for alias in aliases if alias)
            )
            results.append(result)
        return results

    def _queue_movie_media(
        self, mid, payload=None, *, row_poster=None, want_tr_poster=False, poster_locale=None
    ):
        if not self.media or not self.background or type(mid) is not int or mid < 1:
            return
        if want_tr_poster and not poster_locale:
            poster_locale = "tr"
        details = (payload or {}).get("details") or {}
        poster_remote = (
            row_poster
            if isinstance(row_poster, str) and row_poster.startswith("https://")
            else details.get("poster_url")
        )
        if poster_remote and not self.media.local_url("poster", mid):
            def _save_local(local_path, target_mid=mid):
                self.db.execute(
                    "UPDATE movies SET poster_path=? WHERE tmdb_id=? AND deleted_at IS NULL "
                    "AND (poster_path IS NULL OR poster_path LIKE 'https://%')",
                    local_path,
                    target_mid,
                )

            self.media.queue("poster", mid, poster_remote, on_saved=_save_local)
        backdrop_remote = details.get("backdrop_url")
        if backdrop_remote and not self.media.local_url("backdrop", mid):
            self.media.queue("backdrop", mid, backdrop_remote)

        orig_lang = str(details.get("original_language") or "").lower()
        target_langs = []
        if poster_locale in NON_EN_LOCALES:
            target_langs.append(poster_locale)
        if orig_lang in NON_EN_LOCALES and orig_lang not in target_langs:
            target_langs.append(orig_lang)
        for tlang in target_langs:
            loc_poster = _locale_entry(payload, tlang).get("poster_url")
            kind = f"{tlang}_poster"
            if loc_poster and not self.media.local_url(kind, mid):
                self.media.queue(kind, mid, loc_poster)

    def library_detail(self, row, locale, *, title_language="original"):
        """Older entries hydrate automatically; offline reads still use saved data."""
        verified = None
        poster_locale = locale if (locale in NON_EN_LOCALES and title_language == "localized") else None
        if row.get("tmdb_id"):
            try:
                verified = self.details(row["tmdb_id"])
                self.fill_missing(row["tmdb_id"], verified)
                row = self.db.movie(row["id"]) or row
            except TMDBError:
                pass
            if poster_locale and self.background:
                self.localized_poster(row["tmdb_id"], poster_locale)
            if self.media and self.background:
                cached_payload = self.cached([row["tmdb_id"]]).get(row["tmdb_id"])
                self._queue_movie_media(
                    row["tmdb_id"],
                    cached_payload,
                    row_poster=row.get("poster_path"),
                    poster_locale=poster_locale,
                )
        display = self.present([row], locale, title_language=title_language)[0]
        try:
            entities = json.loads(row.get("entities_json") or "{}")
            if not isinstance(entities, dict):
                entities = {}
        except (ValueError, TypeError):
            entities = {}
        if verified is not None:
            # Older movie rows may contain only a truncated cast. The verified,
            # persistent cache supplies the complete credits without rewriting notes.
            entities = verified["entities"]
        details = dict(
            display,
            poster_url=display.get("poster_path") or row.get("poster_path"),
            backdrop_url=display.get("backdrop_url") or safe_backdrop_url(
                (verified or {}).get("backdrop_url")
                or (verified or {}).get("backdrop_path")
                or row.get("backdrop_url")
                or row.get("backdrop_path")
            ),
            cast=(row.get("cast_list") or "").split(", "),
            entities=entities,
        )
        return display, details

    def fill_missing(self, tmdb_id, details):
        # Metadata-only backfill: never rewrites titles, dates, order or personal data.
        with self.db.connect(write=True) as con:
            row = con.execute(
                "SELECT * FROM movies WHERE tmdb_id=? AND deleted_at IS NULL",
                (tmdb_id,),
            ).fetchone()
            if row is None:
                return
            updates = {}
            if row["catalog_pending"]:
                updates.update(title=details["title"], catalog_pending=0)
            for key, value in {
                "cast_list": ", ".join(details["cast"]),
                "director": details["director"],
                "overview": details["overview"],
                "genre": details["genre"],
                "year": details["year"],
                "poster_path": details["poster_url"],
                "runtime": details["runtime"],
                "score_percent": details["score_percent"],
            }.items():
                if row[key] in (None, "") and value not in (None, ""):
                    updates[key] = value
            try:
                entities = json.loads(row["entities_json"] or "{}")
                if not isinstance(entities, dict):
                    entities = {}
            except (ValueError, TypeError):
                entities = {}
            merged = dict(details["entities"], **entities)
            old_cast = entities.get("cast")
            if not isinstance(old_cast, list) or len(old_cast) < len(
                details["entities"]["cast"]
            ):
                merged["cast"] = details["entities"]["cast"]
                if details["cast"]:
                    updates["cast_list"] = ", ".join(details["cast"])
            # Upgrade portrait/recognition fields by numeric person ID. Never
            # replace personal fields or match people through translated names.
            for group in ("cast", "directors", "writers", "producers"):
                current = details["entities"].get(group, [])
                people = {person["id"]: person for person in current}
                saved = merged.get(group)
                if isinstance(saved, list):
                    merged[group] = [
                        dict(
                            person,
                            **{
                                field: people[person["id"]][field]
                                for field in ("portrait_url", "popularity")
                                if people[person["id"]].get(field)
                            },
                        )
                        if isinstance(person, dict)
                        and type(person.get("id")) is int
                        and person["id"] in people
                        else person
                        for person in saved
                    ]
            if entities != merged:
                updates["entities_json"] = json.dumps(merged, ensure_ascii=False)
            if updates:
                con.execute(
                    "UPDATE movies SET "
                    + ",".join(key + "=?" for key in updates)
                    + " WHERE id=? AND deleted_at IS NULL",
                    (*updates.values(), row["id"]),
                )

    def schedule(self, movies, *, preloaded=None, want_tr_poster=False, poster_locale=None):
        """Bounded background backfill for the visible page; never delays library UI."""
        if not self.background:
            return set()
        if want_tr_poster and not poster_locale:
            poster_locale = "tr"
        if poster_locale not in NON_EN_LOCALES:
            poster_locale = None
        ids = [
            m["tmdb_id"] for m in movies if m.get("tmdb_id") and not m.get("deleted_at")
        ]
        cached = preloaded if preloaded is not None else self.cached(ids)
        for movie in movies:
            mid = movie.get("tmdb_id")
            if movie.get("catalog_pending") and mid in cached:
                self.fill_missing(mid, cached[mid]["details"])
            if mid:
                self._queue_movie_media(
                    mid,
                    cached.get(mid),
                    row_poster=movie.get("poster_path"),
                    poster_locale=poster_locale,
                )
        with self.state_lock:
            for mid in dict.fromkeys(ids):
                payload = cached.get(mid)
                has_details = payload is not None and "backdrop_url" in payload["details"]
                orig_lang = (
                    str(payload["details"].get("original_language") or "").lower()
                    if payload
                    else ""
                )
                target_lang = poster_locale or (orig_lang if orig_lang in NON_EN_LOCALES else None)
                needs_loc_poster = (
                    target_lang is not None
                    and payload is not None
                    and "poster_url" not in _locale_entry(payload, target_lang)
                )
                if (
                    (has_details and not needs_loc_poster)
                    or mid in self.pending
                    or len(self.pending) >= 48
                    or self.retry_at.get(mid, 0) > time.monotonic()
                ):
                    continue
                self.pending.add(mid)
                if self.executor is None:
                    self.executor = ThreadPoolExecutor(
                        max_workers=4, thread_name_prefix="film-metadata"
                    )
                self.executor.submit(self._backfill, mid, target_lang)
            return self.pending.intersection(ids)

    def hydrate_all_pending(self, limit=48, want_tr_poster=False, poster_locale=None):
        """Proactively schedule background metadata + poster hydration for newly synced films."""
        if not self.background:
            return set()
        if want_tr_poster and not poster_locale:
            poster_locale = "tr"
        rows = self.db.query(
            "SELECT id, tmdb_id, poster_path, catalog_pending, deleted_at FROM movies "
            "WHERE deleted_at IS NULL AND tmdb_id IS NOT NULL "
            "AND (catalog_pending=1 OR NOT EXISTS ("
            "SELECT 1 FROM movie_metadata mm WHERE mm.tmdb_id = movies.tmdb_id"
            ")) "
            "ORDER BY order_key DESC, id DESC LIMIT ?",
            limit,
        )
        if not rows:
            return set()
        return self.schedule(rows, poster_locale=poster_locale)

    def _backfill(self, mid, poster_locale=None):
        if poster_locale is True:
            poster_locale = "tr"
        elif poster_locale is False:
            poster_locale = None
        try:
            details = self.fill_missing(mid, self.details(mid)) or self.cached([mid]).get(mid, {}).get("details", {})
            orig_lang = str(details.get("original_language") or "").lower()
            target_langs = []
            if poster_locale in NON_EN_LOCALES:
                target_langs.append(poster_locale)
            if orig_lang in NON_EN_LOCALES and orig_lang not in target_langs:
                target_langs.append(orig_lang)
            for tlang in target_langs:
                self.localized_poster(mid, tlang)
            if self.media:
                self._queue_movie_media(
                    mid,
                    self.cached([mid]).get(mid),
                    poster_locale=poster_locale,
                )
        except TMDBError:
            # Background scans back off quietly; failed foreground additions can
            # retry after the provider's short cooldown instead of waiting a minute.
            self.retry_at[mid] = max(self.retry_at.get(mid, 0), time.monotonic() + 60)
        finally:
            chain_next = False
            with self.state_lock:
                self.pending.discard(mid)
                if len(self.pending) <= 4:
                    chain_next = True
            if chain_next and self.background:
                try:
                    self.hydrate_all_pending(limit=48, poster_locale=poster_locale)
                except Exception:
                    pass

    def close(self):
        if self.executor:
            self.executor.shutdown(wait=False, cancel_futures=True)
