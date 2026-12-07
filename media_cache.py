"""Local offline-first image cache for library posters, backdrops and portraits.

Images are saved atomically under <DATA_DIR>/posters and served locally via
/posters/<filename> so the Desktop and Android apps remain instant and fully
usable offline. Only verified HTTPS TMDB image URLs are ever downloaded.
"""

from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import tempfile
from threading import Lock
import time
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from version import APP_VERSION

MAX_IMAGE_BYTES = 5 * 1024 * 1024
RETRY_COOLDOWN_SECONDS = 60.0
ALLOWED_IMAGE_HOSTS = frozenset({"image.tmdb.org"})
ALLOWED_KINDS = {
    "poster": "{id}.jpg",
    "tr_poster": "{id}_tr.jpg",
    "es_poster": "{id}_es.jpg",
    "de_poster": "{id}_de.jpg",
    "pt_poster": "{id}_pt.jpg",
    "fr_poster": "{id}_fr.jpg",
    "it_poster": "{id}_it.jpg",
    "sv_poster": "{id}_sv.jpg",
    "backdrop": "bg_{id}.jpg",
    "person": "person_{id}.jpg",
}


def is_valid_id(item_id):
    return type(item_id) is int and 1 <= item_id <= 9_999_999_999


def is_allowed_remote_image(url):
    if not isinstance(url, str) or not url.startswith("https://") or len(url) > 512:
        return False
    parts = urlsplit(url)
    return (
        parts.scheme == "https"
        and parts.hostname in ALLOWED_IMAGE_HOSTS
        and not parts.username
        and not parts.password
        and ".." not in parts.path
        and parts.path.startswith("/t/p/")
    )


