"""Tests for community reviews, red-line content moderation, replies, likes, reports and blocks."""

from types import SimpleNamespace

from cloud_client import CloudError
from content_policy import check_review_text, review_text_allowed


def _csrf(client):
    html = client.get("/settings").data.decode("utf-8")
    marker = 'name="csrf-token" content="'
    start = html.index(marker) + len(marker)
    return html[start : html.index('"', start)]


def test_content_policy_allows_cinema_slang_and_historical_reviews():
    assert review_text_allowed("Filmdeki kötü karakter tam bir pislikti ama oyunculuk harikaydı.")
    assert review_text_allowed("Damn good thriller, the villain was a complete jerk.")
    assert review_text_allowed("Schindler's List filmindeki Yahudiler'in yaşadıkları çok etkileyiciydi.")
    assert review_text_allowed("Nazım Hikmet dizeleri gibi şiirsel bir sinematografi.")
    assert review_text_allowed("Koca bir şehirde kaybolan yalnız bir dedektif.")


def test_content_policy_blocks_red_lines_links_and_spam():
    assert check_review_text("Bedava film için https://scam.example.com")[1] == "links_not_allowed"
    assert check_review_text("Kanalıma gel t.me/testkanal")[1] == "links_not_allowed"
    assert check_review_text("zzzzzzzzzzzzzzzz")[1] == "spam_not_allowed"
    assert check_review_text("Heil Hitler en iyi")[1] == "moderation_blocked"
    assert check_review_text("o.r.o.s.p.u cocugu")[1] == "moderation_blocked"
    assert check_review_text("s1k3y1m bu filmi")[1] == "moderation_blocked"
    assert check_review_text("a m k ne biçim son")[1] == "moderation_blocked"
    assert check_review_text("a")[1] == "empty_review"
    assert check_review_text("x" * 1001, max_length=1000)[1] == "too_long"


