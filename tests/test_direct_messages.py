"""Direct Messages (DM) end-to-end contract tests: mutual-only default, policy toggle, film card sharing, moderation & Android-only push switch."""

from test_app import mock_tmdb
from test_cloud_sync import FakeCloud, MemorySessions, login

from app import create_app
from cloud_client import CloudError


class DmCloud(FakeCloud):
    def __init__(self, *, setup_missing=False):
        super().__init__()
        self.setup_missing = setup_missing
        self.dm_policy = "mutual"
        self.dm_push = True
        self.recipient_policy = "mutual"
        self.is_mutual = False
        self.messages = []
        self.hidden_peers = set()
        self.reports = []
        self.unread = 1

    def _guard(self):
        if self.setup_missing:
            raise CloudError("Missing 019_direct_messages.", "setup")

    def sharing_status(self, token):
        return {"is_public": False, "share_id": None, "revision": 0, "owner_settings": None}

    def write_showcase(self, token, payload):
        return {"status": "applied", "revision": 1, "is_public": False, "share_id": None}

    def public_profile(self, share_id):
        return self.public_profile_by_username("sinema_dostu")

    def public_profile_by_username(self, username):
        return {
            "found": True,
            "share_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            "username": username,
            "display_name": "Sinema Dostu",
            "avatar_id": "cat-sunshine",
            "country_code": "TR",
            "bio": "Sinema sever.",
            "films": [],
        }

    def dm_unread_count(self, token):
        self._guard()
        return {"unread_count": self.unread, "dm_policy": self.dm_policy, "dm_push": self.dm_push}

    def dm_can_message(self, token, username):
        self._guard()
        if self.recipient_policy == "off":
            return {"allowed": False, "reason": "dm_closed", "mutual": self.is_mutual, "recipient_policy": "off"}
        if self.recipient_policy == "mutual" and not self.is_mutual:
            return {"allowed": False, "reason": "dm_mutual_required", "mutual": False, "recipient_policy": "mutual"}
        return {"allowed": True, "reason": "", "mutual": self.is_mutual, "recipient_policy": self.recipient_policy}

    def dm_list_threads(self, token, *, limit=40):
        self._guard()
        threads = []
        if self.messages and "sinema_dostu" not in self.hidden_peers:
            last = self.messages[-1]
            threads.append(
                {
                    "id": "aaaaaaaa-1111-4111-8111-111111111111",
                    "peer": {"username": "sinema_dostu", "display_name": "Sinema Dostu", "avatar_id": "cat-sunshine"},
                    "last_excerpt": last["body"] or f"🎬 {last['movie_title']}",
                    "last_movie_tmdb_id": last["movie_tmdb_id"],
                    "last_sender_is_me": last["is_mine"],
                    "last_message_at": last["created_at"],
                    "unread": self.unread > 0,
                }
            )
        return {"unread_count": self.unread, "dm_policy": self.dm_policy, "dm_push": self.dm_push, "threads": threads}

    def dm_get_messages(self, token, username, *, after=None, limit=50):
        self._guard()
        self.unread = 0
        chk = self.dm_can_message(token, username)
        r_store = getattr(self, "reactions", {})
        msgs = []
        rmap = {}
        for m in self.messages:
            item = dict(m)
            em = r_store.get(item.get("id"), "")
            rx = [{"emoji": em, "count": 1, "mine": True}] if em else list(item.get("reactions") or [])
            item["reactions"] = rx
            if rx and item.get("id"):
                rmap[item["id"]] = rx
            msgs.append(item)
        return {
            "thread_id": "aaaaaaaa-1111-4111-8111-111111111111",
            "peer": {"username": username, "display_name": "Sinema Dostu", "avatar_id": "cat-sunshine"},
            "can_send": chk["allowed"],
            "reason": chk["reason"],
            "mutual": chk["mutual"],
            "recipient_policy": chk["recipient_policy"],
            "unread_count": 0,
            "messages": msgs,
            "reactions_map": rmap,
        }

    def dm_send_message(
        self, token, username, *, body="", movie_tmdb_id=None, movie_title="", movie_year=None, movie_poster_path=""
    ):
        self._guard()
        chk = self.dm_can_message(token, username)
        if not chk["allowed"]:
            raise CloudError(chk["reason"], "community")
        item = {
            "id": f"bbbbbbbb-1111-4111-8111-{len(self.messages) + 1:012d}",
            "is_mine": True,
            "body": body,
            "movie_tmdb_id": movie_tmdb_id,
            "movie_title": movie_title,
            "movie_year": movie_year,
            "movie_poster_path": movie_poster_path,
            "created_at": "2026-12-04T09:00:00+00:00",
        }
        self.messages.append(item)
        self.hidden_peers.discard(username)
        return {"thread_id": "aaaaaaaa-1111-4111-8111-111111111111", "message": item}

    def dm_mark_read(self, token, username):
        self._guard()
        self.unread = 0
        return {"ok": True, "unread_count": 0}

    def dm_hide_thread(self, token, username):
        self._guard()
        self.hidden_peers.add(username)
        self.unread = 0
        return {"hidden": True, "unread_count": 0}

    def dm_report_message(self, token, message_id, reason, details=""):
        self._guard()
        self.reports.append((message_id, reason, details))
        return {"reported": True}

    def dm_update_settings(self, token, *, dm_policy=None, dm_push=None):
        self._guard()
        if dm_policy is not None:
            self.dm_policy = dm_policy
        if dm_push is not None:
            self.dm_push = bool(dm_push)
        return {"dm_policy": self.dm_policy, "dm_push": self.dm_push}

    def dm_toggle_reaction(self, token, message_id, emoji="❤️"):
        self._guard()
        if not hasattr(self, "reactions"):
            self.reactions = {}
        cur = self.reactions.get(message_id, "")
        if not emoji or cur == emoji:
            self.reactions.pop(message_id, None)
            my_next = ""
        else:
            self.reactions[message_id] = emoji
            my_next = emoji
        rx = [{"emoji": my_next, "count": 1, "mine": True}] if my_next else []
        return {"message_id": message_id, "my_reaction": my_next, "reactions": rx}


