"""Starter film picker curated catalog, TMDB fetchers, and batch save helpers."""

from __future__ import annotations

import json
import re
from threading import Thread

from discovery import GENRES, valid_movies
from i18n import get_locale_meta
from tmdb_client import TMDBError, image_url

STARTER_TABS = ("popular", "classics", "trending", "local", "turkish")
MAX_STARTER_SAVE = 80
_POSTER_URL_RE = re.compile(
    r"^https://image\.tmdb\.org/t/p/w(?:185|342|500)/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)$"
)
_POSTER_PATH_RE = re.compile(r"^/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)$")

# Verified iconic films for instant offline / fallback rendering.
STARTER_FALLBACK_FILMS = (
    {
        "id": 27205,
        "title": "Inception",
        "tr_title": "Başlangıç",
        "year": 2010,
        "poster_path": "/xlaY2zyzMfkhk0HSC5VUwzoZPU1.jpg",
        "tr_poster_path": "/xn0Kcg4e6p0mLxVS3nAWhNmW2Ni.jpg",
        "genre_ids": [28, 878, 12],
        "vote_average": 8.4,
        "original_language": "en",
    },
    {
        "id": 157336,
        "title": "Interstellar",
        "tr_title": "Yıldızlararası",
        "year": 2014,
        "poster_path": "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
        "genre_ids": [12, 18, 878],
        "vote_average": 8.4,
        "original_language": "en",
    },
    {
        "id": 155,
        "title": "The Dark Knight",
        "tr_title": "Kara Şövalye",
        "year": 2008,
        "poster_path": "/qJ2tW6WMUDux911r6m7haRef0WH.jpg",
        "genre_ids": [18, 28, 80, 53],
        "vote_average": 8.5,
        "original_language": "en",
    },
    {
        "id": 680,
        "title": "Pulp Fiction",
        "tr_title": "Ucuz Roman",
        "year": 1994,
        "poster_path": "/vQWk5YBFWF4bZaofAbv0tShwBvQ.jpg",
        "tr_poster_path": "/AgY33Wtg4737MhYopJSFyKWhKsO.jpg",
        "genre_ids": [53, 80, 35],
        "vote_average": 8.5,
        "original_language": "en",
    },
    {
        "id": 238,
        "title": "The Godfather",
        "tr_title": "Baba",
        "year": 1972,
        "poster_path": "/3bhkrj58Vtu7enYsRolD1fZdja1.jpg",
        "genre_ids": [18, 80],
        "vote_average": 8.7,
        "original_language": "en",
    },
    {
        "id": 603,
        "title": "The Matrix",
        "tr_title": "Matrix",
        "year": 1999,
        "poster_path": "/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg",
        "genre_ids": [28, 878],
        "vote_average": 8.2,
        "original_language": "en",
    },
    {
        "id": 550,
        "title": "Fight Club",
        "tr_title": "Dövüş Kulübü",
        "year": 1999,
        "poster_path": "/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg",
        "genre_ids": [18, 53],
        "vote_average": 8.4,
        "original_language": "en",
    },
    {
        "id": 496243,
        "title": "Parasite",
        "tr_title": "Parazit",
        "year": 2019,
        "poster_path": "/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg",
        "genre_ids": [35, 53, 18],
        "vote_average": 8.5,
        "original_language": "ko",
    },
    {
        "id": 693134,
        "title": "Dune: Part Two",
        "tr_title": "Dune: Çöl Gezegeni Bölüm İki",
        "year": 2024,
        "poster_path": "/6izwz7rsy95ARzTR3poZ8H6c5pp.jpg",
        "genre_ids": [878, 12],
        "vote_average": 8.2,
        "original_language": "en",
    },
    {
        "id": 278,
        "title": "The Shawshank Redemption",
        "tr_title": "Esaretin Bedeli",
        "year": 1994,
        "poster_path": "/9cqNxx0GxF0bflZmeSMuL5tnGzr.jpg",
        "genre_ids": [18, 80],
        "vote_average": 8.7,
        "original_language": "en",
    },
    {
        "id": 13,
        "title": "Forrest Gump",
        "tr_title": "Forrest Gump",
        "year": 1994,
        "poster_path": "/arw2vcBveWOVZr6pxd9XTd1TdQa.jpg",
        "genre_ids": [35, 18, 10749],
        "vote_average": 8.5,
        "original_language": "en",
    },
    {
        "id": 122,
        "title": "The Lord of the Rings: The Return of the King",
        "tr_title": "Yüzüklerin Efendisi: Kralın Dönüşü",
        "year": 2003,
        "poster_path": "/rCzpDGLbOoPwLjy3OAm5NUPOTrC.jpg",
        "genre_ids": [12, 14, 28],
        "vote_average": 8.5,
        "original_language": "en",
    },
    {
        "id": 872585,
        "title": "Oppenheimer",
        "tr_title": "Oppenheimer",
        "year": 2023,
        "poster_path": "/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg",
        "genre_ids": [18, 36],
        "vote_average": 8.1,
        "original_language": "en",
    },
    {
        "id": 807,
        "title": "Se7en",
        "tr_title": "Yedi",
        "year": 1995,
        "poster_path": "/191nKfP0ehp3uIvWqgPbFmI4lv9.jpg",
        "genre_ids": [80, 9648, 53],
        "vote_average": 8.4,
        "original_language": "en",
    },
    {
        "id": 32055,
        "title": "Hababam Sınıfı",
        "tr_title": "Hababam Sınıfı",
        "year": 1975,
        "poster_path": "/9V3G6S93qS16B9iG08fD5iS8F8u.jpg",
        "genre_ids": [35, 18],
        "vote_average": 8.5,
        "original_language": "tr",
    },
    {
        "id": 417384,
        "title": "Dağ II",
        "tr_title": "Dağ II",
        "year": 2016,
        "poster_path": "/48Q5Q8aP4lQ0oC2h0B17m7W6l7Q.jpg",
        "genre_ids": [18, 10752, 28],
        "vote_average": 8.1,
        "original_language": "tr",
    },
    {
        "id": 12444,
        "title": "Babam ve Oğlum",
        "tr_title": "Babam ve Oğlum",
        "year": 2005,
        "poster_path": "/bP9xF7g9q9lD3W6iH4D8t5R2M1K.jpg",
        "genre_ids": [18, 10751],
        "vote_average": 8.2,
        "original_language": "tr",
    },
    {
        "id": 13510,
        "title": "G.O.R.A.",
        "tr_title": "G.O.R.A.",
        "year": 2004,
        "poster_path": "/yJ2E2T2f9f8e8q9F1lP2v3Q2t1x.jpg",
        "genre_ids": [35, 878, 12],
        "vote_average": 7.9,
        "original_language": "tr",
    },
    {
        "id": 1417,
        "title": "El laberinto del fauno",
        "tr_title": "Pan'ın Labirenti",
        "year": 2006,
        "poster_path": None,
        "genre_ids": [14, 18, 10752],
        "vote_average": 7.8,
        "original_language": "es",
    },
    {
        "id": 265195,
        "title": "Relatos salvajes",
        "tr_title": "Asabiyim Ben",
        "year": 2014,
        "poster_path": None,
        "genre_ids": [18, 53, 35],
        "vote_average": 7.9,
        "original_language": "es",
    },
    {
        "id": 582,
        "title": "Das Leben der Anderen",
        "tr_title": "Başkalarının Hayatı",
        "year": 2006,
        "poster_path": None,
        "genre_ids": [18, 53],
        "vote_average": 8.0,
        "original_language": "de",
    },
    {
        "id": 104,
        "title": "Lola rennt",
        "tr_title": "Koş Lola Koş",
        "year": 1998,
        "poster_path": None,
        "genre_ids": [28, 18, 53],
        "vote_average": 7.3,
        "original_language": "de",
    },
    {
        "id": 598,
        "title": "Cidade de Deus",
        "tr_title": "Tanrı Kent",
        "year": 2002,
        "poster_path": None,
        "genre_ids": [18, 80],
        "vote_average": 8.4,
        "original_language": "pt",
    },
    {
        "id": 7347,
        "title": "Tropa de Elite",
        "tr_title": "Özel Tim",
        "year": 2007,
        "poster_path": None,
        "genre_ids": [18, 28, 80],
        "vote_average": 8.1,
        "original_language": "pt",
    },
    {
        "id": 77338,
        "title": "Intouchables",
        "tr_title": "Can Dostum",
        "year": 2011,
        "poster_path": None,
        "genre_ids": [18, 35],
        "vote_average": 8.3,
        "original_language": "fr",
    },
    {
        "id": 194,
        "title": "Le Fabuleux Destin d'Amélie Poulain",
        "tr_title": "Amélie",
        "year": 2001,
        "poster_path": None,
        "genre_ids": [35, 10749],
        "vote_average": 7.9,
        "original_language": "fr",
    },
    {
        "id": 11216,
        "title": "Nuovo Cinema Paradiso",
        "tr_title": "Cennet Sineması",
        "year": 1988,
        "poster_path": None,
        "genre_ids": [18, 10749],
        "vote_average": 8.4,
        "original_language": "it",
    },
    {
        "id": 637,
        "title": "La vita è bella",
        "tr_title": "Hayat Güzeldir",
        "year": 1997,
        "poster_path": None,
        "genre_ids": [35, 18],
        "vote_average": 8.5,
        "original_language": "it",
    },
    {
        "id": 13310,
        "title": "Låt den rätte komma in",
        "tr_title": "Gir Kanıma",
        "year": 2008,
        "poster_path": None,
        "genre_ids": [27, 18],
        "vote_average": 7.5,
        "original_language": "sv",
    },
    {
        "id": 490,
        "title": "Det sjunde inseglet",
        "tr_title": "Yedinci Mühür",
        "year": 1957,
        "poster_path": None,
        "genre_ids": [14, 18],
        "vote_average": 8.2,
        "original_language": "sv",
    },
)


