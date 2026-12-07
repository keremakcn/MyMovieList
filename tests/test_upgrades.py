"""Tests for Home Spotlight, Godfather/Baba title language mode, Social upgrades, and strict CSP."""

import re
from pathlib import Path
from unittest.mock import Mock

import pytest
from test_app import MOVIE, post
from test_cloud_sync import A, B, MemorySessions, login
from test_public_profiles import SharingCloud

from account_profile import validate_showcase
from app import create_app
from catalog import display_summary
from profile_sharing import validate_public_profile
from tmdb_client import TMDBError


GODFATHER_RECORD = {
    "id": 238,
    "tmdb_id": 238,
    "title": "The Godfather",
    "original_title": "The Godfather",
    "original_language": "en",
    "year": 1972,
    "release_date": "1972-03-14",
    "poster_path": "/3bhkrj58Vtu7enYsRolD1fZdja1.jpg",
    "backdrop_path": "/tmU7GeKVybMWFButWEGl2M4GeiP.jpg",
    "vote_average": 8.7,
    "genres": [{"id": 18, "name": "Drama"}],
    "translations": {
        "translations": [
            {
                "iso_639_1": "tr",
                "iso_3166_1": "TR",
                "data": {"title": "Baba", "overview": "Corleone ailesinin hikayesi."},
            }
        ]
    },
}

DAG2_RECORD = {
    "id": 417644,
    "tmdb_id": 417644,
    "title": "The Mountain II",
    "original_title": "Dağ II",
    "original_language": "tr",
    "year": 2016,
    "release_date": "2016-11-04",
    "poster_path": "/dag2.jpg",
    "vote_average": 8.2,
    "genres": [{"id": 10752, "name": "War"}],
    "translations": {
        "translations": [
            {
                "iso_639_1": "tr",
                "iso_3166_1": "TR",
                "data": {"title": "Dağ II", "overview": "Özel kuvvetler görevi."},
            }
        ]
    },
}


def make_app(tmp_path, lang="tr", cloud=None):
    cfg = {
        "TESTING": True,
        "SECRET_KEY": "upgrades-test",
        "DATA_DIR": str(tmp_path),
        "DATABASE": str(tmp_path / "library.db"),
        "UI_LANGUAGE_DETECTOR": Mock(return_value=lang),
    }
    if cloud is not None:
        cfg["PUBLIC_PROFILES_READY"] = True
        cfg["CLOUD_CLIENT"] = cloud
        cfg["CLOUD_SESSION_STORE"] = MemorySessions()
    return create_app(cfg)


def post_form(client, url, **values):
    client.get("/")
    with client.session_transaction() as sess:
        token = sess["csrf_token"]
    return client.post(url, data=dict(values, csrf_token=token))


def test_home_page_online_and_offline(tmp_path):
    app = make_app(tmp_path, lang="en")
    trending_film = {
        "id": 238,
        "title": "The Godfather",
        "original_title": "The Godfather",
        "original_language": "en",
        "release_date": "1972-03-14",
        "poster_path": "/3bhkrj58Vtu7enYsRolD1fZdja1.jpg",
        "backdrop_path": "/tmU7GeKVybMWFButWEGl2M4GeiP.jpg",
        "vote_average": 8.7,
    }
    app.extensions["tmdb"].get = lambda path, **params: {"results": [trending_film]}

    client = app.test_client()
    post(
        client,
        "/add",
        title="Interstellar",
        year="2014",
        status="Watched",
        rating="10",
        note="Unforgettable Hans Zimmer score.",
    )
    res = client.get("/home")
    assert res.status_code == 200
    html = res.get_data(as_text=True)
    assert "data-home-spotlight" in html
    assert "The Godfather" in html
    assert "Interstellar" in html

    # Offline fallback must stay 200 and render cleanly
    def fail_tmdb(*_args, **_kwargs):
        raise TMDBError("offline")

    app.extensions["tmdb"].get = fail_tmdb
    offline_res = client.get("/home")
    assert offline_res.status_code == 200
    assert "Interstellar" in offline_res.get_data(as_text=True)