def make_dm_app(tmp_path, cloud):
    app = create_app(
        {
            "TESTING": True,
            "SECRET_KEY": "synthetic-dm-test",
            "DATA_DIR": str(tmp_path),
            "DATABASE": str(tmp_path / "guest.db"),
            "BACKGROUND_METADATA": False,
            "UI_LANGUAGE_DETECTOR": lambda: "tr",
            "CLOUD_CLIENT": cloud,
            "CLOUD_ACCOUNTS_READY": True,
            "PUBLIC_PROFILES_READY": True,
            "CLOUD_SESSION_STORE": MemorySessions(),
        }
    )
    mock_tmdb(app)
    return app


def _csrf(client):
    client.get("/")
    with client.session_transaction() as sess:
        return sess["csrf_token"]


def test_direct_messages_mutual_policy_film_card_moderation_and_android_push_gate(tmp_path):
    cloud = DmCloud()
    app = make_dm_app(tmp_path, cloud)
    client = app.test_client()

    # Signed-out reads & writes fail closed
    token = _csrf(client)
    hdrs = {"X-CSRF-Token": token, "Accept": "application/json"}
    assert client.get("/api/dm/unread").get_json()["unread_count"] == 0
    assert client.get("/api/dm/threads").status_code == 401
    assert client.post("/api/dm/send", json={"username": "sinema_dostu", "body": "Selam"}, headers=hdrs).status_code == 401

    # Sign in and add The Matrix locally to test library enrichment + film picker search
    login(client)
    db = app.extensions["cloud"].current().db
    local_mid, _ = db.add_tmdb({"tmdb_id": 603, "title": "The Matrix", "year": 1999, "status": "Watched"})
    token = _csrf(client)
    hdrs = {"X-CSRF-Token": token, "Accept": "application/json"}

    # Messages page renders split chat, film modal, report modal, emoji popover
    page_html = client.get("/messages").get_data(as_text=True)
    assert 'data-dm-shell' in page_html
    assert 'id="dm-film-dialog"' in page_html
    assert 'closedby="any"' in page_html
    assert 'data-dm-emoji-popover' in page_html

    # Desktop hides Android DM phone push switches; Android shows all granular push switches
    desktop_settings = client.get("/settings").get_data(as_text=True)
    assert 'data-dm-settings' in desktop_settings
    assert 'data-notif-pref="like_in_app"' in desktop_settings
    assert 'data-notif-pref="thread_reply_in_app"' in desktop_settings
    assert 'data-dm-push-switch' not in desktop_settings
    assert 'data-notif-pref="like_push"' not in desktop_settings
    assert 'data-notif-pref="dm_reaction_push"' not in desktop_settings
    app.config["ANDROID_APP"] = True
    try:
        android_settings = client.get("/settings").get_data(as_text=True)
        assert 'data-dm-push-switch' in android_settings
        assert 'data-notif-pref="like_push"' in android_settings
        assert 'data-notif-pref="thread_reply_push"' in android_settings
        assert 'data-notif-pref="follow_push"' in android_settings
        assert 'data-notif-pref="dm_reaction_push"' in android_settings
    finally:
        app.config["ANDROID_APP"] = False

    # Mutual-only default rejects non-mutual peer with 403 dm_mutual_required
    denied = client.post("/api/dm/send", json={"username": "sinema_dostu", "body": "Selam 🎬"}, headers=hdrs)
    assert denied.status_code == 403
    assert denied.get_json()["error"] == "dm_mutual_required"

    # Once mutual, send text + emoji + film card (auto-enriched with local library link)
    cloud.is_mutual = True
    sent = client.post(
        "/api/dm/send",
        json={"username": "sinema_dostu", "body": "Bu akşam izle! 🔥🎬", "movie_tmdb_id": 603},
        headers=hdrs,
    )
    assert sent.status_code == 200
    msg = sent.get_json()["message"]
    assert msg["movie_tmdb_id"] == 603
    assert msg["movie_title"] == "The Matrix"
    assert msg["movie_in_library"] is True
    assert msg["movie_href"] == f"/movie/{local_mid}"

    # Film-only message (empty text) is allowed; completely empty message is rejected
    film_only = client.post(
        "/api/dm/send",
        json={"username": "sinema_dostu", "body": "", "movie_tmdb_id": 603},
        headers=hdrs,
    )
    assert film_only.status_code == 200
    assert client.post("/api/dm/send", json={"username": "sinema_dostu", "body": "   "}, headers=hdrs).status_code == 422

    # External links & red-line abuse are blocked
    link_res = client.post(
        "/api/dm/send",
        json={"username": "sinema_dostu", "body": "Şuraya tıkla https://spam.example"},
        headers=hdrs,
    )
    assert link_res.status_code == 422
    assert link_res.get_json()["error"] == "links_not_allowed"

    # Local film picker finds The Matrix from user's own library immediately
    search = client.get("/api/dm/film-search?q=Matrix").get_json()
    assert any(item["tmdb_id"] == 603 and item["in_library"] is True for item in search["items"])

    # Fetch messages clears unread count, settings updates dm_policy, report & hide work
    fetched = client.get("/api/dm/messages?username=sinema_dostu").get_json()
    assert len(fetched["messages"]) == 2
    assert fetched["unread_count"] == 0

    upd = client.post("/api/dm/settings", json={"dm_policy": "everyone", "dm_push": False}, headers=hdrs)
    assert upd.status_code == 200
    assert upd.get_json() == {"dm_policy": "everyone", "dm_push": False}
    assert client.post("/api/dm/settings", json={"dm_policy": "invalid"}, headers=hdrs).status_code == 422

    rep = client.post(
        "/api/dm/report",
        json={"message_id": msg["id"], "reason": "spam", "details": "Test"},
        headers=hdrs,
    )
    assert rep.status_code == 200
    assert len(cloud.reports) == 1

    # Instagram-style emoji reactions: double-tap ❤️, swap to 🔥, toggle off, reject unknown emoji
    rx1 = client.post("/api/dm/react", json={"message_id": msg["id"], "emoji": "❤️"}, headers=hdrs)
    assert rx1.status_code == 200
    assert rx1.get_json()["my_reaction"] == "❤️"
    rx2 = client.post("/api/dm/react", json={"message_id": msg["id"], "emoji": "🔥"}, headers=hdrs)
    assert rx2.status_code == 200
    assert rx2.get_json()["my_reaction"] == "🔥"
    rx3 = client.post("/api/dm/react", json={"message_id": msg["id"], "emoji": "🔥"}, headers=hdrs)
    assert rx3.status_code == 200
    assert rx3.get_json()["my_reaction"] == ""
    assert client.post("/api/dm/react", json={"message_id": msg["id"], "emoji": "💩"}, headers=hdrs).status_code == 422

    hid = client.post("/api/dm/hide", json={"username": "sinema_dostu"}, headers=hdrs)
    assert hid.status_code == 200
    assert client.get("/api/dm/threads").get_json()["threads"] == []


def test_direct_messages_degrade_gracefully_before_019_applied(tmp_path):
    cloud = DmCloud(setup_missing=True)
    app = make_dm_app(tmp_path, cloud)
    client = app.test_client()
    login(client)
    assert client.get("/api/dm/unread").get_json()["setup_required"] is True
    assert client.get("/api/dm/threads").get_json()["setup_required"] is True
    assert client.get("/api/dm/can-message?username=sinema_dostu").get_json()["setup_required"] is True
