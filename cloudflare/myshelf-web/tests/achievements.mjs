import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ACHIEVEMENT_DEFS,
  ACHIEVEMENT_IDS,
  MAX_SHOWCASE_BADGES,
  computeAchievements,
  resolveShowcaseBadges,
  detectNewUnlocks,
} from '../public/achievements-model.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const BADGES_DIR = path.join(PUBLIC_DIR, 'assets', 'badges');

function mkEntry(id, overrides = {}) {
  return {
    key: `tmdb:${id}`,
    data: {
      status: 'Watched',
      rating: null,
      favorite: false,
      note: '',
      watched_date: null,
      deleted_at: null,
      ...overrides,
    },
  };
}

function mkMeta(id, overrides = {}) {
  return {
    id,
    title: `Film ${id}`,
    release_date: '2020-05-01',
    runtime: 120,
    genres: [{ id: 18, name: 'Drama' }],
    credits: { crew: [], cast: [] },
    ...overrides,
  };
}

test('36 achievement definitions and 37 CSP-safe badge SVGs exist', () => {
  assert.equal(ACHIEVEMENT_DEFS.length, 36);
  assert.equal(ACHIEVEMENT_IDS.size, 36);
  assert.equal(ACHIEVEMENT_DEFS.filter(d => d.secret).length, 9);
  assert.equal(ACHIEVEMENT_DEFS.filter(d => d.social).length, 12);

  const expectedFiles = [...ACHIEVEMENT_DEFS.map(d => `${d.id}.svg`), 'secret-locked.svg'];
  for (const file of expectedFiles) {
    const full = path.join(BADGES_DIR, file);
    assert.ok(fs.existsSync(full), `Missing badge SVG: ${file}`);
    const raw = fs.readFileSync(full, 'utf8');
    assert.ok(raw.startsWith('<svg ') && raw.trim().endsWith('</svg>'), `Malformed SVG root: ${file}`);
    assert.ok(!/<script\b|<foreignObject\b|<style\b|<text\b/i.test(raw), `Forbidden tag in ${file}`);
  }

  const sw = fs.readFileSync(path.join(PUBLIC_DIR, 'sw.js'), 'utf8');
  assert.ok(sw.includes('/achievements-model.mjs'));
  assert.ok(sw.includes('/achievements-ui.mjs'));
  assert.ok(sw.includes('/assets/badges/'));
});

test('undated archive counts collection/taste badges but never streaks or monthly binge', () => {
  const entries = [];
  const meta = {};
  const decades = [1954, 1972, 1988, 1999, 2014];
  const genrePool = [
    { id: 28, name: 'Action' },
    { id: 12, name: 'Adventure' },
    { id: 16, name: 'Animation' },
    { id: 35, name: 'Comedy' },
    { id: 80, name: 'Crime' },
    { id: 18, name: 'Drama' },
    { id: 27, name: 'Horror' },
    { id: 53, name: 'Thriller' },
  ];

  for (let i = 1; i <= 12; i++) {
    entries.push(mkEntry(i, {
      rating: i === 1 ? 2 : (i <= 11 ? 10 : null),
      note: i <= 5 ? `Personal note #${i}` : '',
      watched_date: null, // completely undated!
    }));
    meta[`en:${i}`] = mkMeta(i, {
      release_date: `${decades[(i - 1) % decades.length]}-06-15`,
      runtime: i === 1 ? 205 : 260, // > 50h total & 1 epic >= 180m
      genres: [genrePool[(i - 1) % genrePool.length]],
      credits: {
        crew: i <= 5 ? [{ id: 501, name: 'Denis Villeneuve', job: 'Director' }] : [],
        cast: i <= 5 ? [{ id: 901, name: 'Rebecca Ferguson' }] : [],
      },
    });
  }

  const res = computeAchievements(entries, meta, null, { lang: 'en', customShelvesCount: 1 });
  const byId = Object.fromEntries(res.items.map(x => [x.id, x]));

  // Collection, craft & secret taste badges unlock from undated archive
  assert.equal(byId['first-curtain'].unlocked, true);
  assert.equal(byId['double-feature'].unlocked, true);
  assert.equal(byId['silver-screen'].unlocked, false);
  assert.equal(byId['first-critic'].unlocked, true);
  assert.equal(byId['journal-keeper'].unlocked, true);
  assert.equal(byId['shelf-architect'].unlocked, true);
  assert.equal(byId['time-traveler'].unlocked, true);
  assert.equal(byId['genre-explorer'].unlocked, true);
  assert.equal(byId['marathon-50h'].unlocked, true);
  assert.equal(byId['auteur-devotee'].unlocked, true);
  assert.equal(byId['star-follower'].unlocked, true);
  assert.equal(byId['masterpiece-hunter'].unlocked, true);
  assert.equal(byId['silent-archaeologist'].unlocked, true);
  assert.equal(byId['epic-endurance'].unlocked, true);
  assert.equal(byId['harsh-critic'].unlocked, true);
  assert.equal(byId['perfect-balance'].unlocked, true);

  // Dated-only badges MUST stay locked for undated films!
  assert.equal(byId['three-night-streak'].unlocked, false);
  assert.equal(byId['seven-night-streak'].unlocked, false);
  assert.equal(byId['monthly-binge'].unlocked, false);
});