def test_title_language_prompt_and_godfather_vs_baba(tmp_path):
    app = make_app(tmp_path, lang="tr")
    client = app.test_client()

    # Before user chooses in TR locale, prompt banner appears
    first_html = client.get("/").get_data(as_text=True)
    assert "The Godfather mı, Baba mı?" in first_html

    # CSRF is required
    no_csrf = client.post("/settings/title-language", data={"mode": "original"})
    assert no_csrf.status_code == 400

    # Invalid mode is rejected
    bad = post(client, "/settings/title-language", mode="french")
    assert bad.status_code == 400

    # Open redirect is blocked (falls back safely to /settings)
    res = post_form(
        client,
        "/settings/title-language",
        mode="original",
        next="https://evil.example/steal",
    )
    assert res.status_code == 303
    assert res.headers["Location"].endswith("/settings")

    # JSON path also works
    json_res = post(client, "/settings/title-language", mode="original")
    assert json_res.status_code == 200
    assert json_res.get_json() == {"ok": True, "title_language": "original"}

    # Banner disappears once preference is saved
    after_html = client.get("/").get_data(as_text=True)
    assert "The Godfather mı, Baba mı?" not in after_html

    # Pure title resolution check: original mode keeps The Godfather & Dağ II; localized switches to Baba & keeps Dağ II
    godfather_orig = display_summary(GODFATHER_RECORD, "tr", title_language="original")
    godfather_tr = display_summary(GODFATHER_RECORD, "tr", title_language="localized")
    dag2_orig = display_summary(DAG2_RECORD, "tr", title_language="original")
    dag2_tr = display_summary(DAG2_RECORD, "tr", title_language="localized")

    assert godfather_orig["title"] == "The Godfather"
    assert godfather_tr["title"] == "Baba"
    assert dag2_orig["title"] == "Dağ II"
    assert dag2_tr["title"] == "Dağ II"

    # Switching to localized saves and updates Settings active button
    res2 = post_form(client, "/settings/title-language", mode="localized", next="/settings")
    assert res2.status_code == 303
    settings_html = client.get("/settings").get_data(as_text=True)
    assert 'value="localized"' in settings_html


def test_showcase_validation_and_public_profile_people_studios(tmp_path):
    # Compact 3-key output preserved when optional booleans are False
    base = validate_showcase({"record_keys": ["tmdb:603"], "show_ratings": True, "show_stats": False})
    assert base == {"record_keys": ["tmdb:603"], "show_ratings": True, "show_stats": False}

    # Optional show_people & show_studios preserved when True
    extended = validate_showcase(
        {
            "record_keys": ["tmdb:603"],
            "show_ratings": True,
            "show_stats": True,
            "show_people": True,
            "show_studios": True,
        }
    )
    assert extended["show_people"] is True
    assert extended["show_studios"] is True

    with pytest.raises(ValueError):
        validate_showcase({"record_keys": ["tmdb:603"], "show_ratings": True, "show_stats": False, "show_people": "yes"})

    # Public profile DTO validates favorite_actors / favorite_directors / top_studios & rejects duplicates/private fields
    dto = validate_public_profile(
        {
            "found": True,
            "share_id": "11111111-1111-4111-8111-111111111111",
            "display_name": "Cinephile",
            "avatar_id": "cat-luna",
            "films": [{"tmdb_id": 603, "rating": 9}],
            "favorite_directors": [1, 2],
            "favorite_actors": [6384],
            "top_studios": [174],
        }
    )
    assert dto["favorite_directors"] == [1, 2]
    assert dto["favorite_actors"] == [6384]
    assert dto["top_studios"] == [174]

    with pytest.raises(ValueError):
        validate_public_profile(
            {
                "found": True,
                "share_id": "11111111-1111-4111-8111-111111111111",
                "display_name": "Cinephile",
                "avatar_id": "cat-luna",
                "films": [],
                "favorite_directors": [1, 1],
            }
        )

    with pytest.raises(ValueError):
        validate_public_profile(
            {
                "found": True,
                "share_id": "11111111-1111-4111-8111-111111111111",
                "display_name": "Cinephile",
                "avatar_id": "cat-luna",
                "films": [],
                "note": "private",
            }
        )

    # Own profile hides "In your library" and shows Directors / Actors / Studios; visitor keeps quick-add
    cloud = SharingCloud()
    app = make_app(tmp_path, lang="en", cloud=cloud)

    def fake_tmdb(path, **params):
        if path.startswith("movie/"):
            return MOVIE
        if path.startswith("person/1"):
            return {"id": 1, "name": "Lana Wachowski", "known_for_department": "Directing", "profile_path": None}
        if path.startswith("person/6384"):
            return {"id": 6384, "name": "Keanu Reeves", "known_for_department": "Acting", "profile_path": None}
        if path.startswith("company/174"):
            return {"id": 174, "name": "Warner Bros.", "logo_path": None}
        return {"results": []}

    app.extensions["tmdb"].get = fake_tmdb
    try:
        owner_client = app.test_client()
        login(owner_client)
        cloud_svc = app.extensions["cloud"]
        cloud_svc.set_enabled(True)
        library = cloud_svc.active()
        assert post(owner_client, "/add_watched_from_catalog", movie_id="603").status_code == 200
        assert post(owner_client, "/people/director/1/favorite", favorite="1").status_code == 200
        assert post(owner_client, "/people/actor/6384/favorite", favorite="1").status_code == 200
        library.profile.save(
            {
                "display_name": "Cinephile",
                "avatar_id": "cat-luna",
                "showcase": {
                    "record_keys": ["tmdb:603"],
                    "show_ratings": True,
                    "show_stats": True,
                    "show_people": True,
                    "show_studios": True,
                },
            }
        )
        cloud_svc.run_once()
        assert post(owner_client, "/account/sharing", action="publish", consent="1").status_code == 303
        cloud_svc.run_once()
        share_id = library.sharing.view()["share_id"]

        own_res = owner_client.get(f"/profiles/{share_id}")
        assert own_res.status_code == 200
        own_html = own_res.get_data(as_text=True)
        assert "public-showcase-saved-pill" not in own_html
        assert "In your library" not in own_html
        assert "Lana Wachowski" in own_html
        assert "Keanu Reeves" in own_html
        assert "Warner Bros." in own_html

        # Visitor (signed out) sees Add to Want to Watch button
        post(owner_client, "/account/signout")
        visitor_res = owner_client.get(f"/profiles/{share_id}")
        assert visitor_res.status_code == 200
        visitor_html = visitor_res.get_data(as_text=True)
        assert "Add The Matrix to Want to Watch" in visitor_html
    finally:
        app.extensions["cloud"].close()


