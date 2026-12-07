"""Pure deterministic Cinema Achievements engine for MyMovieList Desktop & Android (24 badges, 4 tiers).

Matches cloudflare/myshelf-web/public/achievements-model.mjs 1:1.
Collection & taste achievements count both dated and undated archive films;
streak & monthly calendar achievements count dated watches only.
"""

from datetime import date
import json
import re

from cinema_stats import CAST_DEPTH, _people

ACHIEVEMENT_DEFS = (
    # Group A — Collection & Archive
    {"id": "first-curtain", "tier": "bronze", "category": "archive", "target": 1, "secret": False},
    {"id": "double-feature", "tier": "bronze", "category": "archive", "target": 10, "secret": False},
    {"id": "silver-screen", "tier": "silver", "category": "archive", "target": 25, "secret": False},
    {"id": "golden-archive", "tier": "silver", "category": "archive", "target": 50, "secret": False},
    {"id": "century-club", "tier": "gold", "category": "archive", "target": 100, "secret": False},
    {"id": "grand-archivist", "tier": "gold", "category": "archive", "target": 250, "secret": False},
    # Group B — Taste, Time & Craft
    {"id": "first-critic", "tier": "bronze", "category": "craft", "target": 5, "secret": False},
    {"id": "journal-keeper", "tier": "bronze", "category": "craft", "target": 5, "secret": False},
    {"id": "shelf-architect", "tier": "bronze", "category": "craft", "target": 1, "secret": False},
    {"id": "time-traveler", "tier": "silver", "category": "craft", "target": 5, "secret": False},
    {"id": "genre-explorer", "tier": "silver", "category": "craft", "target": 8, "secret": False},
    {"id": "marathon-50h", "tier": "silver", "category": "craft", "target": 50, "secret": False},
    # Group C — Mastery & Rhythm
    {"id": "marathon-200h", "tier": "gold", "category": "rhythm", "target": 200, "secret": False},
    {"id": "auteur-devotee", "tier": "silver", "category": "rhythm", "target": 5, "secret": False},
    {"id": "star-follower", "tier": "silver", "category": "rhythm", "target": 5, "secret": False},
    {"id": "masterpiece-hunter", "tier": "gold", "category": "rhythm", "target": 10, "secret": False},
    {"id": "three-night-streak", "tier": "bronze", "category": "rhythm", "target": 3, "secret": False},
    {"id": "seven-night-streak", "tier": "gold", "category": "rhythm", "target": 7, "secret": False},
    # Group D — Social & Community (signed-in accounts)
    {"id": "first-dispatch", "tier": "bronze", "category": "social", "target": 1, "secret": False, "social": True},
    {"id": "first-follow", "tier": "bronze", "category": "social", "target": 1, "secret": False, "social": True},
    {"id": "first-follower", "tier": "bronze", "category": "social", "target": 1, "secret": False, "social": True},
    {"id": "curator-opening", "tier": "bronze", "category": "social", "target": 3, "secret": False, "social": True},
    {"id": "salon-regular", "tier": "silver", "category": "social", "target": 5, "secret": False, "social": True},
    {"id": "columnist", "tier": "silver", "category": "social", "target": 10, "secret": False, "social": True},
    {"id": "applauded-critic", "tier": "silver", "category": "social", "target": 25, "secret": False, "social": True},
    {"id": "festival-headliner", "tier": "gold", "category": "social", "target": 100, "secret": False, "social": True},
    {"id": "cinephile-circle", "tier": "gold", "category": "social", "target": 10, "secret": False, "social": True},
    # Group E — Hidden Secret Achievements (???)
    {"id": "silent-archaeologist", "tier": "secret", "category": "secret", "target": 1, "secret": True, "social": False},
    {"id": "epic-endurance", "tier": "secret", "category": "secret", "target": 1, "secret": True, "social": False},
    {"id": "harsh-critic", "tier": "secret", "category": "secret", "target": 1, "secret": True, "social": False},
    {"id": "midnight-chills", "tier": "secret", "category": "secret", "target": 5, "secret": True, "social": False},
    {"id": "perfect-balance", "tier": "secret", "category": "secret", "target": 1, "secret": True, "social": False},
    {"id": "monthly-binge", "tier": "secret", "category": "secret", "target": 10, "secret": True, "social": False},
    {"id": "spoiler-guardian", "tier": "secret", "category": "secret", "target": 1, "secret": True, "social": True},
    {"id": "film-envoy", "tier": "secret", "category": "secret", "target": 3, "secret": True, "social": True},
    {"id": "open-library", "tier": "secret", "category": "secret", "target": 1, "secret": True, "social": True},
)

