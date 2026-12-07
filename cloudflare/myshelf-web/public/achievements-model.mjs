// Pure deterministic Cinema Achievements engine for MyShelf Web PWA (24 badges, 4 tiers).
// Counts both dated & undated archive films for collection/taste badges,
// and dated watches only for streak/monthly calendar badges.

export const ACHIEVEMENT_DEFS = [
  // Group A — Collection & Archive
  { id: 'first-curtain', tier: 'bronze', category: 'archive', target: 1, secret: false },
  { id: 'double-feature', tier: 'bronze', category: 'archive', target: 10, secret: false },
  { id: 'silver-screen', tier: 'silver', category: 'archive', target: 25, secret: false },
  { id: 'golden-archive', tier: 'silver', category: 'archive', target: 50, secret: false },
  { id: 'century-club', tier: 'gold', category: 'archive', target: 100, secret: false },
  { id: 'grand-archivist', tier: 'gold', category: 'archive', target: 250, secret: false },

  // Group B — Taste, Time & Craft
  { id: 'first-critic', tier: 'bronze', category: 'craft', target: 5, secret: false },
  { id: 'journal-keeper', tier: 'bronze', category: 'craft', target: 5, secret: false },
  { id: 'shelf-architect', tier: 'bronze', category: 'craft', target: 1, secret: false },
  { id: 'time-traveler', tier: 'silver', category: 'craft', target: 5, secret: false },
  { id: 'genre-explorer', tier: 'silver', category: 'craft', target: 8, secret: false },
  { id: 'marathon-50h', tier: 'silver', category: 'craft', target: 50, secret: false },

  // Group C — Mastery & Rhythm
  { id: 'marathon-200h', tier: 'gold', category: 'rhythm', target: 200, secret: false },
  { id: 'auteur-devotee', tier: 'silver', category: 'rhythm', target: 5, secret: false },
  { id: 'star-follower', tier: 'silver', category: 'rhythm', target: 5, secret: false },
  { id: 'masterpiece-hunter', tier: 'gold', category: 'rhythm', target: 10, secret: false },
  { id: 'three-night-streak', tier: 'bronze', category: 'rhythm', target: 3, secret: false },
  { id: 'seven-night-streak', tier: 'gold', category: 'rhythm', target: 7, secret: false },

  // Group D — Social & Community (signed-in accounts)
  { id: 'first-dispatch', tier: 'bronze', category: 'social', target: 1, secret: false, social: true },
  { id: 'first-follow', tier: 'bronze', category: 'social', target: 1, secret: false, social: true },
  { id: 'first-follower', tier: 'bronze', category: 'social', target: 1, secret: false, social: true },
  { id: 'curator-opening', tier: 'bronze', category: 'social', target: 3, secret: false, social: true },
  { id: 'salon-regular', tier: 'silver', category: 'social', target: 5, secret: false, social: true },
  { id: 'columnist', tier: 'silver', category: 'social', target: 10, secret: false, social: true },
  { id: 'applauded-critic', tier: 'silver', category: 'social', target: 25, secret: false, social: true },
  { id: 'festival-headliner', tier: 'gold', category: 'social', target: 100, secret: false, social: true },
  { id: 'cinephile-circle', tier: 'gold', category: 'social', target: 10, secret: false, social: true },

  // Group E — Hidden Secret Achievements (???)
  { id: 'silent-archaeologist', tier: 'secret', category: 'secret', target: 1, secret: true },
  { id: 'epic-endurance', tier: 'secret', category: 'secret', target: 1, secret: true },
  { id: 'harsh-critic', tier: 'secret', category: 'secret', target: 1, secret: true },
  { id: 'midnight-chills', tier: 'secret', category: 'secret', target: 5, secret: true },
  { id: 'perfect-balance', tier: 'secret', category: 'secret', target: 1, secret: true },
  { id: 'monthly-binge', tier: 'secret', category: 'secret', target: 10, secret: true },
  { id: 'spoiler-guardian', tier: 'secret', category: 'secret', target: 1, secret: true, social: true },
  { id: 'film-envoy', tier: 'secret', category: 'secret', target: 3, secret: true, social: true },
  { id: 'open-library', tier: 'secret', category: 'secret', target: 1, secret: true, social: true },
];

export const ACHIEVEMENT_IDS = new Set(ACHIEVEMENT_DEFS.map(d => d.id));
export const MAX_SHOWCASE_BADGES = 3;