def test_templates_strict_csp_no_inline_style():
    root = Path(__file__).resolve().parent.parent / "templates"
    offenders = []
    for path in sorted(root.glob("*.html")):
        text = path.read_text(encoding="utf-8")
        if re.search(r"\sstyle\s*=", text, re.IGNORECASE):
            offenders.append(path.name)
    assert offenders == []


def test_offline_media_cache_and_local_presentation(tmp_path):
    from media_cache import MediaCache, is_allowed_remote_image

    assert is_allowed_remote_image("https://image.tmdb.org/t/p/w342/abc.jpg")
    assert not is_allowed_remote_image("https://evil.example/t/p/w342/abc.jpg")
    assert not is_allowed_remote_image("http://image.tmdb.org/t/p/w342/abc.jpg")

    posters_dir = tmp_path / "posters"
    posters_dir.mkdir(parents=True, exist_ok=True)
    (posters_dir / "238.jpg").write_bytes(b"\xff\xd8\xff\xd9")
    (posters_dir / "bg_238.jpg").write_bytes(b"\xff\xd8\xff\xd9")
    (posters_dir / "238_tr.jpg").write_bytes(b"\xff\xd8\xff\xd9")

    app = make_app(tmp_path, lang="tr")
    db = app.extensions["db"]
    catalog = app.extensions["catalog"]
    db.add_tmdb(
        {
            "tmdb_id": 238,
            "title": "The Godfather",
            "year": 1972,
            "status": "Watched",
            "poster_path": "https://image.tmdb.org/t/p/w342/remote.jpg",
        }
    )
    # Local cached poster & backdrop must immediately override remote URLs offline!
    presented = catalog.present(
        db.query("SELECT * FROM movies WHERE tmdb_id=238"),
        "tr",
        title_language="original",
    )[0]
    assert presented["poster_path"] == "/posters/238.jpg"
    assert presented["backdrop_url"] == "/posters/bg_238.jpg"

    presented_tr = catalog.present(
        db.query("SELECT * FROM movies WHERE tmdb_id=238"),
        "tr",
        title_language="localized",
    )[0]
    assert presented_tr["poster_path"] == "/posters/238_tr.jpg"

    client = app.test_client()
    assert client.get("/posters/bg_238.jpg").status_code == 200
    settings_html = client.get("/settings").get_data(as_text=True)
    assert "1 / 1" in settings_html
    res = post_form(client, "/settings/cache-media")
    assert res.status_code == 303


def test_legal_pages_and_signup_terms_consent(tmp_path):
    cloud = SharingCloud()
    app = make_app(tmp_path, lang="tr", cloud=cloud)
    try:
        client = app.test_client()
        terms = client.get("/terms")
        privacy = client.get("/privacy")
        assert terms.status_code == 200
        assert privacy.status_code == 200
        assert "TMDB" in terms.get_data(as_text=True)
        assert "HttpOnly" in privacy.get_data(as_text=True)

        # Signup form renders unchecked Terms & Privacy checkbox
        signup_page = client.get("/account?flow=signup").get_data(as_text=True)
        assert 'name="accept_terms"' in signup_page
        assert 'name="terms_prompt" value="1"' in signup_page

        # Rejects signup form submission when terms checkbox is not checked
        rejected = post_form(
            client, "/account/signup", email="legal@example.test", terms_prompt="1"
        )
        assert rejected.status_code == 422

        # Accepts signup form submission when terms checkbox IS checked
        accepted = post_form(
            client,
            "/account/signup",
            email="legal@example.test",
            terms_prompt="1",
            accept_terms="1",
        )
        assert accepted.status_code == 303
    finally:
        app.extensions["cloud"].close()


