import importlib.util
from pathlib import Path
import secrets

import pytest


@pytest.fixture
def android_app(tmp_path):
    root = Path(__file__).resolve().parents[1]
    spec = importlib.util.spec_from_file_location(
        "android_bridge", root / "android/app/src/main/python/android_bridge.py"
    )
    bridge = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(bridge)
    token = secrets.token_urlsafe(32)
    app = bridge.create_android_app(tmp_path, token)
    app.config["TESTING"] = True
    yield app, token
    app.extensions["cloud"].close()


def test_android_blocks_other_local_clients(android_app):
    app, token = android_app
    client = app.test_client()
    for path in ["/", "/settings", "/static/style.css", "/_native/start"]:
        assert client.get(path).status_code == 403
    assert client.get("/_native/start", headers={"X-Native-Token": "wrong"}).status_code == 403
    assert client.get("/_native/start", headers={"X-Native-Token": "é"}).status_code == 403
    client.set_cookie("native_access", "é")
    assert client.get("/").status_code == 403
    response = client.get("/_native/start", headers={"X-Native-Token": token})
    assert response.status_code == 302
    cookie = response.headers["Set-Cookie"]
    assert "HttpOnly" in cookie and "SameSite=Strict" in cookie
    assert token not in response.headers["Location"]
    assert client.get("/").status_code == 200
    assert client.get("/static/style.css").status_code == 200
    assert app.test_client().get("/").status_code == 403


def test_android_system_browser_can_only_deliver_a_pending_google_result(android_app):
    app, _token = android_app
    browser = app.test_client()
    flows = app.extensions["auth_flows"]
    key, _challenge = flows.start_google(app.extensions["cloud"].scope())
    assert browser.get("/account/google/callback/missing?code=test").status_code == 400
    assert browser.get(f"/account/google/callback/{key}?code=test").status_code == 200
    assert browser.get("/account/google/finish").status_code == 403
    assert browser.get("/account").status_code == 403
    assert app.extensions["cloud"].selected is None


def test_android_data_is_private_and_survives_restart(android_app, tmp_path):
    app, token = android_app
    assert Path(app.config["DATABASE"]) == tmp_path / "library/movies.db"
    db = app.extensions["db"]
    db.add_tmdb(dict(tmdb_id=603, title="The Matrix", note="Personal note", rating=9, favorite=1))
    before = db.query("SELECT * FROM movies")
    client = app.test_client()
    client.get("/_native/start", headers={"X-Native-Token": token})
    client.get("/")
    # Native authentication supplements CSRF protection; it does not replace it.
    assert client.post("/settings", data={"tmdb_token": "changed"}).status_code == 400
    from storage import Database
    reopened = Database(app.config["DATABASE"])
    reopened.migrate()
    assert reopened.query("SELECT * FROM movies") == before


def test_android_starter_picker_replaces_auto_sample_and_saves(android_app):
    app, token = android_app
    client = app.test_client()
    client.get("/_native/start", headers={"X-Native-Token": token})

    # Fresh signed-out Android with 0 films shows clean welcome tour -> /starter handoff (no auto fake movies)
    resp = client.get("/")
    assert resp.status_code == 200
    body = resp.get_data(as_text=True)
    assert 'data-sample-mode="0"' in body
    assert 'data-starter-url="/starter"' in body
    assert "/starter" in body
    assert app.extensions["db"].query("SELECT * FROM movies") == []

    # Opt-in ?sample=1 still works without touching SQLite
    sample_resp = client.get("/?sample=1")
    assert sample_resp.status_code == 200
    assert 'data-sample-mode="1"' in sample_resp.get_data(as_text=True)
    assert app.extensions["db"].query("SELECT * FROM movies") == []

    # Full-screen /starter page renders cleanly
    starter_resp = client.get("/starter")
    assert starter_resp.status_code == 200
    starter_html = starter_resp.get_data(as_text=True)
    assert 'id="starter-picker"' in starter_html
    assert "data-starter-search" in starter_html

    # Batch saving Watched + Watchlist films persists to SQLite & marks starter_picker_seen
    with client.session_transaction() as sess:
        csrf = sess["csrf_token"]
    save = client.post(
        "/api/starter/save",
        json={
            "items": [
                {
                    "tmdb_id": 27205,
                    "status": "Watched",
                    "title": "Inception",
                    "year": 2010,
                    "poster_url": "https://image.tmdb.org/t/p/w342/xlaY2zyzMfkhk0HSC5VUwzoZPU1.jpg",
                },
                {
                    "tmdb_id": 680,
                    "status": "Watchlist",
                    "title": "Pulp Fiction",
                    "year": 1994,
                    "poster_url": "https://image.tmdb.org/t/p/w342/vQWk5YBFWF4bZaofAbv0tShwBvQ.jpg",
                },
            ]
        },
        headers={"X-CSRF-Token": csrf, "Accept": "application/json"},
    )
    assert save.status_code == 200
    save_data = save.get_json()
    assert save_data["ok"] is True
    assert save_data["added"] == 2
    assert save_data["watched"] == 1
    assert save_data["watchlist"] == 1

    rows = app.extensions["db"].query("SELECT tmdb_id, status FROM movies ORDER BY tmdb_id")
    assert [(r["tmdb_id"], r["status"]) for r in rows] == [(680, "Watchlist"), (27205, "Watched")]

    # Library now renders user's real films + guest cloud-save invitation, and starter handoff is done
    after = client.get("/").get_data(as_text=True)
    assert "Inception" in after
    assert "Pulp Fiction" in after
    assert "data-guest-cloud-banner" in after
    assert 'data-starter-url=""' in after


def test_android_starter_skip_marks_seen_and_for_you_is_clean(android_app):
    app, token = android_app
    client = app.test_client()
    client.get("/_native/start", headers={"X-Native-Token": token})
    assert 'data-starter-url="/starter"' in client.get("/").get_data(as_text=True)

    with client.session_transaction() as sess:
        csrf = sess["csrf_token"]
    skip = client.post(
        "/api/starter/skip",
        headers={"X-CSRF-Token": csrf, "Accept": "application/json"},
    )
    assert skip.status_code == 200
    assert skip.get_json()["ok"] is True

    after = client.get("/").get_data(as_text=True)
    assert 'data-starter-url=""' in after
    assert app.extensions["db"].query("SELECT * FROM movies") == []

    # For You page should NOT render the removed shape/choose-favorites prompts
    rec_html = client.get("/recommendations").get_data(as_text=True)
    assert "taste-invitation" not in rec_html
    assert 'href="/taste"' not in rec_html