const TIER_RANK = { secret: 4, gold: 3, silver: 2, bronze: 1 };
const DATE_RE = /^(\d{4})-(\d{2})(?:-(\d{2}))?/;
const HORROR_THRILLER_IDS = new Set([27, 53]);
const HORROR_THRILLER_NAMES = new Set([
  'horror', 'thriller', 'korku', 'gerilim', 'terror', 'suspense', 'horreur', 'epouvante', 'skr\u00e4ck',
]);

function metaForEntry(entry, metadataMap, lang) {
  if (!entry?.key?.startsWith('tmdb:')) return null;
  const id = entry.key.slice(5);
  return metadataMap[`${lang}:${id}`] || metadataMap[`en:${id}`] || metadataMap[`tr:${id}`] || null;
}

function yearOfEntry(entry, meta) {
  const customYear = entry?.data?.custom?.year;
  if (Number.isInteger(customYear) && customYear >= 1800 && customYear <= 2200) return customYear;
  const rel = meta?.release_date;
  if (typeof rel === 'string' && /^\d{4}/.test(rel)) {
    const y = Number(rel.slice(0, 4));
    if (y >= 1800 && y <= 2200) return y;
  }
  return null;
}

function genreSetForEntry(entry, meta) {
  const out = new Set();
  let isHorrorThriller = false;
  if (Array.isArray(meta?.genres)) {
    for (const g of meta.genres) {
      if (HORROR_THRILLER_IDS.has(Number(g?.id))) isHorrorThriller = true;
      const name = String(g?.name || '').trim().toLowerCase();
      if (name) {
        out.add(name);
        if (HORROR_THRILLER_NAMES.has(name)) isHorrorThriller = true;
      }
    }
  } else if (Array.isArray(meta?.genre_ids)) {
    for (const gid of meta.genre_ids) {
      const n = Number(gid);
      if (Number.isInteger(n) && n > 0) {
        out.add('gid:' + n);
        if (HORROR_THRILLER_IDS.has(n)) isHorrorThriller = true;
      }
    }
  }
  const customGenre = entry?.data?.custom?.genre;
  if (typeof customGenre === 'string' && customGenre.trim()) {
    for (const part of customGenre.split(',')) {
      const low = part.trim().toLowerCase();
      if (low) {
        out.add(low);
        if (HORROR_THRILLER_NAMES.has(low)) isHorrorThriller = true;
      }
    }
  }
  return { genres: out, isHorrorThriller };
}

