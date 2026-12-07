import {TMDB_GENRES,genreLabel} from './locales-meta.mjs';

export const MAX_SHELVES = 15;
export const RECORD_KEY_RE = /^(?:tmdb:[1-9]\d{0,9}|custom:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

// Identical genre distinctiveness priority to native storage.py so PC, Android and Web match.
export const SHELF_GENRE_PRIORITY = [
  ['Animation', 'Animasyon', 16, ['animation', 'animasyon']],
  ['Documentary', 'Belgesel', 99, ['documentary', 'belgesel']],
  ['Horror', 'Korku', 27, ['horror', 'korku']],
  ['Science Fiction', 'Bilim Kurgu', 878, ['science fiction', 'sci-fi', 'scifi', 'bilim kurgu', 'bilim-kurgu']],
  ['Fantasy', 'Fantastik', 14, ['fantasy', 'fantastik']],
  ['Western', 'Western', 37, ['western']],
  ['War', 'Savaş', 10752, ['war', 'savaş', 'savas']],
  ['Music', 'Müzik', 10402, ['music', 'müzik', 'muzik', 'musical', 'müzikal']],
  ['Romance', 'Romantik', 10749, ['romance', 'romantik']],
  ['Mystery', 'Gizem', 9648, ['mystery', 'gizem']],
  ['Crime', 'Suç', 80, ['crime', 'suç', 'suc']],
  ['Comedy', 'Komedi', 35, ['comedy', 'komedi']],
  ['Action', 'Aksiyon', 28, ['action', 'aksiyon']],
  ['Thriller', 'Gerilim', 53, ['thriller', 'gerilim']],
  ['History', 'Tarih', 36, ['history', 'tarih']],
  ['Family', 'Aile', 10751, ['family', 'aile']],
  ['Adventure', 'Macera', 12, ['adventure', 'macera']],
  ['Drama', 'Dram', 18, ['drama', 'dram']],
  ['TV Movie', 'TV Filmi', 10770, ['tv movie', 'tv filmi']],
];

const ID_TO_KEY = new Map(SHELF_GENRE_PRIORITY.map(([k, , id]) => [id, k]));
const KEY_RANK = new Map(SHELF_GENRE_PRIORITY.map(([k], idx) => [k, idx]));
const ALIAS_TO_KEY = new Map();
const CANONICAL_GENRE_NAMES = new Set();
for (const [key, tr, id, aliases] of SHELF_GENRE_PRIORITY) {
  ALIAS_TO_KEY.set(key.toLowerCase(), key);
  CANONICAL_GENRE_NAMES.add(key.toLowerCase());
  CANONICAL_GENRE_NAMES.add(tr.toLowerCase());
  for (const a of aliases) ALIAS_TO_KEY.set(a, key);
  const allLangs = TMDB_GENRES[id];
  if (allLangs) {
    for (const label of Object.values(allLangs)) {
      const low = label.toLowerCase();
      ALIAS_TO_KEY.set(low, key);
      CANONICAL_GENRE_NAMES.add(low);
    }
  }
}

export function isGenreShelfName(name) {
  const norm = String(name || '').replace(/\s+/g, ' ').trim().toLowerCase();
  return Boolean(norm && CANONICAL_GENRE_NAMES.has(norm));
}

export function genreShelfLabel(key, locale = 'tr') {
  return genreLabel(key, locale) || key;
}

export function extractMovieGenres(entry, meta) {
  const found = [];
  const seen = new Set();
  const push = key => {
    if (key && !seen.has(key)) { seen.add(key); found.push(key); }
  };
  if (Array.isArray(meta?.genres)) {
    for (const g of meta.genres) {
      if (g && typeof g === 'object') {
        push(ID_TO_KEY.get(Number(g.id)) || ALIAS_TO_KEY.get(String(g.name || '').trim().toLowerCase()));
      } else if (typeof g === 'string') {
        push(ALIAS_TO_KEY.get(g.trim().toLowerCase()));
      }
    }
  }
  if (Array.isArray(meta?.genre_ids)) {
    for (const id of meta.genre_ids) push(ID_TO_KEY.get(Number(id)));
  }
  const textGenre = entry?.data?.custom?.genre || meta?.genre || '';
  if (typeof textGenre === 'string' && textGenre.trim()) {
    for (const part of textGenre.replace(/[/·]/g, ',').split(',')) {
      const norm = part.trim().toLowerCase().replace(/\s+/g, ' ');
      if (norm) push(ALIAS_TO_KEY.get(norm));
    }
  }
  return found;
}

export function normalizeShelves(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (const item of rawList.slice(0, MAX_SHELVES)) {
    if (!item || typeof item !== 'object') continue;
    const name = String(item.name || '').replace(/[\x00-\x1f\x7f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) continue;
    const keys = [];
    const seen = new Set();
    for (const rk of Array.isArray(item.record_keys) ? item.record_keys.slice(0, 500) : []) {
      if (typeof rk === 'string' && RECORD_KEY_RE.test(rk) && !seen.has(rk)) {
        seen.add(rk);
        keys.push(rk);
      }
    }
    const kind = item.kind === 'genre' || item.kind === 'custom'
      ? item.kind
      : (isGenreShelfName(name) ? 'genre' : 'custom');
    out.push({ name, kind, record_keys: keys });
  }
  return out;
}

export function serializeShelvesForCloud(rawList) {
  return normalizeShelves(rawList).map(sh => ({
    name: sh.name,
    record_keys: sh.record_keys,
  }));
}

export function ownerMapExcluding(shelves, excludeIndex) {
  const owners = new Map();
  const list = shelves || [];
  const active = list[excludeIndex];
  if (!active || active.kind !== 'genre') return owners;
  list.forEach((sh, idx) => {
    if (idx === excludeIndex || sh.kind !== 'genre') return;
    for (const rk of sh.record_keys || []) {
      if (!owners.has(rk)) owners.set(rk, { shelfIndex: idx, shelfName: sh.name });
    }
  });
  return owners;
}

export function setShelfKeysExclusive(shelves, shelfIndex, recordKeys, { move = false } = {}) {
  const next = normalizeShelves(shelves);
  if (shelfIndex < 0 || shelfIndex >= next.length) {
    return { ok: false, error: 'Shelf not found.', shelves: next, conflicts: [] };
  }
  const cleanKeys = [];
  const seen = new Set();
  for (const rk of Array.isArray(recordKeys) ? recordKeys.slice(0, 500) : []) {
    if (typeof rk === 'string' && RECORD_KEY_RE.test(rk) && !seen.has(rk)) {
      seen.add(rk);
      cleanKeys.push(rk);
    }
  }
  if (next[shelfIndex].kind === 'genre') {
    const owners = ownerMapExcluding(next, shelfIndex);
    const conflicts = [];
    for (const rk of cleanKeys) {
      const owner = owners.get(rk);
      if (owner) conflicts.push({ record_key: rk, shelfIndex: owner.shelfIndex, shelfName: owner.shelfName });
    }
    if (conflicts.length && !move) {
      return { ok: false, error: 'conflict', shelves: next, conflicts };
    }
    if (conflicts.length && move) {
      const moving = new Set(conflicts.map(c => c.record_key));
      for (let i = 0; i < next.length; i++) {
        if (i === shelfIndex || next[i].kind !== 'genre') continue;
        next[i] = { ...next[i], record_keys: next[i].record_keys.filter(rk => !moving.has(rk)) };
      }
    }
  }
  next[shelfIndex] = { ...next[shelfIndex], record_keys: cleanKeys };
  return { ok: true, shelves: next, conflicts: [] };
}

export function genreShelfBuckets(entries, metaByKey, shelves, locale = 'tr') {
  const placed = new Set();
  for (const sh of normalizeShelves(shelves)) {
    if (sh.kind !== 'genre') continue;
    for (const rk of sh.record_keys || []) placed.add(rk);
  }
  const stats = new Map();
  for (const [key] of SHELF_GENRE_PRIORITY) {
    stats.set(key, {
      key,
      label: genreShelfLabel(key, locale),
      primary_unplaced: 0,
      matching_unplaced: 0,
      total_count: 0,
      already_placed: 0,
    });
  }
  let unplaced_total = 0;
  for (const entry of entries || []) {
    if (!entry?.data || entry.data.deleted_at) continue;
    const isPlaced = placed.has(entry.key);
    if (!isPlaced) unplaced_total++;
    const keys = extractMovieGenres(entry, metaByKey?.get?.(entry.key) || metaByKey?.[entry.key] || null);
    if (!keys.length) continue;
    const primary = keys.reduce((best, k) => (KEY_RANK.get(k) < KEY_RANK.get(best) ? k : best), keys[0]);
    for (const k of keys) {
      const s = stats.get(k);
      s.total_count++;
      if (isPlaced) s.already_placed++;
      else s.matching_unplaced++;
    }
    if (!isPlaced) stats.get(primary).primary_unplaced++;
  }
  const categories = [...stats.values()]
    .filter(item => item.total_count > 0)
    .sort((a, b) =>
      (b.primary_unplaced - a.primary_unplaced)
      || (b.matching_unplaced - a.matching_unplaced)
      || (b.total_count - a.total_count)
      || (KEY_RANK.get(a.key) - KEY_RANK.get(b.key))
    );
  return { categories, unplaced_total, placed_total: placed.size };
}

export function createCategoryShelves(shelves, entries, metaByKey, genreKeys, locale = 'tr') {
  const validKeys = [];
  const seen = new Set();
  for (const raw of Array.isArray(genreKeys) ? genreKeys : []) {
    const norm = String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const key = ALIAS_TO_KEY.get(norm);
    if (key && !seen.has(key)) { seen.add(key); validKeys.push(key); }
  }
  if (!validKeys.length) {
    return { ok: false, error: 'choose_genre', shelves: normalizeShelves(shelves) };
  }
  const next = normalizeShelves(shelves);
  const placed = new Set();
  const byNormName = new Map();
  next.forEach((sh, idx) => {
    byNormName.set(sh.name.toLowerCase(), idx);
    if (sh.kind === 'genre') {
      for (const rk of sh.record_keys) placed.add(rk);
    }
  });

  const buckets = new Map(validKeys.map(k => [k, []]));
  const selectedSet = new Set(validKeys);
  const single = validKeys.length === 1;
  for (const entry of entries || []) {
    if (!entry?.data || entry.data.deleted_at || placed.has(entry.key)) continue;
    const mkeys = extractMovieGenres(entry, metaByKey?.get?.(entry.key) || metaByKey?.[entry.key] || null)
      .filter(k => selectedSet.has(k));
    if (!mkeys.length) continue;
    const chosen = single
      ? validKeys[0]
      : mkeys.reduce((best, k) => (KEY_RANK.get(k) < KEY_RANK.get(best) ? k : best), mkeys[0]);
    buckets.get(chosen).push(entry.key);
  }

  const activeKeys = validKeys.filter(k => buckets.get(k).length > 0);
  if (!activeKeys.length) {
    return { ok: false, error: 'all_placed', shelves: next };
  }
  const newNeeded = activeKeys.filter(k => !byNormName.has(genreShelfLabel(k, locale).toLowerCase())).length;
  if (next.length + newNeeded > MAX_SHELVES) {
    return { ok: false, error: 'max_shelves', shelves: next };
  }

  activeKeys.sort((a, b) => (buckets.get(b).length - buckets.get(a).length) || (KEY_RANK.get(a) - KEY_RANK.get(b)));
  let createdCount = 0;
  let assignedCount = 0;
  let firstShelfIndex = null;

  for (const key of activeKeys) {
    const label = genreShelfLabel(key, locale);
    const norm = label.toLowerCase();
    let idx = byNormName.get(norm);
    if (idx === undefined) {
      idx = next.length;
      next.push({ name: label, kind: 'genre', record_keys: [] });
      byNormName.set(norm, idx);
      createdCount++;
    } else if (next[idx].kind !== 'genre') {
      next[idx] = { ...next[idx], kind: 'genre' };
    }
    if (firstShelfIndex === null) firstShelfIndex = idx;
    const room = Math.max(0, 500 - next[idx].record_keys.length);
    const toAdd = buckets.get(key).slice(0, room);
    if (toAdd.length) {
      const existingSet = new Set(next[idx].record_keys);
      const uniqueAdd = toAdd.filter(rk => !existingSet.has(rk));
      next[idx] = { ...next[idx], record_keys: [...next[idx].record_keys, ...uniqueAdd] };
      assignedCount += uniqueAdd.length;
    }
  }

  return {
    ok: true,
    shelves: next,
    created_count: createdCount,
    assigned_count: assignedCount,
    first_shelf_index: firstShelfIndex,
  };
}