def test_reviews_api_routes_moderation_replies_reports_and_blocks(app, client):
    cloud = app.extensions["cloud"]
    calls = []
    rev_id = "22222222-2222-4222-8222-222222222222"
    rep_id = "33333333-3333-4333-8333-333333333333"

    class FakeClient:
        def movie_reviews(self, tmdb_id, cursor=None, token=None):
            calls.append(("movie_reviews", tmdb_id, token))
            return {
                "reviews": [],
                "my_review": None,
                "ugc_accepted": False,
                "has_username": True,
                "next_cursor": None,
            }

        def review_feed(self, query="", cursor=None, token=None):
            calls.append(("review_feed", query, token))
            return {
                "rows": [],
                "ugc_accepted": True,
                "has_username": True,
                "next_cursor": None,
            }

        def upsert_movie_review(self, token, tmdb_id, body, **kwargs):
            calls.append(("upsert", tmdb_id, body, kwargs))
            return {"id": rev_id, "tmdb_id": tmdb_id, "kind": "review", "body": body, **kwargs}

        def create_feed_post(self, token, tmdb_id, body, **kwargs):
            calls.append(("feed_post", tmdb_id, body, kwargs))
            return {"id": rev_id, "tmdb_id": tmdb_id, "kind": "feed", "share_to_feed": True, "body": body, **kwargs}

        def delete_movie_review(self, token, review_id):
            calls.append(("delete", review_id))
            return {"deleted": True, "id": review_id}

        def create_review_reply(self, token, review_id, body, **kwargs):
            calls.append(("reply", review_id, body, kwargs))
            return {"id": rep_id, "review_id": review_id, "body": body, "can_delete": True, **kwargs}

        def delete_review_reply(self, token, reply_id):
            raise CloudError("forbidden", "community")

        def toggle_review_like(self, token, review_id):
            return {"liked": True, "like_count": 3}

        def report_community_content(self, token, target_type, target_id, reason, details=""):
            return {"reported": True, "auto_spoiler": reason == "unmarked_spoiler", "auto_hidden": False}

        def set_user_block(self, token, username, blocked=True):
            return {"username": username, "blocked": blocked}

        def list_blocked_users(self, token):
            return {"blocked": [{"username": "spammer", "display_name": "Spam", "avatar_id": "cat-luna"}]}

    cloud.client = FakeClient()
    cloud.ready = True
    cloud.public_ready = True
    # Signed-out guest read works; write requires sign-in
    r = client.get("/api/reviews/movie?tmdb_id=27205")
    assert r.status_code == 200 and r.json["has_username"] is True
    token = _csrf(client)
    unauth = client.post(
        "/api/reviews/upsert",
        json={"tmdb_id": 27205, "body": "Great film!", "accept_ugc": True},
        headers={"X-CSRF-Token": token},
    )
    assert unauth.status_code == 401

    # Simulate signed-in session
    orig_current = cloud.current
    orig_token = cloud.token
    cloud.current = lambda: SimpleNamespace(**{**vars(orig_current()), "owner": "11111111-1111-4111-8111-111111111111"})
    cloud.token = lambda owner: "fake-jwt"
    try:
        # Moderation rejects external links BEFORE hitting FakeClient
        bad = client.post(
            "/api/reviews/upsert",
            json={"tmdb_id": 27205, "body": "Visit https://spam.com for free movies"},
            headers={"X-CSRF-Token": token},
        )
        assert bad.status_code == 422 and bad.json["error"] == "links_not_allowed"

        # Valid review with rating & spoiler, share_to_feed defaults False
        ok = client.post(
            "/api/reviews/upsert",
            json={
                "tmdb_id": 27205,
                "body": "Kötü karakter tam bir pislikti ama finali mükemmeldi.",
                "is_spoiler": True,
                "rating": 9,
                "share_to_feed": False,
                "accept_ugc": True,
            },
            headers={"X-CSRF-Token": token},
        )
        assert ok.status_code == 200
        assert ok.json["rating"] == 9 and ok.json["is_spoiler"] is True

        # Feed-only post goes to /api/reviews/feed-post (separate from movie detail reviews)
        fp = client.post(
            "/api/reviews/feed-post",
            json={
                "tmdb_id": 27205,
                "body": "Bu gece tekrar izledim, hâlâ şahane.",
                "is_spoiler": False,
                "rating": 10,
                "accept_ugc": True,
            },
            headers={"X-CSRF-Token": token},
        )
        assert fp.status_code == 200
        assert fp.json["kind"] == "feed" and fp.json["share_to_feed"] is True

        # Reply with origin='detail'
        rep = client.post(
            "/api/reviews/reply",
            json={"review_id": rev_id, "body": "Bence de çok iyiydi!", "origin": "detail", "accept_ugc": True},
            headers={"X-CSRF-Token": token},
        )
        assert rep.status_code == 200 and rep.json["origin"] == "detail"

        # Forbidden reply delete returns 403 'forbidden'
        del_rep = client.post(
            "/api/reviews/reply-delete",
            json={"reply_id": rep_id},
            headers={"X-CSRF-Token": token},
        )
        assert del_rep.status_code == 403 and del_rep.json["error"] == "forbidden"

        # Like, report (unmarked_spoiler -> auto_spoiler), block & list blocks
        lk = client.post("/api/reviews/like", json={"review_id": rev_id}, headers={"X-CSRF-Token": token})
        assert lk.status_code == 200 and lk.json == {"liked": True, "like_count": 3}

        rpt = client.post(
            "/api/reviews/report",
            json={"target_type": "review", "target_id": rev_id, "reason": "unmarked_spoiler"},
            headers={"X-CSRF-Token": token},
        )
        assert rpt.status_code == 200 and rpt.json["auto_spoiler"] is True

        blk = client.post(
            "/api/blocks/set",
            json={"username": "spammer", "blocked": True},
            headers={"X-CSRF-Token": token},
        )
        assert blk.status_code == 200 and blk.json == {"username": "spammer", "blocked": True}

        blks = client.get("/api/blocks")
        assert blks.status_code == 200 and blks.json["blocked"][0]["username"] == "spammer"

        # Top-level /feed section and legacy /social?view=feed both render cleanly
        top_feed = client.get("/feed")
        assert top_feed.status_code == 200
        assert b"data-social-feed" in top_feed.data
        assert b'href="/feed" aria-current="page"' in top_feed.data
        assert b'data-feed-base="/feed"' in top_feed.data
        social_feed = client.get("/social?view=feed")
        assert social_feed.status_code == 200 and b"data-social-feed" in social_feed.data

        # Film picker: empty query returns recent local library films; search query hits TMDB & attaches library rating
        library = orig_current()
        library.db.add_tmdb(
            {
                "tmdb_id": 27205,
                "title": "Inception",
                "year": 2010,
                "status": "Watched",
                "rating": 9,
                "watched_date": "2026-11-30",
            }
        )
        recent = client.get("/api/reviews/film-picker")
        assert recent.status_code == 200
        assert any(item["tmdb_id"] == 27205 and item["rating"] == 9 for item in recent.json["items"])

        orig_get = library.catalog.tmdb.get
        library.catalog.tmdb.get = lambda path, **params: {
            "results": [
                {
                    "id": 27205,
                    "title": "Inception",
                    "original_title": "Inception",
                    "original_language": "en",
                    "release_date": "2010-07-16",
                    "poster_path": "/inception.jpg",
                    "adult": False,
                },
                {
                    "id": 424785,
                    "title": "The Mountain II",
                    "original_title": "Dağ II",
                    "original_language": "tr",
                    "release_date": "2016-11-04",
                    "poster_path": "/dag2.jpg",
                    "adult": False,
                },
            ]
        }
        try:
            searched = client.get("/api/reviews/film-picker?q=inception")
            assert searched.status_code == 200
            items = searched.json["items"]
            assert items[0]["tmdb_id"] == 27205 and items[0]["rating"] == 9
            assert items[0]["poster_url"].endswith("/inception.jpg")
            assert items[1]["title"] == "Dağ II" and items[1]["rating"] is None
        finally:
            library.catalog.tmdb.get = orig_get
    finally:
        cloud.current = orig_current
        cloud.token = orig_token


