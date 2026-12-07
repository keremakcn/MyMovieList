"""Cross-device private custom shelves & 3D order sync (015_private_shelves)."""

from copy import deepcopy
from pathlib import Path

import pytest
from test_app import MOVIE, mock_tmdb, post
from test_cloud_sync import A, FakeCloud, MemorySessions, login

from app import create_app
from cloud_client import CloudError
from shelves_sync import validate_shelves_payload


class ShelvesCloud(FakeCloud):
    def __init__(self):
        super().__init__()
        self.user_shelves = {}
        self.shelves_setup_missing = False

    def pull_private_shelves(self, token):
        self.health()
        if self.shelves_setup_missing:
            raise CloudError("Missing 015_private_shelves RPC.", "setup")
        owner = token[7:]
        row = self.user_shelves.get(owner)
        if not row:
            return {
                "protocol": 1,
                "shelves": [],
                "shelf_order": [],
                "edited_at": None,
                "revision": 0,
            }
        return deepcopy(row)

    def write_private_shelves(self, token, snapshot):
        self.health()
        if self.shelves_setup_missing:
            raise CloudError("Missing 015_private_shelves RPC.", "setup")
        owner = token[7:]
        shelves, shelf_order = validate_shelves_payload(
            snapshot["shelves"], snapshot["shelf_order"]
        )
        edited_at = snapshot["edited_at"]
        current = self.user_shelves.get(
            owner,
            {
                "protocol": 1,
                "shelves": [],
                "shelf_order": [],
                "edited_at": None,
                "revision": 0,
            },
        )
        if current["revision"] == 0 or (
            current["edited_at"] is None or edited_at > current["edited_at"]
        ):
            updated = {
                "protocol": 1,
                "shelves": deepcopy(shelves),
                "shelf_order": list(shelf_order),
                "edited_at": edited_at,
                "revision": current["revision"] + 1,
            }
            self.user_shelves[owner] = updated
            return dict(deepcopy(updated), status="applied")
        return dict(deepcopy(current), status="stale")


def make_device(tmp_path, name, cloud, *, android=False):
    folder = tmp_path / name
    folder.mkdir(parents=True, exist_ok=True)
    app = create_app(
        {
            "TESTING": True,
            "SECRET_KEY": f"synthetic-{name}",
            "DATA_DIR": str(folder),
            "DATABASE": str(folder / "guest.db"),
            "BACKGROUND_METADATA": False,
            "UI_LANGUAGE_DETECTOR": lambda: "en",
            "CLOUD_CLIENT": cloud,
            "CLOUD_ACCOUNTS_READY": True,
            "CLOUD_SESSION_STORE": MemorySessions(),
            "ANDROID_APP": android,
        }
    )
    mock_tmdb(app)
    orig_get = app.extensions["tmdb"].get

    def multi_get(path, **params):
        if path.startswith("movie/") and path.split("/")[1].isdigit():
            mid = int(path.split("/")[1])
            return dict(MOVIE, id=mid, title=f"Film {mid}")
        return orig_get(path, **params)

    app.extensions["tmdb"].get = multi_get
    return app, app.test_client()


def post_json(client, url, payload):
    client.get("/")
    with client.session_transaction() as sess:
        token = sess["csrf_token"]
    return client.post(
        url,
        json=payload,
        headers={"X-CSRF-Token": token, "Accept": "application/json"},
    )


def test_pc_shelf_and_order_sync_to_android(tmp_path):
    cloud = ShelvesCloud()
    pc_app, pc = make_device(tmp_path, "pc", cloud)
    mob_app, mob = make_device(tmp_path, "android", cloud, android=True)

    login(pc)
    # Add two films on PC
    assert post(pc, "/add_from_catalog", movie_id="603").status_code == 200
    assert post(pc, "/add_from_catalog", movie_id="604").status_code == 200
    pc_movies = pc_app.extensions["cloud"].active().db.query(
        "SELECT id, tmdb_id FROM movies WHERE deleted_at IS NULL ORDER BY tmdb_id"
    )
    m603 = next(m["id"] for m in pc_movies if m["tmdb_id"] == 603)
    m604 = next(m["id"] for m in pc_movies if m["tmdb_id"] == 604)

    # Create shelf and add both films (604 first, then 603)
    r = post(pc, "/shelves", name="Bilim Kurgu")
    assert r.status_code == 201
    sid = r.get_json()["shelf"]["id"]
    r2 = post(pc, f"/shelves/{sid}/movies", movie_ids=f"[{m604}, {m603}]")
    assert r2.status_code == 200
    # Reorder main 3D shelf (604 before 603)
    r3 = post_json(pc, "/api/library/reorder", {"movie_ids": [m604, m603]})
    assert r3.status_code == 200

    # Sync PC -> cloud
    pc_app.extensions["cloud"].run_once()
    assert cloud.user_shelves[A]["revision"] == 1
    assert cloud.user_shelves[A]["shelves"] == [
        {"name": "Bilim Kurgu", "record_keys": ["tmdb:604", "tmdb:603"]}
    ]
    assert cloud.user_shelves[A]["shelf_order"] == ["tmdb:604", "tmdb:603"]

    # Mobile signs in and syncs
    login(mob)
    mob_app.extensions["cloud"].run_once()

    mob_db = mob_app.extensions["cloud"].active().db
    mob_shelves = mob_db.list_shelves()
    assert len(mob_shelves) == 1
    assert mob_shelves[0]["name"] == "Bilim Kurgu"
    mob_id_to_tmdb = {
        r["id"]: r["tmdb_id"]
        for r in mob_db.query("SELECT id, tmdb_id FROM movies WHERE deleted_at IS NULL")
    }
    assert [mob_id_to_tmdb[mid] for mid in mob_shelves[0]["movie_ids"]] == [604, 603]

    # 3D shelf order synced too
    ordered_rows = mob_db.query(
        "SELECT tmdb_id FROM movies WHERE deleted_at IS NULL AND shelf_position IS NOT NULL ORDER BY shelf_position ASC"
    )
    assert [r["tmdb_id"] for r in ordered_rows] == [604, 603]

    # Rename and delete sync back to PC
    mob_sid = mob_shelves[0]["id"]
    assert post(mob, f"/shelves/{mob_sid}/rename", name="Favori Bilim Kurgu").status_code == 200
    mob_app.extensions["cloud"].run_once()
    pc_app.extensions["cloud"].run_once()
    assert [s["name"] for s in pc_app.extensions["cloud"].active().db.list_shelves()] == [
        "Favori Bilim Kurgu"
    ]

    assert post(mob, f"/shelves/{mob_sid}/delete").status_code == 200
    mob_app.extensions["cloud"].run_once()
    pc_app.extensions["cloud"].run_once()
    assert pc_app.extensions["cloud"].active().db.list_shelves() == []