export function computeAchievements(entries, metadataMap = {}, stats = null, { lang = 'en', customShelvesCount = 0, socialStats = null } = {}) {
  const rawList = Array.isArray(entries) ? entries : Object.values(entries || {});
  const active = rawList.filter(x => x && x.data && !x.data.deleted_at);

  let watched = 0;
  let watchlist = 0;
  let rated = 0;
  let withNotes = 0;
  let tenCount = 0;
  let hasHarshRating = false;
  let totalMinutes = 0;
  let longestRuntime = 0;
  let hasPre1960 = false;
  let horrorThrillerCount = 0;
  const watchedDecades = new Set();
  const watchedGenres = new Set();
  const ymCounts = new Map();
  const dayEpochs = new Set();
  const dirCounts = new Map();
  const actCounts = new Map();
  const needPeople = !stats || (!Array.isArray(stats.topDirectors) && !Array.isArray(stats.topActors));

  for (const entry of active) {
    const d = entry.data;
    const meta = metaForEntry(entry, metadataMap, lang);
    const isWatched = d.status === 'Watched';
    if (isWatched) watched++;
    else if (d.status === 'Watchlist') watchlist++;

    if (Number.isInteger(d.rating) && d.rating >= 1 && d.rating <= 10) {
      rated++;
      if (d.rating === 10) tenCount++;
      if (d.rating <= 2) hasHarshRating = true;
    }
    if (typeof d.note === 'string' && d.note.trim()) withNotes++;

    if (isWatched) {
      const rt = Number(meta?.runtime);
      if (Number.isFinite(rt) && rt > 0 && rt <= 1440) {
        const cleanRt = Math.round(rt);
        totalMinutes += cleanRt;
        if (cleanRt > longestRuntime) longestRuntime = cleanRt;
      }
      const relYear = yearOfEntry(entry, meta);
      if (relYear !== null) {
        watchedDecades.add(Math.floor(relYear / 10) * 10);
        if (relYear < 1960) hasPre1960 = true;
      }
      const { genres, isHorrorThriller } = genreSetForEntry(entry, meta);
      for (const g of genres) watchedGenres.add(g);
      if (isHorrorThriller) horrorThrillerCount++;

      if (typeof d.watched_date === 'string') {
        const m = DATE_RE.exec(d.watched_date.trim());
        if (m) {
          const ym = `${m[1]}-${m[2]}`;
          ymCounts.set(ym, (ymCounts.get(ym) || 0) + 1);
          if (m[3]) {
            const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
            if (dt.getUTCFullYear() === Number(m[1]) && dt.getUTCMonth() === Number(m[2]) - 1 && dt.getUTCDate() === Number(m[3])) {
              dayEpochs.add(Math.floor(dt.getTime() / 86400000));
            }
          }
        }
      }

      if (needPeople) {
        const seenDirs = new Set();
        const crew = Array.isArray(meta?.credits?.crew) ? meta.credits.crew : [];
        for (const c of crew) {
          if (c?.job === 'Director' && c?.name) {
            const k = c.id ? `id:${c.id}` : String(c.name).trim().toLowerCase();
            if (k && !seenDirs.has(k)) { seenDirs.add(k); dirCounts.set(k, (dirCounts.get(k) || 0) + 1); }
          }
        }
        if (!seenDirs.size && typeof d.custom?.director === 'string') {
          for (const part of d.custom.director.split(',')) {
            const k = part.trim().toLowerCase();
            if (k && !seenDirs.has(k)) { seenDirs.add(k); dirCounts.set(k, (dirCounts.get(k) || 0) + 1); }
          }
        }
        const seenActs = new Set();
        const cast = Array.isArray(meta?.credits?.cast) ? meta.credits.cast.slice(0, 10) : [];
        for (const c of cast) {
          if (c?.name) {
            const k = c.id ? `id:${c.id}` : String(c.name).trim().toLowerCase();
            if (k && !seenActs.has(k)) { seenActs.add(k); actCounts.set(k, (actCounts.get(k) || 0) + 1); }
          }
        }
      }
    }
  }

  // Longest dated watch streak
  let longestStreak = 0;
  if (stats?.overview && typeof stats.overview.longestStreak === 'number') {
    longestStreak = stats.overview.longestStreak;
  } else if (dayEpochs.size) {
    const sorted = [...dayEpochs].sort((a, b) => a - b);
    let cur = 1;
    longestStreak = 1;
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === sorted[i - 1] + 1) { cur++; if (cur > longestStreak) longestStreak = cur; }
      else cur = 1;
    }
  }

  const maxDirectorCount = needPeople
    ? (dirCounts.size ? Math.max(...dirCounts.values()) : 0)
    : (stats?.topDirectors?.length ? (stats.topDirectors[0].count || 0) : 0);
  const maxActorCount = needPeople
    ? (actCounts.size ? Math.max(...actCounts.values()) : 0)
    : (stats?.topActors?.length ? (stats.topActors[0].count || 0) : 0);
  const totalHours = Math.floor((stats?.totals?.totalMinutes ?? totalMinutes) / 60);
  const peakSingleMonth = ymCounts.size ? Math.max(...ymCounts.values()) : 0;

  const s = socialStats && typeof socialStats === 'object' ? socialStats : null;
  const sNum = k => Math.max(0, Number(s?.[k]) || 0);
  const sPosts = sNum('posts_count');
  const sLikesTotal = sNum('likes_received_total');
  const sBestPostLikes = sNum('best_single_post_likes');
  const sSpoilerPosts = sNum('spoiler_posts_count');
  const sRepliedPosts = sNum('distinct_replied_posts');
  const sFollowing = sNum('following_count');
  const sFollowers = sNum('followers_count');
  const sDmFilms = sNum('dm_film_cards_sent');
  const sShowcaseFilms = s?.is_public_showcase ? sNum('showcase_films_count') : 0;
  const sSharedShelves = s?.is_public_showcase ? sNum('shared_shelves_count') : 0;

  const progressMap = {
    'first-curtain': watched,
    'double-feature': watched,
    'silver-screen': watched,
    'golden-archive': watched,
    'century-club': watched,
    'grand-archivist': watched,
    'first-critic': rated,
    'journal-keeper': withNotes,
    'shelf-architect': Math.max(0, Number(customShelvesCount) || 0),
    'time-traveler': watchedDecades.size,
    'genre-explorer': watchedGenres.size,
    'marathon-50h': totalHours,
    'marathon-200h': totalHours,
    'auteur-devotee': maxDirectorCount,
    'star-follower': maxActorCount,
    'masterpiece-hunter': tenCount,
    'three-night-streak': longestStreak,
    'seven-night-streak': longestStreak,
    'first-dispatch': sPosts,
    'first-follow': sFollowing,
    'first-follower': sFollowers,
    'curator-opening': sShowcaseFilms,
    'salon-regular': sRepliedPosts,
    'columnist': sPosts,
    'applauded-critic': sLikesTotal,
    'festival-headliner': sBestPostLikes >= 20 ? 100 : sLikesTotal,
    'cinephile-circle': sFollowers,
    'silent-archaeologist': hasPre1960 ? 1 : 0,
    'epic-endurance': longestRuntime >= 180 ? 1 : 0,
    'harsh-critic': hasHarshRating ? 1 : 0,
    'midnight-chills': horrorThrillerCount,
    'perfect-balance': (watched >= 10 && watchlist === 0) ? 1 : 0,
    'monthly-binge': peakSingleMonth,
    'spoiler-guardian': sSpoilerPosts,
    'film-envoy': sDmFilms,
    'open-library': sSharedShelves,
  };

  const items = ACHIEVEMENT_DEFS.map(def => {
    const rawCurrent = Math.max(0, Number(progressMap[def.id]) || 0);
    const unlocked = rawCurrent >= def.target;
    const pct = unlocked ? 100 : Math.min(99, Math.round((rawCurrent / def.target) * 100));
    return {
      ...def,
      current: Math.min(rawCurrent, def.target),
      rawCurrent,
      pct,
      unlocked,
    };
  });

  const unlockedItems = items.filter(x => x.unlocked);
  const tierCounts = { bronze: 0, silver: 0, gold: 0, secret: 0 };
  for (const item of unlockedItems) tierCounts[item.tier] = (tierCounts[item.tier] || 0) + 1;

  return {
    items,
    unlockedCount: unlockedItems.length,
    totalCount: items.length,
    completionPct: items.length ? Math.round((unlockedItems.length / items.length) * 100) : 0,
    tierCounts,
    hasSocialStats: Boolean(s),
  };
}