def test_twitter_style_feed_optional_film_tags_trends_and_gifs(app, client):
    cloud = app.extensions["cloud"]
    calls = []
    rev_id = "44444444-4444-4444-8444-444444444444"
    valid_gif = "https://media2.giphy.com/media/abc123XYZ/200w.webp"

    class FeedFakeClient:
        def review_feed(self, query="", cursor=None, tag="", tmdb_id=None, token=None):
            calls.append(("review_feed", query, tag, tmdb_id))
            return {
                "rows": [
                    {
                        "id": rev_id,
                        "tmdb_id": None,
                        "kind": "feed",
                        "body": "Bugün ne izlesem? 🍿 #öneri",
                        "tags": ["öneri"],
                        "gif_url": valid_gif,
                        "username": "cinephile",
                        "display_name": "Cine",
                        "avatar_id": "cat-luna",
                        "replies": [],
                    }
                ],
                "ugc_accepted": True,
                "has_username": True,
                "next_cursor": None,
                "active_tag": tag or None,
                "active_tmdb_id": tmdb_id,
            }

        def feed_trends(self, token=None):
            calls.append(("feed_trends", token))
            return {
                "tags": [{"tag": "öneri", "count": 7}, {"tag": "empty_tag", "count": 0}],
                "movies": [{"tmdb_id": 27205, "post_count": 4}],
                "window_days": 7,
            }

        def create_feed_post(self, token, tmdb_id, body, **kwargs):
            calls.append(("create_feed_post", tmdb_id, body, kwargs))
            return {
                "id": rev_id,
                "tmdb_id": tmdb_id,
                "kind": "feed",
                "body": body,
                "gif_url": kwargs.get("gif_url"),
                "share_to_feed": True,
            }

    cloud.client = FeedFakeClient()
    cloud.ready = True
    cloud.public_ready = True
    token = _csrf(client)

    orig_current = cloud.current
    orig_token = cloud.token
    library = orig_current()
    library.db.add_tmdb(
        {
            "tmdb_id": 27205,
            "title": "Inception",
            "year": 2010,
            "status": "Watched",
            "rating": 9,
        }
    )
    cloud.current = lambda: SimpleNamespace(**{**vars(library), "owner": "11111111-1111-4111-8111-111111111111"})
    cloud.token = lambda owner: "fake-jwt"
    try:
        # Film-less post with emojis, #hashtag and verified GIPHY URL succeeds
        ok = client.post(
            "/api/reviews/feed-post",
            json={
                "tmdb_id": None,
                "body": "Bugün ne izlesem? Gerilim önerisi lazım 🍿 #öneri",
                "gif_url": valid_gif,
                "rating": 9,  # ignored when tmdb_id is None
                "accept_ugc": True,
            },
            headers={"X-CSRF-Token": token},
        )
        assert ok.status_code == 200
        assert ok.json["tmdb_id"] is None
        assert ok.json["gif_url"] == valid_gif
        assert calls[-1][1] is None and calls[-1][3]["rating"] is None

        # Non-GIPHY or spoofed GIF URLs are rejected with 422 invalid_gif
        for bad_gif in (
            "https://evil.example.com/payload.gif",
            "https://media.giphy.com.evil.com/media/abc/200.gif",
            "javascript:alert(1)",
        ):
            bad = client.post(
                "/api/reviews/feed-post",
                json={"body": "Harika sahne #izledim", "gif_url": bad_gif, "accept_ugc": True},
                headers={"X-CSRF-Token": token},
            )
            assert bad.status_code == 422 and bad.json["error"] == "invalid_gif"

        # Filtered feed by #tag and by tmdb_id (handles film-less rows without crashing movie enrichment)
        by_tag = client.get("/api/reviews/feed?tag=%C3%96neri")
        assert by_tag.status_code == 200
        assert by_tag.json["rows"][0]["movie"] is None
        assert by_tag.json["rows"][0]["gif_url"] == valid_gif
        assert ("review_feed", "", "öneri", None) in calls

        by_movie = client.get("/api/reviews/feed?tmdb_id=27205")
        assert by_movie.status_code == 200
        assert by_movie.json["active_movie"]["tmdb_id"] == 27205
        assert ("review_feed", "", "", 27205) in calls

        # Trends endpoint enriches top discussed movies & preserves real non-zero tag counts
        trends = client.get("/api/reviews/trends")
        assert trends.status_code == 200
        assert trends.json["tags"] == [{"tag": "öneri", "count": 7, "post_count": 7}]
        assert trends.json["movies"][0]["tmdb_id"] == 27205
        assert trends.json["movies"][0]["post_count"] == 4

        # Deep-link /feed?tag=öneri&tmdb_id=27205 renders mount data attributes
        page = client.get("/feed?tag=%C3%B6neri&tmdb_id=27205")
        assert page.status_code == 200
        assert b'data-feed-movie="27205"' in page.data

        # Unconfigured GIF search in test mode returns clean configured=False
        gif_res = client.get("/api/gif/search?q=popcorn&lang=tr")
        assert gif_res.status_code == 200
        assert gif_res.json == {"configured": False, "items": []}
    finally:
        cloud.current = orig_current
        cloud.token = orig_token


