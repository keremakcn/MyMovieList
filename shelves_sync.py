"""Cross-device sync store for private custom shelves and 3D shelf order."""

import json
import re
from datetime import datetime, timezone

from field_sync import clock_now
from personal_data import KEY as RECORD_KEY_RE, timestamp
from storage import MAX_SHELVES, is_genre_shelf_name, utcnow

_CTRL_RE = re.compile(r"[\x00-\x1f\x7f]")

KEY_DIRTY = "shelves_sync_dirty"
KEY_EDITED_AT = "shelves_sync_edited_at"
KEY_REVISION = "shelves_sync_revision"
KEY_SNAPSHOT = "shelves_sync_remote_snapshot"


def validate_shelves_payload(shelves, shelf_order):
    """Validate and normalize remote or local shelves + 3D order snapshot."""
    if not isinstance(shelves, list) or len(shelves) > MAX_SHELVES:
        raise ValueError("Invalid shelves list.")
    clean_shelves = []
    for item in shelves:
        if not isinstance(item, dict):
            raise ValueError("Invalid shelf item.")
        raw_name = item.get("name")
        raw_keys = item.get("record_keys")
        if not isinstance(raw_name, str) or not isinstance(raw_keys, list):
            raise ValueError("Invalid shelf fields.")
        name = " ".join(raw_name.split())
        if not 1 <= len(name) <= 40 or _CTRL_RE.search(name):
            raise ValueError("Invalid shelf name.")
        keys = []
        seen = set()
        for raw_key in raw_keys[:500]:
            if (
                isinstance(raw_key, str)
                and RECORD_KEY_RE.fullmatch(raw_key)
                and raw_key not in seen
            ):
                seen.add(raw_key)
                keys.append(raw_key)
        clean_shelves.append({"name": name, "record_keys": keys})

    if not isinstance(shelf_order, list) or len(shelf_order) > 500:
        raise ValueError("Invalid shelf order.")
    clean_order = []
    seen_order = set()
    for raw_key in shelf_order[:500]:
        if (
            isinstance(raw_key, str)
            and RECORD_KEY_RE.fullmatch(raw_key)
            and raw_key not in seen_order
        ):
            seen_order.add(raw_key)
            clean_order.append(raw_key)
    return clean_shelves, clean_order


def validate_remote(payload):
    """Validate reply from mml_pull_private_shelves / mml_write_private_shelves."""
    if not isinstance(payload, dict):
        raise ValueError("Invalid private shelves response.")
    rev = payload.get("revision", 0)
    if type(rev) is not int or rev < 0:
        raise ValueError("Invalid private shelves revision.")
    shelves, shelf_order = validate_shelves_payload(
        payload.get("shelves", []), payload.get("shelf_order", [])
    )
    edited_raw = payload.get("edited_at")
    edited_at = timestamp(edited_raw) if edited_raw else None
    status = payload.get("status")
    return {
        "status": status,
        "revision": rev,
        "edited_at": edited_at,
        "shelves": shelves,
        "shelf_order": shelf_order,
    }


def export_local_shelves(con):
    """Build portable (shelves, shelf_order) payload from local SQLite connection."""
    shelf_rows = con.execute(
        "SELECT id, name FROM shelves ORDER BY position ASC, id ASC LIMIT ?",
        (MAX_SHELVES,),
    ).fetchall()
    shelves = []
    for srow in shelf_rows:
        name = " ".join(str(srow["name"] or "").split())[:40]
        if not name or _CTRL_RE.search(name):
            continue
        key_rows = con.execute(
            """SELECT m.record_key
               FROM shelf_movies sm
               JOIN movies m ON m.id = sm.movie_id
               WHERE sm.shelf_id = ? AND m.deleted_at IS NULL AND m.record_key IS NOT NULL
               ORDER BY sm.position ASC, sm.movie_id ASC
               LIMIT 500""",
            (srow["id"],),
        ).fetchall()
        keys = []
        seen = set()
        for kr in key_rows:
            rk = kr["record_key"]
            if rk and RECORD_KEY_RE.fullmatch(rk) and rk not in seen:
                seen.add(rk)
                keys.append(rk)
        shelves.append({"name": name, "record_keys": keys})

    order_rows = con.execute(
        """SELECT record_key
           FROM movies
           WHERE deleted_at IS NULL AND shelf_position IS NOT NULL AND record_key IS NOT NULL
           ORDER BY shelf_position ASC, id ASC
           LIMIT 500"""
    ).fetchall()
    shelf_order = []
    seen_order = set()
    for row in order_rows:
        rk = row["record_key"]
        if rk and RECORD_KEY_RE.fullmatch(rk) and rk not in seen_order:
            seen_order.add(rk)
            shelf_order.append(rk)
    return shelves, shelf_order