def _csrf_token(client):
    html = client.get("/").get_data(as_text=True)
    m = re.search(r'<meta name="csrf-token" content="([^"]+)"', html)
    assert m
    return m.group(1)


def test_profile_integrated_favorite_people_and_sidebar(tmp_path):
    cloud = SharingCloud()
    app = make_app(tmp_path, lang="tr", cloud=cloud)

    def fake_tmdb(path, **params):
        if path == "movie/603":
            return dict(MOVIE)
        if path.startswith("person/1"):
            return {"id": 1, "name": "Stanley Kubrick", "known_for_department": "Directing", "profile_path": "/kubrick.jpg"}
        if path.startswith("person/6384"):
            return {"id": 6384, "name": "Al Pacino", "known_for_department": "Acting", "profile_path": "/pacino.jpg"}
        return {"results": []}

    app.extensions["tmdb"].get = fake_tmdb
    try:
        client = app.test_client()
        login(client)
        assert post(client, "/add_watched_from_catalog", movie_id="603").status_code == 200
        assert post(client, "/people/director/1/favorite", favorite="1").status_code == 200
        assert post(client, "/people/actor/6384/favorite", favorite="1").status_code == 200

        # Sidebar no longer shows separate Favorite people nav link, but /people/favorites still works
        home_html = client.get("/").get_data(as_text=True)
        nav_match = re.search(r'<nav class="app-nav".*?</nav>', home_html, re.S)
        assert nav_match and 'href="/people/favorites"' not in nav_match.group(0)
        assert client.get("/people/favorites").status_code == 200

        # Profile default tab has backdrop + Favorite People tab + preview strip
        profile_html = client.get("/account").get_data(as_text=True)
        assert "view=people" in profile_html
        assert "profile-people-preview" in profile_html
        assert "Stanley Kubrick" in profile_html

        # Profile ?view=people shows Favorite Directors & Favorite Actors hub
        people_html = client.get("/account?view=people").get_data(as_text=True)
        assert "profile-people-hub" in people_html
        assert "Stanley Kubrick" in people_html
        assert "Al Pacino" in people_html
    finally:
        app.extensions["cloud"].close()


def test_expanded_home_and_explore_collections(tmp_path):
    app = make_app(tmp_path, lang="tr")
    db = app.extensions["db"]
    db.add_custom({"title": "Inland Empire", "year": 2006, "status": "Watchlist"})

    def fake_tmdb(path, **params):
        if path in ("trending/movie/day", "trending/movie/week", "movie/top_rated", "movie/popular", "discover/movie"):
            return {
                "results": [
                    {
                        "id": 238,
                        "title": "The Godfather",
                        "original_title": "The Godfather",
                        "original_language": "en",
                        "release_date": "1972-03-14",
                        "poster_path": "/gf.jpg",
                        "backdrop_path": "/gf_bg.jpg",
                        "overview": "Spanning the years 1945 to 1955.",
                        "vote_average": 8.7,
                        "vote_count": 20000,
                    }
                ],
                "total_results": 1,
                "total_pages": 1,
            }
        return {"results": []}

    app.extensions["tmdb"].get = fake_tmdb
    client = app.test_client()

    home_res = client.get("/home")
    assert home_res.status_code == 200
    home_html = home_res.get_data(as_text=True)
    assert "home-watchlist-section" in home_html
    assert "Inland Empire" in home_html
    assert "home-classics-section" in home_html
    assert "home-genres-section" in home_html
    assert "Spanning the years 1945 to 1955." in home_html

    # New Explore collections: popular & classics
    for key in ("popular", "classics"):
        api_res = client.get(f"/api/discovery/{key}?limit=16", headers={"Accept": "application/json"})
        assert api_res.status_code == 200
        assert "The Godfather" in api_res.get_json()["html"]
        page_res = client.get(f"/discover/{key}")
        assert page_res.status_code == 200
        assert "The Godfather" in page_res.get_data(as_text=True)

    # Graceful offline fallback on /home
    def offline_tmdb(path, **params):
        raise TMDBError("Offline", 503)

    app.extensions["tmdb"].get = offline_tmdb
    offline_home = client.get("/home")
    assert offline_home.status_code == 200
    assert "Inland Empire" in offline_home.get_data(as_text=True)


