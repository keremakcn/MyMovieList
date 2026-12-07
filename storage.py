"""Local persistence. Migrations never discard library records."""

import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from unicodedata import combining, normalize
from uuid import uuid4

from flask import g, has_request_context


MAX_SHELVES = 15

# Distinctive genres come before broad catch-alls (like Drama) so auto-sorting
# places multi-genre films (e.g. Interstellar: Adventure, Drama, Science Fiction)
# into their signature category rather than dumping everything into Drama.
SHELF_GENRE_PRIORITY = (
    ("Animation", "Animasyon", ("animation", "animasyon")),
    ("Documentary", "Belgesel", ("documentary", "belgesel")),
    ("Horror", "Korku", ("horror", "korku")),
    ("Science Fiction", "Bilim Kurgu", ("science fiction", "sci-fi", "scifi", "bilim kurgu", "bilim-kurgu")),
    ("Fantasy", "Fantastik", ("fantasy", "fantastik")),
    ("Western", "Western", ("western",)),
    ("War", "Savaş", ("war", "savaş", "savas")),
    ("Music", "Müzik", ("music", "müzik", "muzik", "musical", "müzikal")),
    ("Romance", "Romantik", ("romance", "romantik")),
    ("Mystery", "Gizem", ("mystery", "gizem")),
    ("Crime", "Suç", ("crime", "suç", "suc")),
    ("Comedy", "Komedi", ("comedy", "komedi")),
    ("Action", "Aksiyon", ("action", "aksiyon")),
    ("Thriller", "Gerilim", ("thriller", "gerilim")),
    ("History", "Tarih", ("history", "tarih")),
    ("Family", "Aile", ("family", "aile")),
    ("Adventure", "Macera", ("adventure", "macera")),
    ("Drama", "Dram", ("drama", "dram")),
    ("TV Movie", "TV Filmi", ("tv movie", "tv filmi")),
)

_GENRE_SHELF_LABELS = {
    "Animation": {"en": "Animation", "tr": "Animasyon", "es": "Animación", "de": "Animation", "pt": "Animação", "fr": "Animation", "it": "Animazione", "sv": "Animerat"},
    "Documentary": {"en": "Documentary", "tr": "Belgesel", "es": "Documental", "de": "Dokumentarfilm", "pt": "Documentário", "fr": "Documentaire", "it": "Documentario", "sv": "Dokumentär"},
    "Horror": {"en": "Horror", "tr": "Korku", "es": "Terror", "de": "Horror", "pt": "Terror", "fr": "Horreur", "it": "Horror", "sv": "Skräck"},
    "Science Fiction": {"en": "Science Fiction", "tr": "Bilim Kurgu", "es": "Ciencia ficción", "de": "Science-Fiction", "pt": "Ficção científica", "fr": "Science-Fiction", "it": "Fantascienza", "sv": "Science fiction"},
    "Fantasy": {"en": "Fantasy", "tr": "Fantastik", "es": "Fantasía", "de": "Fantasy", "pt": "Fantasia", "fr": "Fantastique", "it": "Fantasy", "sv": "Fantasy"},
    "Western": {"en": "Western", "tr": "Western", "es": "Western", "de": "Western", "pt": "Faroeste", "fr": "Western", "it": "Western", "sv": "Västern"},
    "War": {"en": "War", "tr": "Savaş", "es": "Bélica", "de": "Kriegsfilm", "pt": "Guerra", "fr": "Guerre", "it": "Guerra", "sv": "Krig"},
    "Music": {"en": "Music", "tr": "Müzik", "es": "Música", "de": "Musik", "pt": "Música", "fr": "Musique", "it": "Musica", "sv": "Musik"},
    "Romance": {"en": "Romance", "tr": "Romantik", "es": "Romance", "de": "Liebesfilm", "pt": "Romance", "fr": "Romance", "it": "Sentimentale", "sv": "Romantik"},
    "Mystery": {"en": "Mystery", "tr": "Gizem", "es": "Misterio", "de": "Mystery", "pt": "Mistério", "fr": "Mystère", "it": "Mistero", "sv": "Mysterium"},
    "Crime": {"en": "Crime", "tr": "Suç", "es": "Crimen", "de": "Krimi", "pt": "Crime", "fr": "Crime", "it": "Crime", "sv": "Kriminal"},
    "Comedy": {"en": "Comedy", "tr": "Komedi", "es": "Comedia", "de": "Komödie", "pt": "Comédia", "fr": "Comédie", "it": "Commedia", "sv": "Komedi"},
    "Action": {"en": "Action", "tr": "Aksiyon", "es": "Acción", "de": "Action", "pt": "Ação", "fr": "Action", "it": "Azione", "sv": "Action"},
    "Thriller": {"en": "Thriller", "tr": "Gerilim", "es": "Suspense", "de": "Thriller", "pt": "Suspense", "fr": "Thriller", "it": "Thriller", "sv": "Thriller"},
    "History": {"en": "History", "tr": "Tarih", "es": "Historia", "de": "Historie", "pt": "História", "fr": "Histoire", "it": "Storia", "sv": "Historia"},
    "Family": {"en": "Family", "tr": "Aile", "es": "Familia", "de": "Familie", "pt": "Família", "fr": "Familial", "it": "Famiglia", "sv": "Familj"},
    "Adventure": {"en": "Adventure", "tr": "Macera", "es": "Aventura", "de": "Abenteuer", "pt": "Aventura", "fr": "Aventure", "it": "Avventura", "sv": "Äventyr"},
    "Drama": {"en": "Drama", "tr": "Dram", "es": "Drama", "de": "Drama", "pt": "Drama", "fr": "Drame", "it": "Drammatico", "sv": "Drama"},
    "TV Movie": {"en": "TV Movie", "tr": "TV Filmi", "es": "Película de TV", "de": "TV-Film", "pt": "Cinema TV", "fr": "Téléfilm", "it": "Film per la TV", "sv": "TV-film"},
}