ACHIEVEMENT_IDS = frozenset(d["id"] for d in ACHIEVEMENT_DEFS)
MAX_SHOWCASE_BADGES = 3

# English canonical labels & descriptions (translated via i18n t() across all 8 languages!)
ACHIEVEMENT_META = {
    "first-curtain": ("First Curtain", "Watch your very first film."),
    "double-feature": ("Ten Reel Club", "Watch 10 films in your collection."),
    "silver-screen": ("Silver Screen", "Watch 25 films across your archive."),
    "golden-archive": ("Fifty Frames", "Watch 50 films in your collection."),
    "century-club": ("Century Club", "Join the 100-film cinephile club."),
    "grand-archivist": ("Grand Archivist", "Watch 250 films and master the vault."),
    "first-critic": ("Voice in the Dark", "Rate 5 films with your own score."),
    "journal-keeper": ("Director's Notebook", "Write personal notes on 5 films."),
    "shelf-architect": ("Shelf Architect", "Create your first custom 3D shelf."),
    "time-traveler": ("Time Traveler", "Watch films from 5 different release decades."),
    "genre-explorer": ("Genre Compass", "Watch films across 8 distinct genres."),
    "marathon-50h": ("50 Hours in the Dark", "Spend 50+ hours watching films."),
    "marathon-200h": ("200 Hours in the Dark", "Spend 200+ hours watching films."),
    "auteur-devotee": ("Auteur Devotee", "Watch 5 films by the same director."),
    "star-follower": ("Star Follower", "Watch 5 films featuring the same actor."),
    "masterpiece-hunter": ("Masterpiece Hunter", "Award a 10/10 score to 10 films."),
    "three-night-streak": ("Three-Night Run", "Log dated films 3 days in a row."),
    "seven-night-streak": ("Festival Week", "Log dated films 7 days in a row."),
    "first-dispatch": ("First Dispatch", "Share your first post or review in the community feed."),
    "first-follow": ("First Follow", "Follow your first cinephile in the community."),
    "first-follower": ("First Follower", "Earn your very first follower."),
    "curator-opening": ("Showcase Curator", "Publish your public showcase with at least 3 films."),
    "salon-regular": ("Salon Regular", "Reply to 5 different community posts."),
    "columnist": ("Film Columnist", "Share 10 posts or film reviews in the community."),
    "applauded-critic": ("Applauded Voice", "Receive 25 total likes from the community."),
    "festival-headliner": ("Voice of the Hall", "Earn 100 total likes, or 20+ likes on a single post."),
    "cinephile-circle": ("Cinephile Circle", "Gather a community of 10 followers."),
    "silent-archaeologist": ("Celluloid Archaeologist", "Watch a classic released before 1960."),
    "epic-endurance": ("Epic Endurance", "Finish an epic film running 3+ hours."),
    "harsh-critic": ("Ruthless Critic", "Dare to give a 1/10 or 2/10 rating."),
    "midnight-chills": ("Midnight Screening", "Watch 5 Horror or Thriller films."),
    "perfect-balance": ("Clean Slate", "Watch 10+ films with zero left in your watchlist."),
    "monthly-binge": ("Box Office Month", "Log 10+ dated films in a single month."),
    "spoiler-guardian": ("Spoiler Guardian", "Share your first spoiler-tagged review or post."),
    "film-envoy": ("Film Envoy", "Send 3 different film cards to friends via DM."),
    "open-library": ("Open Library", "Publish at least 1 custom 3D shelf on your public profile."),
}

_TIER_RANK = {"secret": 4, "gold": 3, "silver": 2, "bronze": 1}
_DATE_RE = re.compile(r"^(\d{4})-(\d{2})(?:-(\d{2}))?")
_HORROR_THRILLER = frozenset(
    {"horror", "thriller", "korku", "gerilim", "terror", "suspense", "horreur", "skräck"}
)


def _longest_streak(dates_set):
    if not dates_set:
        return 0
    ordered = sorted(dates_set)
    best = cur = 1
    for i in range(1, len(ordered)):
        if (ordered[i] - ordered[i - 1]).days == 1:
            cur += 1
            if cur > best:
                best = cur
        else:
            cur = 1
    return best


