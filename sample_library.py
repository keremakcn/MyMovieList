"""Curated read-only Sample Library for fresh signed-out Android first-launch preview.

Never inserts rows into SQLite or syncs to the cloud. Resets immediately when the
user signs in, creates an account, adds a real film, or taps "Continue as guest".
"""

import json

_IMG_POSTER = "https://image.tmdb.org/t/p/w500"
_IMG_BACKDROP = "https://image.tmdb.org/t/p/w780"

SAMPLE_SEEDS = (
    {
        "tmdb_id": 157336,
        "original_language": "en",
        "title_en": "Interstellar",
        "title_tr": "Yıldızlararası",
        "year": 2014,
        "runtime": 169,
        "score_percent": 85,
        "genre": "Adventure, Drama, Science Fiction",
        "director": "Christopher Nolan",
        "cast_list": "Matthew McConaughey, Anne Hathaway, Michael Caine, Jessica Chastain",
        "poster": "/yQvGrMoipbRoddT0ZR8tPoR7NfX.jpg",
        "backdrop": "/8sNiAPPYU14PUepFNeSNGUTiHW.jpg",
        "status": "Watched",
        "rating": 10,
        "favorite": 1,
        "watched_date": "2026-10-18",
        "note_tr": "Hans Zimmer’ın org tınıları ve zaman göreliliği sahnesi hâlâ tüylerimi diken diken ediyor.",
        "note_en": "Hans Zimmer’s organ score and the docking sequence still give me chills every time.",
    },
    {
        "tmdb_id": 693134,
        "original_language": "en",
        "title_en": "Dune: Part Two",
        "title_tr": "Dune: Çöl Gezegeni Bölüm İki",
        "year": 2024,
        "runtime": 167,
        "score_percent": 81,
        "genre": "Science Fiction, Adventure",
        "director": "Denis Villeneuve",
        "cast_list": "Timothée Chalamet, Zendaya, Rebecca Ferguson, Javier Bardem",
        "poster": "/6izwz7rsy95ARzTR3poZ8H6c5pp.jpg",
        "backdrop": "/eZ239CUp1d6OryZEBPnO2n87gMG.jpg",
        "status": "Watched",
        "rating": 9,
        "favorite": 1,
        "watched_date": "2026-11-06",
        "note_tr": "Çölün ölçeği ve ses tasarımı sinema salonunu tek başına dolduruyor.",
        "note_en": "The sheer scale of Arrakis and the sound design command the entire screening room.",
    },
    {
        "tmdb_id": 155,
        "original_language": "en",
        "title_en": "The Dark Knight",
        "title_tr": "Kara Şövalye",
        "year": 2008,
        "runtime": 152,
        "score_percent": 85,
        "genre": "Action, Thriller, Crime",
        "director": "Christopher Nolan",
        "cast_list": "Christian Bale, Heath Ledger, Aaron Eckhart, Michael Caine",
        "poster": "/qJ2tW6WMUDux911r6m7haRef0WH.jpg",
        "backdrop": "/cfT29Im5VDvjE0RpyKOSdCKZal7.jpg",
        "status": "Watched",
        "rating": 10,
        "favorite": 1,
        "watched_date": "2026-09-25",
        "note_tr": "Süper kahraman kalıbını aşıp şehir ölçeğinde kusursuz bir suç gerilimine dönüşüyor.",
        "note_en": "Transcends the genre into a razor-sharp urban crime thriller.",
    },
    {
        "tmdb_id": 238,
        "original_language": "en",
        "title_en": "The Godfather",
        "title_tr": "Baba",
        "year": 1972,
        "runtime": 175,
        "score_percent": 87,
        "genre": "Drama, Crime",
        "director": "Francis Ford Coppola",
        "cast_list": "Marlon Brando, Al Pacino, James Caan, Robert Duvall",
        "poster": "/3bhkrj58Vtu7enYsRolD1fZdja1.jpg",
        "backdrop": "/ejdD20cdHNFAYAN2DlqPToXKyzx.jpg",
        "status": "Watched",
        "rating": 10,
        "favorite": 1,
        "watched_date": "2026-05-15",
        "note_tr": "Işık gölge kullanımı ve aile trajedisi hâlâ sinemanın zirvesi.",
        "note_en": "Chiaroscuro lighting and family tragedy remain the gold standard of cinema.",
    },
    {
        "tmdb_id": 427008,
        "original_language": "tr",
        "title_en": "Dağ II",
        "title_tr": "Dağ II",
        "year": 2016,
        "runtime": 135,
        "score_percent": 75,
        "genre": "War, Drama",
        "director": "Alper Çağlar",
        "cast_list": "Çağlar Ertuğrul, Ufuk Bayraktar, Murat Serezli, Ahu Türkpençe",
        "poster": "/dYCqrxuCuzhfgbYJbO2HN4zTeqa.jpg",
        "backdrop": "/89FKPLdMaANvYwYVOl6Ta8Ndacg.jpg",
        "status": "Watched",
        "rating": 9,
        "favorite": 1,
        "watched_date": "2026-10-19",
        "note_tr": "Gerçekçi sahne atmosferi ve silah arkadaşlığı duygusu Türk sinemasında ayrı bir yerde.",
        "note_en": "Gritty realism and brotherhood set it apart in modern Turkish cinema.",
    },
    {
        "tmdb_id": 27205,
        "original_language": "en",
        "title_en": "Inception",
        "title_tr": "Başlangıç",
        "year": 2010,
        "runtime": 148,
        "score_percent": 84,
        "genre": "Action, Science Fiction, Crime",
        "director": "Christopher Nolan",
        "cast_list": "Leonardo DiCaprio, Joseph Gordon-Levitt, Ken Watanabe, Tom Hardy",
        "poster": "/ljsZTbVsrQSqZgWeep2B1QiDKuh.jpg",
        "backdrop": "/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg",
        "status": "Watched",
        "rating": 9,
        "favorite": 1,
        "watched_date": "2026-08-14",
        "note_tr": "Katmanlı kurgu ve koridor sahnesinin ritmi bir an bile düşmüyor.",
        "note_en": "Layered editing and that zero-gravity hallway sequence never lose momentum.",
    },
    {
        "tmdb_id": 496243,
        "original_language": "ko",
        "title_en": "Parasite",
        "title_tr": "Parazit",
        "year": 2019,
        "runtime": 133,
        "score_percent": 85,
        "genre": "Comedy, Thriller, Drama",
        "director": "Bong Joon Ho",
        "cast_list": "Song Kang-ho, Lee Sun-kyun, Cho Yeo-jeong, Choi Woo-shik",
        "poster": "/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg",
        "backdrop": "/hiKmpZMGZsrkA3cdce8a7Dpos1j.jpg",
        "status": "Watched",
        "rating": 10,
        "favorite": 1,
        "watched_date": "2026-11-14",
        "note_tr": "Sınıf ayrımını mimari ve merdivenler üzerinden anlatan keskin bir kara mizah.",
        "note_en": "Flawless dark satire telling class divide through architecture and staircases.",
    },
    {
        "tmdb_id": 872585,
        "original_language": "en",
        "title_en": "Oppenheimer",
        "title_tr": "Oppenheimer",
        "year": 2023,
        "runtime": 181,
        "score_percent": 80,
        "genre": "Drama, History, War",
        "director": "Christopher Nolan",
        "cast_list": "Cillian Murphy, Emily Blunt, Matt Damon, Robert Downey Jr.",
        "poster": "/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg",
        "backdrop": "/neeNHeXjMF5fXoCJRsOmkNGC7q.jpg",
        "status": "Watched",
        "rating": 8,
        "favorite": 0,
        "watched_date": "2026-07-19",
        "note_tr": "Üç saatlik bir biyografiyi gerilim filmi temposunda nefes almadan izletiyor.",
        "note_en": "Turns a three-hour biographical drama into a breathless thriller.",
    },
    {
        "tmdb_id": 569094,
        "original_language": "en",
        "title_en": "Spider-Man: Across the Spider-Verse",
        "title_tr": "Örümcek-Adam: Örümcek-Evrenine Geçiş",
        "year": 2023,
        "runtime": 140,
        "score_percent": 83,
        "genre": "Animation, Action, Adventure",
        "director": "Justin K. Thompson, Kemp Powers",
        "cast_list": "Shameik Moore, Hailee Steinfeld, Oscar Isaac, Brian Tyree Henry",
        "poster": "/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg",
        "backdrop": "/kVd3a9YeLGkoeR50jGEXM6EqseS.jpg",
        "status": "Watched",
        "rating": 9,
        "favorite": 0,
        "watched_date": "2026-10-03",
        "note_tr": "Her kare elle boyanmış bir sanat kitabı sayfası gibi akıyor.",
        "note_en": "Every single frame moves like a hand-painted art book brought to life.",
    },
    {
        "tmdb_id": 335984,
        "original_language": "en",
        "title_en": "Blade Runner 2049",
        "title_tr": "Blade Runner 2049: Bıçak Sırtı",
        "year": 2017,
        "runtime": 164,
        "score_percent": 76,
        "genre": "Science Fiction, Drama",
        "director": "Denis Villeneuve",
        "cast_list": "Ryan Gosling, Harrison Ford, Ana de Armas, Dave Bautista",
        "poster": "/gajva2L0rPYkEWjzgFlBXCAVBE5.jpg",
        "backdrop": "/gNdLJU9TxrpGx4dkZidjys3fyy0.jpg",
        "status": "Watched",
        "rating": 8,
        "favorite": 0,
        "watched_date": "2026-06-24",
        "note_tr": "Roger Deakins’in sisli turuncu kadrajları tek başına bir sergi niteliğinde.",
        "note_en": "Roger Deakins’ amber haze compositions are a gallery exhibition in motion.",
    },
    {
        "tmdb_id": 244786,
        "original_language": "en",
        "title_en": "Whiplash",
        "title_tr": "Whiplash",
        "year": 2014,
        "runtime": 107,
        "score_percent": 84,
        "genre": "Drama, Music, Thriller",
        "director": "Damien Chazelle",
        "cast_list": "Miles Teller, J.K. Simmons, Paul Reiser, Melissa Benoist",
        "poster": "/7fn624j5lj3xTme2SgiLCeuedmO.jpg",
        "backdrop": "/fRGxZuo7jJUWQsVg9PREb98Aclp.jpg",
        "status": "Watchlist",
        "rating": None,
        "favorite": 0,
        "watched_date": None,
        "note_tr": "",
        "note_en": "",
    },
    {
        "tmdb_id": 129,
        "original_language": "ja",
        "title_en": "Spirited Away",
        "title_tr": "Ruhların Kaçışı",
        "year": 2001,
        "runtime": 125,
        "score_percent": 85,
        "genre": "Animation, Family, Fantasy",
        "director": "Hayao Miyazaki",
        "cast_list": "Rumi Hiiragi, Miyu Irino, Mari Natsuki, Takashi Naito",
        "poster": "/jUo8cNmU400WtZiJss45HNXlQ2e.jpg",
        "backdrop": "/dyJvKsNs2KP8qQnAXbRwDjblViy.jpg",
        "status": "Watchlist",
        "rating": None,
        "favorite": 0,
        "watched_date": None,
        "note_tr": "",
        "note_en": "",
    },
)