def test_review_translate_proxy_validation_and_cache(tmp_path, monkeypatch):
    import json as _json
    from app import create_app
    import review_routes

    app = create_app({"DATA_DIR": tmp_path, "TESTING": True})
    client = app.test_client()
    client.get("/")
    with client.session_transaction() as sess:
        token = sess["csrf_token"]

    # Rejects empty text and unsupported target languages
    assert client.post(
        "/api/reviews/translate",
        json={"text": " ", "target": "tr"},
        headers={"X-CSRF-Token": token},
    ).status_code == 400
    assert client.post(
        "/api/reviews/translate",
        json={"text": "Hello cinema!", "target": "zz"},
        headers={"X-CSRF-Token": token},
    ).status_code == 400

    upstream_calls = []

    class _FakeResp:
        def __init__(self, payload):
            self._buf = _json.dumps(payload).encode("utf-8")

        def read(self):
            return self._buf

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    def fake_urlopen(req, timeout=10):
        upstream_calls.append((req.full_url, req.get_header("X-myshelf-client")))
        body = _json.loads(req.data.decode("utf-8"))
        return _FakeResp(
            {
                "translated": f"TR:{body['text']}",
                "target": body["target"],
                "provider": "gemini",
                "same": False,
                "cached": False,
            }
        )

    monkeypatch.setattr(review_routes, "urlopen", fake_urlopen)

    first = client.post(
        "/api/reviews/translate",
        json={"text": "This ending blew my mind!", "target": "tr"},
        headers={"X-CSRF-Token": token},
    )
    assert first.status_code == 200
    assert first.json["translated"] == "TR:This ending blew my mind!"
    assert first.json["cached"] is False
    assert len(upstream_calls) == 1
    assert upstream_calls[0][1] == "native-v1"

    # Second identical call hits local cache without calling upstream again
    second = client.post(
        "/api/reviews/translate",
        json={"text": "This ending blew my mind!", "target": "tr"},
        headers={"X-CSRF-Token": token},
    )
    assert second.status_code == 200
    assert second.json["translated"] == "TR:This ending blew my mind!"
    assert second.json["cached"] is True
    assert len(upstream_calls) == 1