def _safe_poster_url(value):
    if not isinstance(value, str):
        return None
    raw = value.strip()
    if _POSTER_URL_RE.fullmatch(raw):
        return raw
    if _POSTER_PATH_RE.fullmatch(raw):
        return image_url(raw, "w342")
    return None


def _format_genre(genre_ids, translate):
    names = [translate(GENRES[gid]) for gid in (genre_ids or []) if gid in GENRES]
    return ", ".join(names[:3]) if names else None


def _fallback_cards(tab, query, locale, title_lang, translate):
    items = list(STARTER_FALLBACK_FILMS)
    meta = get_locale_meta(locale)
    if tab == "turkish":
        items = [m for m in items if m["original_language"] == "tr"]
    elif tab == "local":
        local_lang = meta.get("local_cinema_lang")
        local_items = [m for m in items if local_lang and m["original_language"] == local_lang]
        items = local_items or [m for m in items if m["original_language"] in ("en", "ko")]
    elif not query:
        items = [m for m in items if m["original_language"] in ("en", "ko", locale)]
    if query:
        needle = query.casefold()
        items = [
            m
            for m in items
            if needle in m["title"].casefold() or needle in m["tr_title"].casefold()
        ]
    cards = []
    for item in items:
        use_tr = (locale == "tr") and (
            item["original_language"] == "tr" or title_lang == "localized"
        )
        poster_path = (
            item.get("tr_poster_path") or item["poster_path"]
            if use_tr
            else item["poster_path"]
        )
        cards.append(
            {
                "tmdb_id": item["id"],
                "title": item["tr_title"] if use_tr else item["title"],
                "year": item["year"],
                "poster_url": image_url(poster_path, "w342") if poster_path else None,
                "genre": _format_genre(item["genre_ids"], translate),
                "score_percent": round(item["vote_average"] * 10),
            }
        )
    return cards