def test_custom_shelves_crud_filter_and_csrf(tmp_path):
    app = make_app(tmp_path, lang="tr")
    db = app.extensions["db"]
    m1 = db.add_custom({"title": "Stalker", "year": 1979, "status": "Watched"})
    m2 = db.add_custom({"title": "Solaris", "year": 1972, "status": "Watched"})
    m3 = db.add_custom({"title": "Mirror", "year": 1975, "status": "Watchlist"})

    client = app.test_client()
    token = _csrf_token(client)
    hdrs = {"X-CSRF-Token": token, "Accept": "application/json"}

    # Missing CSRF is blocked
    assert client.post("/shelves", json={"name": "No CSRF"}).status_code == 400

    # Validation error for blank name
    assert client.post("/shelves", json={"name": "   "}, headers=hdrs).status_code == 422

    # Create two shelves
    r1 = client.post("/shelves", json={"name": "Tarkovsky Rafı"}, headers=hdrs)
    assert r1.status_code == 201
    s1 = r1.get_json()["shelf"]
    r2 = client.post("/shelves", json={"name": "Bilim Kurgu"}, headers=hdrs)
    assert r2.status_code == 201
    s2 = r2.get_json()["shelf"]

    # Rename shelf
    ren = client.post(f"/shelves/{s1['id']}/rename", json={"name": "Başyapıtlar"}, headers=hdrs)
    assert ren.status_code == 200
    assert ren.get_json()["shelf"]["name"] == "Başyapıtlar"

    # Assign movies in explicit order (with duplicate & invalid ID ignored)
    assign = client.post(
        f"/shelves/{s1['id']}/movies",
        json={"movie_ids": [m2, m1, m2, 999999]},
        headers=hdrs,
    )
    assert assign.status_code == 200
    assert assign.get_json()["shelf"]["movie_ids"] == [m2, m1]

    # Reorder shelves
    reord = client.post("/shelves/reorder", json={"shelf_ids": [s2["id"], s1["id"]]}, headers=hdrs)
    assert reord.status_code == 200
    assert [sh["id"] for sh in reord.get_json()["shelves"]] == [s2["id"], s1["id"]]

    # GET /api/shelves returns shelves & movies
    api = client.get("/api/shelves", headers={"Accept": "application/json"})
    assert api.status_code == 200
    assert len(api.get_json()["shelves"]) == 2
    assert len(api.get_json()["movies"]) == 3

    # Filter library by custom shelf preserves shelf movie order and excludes m3
    filtered = client.get(f"/?shelf={s1['id']}").get_data(as_text=True)
    assert "Solaris" in filtered and "Stalker" in filtered
    assert "Mirror" not in filtered
    assert filtered.index("Solaris") < filtered.index("Stalker")

    # Deleting shelf preserves all movies in library
    deleted = client.post(f"/shelves/{s1['id']}/delete", json={}, headers=hdrs)
    assert deleted.status_code == 200
    assert len(deleted.get_json()["shelves"]) == 1
    assert db.library_stats()["total"] == 3


def test_custom_shelves_cap_at_fifteen_and_include_page2_movies_in_3d_shelf(tmp_path):
    app = make_app(tmp_path, lang="tr")
    client = app.test_client()
    db = app.extensions["cloud"].current().db

    # Add 40 movies where the oldest non-favorite ("Collateral") lands on page 2 (>36)
    page2_id = db.add_custom(
        {"title": "Collateral", "year": 2004, "genre": "Thriller", "status": "Watched", "rating": 9, "favorite": False}
    )
    for i in range(39):
        db.add_custom({"title": f"Film {i:02d}", "year": 2020, "genre": "Drama", "status": "Watched", "rating": 8})

    # Cap at 15 custom shelves
    shelves = [db.create_shelf(f"Raf {i}") for i in range(1, 16)]
    assert len(shelves) == 15
    with pytest.raises(ValueError, match="up to 15 shelves"):
        db.create_shelf("Raf 16")

    # Place page-2 film ("Collateral") onto Raf 1
    db.set_shelf_movies(shelves[0]["id"], [page2_id])
    html_default = client.get("/").get_data(as_text=True)
    assert "Collateral" in html_default
    assert 'data-shelf-extra="1"' in html_default
    # Bottom shelf bar uses "Tüm raflar" instead of duplicate "Tüm filmler"
    assert "Tüm raflar" in html_default


