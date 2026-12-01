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

    def sharing_status(self, token):
        return validate_settings(
            self.request("/rest/v1/rpc/mml_sharing_status", {}, token=token)
        )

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
                # Graceful fallback ladder: 010 (shelves) -> 009 (people/studios) -> 002 (5 legacy keys)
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

    def review_feed(self, query="", cursor=None, token=None):
        return self.request(
            "/rest/v1/rpc/mml_review_feed",
            {"p_query": normalize_query(query), "p_cursor": cursor},
            token=token,
        )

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
    ):
        return self.request(
            "/rest/v1/rpc/mml_create_feed_post",
            {
                "p_tmdb_id": int(tmdb_id),
                "p_body": body,
                "p_is_spoiler": bool(is_spoiler),
                "p_rating": rating,
                "p_accept_ugc": bool(accept_ugc),
            },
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
