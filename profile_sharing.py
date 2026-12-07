"""Explicit publication consent, separate from private profile/library sync."""

import json
import unicodedata
from uuid import UUID, uuid4

from account_profile import AVATAR_IDS, showcase_settings, validate_profile
from account_username import normalize_username
from country_flags import normalize_country_code
from name_policy import name_allowed

PUBLIC_ORIGIN = "https://profiles.myshelf.cloud"
PRIVATE_SETTINGS = {"share_id": None, "is_public": False, "revision": 0}


def validate_settings(value):
    if not isinstance(value, dict) or set(value) != set(PRIVATE_SETTINGS):
        raise ValueError("Invalid sharing response.")
    if (
        type(value["is_public"]) is not bool
        or type(value["revision"]) is not int
        or value["revision"] < 0
    ):
        raise ValueError("Invalid sharing response.")
    share_id = value["share_id"]
    if share_id is not None:
        share_id = str(UUID(share_id))
    elif value["is_public"] or value["revision"]:
        raise ValueError("Invalid sharing response.")
    return dict(value, share_id=share_id)


def _validate_id_list(value, label):
    if not isinstance(value, list) or len(value) > 6:
        raise ValueError(f"Invalid {label}.")
    seen, result = set(), []
    for item in value:
        if type(item) is not int or not 1 <= item <= 9_999_999_999 or item in seen:
            raise ValueError(f"Invalid {label}.")
        seen.add(item)
        result.append(item)
    return result


def validate_public_profile(value):
    """Accept a strict public DTO, never arbitrary private provider fields."""
    if not isinstance(value, dict) or type(value.get("found")) is not bool:
        raise ValueError("Invalid public profile.")
    if not value["found"]:
        if set(value) != {"found"}:
            raise ValueError("Invalid public profile.")
        return {"found": False}
    required = {"found", "share_id", "display_name", "avatar_id", "films"}
    optional = {
        "username",
        "country_code",
        "bio",
        "counts",
        "favorite_actors",
        "favorite_directors",
        "top_studios",
        "shelves",
    }
    keys = set(value)
    if not required.issubset(keys) or not keys.issubset(required | optional):
        raise ValueError("Invalid public profile.")
    if "username" in value:
        if normalize_username(value["username"]) != value["username"]:
            raise ValueError("Invalid public profile.")
    identity = validate_profile(
        {key: value[key] for key in ("display_name", "avatar_id")}
    )
    if (
        not isinstance(value["avatar_id"], str)
        or value["avatar_id"] not in AVATAR_IDS
        or not isinstance(value["films"], list)
        or len(value["films"]) > 6
    ):
        raise ValueError("Invalid public profile.")
    films, seen = [], set()
    for film in value["films"]:
        if not isinstance(film, dict) or set(film) not in (
            {"tmdb_id"},
            {"tmdb_id", "rating"},
        ):
            raise ValueError("Invalid public film.")
        mid = film["tmdb_id"]
        if type(mid) is not int or not 1 <= mid <= 9_999_999_999 or mid in seen:
            raise ValueError("Invalid public film.")
        if "rating" in film and (
            type(film["rating"]) is not int or not 1 <= film["rating"] <= 10
        ):
            raise ValueError("Invalid public rating.")
        films.append(dict(film))
        seen.add(mid)
    result = dict(
        found=True, share_id=str(UUID(value["share_id"])), films=films, **identity
    )
    if "username" in value:
        result["username"] = value["username"]
    if "country_code" in value:
        code = normalize_country_code(value["country_code"])
        if not code:
            raise ValueError("Invalid public profile.")
        result["country_code"] = code
    if "bio" in value:
        raw_bio = value["bio"]
        if not isinstance(raw_bio, str) or any(
            unicodedata.category(c).startswith("C") for c in raw_bio
        ):
            raise ValueError("Invalid public profile.")
        bio = unicodedata.normalize("NFC", " ".join(raw_bio.split()))
        if not 1 <= len(bio) <= 160:
            raise ValueError("Invalid public profile.")
        result["bio"] = bio
    if "counts" in value:
        counts = value["counts"]
        if (
            not isinstance(counts, dict)
            or set(counts) != {"total", "watched", "favorites", "watchlist"}
            or any(type(v) is not int or v < 0 for v in counts.values())
            or counts["watched"] + counts["watchlist"] != counts["total"]
            or counts["favorites"] > counts["total"]
        ):
            raise ValueError("Invalid public counts.")
        result["counts"] = dict(counts)
    for opt_key in ("favorite_actors", "favorite_directors", "top_studios"):
        if opt_key in value:
            result[opt_key] = _validate_id_list(value[opt_key], opt_key)
    if "shelves" in value:
        raw_shelves = value["shelves"]
        if not isinstance(raw_shelves, list) or len(raw_shelves) > 5:
            raise ValueError("Invalid public shelves.")
        clean_shelves = []
        for sh in raw_shelves:
            if not isinstance(sh, dict) or set(sh) != {"name", "films"}:
                raise ValueError("Invalid public shelf.")
            sh_name = sh["name"]
            if not isinstance(sh_name, str):
                raise ValueError("Invalid public shelf name.")
            sh_name = unicodedata.normalize("NFC", " ".join(sh_name.split()))
            if (
                not 1 <= len(sh_name) <= 40
                or any(unicodedata.category(c).startswith("C") for c in sh_name)
                or not isinstance(sh["films"], list)
                or len(sh["films"]) > 24
            ):
                raise ValueError("Invalid public shelf.")
            sh_films, sh_seen = [], set()
            for film in sh["films"]:
                if not isinstance(film, dict) or set(film) not in (
                    {"tmdb_id"},
                    {"tmdb_id", "rating"},
                ):
                    raise ValueError("Invalid public shelf film.")
                mid = film["tmdb_id"]
                if type(mid) is not int or not 1 <= mid <= 9_999_999_999 or mid in sh_seen:
                    raise ValueError("Invalid public shelf film.")
                if "rating" in film and (
                    type(film["rating"]) is not int or not 1 <= film["rating"] <= 10
                ):
                    raise ValueError("Invalid public shelf rating.")
                sh_films.append(dict(film))
                sh_seen.add(mid)
            clean_shelves.append({"name": sh_name, "films": sh_films})
        result["shelves"] = clean_shelves
    return result