def test_exclusive_shelf_rule_move_and_genre_auto_categorize(tmp_path):
    app = make_app(tmp_path, lang="tr")
    client = app.test_client()
    db = app.extensions["cloud"].current().db
    token = _csrf_token(client)
    hdrs = {"X-CSRF-Token": token, "Accept": "application/json"}

    m_scifi = db.add_custom({"title": "Interstellar", "year": 2014, "genre": "Adventure, Drama, Science Fiction", "status": "Watched"})
    m_rom = db.add_custom({"title": "Titanic", "year": 1997, "genre": "Drama, Romance", "status": "Watched"})
    m_drama = db.add_custom({"title": "Close", "year": 2022, "genre": "Drama", "status": "Watched"})
    m_manual = db.add_custom({"title": "Arrival", "year": 2016, "genre": "Drama, Science Fiction", "status": "Watched"})

    # Put Arrival on a normal custom shelf first
    r_man = client.post("/shelves", json={"name": "Favoriler"}, headers=hdrs)
    assert r_man.status_code == 201
    fav_shelf = r_man.get_json()["shelf"]
    assert fav_shelf["kind"] == "custom"
    fav_id = fav_shelf["id"]
    assert client.post(f"/shelves/{fav_id}/movies", json={"movie_ids": [m_manual]}, headers=hdrs).status_code == 200

    # Auto-categorize Science Fiction, Romance, Drama -> creates genre shelves;
    # Arrival (only on a custom shelf) STILL gets placed in Bilim Kurgu, while Favoriler stays intact!
    r_auto = client.post(
        "/shelves/auto-categorize",
        json={"genres": ["Science Fiction", "Romance", "Drama"]},
        headers=hdrs,
    )
    assert r_auto.status_code == 201
    payload = r_auto.get_json()
    assert payload["created_count"] == 3
    assert payload["assigned_count"] == 4
    by_name = {sh["name"]: sh for sh in payload["shelves"]}
    assert by_name["Favoriler"]["kind"] == "custom"
    assert by_name["Favoriler"]["movie_ids"] == [m_manual]
    assert by_name["Bilim Kurgu"]["kind"] == "genre"
    assert set(by_name["Bilim Kurgu"]["movie_ids"]) == {m_scifi, m_manual}
    assert by_name["Romantik"]["kind"] == "genre"
    assert by_name["Romantik"]["movie_ids"] == [m_rom]
    assert by_name["Dram"]["kind"] == "genre"
    assert by_name["Dram"]["movie_ids"] == [m_drama]

    # Exclusive 1 film = 1 genre shelf rule: adding Interstellar to Dram without move=True returns 409 Conflict
    drama_id = by_name["Dram"]["id"]
    scifi_id = by_name["Bilim Kurgu"]["id"]
    conflict = client.post(
        f"/shelves/{drama_id}/movies",
        json={"movie_ids": [m_drama, m_scifi]},
        headers=hdrs,
    )
    assert conflict.status_code == 409
    assert conflict.get_json()["conflicts"][0]["movie_id"] == m_scifi

    # Explicit move=True relocates films between genre shelves WITHOUT touching custom shelves
    moved = client.post(
        f"/shelves/{drama_id}/movies",
        json={"movie_ids": [m_drama, m_scifi, m_manual], "move": True},
        headers=hdrs,
    )
    assert moved.status_code == 200
    after = {sh["id"]: sh["movie_ids"] for sh in moved.get_json()["shelves"]}
    assert after[drama_id] == [m_drama, m_scifi, m_manual]
    assert after[scifi_id] == []
    assert after[fav_id] == [m_manual]

    # Normal custom shelves are completely unrestricted: can freely add films already on genre or other custom shelves
    r_man2 = client.post("/shelves", json={"name": "Gece Seçkisi"}, headers=hdrs)
    assert r_man2.status_code == 201
    custom2_id = r_man2.get_json()["shelf"]["id"]
    r_free1 = client.post(f"/shelves/{fav_id}/movies", json={"movie_ids": [m_manual, m_scifi, m_rom]}, headers=hdrs)
    assert r_free1.status_code == 200
    r_free2 = client.post(f"/shelves/{custom2_id}/movies", json={"movie_ids": [m_manual, m_scifi]}, headers=hdrs)
    assert r_free2.status_code == 200
    after_custom = {sh["id"]: sh["movie_ids"] for sh in r_free2.get_json()["shelves"]}
    assert after_custom[drama_id] == [m_drama, m_scifi, m_manual]
    assert after_custom[by_name["Romantik"]["id"]] == [m_rom]
    assert after_custom[fav_id] == [m_manual, m_scifi, m_rom]
    assert after_custom[custom2_id] == [m_manual, m_scifi]

    # 40-film shelf renders completely on page 1 (single-shelf page size = 120)
    extra_ids = [
        db.add_custom({"title": f"SciFi {i:02d}", "year": 2021, "genre": "Science Fiction", "status": "Watched"})
        for i in range(40)
    ]
    assert client.post(f"/shelves/{scifi_id}/movies", json={"movie_ids": extra_ids}, headers=hdrs).status_code == 200
    shelf_html = client.get(f"/?shelf={scifi_id}").get_data(as_text=True)
    assert "SciFi 00" in shelf_html and "SciFi 39" in shelf_html