def test_first_post_onboarding_pending_flag_and_ack(app, client, monkeypatch):
    cloud = app.extensions["cloud"]
    orig_status = cloud.status

    def fake_signed_in_status():
        st = dict(orig_status())
        st["signed_in"] = True
        st["owner"] = "user-new-1"
        st["username"] = {"username": "newcinephile", "ready": True}
        st["sharing"] = {"is_public": False, "ready": True, "checked": True}
        return st

    monkeypatch.setattr(cloud, "status", fake_signed_in_status)
    with client.session_transaction() as sess:
        sess["first_post_pending"] = True

    # Suppressed on /starter so user picks initial films first
    starter_html = client.get("/starter").get_data(as_text=True)
    assert 'data-first-post-pending="0"' in starter_html

    # Active on home library once signed in and off /starter
    home_html = client.get("/").get_data(as_text=True)
    assert 'data-first-post-pending="1"' in home_html
    assert 'data-account-owner="user-new-1"' in home_html
    assert 'data-username="newcinephile"' in home_html

    # Ack endpoint clears the server session flag cleanly
    with client.session_transaction() as sess:
        token = sess["csrf_token"]
    ack = client.post("/api/account/first-post-ack", json={}, headers={"X-CSRF-Token": token})
    assert ack.status_code == 200 and ack.json["ok"] is True

    after_html = client.get("/").get_data(as_text=True)
    assert 'data-first-post-pending="0"' in after_html


def test_flask_gif_failover_giphy_to_klipy_and_url_validation(tmp_path, monkeypatch):
    import io
    import json as _json
    from urllib.error import HTTPError
    from app import create_app
    import review_routes

    klipy_url = "https://static.klipy.com/ii/aa587cf6550f7817f1dd39d7da53f3d5/49/b5/4MezVinucChM0.webp"
    assert review_routes._validate_gif_url(klipy_url) == klipy_url
    try:
        review_routes._validate_gif_url("https://static.klipy.com.evil.com/a.webp")
        assert False, "spoofed klipy host must be rejected"
    except ValueError as err:
        assert str(err) == "invalid_gif"

    monkeypatch.setenv("GIPHY_API_KEY", "giphy-exhausted")
    monkeypatch.setenv("KLIPY_API_KEY", "klipy-demo")
    seen = []

    class _Resp:
        def __init__(self, obj):
            self._raw = _json.dumps(obj).encode("utf-8")

        def read(self, *_a):
            return self._raw

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def fake_urlopen(req, timeout=6):
        url = req.full_url
        seen.append(url)
        if url.startswith("https://api.giphy.com/"):
            raise HTTPError(url, 429, "Too Many Requests", {}, io.BytesIO(b"{}"))
        if url.startswith("https://api.klipy.com/api/v1/klipy-demo/gifs/search"):
            assert "content_filter=medium" in url
            return _Resp(
                {
                    "result": True,
                    "data": {
                        "data": [
                            {"type": "ad", "id": "skip-ad"},
                            {
                                "type": "gif",
                                "id": 42,
                                "title": "Clapping",
                                "file": {"md": {"webp": {"url": klipy_url, "width": 320, "height": 180}}},
                            },
                        ]
                    },
                }
            )
        raise AssertionError(f"unexpected URL: {url}")

    monkeypatch.setattr(review_routes, "urlopen", fake_urlopen)
    app = create_app({"DATA_DIR": tmp_path, "TESTING": True})
    client = app.test_client()
    resp = client.get("/api/gif/search?q=clapping&lang=tr")
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["configured"] is True
    assert body["provider"] == "klipy"
    assert len(body["items"]) == 1
    assert body["items"][0]["url"] == klipy_url
    assert body["items"][0]["provider"] == "klipy"
    assert len(seen) == 2


