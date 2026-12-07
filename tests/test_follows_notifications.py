"""Follow system, per-user 3-level notification bell, profile lists, notifications & push tokens."""

from test_app import mock_tmdb
from test_cloud_sync import FakeCloud, MemorySessions, login

from app import create_app
from cloud_client import CloudError


class FollowCloud(FakeCloud):
    def __init__(self, *, setup_missing=False):
        super().__init__()
        self.setup_missing = setup_missing
        self.follows = {}  # (owner, target_username) -> notify_level
        self.followers = [
            {
                "username": "sinema_dostu",
                "display_name": "Sinema Dostu",
                "avatar_id": "cat-sunshine",
                "country_code": "TR",
                "notify_level": "off",
                "i_follow": False,
                "follows_me": True,
                "is_public": True,
                "created_at": "2026-12-03T18:00:00+00:00",
            }
        ]
        self.prefs = {"reply_push": True, "reply_in_app": True, "follow_in_app": True}
        self.tokens = []
        self.notifications = [
            {
                "id": "11111111-1111-4111-8111-111111111111",
                "kind": "reply",
                "actor": {"username": "sinema_dostu", "display_name": "Sinema Dostu", "avatar_id": "cat-sunshine"},
                "target_review_id": "22222222-2222-4222-8222-222222222222",
                "target_reply_id": "33333333-3333-4333-8333-333333333333",
                "target_tmdb_id": 603,
                "excerpt": "Harika bir tespit, ben de aynı sahneye bayıldım!",
                "send_push": True,
                "read": False,
                "read_at": None,
                "created_at": "2026-12-03T20:00:00+00:00",
            },
            {
                "id": "44444444-4444-4444-8444-444444444444",
                "kind": "follow",
                "actor": {"username": "sinema_dostu", "display_name": "Sinema Dostu", "avatar_id": "cat-sunshine"},
                "target_review_id": None,
                "target_reply_id": None,
                "target_tmdb_id": None,
                "excerpt": "",
                "send_push": False,
                "read": False,
                "read_at": None,
                "created_at": "2026-12-03T19:00:00+00:00",
            },
        ]

    def _guard(self):
        if self.setup_missing:
            raise CloudError("Missing 018_follows_and_notifications.", "setup")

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
            "bio": "Sinema tutkunu.",
            "films": [],
        }

    def follow_status(self, username, token=None):
        self._guard()
        owner = token[7:] if token else None
        lvl = self.follows.get((owner, username)) if owner else None
        return {
            "username": username,
            "following": lvl is not None,
            "notify_level": lvl or "in_app",
            "follower_count": 3 + (1 if lvl is not None else 0),
            "following_count": 5,
            "can_follow": bool(owner),
            "is_self": False,
            "blocked": False,
        }

    def set_follow(self, token, username, *, following=True, notify_level=None):
        self._guard()
        owner = token[7:]
        if following:
            eff = notify_level or self.follows.get((owner, username)) or "in_app"
            self.follows[(owner, username)] = eff
        else:
            self.follows.pop((owner, username), None)
            eff = "off"
        return {
            "username": username,
            "following": bool(following),
            "notify_level": eff,
            "follower_count": 3 + (1 if following else 0),
            "following_count": 5,
        }

    def my_follow_lists(self, token, *, tab="following", limit=60, offset=0):
        self._guard()
        owner = token[7:]
        following_rows = [
            {
                "username": u,
                "display_name": u.title(),
                "avatar_id": "cat-sunshine",
                "country_code": "TR",
                "notify_level": lvl,
                "i_follow": True,
                "follows_me": True,
                "is_public": True,
                "created_at": "2026-12-03T20:00:00+00:00",
            }
            for (o, u), lvl in self.follows.items()
            if o == owner
        ]
        return {
            "tab": tab,
            "follower_count": len(self.followers),
            "following_count": len(following_rows),
            "rows": self.followers if tab == "followers" else following_rows,
        }

    def unread_notification_count(self, token):
        self._guard()
        return {"unread_count": sum(1 for n in self.notifications if not n["read"])}

    def list_notifications(self, token, *, limit=30, unread_only=False):
        self._guard()
        items = [n for n in self.notifications if not unread_only or not n["read"]]
        return {
            "unread_count": sum(1 for n in self.notifications if not n["read"]),
            "prefs": dict(self.prefs),
            "items": items[:limit],
        }

    def mark_notifications_read(self, token, ids=None):
        self._guard()
        id_set = set(ids) if ids else None
        for n in self.notifications:
            if id_set is None or n["id"] in id_set:
                n["read"] = True
        return {"ok": True, "unread_count": sum(1 for n in self.notifications if not n["read"])}

    def update_notification_prefs(self, token, **kwargs):
        self._guard()
        for k, v in kwargs.items():
            if v is not None:
                self.prefs[k] = bool(v)
        return dict(self.prefs)

    def register_push_token(self, token, device_token, *, platform="android", locale="tr"):
        self._guard()
        self.tokens.append((device_token, platform, locale))
        return {"registered": True, "platform": platform}

    def unregister_push_token(self, token, device_token):
        self._guard()
        self.tokens = [t for t in self.tokens if t[0] != device_token]
        return {"unregistered": True}