def test_dynamic_note_vault_seal_and_shared_shelves_validation(tmp_path):
    # 1) Guest device-only vault copy
    guest_app = make_app(tmp_path / "guest", lang="tr")
    guest_client = guest_app.test_client()
    mid = guest_app.extensions["cloud"].current().db.add_custom(
        {"title": "Heat", "year": 1995, "genre": "Crime", "status": "Watched", "rating": 10, "note": "Masterpiece."}
    )
    guest_html = guest_client.get(f"/movie/{mid}").get_data(as_text=True)
    assert "Yalnızca bu cihazda saklanır" in guest_html

    # 2) Signed-in cloud user vault copy reflects private cloud sync
    cloud = SharingCloud()
    cloud_app = make_app(tmp_path / "cloud", lang="tr", cloud=cloud)
    cloud_client = cloud_app.test_client()
    login(cloud_client)
    cloud_app.extensions["cloud"].set_enabled(True)
    cmid = cloud_app.extensions["cloud"].current().db.add_custom(
        {"title": "Heat", "year": 1995, "genre": "Crime", "status": "Watched", "rating": 10, "note": "Masterpiece."}
    )
    cloud_html = cloud_client.get(f"/movie/{cmid}").get_data(as_text=True)
    assert "sana özel bulut hesabında saklanır" in cloud_html

    # 3) Showcase & public profile shared shelves validation
    sc = validate_showcase(
        {
            "record_keys": ["tmdb:603"],
            "show_ratings": True,
            "show_stats": False,
            "show_people": True,
            "show_shelves": True,
            "shared_shelf_ids": [1, 2],
        }
    )
    assert sc["show_shelves"] is True
    assert sc["shared_shelf_ids"] == [1, 2]
    with pytest.raises(ValueError):
        validate_showcase(
            {
                "record_keys": [],
                "show_ratings": False,
                "show_stats": False,
                "shared_shelf_ids": [1, 2, 3, 4, 5, 6],
            }
        )

    pub = validate_public_profile(
        {
            "found": True,
            "share_id": "11111111-1111-4111-8111-111111111111",
            "display_name": "Kerem",
            "avatar_id": "cat-luna",
            "films": [{"tmdb_id": 603, "rating": 9}],
            "shelves": [
                {"name": "En Sevdiğim", "films": [{"tmdb_id": 1538, "rating": 9}]}
            ],
        }
    )
    assert pub["shelves"][0]["name"] == "En Sevdiğim"
    with pytest.raises(ValueError):
        validate_public_profile(
            {
                "found": True,
                "share_id": "11111111-1111-4111-8111-111111111111",
                "display_name": "Kerem",
                "avatar_id": "cat-luna",
                "films": [],
            "shelves": [
                {"name": "Bad", "films": [{"tmdb_id": 1538, "note": "private"}]}
            ],
        }
    )


def test_turkish_film_always_uses_turkish_poster_in_original_mode(tmp_path):
    app = make_app(tmp_path, lang="tr")
    library = app.extensions["cloud"].current()

    def fake_get(path, **params):
        if path == "movie/246871" and params.get("language") == "tr-TR":
            return {
                "id": 246871,
                "original_language": "tr",
                "original_title": "Dağ",
                "title": "Dağ",
                "poster_path": "/tr_dag_poster.jpg",
            }
        return {
            "id": 246871,
            "original_language": "tr",
            "original_title": "Dağ",
            "title": "The Mountain",
            "release_date": "2012-11-16",
            "poster_path": "/en_the_mountain.jpg",
            "backdrop_path": "/dag_bg.jpg",
            "vote_average": 7.4,
            "genres": [{"id": 18, "name": "Drama"}],
            "credits": {"cast": [], "crew": []},
            "translations": {
                "translations": [
                    {
                        "iso_639_1": "tr",
                        "iso_3166_1": "TR",
                        "data": {"title": "Dağ", "overview": "İki askerin hikâyesi."},
                    }
                ]
            },
        }

    library.catalog.tmdb.get = fake_get
    details = library.catalog.details(246871)
    assert details["original_language"] == "tr"
    presented = library.catalog.present(
        [{"tmdb_id": 246871, "title": "The Mountain", "poster_path": "/en_the_mountain.jpg"}],
        "tr",
        title_language="original",
    )[0]
    assert presented["title"] == "Dağ"
    assert "/tr_dag_poster.jpg" in presented["poster_path"]
    assert "/en_the_mountain.jpg" not in presented["poster_path"]