class MediaCache:
    def __init__(self, data_dir, *, enabled=True, max_workers=3):
        self.folder = Path(data_dir) / "posters"
        self.enabled = bool(enabled)
        self.max_workers = max(1, int(max_workers))
        self._lock = Lock()
        self._known = None
        self._known_mtime_ns = None
        self._known_checked_at = 0.0
        self._inflight = set()
        self._retry_at = {}
        self._executor = None

    def _filename(self, kind, item_id):
        pattern = ALLOWED_KINDS.get(kind)
        if not pattern or not is_valid_id(item_id):
            return None
        return pattern.format(id=item_id)

    def note_saved(self, name):
        """Register a filename written into DATA_DIR/posters in the in-memory set."""
        if not name:
            return
        with self._lock:
            if self._known is not None:
                self._known.add(name)
            try:
                self._known_mtime_ns = self.folder.stat().st_mtime_ns
            except OSError:
                pass
            self._known_checked_at = time.monotonic()

    def _scan_known_locked(self):
        now = time.monotonic()
        if self._known is not None and (now - self._known_checked_at) < 1.5:
            return self._known
        try:
            mtime_ns = self.folder.stat().st_mtime_ns
        except OSError:
            self._known = set()
            self._known_mtime_ns = None
            self._known_checked_at = now
            return self._known
        if self._known is not None and mtime_ns == self._known_mtime_ns:
            self._known_checked_at = now
            return self._known
        names = set()
        try:
            with os.scandir(self.folder) as entries:
                for entry in entries:
                    if entry.is_file():
                        names.add(entry.name)
        except OSError:
            pass
        self._known = names
        self._known_mtime_ns = mtime_ns
        self._known_checked_at = now
        return names

    def local_url(self, kind, item_id):
        """O(1) memory check returning /posters/<file> if cached on disk, else None."""
        name = self._filename(kind, item_id)
        if not name:
            return None
        with self._lock:
            known = self._scan_known_locked()
            if name in known:
                return f"/posters/{name}"
        return None

    def ensure(self, kind, item_id, remote_url, *, allow_any_https=False):
        """Download image atomically into DATA_DIR/posters and return local URL."""
        name = self._filename(kind, item_id)
        if not name:
            return remote_url
        existing = self.local_url(kind, item_id)
        if existing:
            return existing
        if not remote_url or not isinstance(remote_url, str):
            return remote_url
        if remote_url.startswith("/posters/"):
            return remote_url
        if not allow_any_https and not is_allowed_remote_image(remote_url):
            return remote_url
        now = time.monotonic()
        with self._lock:
            if self._retry_at.get(name, 0.0) > now:
                return remote_url
        self.folder.mkdir(parents=True, exist_ok=True)
        target = self.folder / name
        temp = None
        try:
            req = Request(
                remote_url,
                headers={"User-Agent": f"MyMovieList/{APP_VERSION}"},
            )
            with urlopen(req, timeout=6) as response:
                image = response.read(MAX_IMAGE_BYTES + 1)
                if len(image) > MAX_IMAGE_BYTES or not response.headers.get(
                    "Content-Type", ""
                ).startswith("image/"):
                    with self._lock:
                        self._retry_at[name] = time.monotonic() + RETRY_COOLDOWN_SECONDS
                    return remote_url
            with tempfile.NamedTemporaryFile(dir=self.folder, delete=False) as output:
                temp = Path(output.name)
                output.write(image)
            os.replace(temp, target)
            with self._lock:
                self._scan_known_locked().add(name)
                self._retry_at.pop(name, None)
            return f"/posters/{name}"
        except OSError:
            with self._lock:
                self._retry_at[name] = time.monotonic() + RETRY_COOLDOWN_SECONDS
            return remote_url
        finally:
            if temp and temp.exists():
                try:
                    temp.unlink()
                except OSError:
                    pass

    def queue(self, kind, item_id, remote_url, *, on_saved=None):
        """Non-blocking deduplicated background cache of a TMDB image."""
        if not self.enabled:
            return False
        name = self._filename(kind, item_id)
        if not name or not is_allowed_remote_image(remote_url):
            return False
        if self.local_url(kind, item_id):
            return False
        now = time.monotonic()
        with self._lock:
            if name in self._inflight or self._retry_at.get(name, 0.0) > now:
                return False
            self._inflight.add(name)
            if self._executor is None:
                self._executor = ThreadPoolExecutor(
                    max_workers=self.max_workers, thread_name_prefix="media-cache"
                )
            executor = self._executor

        def _worker():
            try:
                saved = self.ensure(kind, item_id, remote_url)
                if saved and saved.startswith("/posters/") and on_saved:
                    try:
                        on_saved(saved)
                    except Exception:
                        pass
            finally:
                with self._lock:
                    self._inflight.discard(name)

        try:
            executor.submit(_worker)
            return True
        except RuntimeError:
            with self._lock:
                self._inflight.discard(name)
            return False

    def warm_library(self, db, catalog, *, want_tr_poster=False, poster_locale=None, limit=500):
        """Queue offline downloads for all active library posters, backdrops & favorite people."""
        if not self.enabled:
            return 0
        if want_tr_poster and not poster_locale:
            poster_locale = "tr"
        if poster_locale and f"{poster_locale}_poster" not in ALLOWED_KINDS:
            poster_locale = None
        rows = db.query(
            "SELECT id, tmdb_id, poster_path, deleted_at, catalog_pending FROM movies "
            "WHERE deleted_at IS NULL AND tmdb_id IS NOT NULL "
            "ORDER BY id DESC LIMIT ?",
            limit,
        )
        ids = [r["tmdb_id"] for r in rows if is_valid_id(r["tmdb_id"])]
        cached = catalog.cached(ids)
        missing_meta = []
        queued = 0
        for row in rows:
            mid = row["tmdb_id"]
            if not is_valid_id(mid):
                continue
            payload = cached.get(mid) or {}
            details = payload.get("details") or {}
            locales_map = payload.get("locales") or {}
            orig_lang = str(details.get("original_language") or "").lower()
            target_langs = []
            if poster_locale:
                target_langs.append(poster_locale)
            if orig_lang and f"{orig_lang}_poster" in ALLOWED_KINDS and orig_lang not in target_langs:
                target_langs.append(orig_lang)

            needs_loc_meta = False
            for tlang in target_langs:
                loc_data = locales_map.get(tlang) or (payload.get("tr") if tlang == "tr" else None) or {}
                if "poster_url" not in loc_data:
                    needs_loc_meta = True
                    break
            if "backdrop_url" not in details or needs_loc_meta:
                missing_meta.append(row)

            poster_remote = (
                row["poster_path"]
                if isinstance(row["poster_path"], str)
                and row["poster_path"].startswith("https://")
                else details.get("poster_url")
            )
            if poster_remote and not self.local_url("poster", mid):
                movie_row_id = row["id"]

                def _save_poster(local_path, row_id=movie_row_id):
                    db.execute(
                        "UPDATE movies SET poster_path=? WHERE id=? AND (poster_path IS NULL OR poster_path LIKE 'https://%')",
                        local_path,
                        row_id,
                    )

                if self.queue("poster", mid, poster_remote, on_saved=_save_poster):
                    queued += 1

            backdrop_remote = details.get("backdrop_url")
            if backdrop_remote and not self.local_url("backdrop", mid):
                if self.queue("backdrop", mid, backdrop_remote):
                    queued += 1

            for tlang in target_langs:
                loc_data = locales_map.get(tlang) or (payload.get("tr") if tlang == "tr" else None) or {}
                loc_poster = loc_data.get("poster_url")
                kind = f"{tlang}_poster"
                if loc_poster and not self.local_url(kind, mid):
                    if self.queue(kind, mid, loc_poster):
                        queued += 1

        if missing_meta and getattr(catalog, "background", False):
            scheduled = catalog.schedule(
                missing_meta[:36],
                preloaded=cached,
                want_tr_poster=(poster_locale == "tr"),
                poster_locale=poster_locale,
            )
            queued += len(scheduled)

        # Also warm portraits for favorite people if metadata already cached
        try:
            people_rows = db.query(
                "SELECT pm.person_id, pm.data_json FROM person_favorites pf "
                "JOIN person_metadata pm ON pm.person_id = pf.person_id "
                "WHERE pf.favorite = 1 LIMIT 60"
            )
            import json

            for prow in people_rows:
                pid = prow["person_id"]
                if not is_valid_id(pid) or self.local_url("person", pid):
                    continue
                try:
                    pdata = json.loads(prow["data_json"] or "{}")
                except (ValueError, TypeError):
                    continue
                portrait = pdata.get("portrait_url")
                if not portrait and isinstance(pdata.get("profile_path"), str) and pdata["profile_path"].startswith("/"):
                    portrait = f"https://image.tmdb.org/t/p/w185{pdata['profile_path']}"
                if portrait and self.queue("person", pid, portrait):
                    queued += 1
        except Exception:
            pass
        return queued

    def stats(self, db):
        """Return offline artwork coverage summary for Settings UI."""
        rows = db.query(
            "SELECT tmdb_id FROM movies WHERE deleted_at IS NULL AND tmdb_id IS NOT NULL"
        )
        tmdb_ids = list({r["tmdb_id"] for r in rows if is_valid_id(r["tmdb_id"])})
        posters_cached = sum(1 for mid in tmdb_ids if self.local_url("poster", mid))
        backdrops_cached = sum(1 for mid in tmdb_ids if self.local_url("backdrop", mid))
        total_bytes = 0
        try:
            if self.folder.exists():
                with os.scandir(self.folder) as entries:
                    for entry in entries:
                        if entry.is_file():
                            total_bytes += entry.stat().st_size
        except OSError:
            pass
        return {
            "total_tmdb": len(tmdb_ids),
            "posters_cached": posters_cached,
            "backdrops_cached": backdrops_cached,
            "size_mb": round(total_bytes / (1024 * 1024), 1),
        }