test('dated streaks and monthly binge unlock cleanly', () => {
  const entries = [];
  const meta = {};
  for (let day = 1; day <= 10; day++) {
    const dd = String(day).padStart(2, '0');
    entries.push(mkEntry(100 + day, { watched_date: `2026-03-${dd}` }));
    meta[`en:${100 + day}`] = mkMeta(100 + day, {
      genres: day <= 5 ? [{ id: 27, name: 'Horror' }] : [{ id: 18, name: 'Drama' }],
    });
  }

  const res = computeAchievements(entries, meta, null, { lang: 'en' });
  const byId = Object.fromEntries(res.items.map(x => [x.id, x]));
  assert.equal(byId['three-night-streak'].unlocked, true);
  assert.equal(byId['seven-night-streak'].unlocked, true);
  assert.equal(byId['monthly-binge'].unlocked, true);
  assert.equal(byId['midnight-chills'].unlocked, true);
});

test('resolveShowcaseBadges honors pinned unlocked badges and falls back to rarest 3', () => {
  const entries = [
    mkEntry(1, { rating: 1, watched_date: '2026-02-01' }),
    mkEntry(2, { watched_date: '2026-02-02' }),
    mkEntry(3, { watched_date: '2026-02-03' }),
  ];
  const meta = {
    'en:1': mkMeta(1, { release_date: '1952-01-01', runtime: 195 }),
    'en:2': mkMeta(2),
    'en:3': mkMeta(3),
  };
  const ach = computeAchievements(entries, meta, null, { lang: 'en' });

  // Smart default: top 3 rarest unlocked (secret > gold > silver > bronze)
  const fallback = resolveShowcaseBadges(ach, []);
  assert.equal(fallback.length, MAX_SHOWCASE_BADGES);
  assert.ok(fallback.every(b => b.tier === 'secret'), 'Expected 3 secret badges first');

  // Explicit preferred list ignores locked/unknown IDs
  const pinned = resolveShowcaseBadges(ach, ['first-curtain', 'grand-archivist', 'three-night-streak']);
  assert.deepEqual(pinned.map(b => b.id), ['first-curtain', 'three-night-streak']);
});

test('detectNewUnlocks records silent baseline first, then pops only newly unlocked badges', () => {
  const store = new Map();
  const mockStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };

  const initial = computeAchievements([mkEntry(1)], { 'en:1': mkMeta(1) }, null, { lang: 'en' });
  const firstRun = detectNewUnlocks(mockStorage, 'u1', initial);
  assert.deepEqual(firstRun, [], 'First load must stay silent');

  // Now earn a brand-new badge (harsh-critic)
  const next = computeAchievements([mkEntry(1, { rating: 2 })], { 'en:1': mkMeta(1) }, null, { lang: 'en' });
  const secondRun = detectNewUnlocks(mockStorage, 'u1', next);
  assert.deepEqual(secondRun.map(x => x.id), ['harsh-critic']);

  // Calling again should not duplicate the toast
  const thirdRun = detectNewUnlocks(mockStorage, 'u1', next);
  assert.deepEqual(thirdRun, []);
});

test('all 12 social achievements stay locked for guests and unlock accurately from socialStats', () => {
  const guestRes = computeAchievements([], {}, null, { lang: 'en', socialStats: null });
  const guestById = Object.fromEntries(guestRes.items.map(x => [x.id, x]));
  assert.equal(guestRes.hasSocialStats, false);
  assert.equal(guestById['first-follow'].unlocked, false);
  assert.equal(guestById['cinephile-circle'].unlocked, false);
  assert.equal(guestById['film-envoy'].unlocked, false);

  const partial = computeAchievements([], {}, null, {
    lang: 'en',
    socialStats: {
      posts_count: 1,
      likes_received_total: 22,
      best_single_post_likes: 20, // unlocks festival-headliner via 20+ single post!
      spoiler_posts_count: 1,
      distinct_replied_posts: 5,
      following_count: 1,
      followers_count: 9, // 9 < 10 -> cinephile-circle stays locked!
      dm_film_cards_sent: 3,
      is_public_showcase: true,
      showcase_films_count: 3,
      shared_shelves_count: 1,
    },
  });
  const pById = Object.fromEntries(partial.items.map(x => [x.id, x]));
  assert.equal(pById['first-dispatch'].unlocked, true);
  assert.equal(pById['first-follow'].unlocked, true);
  assert.equal(pById['first-follower'].unlocked, true);
  assert.equal(pById['curator-opening'].unlocked, true);
  assert.equal(pById['salon-regular'].unlocked, true);
  assert.equal(pById['columnist'].unlocked, false);
  assert.equal(pById['applauded-critic'].unlocked, false);
  assert.equal(pById['festival-headliner'].unlocked, true);
  assert.equal(pById['cinephile-circle'].unlocked, false);
  assert.equal(pById['spoiler-guardian'].unlocked, true);
  assert.equal(pById['film-envoy'].unlocked, true);
  assert.equal(pById['open-library'].unlocked, true);

  // Reach 10 followers, 10 posts, 25 likes -> all 12 social badges unlocked!
  const full = computeAchievements([], {}, null, {
    lang: 'en',
    socialStats: {
      posts_count: 10,
      likes_received_total: 25,
      best_single_post_likes: 20,
      spoiler_posts_count: 1,
      distinct_replied_posts: 5,
      following_count: 1,
      followers_count: 10,
      dm_film_cards_sent: 3,
      is_public_showcase: true,
      showcase_films_count: 3,
      shared_shelves_count: 1,
    },
  });
  const fById = Object.fromEntries(full.items.map(x => [x.id, x]));
  assert.equal(fById['columnist'].unlocked, true);
  assert.equal(fById['applauded-critic'].unlocked, true);
  assert.equal(fById['cinephile-circle'].unlocked, true);
});