def sample_movies(locale="en", title_language="original"):
    """Build virtual movie dicts matching catalog.present() shape for sample mode."""
    is_tr = locale == "tr"
    use_localized = is_tr and title_language == "localized"
    items = []
    total = len(SAMPLE_SEEDS)
    for idx, seed in enumerate(SAMPLE_SEEDS):
        if use_localized or seed["original_language"] == "tr":
            title = seed["title_tr"] if is_tr else seed["title_en"]
        else:
            title = seed["title_en"]
        search_terms = {seed["title_en"], seed["title_tr"]}
        entities = {
            "directors": [{"id": None, "name": d.strip()} for d in seed["director"].split(",") if d.strip()],
            "cast": [{"id": None, "name": c.strip()} for c in seed["cast_list"].split(",") if c.strip()],
            "companies": [],
        }
        items.append(
            {
                # Use tmdb_id as virtual id so any stat/drilldown link cleanly maps to /catalog_movie/<tmdb_id>
                "id": seed["tmdb_id"],
                "tmdb_id": seed["tmdb_id"],
                "title": title,
                "search_title": " ".join(sorted(search_terms)),
                "year": seed["year"],
                "genre": seed["genre"],
                "runtime": seed["runtime"],
                "director": seed["director"],
                "cast_list": seed["cast_list"],
                "score_percent": seed["score_percent"],
                "poster_path": f"{_IMG_POSTER}{seed['poster']}",
                "backdrop_url": f"{_IMG_BACKDROP}{seed['backdrop']}",
                "status": seed["status"],
                "rating": seed["rating"],
                "favorite": seed["favorite"],
                "watched_date": seed["watched_date"],
                "note": (seed["note_tr"] if is_tr else seed["note_en"]) or "",
                "entities_json": json.dumps(entities, ensure_ascii=False),
                "order_key": f"sample:{total - idx:04d}",
                "metadata_pending": False,
                "shelf_extra": False,
                "is_sample": True,
            }
        )
    return items