def materialize_shelves(con, shelves, shelf_order):
    """Replace local shelves and shelf_position from a validated portable snapshot.

    Returns the count of record_keys not yet present locally (so sync can
    re-link them after remaining movie pages finish downloading).
    """
    active_rows = con.execute(
        "SELECT id, record_key FROM movies WHERE deleted_at IS NULL AND record_key IS NOT NULL"
    ).fetchall()
    key_to_id = {r["record_key"]: r["id"] for r in active_rows}

    unresolved = 0
    con.execute("DELETE FROM shelf_movies")
    con.execute("DELETE FROM shelves")
    now_iso = utcnow()
    for pos, sh in enumerate(shelves[:MAX_SHELVES]):
        sh_kind = "genre" if is_genre_shelf_name(sh["name"]) else "custom"
        cur = con.execute(
            "INSERT INTO shelves(name, position, created_at, kind) VALUES (?,?,?,?)",
            (sh["name"], pos, now_iso, sh_kind),
        )
        sid = cur.lastrowid
        movie_pairs = []
        idx = 0
        for rk in sh["record_keys"]:
            mid = key_to_id.get(rk)
            if mid is not None:
                movie_pairs.append((sid, mid, idx))
                idx += 1
            else:
                unresolved += 1
        if movie_pairs:
            con.executemany(
                "INSERT INTO shelf_movies(shelf_id, movie_id, position) VALUES (?,?,?)",
                movie_pairs,
            )

    con.execute("UPDATE movies SET shelf_position = NULL WHERE deleted_at IS NULL")
    if shelf_order:
        order_updates = []
        idx = 0
        for rk in shelf_order:
            mid = key_to_id.get(rk)
            if mid is not None:
                order_updates.append((idx, mid))
                idx += 1
            else:
                unresolved += 1
        if order_updates:
            con.executemany(
                "UPDATE movies SET shelf_position = ? WHERE id = ? AND deleted_at IS NULL",
                order_updates,
            )
    return unresolved