_GENRE_ALIAS_TO_KEY = {
    alias: key
    for key, _tr, aliases in SHELF_GENRE_PRIORITY
    for alias in aliases
}
for _gkey, _gmap in _GENRE_SHELF_LABELS.items():
    for _gval in _gmap.values():
        _GENRE_ALIAS_TO_KEY.setdefault(" ".join(_gval.lower().split()), _gkey)

_GENRE_KEY_TO_TR = {key: tr for key, tr, _aliases in SHELF_GENRE_PRIORITY}
_GENRE_KEY_RANK = {key: idx for idx, (key, _tr, _aliases) in enumerate(SHELF_GENRE_PRIORITY)}


class ShelfConflictError(ValueError):
    """Raised when attempting to place films that already live on another shelf."""

    def __init__(self, message, conflicts):
        super().__init__(message)
        self.conflicts = conflicts


def parse_canonical_genres(genre_text):
    """Extract ordered canonical English TMDB genre keys from a movie's genre string."""
    if not genre_text:
        return []
    found = []
    seen = set()
    for part in str(genre_text).replace("/", ",").replace("·", ",").split(","):
        norm = " ".join(part.strip().lower().split())
        if not norm:
            continue
        key = _GENRE_ALIAS_TO_KEY.get(norm)
        if key and key not in seen:
            seen.add(key)
            found.append(key)
    return found


def genre_shelf_label(key, locale="tr"):
    labels = _GENRE_SHELF_LABELS.get(key)
    if labels:
        return labels.get(locale) or labels.get("en") or key
    return _GENRE_KEY_TO_TR.get(key, key) if locale == "tr" else key


def is_genre_shelf_name(name):
    norm = " ".join(str(name or "").strip().lower().split())
    return norm in _GENRE_ALIAS_TO_KEY


def utcnow():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


def search_fold(value):
    """Case/diacritic-insensitive search; never used to write movie names or IDs."""
    normalized = normalize("NFKD", (value or "").casefold().replace("ı", "i"))
    return "".join(character for character in normalized if not combining(character))


def close_request_connections(_exc=None):
    """Close any per-request pooled SQLite connections on Flask appcontext teardown."""
    if not has_request_context():
        return
    cons = getattr(g, "_mml_sqlite_cons", None)
    if not cons:
        return
    g._mml_sqlite_cons = {}
    for con in cons.values():
        try:
            con.close()
        except Exception:
            pass