export function resolveShowcaseBadges(achievements, preferredIds = []) {
  const byId = new Map((achievements?.items || []).map(x => [x.id, x]));
  const picked = [];
  const seen = new Set();
  for (const rawId of (Array.isArray(preferredIds) ? preferredIds : [])) {
    if (picked.length >= MAX_SHOWCASE_BADGES) break;
    const item = byId.get(rawId);
    if (item && item.unlocked && !seen.has(item.id)) {
      seen.add(item.id);
      picked.push(item);
    }
  }
  if (!picked.length) {
    // Smart default: top 3 rarest unlocked badges
    const ranked = (achievements?.items || [])
      .filter(x => x.unlocked)
      .sort((a, b) => (TIER_RANK[b.tier] - TIER_RANK[a.tier]) || (b.target - a.target));
    for (const item of ranked.slice(0, MAX_SHOWCASE_BADGES)) picked.push(item);
  }
  return picked;
}

export function detectNewUnlocks(storage, owner, achievements) {
  const key = 'mml_seen_badges_v1_' + String(owner || 'guest');
  const unlockedIds = (achievements?.items || []).filter(x => x.unlocked).map(x => x.id);
  let raw = null;
  try { raw = storage?.getItem?.(key); } catch {}
  if (raw === null || raw === undefined) {
    // Silent baseline on first load so existing archives don't flood toasts.
    try { storage?.setItem?.(key, JSON.stringify(unlockedIds)); } catch {}
    return [];
  }
  let seen;
  try {
    const parsed = JSON.parse(raw);
    seen = new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    seen = new Set();
  }
  const newlyUnlocked = (achievements?.items || []).filter(x => x.unlocked && !seen.has(x.id));
  if (newlyUnlocked.length) {
    for (const item of newlyUnlocked) seen.add(item.id);
    try { storage?.setItem?.(key, JSON.stringify([...seen])); } catch {}
  }
  return newlyUnlocked;
}