def fetch_starter_films(
    tmdb,
    catalog,
    db,
    translate,
    *,
    tab="popular",
    query="",
    page=1,
    locale="en",
    title_lang="original",
    provider_lang="en-US",
):
    clean_tab = tab if tab in STARTER_TABS else "popular"
    clean_query = (query or "").strip()[:120]
    clean_page = max(1, min(int(page), 10))
    fallback = False
    total_pages = 1
    try:
        if clean_query:
            raw_data = tmdb.get(
                "search/movie",
                query=clean_query,
                include_adult="false",
                language=provider_lang,
                page=clean_page,
            )
            raw_movies = valid_movies(raw_data.get("results", []))
            total_pages = int(raw_data.get("total_pages") or 1)
        elif clean_tab == "classics":
            raw_data = tmdb.get(
                "discover/movie",
                sort_by="vote_average.desc",
                include_adult="false",
                language=provider_lang,
                page=clean_page,
                **{"vote_count.gte": "4000"},
            )
            raw_movies = valid_movies(raw_data.get("results", []))
            total_pages = int(raw_data.get("total_pages") or 1)
        elif clean_tab == "trending":
            raw_data = tmdb.get(
                "trending/movie/week",
                language=provider_lang,
                page=clean_page,
            )
            raw_movies = valid_movies(raw_data.get("results", []))
            total_pages = int(raw_data.get("total_pages") or 1)
        elif clean_tab in ("local", "turkish"):
            meta = get_locale_meta("tr" if clean_tab == "turkish" else locale)
            if meta.get("has_local_cinema") and meta.get("local_cinema_lang"):
                raw_data = tmdb.get(
                    "discover/movie",
                    sort_by="vote_count.desc",
                    include_adult="false",
                    with_original_language=meta["local_cinema_lang"],
                    language=meta["tmdb"],
                    page=clean_page,
                    **{"vote_count.gte": "150"},
                )
            else:
                raw_data = tmdb.get(
                    "discover/movie",
                    sort_by="vote_count.desc",
                    include_adult="false",
                    language=provider_lang,
                    page=clean_page,
                    **{"vote_count.gte": "5000"},
                )
            raw_movies = valid_movies(raw_data.get("results", []))
            total_pages = int(raw_data.get("total_pages") or 1)
        else:
            raw_data = tmdb.get(
                "discover/movie",
                sort_by="vote_count.desc",
                include_adult="false",
                language=provider_lang,
                page=clean_page,
                **{"vote_count.gte": "5000"},
            )
            raw_movies = valid_movies(raw_data.get("results", []))
            total_pages = int(raw_data.get("total_pages") or 1)

        presented = catalog.present(
            raw_movies,
            locale,
            fetch=(locale != "en" and clean_tab not in ("local", "turkish")),
            title_language=title_lang,
        )
        cards = []
        for movie in presented:
            tid = movie.get("tmdb_id")
            if not tid:
                continue
            poster = movie.get("poster_url") or _safe_poster_url(
                movie.get("poster_path")
            )
            if not poster and not clean_query:
                continue
            cards.append(
                {
                    "tmdb_id": tid,
                    "title": movie.get("title") or f"TMDB #{tid}",
                    "year": movie.get("year"),
                    "poster_url": poster,
                    "genre": _format_genre(movie.get("genre_ids"), translate),
                    "score_percent": movie.get("score_percent"),
                }
            )
    except TMDBError:
        fallback = True
        total_pages = 1
        cards = (
            _fallback_cards(clean_tab, clean_query, locale, title_lang, translate)
            if clean_page == 1
            else []
        )

    membership = db.membership([c["tmdb_id"] for c in cards]) if cards else {}
    for card in cards:
        existing = membership.get(card["tmdb_id"])
        card["library_status"] = existing["status"] if existing else None

    return {
        "movies": cards,
        "page": clean_page,
        "has_more": (not fallback) and clean_page < min(total_pages, 10),
        "tab": clean_tab,
        "query": clean_query,
        "fallback": fallback,
    }