def test_flask_self_service_account_deletion_freeze_and_cancel(app, client, monkeypatch):
    cloud = app.extensions["cloud"]
    orig_status = cloud.status
    orig_current = cloud.current
    state = {"signed_in": True, "scheduled": False, "scheduled_for": None, "calls": []}

    def fake_current():
        from types import SimpleNamespace
        lib = orig_current()
        return SimpleNamespace(**{**vars(lib), "owner": "user-del-1" if state["signed_in"] else None})

    def fake_status():
        st = dict(orig_status())
        st["signed_in"] = state["signed_in"]
        st["owner"] = "user-del-1" if state["signed_in"] else None
        st["email"] = "user@example.com" if state["signed_in"] else ""
        st["username"] = {"username": "deluser", "ready": True}
        return st

    def fake_auth_call(owner, fn, *args, **kwargs):
        return fn("fake-token", *args, **kwargs)

    class _FakeClient:
        def account_deletion_status(self, token):
            return {
                "scheduled": state["scheduled"],
                "requested_at": "2026-12-06T12:00:00Z" if state["scheduled"] else None,
                "scheduled_for": state["scheduled_for"],
                "days_remaining": 30 if state["scheduled"] else 0,
            }

        def request_account_deletion(self, token, reason=""):
            state["calls"].append(("request", reason))
            state["scheduled"] = True
            state["scheduled_for"] = "2027-01-05T12:00:00Z"
            return {"scheduled": True, "scheduled_for": state["scheduled_for"], "days_remaining": 30}

        def cancel_account_deletion(self, token):
            state["calls"].append(("cancel",))
            state["scheduled"] = False
            state["scheduled_for"] = None
            return {"scheduled": False, "restored": True}

    def fake_sign_out():
        state["signed_in"] = False

    monkeypatch.setattr(cloud, "status", fake_status)
    monkeypatch.setattr(cloud, "client", _FakeClient())
    monkeypatch.setattr(cloud, "authenticated_call", fake_auth_call)
    monkeypatch.setattr(cloud, "sign_out", fake_sign_out)
    monkeypatch.setattr(cloud, "current", fake_current)
    monkeypatch.setattr(cloud, "ready", True)

    # Delete page renders self-service form + studioakcan@gmail.com manual email fallback
    page = client.get("/account/delete")
    assert page.status_code == 200
    html = page.get_data(as_text=True)
    assert "studioakcan@gmail.com" in html
    assert 'action="/account/delete/request"' in html

    with client.session_transaction() as sess:
        csrf = sess["csrf_token"]

    # Missing checkbox confirmation does NOT freeze account
    no_confirm = client.post("/account/delete/request", data={"csrf_token": csrf, "reason": "test"})
    assert no_confirm.status_code == 303
    assert state["scheduled"] is False

    # Confirmed deletion freezes immediately, signs out, and shows 30-day date
    ok = client.post("/account/delete/request", data={"csrf_token": csrf, "confirm": "1", "reason": "taking a break"})
    assert ok.status_code == 303
    assert state["scheduled"] is True
    assert state["signed_in"] is False
    assert ("request", "taking a break") in state["calls"]

    after_html = client.get("/account/delete").get_data(as_text=True)
    assert "2027-01-05" in after_html

    # Signing back in within 30 days allows 1-click cancel & restore
    state["signed_in"] = True
    rec_html = client.get("/account/delete").get_data(as_text=True)
    assert 'action="/account/delete/cancel"' in rec_html
    with client.session_transaction() as sess:
        csrf2 = sess["csrf_token"]
    cancel = client.post("/account/delete/cancel", data={"csrf_token": csrf2})
    assert cancel.status_code == 303
    assert state["scheduled"] is False
    assert ("cancel",) in state["calls"]


