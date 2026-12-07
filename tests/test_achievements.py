import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

from achievements import (
    ACHIEVEMENT_DEFS,
    ACHIEVEMENT_IDS,
    MAX_SHOWCASE_BADGES,
    compute_achievements,
    load_showcase_badge_ids,
    resolve_showcase_badges,
    save_showcase_badge_ids,
)
from app import create_app


REPO = Path(__file__).resolve().parent.parent
STATIC_BADGES = REPO / "static" / "badges"
WEB_BADGES = REPO / "cloudflare" / "myshelf-web" / "public" / "assets" / "badges"


def _add_film(db, title, **kwargs):
    values = {
        "title": title,
        "year": kwargs.get("year", 2020),
        "genre": kwargs.get("genre", "Drama"),
        "director": kwargs.get("director", ""),
        "runtime": kwargs.get("runtime", 110),
        "status": kwargs.get("status", "Watched"),
        "rating": kwargs.get("rating"),
        "note": kwargs.get("note", ""),
        "watched_date": kwargs.get("watched_date"),
    }
    if kwargs.get("cast_list"):
        values["cast_list"] = kwargs["cast_list"]
    return db.add_custom(values)


def test_all_37_badge_svgs_valid_csp_safe_and_synced():
    assert len(ACHIEVEMENT_DEFS) == 36
    assert len(ACHIEVEMENT_IDS) == 36
    assert sum(1 for d in ACHIEVEMENT_DEFS if d.get("social")) == 12
    assert sum(1 for d in ACHIEVEMENT_DEFS if d.get("secret")) == 9

    expected = [f"{d['id']}.svg" for d in ACHIEVEMENT_DEFS] + ["secret-locked.svg"]
    all_ids = {}
    for filename in expected:
        flask_p = STATIC_BADGES / filename
        web_p = WEB_BADGES / filename
        assert flask_p.exists(), f"Missing static badge: {filename}"
        assert web_p.exists(), f"Missing web badge: {filename}"
        raw = flask_p.read_text(encoding="utf-8")
        assert raw == web_p.read_text(encoding="utf-8"), f"Web/Flask mismatch for {filename}"
        root = ET.fromstring(raw)
        assert root.tag.endswith("svg")
        assert not re.search(r"<script\b|<foreignObject\b|<style\b|<text\b", raw, re.I)
        stripped = raw.replace("http://www.w3.org/2000/svg", "")
        assert "http://" not in stripped and "https://" not in stripped
        for mid in re.findall(r'\bid="([^"]+)"', raw):
            assert mid not in all_ids, f"Duplicate SVG id {mid} in {filename} and {all_ids[mid]}"
            all_ids[mid] = filename


def test_achievements_engine_undated_vs_dated_and_people(tmp_path):
    app = create_app(
        {
            "TESTING": True,
            "DATABASE": tmp_path / "ach.db",
            "POSTER_DIR": tmp_path / "posters",
            "TMDB_API_KEY": "",
            "UI_LANGUAGE_DETECTOR": lambda: "en",
        }
    )
    db = app.extensions["db"]

    decades = [1955, 1975, 1985, 1995, 2015]
    genres = ["Action", "Adventure", "Animation", "Comedy", "Crime", "Drama", "Horror", "Thriller"]
    for i in range(1, 13):
        _add_film(
            db,
            f"Archive Classic {i}",
            year=decades[(i - 1) % len(decades)],
            genre=genres[(i - 1) % len(genres)],
            director="Akira Kurosawa" if i <= 5 else f"Director {i}",
            cast_list="Toshiro Mifune, Takashi Shimura" if i <= 5 else f"Actor {i}",
            runtime=205 if i == 1 else 260,
            status="Watched",
            rating=2 if i == 1 else (10 if i <= 11 else None),
            note=f"Note {i}" if i <= 5 else "",
            watched_date=None,
        )
    db.create_shelf("Criterion Essentials")

    ach = compute_achievements(db)
    by_id = {item["id"]: item for item in ach["items"]}
    assert by_id["first-curtain"]["unlocked"] is True
    assert by_id["double-feature"]["unlocked"] is True
    assert by_id["first-critic"]["unlocked"] is True
    assert by_id["journal-keeper"]["unlocked"] is True
    assert by_id["shelf-architect"]["unlocked"] is True
    assert by_id["time-traveler"]["unlocked"] is True
    assert by_id["genre-explorer"]["unlocked"] is True
    assert by_id["marathon-50h"]["unlocked"] is True
    assert by_id["auteur-devotee"]["unlocked"] is True
    assert by_id["star-follower"]["unlocked"] is True
    assert by_id["masterpiece-hunter"]["unlocked"] is True
    assert by_id["silent-archaeologist"]["unlocked"] is True
    assert by_id["epic-endurance"]["unlocked"] is True
    assert by_id["harsh-critic"]["unlocked"] is True
    assert by_id["perfect-balance"]["unlocked"] is True

    # Undated archive must NEVER unlock dated streaks or monthly binge
    assert by_id["three-night-streak"]["unlocked"] is False
    assert by_id["seven-night-streak"]["unlocked"] is False
    assert by_id["monthly-binge"]["unlocked"] is False

    # Add 10 consecutive dated Horror/Thriller films in March 2026
    for day in range(1, 11):
        _add_film(
            db,
            f"Midnight Film {day}",
            genre="Horror" if day <= 5 else "Drama",
            watched_date=f"2026-03-{day:02d}",
        )
    ach2 = compute_achievements(db)
    by_id2 = {item["id"]: item for item in ach2["items"]}
    assert by_id2["three-night-streak"]["unlocked"] is True
    assert by_id2["seven-night-streak"]["unlocked"] is True
    assert by_id2["monthly-binge"]["unlocked"] is True
    assert by_id2["midnight-chills"]["unlocked"] is True


