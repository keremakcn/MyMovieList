"""Anonymous visits to the consented public projection, with local add actions."""

import json
from concurrent.futures import ThreadPoolExecutor
from uuid import UUID

from flask import Blueprint, abort, render_template, request

from account_username import normalize_username
from cinema_stats import compute_cinema_stats
from cloud_client import CloudError
from public_catalog import present_public_movies
from tmdb_client import TMDBError


def register_public_profiles(app, cloud):
    bp = Blueprint("public_profiles", __name__)

    def _hydrate_people(library, person_ids, locale):
        if not person_ids:
            return []
        tmdb = app.extensions["tmdb"]
        p_lang = "tr-TR" if locale == "tr" else "en-US"
        missing = []
        cached = {}
        for pid in person_ids[:6]:
            meta = library.people.metadata(pid, locale)
            if meta and meta.get("name"):
                cached[pid] = {
                    "id": pid,
                    "name": meta["name"],
                    "profile_path": meta.get("profile_path") or "",
                }
            else:
                missing.append(pid)
        if missing:

            def _load_person(pid):
                try:
                    data = tmdb.get(f"person/{pid}", language=p_lang)
                    if isinstance(data, dict) and data.get("id") == pid:
                        return pid, {
                            "id": pid,
                            "name": str(data.get("name") or f"TMDB #{pid}")[:200],
                            "profile_path": data.get("profile_path") or "",
                        }
                except TMDBError:
                    pass
                return pid, None

            with ThreadPoolExecutor(max_workers=3) as pool:
                for pid, item in pool.map(_load_person, missing):
                    if item:
                        cached[pid] = item
        return [cached[pid] for pid in person_ids[:6] if pid in cached]

    def _hydrate_studios(library, studio_ids):
        if not studio_ids:
            return []
        tmdb = app.extensions["tmdb"]
        logo_cache = {}
        cached_row = library.db.query(
            "SELECT value FROM settings WHERE key='studio_logo_cache'"
        )
        if cached_row:
            try:
                parsed = json.loads(cached_row[0]["value"] or "{}")
                if isinstance(parsed, dict):
                    logo_cache = parsed
            except (TypeError, ValueError):
                logo_cache = {}
        local_names = {}
        for row in library.db.query(
            "SELECT entities_json FROM movies WHERE deleted_at IS NULL AND entities_json IS NOT NULL"
        ):
            try:
                entities = json.loads(row["entities_json"] or "{}")
            except (ValueError, TypeError):
                continue
            for comp in (entities.get("companies") or []) if isinstance(entities, dict) else []:
                if isinstance(comp, dict) and type(comp.get("id")) is int and comp.get("name"):
                    local_names.setdefault(comp["id"], comp["name"])

        resolved = {}
        missing = []
        for sid in studio_ids[:6]:
            name = local_names.get(sid)
            logo = logo_cache.get(str(sid))
            if name and logo is not None:
                resolved[sid] = {"id": sid, "name": name, "logo_path": logo or ""}
            else:
                missing.append(sid)
        if missing:

            def _load_studio(sid):
                try:
                    data = tmdb.get(f"company/{sid}")
                    if isinstance(data, dict) and data.get("name"):
                        return sid, {
                            "id": sid,
                            "name": str(data["name"])[:200],
                            "logo_path": data.get("logo_path") or logo_cache.get(str(sid)) or "",
                        }
                except TMDBError:
                    pass
                if sid in local_names:
                    return sid, {
                        "id": sid,
                        "name": local_names[sid],
                        "logo_path": logo_cache.get(str(sid)) or "",
                    }
                return sid, None

            with ThreadPoolExecutor(max_workers=3) as pool:
                for sid, item in pool.map(_load_studio, missing):
                    if item:
                        resolved[sid] = item
        return [resolved[sid] for sid in studio_ids[:6] if sid in resolved]

    @bp.get("/profiles/<uuid:share_id>")
    @bp.get("/profiles/u/<username>")
    def visit(share_id=None, username=None):
        if not cloud.public_ready:
            abort(503)
        try:
            if username is not None:
                try:
                    username = normalize_username(username)
                except ValueError:
                    abort(404)
                public = cloud.client.public_profile_by_username(username)
            else:
                public = cloud.client.public_profile(str(share_id))
        except (CloudError, ValueError, TypeError):
            return render_template(
                "public_profile.html", public=None, unavailable=True
            ), 503
        if (
            not public["found"]
            or (share_id is not None and UUID(public["share_id"]) != share_id)
            or (username is not None and public.get("username") != username)
        ):
            return render_template(
                "public_profile.html", public=None, unavailable=False
            ), 404
        library = cloud.current()
        locale = app.extensions["i18n"]["language"]()
        title_lang = app.extensions["title_language"]()

        status = cloud.status()
        own_share_id = (status.get("sharing") or {}).get("share_id")
        own_username = (status.get("username") or {}).get("username")
        is_own_profile = bool(
            status.get("signed_in")
            and (
                (own_share_id and own_share_id == public.get("share_id"))
                or (
                    own_username
                    and public.get("username")
                    and own_username == public.get("username")
                )
            )
        )

        resolved = present_public_movies(
            library, public["films"], locale, title_language=title_lang
        )
        movies = [
            dict(resolved[pick["tmdb_id"]], showcase_rating=pick.get("rating"))
            for pick in public["films"]
        ]

        director_ids = list(public.get("favorite_directors") or [])
        actor_ids = list(public.get("favorite_actors") or [])
        studio_ids = list(public.get("top_studios") or [])

        public_directors = _hydrate_people(library, director_ids, locale)
        public_actors = _hydrate_people(library, actor_ids, locale)
        public_studios = _hydrate_studios(library, studio_ids)

        # When the signed-in owner previews their own profile in Social, also surface
        # their local favorite directors/actors & top studios even before migration 009
        # is applied remotely. Never shown to visitors unless opted-in on the server.
        if is_own_profile:
            if not public_directors:
                _, local_dirs = library.people.listing("director", locale, page=1)
                local_dir_ids = [
                    p["id"]
                    for p in local_dirs[:6]
                    if type(p.get("id")) is int and p["id"] > 0
                ]
                if local_dir_ids:
                    public_directors = _hydrate_people(library, local_dir_ids, locale)
            if not public_actors:
                _, local_acts = library.people.listing("actor", locale, page=1)
                local_act_ids = [
                    p["id"]
                    for p in local_acts[:6]
                    if type(p.get("id")) is int and p["id"] > 0
                ]
                if local_act_ids:
                    public_actors = _hydrate_people(library, local_act_ids, locale)
            if not public_studios:
                local_stats = compute_cinema_stats(library.db)
                top_local = [
                    s["id"]
                    for s in (local_stats.get("top_studios") or [])[:6]
                    if type(s.get("id")) is int and s["id"] > 0
                ]
                if top_local:
                    public_studios = _hydrate_studios(library, top_local)

        profile_backdrop = ""
        for item in movies:
            bg = item.get("backdrop_url") or item.get("poster_url") or item.get("poster_path")
            if bg:
                profile_backdrop = bg
                break

        return render_template(
            "public_profile.html",
            public=public,
            movies=movies,
            is_own_profile=is_own_profile,
            public_directors=public_directors,
            public_actors=public_actors,
            public_studios=public_studios,
            profile_backdrop=profile_backdrop,
            current_url=request.path,
            unavailable=False,
        )

    app.register_blueprint(bp)