def compute_achievements(db, stats=None, rows=None, custom_shelves_count=None, social_stats=None):
    """Compute all 36 achievement progress & unlock states for the active library."""
    if rows is None:
        rows = db.query(
            "SELECT status, rating, note, watched_date, year, runtime, genre, "
            "director, cast_list, entities_json "
            "FROM movies WHERE deleted_at IS NULL"
        )
    if custom_shelves_count is None:
        try:
            shelf_rows = db.query("SELECT COUNT(*) AS cnt FROM shelves")
            custom_shelves_count = int(shelf_rows[0]["cnt"]) if shelf_rows else 0
        except Exception:
            custom_shelves_count = 0

    watched = 0
    watchlist = 0
    rated = 0
    with_notes = 0
    ten_count = 0
    has_harsh_rating = False
    total_minutes = 0
    longest_runtime = 0
    has_pre_1960 = False
    horror_thriller_count = 0
    watched_decades = set()
    watched_genres = set()
    ym_counts = {}
    exact_dates = set()
    dir_counts = {}
    act_counts = {}
    need_people = not (stats and ("top_directors" in stats or "top_actors" in stats))

    for row in rows:
        is_watched = row["status"] == "Watched"
        if is_watched:
            watched += 1
        elif row["status"] == "Watchlist":
            watchlist += 1

        rating = row["rating"]
        if type(rating) is int and 1 <= rating <= 10:
            rated += 1
            if rating == 10:
                ten_count += 1
            if rating <= 2:
                has_harsh_rating = True

        if isinstance(row["note"], str) and row["note"].strip():
            with_notes += 1

        if is_watched:
            rt = row["runtime"]
            if type(rt) is int and 0 < rt <= 1440:
                total_minutes += rt
                if rt > longest_runtime:
                    longest_runtime = rt
            rel_year = row["year"]
            if type(rel_year) is int and 1800 <= rel_year <= 2200:
                watched_decades.add(rel_year // 10 * 10)
                if rel_year < 1960:
                    has_pre_1960 = True

            is_ht = False
            for part in (row["genre"] or "").split(","):
                g = part.strip().casefold()
                if g:
                    watched_genres.add(g)
                    if g in _HORROR_THRILLER:
                        is_ht = True
            if is_ht:
                horror_thriller_count += 1

            m = _DATE_RE.match((row["watched_date"] or "").strip())
            if m:
                ym = f"{m[1]}-{m[2]}"
                ym_counts[ym] = ym_counts.get(ym, 0) + 1
                if m[3]:
                    try:
                        exact_dates.add(date(int(m[1]), int(m[2]), int(m[3])))
                    except ValueError:
                        pass

            if need_people:
                raw_ent = None
                try:
                    ent_str = row["entities_json"]
                    if ent_str:
                        raw_ent = json.loads(ent_str)
                except Exception:
                    raw_ent = None
                for pid, name in _people(raw_ent, "directors", row["director"] if "director" in row.keys() else ""):
                    key = pid or name.casefold()
                    dir_counts[key] = dir_counts.get(key, 0) + 1
                for pid, name in _people(raw_ent, "cast", row["cast_list"] if "cast_list" in row.keys() else "", limit=CAST_DEPTH):
                    key = pid or name.casefold()
                    act_counts[key] = act_counts.get(key, 0) + 1

    if stats and isinstance(stats.get("overview"), dict) and "longest_streak" in stats["overview"]:
        longest_streak = int(stats["overview"]["longest_streak"] or 0)
    else:
        longest_streak = _longest_streak(exact_dates)

    if need_people:
        max_dir = max(dir_counts.values(), default=0)
        max_act = max(act_counts.values(), default=0)
    else:
        top_dirs = (stats or {}).get("top_directors") or []
        top_acts = (stats or {}).get("top_actors") or []
        max_dir = int(top_dirs[0]["count"]) if top_dirs else 0
        max_act = int(top_acts[0]["count"]) if top_acts else 0
    eff_minutes = (stats or {}).get("totals", {}).get("total_minutes", total_minutes)
    total_hours = int(eff_minutes or 0) // 60
    peak_single_month = max(ym_counts.values(), default=0)

    s = social_stats if isinstance(social_stats, dict) else None

    def _snum(key):
        if not s:
            return 0
        try:
            return max(0, int(s.get(key) or 0))
        except (TypeError, ValueError):
            return 0

    s_posts = _snum("posts_count")
    s_likes_total = _snum("likes_received_total")
    s_best_post = _snum("best_single_post_likes")
    s_spoilers = _snum("spoiler_posts_count")
    s_replied = _snum("distinct_replied_posts")
    s_following = _snum("following_count")
    s_followers = _snum("followers_count")
    s_dm_films = _snum("dm_film_cards_sent")
    s_public = bool(s and s.get("is_public_showcase"))
    s_showcase_films = _snum("showcase_films_count") if s_public else 0
    s_shared_shelves = _snum("shared_shelves_count") if s_public else 0

    progress_map = {
        "first-curtain": watched,
        "double-feature": watched,
        "silver-screen": watched,
        "golden-archive": watched,
        "century-club": watched,
        "grand-archivist": watched,
        "first-critic": rated,
        "journal-keeper": with_notes,
        "shelf-architect": max(0, int(custom_shelves_count or 0)),
        "time-traveler": len(watched_decades),
        "genre-explorer": len(watched_genres),
        "marathon-50h": total_hours,
        "marathon-200h": total_hours,
        "auteur-devotee": max_dir,
        "star-follower": max_act,
        "masterpiece-hunter": ten_count,
        "three-night-streak": longest_streak,
        "seven-night-streak": longest_streak,
        "first-dispatch": s_posts,
        "first-follow": s_following,
        "first-follower": s_followers,
        "curator-opening": s_showcase_films,
        "salon-regular": s_replied,
        "columnist": s_posts,
        "applauded-critic": s_likes_total,
        "festival-headliner": 100 if s_best_post >= 20 else s_likes_total,
        "cinephile-circle": s_followers,
        "silent-archaeologist": 1 if has_pre_1960 else 0,
        "epic-endurance": 1 if longest_runtime >= 180 else 0,
        "harsh-critic": 1 if has_harsh_rating else 0,
        "midnight-chills": horror_thriller_count,
        "perfect-balance": 1 if (watched >= 10 and watchlist == 0) else 0,
        "monthly-binge": peak_single_month,
        "spoiler-guardian": s_spoilers,
        "film-envoy": s_dm_films,
        "open-library": s_shared_shelves,
    }

    items = []
    tier_counts = {"bronze": 0, "silver": 0, "gold": 0, "secret": 0}
    unlocked_count = 0
    for d in ACHIEVEMENT_DEFS:
        raw_cur = max(0, int(progress_map[d["id"]]))
        unlocked = raw_cur >= d["target"]
        pct = 100 if unlocked else min(99, round(raw_cur * 100 / d["target"]))
        title, desc = ACHIEVEMENT_META[d["id"]]
        if unlocked:
            unlocked_count += 1
            tier_counts[d["tier"]] += 1
        items.append(
            {
                **d,
                "social": bool(d.get("social")),
                "title": title,
                "description": desc,
                "current": min(raw_cur, d["target"]),
                "raw_current": raw_cur,
                "pct": pct,
                "unlocked": unlocked,
            }
        )

    total = len(items)
    return {
        "items": items,
        "unlocked_count": unlocked_count,
        "total_count": total,
        "completion_pct": round(unlocked_count * 100 / total) if total else 0,
        "tier_counts": tier_counts,
        "has_social_stats": bool(s),
    }


def resolve_showcase_badges(achievements, preferred_ids=None):
    by_id = {item["id"]: item for item in (achievements or {}).get("items", ())}
    picked = []
    seen = set()
    for raw_id in preferred_ids or ():
        if len(picked) >= MAX_SHOWCASE_BADGES:
            break
        item = by_id.get(raw_id)
        if item and item["unlocked"] and item["id"] not in seen:
            seen.add(item["id"])
            picked.append(item)
    if not picked:
        ranked = sorted(
            (i for i in (achievements or {}).get("items", ()) if i["unlocked"]),
            key=lambda x: (-_TIER_RANK[x["tier"]], -x["target"]),
        )
        picked = ranked[:MAX_SHOWCASE_BADGES]
    return picked


def load_showcase_badge_ids(db):
    try:
        rows = db.query("SELECT value FROM settings WHERE key='showcase_badges'")
        if not rows:
            return []
        parsed = json.loads(rows[0]["value"] or "[]")
        if not isinstance(parsed, list):
            return []
        return [x for x in parsed if isinstance(x, str) and x in ACHIEVEMENT_IDS][:MAX_SHOWCASE_BADGES]
    except Exception:
        return []


def save_showcase_badge_ids(db, badge_ids):
    clean = []
    seen = set()
    for item in badge_ids or ():
        if isinstance(item, str) and item in ACHIEVEMENT_IDS and item not in seen:
            seen.add(item)
            clean.append(item)
            if len(clean) >= MAX_SHOWCASE_BADGES:
                break
    with db.connect(write=True) as con:
        con.execute(
            "INSERT OR REPLACE INTO settings(key,value) VALUES ('showcase_badges',?)",
            (json.dumps(clean),),
        )
    return clean
