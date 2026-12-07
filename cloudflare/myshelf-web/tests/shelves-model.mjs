import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SHELVES,
  genreShelfBuckets,
  createCategoryShelves,
  setShelfKeysExclusive,
  serializeShelvesForCloud,
} from '../public/shelves-model.mjs';

test('shelves-model enforces 1-film=1-genre-shelf while custom shelves remain completely unrestricted', () => {
  assert.equal(MAX_SHELVES, 15);
  const entries = [
    { key: 'tmdb:157336', data: { deleted_at: null } }, // Interstellar: Adventure, Drama, Sci-Fi
    { key: 'tmdb:597', data: { deleted_at: null } },    // Titanic: Drama, Romance
    { key: 'tmdb:901563', data: { deleted_at: null } }, // Close: Drama
    { key: 'tmdb:329865', data: { deleted_at: null } }, // Arrival: Drama, Sci-Fi (on custom shelf)
  ];
  const meta = new Map([
    ['tmdb:157336', { genre_ids: [12, 18, 878] }],
    ['tmdb:597', { genres: [{ id: 18, name: 'Drama' }, { id: 10749, name: 'Romance' }] }],
    ['tmdb:901563', { genre_ids: [18] }],
    ['tmdb:329865', { genre_ids: [18, 878] }],
  ]);
  const initial = [{ name: 'Favoriler', kind: 'custom', record_keys: ['tmdb:329865'] }];

  // Films only on custom shelves still count as unplaced for genre auto-sort
  const buckets = genreShelfBuckets(entries, meta, initial, 'tr');
  assert.equal(buckets.placed_total, 0);
  assert.equal(buckets.unplaced_total, 4);

  const auto = createCategoryShelves(initial, entries, meta, ['Science Fiction', 'Romance', 'Drama'], 'tr');
  assert.equal(auto.ok, true);
  assert.equal(auto.created_count, 3);
  assert.equal(auto.assigned_count, 4);
  const byName = Object.fromEntries(auto.shelves.map(s => [s.name, s]));
  assert.equal(byName['Favoriler'].kind, 'custom');
  assert.deepEqual(byName['Favoriler'].record_keys, ['tmdb:329865']);
  assert.equal(byName['Bilim Kurgu'].kind, 'genre');
  assert.deepEqual(byName['Bilim Kurgu'].record_keys, ['tmdb:157336', 'tmdb:329865']);
  assert.equal(byName['Romantik'].kind, 'genre');
  assert.deepEqual(byName['Romantik'].record_keys, ['tmdb:597']);
  assert.equal(byName['Dram'].kind, 'genre');
  assert.deepEqual(byName['Dram'].record_keys, ['tmdb:901563']);

  // Genre-to-genre conflict rejected when move=false
  const favIdx = auto.shelves.findIndex(s => s.name === 'Favoriler');
  const dramaIdx = auto.shelves.findIndex(s => s.name === 'Dram');
  const scifiIdx = auto.shelves.findIndex(s => s.name === 'Bilim Kurgu');
  const blocked = setShelfKeysExclusive(auto.shelves, dramaIdx, ['tmdb:901563', 'tmdb:157336'], { move: false });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.conflicts.length, 1);
  assert.equal(blocked.conflicts[0].record_key, 'tmdb:157336');

  // Explicit move=true relocates between genre shelves WITHOUT touching custom shelves
  const moved = setShelfKeysExclusive(auto.shelves, dramaIdx, ['tmdb:901563', 'tmdb:157336', 'tmdb:329865'], { move: true });
  assert.equal(moved.ok, true);
  assert.deepEqual(moved.shelves[dramaIdx].record_keys, ['tmdb:901563', 'tmdb:157336', 'tmdb:329865']);
  assert.deepEqual(moved.shelves[scifiIdx].record_keys, []);
  assert.deepEqual(moved.shelves[favIdx].record_keys, ['tmdb:329865']);

  // Custom shelf accepts ANY film freely even if already on a genre shelf
  const freeCustom = setShelfKeysExclusive(moved.shelves, favIdx, ['tmdb:329865', 'tmdb:157336', 'tmdb:597'], { move: false });
  assert.equal(freeCustom.ok, true);
  assert.deepEqual(freeCustom.shelves[favIdx].record_keys, ['tmdb:329865', 'tmdb:157336', 'tmdb:597']);
  assert.deepEqual(freeCustom.shelves[dramaIdx].record_keys, ['tmdb:901563', 'tmdb:157336', 'tmdb:329865']);

  // Cloud serializer strips local-only `kind` to preserve Supabase JSONB contract
  const wire = serializeShelvesForCloud(freeCustom.shelves);
  for (const item of wire) {
    assert.deepEqual(Object.keys(item).sort(), ['name', 'record_keys']);
  }
});