def test_founder_community_limits_allow_long_devlogs_while_normal_users_stay_capped(app, client):
    cloud = app.extensions["cloud"]
    state = {"is_founder": False}
    rev_id = "22222222-2222-4222-8222-222222222222"

    class FakeClient:
        def community_limits(self, token):
            if state["is_founder"]:
                return {
                    "is_founder": True,
                    "feed_max_length": 20000,
                    "review_max_length": 20000,
                    "reply_max_length": 10000,
                }
            return {
                "is_founder": False,
                "feed_max_length": 600,
                "review_max_length": 1000,
                "reply_max_length": 500,
            }

        def review_feed(self, query="", cursor=None, tag="", tmdb_id=None, token=None):
            return {"rows": [], "ugc_accepted": True, "has_username": True, "next_cursor": None}

        def create_feed_post(self, token, tmdb_id, body, **kwargs):
            return {"id": rev_id, "kind": "feed", "body": body}

        def upsert_movie_review(self, token, tmdb_id, body, **kwargs):
            return {"id": rev_id, "tmdb_id": tmdb_id, "kind": "review", "body": body}

        def create_review_reply(self, token, review_id, body, **kwargs):
            return {"id": "33333333-3333-4333-8333-333333333333", "review_id": review_id, "body": body}

    cloud.client = FakeClient()
    cloud.ready = True
    cloud.public_ready = True
    token = _csrf(client)
    orig_current = cloud.current
    orig_token = cloud.token
    cloud.current = lambda: SimpleNamespace(
        **{**vars(orig_current()), "owner": "11111111-1111-4111-8111-111111111111"}
    )
    cloud.token = lambda owner: "fake-jwt"
    long_devlog = "Geliştirici Günlüğü: " * 120
    long_reply = "Detaylı yanıt metni. " * 60
    try:
        # Normal user: capped at 600/1000/500
        feed_meta = client.get("/api/reviews/feed").json
        assert feed_meta["community_limits"]["is_founder"] is False
        assert feed_meta["community_limits"]["feed_max_length"] == 600

        r_norm = client.post(
            "/api/reviews/feed-post",
            json={"body": long_devlog, "accept_ugc": True},
            headers={"X-CSRF-Token": token},
        )
        assert r_norm.status_code == 422 and r_norm.json["error"] == "too_long"

        # Founder user: unlocked up to 20,000 / 20,000 / 10,000
        state["is_founder"] = True
        founder_meta = client.get("/api/reviews/feed").json
        assert founder_meta["community_limits"]["is_founder"] is True
        assert founder_meta["community_limits"]["feed_max_length"] == 20000

        r_feed = client.post(
            "/api/reviews/feed-post",
            json={"body": long_devlog, "accept_ugc": True},
            headers={"X-CSRF-Token": token},
        )
        assert r_feed.status_code == 200 and len(r_feed.json["body"]) == len(long_devlog.strip())

        r_rev = client.post(
            "/api/reviews/upsert",
            json={"tmdb_id": 27205, "body": long_devlog, "accept_ugc": True},
            headers={"X-CSRF-Token": token},
        )
        assert r_rev.status_code == 200

        r_rep = client.post(
            "/api/reviews/reply",
            json={"review_id": rev_id, "body": long_reply, "origin": "feed", "accept_ugc": True},
            headers={"X-CSRF-Token": token},
        )
        assert r_rep.status_code == 200
    finally:
        cloud.current = orig_current
        cloud.token = orig_token




