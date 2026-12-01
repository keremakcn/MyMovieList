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
