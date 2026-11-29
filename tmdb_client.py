"""Bounded TMDB cache and single-flight requests shared by all discovery views."""

import json
import math
import os
import re
import time
from collections import OrderedDict
from concurrent.futures import Future
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from threading import Lock, Thread
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

from version import APP_VERSION

RECOMMENDATION_FEATURES_VERSION = 2

GATEWAY_BASE_URL = "https://api.myshelf.cloud/3/"


class TMDBError(Exception):
    def __init__(self, message, status=502, retry_after=3):
        super().__init__(message)
        self.status = status
        self.retry_after = retry_after


class TMDBClient:
    def __init__(self, capacity=512, base_url=None):
        configured = (
            base_url
            or os.environ.get("MOVIE_WATCHLIST_GATEWAY_URL")
            or GATEWAY_BASE_URL
        )
        parts = urlsplit(configured)
        if (
            parts.scheme != "https"
            or not parts.hostname
            or parts.username
            or parts.password
            or parts.query
            or parts.fragment
            or parts.path not in ("", "/", "/3", "/3/")
        ):
            raise ValueError("Movie discovery requires a valid HTTPS gateway address.")
        self.base_url = configured.rstrip("/") + (
            "/" if parts.path.rstrip("/") == "/3" else "/3/"
        )
        self.capacity = capacity
        self.cache = OrderedDict()
        self.pending = {}
        self.lock = Lock()
        self.cooldown = {}

    def invalidate(self, path):
        with self.lock:
            for key in list(self.cache):
                if key[1] == path:
                    del self.cache[key]

    _SWR_PREFIXES = ("trending/",)
    _SWR_PATHS = frozenset({"movie/popular", "movie/top_rated", "movie/now_playing"})

    def get(self, path, **params):
        allow_stale = path in self._SWR_PATHS or path.startswith(self._SWR_PREFIXES)
        return self._get(path, params, allow_stale=allow_stale)

    def _get(self, path, params, *, allow_stale=False):
        key = (
            self.base_url,
            path,
            urlencode(sorted(params.items())),
        )
        now = time.monotonic()
        stale_data = None
        should_bg_refresh = False
        with self.lock:
            cached = self.cache.get(key)
            if cached and cached[0] > now:
                self.cache.move_to_end(key)
                if isinstance(cached[1], TMDBError):
                    raise cached[1]
                return cached[1]
            if (
                allow_stale
                and cached
                and not isinstance(cached[1], TMDBError)
                and (now - cached[0]) < 21600
            ):
                self.cache.move_to_end(key)
                stale_data = cached[1]
                if key not in self.pending and self.cooldown.get(key[0], 0) <= now:
                    self.pending[key] = Future()
                    should_bg_refresh = True
            else:
                if self.cooldown.get(key[0], 0) > now:
                    raise TMDBError(
                        "Movie discovery is busy. Please wait a moment and try again.", 429
                    )
                future = self.pending.get(key)
                owner = future is None
                if owner:
                    future = self.pending[key] = Future()
        if stale_data is not None:
            if should_bg_refresh:
                def _bg():
                    self._finish_fetch(key, path, params, self.pending.get(key))

                Thread(target=_bg, name="tmdb-swr", daemon=True).start()
            return stale_data
        if not owner:
            try:
                return future.result(timeout=15)
            except TimeoutError as error:
                raise TMDBError(
                    "Movie discovery is taking too long. Please try again."
                ) from error
        result = self._finish_fetch(key, path, params, future)
        if isinstance(result, TMDBError):
            raise result
        return result

    def _finish_fetch(self, key, path, params, future):
        try:
            result = self._request(path, params)
            if path.startswith("search/"):
                ttl = 300
            elif path.startswith("trending/") or path in (
                "movie/popular",
                "movie/top_rated",
                "movie/now_playing",
                "discover/movie",
            ):
                ttl = 1800
            else:
                ttl = 21600
        except TMDBError as error:
            result, ttl = error, error.retry_after
        except Exception:
            result, ttl = (
                TMDBError(
                    "Movie discovery returned an unexpected response. Please try again."
                ),
                3,
            )
        with self.lock:
            if isinstance(result, TMDBError) and result.status == 429:
                self.cooldown[key[0]] = time.monotonic() + ttl
            if not (
                isinstance(result, TMDBError)
                and key in self.cache
                and not isinstance(self.cache[key][1], TMDBError)
            ):
                self.cache[key] = (time.monotonic() + ttl, result)
                self.cache.move_to_end(key)
            while len(self.cache) > self.capacity:
                self.cache.popitem(last=False)
            self.pending.pop(key, None)
            if future is not None and not future.done():
                if isinstance(result, TMDBError):
                    future.set_exception(result)
                else:
                    future.set_result(result)
        return result

    def search_movies(self, query, *, year=None, language="en-US", page=1):
        params = {
            "query": query,
            "language": language,
            "include_adult": "false",
            "page": page,
        }
        if year is not None:
            params["year"] = str(year)
        data = self.get("search/movie", **params)
        results = data.get("results") if isinstance(data, dict) else []
        return [
            movie_summary(item)
            for item in (results if isinstance(results, list) else [])
            if isinstance(item, dict) and type(item.get("id")) is int and item["id"] > 0
        ]

    def _request(self, path, params):
        if (
            not path
            or path.startswith("/")
            or any(part in ("", ".", "..") for part in path.split("/"))
            or "?" in path
            or "#" in path
            or "\\" in path
        ):
            raise TMDBError("Invalid movie discovery request.", 400)
        if any(key in params for key in ("api_key", "access_token", "token")):
            raise TMDBError("Credentials are not accepted by movie discovery.", 400)
        req = Request(
            self.base_url + path + "?" + urlencode(params),
            headers={
                "Accept": "application/json",
                "User-Agent": f"MyMovieList/{APP_VERSION}",
            },
        )
        try:
            with urlopen(req, timeout=12) as response:
                data = json.load(response)
            if not isinstance(data, dict):
                raise ValueError("Expected an object")
            return data
        except HTTPError as error:
            if error.code in (401, 403):
                raise TMDBError(
                    "Movie discovery is temporarily unavailable. Please try again later.",
                    503,
                ) from error
            if error.code == 429:
                retry = error.headers.get("Retry-After", "10")
                try:
                    delay = max(1, int(retry))
                except ValueError:
                    try:
                        delay = max(
                            1,
                            (
                                parsedate_to_datetime(retry)
                                - datetime.now(timezone.utc)
                            ).total_seconds(),
                        )
                    except (ValueError, TypeError):
                        delay = 10
                raise TMDBError(
                    "Movie discovery is busy. Please wait a moment and try again.",
                    429,
                    delay,
                ) from error
            if error.code == 404:
                raise TMDBError(
                    "This item is no longer available on TMDB.", 404
                ) from error
            raise TMDBError(
                "Movie discovery is temporarily unavailable. Please try again."
            ) from error
        except (URLError, TimeoutError, OSError, ValueError) as error:
            raise TMDBError(
                "Could not reach movie discovery. Check your connection and try again. Your saved library is still available."
            ) from error