class ShelvesSyncStore:
    """Tracks local dirty state and revision for cross-device private shelves sync."""

    def __init__(self, db):
        self.db = db

    def _setting(self, con, key, default=""):
        row = con.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        return row["value"] if row and row["value"] is not None else default

    def state(self):
        with self.db.connect() as con:
            dirty = self._setting(con, KEY_DIRTY, "0") == "1"
            edited_at = self._setting(con, KEY_EDITED_AT, "")
            raw_rev = self._setting(con, KEY_REVISION, "0")
            try:
                revision = max(0, int(raw_rev))
            except (TypeError, ValueError):
                revision = 0
            has_unresolved = bool(self._setting(con, KEY_SNAPSHOT, ""))
        return {
            "dirty": dirty,
            "edited_at": edited_at or None,
            "revision": revision,
            "has_unresolved": has_unresolved,
        }

    def pending(self):
        return 1 if self.state()["dirty"] else 0

    def mark_dirty(self):
        """Record a local shelf or 3D order edit for upload."""
        with self.db.connect(write=True) as con:
            when = clock_now(con)
            con.executemany(
                "INSERT OR REPLACE INTO settings(key, value) VALUES (?,?)",
                [
                    (KEY_DIRTY, "1"),
                    (KEY_EDITED_AT, when),
                    (KEY_SNAPSHOT, ""),
                ],
            )
            return when

    def local_snapshot(self):
        """Return (shelves, shelf_order, edited_at) ready for cloud upload."""
        with self.db.connect() as con:
            shelves, shelf_order = export_local_shelves(con)
            edited_at = self._setting(con, KEY_EDITED_AT, "")
        if not edited_at:
            edited_at = datetime.now(timezone.utc).isoformat(timespec="microseconds")
        return {
            "shelves": shelves,
            "shelf_order": shelf_order,
            "edited_at": edited_at,
        }

    def has_local_data(self):
        with self.db.connect() as con:
            shelves, shelf_order = export_local_shelves(con)
        return bool(shelves or shelf_order)

    def acknowledge_write(self, reply, expected_edited_at):
        """Process response from mml_write_private_shelves (applied or stale)."""
        remote = validate_remote(reply)
        with self.db.connect(write=True) as con:
            current_edited = self._setting(con, KEY_EDITED_AT, "")
            if remote["status"] == "applied":
                # If the user edited shelves again while our upload was in flight,
                # keep dirty=1 so the next pass pushes the newer snapshot.
                still_dirty = current_edited != expected_edited_at
                con.executemany(
                    "INSERT OR REPLACE INTO settings(key, value) VALUES (?,?)",
                    [
                        (KEY_DIRTY, "1" if still_dirty else "0"),
                        (KEY_REVISION, str(remote["revision"])),
                        (KEY_SNAPSHOT, ""),
                    ],
                )
                return "applied"
            # Server has a newer snapshot from another device -> adopt it unless
            # a fresh local edit happened while in flight with an even newer time.
            if current_edited and remote["edited_at"] and current_edited > remote["edited_at"]:
                return "retry"
            unresolved = materialize_shelves(con, remote["shelves"], remote["shelf_order"])
            snap = (
                json.dumps(
                    {"shelves": remote["shelves"], "shelf_order": remote["shelf_order"]},
                    ensure_ascii=False,
                    separators=(",", ":"),
                )
                if unresolved > 0
                else ""
            )
            con.executemany(
                "INSERT OR REPLACE INTO settings(key, value) VALUES (?,?)",
                [
                    (KEY_DIRTY, "0"),
                    (KEY_REVISION, str(remote["revision"])),
                    (KEY_EDITED_AT, remote["edited_at"] or ""),
                    (KEY_SNAPSHOT, snap),
                ],
            )
            return "stale"

    def apply_remote(self, reply):
        """Apply a pulled remote shelves state if newer than local revision."""
        remote = validate_remote(reply)
        with self.db.connect(write=True) as con:
            dirty = self._setting(con, KEY_DIRTY, "0") == "1"
            raw_rev = self._setting(con, KEY_REVISION, "0")
            try:
                local_rev = max(0, int(raw_rev))
            except (TypeError, ValueError):
                local_rev = 0
            if dirty:
                return "dirty"
            if remote["revision"] == 0:
                # Server has never stored shelves for this user. If this device
                # already has local shelves or manual 3D order (e.g., existing PC
                # upgrading to 015), schedule an initial upload automatically!
                local_shelves, local_order = export_local_shelves(con)
                if local_shelves or local_order:
                    when = clock_now(con)
                    con.executemany(
                        "INSERT OR REPLACE INTO settings(key, value) VALUES (?,?)",
                        [
                            (KEY_DIRTY, "1"),
                            (KEY_EDITED_AT, when),
                            (KEY_SNAPSHOT, ""),
                        ],
                    )
                    return "bootstrap_upload"
                return "noop"
            if remote["revision"] <= local_rev:
                return "noop"
            unresolved = materialize_shelves(con, remote["shelves"], remote["shelf_order"])
            snap = (
                json.dumps(
                    {"shelves": remote["shelves"], "shelf_order": remote["shelf_order"]},
                    ensure_ascii=False,
                    separators=(",", ":"),
                )
                if unresolved > 0
                else ""
            )
            con.executemany(
                "INSERT OR REPLACE INTO settings(key, value) VALUES (?,?)",
                [
                    (KEY_DIRTY, "0"),
                    (KEY_REVISION, str(remote["revision"])),
                    (KEY_EDITED_AT, remote["edited_at"] or ""),
                    (KEY_SNAPSHOT, snap),
                ],
            )
            return "applied"

    def relink_unresolved(self):
        """Re-apply cached remote shelves after more movies finish pulling locally."""
        with self.db.connect(write=True) as con:
            if self._setting(con, KEY_DIRTY, "0") == "1":
                return 0
            raw_snap = self._setting(con, KEY_SNAPSHOT, "")
            if not raw_snap:
                return 0
            try:
                parsed = json.loads(raw_snap)
                shelves, shelf_order = validate_shelves_payload(
                    parsed.get("shelves", []), parsed.get("shelf_order", [])
                )
            except (TypeError, ValueError):
                con.execute("INSERT OR REPLACE INTO settings(key, value) VALUES (?,?)", (KEY_SNAPSHOT, ""))
                return 0
            unresolved = materialize_shelves(con, shelves, shelf_order)
            if unresolved == 0:
                con.execute("INSERT OR REPLACE INTO settings(key, value) VALUES (?,?)", (KEY_SNAPSHOT, ""))
            return unresolved