class Database:
    def __init__(self, path, owner_id=None):
        self.path = str(path)
        self.owner_id = owner_id

    def changed(self, con, movie_id):
        from sync_store import track_movie

        track_movie(con, movie_id, queue=bool(self.owner_id))

    def _open_connection(self):
        con = sqlite3.connect(self.path, timeout=15)
        con.row_factory = sqlite3.Row
        con.create_function("search_fold", 1, search_fold, deterministic=True)
        con.execute("PRAGMA foreign_keys=ON")
        con.execute("PRAGMA temp_store=MEMORY")
        con.execute("PRAGMA cache_size=-16000")
        return con

    @contextmanager
    def connect(self, write=False):
        pooled = None
        if has_request_context():
            cons = getattr(g, "_mml_sqlite_cons", None)
            if cons is None:
                cons = {}
                g._mml_sqlite_cons = cons
            candidate = cons.get(self.path)
            if candidate is None:
                candidate = self._open_connection()
                cons[self.path] = candidate
            if not candidate.in_transaction:
                pooled = candidate
        if pooled is not None:
            try:
                if write:
                    pooled.execute("BEGIN IMMEDIATE")
                yield pooled
                if write:
                    pooled.commit()
            except Exception:
                if pooled.in_transaction:
                    pooled.rollback()
                raise
            return
        con = self._open_connection()
        try:
            if write:
                con.execute("BEGIN IMMEDIATE")
            yield con
            if write:
                con.commit()
        except Exception:
            con.rollback()
            raise
        finally:
            con.close()

    def query(self, sql, *params):
        with self.connect() as con:
            return [dict(row) for row in con.execute(sql, params)]

    def execute(self, sql, *params):
        with self.connect(write=True) as con:
            return con.execute(sql, params).rowcount

    def library_stats(self):
        """One local summary for the selected library, excluding removed films from totals."""
        return self.query(
            "SELECT COALESCE(SUM(deleted_at IS NULL),0) total, "
            "COALESCE(SUM(deleted_at IS NULL AND status='Watchlist'),0) watchlist, "
            "COALESCE(SUM(deleted_at IS NULL AND status='Watched'),0) watched, "
            "COALESCE(SUM(deleted_at IS NULL AND favorite=1),0) favorites, "
            "ROUND(AVG(CASE WHEN deleted_at IS NULL THEN rating END),1) average, "
            "COALESCE(SUM(deleted_at IS NOT NULL),0) trash "
            "FROM movies"
        )[0]

    def profile_films(self):
        """Small local shelves; personal notes never enter the profile view."""
        fields = "id,title,year,tmdb_id,poster_path,rating,watched_date,catalog_pending"
        favorites = self.query(
            f"SELECT {fields} FROM movies WHERE deleted_at IS NULL AND favorite=1 "
            "ORDER BY order_key DESC,id DESC LIMIT 6"
        )
        recent = self.query(
            f"SELECT {fields} FROM movies WHERE deleted_at IS NULL AND status='Watched' "
            "AND date(watched_date) IS NOT NULL "
            "ORDER BY watched_date DESC,order_key DESC,id DESC LIMIT 6"
        )
        dated = bool(recent)
        if not dated:
            recent = self.query(
                f"SELECT {fields} FROM movies WHERE deleted_at IS NULL "
                "ORDER BY order_key DESC,id DESC LIMIT 6"
            )
        return {"favorites": favorites, "recent": recent, "dated": dated}

    def showcase_films(self, keys):
        """Resolve only the owner's explicit picks, in their chosen order."""
        if not keys:
            return []
        rows = self.query(
            "SELECT id,record_key,title,year,tmdb_id,poster_path,rating,catalog_pending "
            "FROM movies WHERE deleted_at IS NULL AND record_key IN ("
            + ",".join("?" for _ in keys)
            + ")",
            *keys,
        )
        by_key = {movie["record_key"]: movie for movie in rows}
        return [by_key[key] for key in keys if key in by_key]

    def showcase_choices(self, query, page):
        """Paged local library search; no notes or online catalog requests."""
        clauses, params = ["deleted_at IS NULL"], []
        if query:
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
        count = self.query("SELECT COUNT(*) n FROM movies WHERE " + where, *params)[0][
            "n"
        ]
        pages = max(1, (count + 19) // 20)
        page = max(1, min(page, pages))
        rows = self.query(
            "SELECT id,record_key,title,year,tmdb_id,poster_path,catalog_pending FROM movies WHERE "
            + where
            + " ORDER BY order_key DESC,id DESC LIMIT 20 OFFSET ?",
            *params,
            (page - 1) * 20,
        )
        return {"movies": rows, "page": page, "pages": pages, "count": count}

    def migrate(self):
        os.makedirs(os.path.dirname(os.path.abspath(self.path)), exist_ok=True)
        with self.connect() as con:
            try:
                con.execute("PRAGMA journal_mode=WAL")
                con.execute("PRAGMA synchronous=NORMAL")
            except sqlite3.OperationalError:
                pass
            version = con.execute("PRAGMA user_version").fetchone()[0]
            if version > 4:
                raise RuntimeError("This library was created by a newer app version.")
            has_movies = con.execute(
                "SELECT 1 FROM sqlite_master WHERE name='movies'"
            ).fetchone()
            if has_movies and version < 4:
                backup_path = (
                    self.path
                    + ".before-v4-"
                    + datetime.now().strftime("%Y%m%d-%H%M%S")
                    + ".bak"
                )
                with sqlite3.connect(backup_path) as backup:
                    con.backup(backup)
        with self.connect(write=True) as con:
            con.execute("""CREATE TABLE IF NOT EXISTS movies (
                id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL,
                year INTEGER, genre TEXT, status TEXT NOT NULL DEFAULT 'Watchlist',
                rating INTEGER, note TEXT, favorite INTEGER NOT NULL DEFAULT 0,
                watched_date TEXT, catalog_id INTEGER)""")
            columns = {r["name"] for r in con.execute("PRAGMA table_info(movies)")}
            additions = {
                "year": "INTEGER",
                "genre": "TEXT",
                "status": "TEXT NOT NULL DEFAULT 'Watchlist'",
                "rating": "INTEGER",
                "note": "TEXT",
                "favorite": "INTEGER NOT NULL DEFAULT 0",
                "watched_date": "TEXT",
                "catalog_id": "INTEGER",
                "tmdb_id": "INTEGER",
                "poster_path": "TEXT",
                "overview": "TEXT",
                "runtime": "INTEGER",
                "director": "TEXT",
                "cast_list": "TEXT",
                "score_percent": "INTEGER",
                "created_at": "TEXT",
                "updated_at": "TEXT",
                "deleted_at": "TEXT",
                "entities_json": "TEXT",
                "record_key": "TEXT",
                "order_key": "TEXT",
                "sync_added_at": "TEXT",
                "catalog_pending": "INTEGER NOT NULL DEFAULT 0",
                "shelf_position": "INTEGER",
            }
            for column, kind in additions.items():
                if column not in columns:
                    con.execute(f"ALTER TABLE movies ADD COLUMN {column} {kind}")
            # A duplicate must never be "fixed" by deleting someone's notes.
            duplicate = con.execute(
                "SELECT tmdb_id FROM movies WHERE tmdb_id IS NOT NULL GROUP BY tmdb_id HAVING COUNT(*)>1"
            ).fetchone()
            if duplicate:
                raise RuntimeError(
                    "Duplicate TMDB records detected. Migration stopped without deleting records; reconcile the backed-up library first."
                )
            con.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS idx_movies_tmdb_id ON movies(tmdb_id)"
            )
            con.execute(
                "CREATE INDEX IF NOT EXISTS idx_movies_active_status ON movies(deleted_at, status, id)"
            )
            con.execute(
                "CREATE INDEX IF NOT EXISTS idx_movies_active_favorite ON movies(deleted_at, favorite, id)"
            )
            con.execute(
                "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)"
            )
            # Discovery credentials now live exclusively in the hosted gateway.
            con.execute("PRAGMA secure_delete=ON")
            con.execute("DELETE FROM settings WHERE key='tmdb_token'")
            con.execute("""CREATE TABLE IF NOT EXISTS recommendation_likes (
                movie_id INTEGER PRIMARY KEY REFERENCES movies(id), created_at TEXT NOT NULL)""")
            con.execute("""CREATE TABLE IF NOT EXISTS recommendation_dismissals (
                tmdb_id INTEGER PRIMARY KEY, title TEXT NOT NULL, created_at TEXT NOT NULL)""")
            con.execute("""CREATE TABLE IF NOT EXISTS movie_metadata (
                tmdb_id INTEGER PRIMARY KEY CHECK(tmdb_id>0), english_title TEXT NOT NULL,
                original_title TEXT NOT NULL, turkish_title TEXT NOT NULL,
                data_json TEXT NOT NULL, fetched_at TEXT NOT NULL)""")
            # Legacy IDs determine existing order, including removed films.
            # A portable key preserves that order on another device.
            for row in con.execute(
                "SELECT id,tmdb_id,created_at FROM movies WHERE record_key IS NULL ORDER BY id"
            ).fetchall():
                suffix = str(uuid4())
                key = f"tmdb:{row['tmdb_id']}" if row["tmdb_id"] else f"custom:{suffix}"
                con.execute(
                    "UPDATE movies SET record_key=?,order_key=?,sync_added_at=? WHERE id=?",
                    (
                        key,
                        f"{row['id']:020}:{suffix}",
                        row["created_at"] or utcnow(),
                        row["id"],
                    ),
                )
            con.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS idx_movies_record_key ON movies(record_key)"
            )
            con.execute(
                "CREATE INDEX IF NOT EXISTS idx_movies_active_order ON movies(deleted_at,order_key)"
            )
            con.execute("""CREATE TABLE IF NOT EXISTS shelves (
                id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
                position INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
                kind TEXT NOT NULL DEFAULT 'custom')""")
            shelf_cols = {
                row["name"]
                for row in con.execute("PRAGMA table_info(shelves)").fetchall()
            }
            if "kind" not in shelf_cols:
                con.execute(
                    "ALTER TABLE shelves ADD COLUMN kind TEXT NOT NULL DEFAULT 'custom'"
                )
                for srow in con.execute("SELECT id, name FROM shelves").fetchall():
                    if is_genre_shelf_name(srow["name"]):
                        con.execute(
                            "UPDATE shelves SET kind='genre' WHERE id=?",
                            (srow["id"],),
                        )
            con.execute("""CREATE TABLE IF NOT EXISTS shelf_movies (
                shelf_id INTEGER NOT NULL REFERENCES shelves(id) ON DELETE CASCADE,
                movie_id INTEGER NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
                position INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (shelf_id, movie_id))""")
            con.execute(
                "CREATE INDEX IF NOT EXISTS idx_shelf_movies_order ON shelf_movies(shelf_id, position)"
            )
            from sync_store import create_tables

            create_tables(con)
            con.execute("PRAGMA user_version=4")

    def movie(self, movie_id, include_deleted=False):
        rows = self.query(
            "SELECT * FROM movies WHERE id=?"
            + ("" if include_deleted else " AND deleted_at IS NULL"),
            movie_id,
        )
        return rows[0] if rows else None

    def membership(self, ids):
        ids = list(dict.fromkeys(ids))
        if not ids:
            return {}
        rows = self.query(
            "SELECT id,tmdb_id,status FROM movies WHERE deleted_at IS NULL AND tmdb_id IN ("
            + ",".join("?" for _ in ids)
            + ")",
            *ids,
        )
        return {row["tmdb_id"]: row for row in rows}

    def add_tmdb(self, values):
        with self.connect(write=True) as con:
            existing = con.execute(
                "SELECT * FROM movies WHERE tmdb_id=?", (values["tmdb_id"],)
            ).fetchone()
            if existing:
                if existing["deleted_at"]:
                    con.execute(
                        "UPDATE movies SET deleted_at=NULL WHERE id=?",
                        (existing["id"],),
                    )
                    self.changed(con, existing["id"])
                return existing["id"], False
            values = dict(values, created_at=utcnow(), updated_at=utcnow())
            columns = ",".join(values)
            cur = con.execute(
                f"INSERT INTO movies ({columns}) VALUES ({','.join('?' for _ in values)})",
                tuple(values.values()),
            )
            movie_id = cur.lastrowid
            self.changed(con, movie_id)
            return movie_id, True

    def add_custom(self, values):
        values = dict(values, created_at=utcnow(), updated_at=utcnow())
        with self.connect(write=True) as con:
            cur = con.execute(
                "INSERT INTO movies ("
                + ",".join(values)
                + ") VALUES ("
                + ",".join("?" for _ in values)
                + ")",
                tuple(values.values()),
            )
            movie_id = cur.lastrowid
            self.changed(con, movie_id)
            return movie_id

    def update_personal(self, movie_id, values):
        if not set(values) <= {"note", "rating", "watched_date", "favorite", "status"}:
            raise ValueError("Unsupported personal fields.")
        values = dict(values, updated_at=utcnow())
        with self.connect(write=True) as con:
            changed = con.execute(
                "UPDATE movies SET "
                + ",".join(k + "=?" for k in values)
                + " WHERE id=? AND deleted_at IS NULL",
                (*values.values(), movie_id),
            ).rowcount
            if changed:
                self.changed(con, movie_id)
            return changed

    def remove(self, movie_id):
        with self.connect(write=True) as con:
            row = con.execute("SELECT * FROM movies WHERE id=?", (movie_id,)).fetchone()
            if not row:
                return None
            marker = row["deleted_at"] or utcnow()
            con.execute("UPDATE movies SET deleted_at=? WHERE id=?", (marker, movie_id))
            if row["deleted_at"] is None:
                self.changed(con, movie_id)
            return marker

    def restore(self, movie_id, marker=None):
        with self.connect(write=True) as con:
            row = con.execute(
                "SELECT deleted_at FROM movies WHERE id=?", (movie_id,)
            ).fetchone()
            if not row:
                return False
            if row["deleted_at"] is None:
                return True
            # An old toast cannot undo a later, separate deletion.
            if marker and row["deleted_at"] != marker:
                return False
            con.execute("UPDATE movies SET deleted_at=NULL WHERE id=?", (movie_id,))
            self.changed(con, movie_id)
            return True

    def save_survey(self, entries, mode):
        """Atomic and retry-safe: personal columns on existing movies never change."""
        with self.connect(write=True) as con:
            chosen = []
            created = 0
            for tmdb_id, values in entries:
                row = con.execute(
                    "SELECT id FROM movies WHERE tmdb_id=?", (tmdb_id,)
                ).fetchone()
                if row:
                    movie_id = row["id"]
                    con.execute(
                        "UPDATE movies SET deleted_at=NULL WHERE id=?", (movie_id,)
                    )
                else:
                    values = dict(
                        values,
                        tmdb_id=tmdb_id,
                        status="Watched",
                        created_at=utcnow(),
                        updated_at=utcnow(),
                    )
                    columns = ",".join(values)
                    cur = con.execute(
                        f"INSERT INTO movies ({columns}) VALUES ({','.join('?' for _ in values)})",
                        tuple(values.values()),
                    )
                    movie_id = cur.lastrowid
                    created += 1
                chosen.append(movie_id)
                self.changed(con, movie_id)
            con.execute("DELETE FROM recommendation_likes")
            con.executemany(
                "INSERT INTO recommendation_likes(movie_id,created_at) VALUES (?,?)",
                [(mid, utcnow()) for mid in chosen],
            )
            con.execute(
                "INSERT OR REPLACE INTO settings(key,value) VALUES ('recommendation_mode',?)",
                (mode,),
            )
            con.execute(
                "INSERT OR REPLACE INTO settings(key,value) VALUES ('recommendation_onboarding','complete')"
            )
            return created

    def list_shelves(self):
        rows = self.query(
            "SELECT id,name,position,created_at,kind FROM shelves ORDER BY position ASC, id ASC"
        )
        if not rows:
            return []
        links = self.query(
            "SELECT sm.shelf_id, sm.movie_id FROM shelf_movies sm "
            "JOIN movies m ON m.id=sm.movie_id AND m.deleted_at IS NULL "
            "ORDER BY sm.shelf_id ASC, sm.position ASC, sm.movie_id ASC"
        )
        by_shelf = {}
        for link in links:
            by_shelf.setdefault(link["shelf_id"], []).append(link["movie_id"])
        result = []
        for row in rows:
            mids = by_shelf.get(row["id"], [])
            kind = row["kind"] if row["kind"] in ("genre", "custom") else "custom"
            result.append(
                {
                    "id": row["id"],
                    "name": row["name"],
                    "kind": kind,
                    "position": row["position"],
                    "movie_ids": mids,
                    "count": len(mids),
                }
            )
        return result

    def shelf(self, shelf_id):
        for item in self.list_shelves():
            if item["id"] == shelf_id:
                return item
        return None

    def create_shelf(self, name, *, kind="custom"):
        clean = " ".join(str(name or "").split())
        if not 1 <= len(clean) <= 40:
            raise ValueError("Enter a shelf name (1–40 characters).")
        safe_kind = "genre" if kind == "genre" else "custom"
        with self.connect(write=True) as con:
            total = con.execute("SELECT COUNT(*) n FROM shelves").fetchone()["n"]
            if total >= MAX_SHELVES:
                raise ValueError(f"You can create up to {MAX_SHELVES} shelves.")
            max_pos = con.execute(
                "SELECT COALESCE(MAX(position), -1) p FROM shelves"
            ).fetchone()["p"]
            cur = con.execute(
                "INSERT INTO shelves(name, position, created_at, kind) VALUES (?,?,?,?)",
                (clean, max_pos + 1, utcnow(), safe_kind),
            )
            shelf_id = cur.lastrowid
        return self.shelf(shelf_id)

    def rename_shelf(self, shelf_id, name):
        clean = " ".join(str(name or "").split())
        if not 1 <= len(clean) <= 40:
            raise ValueError("Enter a shelf name (1–40 characters).")
        with self.connect(write=True) as con:
            changed = con.execute(
                "UPDATE shelves SET name=? WHERE id=?", (clean, shelf_id)
            ).rowcount
            if not changed:
                raise ValueError("Shelf not found.")
        return self.shelf(shelf_id)

    def delete_shelf(self, shelf_id):
        with self.connect(write=True) as con:
            changed = con.execute("DELETE FROM shelves WHERE id=?", (shelf_id,)).rowcount
            return bool(changed)

    def set_shelf_movies(self, shelf_id, movie_ids, *, move=False):
        unique_ids = []
        seen = set()
        for raw in movie_ids or ():
            try:
                mid = int(raw)
            except (TypeError, ValueError):
                continue
            if mid > 0 and mid not in seen:
                seen.add(mid)
                unique_ids.append(mid)
                if len(unique_ids) >= 500:
                    break
        with self.connect(write=True) as con:
            shelf_row = con.execute(
                "SELECT kind FROM shelves WHERE id=?", (shelf_id,)
            ).fetchone()
            if not shelf_row:
                raise ValueError("Shelf not found.")
            is_genre_shelf = shelf_row["kind"] == "genre"
            valid_ids = []
            if unique_ids:
                present = {
                    r["id"]
                    for r in con.execute(
                        "SELECT id FROM movies WHERE deleted_at IS NULL AND id IN ("
                        + ",".join("?" for _ in unique_ids)
                        + ")",
                        unique_ids,
                    ).fetchall()
                }
                valid_ids = [mid for mid in unique_ids if mid in present]
            if valid_ids and is_genre_shelf:
                placeholders = ",".join("?" for _ in valid_ids)
                conflict_rows = con.execute(
                    "SELECT sm.movie_id, sm.shelf_id, s.name AS shelf_name, m.title "
                    "FROM shelf_movies sm "
                    "JOIN shelves s ON s.id = sm.shelf_id "
                    "JOIN movies m ON m.id = sm.movie_id "
                    f"WHERE sm.shelf_id != ? AND s.kind = 'genre' AND sm.movie_id IN ({placeholders})",
                    [shelf_id, *valid_ids],
                ).fetchall()
                if conflict_rows:
                    if not move:
                        conflicts = [
                            {
                                "movie_id": r["movie_id"],
                                "shelf_id": r["shelf_id"],
                                "shelf_name": r["shelf_name"],
                                "title": r["title"],
                            }
                            for r in conflict_rows
                        ]
                        first = conflicts[0]
                        raise ShelfConflictError(
                            f"\"{first['title']}\" is already on \"{first['shelf_name']}\". Remove it there or move it first.",
                            conflicts,
                        )
                    conflict_ids = list({r["movie_id"] for r in conflict_rows})
                    c_ph = ",".join("?" for _ in conflict_ids)
                    con.execute(
                        "DELETE FROM shelf_movies "
                        "WHERE shelf_id != ? "
                        "AND shelf_id IN (SELECT id FROM shelves WHERE kind = 'genre') "
                        f"AND movie_id IN ({c_ph})",
                        [shelf_id, *conflict_ids],
                    )
            con.execute("DELETE FROM shelf_movies WHERE shelf_id=?", (shelf_id,))
            if valid_ids:
                con.executemany(
                    "INSERT INTO shelf_movies(shelf_id, movie_id, position) VALUES (?,?,?)",
                    [(shelf_id, mid, idx) for idx, mid in enumerate(valid_ids)],
                )
        return self.shelf(shelf_id)

    def _movie_genre_rows(self, con):
        rows = con.execute(
            "SELECT id, genre FROM movies WHERE deleted_at IS NULL "
            "ORDER BY CASE WHEN shelf_position IS NOT NULL THEN 0 ELSE 1 END, "
            "shelf_position ASC, order_key DESC, id DESC"
        ).fetchall()
        placed = {
            r["movie_id"]
            for r in con.execute(
                "SELECT DISTINCT sm.movie_id FROM shelf_movies sm "
                "JOIN shelves s ON s.id = sm.shelf_id WHERE s.kind = 'genre'"
            ).fetchall()
        }
        return rows, placed

    def genre_shelf_buckets(self, *, locale="tr"):
        """Summarize library genres with unplaced film counts for category shelf creation."""
        with self.connect() as con:
            rows, placed = self._movie_genre_rows(con)
        stats = {
            key: {
                "key": key,
                "label": genre_shelf_label(key, locale),
                "primary_unplaced": 0,
                "matching_unplaced": 0,
                "total_count": 0,
                "already_placed": 0,
            }
            for key, _tr, _aliases in SHELF_GENRE_PRIORITY
        }
        unplaced_total = 0
        for row in rows:
            mid = row["id"]
            keys = parse_canonical_genres(row["genre"])
            is_placed = mid in placed
            if not is_placed:
                unplaced_total += 1
            if not keys:
                continue
            primary = min(keys, key=lambda k: _GENRE_KEY_RANK[k])
            for k in keys:
                stats[k]["total_count"] += 1
                if is_placed:
                    stats[k]["already_placed"] += 1
                else:
                    stats[k]["matching_unplaced"] += 1
            if not is_placed:
                stats[primary]["primary_unplaced"] += 1
        buckets = [item for item in stats.values() if item["total_count"] > 0]
        buckets.sort(
            key=lambda x: (
                -x["primary_unplaced"],
                -x["matching_unplaced"],
                -x["total_count"],
                _GENRE_KEY_RANK[x["key"]],
            )
        )
        return {
            "categories": buckets,
            "unplaced_total": unplaced_total,
            "placed_total": len(placed),
        }

    def create_category_shelves(self, genre_keys, *, locale="tr"):
        """Create or populate exclusive genre shelves from unplaced library films (1 film = 1 shelf)."""
        valid_keys = []
        seen = set()
        for raw in genre_keys or ():
            text_val = " ".join(str(raw or "").strip().lower().split())
            key = _GENRE_ALIAS_TO_KEY.get(text_val)
            if not key:
                for canonical, _tr, _aliases in SHELF_GENRE_PRIORITY:
                    if canonical.lower() == text_val:
                        key = canonical
                        break
            if key and key not in seen:
                seen.add(key)
                valid_keys.append(key)
        if not valid_keys:
            raise ValueError("Choose at least one genre.")

        with self.connect(write=True) as con:
            existing_shelves = con.execute(
                "SELECT id, name, position FROM shelves ORDER BY position ASC, id ASC"
            ).fetchall()
            by_norm_name = {
                " ".join(r["name"].lower().split()): r for r in existing_shelves
            }
            rows, placed = self._movie_genre_rows(con)

            # Group unplaced movies exclusively across selected genres.
            buckets = {k: [] for k in valid_keys}
            selected_set = set(valid_keys)
            single_mode = len(valid_keys) == 1
            for row in rows:
                mid = row["id"]
                if mid in placed:
                    continue
                mkeys = [k for k in parse_canonical_genres(row["genre"]) if k in selected_set]
                if not mkeys:
                    continue
                chosen = valid_keys[0] if single_mode else min(mkeys, key=lambda k: _GENRE_KEY_RANK[k])
                buckets[chosen].append(mid)

            # Only build shelves that actually receive movies (or the single chosen genre if user picked 1).
            active_keys = [k for k in valid_keys if buckets[k]]
            if not active_keys:
                raise ValueError("All matching films are already placed on shelves.")

            new_needed = sum(
                1
                for k in active_keys
                if " ".join(genre_shelf_label(k, locale).lower().split()) not in by_norm_name
            )
            if len(existing_shelves) + new_needed > MAX_SHELVES:
                raise ValueError(f"You can create up to {MAX_SHELVES} shelves.")

            max_pos = max((r["position"] for r in existing_shelves), default=-1)
            created_count = 0
            assigned_count = 0
            first_shelf_id = None
            now_ts = utcnow()

            # Sort active keys by movie count desc so largest genres appear first
            active_keys.sort(key=lambda k: (-len(buckets[k]), _GENRE_KEY_RANK[k]))

            for key in active_keys:
                label = genre_shelf_label(key, locale)
                norm = " ".join(label.lower().split())
                existing = by_norm_name.get(norm)
                if existing is not None:
                    shelf_id = existing["id"]
                    con.execute("UPDATE shelves SET kind='genre' WHERE id=?", (shelf_id,))
                    start_pos = (
                        con.execute(
                            "SELECT COALESCE(MAX(position), -1) p FROM shelf_movies WHERE shelf_id=?",
                            (shelf_id,),
                        ).fetchone()["p"]
                        + 1
                    )
                    current_count = con.execute(
                        "SELECT COUNT(*) n FROM shelf_movies WHERE shelf_id=?",
                        (shelf_id,),
                    ).fetchone()["n"]
                else:
                    max_pos += 1
                    cur = con.execute(
                        "INSERT INTO shelves(name, position, created_at, kind) VALUES (?,?,?,?)",
                        (label, max_pos, now_ts, "genre"),
                    )
                    shelf_id = cur.lastrowid
                    start_pos = 0
                    current_count = 0
                    created_count += 1
                if first_shelf_id is None:
                    first_shelf_id = shelf_id
                room = max(0, 500 - current_count)
                to_add = buckets[key][:room]
                if to_add:
                    con.executemany(
                        "INSERT OR IGNORE INTO shelf_movies(shelf_id, movie_id, position) VALUES (?,?,?)",
                        [(shelf_id, mid, start_pos + i) for i, mid in enumerate(to_add)],
                    )
                    assigned_count += len(to_add)

        return {
            "created_count": created_count,
            "assigned_count": assigned_count,
            "first_shelf_id": first_shelf_id,
            "shelves": self.list_shelves(),
        }

    def reorder_shelves(self, shelf_ids):
        ordered = []
        seen = set()
        for raw in shelf_ids or ():
            try:
                sid = int(raw)
            except (TypeError, ValueError):
                continue
            if sid > 0 and sid not in seen:
                seen.add(sid)
                ordered.append(sid)
        with self.connect(write=True) as con:
            existing = [
                r["id"]
                for r in con.execute(
                    "SELECT id FROM shelves ORDER BY position ASC, id ASC"
                ).fetchall()
            ]
            existing_set = set(existing)
            final_order = [sid for sid in ordered if sid in existing_set]
            final_order.extend(sid for sid in existing if sid not in seen)
            con.executemany(
                "UPDATE shelves SET position=? WHERE id=?",
                [(idx, sid) for idx, sid in enumerate(final_order)],
            )
        return self.list_shelves()

    def reorder_library_movies(self, movie_ids):
        """Persist manual 3D shelf order without mutating immutable cloud order_key."""
        ordered = []
        seen = set()
        for raw in movie_ids or ():
            try:
                mid = int(raw)
            except (TypeError, ValueError):
                continue
            if mid > 0 and mid not in seen:
                seen.add(mid)
                ordered.append(mid)
                if len(ordered) >= 500:
                    break
        if len(ordered) < 2:
            return []
        with self.connect(write=True) as con:
            current = [
                r["id"]
                for r in con.execute(
                    "SELECT id FROM movies WHERE deleted_at IS NULL "
                    "ORDER BY CASE WHEN shelf_position IS NOT NULL THEN 0 ELSE 1 END, "
                    "shelf_position ASC, "
                    "CASE WHEN favorite=1 THEN 1 WHEN status='Watched' THEN 2 ELSE 3 END, "
                    "order_key DESC"
                ).fetchall()
            ]
            current_set = set(current)
            valid = [mid for mid in ordered if mid in current_set]
            if len(valid) < 2:
                return current
            valid_set = set(valid)
            it = iter(valid)
            merged = [next(it) if mid in valid_set else mid for mid in current]
            con.executemany(
                "UPDATE movies SET shelf_position=? WHERE id=? AND deleted_at IS NULL",
                [(idx, mid) for idx, mid in enumerate(merged)],
            )
            return merged
