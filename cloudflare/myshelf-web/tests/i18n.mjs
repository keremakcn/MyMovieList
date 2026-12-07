import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SUPPORTED_LANGS,
  LOCALE_META,
  normalizeLang,
  parseAcceptLanguage,
  tmdbLang,
  intlLocale,
  giphyLang,
  genreLabel,
} from '../public/locales-meta.mjs';
import { en, loadLocale, translateKey } from '../public/strings.mjs';
import { displayMovieTitle } from '../public/library-model.mjs';

const PLACEHOLDER_RE = /\{[a-zA-Z0-9_]+\}/g;

test('all 8 locale packs load with 100% key and placeholder parity', async () => {
  assert.deepEqual([...SUPPORTED_LANGS], ['en', 'tr', 'es', 'de', 'pt', 'fr', 'it', 'sv']);
  const enKeys = Object.keys(en).sort();
  assert.ok(enKeys.length >= 890, `Expected >=890 keys in en.mjs, got ${enKeys.length}`);

  for (const lang of SUPPORTED_LANGS) {
    const pack = await loadLocale(lang);
    assert.ok(pack && typeof pack === 'object', `Locale pack ${lang} failed to load`);
    const keys = Object.keys(pack).sort();
    assert.deepEqual(keys, enKeys, `Key parity mismatch for locale ${lang}`);

    for (const k of enKeys) {
      const enVal = en[k];
      const trVal = pack[k];
      assert.equal(typeof trVal, 'string', `Non-string value in ${lang}.${k}`);
      if (enVal.trim()) {
        assert.ok(trVal.trim().length > 0, `Empty string in ${lang}.${k}`);
      }
      const enPh = (enVal.match(PLACEHOLDER_RE) || []).sort();
      const trPh = (trVal.match(PLACEHOLDER_RE) || []).sort();
      assert.deepEqual(trPh, enPh, `Placeholder mismatch in ${lang}.${k}: ${enVal} vs ${trVal}`);
    }

    // Verify quick tags has 5 comma-separated hashtags
    const tags = pack.feedStarterTags.split(',').map((s) => s.trim()).filter(Boolean);
    assert.equal(tags.length, 5, `Expected 5 quick tags for ${lang}, got ${pack.feedStarterTags}`);
  }

  // Verify cultural Godfather adaptation across non-EN packs
  const expectedGodfather = {
    tr: 'Baba',
    es: 'El padrino',
    de: 'Der Pate',
    pt: 'O Poderoso Chefão',
    fr: 'Le Parrain',
    it: 'Il padrino',
    sv: 'Gudfadern',
  };
  for (const [lang, expected] of Object.entries(expectedGodfather)) {
    const pack = await loadLocale(lang);
    assert.equal(pack.titleModeShortLoc, expected, `Unexpected Godfather title for ${lang}`);
    assert.equal(LOCALE_META[lang].godfather, expected);
    assert.ok(translateKey(lang, 'library').length > 0);
  }
});

test('locale metadata helpers normalize BCP-47 tags, Accept-Language, TMDB/Intl/Giphy and genres', () => {
  assert.equal(normalizeLang('es-MX'), 'es');
  assert.equal(normalizeLang('de_AT'), 'de');
  assert.equal(normalizeLang('pt-BR'), 'pt');
  assert.equal(normalizeLang('fr-CA'), 'fr');
  assert.equal(normalizeLang('it-CH'), 'it');
  assert.equal(normalizeLang('sv-SE'), 'sv');
  assert.equal(normalizeLang('tr-TR'), 'tr');
  assert.equal(normalizeLang('ja-JP'), 'en');
  assert.equal(normalizeLang(''), 'en');

  assert.equal(parseAcceptLanguage('ja-JP,de-DE;q=0.8,en;q=0.5'), 'de');
  assert.equal(parseAcceptLanguage('es-419,es;q=0.9'), 'es');
  assert.equal(parseAcceptLanguage('pt-BR,pt;q=0.9,en-US;q=0.8'), 'pt');
  assert.equal(parseAcceptLanguage('fr-FR,fr;q=0.9'), 'fr');
  assert.equal(parseAcceptLanguage('it;q=0.9,en;q=0.8'), 'it');
  assert.equal(parseAcceptLanguage('sv-SE,sv;q=0.9'), 'sv');
  assert.equal(parseAcceptLanguage('ko-KR,zh-CN;q=0.8'), 'en');

  assert.equal(tmdbLang('pt'), 'pt-BR');
  assert.equal(tmdbLang('de'), 'de-DE');
  assert.equal(intlLocale('sv'), 'sv-SE');
  assert.equal(giphyLang('fr'), 'fr');

  for (const lang of SUPPORTED_LANGS) {
    assert.ok(genreLabel(878, lang).length > 0, `Missing Sci-Fi label for ${lang}`);
  }
  assert.equal(genreLabel(878, 'de'), 'Science Fiction');
  assert.equal(genreLabel(878, 'es'), 'Ciencia ficción');
  assert.equal(genreLabel(878, 'it'), 'Fantascienza');
});

test('displayMovieTitle preserves local classics in original mode across all 7 non-EN languages', () => {
  const cases = [
    ['tr', { title: 'The Mountain II', original_title: 'Dağ II', original_language: 'tr', international_title: 'The Mountain II' }, 'Dağ II'],
    ['es', { title: "Pan's Labyrinth", original_title: 'El laberinto del fauno', original_language: 'es', international_title: "Pan's Labyrinth" }, 'El laberinto del fauno'],
    ['de', { title: 'The Lives of Others', original_title: 'Das Leben der Anderen', original_language: 'de', international_title: 'The Lives of Others' }, 'Das Leben der Anderen'],
    ['pt', { title: 'City of God', original_title: 'Cidade de Deus', original_language: 'pt', international_title: 'City of God' }, 'Cidade de Deus'],
    ['fr', { title: 'The Intouchables', original_title: 'Intouchables', original_language: 'fr', international_title: 'The Intouchables' }, 'Intouchables'],
    ['it', { title: 'Cinema Paradiso', original_title: 'Nuovo Cinema Paradiso', original_language: 'it', international_title: 'Cinema Paradiso' }, 'Nuovo Cinema Paradiso'],
    ['sv', { title: 'Let the Right One In', original_title: 'Låt den rätte komma in', original_language: 'sv', international_title: 'Let the Right One In' }, 'Låt den rätte komma in'],
  ];

  for (const [lang, movie, expectedOriginal] of cases) {
    assert.equal(
      displayMovieTitle(movie, '', { mode: 'original', lang }),
      expectedOriginal,
      `Original mode should keep native title for ${lang}`,
    );
  }

  // Foreign movie (English) in original vs localized mode for German & Spanish
  const godfather = {
    title: 'Der Pate',
    original_title: 'The Godfather',
    original_language: 'en',
    international_title: 'The Godfather',
  };
  assert.equal(displayMovieTitle(godfather, '', { mode: 'original', lang: 'de' }), 'The Godfather');
  assert.equal(displayMovieTitle(godfather, '', { mode: 'localized', lang: 'de' }), 'Der Pate');
});