def test_flask_stats_achievements_gallery_and_showcase_api(tmp_path):
    app = create_app(
        {
            "TESTING": True,
            "DATABASE": tmp_path / "web_ach.db",
            "POSTER_DIR": tmp_path / "posters",
            "TMDB_API_KEY": "",
            "UI_LANGUAGE_DETECTOR": lambda: "tr",
        }
    )
    db = app.extensions["db"]
    _add_film(db, "Seven Samurai", year=1954, runtime=207, rating=1, watched_date="2026-04-01")
    _add_film(db, "Rashomon", year=1950, runtime=88, rating=10, watched_date="2026-04-02")
    _add_film(db, "Ikiru", year=1952, runtime=143, rating=10, watched_date="2026-04-03")
    db.create_shelf("Kurosawa")

    client = app.test_client()
    # GET /stats renders Chapter 04 gallery in Turkish
    resp = client.get("/stats")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)
    assert 'id="achievements"' in html
    assert "Başarımlar &amp; Rozetler" in html
    assert "first-curtain.svg" in html
    assert "secret-locked.svg" in html

    # Grab CSRF token from HTML
    m = re.search(r'name="csrf-token" content="([^"]+)"', html)
    assert m, "Missing csrf-token meta"
    csrf = m.group(1)

    # GET /api/achievements/check returns localized Turkish titles
    chk = client.get("/api/achievements/check")
    assert chk.status_code == 200
    chk_data = chk.get_json()
    assert "first-curtain" in chk_data["unlocked"]
    assert "silent-archaeologist" in chk_data["unlocked"]
    assert "epic-endurance" in chk_data["unlocked"]
    assert "harsh-critic" in chk_data["unlocked"]
    assert "three-night-streak" in chk_data["unlocked"]
    assert "shelf-architect" in chk_data["unlocked"]
    first_item = next(i for i in chk_data["items"] if i["id"] == "first-curtain")
    assert first_item["title"] == "İlk Perde"

    # POST /api/achievements/showcase pins up to 3, rejects locked badge, and unpins
    bad = client.post(
        "/api/achievements/showcase",
        json={"badge_id": "grand-archivist"},
        headers={"X-CSRF-Token": csrf},
    )
    assert bad.status_code == 400

    for bid in ("first-curtain", "silent-archaeologist", "epic-endurance"):
        r = client.post(
            "/api/achievements/showcase",
            json={"badge_id": bid},
            headers={"X-CSRF-Token": csrf},
        )
        assert r.status_code == 200
        assert r.get_json()["action"] == "pinned"

    full = client.post(
        "/api/achievements/showcase",
        json={"badge_id": "harsh-critic"},
        headers={"X-CSRF-Token": csrf},
    )
    assert full.status_code == 200
    assert full.get_json()["action"] == "full"
    assert len(load_showcase_badge_ids(db)) == MAX_SHOWCASE_BADGES

    unpin = client.post(
        "/api/achievements/showcase",
        json={"badge_id": "first-curtain"},
        headers={"X-CSRF-Token": csrf},
    )
    assert unpin.status_code == 200
    assert unpin.get_json()["action"] == "unpinned"
    assert load_showcase_badge_ids(db) == ["silent-archaeologist", "epic-endurance"]

    # Smart fallback when cleared
    save_showcase_badge_ids(db, [])
    fallback = resolve_showcase_badges(compute_achievements(db), [])
    assert len(fallback) == 3
    assert all(b["tier"] == "secret" for b in fallback)


def test_social_achievements_python_parity(tmp_path):
    app = create_app(
        {
            "TESTING": True,
            "DATABASE": tmp_path / "soc_ach.db",
            "POSTER_DIR": tmp_path / "posters",
            "TMDB_API_KEY": "",
            "UI_LANGUAGE_DETECTOR": lambda: "tr",
        }
    )
    db = app.extensions["db"]
    guest = compute_achievements(db, social_stats=None)
    assert guest["total_count"] == 36
    assert guest["has_social_stats"] is False
    assert {i["id"]: i["unlocked"] for i in guest["items"]}["first-follow"] is False

    social_ach = compute_achievements(
        db,
        social_stats={
            "posts_count": 10,
            "likes_received_total": 25,
            "best_single_post_likes": 20,
            "spoiler_posts_count": 1,
            "distinct_replied_posts": 5,
            "following_count": 1,
            "followers_count": 10,
            "dm_film_cards_sent": 3,
            "is_public_showcase": True,
            "showcase_films_count": 3,
            "shared_shelves_count": 1,
        },
    )
    by_id = {i["id"]: i for i in social_ach["items"]}
    for bid in (
        "first-dispatch",
        "first-follow",
        "first-follower",
        "curator-opening",
        "salon-regular",
        "columnist",
        "applauded-critic",
        "festival-headliner",
        "cinephile-circle",
        "spoiler-guardian",
        "film-envoy",
        "open-library",
    ):
        assert by_id[bid]["unlocked"] is True, f"Expected social badge unlocked: {bid}"


def test_packaging_includes_achievements_module():
    gradle = (REPO / "android" / "app" / "build.gradle").read_text(encoding="utf-8")
    macos_verify = (REPO / "scripts" / "verify_macos.py").read_text(encoding="utf-8")
    assert "'achievements.py'" in gradle or '"achievements.py"' in gradle
    assert '"achievements"' in macos_verify
