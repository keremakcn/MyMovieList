"""Small Supabase adapter; only a publishable key ships with the application."""

import json
import re
import time
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID

from account_profile import remote_profile, validate_profile
from version import APP_VERSION

CLIENT_USER_AGENT = f"MyMovieList/{APP_VERSION}"
from account_username import normalize_username, validate_username_status
from profile_sharing import validate_public_profile, validate_settings
from social import normalize_query, validate_page, validate_position


class CloudError(Exception):
    def __init__(self, message, kind="offline", retry_after=30):
        super().__init__(message)
        self.kind, self.retry_after = kind, retry_after


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # An authorization header must never follow an upstream redirect.
        return None


class SupabaseClient:
    def __init__(self, url, key, opener=None, google_relay_url=None):
        if not isinstance(url, str) or not isinstance(key, str):
            raise TypeError("Choose a valid Supabase URL and publishable key.")
        parts = urlsplit(url)
        if (
            parts.scheme != "https"
            or not re.fullmatch(r"[a-z0-9-]+\.supabase\.co", parts.netloc)
            or parts.path not in ("", "/")
            or parts.query
            or parts.fragment
        ):
            raise ValueError("Choose a valid Supabase Project URL.")
        if not re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]+", key):
            raise ValueError("Use a Supabase publishable key.")
        self.url, self.key = url.rstrip("/"), key
        self.google_relay_url = None
        if isinstance(google_relay_url, str) and google_relay_url.strip():
            rparts = urlsplit(google_relay_url.strip())
            if (
                rparts.scheme == "https"
                and rparts.netloc
                and not rparts.username
                and not rparts.password
                and rparts.path in ("", "/")
                and not rparts.query
                and not rparts.fragment
            ):
                self.google_relay_url = google_relay_url.strip().rstrip("/")
        self.opener = opener or build_opener(NoRedirect())
        self.field_sync = False
        self.clock_offset = 0.0

    def request(self, path, body=None, *, token=None, method="POST"):
        headers = {
            "apikey": self.key,
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": CLIENT_USER_AGENT,
        }
        if token:
            headers["Authorization"] = "Bearer " + token
        request = Request(
            self.url + path,
            data=json.dumps(body).encode("utf-8") if body is not None else None,
            method=method,
            headers=headers,
        )
        try:
            with self.opener.open(request, timeout=12) as response:
                raw = response.read(5 * 1024 * 1024 + 1)
                if len(raw) > 5 * 1024 * 1024:
                    raise CloudError(
                        "Cloud returned an unexpected response.", "protocol"
                    )
                payload = json.loads(raw) if raw else {}
                if not isinstance(payload, dict):
                    raise CloudError(
                        "Cloud returned an unexpected response.", "protocol"
                    )
                return payload
        except HTTPError as error:
            try:
                payload = json.loads(error.read(8192))
                code = (
                    (payload.get("code") or payload.get("error_code"))
                    if isinstance(payload, dict)
                    else None
                )
            except (ValueError, UnicodeError):
                payload = None
                code = None
            msg_code = payload.get("message") if isinstance(payload, dict) else None
            if isinstance(msg_code, str) and msg_code in (
                "empty_review",
                "too_long",
                "links_not_allowed",
                "spam_not_allowed",
                "moderation_blocked",
                "ugc_consent_required",
                "choose_username",
                "comment_banned",
                "review_removed",
                "daily_review_limit",
                "daily_feed_limit",
                "daily_same_film_feed",
                "daily_reply_limit",
                "temporarily_limited",
                "blocked_user",
                "cannot_report_own",
                "cannot_block_self",
                "cannot_follow_self",
                "cannot_dm_self",
                "dm_mutual_required",
                "dm_closed",
                "empty_message",
                "invalid_gif",
                "forbidden",
                "not_found",
            ):
                raise CloudError(msg_code, "community") from None
            # Never display raw provider errors: they can contain submitted data.
            if code == "22023" and path == "/rest/v1/rpc/mml_claim_username":
                raise CloudError(
                    "This name is not allowed. Choose another one.", "validation"
                ) from None
            if code in ("email_not_confirmed",):
                raise CloudError(
                    "Confirm your email before signing in.", "auth"
                ) from None
            if code in ("email_address_not_authorized", "over_email_send_rate_limit"):
                raise CloudError(
                    "Email delivery is unavailable. Please try again later.", "email"
                ) from None
            if code in ("otp_expired",):
                raise CloudError(
                    "The confirmation code is invalid or expired.", "auth"
                ) from None
            if (
                code in ("invalid_credentials", "weak_password", "user_already_exists")
                or error.code == 400
                and path.startswith("/auth/")
            ):
                raise CloudError(
                    "Check your email, password or confirmation code and try again.",
                    "auth",
                ) from None
            if error.code == 429 or error.code == 402:
                try:
                    wait = min(
                        1800, max(30, int(error.headers.get("Retry-After", "60")))
                    )
                except (ValueError, TypeError):
                    wait = 60
                raise CloudError(
                    "Cloud is temporarily limited. Your changes are saved on this device.",
                    "limited",
                    wait,
                ) from None
            if error.code == 401:
                raise CloudError(
                    "Sign in again to resume cloud sync.", "auth"
                ) from None
            if error.code in (403, 404) or code == "PGRST202":
                raise CloudError(
                    "Cloud setup is not ready. Your local library is available.",
                    "setup",
                    300,
                ) from None
            raise CloudError(
                "Cloud is unavailable. Your changes are saved on this device.",
                "offline",
                60,
            ) from None
        except (URLError, OSError, TimeoutError):
            raise CloudError(
                "Could not reach the cloud. Your changes are saved on this device."
            ) from None
        except (ValueError, UnicodeError):
            raise CloudError(
                "Cloud returned an unexpected response.", "protocol"
            ) from None

    @staticmethod
    def session(response):
        try:
            user = response["user"]
            owner = str(UUID(user["id"]))
            access, refresh = response["access_token"], response["refresh_token"]
            expires = response.get("expires_in", 3600)
            if (
                not isinstance(access, str)
                or not access
                or not isinstance(refresh, str)
                or not refresh
                or type(expires) is not int
                or not 1 <= expires <= 86400
            ):
                raise ValueError
            if not isinstance(user.get("email"), str) or len(user["email"]) > 320:
                raise ValueError
        except (KeyError, TypeError, ValueError):
            raise CloudError(
                "Cloud returned an unexpected account response.", "protocol"
            ) from None
        return {
            "user_id": owner,
            "email": user["email"],
            "access_token": access,
            "refresh_token": refresh,
            "expires_in": expires,
            "profile": remote_profile(user.get("user_metadata")),
            "registration_pending": (
                isinstance(user.get("user_metadata"), dict)
                and user["user_metadata"].get("mml_registration") == "pending-v1"
            ),
        }

    def google_authorize_url(self, callback, challenge):
        if self.google_relay_url:
            return (
                self.google_relay_url
                + "/api/auth/google/native/start?"
                + urlencode({"redirect_to": callback, "code_challenge": challenge})
            )
        return self.url + "/auth/v1/authorize?" + urlencode({
            "provider": "google", "redirect_to": callback,
            "code_challenge_method": "s256", "code_challenge": challenge,
        })

    def exchange_google_code(self, code, verifier):
        if self.google_relay_url and "." in code:
            req = Request(
                self.google_relay_url + "/api/auth/google/native/exchange",
                data=json.dumps({"ticket": code, "code_verifier": verifier}).encode("utf-8"),
                method="POST",
                headers={
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                    "User-Agent": CLIENT_USER_AGENT,
                    "X-MyShelf-Client": "native-v1",
                },
            )
            try:
                with self.opener.open(req, timeout=12) as response:
                    raw = response.read(5 * 1024 * 1024 + 1)
                    if len(raw) > 5 * 1024 * 1024:
                        raise CloudError("Cloud returned an unexpected response.", "protocol")
                    payload = json.loads(raw) if raw else {}
                    if not isinstance(payload, dict):
                        raise CloudError("Cloud returned an unexpected response.", "protocol")
                    return self.session(payload)
            except HTTPError as error:
                if error.code in (400, 401, 403, 422):
                    raise CloudError("Google sign-in did not finish. Please try again.", "auth") from None
                if error.code == 429:
                    raise CloudError("Cloud sync is resting for a moment.", "limited", 60) from None
                raise CloudError("Cloud is temporarily unavailable.", "offline") from None
            except (URLError, TimeoutError, OSError, ValueError):
                raise CloudError("Could not reach the cloud.", "offline") from None
        return self.session(self.request(
            "/auth/v1/token?grant_type=pkce", {"auth_code": code, "code_verifier": verifier}
        ))

    def sign_in(self, email, password):
        return self.session(
            self.request(
                "/auth/v1/token?grant_type=password",
                {"email": email, "password": password},
            )
        )

    def sign_up(self, email, password):
        response = self.request(
            "/auth/v1/signup", {"email": email, "password": password}
        )
        return self.session(response) if response.get("access_token") else None

    def begin_signup(self, email):
        # Supabase applies this metadata to newly created/unconfirmed accounts.
        # Confirmed existing accounts keep their password and existing metadata.
        self.request(
            "/auth/v1/otp",
            {
                "email": email,
                "create_user": True,
                "data": {"mml_registration": "pending-v1"},
            },
        )

    def complete_signup(self, token, password):
        self.request(
            "/auth/v1/user",
            {
                "password": password,
                "data": {"mml_registration": "complete-v1"},
            },
            token=token,
            method="PUT",
        )

    def profile(self, token):
        value = self.request("/auth/v1/user", token=token, method="GET")
        try:
            owner = str(UUID(value["id"]))
        except (KeyError, TypeError, ValueError):
            raise CloudError(
                "Cloud returned an unexpected account response.", "protocol"
            ) from None
        return {"user_id": owner, "profile": remote_profile(value.get("user_metadata"))}

    def update_profile(self, token, profile):
        self.request(
            "/auth/v1/user",
            {"data": {"mml_profile": validate_profile(profile)}},
            token=token,
            method="PUT",
        )

    def push_person_favorite(self, token, operation):
        return self.request("/rest/v1/rpc/mml_write_person_favorite", {
            "p_operation_id":operation["operation_id"],"p_role":operation["role"],
            "p_person_id":operation["person_id"],"p_favorite":operation["favorite"],
            "p_edited_at":operation["edited_at"]}, token=token)

    def pull_person_favorites(self, token, cursor):
        return self.request("/rest/v1/rpc/mml_pull_person_favorites", {"p_cursor":cursor,"p_limit":100}, token=token)

    def pull_private_shelves(self, token):
        return self.request("/rest/v1/rpc/mml_pull_private_shelves", {}, token=token)

    def write_private_shelves(self, token, snapshot):
        return self.request(
            "/rest/v1/rpc/mml_write_private_shelves",
            {
                "p_shelves": snapshot["shelves"],
                "p_shelf_order": snapshot["shelf_order"],
                "p_edited_at": snapshot["edited_at"],
            },
            token=token,
        )

    def sharing_status(self, token):
        return validate_settings(
            self.request("/rest/v1/rpc/mml_sharing_status", {}, token=token)
        )

    def social_badge_stats(self, token):
        data = self.request("/rest/v1/rpc/mml_get_social_badge_stats", {}, token=token)
        return data if isinstance(data, dict) else {}

    def write_showcase(self, token, operation):
        body = {
            "p_operation_id": operation["operation_id"],
            "p_expected_revision": operation["expected_revision"],
            "p_action": operation["action"],
            "p_payload": operation["payload"],
        }
        try:
            return self.request(
                "/rest/v1/rpc/mml_write_showcase",
                body,
                token=token,
            )
        except CloudError as error:
            payload = operation.get("payload")
            if (
                operation.get("action") != "unpublish"
                and isinstance(payload, dict)
                and error.kind not in ("auth", "limited")
            ):
                # Graceful fallback ladder: 014 (bio) -> 013 (country) -> 010 (shelves) -> 009 (people/studios) -> 002 (5 legacy keys)
                if "bio" in payload:
                    v013 = {k: v for k, v in payload.items() if k != "bio"}
                    try:
                        return self.request(
                            "/rest/v1/rpc/mml_write_showcase",
                            dict(body, p_payload=v013),
                            token=token,
                        )
                    except CloudError as err_bio:
                        if err_bio.kind in ("auth", "limited"):
                            raise
                if any(k in payload for k in ("show_shelves", "shared_shelves")):
                    v009 = {
                        k: payload[k]
                        for k in (
                            "display_name",
                            "avatar_id",
                            "tmdb_ids",
                            "show_ratings",
                            "show_stats",
                            "show_people",
                            "show_studios",
                            "studio_ids",
                        )
                        if k in payload
                    }
                    try:
                        return self.request(
                            "/rest/v1/rpc/mml_write_showcase",
                            dict(body, p_payload=v009),
                            token=token,
                        )
                    except CloudError as err2:
                        if err2.kind in ("auth", "limited"):
                            raise
                if any(k in payload for k in ("show_people", "show_studios", "studio_ids")):
                    legacy = {
                        k: payload[k]
                        for k in (
                            "display_name",
                            "avatar_id",
                            "tmdb_ids",
                            "show_ratings",
                            "show_stats",
                        )
                        if k in payload
                    }
                    return self.request(
                        "/rest/v1/rpc/mml_write_showcase",
                        dict(body, p_payload=legacy),
                        token=token,
                    )
            raise

    def public_profile(self, share_id):
        # Public reads never send the current owner's session credentials.
        return validate_public_profile(
            self.request(
                "/rest/v1/rpc/mml_public_profile", {"p_share_id": str(UUID(share_id))}
            )
        )

    def username_status(self, token):
        return validate_username_status(
            self.request("/rest/v1/rpc/mml_username_status", {}, token=token)
        )

    def claim_username(self, token, username):
        username = normalize_username(username, writing=True)
        value = self.request(
            "/rest/v1/rpc/mml_claim_username", {"p_username": username}, token=token
        )
        if (
            not isinstance(value, dict)
            or set(value) != {"status", "username"}
            or value["status"] not in ("claimed", "taken", "locked")
        ):
            raise ValueError("Invalid username response.")
        validate_username_status({"username": value["username"]})
        if (
            (value["status"] == "claimed" and value["username"] != username)
            or (value["status"] == "taken" and value["username"] is not None)
            or (
                value["status"] == "locked"
                and (not value["username"] or value["username"] == username)
            )
        ):
            raise ValueError("Invalid username response.")
        return value

    def username_health(self):
        value = self.request("/rest/v1/rpc/mml_username_protocol", {})
        if value != {"service": "mymovielist-usernames", "protocol": 2}:
            raise CloudError(
                "Usernames are being prepared. Please try again later.", "setup"
            )

    def public_profile_by_username(self, username):
        username = normalize_username(username)
        value = validate_public_profile(
            self.request(
                "/rest/v1/rpc/mml_public_profile_by_username", {"p_username": username}
            )
        )
        if value["found"] and value.get("username") != username:
            raise ValueError("Invalid public profile.")
        return value

    def social_page(self, view="people", query="", cursor=None):
        if view not in ("people", "week"):
            raise ValueError("Choose a valid social view.")
        query = normalize_query(query)
        cursor = validate_position(view, cursor)
        return validate_page(
            self.request(
                "/rest/v1/rpc/mml_social_page",
                {
                    "p_view": view,
                    "p_query": query,
                    "p_cursor": cursor,
                },
            ),
            view,
        )

    def verify(self, email, code, kind="email"):
        if kind not in ("email", "recovery") or not re.fullmatch(r"[0-9]{6,10}", code):
            raise CloudError("The confirmation code is invalid or expired.", "auth")
        return self.session(
            self.request(
                "/auth/v1/verify", {"email": email, "token": code, "type": kind}
            )
        )

    def refresh(self, refresh_token):
        return self.session(
            self.request(
                "/auth/v1/token?grant_type=refresh_token",
                {"refresh_token": refresh_token},
            )
        )

    def recover(self, email):
        self.request("/auth/v1/recover", {"email": email})

    def change_password(self, token, password):
        self.request("/auth/v1/user", {"password": password}, token=token, method="PUT")

    def sign_out(self, token):
        self.request("/auth/v1/logout?scope=local", token=token)

    def health(self):
        response = self.request("/rest/v1/rpc/mml_cloud_status", {})
        if (
            response.get("service") != "mymovielist-sync"
            or type(response.get("protocol")) is not int
            or response.get("protocol") != 1
        ):
            raise CloudError(
                "Cloud setup is not ready. Your local library is available.", "setup"
            )
        started = time.time()
        try:
            timing = self.request("/rest/v1/rpc/mml_time_sync_status", {})
        except CloudError as error:
            if error.kind != "setup":
                raise
            self.field_sync = False
            return
        if (
            timing.get("service") != "mymovielist-field-sync"
            or timing.get("protocol") != 1
        ):
            raise CloudError("Cloud returned an unexpected response.", "protocol")
        try:
            instant = datetime.fromisoformat(
                timing["server_time"].replace("Z", "+00:00")
            )
            if instant.tzinfo is None:
                raise ValueError
            self.clock_offset = (
                instant.astimezone(timezone.utc).timestamp()
                - (started + time.time()) / 2
            )
        except (ValueError, TypeError, KeyError):
            raise CloudError(
                "Cloud returned an unexpected response.", "protocol"
            ) from None
        self.field_sync = True

    def push(self, token, operation):
        body = {
            "p_operation_id": operation["operation_id"],
            "p_record_key": operation["record_key"],
            "p_expected_revision": operation["expected_revision"],
            "p_data": json.loads(operation["data_json"]),
        }
        if self.field_sync:
            body["p_field_versions"] = json.loads(operation.get("versions_json", "{}"))
        return self.request(
            "/rest/v1/rpc/mml_push_change_timed"
            if self.field_sync
            else "/rest/v1/rpc/mml_push_change",
            body,
            token=token,
        )

    def pull(self, token, cursor):
        return self.request(
            "/rest/v1/rpc/mml_pull_changes_timed"
            if self.field_sync
            else "/rest/v1/rpc/mml_pull_changes",
            {"p_cursor": cursor, "p_limit": 25},
            token=token,
        )

    def movie_reviews(self, tmdb_id, cursor=None, token=None):
        return self.request(
            "/rest/v1/rpc/mml_movie_reviews",
            {"p_tmdb_id": int(tmdb_id), "p_cursor": cursor},
            token=token,
        )

    def review_feed(self, query="", cursor=None, tag="", tmdb_id=None, token=None):
        payload = {"p_query": normalize_query(query), "p_cursor": cursor}
        if tag:
            payload["p_tag"] = tag
        if tmdb_id is not None:
            payload["p_tmdb_id"] = int(tmdb_id)
        return self.request("/rest/v1/rpc/mml_review_feed", payload, token=token)

    def feed_trends(self, token=None):
        return self.request("/rest/v1/rpc/mml_feed_trends", {}, token=token)

    def community_limits(self, token):
        return self.request("/rest/v1/rpc/mml_my_community_limits", {}, token=token)

    def upsert_movie_review(
        self,
        token,
        tmdb_id,
        body,
        *,
        is_spoiler=False,
        rating=None,
        share_to_feed=False,
        accept_ugc=False,
    ):
        return self.request(
            "/rest/v1/rpc/mml_upsert_movie_review",
            {
                "p_tmdb_id": int(tmdb_id),
                "p_body": body,
                "p_is_spoiler": bool(is_spoiler),
                "p_rating": rating,
                "p_share_to_feed": bool(share_to_feed),
                "p_accept_ugc": bool(accept_ugc),
            },
            token=token,
        )

    def create_feed_post(
        self,
        token,
        tmdb_id,
        body,
        *,
        is_spoiler=False,
        rating=None,
        accept_ugc=False,
        gif_url=None,
    ):
        payload = {
            "p_tmdb_id": int(tmdb_id) if tmdb_id is not None else None,
            "p_body": body,
            "p_is_spoiler": bool(is_spoiler),
            "p_rating": rating if tmdb_id is not None else None,
            "p_accept_ugc": bool(accept_ugc),
        }
        if gif_url:
            payload["p_gif_url"] = gif_url
        return self.request(
            "/rest/v1/rpc/mml_create_feed_post",
            payload,
            token=token,
        )

    def delete_movie_review(self, token, review_id):
        return self.request(
            "/rest/v1/rpc/mml_delete_movie_review",
            {"p_review_id": str(UUID(str(review_id)))},
            token=token,
        )

    def create_review_reply(
        self,
        token,
        review_id,
        body,
        *,
        is_spoiler=False,
        origin="detail",
        accept_ugc=False,
    ):
        return self.request(
            "/rest/v1/rpc/mml_create_review_reply",
            {
                "p_review_id": str(UUID(str(review_id))),
                "p_body": body,
                "p_is_spoiler": bool(is_spoiler),
                "p_origin": "feed" if origin == "feed" else "detail",
                "p_accept_ugc": bool(accept_ugc),
            },
            token=token,
        )

    def delete_review_reply(self, token, reply_id):
        return self.request(
            "/rest/v1/rpc/mml_delete_review_reply",
            {"p_reply_id": str(UUID(str(reply_id)))},
            token=token,
        )

    def toggle_review_like(self, token, review_id):
        return self.request(
            "/rest/v1/rpc/mml_toggle_review_like",
            {"p_review_id": str(UUID(str(review_id)))},
            token=token,
        )

    def report_community_content(
        self, token, target_type, target_id, reason, details=""
    ):
        return self.request(
            "/rest/v1/rpc/mml_report_community_content",
            {
                "p_target_type": target_type,
                "p_target_id": str(UUID(str(target_id))),
                "p_reason": reason,
                "p_details": details,
            },
            token=token,
        )

    def set_user_block(self, token, username, blocked=True):
        return self.request(
            "/rest/v1/rpc/mml_set_user_block",
            {"p_username": normalize_username(username), "p_blocked": bool(blocked)},
            token=token,
        )

    def list_blocked_users(self, token):
        return self.request(
            "/rest/v1/rpc/mml_list_blocked_users", {}, token=token
        )

    def follow_status(self, username, token=None):
        return self.request(
            "/rest/v1/rpc/mml_follow_status",
            {"p_username": normalize_username(username)},
            token=token,
        )

    def set_follow(self, token, username, *, following=True, notify_level=None):
        payload = {
            "p_username": normalize_username(username),
            "p_following": bool(following),
        }
        if notify_level is not None:
            payload["p_notify_level"] = str(notify_level)
        return self.request(
            "/rest/v1/rpc/mml_set_follow", payload, token=token
        )

    def my_follow_lists(self, token, *, tab="following", limit=60, offset=0):
        return self.request(
            "/rest/v1/rpc/mml_my_follow_lists",
            {
                "p_tab": "followers" if tab == "followers" else "following",
                "p_limit": max(1, min(int(limit), 100)),
                "p_offset": max(0, int(offset)),
            },
            token=token,
        )

    def unread_notification_count(self, token):
        return self.request(
            "/rest/v1/rpc/mml_unread_notification_count", {}, token=token
        )

    def list_notifications(self, token, *, limit=30, unread_only=False):
        return self.request(
            "/rest/v1/rpc/mml_list_notifications",
            {
                "p_limit": max(1, min(int(limit), 60)),
                "p_unread_only": bool(unread_only),
            },
            token=token,
        )

    def mark_notifications_read(self, token, ids=None):
        clean_ids = None
        if ids:
            clean_ids = [str(UUID(str(i))) for i in ids[:60]]
        return self.request(
            "/rest/v1/rpc/mml_mark_notifications_read",
            {"p_ids": clean_ids},
            token=token,
        )

    def update_notification_prefs(
        self,
        token,
        *,
        reply_push=None,
        reply_in_app=None,
        follow_in_app=None,
        follow_push=None,
        like_in_app=None,
        like_push=None,
        thread_reply_in_app=None,
        thread_reply_push=None,
        dm_push=None,
        dm_reaction_push=None,
    ):
        payload = {}
        mapping = {
            "p_reply_push": reply_push,
            "p_reply_in_app": reply_in_app,
            "p_follow_in_app": follow_in_app,
            "p_follow_push": follow_push,
            "p_like_in_app": like_in_app,
            "p_like_push": like_push,
            "p_thread_reply_in_app": thread_reply_in_app,
            "p_thread_reply_push": thread_reply_push,
            "p_dm_push": dm_push,
            "p_dm_reaction_push": dm_reaction_push,
        }
        for key, val in mapping.items():
            if val is not None:
                payload[key] = bool(val)
        return self.request(
            "/rest/v1/rpc/mml_update_notification_prefs",
            payload,
            token=token,
        )

    def register_push_token(self, token, device_token, *, platform="android", locale="tr"):
        from i18n import SUPPORTED_LANGUAGES

        clean_locale = str(locale or "en").strip().lower()
        return self.request(
            "/rest/v1/rpc/mml_register_push_token",
            {
                "p_token": str(device_token or "").strip(),
                "p_platform": "web" if platform == "web" else "android",
                "p_locale": clean_locale if clean_locale in SUPPORTED_LANGUAGES else "en",
            },
            token=token,
        )

    def unregister_push_token(self, token, device_token):
        return self.request(
            "/rest/v1/rpc/mml_unregister_push_token",
            {"p_token": str(device_token or "").strip()},
            token=token,
        )

    def dm_unread_count(self, token):
        return self.request("/rest/v1/rpc/mml_dm_unread_count", {}, token=token)

    def dm_can_message(self, token, username):
        return self.request(
            "/rest/v1/rpc/mml_dm_can_message",
            {"p_username": normalize_username(username)},
            token=token,
        )

    def dm_list_threads(self, token, *, limit=40):
        return self.request(
            "/rest/v1/rpc/mml_dm_list_threads",
            {"p_limit": max(1, min(int(limit), 60))},
            token=token,
        )

    def dm_get_messages(self, token, username, *, after=None, limit=50):
        payload = {
            "p_username": normalize_username(username),
            "p_limit": max(1, min(int(limit), 80)),
        }
        if after:
            payload["p_after"] = str(after)
        return self.request("/rest/v1/rpc/mml_dm_get_messages", payload, token=token)

    def dm_send_message(
        self,
        token,
        username,
        *,
        body="",
        movie_tmdb_id=None,
        movie_title="",
        movie_year=None,
        movie_poster_path="",
    ):
        payload = {
            "p_username": normalize_username(username),
            "p_body": str(body or ""),
            "p_movie_tmdb_id": int(movie_tmdb_id) if movie_tmdb_id else None,
            "p_movie_title": str(movie_title or "")[:180],
            "p_movie_year": int(movie_year) if movie_year else None,
            "p_movie_poster_path": str(movie_poster_path or "")[:180],
        }
        return self.request("/rest/v1/rpc/mml_dm_send_message", payload, token=token)

    def dm_mark_read(self, token, username):
        return self.request(
            "/rest/v1/rpc/mml_dm_mark_read",
            {"p_username": normalize_username(username)},
            token=token,
        )

    def dm_hide_thread(self, token, username):
        return self.request(
            "/rest/v1/rpc/mml_dm_hide_thread",
            {"p_username": normalize_username(username)},
            token=token,
        )

    def dm_report_message(self, token, message_id, reason, details=""):
        return self.request(
            "/rest/v1/rpc/mml_dm_report_message",
            {
                "p_message_id": str(UUID(str(message_id))),
                "p_reason": str(reason or "").strip().lower(),
                "p_details": str(details or "")[:300],
            },
            token=token,
        )

    def dm_update_settings(self, token, *, dm_policy=None, dm_push=None):
        payload = {}
        if dm_policy is not None:
            payload["p_dm_policy"] = str(dm_policy).strip().lower()
        if dm_push is not None:
            payload["p_dm_push"] = bool(dm_push)
        return self.request("/rest/v1/rpc/mml_dm_update_settings", payload, token=token)

    def dm_toggle_reaction(self, token, message_id, emoji="❤️"):
        return self.request(
            "/rest/v1/rpc/mml_dm_toggle_reaction",
            {
                "p_message_id": str(UUID(str(message_id))),
                "p_emoji": str(emoji or "").strip(),
            },
            token=token,
        )

    def account_deletion_status(self, token):
        return self.request("/rest/v1/rpc/mml_account_deletion_status", {}, token=token)

    def request_account_deletion(self, token, reason=""):
        clean = re.sub(r"[\x00-\x1f\x7f]+", " ", str(reason or "")).strip()[:200]
        return self.request(
            "/rest/v1/rpc/mml_request_account_deletion",
            {"p_reason": clean},
            token=token,
        )

    def cancel_account_deletion(self, token):
        return self.request("/rest/v1/rpc/mml_cancel_account_deletion", {}, token=token)