def test_home_dynamic_search_and_person_turkish_overviews_in_original_mode(tmp_path):
    app = make_app(tmp_path, lang="tr")
    db = app.extensions["cloud"].guest
    db.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('title_language', 'original')")

    def fake_get(path, **params):
        if path == "person/131":
            lang = params.get("language")
            return {
                "id": 131,
                "name": "Jake Gyllenhaal",
                "known_for_department": "Acting",
                "biography": "Türkçe biyografi." if lang == "tr-TR" else "English biography.",
                "profile_path": "/jake.jpg",
                "movie_credits": {
                    "cast": [
                        {
                            "id": 340666,
                            "title": "Gece Hayvanları" if lang == "tr-TR" else "Nocturnal Animals",
                            "original_title": "Nocturnal Animals",
                            "original_language": "en",
                            "release_date": "2016-11-04",
                            "poster_path": "/tr_na.jpg" if lang == "tr-TR" else "/en_na.jpg",
                            "overview": (
                                "Susan Morrow eski eşinden bir roman taslağı alır."
                                if lang == "tr-TR"
                                else "Susan Morrow receives a book manuscript."
                            ),
                            "popularity": 80.0,
                            "vote_average": 7.4,
                        }
                    ],
                    "crew": [],
                },
            }
        if path == "search/movie":
            return {
                "results": [
                    {
                        "id": 340666,
                        "title": "Nocturnal Animals",
                        "original_title": "Nocturnal Animals",
                        "original_language": "en",
                        "release_date": "2016-11-04",
                        "poster_path": "/en_na.jpg",
                        "overview": "Susan Morrow receives a book manuscript.",
                        "vote_average": 7.4,
                    }
                ],
                "total_pages": 1,
                "total_results": 1,
            }
        return {"results": [], "total_pages": 1, "total_results": 0}

    app.extensions["tmdb"].get = fake_get
    client = app.test_client()

    # 1) Home page includes dynamic search combobox & listbox
    home_html = client.get("/home").get_data(as_text=True)
    assert "data-home-search" in home_html
    assert 'id="home-suggestions"' in home_html

    # 2) /api/suggestions returns image and kind for dynamic dropdown
    sugg = client.get("/api/suggestions?q=Nocturnal&type=movie").get_json()
    assert sugg["results"][0]["label"] == "Nocturnal Animals"
    assert sugg["results"][0]["kind"] == "movie"
    assert "/en_na.jpg" in sugg["results"][0]["image"]

    # 3) Person filmography keeps original title & poster while showing Turkish overview & bio
    person_html = client.get("/explore/person/131").get_data(as_text=True)
    assert "Nocturnal Animals" in person_html
    assert "Susan Morrow eski eşinden bir roman taslağı alır." in person_html
    assert "Susan Morrow receives a book manuscript." not in person_html
    assert "Türkçe biyografi." in person_html


def test_soft_nav_script_allowlist_covers_all_templates(tmp_path):
    """Guard against silent SPA hard-reload regressions when adding <script src> to templates."""
    import re
    from pathlib import Path

    engine_src = (Path(__file__).resolve().parent.parent / "static" / "cinema_engine.js").read_text(encoding="utf-8")
    core_m = re.search(r"CORE_SCRIPT_NAMES\s*=\s*new Set\(\[([^\]]+)\]\)", engine_src)
    soft_m = re.search(r"SOFT_NAV_SCRIPTS\s*=\s*new Set\(\[([^\]]+)\]\)", engine_src)
    assert core_m and soft_m
    allowed = set(re.findall(r"'([^']+)'", core_m.group(1))) | set(re.findall(r"'([^']+)'", soft_m.group(1)))

    app = make_app(tmp_path, lang="tr", cloud=SharingCloud())
    db = app.extensions["cloud"].current().db
    mid = db.add_custom({"title": "Inception", "year": 2010, "genre": "Science Fiction", "status": "Watched"})
    client = app.test_client()

    routes = ["/home", "/", "/search", "/recommendations", "/stats", "/social", "/feed", "/account", "/settings", f"/movie/{mid}", "/people/favorites"]
    missing = {}
    for route in routes:
        resp = client.get(route)
        assert resp.status_code in (200, 503), f"Unexpected {resp.status_code} on {route}"
        html = resp.get_data(as_text=True)
        for src in re.findall(r'<script[^>]+src="([^"]+)"', html):
            filename = src.split("?", 1)[0].rsplit("/", 1)[-1]
            if filename and filename not in allowed:
                missing.setdefault(route, []).append(filename)
    # Also scan every template file directly so conditional scripts (e.g. showcase.js, welcome_tour.js) are covered
    for tpl in (Path(__file__).resolve().parent.parent / "templates").glob("*.html"):
        text = tpl.read_text(encoding="utf-8")
        for fname in re.findall(r"filename=['\"]([^'\"]+\.js)['\"]", text):
            if fname not in allowed:
                missing.setdefault(tpl.name, []).append(fname)
    assert not missing, f"Scripts missing from cinema_engine.js SPA allowlist (causes hard reloads!): {missing}"