def test_existing_pc_shelves_auto_bootstrap_upload(tmp_path):
    """Pre-015 PC shelves (not marked dirty) upload automatically when server rev == 0."""
    cloud = ShelvesCloud()
    pc_app, pc = make_device(tmp_path, "pc", cloud)
    mob_app, mob = make_device(tmp_path, "mob", cloud, android=True)

    login(pc)
    assert post(pc, "/add_from_catalog", movie_id="603").status_code == 200
    pc_db = pc_app.extensions["cloud"].active().db
    mid = pc_db.query("SELECT id FROM movies WHERE tmdb_id=603")[0]["id"]
    # Insert directly via storage (simulating shelf created before 015 upgrade)
    sh = pc_db.create_shelf("Eski PC Rafim")
    pc_db.set_shelf_movies(sh["id"], [mid])
    assert pc_app.extensions["cloud"].active().shelves.pending() == 0

    # Sync triggers bootstrap upload automatically!
    pc_app.extensions["cloud"].run_once()
    assert cloud.user_shelves[A]["revision"] == 1
    assert cloud.user_shelves[A]["shelves"] == [
        {"name": "Eski PC Rafim", "record_keys": ["tmdb:603"]}
    ]

    # Mobile receives it immediately
    login(mob)
    mob_app.extensions["cloud"].run_once()
    mob_shelves = mob_app.extensions["cloud"].active().db.list_shelves()
    assert len(mob_shelves) == 1
    assert mob_shelves[0]["name"] == "Eski PC Rafim"
    assert mob_shelves[0]["count"] == 1


def test_unresolved_shelf_keys_relink_when_movie_arrives(tmp_path):
    """If remote shelves reference a movie not yet local, relink_unresolved attaches it later."""
    cloud = ShelvesCloud()
    cloud.user_shelves[A] = {
        "protocol": 1,
        "shelves": [{"name": "Bekleyen Raf", "record_keys": ["tmdb:603", "tmdb:604"]}],
        "shelf_order": ["tmdb:604", "tmdb:603"],
        "edited_at": "2026-12-01T10:00:00+00:00",
        "revision": 1,
    }
    mob_app, mob = make_device(tmp_path, "mob", cloud, android=True)
    login(mob)
    # Only movie 603 exists locally right now
    assert post(mob, "/add_from_catalog", movie_id="603").status_code == 200
    mob_app.extensions["cloud"].run_once()
    mob_lib = mob_app.extensions["cloud"].active()
    assert mob_lib.db.list_shelves()[0]["count"] == 1
    assert mob_lib.shelves.state()["has_unresolved"] is True

    # Now movie 604 arrives
    assert post(mob, "/add_from_catalog", movie_id="604").status_code == 200
    remaining = mob_lib.shelves.relink_unresolved()
    assert remaining == 0
    assert mob_lib.shelves.state()["has_unresolved"] is False
    assert mob_lib.db.list_shelves()[0]["count"] == 2


def test_graceful_degradation_when_015_not_applied(tmp_path):
    cloud = ShelvesCloud()
    cloud.shelves_setup_missing = True
    pc_app, pc = make_device(tmp_path, "pc", cloud)
    login(pc)
    assert post(pc, "/add_from_catalog", movie_id="603").status_code == 200
    assert post(pc, "/shelves", name="Deneme").status_code == 201

    pc_app.extensions["cloud"].run_once()
    # Movie still synced cleanly despite missing 015 RPC
    assert (A, "tmdb:603") in cloud.records
    status = pc_app.extensions["cloud"].status()
    assert status["state"] != "attention"


def test_015_migration_security_hygiene():
    sql = Path("supabase/migrations/015_private_shelves.sql").read_text(encoding="utf-8")
    low = sql.lower()
    assert "enable row level security" in low
    assert "revoke all on mml_private.user_shelves from public, anon, authenticated" in low
    assert "security definer set search_path = ''" in low
    assert "grant execute on function public.mml_pull_private_shelves() to authenticated" in low
    assert "grant execute on function public.mml_write_private_shelves(jsonb, jsonb, timestamptz) to authenticated" in low
    assert "notify pgrst, 'reload schema'" in low


def test_017_shelf_limit_migration_security_hygiene():
    sql = Path("supabase/migrations/017_shelf_limit.sql").read_text(encoding="utf-8")
    low = sql.lower()
    assert "jsonb_array_length(shelves) <= 15" in low
    assert "jsonb_array_length(p_shelves) > 15" in low
    assert "security definer set search_path = ''" in low
    assert "grant execute on function public.mml_write_private_shelves(jsonb, jsonb, timestamptz) to authenticated" in low
    assert "notify pgrst, 'reload schema'" in low