def sample_shelves(locale="en"):
    """Curated read-only sample custom shelves demonstrating 3D shelf grouping."""
    from i18n import get_translations

    catalog = get_translations(locale)
    return [
        {
            "id": 1,
            "name": catalog.get("Sci-Fi Masterpieces", "Sci-Fi Masterpieces"),
            "position": 0,
            "movie_ids": [157336, 693134, 27205, 335984],
            "count": 4,
        },
        {
            "id": 2,
            "name": catalog.get("All-Time Classics", "All-Time Classics"),
            "position": 1,
            "movie_ids": [238, 155, 496243, 427008],
            "count": 4,
        },
    ]


def sample_library_stats(movies):
    ratings = [m["rating"] for m in movies if type(m.get("rating")) is int]
    return {
        "total": len(movies),
        "watched": sum(1 for m in movies if m["status"] == "Watched"),
        "watchlist": sum(1 for m in movies if m["status"] == "Watchlist"),
        "favorites": sum(1 for m in movies if m.get("favorite")),
        "average": round(sum(ratings) / len(ratings), 1) if ratings else None,
        "trash": 0,
    }


def filter_sample_movies(movies, shelves, *, status="all", shelf_id=None, query="", sort=""):
    filtered = list(movies)
    if status in ("Watchlist", "Watched"):
        filtered = [m for m in filtered if m["status"] == status]
    elif status == "favorite":
        filtered = [m for m in filtered if m.get("favorite")]
    if shelf_id is not None:
        shelf_obj = next((s for s in shelves if s["id"] == shelf_id), None)
        if shelf_obj:
            order_map = {mid: idx for idx, mid in enumerate(shelf_obj["movie_ids"])}
            filtered = [m for m in filtered if m["id"] in order_map]
            if not sort:
                filtered.sort(key=lambda m: order_map.get(m["id"], 999))
    q = (query or "").strip().casefold()
    if q:
        filtered = [
            m
            for m in filtered
            if q in (m.get("title") or "").casefold()
            or q in (m.get("search_title") or "").casefold()
        ]
    if sort == "rating":
        filtered.sort(key=lambda m: (m.get("rating") is None, -(m.get("rating") or 0)))
    elif sort == "year":
        filtered.sort(key=lambda m: (m.get("year") is None, -(m.get("year") or 0)))
    elif sort == "title":
        filtered.sort(key=lambda m: (m.get("title") or "").casefold())
    return filtered