def make_follow_app(tmp_path, cloud):
    app = create_app(
        {
            "TESTING": True,
            "SECRET_KEY": "synthetic-follow-test",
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


def test_follow_3_level_bell_profile_lists_and_notifications_end_to_end(tmp_path):
    cloud = FollowCloud()
    app = make_follow_app(tmp_path, cloud)
    client = app.test_client()

    # Signed-out writes are rejected with 401
    token = _csrf(client)
    hdrs = {"X-CSRF-Token": token, "Accept": "application/json"}
    assert client.post("/api/follows/set", json={"username": "sinema_dostu", "following": True}, headers=hdrs).status_code == 401
    assert client.get("/api/notifications/unread").get_json() == {"unread_count": 0}

    # Sign in and add The Matrix (tmdb:603) locally to verify local movie route enrichment
    login(client)
    db = app.extensions["cloud"].current().db
    local_mid, _ = db.add_tmdb({"tmdb_id": 603, "title": "The Matrix", "status": "Watched"})
    token = _csrf(client)
    hdrs = {"X-CSRF-Token": token, "Accept": "application/json"}

    # Desktop (non-Android) hides phone push controls and shows only in-app bell controls
    pub_html = client.get("/profiles/u/sinema_dostu").get_data(as_text=True)
    assert 'data-profile-follow' in pub_html
    assert 'data-bell-choice="push"' not in pub_html
    assert 'data-bell-choice="in_app"' in pub_html
    assert 'data-bell-choice="off"' in pub_html

    # Own profile renders Takip tab + Takip Ettiklerim / Takipçilerim ARIA tabs + topbar bell (no phone quick toggle)
    own_html = client.get("/account?view=follows").get_data(as_text=True)
    assert 'id="follows-tab-following"' in own_html
    assert 'id="follows-tab-followers"' in own_html
    assert 'data-notif-bell' in own_html
    assert 'data-notif-quick-reply-push' not in own_html

    # Settings page renders in-app Notifications switches on desktop without phone push switch
    settings_html = client.get("/settings").get_data(as_text=True)
    assert 'id="settings-notifications"' in settings_html
    assert 'data-notif-pref="reply_in_app"' in settings_html
    assert 'data-notif-pref="follow_in_app"' in settings_html
    assert 'data-notif-pref="reply_push"' not in settings_html

    # Android host renders all 3 bell choices + phone push controls
    app.config["ANDROID_APP"] = True
    try:
        android_pub = client.get("/profiles/u/sinema_dostu").get_data(as_text=True)
        assert 'data-bell-choice="push"' in android_pub
        assert 'data-notif-quick-reply-push' in android_pub
        android_settings = client.get("/settings").get_data(as_text=True)
        assert 'data-notif-pref="reply_push"' in android_settings
        assert 'data-android-push-row' in android_settings
    finally:
        app.config["ANDROID_APP"] = False

    # Follow with default in_app, upgrade to push, switch to off, then reject invalid level
    r1 = client.post("/api/follows/set", json={"username": "sinema_dostu", "following": True}, headers=hdrs)
    assert r1.status_code == 200
    assert r1.get_json()["following"] is True
    assert r1.get_json()["notify_level"] == "in_app"

    r2 = client.post("/api/follows/set", json={"username": "sinema_dostu", "following": True, "notify_level": "push"}, headers=hdrs)
    assert r2.status_code == 200
    assert r2.get_json()["notify_level"] == "push"

    r3 = client.post("/api/follows/set", json={"username": "sinema_dostu", "following": True, "notify_level": "off"}, headers=hdrs)
    assert r3.status_code == 200
    assert r3.get_json()["notify_level"] == "off"

    r_bad = client.post("/api/follows/set", json={"username": "sinema_dostu", "following": True, "notify_level": "loud"}, headers=hdrs)
    assert r_bad.status_code == 422

    # Own follow lists reflect following & followers
    mine_ing = client.get("/api/follows/mine?tab=following").get_json()
    assert mine_ing["following_count"] == 1
    assert mine_ing["rows"][0]["username"] == "sinema_dostu"
    assert mine_ing["rows"][0]["notify_level"] == "off"
    mine_ers = client.get("/api/follows/mine?tab=followers").get_json()
    assert mine_ers["follower_count"] == 1

    # Notifications list enriches reply route to local movie page & follow route to profile
    assert client.get("/api/notifications/unread").get_json()["unread_count"] == 2
    notifs = client.get("/api/notifications").get_json()
    assert notifs["unread_count"] == 2
    assert notifs["items"][0]["route"] == f"/movie/{local_mid}"
    assert notifs["items"][1]["route"] == "/profiles/u/sinema_dostu"

    # Mark single notification read, then mark all read
    r_read1 = client.post(
        "/api/notifications/read",
        json={"ids": ["11111111-1111-4111-8111-111111111111"]},
        headers=hdrs,
    )
    assert r_read1.status_code == 200
    assert r_read1.get_json()["unread_count"] == 1

    r_read_all = client.post("/api/notifications/read", json={}, headers=hdrs)
    assert r_read_all.status_code == 200
    assert r_read_all.get_json()["unread_count"] == 0

    # Notification preferences toggle & FCM token register/unregister
    r_prefs = client.post(
        "/api/notifications/prefs",
        json={"reply_push": False, "reply_in_app": True, "follow_in_app": True},
        headers=hdrs,
    )
    assert r_prefs.status_code == 200
    assert r_prefs.get_json()["reply_push"] is False

    tok = "fcm_test_token_1234567890abcdef"
    assert client.post("/api/push/register", json={"token": "short"}, headers=hdrs).status_code == 422
    r_reg = client.post("/api/push/register", json={"token": tok, "platform": "android", "locale": "tr"}, headers=hdrs)
    assert r_reg.status_code == 200 and r_reg.get_json()["registered"] is True
    assert cloud.tokens == [(tok, "android", "tr")]
    assert client.post("/api/push/unregister", json={"token": tok}, headers=hdrs).status_code == 200
    assert cloud.tokens == []


def test_follows_and_notifications_degrade_gracefully_before_018_applied(tmp_path):
    cloud = FollowCloud(setup_missing=True)
    app = make_follow_app(tmp_path, cloud)
    client = app.test_client()
    login(client)

    st = client.get("/api/follows/status?username=sinema_dostu")
    assert st.status_code == 200 and st.get_json()["setup_required"] is True

    mine = client.get("/api/follows/mine?tab=following")
    assert mine.status_code == 200 and mine.get_json()["setup_required"] is True

    unread = client.get("/api/notifications/unread")
    assert unread.status_code == 200 and unread.get_json()["unread_count"] == 0

    notifs = client.get("/api/notifications")
    assert notifs.status_code == 200 and notifs.get_json()["setup_required"] is True