def save_starter_selections(
    items,
    *,
    db,
    active_db,
    active_catalog,
    media,
    queue_poster_download,
    testing=False,
):
    if not isinstance(items, list) or len(items) > MAX_STARTER_SAVE:
        raise ValueError("Choose up to 80 films.")

    deduped = []
    seen = set()
    for raw in items:
        if not isinstance(raw, dict):
            continue
        tid = raw.get("tmdb_id")
        if type(tid) is not int or not 1 <= tid <= 9_999_999_999:
            continue
        status = raw.get("status")
        if status not in ("Watched", "Watchlist"):
            continue
        if tid in seen:
            continue
        seen.add(tid)
        title = str(raw.get("title") or "").strip()[:200]
        year = raw.get("year")
        if type(year) is not int or not 1888 <= year <= 2100:
            year = None
        score = raw.get("score_percent")
        if type(score) is not int or not 0 <= score <= 100:
            score = None
        genre = str(raw.get("genre") or "").strip()[:120] or None
        poster = _safe_poster_url(raw.get("poster_url") or raw.get("poster_path"))
        deduped.append(
            {
                "tmdb_id": tid,
                "status": status,
                "title": title or f"TMDB #{tid}",
                "year": year,
                "poster_path": poster,
                "genre": genre,
                "score_percent": score,
            }
        )

    added = 0
    watched = 0
    watchlist = 0
    to_enrich = []
    for item in deduped:
        tid = item["tmdb_id"]
        status = item["status"]
        existing = db.query("SELECT id, deleted_at, status FROM movies WHERE tmdb_id=?", tid)
        if existing:
            row = existing[0]
            if row["deleted_at"]:
                db.restore(row["id"])
            if row["status"] != status:
                db.update_personal(row["id"], {"status": status})
        else:
            movie_id, created = db.add_tmdb(
                {
                    "tmdb_id": tid,
                    "title": item["title"],
                    "year": item["year"],
                    "genre": item["genre"],
                    "status": status,
                    "watched_date": None,
                    "poster_path": item["poster_path"],
                    "score_percent": item["score_percent"],
                }
            )
            if created:
                added += 1
                to_enrich.append((movie_id, tid, item["poster_path"]))
        if status == "Watched":
            watched += 1
        else:
            watchlist += 1

    if to_enrich and not testing:
        def _hydrate():
            for movie_id, tid, remote_poster in to_enrich:
                try:
                    details = active_catalog.details(tid)
                    poster_url = details.get("poster_url") or remote_poster
                    active_db.execute(
                        "UPDATE movies SET title=?, year=?, genre=?, overview=?, runtime=?, director=?, score_percent=?, cast_list=?, entities_json=?, poster_path=? WHERE id=? AND deleted_at IS NULL",
                        details.get("title"),
                        details.get("year"),
                        details.get("genre"),
                        details.get("overview"),
                        details.get("runtime"),
                        details.get("director"),
                        details.get("score_percent"),
                        ", ".join(details.get("cast") or []),
                        json.dumps(details.get("entities") or {}),
                        poster_url,
                        movie_id,
                    )
                    if poster_url:
                        queue_poster_download(active_db, movie_id, tid, poster_url)
                    if details.get("backdrop_url"):
                        media.queue("backdrop", tid, details["backdrop_url"])
                except Exception:
                    continue

        Thread(target=_hydrate, name="starter-hydrate", daemon=True).start()

    return {
        "added": added,
        "total_selected": len(deduped),
        "watched": watched,
        "watchlist": watchlist,
    }