BACKDROP_PATH_RE = re.compile(r"^/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)$")
BACKDROP_URL_RE = re.compile(
    r"^https://image\.tmdb\.org/t/p/w1280/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)$"
)


def image_url(path, size="w342"):
    return (
        f"https://image.tmdb.org/t/p/{size}{path}"
        if isinstance(path, str) and BACKDROP_PATH_RE.fullmatch(path)
        else None
    )


def safe_backdrop_url(value):
    if not isinstance(value, str):
        return None
    if re.fullmatch(r"/posters/bg_[1-9]\d{0,9}\.jpg", value):
        return value
    if BACKDROP_PATH_RE.fullmatch(value):
        return f"https://image.tmdb.org/t/p/w1280{value}"
    if BACKDROP_URL_RE.fullmatch(value):
        return value
    return None


def person_metadata(person):
    popularity = person.get("popularity", 0)
    return {
        "portrait_url": image_url(person.get("profile_path"), "w185"),
        "popularity": min(100.0, popularity)
        if type(popularity) in (int, float)
        and math.isfinite(popularity)
        and popularity > 0
        else 0,
    }


def movie_summary(data):
    release = data.get("release_date") or ""
    genres = data.get("genre_ids")
    genres = genres if isinstance(genres, list) else []
    collection = data.get("belongs_to_collection")
    collection_backdrop = (
        collection.get("backdrop_path") if isinstance(collection, dict) else None
    )
    return {
        "tmdb_id": data["id"],
        "title": data.get("title") or "Untitled movie",
        "original_title": data.get("original_title") or "",
        "original_language": data.get("original_language") or "",
        "year": int(release[:4]) if release[:4].isdigit() else None,
        "poster_url": image_url(data.get("poster_path")),
        "backdrop_url": safe_backdrop_url(
            data.get("backdrop_path")
            or data.get("backdrop_url")
            or collection_backdrop
        ),
        "overview": data.get("overview") or "",
        "genre_ids": list(
            dict.fromkeys(gid for gid in genres if type(gid) is int and gid > 0)
        ),
        "score_percent": round((data.get("vote_average") or 0) * 10)
        if data.get("vote_count")
        else None,
    }


def movie_details(data):
    result = movie_summary(data)
    credits = data.get("credits") or {}
    people = [
        {
            "id": p["id"],
            "name": p["name"],
            "role": p.get("character") or p.get("job") or "",
            **person_metadata(p),
        }
        for p in credits.get("cast", [])
    ]

    def crew_members(jobs):
        members = {}
        for person in credits.get("crew", []):
            job = person.get("job")
            if job not in jobs:
                continue
            member = members.setdefault(
                person["id"],
                {
                    "id": person["id"],
                    "name": person["name"],
                    "roles": [],
                    **person_metadata(person),
                },
            )
            if job not in member["roles"]:
                member["roles"].append(job)
        return [
            dict(
                id=p["id"],
                name=p["name"],
                role=", ".join(p["roles"]),
                portrait_url=p["portrait_url"],
                popularity=p["popularity"],
            )
            for p in members.values()
        ]

    directors = crew_members({"Director"})
    writers = crew_members(
        {"Writer", "Screenplay", "Story", "Novel", "Characters", "Adaptation"}
    )
    producers = crew_members(
        {"Producer", "Executive Producer", "Co-Producer", "Associate Producer"}
    )
    companies = [
        {"id": c["id"], "name": c["name"]} for c in data.get("production_companies", [])
    ]
    result.update(
        genre=", ".join(g["name"] for g in data.get("genres", [])),
        genre_ids=[
            g["id"]
            for g in data.get("genres", [])
            if type(g.get("id")) is int and g["id"] > 0
        ],
        keyword_ids=[
            k["id"]
            for k in (data.get("keywords") or {}).get("keywords", [])
            if type(k.get("id")) is int and k["id"] > 0
        ],
        collection_id=(data.get("belongs_to_collection") or {}).get("id"),
        recommendation_features_version=RECOMMENDATION_FEATURES_VERSION,
        runtime=data.get("runtime"),
        director=", ".join(p["name"] for p in directors),
        cast=[p["name"] for p in people],
        entities={
            "cast": people,
            "directors": directors,
            "writers": writers,
            "producers": producers,
            "companies": companies,
        },
    )
    return result
