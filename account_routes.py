"""Optional email/password accounts and portable library controls."""

import json
import re
import sqlite3
import webbrowser
from datetime import date, datetime, timezone
from io import BytesIO
from urllib.parse import urlsplit

from flask import (
    Blueprint,
    abort,
    flash,
    jsonify,
    redirect,
    render_template,
    request,
    send_file,
    session,
    url_for,
)

from account_profile import AVATARS, showcase_settings, validate_showcase
from account_username import normalize_username
from achievements import (
    compute_achievements,
    load_showcase_badge_ids,
    resolve_showcase_badges,
)
from auth_flows import AuthFlows
from cinema_stats import compute_cinema_stats
from cloud_client import CloudError
from content_policy import require_clean_bio
from country_flags import normalize_country_code
from i18n import get_locale_meta
from name_policy import require_allowed_name
from personal_data import from_movie
from profile_sharing import sharing_badge, sharing_label
from tmdb_client import TMDBError, image_url


def register_accounts(app, cloud):
    bp = Blueprint("accounts", __name__)
    t = app.extensions["i18n"]["translate"]
    flows = AuthFlows()
    app.extensions["auth_flows"] = flows

    @app.template_filter("profile_date")
    def profile_date(value):
        try:
            parsed = date.fromisoformat(value)
        except (TypeError, ValueError):
            return value or ""
        lang = app.extensions["i18n"]["language"]()
        if lang in ("tr", "de"):
            return parsed.strftime("%d.%m.%Y")
        if lang in ("es", "pt", "fr", "it"):
            return parsed.strftime("%d/%m/%Y")
        if lang == "sv":
            return parsed.strftime("%Y-%m-%d")
        return parsed.strftime("%d %b %Y")

    def ready():
        if not cloud.ready or not cloud.client:
            raise CloudError(
                "Cloud accounts are being prepared. You can keep using your local library.",
                "setup",
            )

    def email():
        value = request.form.get("email", "").strip()
        if len(value) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
            raise ValueError("Enter a valid email address.")
        return value

    def password(name="password"):
        value = request.form.get(name, "")
        if not 8 <= len(value) <= 512:
            raise ValueError("Use a password of 8–512 characters.")
        return value

    def _load_profile_people(library, locale, *, hydrate=False, limit=24):
        store = library.people
        media = app.extensions.get("media")
        d_count, directors = store.listing("director", locale, 1)
        a_count, actors = store.listing("actor", locale, 1)
        directors = directors[:limit]
        actors = actors[:limit]
        if hydrate:
            hydrated = 0
            for person in directors + actors:
                if hydrated >= 8:
                    break
                if store.metadata(person["id"], locale):
                    continue
                try:
                    details = cloud.tmdb.get(
                        f"person/{person['id']}",
                        language=get_locale_meta(locale)["tmdb"],
                    )
                    if isinstance(details, dict) and details.get("id") == person["id"]:
                        store.cache(person["id"], details, locale)
                        person.update(details)
                        hydrated += 1
                except TMDBError:
                    break
        for role_label, items in (("Director", directors), ("Actor", actors)):
            translated_role = t(role_label)
            for person in items:
                remote_portrait = image_url(person.get("profile_path"), "w185")
                local_portrait = (
                    media.local_url("person", person["id"]) if media else None
                )
                if local_portrait:
                    person["portrait_url"] = local_portrait
                else:
                    person["portrait_url"] = remote_portrait
                    if media and remote_portrait:
                        media.queue("person", person["id"], remote_portrait)
                person["role"] = translated_role
        return {
            "directors": directors,
            "actors": actors,
            "director_count": d_count,
            "actor_count": a_count,
            "total": d_count + a_count,
        }

    def _pick_profile_backdrop(library, selection, shelves, locale, title_lang):
        media = app.extensions.get("media")
        candidates = []
        if isinstance(shelves, dict):
            candidates.extend(shelves.get("showcase") or [])
            candidates.extend(shelves.get("favorites") or [])
            candidates.extend(shelves.get("recent") or [])
        if not candidates:
            showcase_rows = library.db.showcase_films(selection["record_keys"])[:1]
            if not showcase_rows:
                showcase_rows = library.db.query(
                    "SELECT * FROM movies WHERE deleted_at IS NULL ORDER BY favorite DESC, rating DESC, order_key DESC LIMIT 2"
                )
            if showcase_rows:
                candidates = library.catalog.present(
                    showcase_rows, locale, title_language=title_lang
                )
        for item in candidates:
            tid = item.get("tmdb_id")
            if media and tid:
                local_bg = media.local_url("backdrop", tid)
                if local_bg:
                    return local_bg
            bg = (
                item.get("backdrop_url")
                or (
                    image_url(item.get("backdrop_path"), "w1280")
                    if item.get("backdrop_path")
                    else None
                )
                or item.get("poster_url")
                or item.get("poster_path")
            )
            if bg:
                return bg
        return ""

    def page(error=None, flow=None):
        # Auth operations are online-only: a transport error must not imply that
        # a password change or registration has been saved in the local library.
        if isinstance(error, CloudError):
            if error.kind == "offline":
                error = "Could not reach the account service. Check your connection and try again."
            elif error.kind == "limited":
                error = (
                    "Account service is temporarily limited. Please wait and try again."
                )
        status = cloud.status()
        explicit_flow = flow or request.args.get("flow")
        if (
            not explicit_flow
            and status["signed_in"]
            and session.get("google_setup_pending")
        ):
            has_handle = bool(status["username"].get("username"))
            has_name = bool((status["profile"].get("display_name") or "").strip())
            if not has_handle or not has_name:
                explicit_flow = "google-setup"
            else:
                session.pop("google_setup_pending", None)
        flow = explicit_flow or ("profile" if status["signed_in"] else "signin")
        if flow not in (
            "signin",
            "signup",
            "verify",
            "username",
            "recover",
            "reset-code",
            "password",
            "reset",
            "profile",
            "personalize",
            "edit-profile",
            "google-setup",
            "edit-showcase",
            "settings",
        ):
            flow = "signin"
        pending = flows.view(session.get("auth_flow"), cloud.scope())
        required = {
            "verify": ("signup", "code"),
            "username": ("signup", "username"),
            "password": ("signup", "password"),
            "reset-code": ("recovery", "code"),
            "reset": ("recovery", "password"),
        }
        if flow in required and (
            not pending or (pending["purpose"], pending["stage"]) != required[flow]
        ):
            flow = "signup" if flow in ("verify", "username", "password") else "recover"
            error = error or "This verification has expired. Request a new code."
        if (
            flow
            in (
                "profile",
                "personalize",
                "edit-profile",
                "google-setup",
                "edit-showcase",
                "settings",
            )
            and not status["signed_in"]
        ):
            flow = "signin"
        if status["owner"] and flow == "signup":
            flow = "profile"
            error = error or "Sign out before creating a new account on this device."
        conflicts = []
        if status["owner"] and flow == "settings":
            for r in cloud.current().db.query("""SELECT c.*,m.title,m.id FROM sync_conflicts c
                JOIN movies m ON m.record_key=c.record_key ORDER BY m.order_key"""):
                conflicts.append(
                    dict(
                        r,
                        local=from_movie(
                            cloud.current().db.movie(r["id"], include_deleted=True)
                        ),
                        remote=json.loads(r["remote_json"]),
                    )
                )
        shelves = None
        req_view = request.args.get("view", "showcase")
        view = req_view if req_view in ("personal", "people", "follows") else "showcase"
        selection = showcase_settings(status["profile"])
        library = cloud.current()
        locale = app.extensions["i18n"]["language"]()
        title_lang = app.extensions["title_language"]()
        profile_people = None
        profile_backdrop = ""
        profile_shared_shelves = []
        profile_studios = []
        profile_achievements = None
        profile_showcase_badges = []
        if flow == "profile":
            profile_achievements = compute_achievements(
                library.db,
                social_stats=cloud.social_badge_stats() if hasattr(cloud, "social_badge_stats") else None,
            )
            profile_showcase_badges = resolve_showcase_badges(
                profile_achievements,
                load_showcase_badge_ids(library.db),
            )
            if view not in ("people", "follows"):
                shelves = (
                    library.db.profile_films()
                    if view == "personal"
                    else {"showcase": library.db.showcase_films(selection["record_keys"])}
                )
                poster_locale = locale if (locale != "en" and title_lang == "localized") else None
                for key in ("favorites", "recent") if view == "personal" else ("showcase",):
                    raw_items = shelves[key]
                    cached_meta = library.catalog.cached(
                        [m.get("tmdb_id") for m in raw_items if m.get("tmdb_id")]
                    )
                    library.catalog.schedule(
                        raw_items,
                        preloaded=cached_meta,
                        poster_locale=poster_locale,
                    )
                    if locale != "en" and library.catalog.background:
                        for m in raw_items:
                            mid = m.get("tmdb_id")
                            meta = cached_meta.get(mid) if mid else None
                            loc_meta = (
                                (meta.get("locales") or {}).get(locale)
                                or (meta.get("tr") if locale == "tr" else None)
                                or {}
                            ) if meta else {}
                            if meta and "poster_url" not in loc_meta and (
                                meta["details"].get("original_language") == locale
                                or title_lang == "localized"
                            ):
                                library.catalog.localized_poster(mid, locale)
                    shelves[key] = library.catalog.present(
                        raw_items, locale, title_language=title_lang
                    )
            if view == "showcase":
                if selection.get("show_shelves") and hasattr(library.db, "list_shelves"):
                    chosen_ids = set(selection.get("shared_shelf_ids") or [])
                    local_shelves = [
                        sh for sh in library.db.list_shelves() if sh["id"] in chosen_ids
                    ][:5]
                    all_mids = []
                    seen_mids = set()
                    for sh in local_shelves:
                        for mid in sh.get("movie_ids") or ():
                            if mid not in seen_mids:
                                seen_mids.add(mid)
                                all_mids.append(mid)
                    by_id = {}
                    if all_mids:
                        raw_rows = library.db.query(
                            "SELECT * FROM movies WHERE deleted_at IS NULL "
                            "AND record_key LIKE 'tmdb:%' AND id IN ("
                            + ",".join("?" for _ in all_mids)
                            + ")",
                            *all_mids,
                        )
                        cached_sh = library.catalog.cached(
                            [m.get("tmdb_id") for m in raw_rows if m.get("tmdb_id")]
                        )
                        poster_locale = locale if (locale != "en" and title_lang == "localized") else None
                        library.catalog.schedule(
                            raw_rows,
                            preloaded=cached_sh,
                            poster_locale=poster_locale,
                        )
                        if locale != "en" and library.catalog.background:
                            for m in raw_rows:
                                mid = m.get("tmdb_id")
                                meta = cached_sh.get(mid) if mid else None
                                loc_meta = (
                                    (meta.get("locales") or {}).get(locale)
                                    or (meta.get("tr") if locale == "tr" else None)
                                    or {}
                                ) if meta else {}
                                if meta and "poster_url" not in loc_meta and (
                                    meta["details"].get("original_language") == locale
                                    or title_lang == "localized"
                                ):
                                    library.catalog.localized_poster(mid, locale)
                        for m in library.catalog.present(
                            raw_rows, locale, title_language=title_lang
                        ):
                            by_id[m["id"]] = dict(
                                m,
                                showcase_rating=m.get("rating")
                                if selection["show_ratings"]
                                else None,
                            )
                    for sh in local_shelves:
                        sh_movies = []
                        seen_in = set()
                        for mid in sh.get("movie_ids") or ():
                            item = by_id.get(mid)
                            if not item or mid in seen_in:
                                continue
                            seen_in.add(mid)
                            sh_movies.append(item)
                            if len(sh_movies) >= 24:
                                break
                        if sh_movies:
                            profile_shared_shelves.append(
                                {"id": sh["id"], "name": sh["name"], "movies": sh_movies}
                            )
                if selection.get("show_studios"):
                    logo_cache = {}
                    row = library.db.query(
                        "SELECT value FROM settings WHERE key='studio_logo_cache'"
                    )
                    if row:
                        try:
                            parsed = json.loads(row[0]["value"] or "{}")
                            if isinstance(parsed, dict):
                                logo_cache = parsed
                        except (TypeError, ValueError):
                            logo_cache = {}
                    stats_data = compute_cinema_stats(library.db)
                    for st in (stats_data.get("top_studios") or [])[:6]:
                        sid = st.get("id")
                        if type(sid) is int and sid > 0 and st.get("name"):
                            profile_studios.append(
                                {
                                    "id": sid,
                                    "name": st["name"],
                                    "logo_path": st.get("logo_path")
                                    or logo_cache.get(str(sid))
                                    or "",
                                }
                            )
            profile_people = _load_profile_people(
                library,
                locale,
                hydrate=(view in ("people", "showcase")),
                limit=24 if view == "people" else 6,
            )
            profile_backdrop = _pick_profile_backdrop(
                library, selection, shelves, locale, title_lang
            )
        choices, selected_movies, custom_shelves = None, [], []
        if flow == "edit-showcase":
            if error:
                try:
                    selection = validate_showcase(showcase_input())
                except (ValueError, TypeError):
                    pass
            choices = library.db.showcase_choices("", 1)
            choices["movies"] = library.catalog.present(
                choices["movies"], locale, title_language=title_lang
            )
            resolved = {
                m["record_key"]: m
                for m in library.catalog.present(
                    library.db.showcase_films(selection["record_keys"]),
                    locale,
                    title_language=title_lang,
                )
            }
            selected_movies = [
                dict(resolved.get(key, {}), record_key=key)
                for key in selection["record_keys"]
            ]
            if hasattr(library.db, "list_shelves"):
                custom_shelves = library.db.list_shelves()
        draft = dict(status["profile"])
        if error and flow in ("edit-profile", "google-setup"):
            draft["display_name"] = request.form.get(
                "display_name", draft["display_name"]
            )
            avatar = request.form.get("avatar_id")
            if avatar in dict(AVATARS):
                draft["avatar_id"] = avatar
            try:
                draft["country_code"] = normalize_country_code(
                    request.form.get("country_code", draft.get("country_code", ""))
                )
            except ValueError:
                pass
            if "bio" in request.form:
                draft["bio"] = request.form.get("bio", "")[:160]
        return render_template(
            "account.html",
            cloud_status=status,
            sharing_label=sharing_label(status["sharing"]),
            sharing_badge=sharing_badge(status["sharing"]),
            error=str(error) if error else None,
            flow=flow,
            email=(
                pending["email"]
                if pending
                else request.form.get("email") or session.get("account_email", "")
            )[:254],
            avatars=AVATARS,
            profile_stats=cloud.current().db.library_stats()
            if flow == "profile" and (view == "personal" or selection["show_stats"])
            else None,
            profile_shelves=shelves,
            profile_people=profile_people,
            profile_shared_shelves=profile_shared_shelves,
            profile_studios=profile_studios,
            profile_achievements=profile_achievements,
            profile_showcase_badges=profile_showcase_badges,
            profile_backdrop=profile_backdrop,
            profile_view=view,
            showcase=selection,
            showcase_choices=choices,
            showcase_selected=selected_movies,
            showcase_shelves=custom_shelves,
            profile_form=draft,
            username_draft=request.form.get("username", "")[:24] if error else "",
            registration_username=pending.get("username", "") if pending else "",
            resend_after=max(0, int(60 - (flows.clock() - pending["sent_at"])) + 1)
            if pending
            else 0,
            guest_count=cloud.guest.library_stats()["total"],
            guest_people_count=len(cloud._library(None).people.keys()),
            conflicts=conflicts,
        )

    @bp.get("/account")
    def account():
        return page()

    @bp.get("/account/settings")
    def settings():
        return page(flow="settings")

    @bp.post("/account/sharing")
    def sharing():
        library = cloud.current()
        status = cloud.status()
        if not status["signed_in"] or not library.owner:
            abort(403)
        from_settings = request.form.get("next") == "/settings"
        action = request.form.get("action")
        if action not in ("publish", "unpublish"):
            return page("Choose a valid sharing action.", flow="profile"), 422
        view = library.sharing.view()
        if not view["ready"]:
            if from_settings:
                flash("Public profiles are being prepared. Your showcase stays private.")
                return redirect("/settings#settings-privacy", code=303)
            return page(
                "Public profiles are being prepared. Your showcase stays private.",
                flow="profile",
            ), 503
        if action == "publish":
            if request.form.get("consent") != "1":
                return page(
                    "Confirm that anyone with the link can see your showcase.",
                    flow="profile",
                ), 422
            if not status["enabled"]:
                if from_settings:
                    flash("Resume cloud sync before publishing your showcase.")
                    return redirect("/settings#settings-account", code=303)
                return page(
                    "Resume cloud sync before publishing your showcase.", flow="profile"
                ), 422
            if not view["checked"]:
                cloud.sync_sharing(library, force=True, read_only=True)
                view = library.sharing.view()
            if not view["checked"] or view["error"]:
                if from_settings:
                    flash("Wait for sharing to be checked, then try again.")
                    return redirect("/settings#settings-privacy", code=303)
                return page(
                    "Wait for sharing to be checked, then try again.", flow="profile"
                ), 503
        # Persist consent/revocation first. The single sync worker serializes
        # network operations and retries; an interrupted request loses no intent.
        library.sharing.queue(action, status["profile"])
        if from_settings:
            cloud.sync_sharing(library, force=True)
        cloud.wake.set()
        if from_settings:
            return redirect("/settings#settings-privacy", code=303)
        return redirect(url_for("accounts.account") + "#profile-sharing", code=303)

    @bp.post("/api/account/first-post-ack")
    def api_first_post_ack():
        session.pop("first_post_pending", None)
        return jsonify(ok=True)

    @bp.post("/api/account/publish-profile")
    def api_publish_profile():
        library = cloud.current()
        status = cloud.status()
        if not status["signed_in"] or not library.owner:
            return jsonify(error="sign_in_required"), 401
        payload = request.get_json(silent=True) if request.is_json else None
        consent = (
            str(payload.get("consent", ""))
            if isinstance(payload, dict)
            else request.form.get("consent", "")
        )
        if consent != "1":
            return jsonify(error="consent_required"), 422
        view = library.sharing.view()
        if not view["ready"]:
            return jsonify(error="setup_required"), 503
        if not status["enabled"]:
            return jsonify(error="sync_paused"), 422
        if not view["checked"]:
            cloud.sync_sharing(library, force=True, read_only=True)
            view = library.sharing.view()
            if not view["checked"] or view["error"]:
                return jsonify(error="cloud_unavailable"), 503
        if view["is_public"]:
            return jsonify(ok=True, is_public=True, sharing=view)
        library.sharing.queue("publish", status["profile"])
        cloud.sync_sharing(library, force=True)
        updated = library.sharing.view()
        if not updated["is_public"]:
            cloud.wake.set()
            err_code = (
                "temporarily_limited"
                if updated.get("error") == "limited"
                else "cloud_unavailable"
            )
            return jsonify(error=err_code, is_public=False, sharing=updated), 503
        return jsonify(ok=True, is_public=True, sharing=updated)

    def showcase_input():
        raw = request.form.get("record_keys", "[]")
        if len(raw) > 1000:
            raise ValueError("Choose up to 6 films for your showcase.")
        flag_names = (
            "show_ratings",
            "show_stats",
            "show_people",
            "show_studios",
            "show_shelves",
        )
        flags = [request.form.get(field, "0") for field in flag_names]
        if any(value not in ("0", "1") for value in flags):
            raise ValueError("Choose valid showcase settings.")
        try:
            keys = json.loads(raw)
        except ValueError:
            raise ValueError("Choose films from your current library.") from None
        result = {
            "record_keys": keys,
            "show_ratings": flags[0] == "1",
            "show_stats": flags[1] == "1",
        }
        if flags[2] == "1":
            result["show_people"] = True
        if flags[3] == "1":
            result["show_studios"] = True
        raw_sids = request.form.getlist("shared_shelf_ids")
        shelf_ids, seen_sids = [], set()
        for raw_sid in raw_sids:
            text_sid = str(raw_sid or "").strip()
            if not text_sid.isascii() or not text_sid.isdecimal():
                raise ValueError("Choose valid showcase shelves.")
            sid = int(text_sid)
            if sid < 1:
                raise ValueError("Choose valid showcase shelves.")
            if sid not in seen_sids:
                seen_sids.add(sid)
                shelf_ids.append(sid)
        if len(shelf_ids) > 5:
            raise ValueError("Choose up to 5 shelves for your showcase.")
        if flags[4] == "1":
            result["show_shelves"] = True
        if shelf_ids:
            result["shared_shelf_ids"] = shelf_ids
        return result

    @bp.post("/account/showcase")
    def showcase():
        if not cloud.status()["signed_in"] or not cloud.current().owner:
            abort(403)
        try:
            cloud.current().profile.save({"showcase": showcase_input()})
            cloud.wake.set()
            flash("Showcase saved. Only the films you chose appear here.")
            return redirect(url_for("accounts.account"), code=303)
        except (ValueError, TypeError) as error:
            return page(error, flow="edit-showcase"), 422

    @bp.get("/api/account/showcase/films")
    def showcase_choices():
        if not cloud.status()["signed_in"] or not cloud.current().owner:
            abort(403)
        query = request.args.get("q", "").strip()[:200]
        try:
            page_number = min(1_000_000, max(1, int(request.args.get("page", "1"))))
        except ValueError:
            page_number = 1
        library = cloud.current()
        data = library.db.showcase_choices(query, page_number)
        data["movies"] = library.catalog.present(
            data["movies"],
            app.extensions["i18n"]["language"](),
            title_language=app.extensions["title_language"](),
        )
        return jsonify(data)

    google_failure = "Google sign-in did not finish. Please try again."

    @bp.post("/account/google/start")
    def google_start():
        key = None
        try:
            ready()
            flows.discard(session.pop("google_flow", None))
            key, challenge = flows.start_google(cloud.scope())
            if app.config.get("ANDROID_APP") and getattr(cloud.client, "google_relay_url", None):
                callback = f"{cloud.client.google_relay_url}/auth/app-callback/{key}"
            else:
                port = urlsplit(request.host_url).port or 80
                callback = f"http://127.0.0.1:{port}" + url_for("accounts.google_callback", key=key)
            address = cloud.client.google_authorize_url(callback, challenge)
            session["google_flow"] = key
            if app.config.get("ANDROID_APP"):
                # MainActivity opens top-level HTTPS navigation in the system browser.
                return jsonify(url=address)
            if not webbrowser.open(address):
                raise ValueError("Could not open your browser.")
            return jsonify(started=True)
        except (CloudError, ValueError, OSError):
            flows.discard(key)
            session.pop("google_flow", None)
            return jsonify(error=t(google_failure)), 422

    @bp.get("/account/google/callback/<key>")
    def google_callback(key):
        # The system browser has no app cookies. Only stage a code here.
        # The initiating app must present its own session and CSRF token to finish.
        try:
            with flows.use(key, cloud.scope(), "google", "code") as step:
                if "result" in step:
                    raise ValueError
                code = request.args.get("code", "")
                step["result"] = code if not request.args.get("error") and re.fullmatch(r"[A-Za-z0-9_.-]{1,4096}", code) else None
        except ValueError:
            return t(google_failure), 400
        return t("Return to MyMovieList to finish signing in.")

    @bp.route("/account/google/finish", methods=["GET", "POST"])
    def google_finish():
        key = session.get("google_flow")
        try:
            ready()
            with flows.use(key, cloud.scope(), "google", "code") as step:
                if request.method == "GET" or "result" not in step:
                    return jsonify(pending="result" not in step)
                if not step["result"]:
                    raise ValueError
                value = cloud.client.exchange_google_code(step["result"], step["verifier"])
                with cloud.lock:
                    if cloud.epoch != step["scope"]:
                        raise ValueError
                    cloud.accept_session(value)
                flows.discard(key)
            flows.discard(session.pop("auth_flow", None))
            session.pop("google_flow", None)
            session.pop("csrf_token", None)
            session.pop("csrf_scope", None)
            session["account_email"] = value["email"]
            active_lib = cloud.active()
            username_checker = getattr(cloud.client, "username_status", None)
            if callable(username_checker):
                try:
                    handle = username_checker(value["access_token"])
                    active_lib.username.receive(handle)
                except CloudError:
                    pass
            has_username = bool(active_lib.username.view().get("username"))
            has_display_name = bool(
                (active_lib.profile.snapshot()["profile"].get("display_name") or "").strip()
            )
            needs_setup = not has_username or not has_display_name
            if needs_setup:
                session["google_setup_pending"] = True
            else:
                session.pop("google_setup_pending", None)
            next_url = (
                url_for("accounts.account", flow="google-setup")
                if needs_setup
                else url_for("accounts.account")
            )
            return jsonify(pending=False, needs_setup=needs_setup, next=next_url)
        except (CloudError, ValueError, OSError):
            flows.discard(key)
            session.pop("google_flow", None)
            return jsonify(error=t(google_failure)), 422

    @bp.post("/account/google/setup")
    def google_setup():
        library = cloud.current()
        status = cloud.status()
        if not status["signed_in"] or not library.owner:
            abort(403)
        try:
            display_name = request.form.get("display_name", "").strip()
            if not display_name:
                raise ValueError("Please enter a display name.")
            if len(display_name) > 40:
                raise ValueError("Use a display name of up to 40 characters.")
            require_allowed_name(display_name)
            avatar_id = (
                request.form.get("avatar_id", "").strip()
                or status["profile"]["avatar_id"]
            )
            if avatar_id not in dict(AVATARS):
                avatar_id = status["profile"]["avatar_id"]
            country_code = normalize_country_code(
                request.form.get("country_code", "")
            )
            chosen = library.username.view()["username"]
            if not chosen:
                if not library.username.ready:
                    raise ValueError(
                        "Usernames are being prepared. Please try again later."
                    )
                name = normalize_username(
                    request.form.get("username", ""), writing=True
                )
                reply = cloud.authenticated_call(
                    library.owner, cloud.client.claim_username, name
                )
                if reply["status"] == "taken":
                    raise ValueError(
                        "This username is already taken. Choose another one."
                    )
                library.username.receive({"username": reply["username"]})
                library.username.next_attempt = 0
            saved = library.profile.save(
                {
                    "display_name": display_name,
                    "avatar_id": avatar_id,
                    "country_code": country_code,
                }
            )
            snap = library.profile.snapshot()
            updater = getattr(cloud.client, "update_profile", None)
            if callable(updater):
                try:
                    cloud.authenticated_call(library.owner, updater, saved)
                    library.profile.receive(saved, generation=snap["generation"])
                except CloudError:
                    pass
            cloud.wake.set()
            session.pop("google_setup_pending", None)
            if not chosen:
                session["first_post_pending"] = True
            flash("Your profile is ready. Welcome to MyMovieList!")
            return redirect(
                url_for("social.feed") if not chosen else url_for("accounts.account"),
                code=303,
            )
        except CloudError as error:
            if error.kind == "validation":
                return page(str(error), flow="google-setup"), 422
            message = (
                "Usernames are being prepared. Please try again later."
                if error.kind == "setup"
                else "Could not confirm your username. Check your connection and try again."
            )
            return page(message, flow="google-setup"), 503
        except (ValueError, TypeError) as error:
            return page(str(error), flow="google-setup"), 422

    def wants_json():
        return request.headers.get("X-Auth-Modal") == "1"

    @bp.post("/account/signin")
    def signin():
        try:
            ready()
            address, secret = email(), password()
            cloud.client.health()
            cloud.accept_session(cloud.client.sign_in(address, secret))
            flows.discard(session.pop("auth_flow", None))
            session["account_email"] = address
            session.pop("csrf_token", None)
            session.pop("csrf_scope", None)
            flash("Signed in. Your account library is open on this device.")
            dest = url_for("accounts.account")
            if wants_json():
                return jsonify(ok=True, next=dest)
            return redirect(dest, code=303)
        except (CloudError, ValueError, OSError) as error:
            msg = (
                str(error)
                if not isinstance(error, OSError)
                else "Could not protect the account session. Your library is unchanged."
            )
            if wants_json():
                return jsonify(ok=False, error=t(msg)), 422
            return page(
                error if not isinstance(error, OSError) else msg,
                flow="signin",
            ), 422

    def new_flow(purpose, address):
        if purpose == "signup" and (cloud.selected or cloud.current().owner):
            raise ValueError("Sign out before creating a new account on this device.")
        current = flows.view(session.get("auth_flow"), cloud.scope())
        if (
            current
            and current["purpose"] == purpose
            and current["email"].casefold() == address.casefold()
            and flows.clock() - current["sent_at"] < 60
        ):
            raise ValueError("Please wait before requesting another code.")
        if purpose == "signup":
            cloud.client.health()
            cloud.client.username_health()
            cloud.client.begin_signup(address)
        else:
            cloud.client.recover(address)
        flows.discard(session.pop("auth_flow", None))
        session["auth_flow"] = flows.start(purpose, address, cloud.scope())
        session["account_email"] = address

    @bp.post("/account/signup")
    def signup():
        try:
            ready()
            if (
                request.form.get("terms_prompt") == "1"
                and request.form.get("accept_terms") != "1"
            ):
                raise ValueError(
                    "Please accept the Terms of Use and Privacy Policy to create an account."
                )
            country_code = normalize_country_code(
                request.form.get("country_code", "")
            )
            new_flow("signup", email())
            if country_code:
                with flows.use(
                    session.get("auth_flow"), cloud.scope(), "signup", "code"
                ) as step:
                    step["country_code"] = country_code
            dest = url_for("accounts.account", flow="verify")
            if wants_json():
                return jsonify(ok=True, next=dest)
            return redirect(dest, code=303)
        except (CloudError, ValueError) as error:
            if wants_json():
                return jsonify(ok=False, error=t(str(error))), 422
            return page(error, flow="signup"), 422

    @bp.post("/account/verify")
    def verify():
        try:
            ready()
            key = session.get("auth_flow")
            with flows.use(key, cloud.scope(), "signup", "code") as step:
                value = cloud.client.verify(
                    step["email"], request.form.get("code", "").strip()
                )
                if not value.get("registration_pending"):
                    # Verified existing emails go to password sign-in. Never
                    # overwrite a pre-existing password through registration.
                    flows.discard(key)
                    session.pop("auth_flow", None)
                    try:
                        cloud.client.sign_out(value["access_token"])
                    except CloudError:
                        pass
                    flash(
                        "This email already has an account. Sign in with your password."
                    )
                    return redirect(
                        url_for("accounts.account", flow="signin"), code=303
                    )
                flows.verified(step, value, stage="username")
            return redirect(url_for("accounts.account", flow="username"), code=303)
        except (CloudError, ValueError) as error:
            return page(error, flow="verify"), 422

    @bp.post("/account/register-username")
    def register_username():
        try:
            ready()
            with flows.use(
                session.get("auth_flow"), cloud.scope(), "signup", "username"
            ) as step:
                name = normalize_username(
                    request.form.get("username", ""), writing=True
                )
                reply = cloud.client.claim_username(
                    step["credentials"]["access_token"], name
                )
                if reply["status"] == "taken":
                    raise ValueError(
                        "This username is already taken. Choose another one."
                    )
                # An abandoned registration may already own a handle. Keep that
                # confirmed handle; neither retries nor a different form can rename it.
                step["username"] = reply["username"]
                step["stage"] = "password"
                if reply["status"] == "locked":
                    flash(
                        "Your username has already been chosen. Your display name can still change."
                    )
            return redirect(url_for("accounts.account", flow="password"), code=303)
        except (CloudError, ValueError) as error:
            return page(error, flow="username"), 422

    @bp.post("/account/create-password")
    def create_password():
        try:
            ready()
            new = password("new_password")
            if new != request.form.get("confirm_password", ""):
                raise ValueError("The passwords do not match.")
            key = session.get("auth_flow")
            with flows.use(key, cloud.scope(), "signup", "password") as step:
                name = step["username"]
                value = step["credentials"]
                signup_country = step.get("country_code", "")
                try:
                    cloud.prepare_signup_library(value)
                except (sqlite3.Error, OSError):
                    raise ValueError(
                        "Could not copy your local library. Your saved films are unchanged. Please try again."
                    ) from None
                cloud.client.complete_signup(value["access_token"], new)
                with cloud.lock:
                    if cloud.scope() != cloud.epoch:
                        raise ValueError(
                            "Your account changed. Reload the page before continuing."
                        )
                    cloud.accept_session(value)
                    # The request is still bound to the guest library. Cache
                    # this confirmed handle in the newly accepted account only.
                    active_lib = cloud.active()
                    active_lib.username.receive({"username": name})
                    if signup_country:
                        saved = active_lib.profile.save({"country_code": signup_country})
                        snap = active_lib.profile.snapshot()
                        updater = getattr(cloud.client, "update_profile", None)
                        if callable(updater):
                            try:
                                cloud.authenticated_call(active_lib.owner, updater, saved)
                                active_lib.profile.receive(
                                    saved, generation=snap["generation"]
                                )
                            except CloudError:
                                pass
                flows.discard(key)
            session.pop("auth_flow", None)
            session.pop("csrf_token", None)
            session.pop("csrf_scope", None)
            session["first_post_pending"] = True
            flash("Your account is ready. Your library syncs automatically.")
            if cloud.guest.library_stats()["total"]:
                flash(
                    "Your saved films are in your new account. Your original local library stays on this device."
                )
            return redirect(url_for("accounts.account", flow="personalize"), code=303)
        except (CloudError, ValueError, OSError) as error:
            return page(
                error
                if not isinstance(error, OSError)
                else "Could not protect the account session. Your library is unchanged.",
                flow="password",
            ), 422

    @bp.post("/account/recover")
    def recover():
        try:
            ready()
            new_flow("recovery", email())
            flash("If an account exists, a password reset code has been sent.")
            dest = url_for("accounts.account", flow="reset-code")
            if wants_json():
                return jsonify(ok=True, next=dest)
            return redirect(dest, code=303)
        except (CloudError, ValueError) as error:
            if wants_json():
                return jsonify(ok=False, error=t(str(error))), 422
            return page(error, flow="recover"), 422

    @bp.post("/account/verify-reset")
    def verify_reset():
        try:
            ready()
            with flows.use(
                session.get("auth_flow"), cloud.scope(), "recovery", "code"
            ) as step:
                value = cloud.client.verify(
                    step["email"], request.form.get("code", "").strip(), "recovery"
                )
                flows.verified(step, value)
            return redirect(url_for("accounts.account", flow="reset"), code=303)
        except (CloudError, ValueError) as error:
            return page(error, flow="reset-code"), 422

    @bp.post("/account/reset")
    def reset():
        try:
            ready()
            new = password("new_password")
            if new != request.form.get("confirm_password", ""):
                raise ValueError("The passwords do not match.")
            key = session.get("auth_flow")
            with flows.use(key, cloud.scope(), "recovery", "password") as step:
                value = step["credentials"]
                cloud.client.change_password(value["access_token"], new)
                flows.discard(key)
            session.pop("auth_flow", None)
            try:
                cloud.client.sign_out(value["access_token"])
            except CloudError:
                pass
            if cloud.session and cloud.session["user_id"] == value["user_id"]:
                cloud.sign_out()
                session.pop("csrf_token", None)
                session.pop("csrf_scope", None)
            flash("Password updated. Sign in with your new password.")
            return redirect(url_for("accounts.account", flow="signin"), code=303)
        except (CloudError, ValueError) as error:
            return page(error, flow="reset"), 422

    @bp.post("/account/resend")
    def resend():
        pending = flows.view(session.get("auth_flow"), cloud.scope())
        destination = (
            "verify" if pending and pending["purpose"] == "signup" else "reset-code"
        )
        try:
            ready()
            if not pending:
                raise ValueError("This verification has expired. Request a new code.")
            with flows.use(
                session.get("auth_flow"), cloud.scope(), pending["purpose"], "code"
            ) as step:
                if flows.clock() - step["sent_at"] < 60:
                    raise ValueError("Please wait before requesting another code.")
                step["sent_at"] = flows.clock()
                if step["purpose"] == "signup":
                    cloud.client.begin_signup(step["email"])
                else:
                    cloud.client.recover(step["email"])
            flash("A new confirmation code has been sent.")
            return redirect(url_for("accounts.account", flow=destination), code=303)
        except (CloudError, ValueError) as error:
            return page(error, flow=destination), 422

    @bp.post("/account/profile")
    def profile():
        if not cloud.status()["signed_in"] or not cloud.current().owner:
            abort(403)
        try:
            require_allowed_name(request.form.get("display_name", ""))
            country_code = normalize_country_code(
                request.form.get("country_code", "")
            )
            bio = require_clean_bio(request.form.get("bio", ""))
            cloud.current().profile.save(
                {
                    "display_name": request.form.get("display_name", ""),
                    "avatar_id": request.form.get("avatar_id", ""),
                    "country_code": country_code,
                    "bio": bio,
                }
            )
            flash(
                "Profile saved. Changes sync automatically when connected."
                if cloud.enabled(cloud.current())
                else "Profile saved on this device. Sync is paused."
            )
            if request.form.get("from_flow") == "personalize" or session.get("first_post_pending"):
                return redirect(url_for("social.feed"), code=303)
            return redirect(url_for("accounts.account"), code=303)
        except ValueError as error:
            return page(error, flow="edit-profile"), 422

    @bp.post("/account/username")
    def choose_username():
        library = cloud.current()
        if not cloud.status()["signed_in"] or not library.owner:
            abort(403)
        try:
            if not library.username.ready:
                raise ValueError(
                    "Usernames are being prepared. You can still edit your name and avatar."
                )
            name = normalize_username(request.form.get("username", ""), writing=True)
            chosen = library.username.view()["username"]
            if chosen and chosen != name:
                raise ValueError(
                    "Your username has already been chosen. Your display name can still change."
                )
            reply = cloud.authenticated_call(
                library.owner, cloud.client.claim_username, name
            )
            if reply["status"] == "taken":
                raise ValueError("This username is already taken. Choose another one.")
            library.username.receive({"username": reply["username"]})
            library.username.next_attempt = 0
            if reply["status"] == "locked":
                raise ValueError(
                    "Your username has already been chosen. Your display name can still change."
                )
            flash("Username saved. This is now your profile address.")
            return redirect(url_for("accounts.settings"), code=303)
        except CloudError as error:
            if error.kind == "validation":
                return page(str(error), flow="settings"), 422
            message = (
                "Usernames are being prepared. You can still edit your name and avatar."
                if error.kind == "setup"
                else "Could not confirm your username. Check your connection and try again."
            )
            return page(message, flow="settings"), 503
        except (ValueError, TypeError) as error:
            return page(str(error), flow="settings"), 422

    @bp.get("/account/delete")
    @bp.get("/delete-account")
    def delete_account_page():
        status = cloud.status()
        library = cloud.current()
        deletion = {"scheduled": False, "requested_at": None, "scheduled_for": None, "days_remaining": 0}
        deletion_error = None
        if status["signed_in"] and library.owner and hasattr(cloud.client, "account_deletion_status"):
            try:
                res = cloud.authenticated_call(
                    library.owner, cloud.client.account_deletion_status
                )
                if isinstance(res, dict):
                    deletion = res
            except CloudError as err:
                if err.kind != "setup":
                    deletion_error = str(err)
        just_frozen_until = session.pop("deleted_account_until", "")
        return render_template(
            "delete_account.html",
            cloud_status=status,
            deletion=deletion,
            deletion_error=deletion_error,
            just_frozen_until=just_frozen_until,
        )

    @bp.post("/account/delete/request")
    def request_account_deletion():
        status = cloud.status()
        library = cloud.current()
        if not status["signed_in"] or not library.owner:
            return redirect(url_for("accounts.account", flow="signin"), code=303)
        if request.form.get("confirm") != "1":
            flash("Please confirm that you understand your account will be frozen and permanently deleted after 30 days.")
            return redirect(url_for("accounts.delete_account_page"), code=303)
        reason = request.form.get("reason", "").strip()[:200]
        try:
            ready()
            res = cloud.authenticated_call(
                library.owner, cloud.client.request_account_deletion, reason
            )
            scheduled_for = str((res or {}).get("scheduled_for") or "")[:10]
            flows.discard(session.get("auth_flow"))
            cloud.sign_out()
            session.clear()
            if scheduled_for:
                session["deleted_account_until"] = scheduled_for
            flash("Your account is now frozen and scheduled for permanent deletion in 30 days.")
            return redirect(url_for("accounts.delete_account_page"), code=303)
        except CloudError as error:
            flash(str(error))
            return redirect(url_for("accounts.delete_account_page"), code=303)

    @bp.post("/account/delete/cancel")
    def cancel_account_deletion():
        status = cloud.status()
        library = cloud.current()
        if not status["signed_in"] or not library.owner:
            return redirect(url_for("accounts.account", flow="signin"), code=303)
        try:
            ready()
            cloud.authenticated_call(
                library.owner, cloud.client.cancel_account_deletion
            )
            cloud.wake.set()
            flash("Account deletion canceled. Your account is active again.")
            return redirect(url_for("accounts.account"), code=303)
        except CloudError as error:
            flash(str(error))
            return redirect(url_for("accounts.delete_account_page"), code=303)

    @bp.post("/account/signout")
    def signout():
        flows.discard(session.get("auth_flow"))
        cloud.sign_out()
        session.clear()
        flash(
            "Signed out. Your original local library is open. Account records remain on this device."
        )
        return redirect(url_for("index"), code=303)

    @bp.post("/account/sync-settings")
    def sync_settings():
        if not cloud.current().owner:
            abort(400)
        value = request.form.get("enabled")
        if value not in ("0", "1"):
            abort(400)
        if value == "1":
            ready()
            if request.form.get("consent") != "yes":
                return page(
                    "Choose whether to upload your private library.", flow="settings"
                ), 422
        cloud.set_enabled(value == "1")
        flash(
            "Cloud sync enabled."
            if value == "1"
            else "Cloud sync paused. Your library stays on this device."
        )
        if request.form.get("next") == "/settings":
            return redirect("/settings#settings-account", code=303)
        return redirect(url_for("accounts.settings"), code=303)

    @bp.post("/account/sync")
    def sync_now():
        ready()
        owner = cloud.current().owner
        state = cloud.states.get(owner, {})
        if state.get("kind") != "limited":
            state["retry_at"] = 0
        cloud.wake.set()
        return redirect(url_for("accounts.settings"), code=303)

    @bp.get("/api/account/status")
    def status():
        value = cloud.status()
        value["message"] = t(value["message"])
        value["label"] = t(value["label"])
        value["sharing"]["label"] = t(sharing_label(value["sharing"]))
        value["sharing"]["badge"] = t(sharing_badge(value["sharing"]))
        return jsonify(value)

    @bp.post("/account/adopt-local")
    def adopt_local():
        library = cloud.current()
        if not library.owner or request.form.get("confirm") != "yes":
            abort(400)
        try:
            count, skipped = library.store.copy_from(cloud.guest)
        except (sqlite3.Error, OSError):
            return page(
                "Could not copy your local library. Your saved films are unchanged. Please try again.",
                flow="settings",
            ), 503
        cloud.wake.set()
        flash(
            t(
                "{count} films imported. {skipped} existing records were kept.",
                count=count,
                skipped=skipped,
            )
        )
        if skipped:
            flash(
                "Films already in your account kept their notes and ratings. The other versions remain in your original local library."
            )
        return redirect(url_for("accounts.settings"), code=303)

    @bp.post("/account/resolve")
    def resolve():
        try:
            cloud.current().store.resolve(
                request.form.get("record_key", ""),
                request.form.get("choice"),
                int(request.form.get("revision", "")),
            )
            flash("Conflict resolved. Earlier versions remain in your library export.")
            return redirect(url_for("accounts.settings") + "#conflicts", code=303)
        except (ValueError, TypeError) as error:
            return page(error, flow="settings"), 409

    @bp.get("/account/export")
    def export():
        payload = json.dumps(
            cloud.current().store.export(), ensure_ascii=False, indent=2
        ).encode("utf-8")
        return send_file(
            BytesIO(payload),
            mimetype="application/json",
            as_attachment=True,
            download_name=f"MyMovieList-library-{datetime.now(timezone.utc).date().isoformat()}.json",
        )

    @bp.post("/account/import")
    def import_library():
        try:
            uploaded = request.files.get("library_file")
            if not uploaded:
                raise ValueError("Choose a MyMovieList library export.")
            raw = uploaded.read(50 * 1024 * 1024 + 1)
            if len(raw) > 50 * 1024 * 1024:
                raise ValueError("Choose an export under 50 MB.")
            count, skipped = cloud.current().store.import_new(json.loads(raw))
            flash(
                t(
                    "{count} films imported. {skipped} existing records were kept.",
                    count=count,
                    skipped=skipped,
                )
            )
            return redirect(url_for("settings") + "#backup", code=303)
        except (ValueError, UnicodeError) as error:
            return page(
                str(error)
                if not isinstance(error, json.JSONDecodeError)
                else "Choose a valid library export."
            ), 422

    @app.errorhandler(CloudError)
    def cloud_error(error):
        if request.headers.get("Accept") == "application/json":
            return jsonify(error=t(str(error))), 503
        return page(error), 503

    app.register_blueprint(bp)