class SharingStore:
    def __init__(self, db, ready=False):
        self.db, self.ready = db, ready
        self.next_attempt = 0

    def _read(self, con):
        row = con.execute(
            "SELECT value FROM settings WHERE key='profile_sharing'"
        ).fetchone()
        try:
            value = json.loads(row[0]) if row else {}
            validate_settings(value.get("remote", PRIVATE_SETTINGS))
            if not isinstance(value, dict):
                raise TypeError
            operation = value.get("operation")
            if operation is not None:
                if not isinstance(operation, dict) or set(operation) != {
                    "operation_id",
                    "expected_revision",
                    "action",
                    "payload",
                }:
                    raise ValueError
                UUID(operation["operation_id"])
                if (
                    operation["action"] not in ("publish", "update", "unpublish")
                    or type(operation["expected_revision"]) is not int
                    or operation["expected_revision"] < 0
                    or not isinstance(operation["payload"], dict)
                ):
                    raise ValueError
            return value
        except (TypeError, ValueError, AttributeError, KeyError):
            return {}

    def snapshot(self):
        with self.db.connect() as con:
            return self._read(con)

    @staticmethod
    def _write(con, value):
        con.execute(
            "INSERT OR REPLACE INTO settings VALUES ('profile_sharing',?)",
            (json.dumps(value),),
        )

    def _top_studio_ids(self, limit=6):
        rows = self.db.query(
            "SELECT status, entities_json FROM movies "
            "WHERE deleted_at IS NULL AND entities_json IS NOT NULL"
        )
        watched_counts, total_counts = {}, {}
        for row in rows:
            try:
                entities = json.loads(row["entities_json"] or "{}")
            except (ValueError, TypeError):
                continue
            companies = entities.get("companies") if isinstance(entities, dict) else None
            if not isinstance(companies, list):
                continue
            seen_in_movie = set()
            is_watched = row["status"] == "Watched"
            for comp in companies:
                cid = comp.get("id") if isinstance(comp, dict) else None
                if type(cid) is not int or not 1 <= cid <= 9_999_999_999 or cid in seen_in_movie:
                    continue
                seen_in_movie.add(cid)
                total_counts[cid] = total_counts.get(cid, 0) + 1
                if is_watched:
                    watched_counts[cid] = watched_counts.get(cid, 0) + 1
        ranked = sorted(
            total_counts,
            key=lambda cid: (-watched_counts.get(cid, 0), -total_counts[cid], cid),
        )
        return ranked[:limit]

    def _shared_shelves_payload(self, shelf_ids, limit=5, per_shelf=24):
        if not shelf_ids or not hasattr(self.db, "list_shelves"):
            return []
        wanted = set(shelf_ids)
        shelves = [sh for sh in self.db.list_shelves() if sh["id"] in wanted][:limit]
        if not shelves:
            return []
        all_movie_ids = []
        seen_mids = set()
        for sh in shelves:
            for mid in sh.get("movie_ids") or ():
                if mid not in seen_mids:
                    seen_mids.add(mid)
                    all_movie_ids.append(mid)
        if not all_movie_ids:
            return []
        key_by_id = {
            row["id"]: row["record_key"]
            for row in self.db.query(
                "SELECT id, record_key FROM movies WHERE deleted_at IS NULL AND id IN ("
                + ",".join("?" for _ in all_movie_ids)
                + ")",
                *all_movie_ids,
            )
            if isinstance(row["record_key"], str) and row["record_key"].startswith("tmdb:")
        }
        projected = []
        for sh in shelves:
            sh_name = unicodedata.normalize("NFC", " ".join(str(sh.get("name") or "").split()))
            if not 1 <= len(sh_name) <= 40 or not name_allowed(sh_name):
                continue
            tmdb_ids = []
            seen_tmdb = set()
            for mid in sh.get("movie_ids") or ():
                rk = key_by_id.get(mid)
                if not rk:
                    continue
                try:
                    tid = int(rk[5:])
                except ValueError:
                    continue
                if 1 <= tid <= 9_999_999_999 and tid not in seen_tmdb:
                    seen_tmdb.add(tid)
                    tmdb_ids.append(tid)
                    if len(tmdb_ids) >= per_shelf:
                        break
            if tmdb_ids:
                projected.append({"name": sh_name, "tmdb_ids": tmdb_ids})
        return projected

    def payload(self, profile):
        profile = validate_profile(profile)
        selection = showcase_settings(profile)
        keys = [key for key in selection["record_keys"] if key.startswith("tmdb:")]
        found = (
            {
                row["record_key"]
                for row in self.db.query(
                    "SELECT record_key FROM movies WHERE record_key IN ("
                    + ",".join("?" for _ in keys)
                    + ")",
                    *keys,
                )
            }
            if keys
            else set()
        )
        show_people = bool(selection.get("show_people"))
        show_studios = bool(selection.get("show_studios"))
        show_shelves = bool(selection.get("show_shelves"))
        shelf_ids = selection.get("shared_shelf_ids") or []
        data = {
            "display_name": profile["display_name"],
            "avatar_id": profile["avatar_id"],
            "tmdb_ids": [int(key[5:]) for key in keys if key in found],
            "show_ratings": selection["show_ratings"],
            "show_stats": selection["show_stats"],
            "show_people": show_people,
            "show_studios": show_studios,
            "studio_ids": self._top_studio_ids(6) if show_studios else [],
            "show_shelves": show_shelves,
            "shared_shelves": self._shared_shelves_payload(shelf_ids) if show_shelves else [],
        }
        if profile.get("country_code"):
            data["country_code"] = profile["country_code"]
        data["bio"] = profile.get("bio", "")
        return data

    def queue(self, action, profile=None):
        if action not in ("publish", "unpublish", "update"):
            raise ValueError("Choose a valid sharing action.")
        payload = {} if action == "unpublish" else self.payload(profile)
        with self.db.connect(write=True) as con:
            value = self._read(con)
            remote = value.get("remote", PRIVATE_SETTINGS)
            pending = value.get("operation")
            if action == "publish" and pending and pending["action"] == "publish":
                if payload != pending["payload"]:
                    value["followup"] = payload
                    self._write(con, value)
                return
            if action == "update" and pending and pending["action"] == "publish":
                value["followup"] = payload
                self._write(con, value)
                return
            if action == "update" and (
                not remote["is_public"] or pending and pending["action"] != "update"
            ):
                return
            if action == "unpublish":
                value.pop("followup", None)
            value["operation"] = {
                "operation_id": str(uuid4()),
                "expected_revision": remote["revision"],
                "action": action,
                "payload": payload,
            }
            value.pop("error", None)
            self._write(con, value)
        self.next_attempt = 0

    def remote(self, settings):
        settings = validate_settings(settings)
        with self.db.connect(write=True) as con:
            value = self._read(con)
            value.update(remote=settings, checked=True)
            value.pop("error", None)
            self._write(con, value)

    def complete(self, operation, reply):
        if (
            not isinstance(reply, dict)
            or set(reply) != {"status", "settings"}
            or reply["status"] not in ("applied", "conflict")
        ):
            raise ValueError("Invalid sharing response.")
        settings = validate_settings(reply["settings"])
        with self.db.connect(write=True) as con:
            value = self._read(con)
            pending = value.get("operation")
            value.update(remote=settings, checked=True)
            value.pop("error", None)
            if pending and pending["operation_id"] == operation["operation_id"]:
                value.pop("operation", None)
                followup = value.pop("followup", None)
                if followup and reply["status"] == "applied" and settings["is_public"]:
                    value["operation"] = {
                        "operation_id": str(uuid4()),
                        "expected_revision": settings["revision"],
                        "action": "update",
                        "payload": followup,
                    }
                    self.next_attempt = 0
                if reply["status"] == "conflict":
                    value["error"] = "changed"
            elif (
                pending
                and pending["action"] == "update"
                and reply["status"] == "applied"
            ):
                pending["expected_revision"] = settings["revision"]
            self._write(con, value)

    def error(self, kind):
        with self.db.connect(write=True) as con:
            value = self._read(con)
            value["error"] = kind
            self._write(con, value)

    def view(self):
        value = self.snapshot()
        remote = value.get("remote", PRIVATE_SETTINGS)
        action = value.get("operation", {}).get("action")
        error = value.get("error")
        state = action or ("public" if remote["is_public"] else "private")
        if error and not action:
            state = "attention"
        return {
            "state": state,
            "is_public": remote["is_public"],
            "pending": action,
            "checked": bool(value.get("checked")),
            "ready": self.ready,
            "error": error,
            "url": PUBLIC_ORIGIN + "/u/" + remote["share_id"]
            if remote["share_id"]
            else None,
            "share_id": remote["share_id"],
            "revision": remote["revision"],
        }


def sharing_label(view):
    if (not view["ready"] or view["error"] == "setup") and not view["is_public"]:
        return "Public profiles are being prepared. Your showcase stays private."
    if view["pending"] == "unpublish":
        return "Making your profile private… It may remain visible until connected."
    if view["pending"] == "publish":
        return "Publishing your showcase…"
    if view["pending"] == "update":
        return "Updating your public showcase…"
    if view["error"] == "changed":
        return "Sharing changed on another device. Review the current setting."
    if view["error"]:
        return "Could not check sharing. The last confirmed setting is shown."
    if not view["checked"]:
        return "Checking profile sharing…"
    return (
        "Your showcase is public." if view["is_public"] else "Your showcase is private."
    )


def sharing_badge(view):
    if view["is_public"]:
        return "Public showcase"
    if view["pending"] == "publish":
        return "Publishing your showcase…"
    if view["ready"] and not view["checked"] and view["error"] != "setup":
        return "Checking profile sharing…"
    return "Private profile"
