// 8-language locale metadata, TMDB/Intl/Giphy codes, and 19-genre translation table.

export const SUPPORTED_LANGS = ['en', 'tr', 'es', 'de', 'pt', 'fr', 'it', 'sv'];

export const LOCALE_META = {
  en: { code: 'en', native: 'English', short: 'EN', flag: '🇬🇧', tmdb: 'en-US', intl: 'en-US', giphy: 'en', hasLocalCinema: false, godfather: 'The Godfather', pair1Orig: 'Inception', pair1Loc: 'Inception', pair2Orig: 'Pulp Fiction', pair2Loc: 'Pulp Fiction', nativeClassic: 'Interstellar' },
  tr: { code: 'tr', native: 'Türkçe', short: 'TR', flag: '🇹🇷', tmdb: 'tr-TR', intl: 'tr-TR', giphy: 'tr', hasLocalCinema: true, localCinemaLabel: '🇹🇷 Türk Sineması', localCinemaLang: 'tr', godfather: 'Baba', pair1Orig: 'Inception', pair1Loc: 'Başlangıç', pair1LocPoster: '/xn0Kcg4e6p0mLxVS3nAWhNmW2Ni.jpg', pair2Orig: 'Pulp Fiction', pair2Loc: 'Ucuz Roman', pair2LocPoster: '/AgY33Wtg4737MhYopJSFyKWhKsO.jpg', nativeClassic: 'Dağ II' },
  es: { code: 'es', native: 'Español', short: 'ES', flag: '🇪🇸', tmdb: 'es-ES', intl: 'es-ES', giphy: 'es', hasLocalCinema: true, localCinemaLabel: '🇪🇸 Cine en Español', localCinemaLang: 'es', godfather: 'El padrino', pair1Orig: 'Inception', pair1Loc: 'Origen', pair2Orig: 'The Shawshank Redemption', pair2Loc: 'Cadena perpetua', nativeClassic: 'El laberinto del fauno' },
  de: { code: 'de', native: 'Deutsch', short: 'DE', flag: '🇩🇪', tmdb: 'de-DE', intl: 'de-DE', giphy: 'de', hasLocalCinema: true, localCinemaLabel: '🇩🇪 Deutsches Kino', localCinemaLang: 'de', godfather: 'Der Pate', pair1Orig: 'The Godfather', pair1Loc: 'Der Pate', pair2Orig: 'The Shawshank Redemption', pair2Loc: 'Die Verurteilten', nativeClassic: 'Das Leben der Anderen' },
  pt: { code: 'pt', native: 'Português', short: 'PT', flag: '🇧🇷', tmdb: 'pt-BR', intl: 'pt-BR', giphy: 'pt', hasLocalCinema: true, localCinemaLabel: '🇧🇷 Cinema em Português', localCinemaLang: 'pt', godfather: 'O Poderoso Chefão', pair1Orig: 'Inception', pair1Loc: 'A Origem', pair2Orig: 'The Shawshank Redemption', pair2Loc: 'Um Sonho de Liberdade', nativeClassic: 'Cidade de Deus' },
  fr: { code: 'fr', native: 'Français', short: 'FR', flag: '🇫🇷', tmdb: 'fr-FR', intl: 'fr-FR', giphy: 'fr', hasLocalCinema: true, localCinemaLabel: '🇫🇷 Cinéma Français', localCinemaLang: 'fr', godfather: 'Le Parrain', pair1Orig: 'The Godfather', pair1Loc: 'Le Parrain', pair2Orig: 'The Shawshank Redemption', pair2Loc: 'Les Évadés', nativeClassic: 'Intouchables' },
  it: { code: 'it', native: 'Italiano', short: 'IT', flag: '🇮🇹', tmdb: 'it-IT', intl: 'it-IT', giphy: 'it', hasLocalCinema: true, localCinemaLabel: '🇮🇹 Cinema Italiano', localCinemaLang: 'it', godfather: 'Il padrino', pair1Orig: 'The Godfather', pair1Loc: 'Il padrino', pair2Orig: 'The Shawshank Redemption', pair2Loc: 'Le ali della libertà', nativeClassic: 'Nuovo Cinema Paradiso' },
  sv: { code: 'sv', native: 'Svenska', short: 'SV', flag: '🇸🇪', tmdb: 'sv-SE', intl: 'sv-SE', giphy: 'sv', hasLocalCinema: true, localCinemaLabel: '🇸🇪 Svensk Film', localCinemaLang: 'sv', godfather: 'Gudfadern', pair1Orig: 'The Godfather', pair1Loc: 'Gudfadern', pair2Orig: 'The Shawshank Redemption', pair2Loc: 'Nyckeln till frihet', nativeClassic: 'Låt den rätte komma in' },
};

const SUPPORTED_SET = new Set(SUPPORTED_LANGS);

export function normalizeLang(raw) {
  const base = String(raw || '').trim().toLowerCase().split(/[-_]/)[0];
  return SUPPORTED_SET.has(base) ? base : 'en';
}

export function detectBrowserLang(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav) return 'en';
  const candidates = [];
  if (Array.isArray(nav.languages) && nav.languages.length) candidates.push(...nav.languages);
  if (nav.language) candidates.push(nav.language);
  for (const raw of candidates) {
    const base = String(raw || '').trim().toLowerCase().split(/[-_]/)[0];
    if (SUPPORTED_SET.has(base)) return base;
  }
  return 'en';
}

export function parseAcceptLanguage(header) {
  const raw = String(header || '').trim();
  if (!raw) return 'en';
  const entries = raw.split(',').map((part, idx) => {
    const [tagPart, ...params] = part.trim().split(';');
    let q = 1;
    for (const p of params) {
      const m = /^q=([0-9.]+)$/i.exec(p.trim());
      if (m) {
        const parsed = Number(m[1]);
        if (Number.isFinite(parsed)) q = parsed;
      }
    }
    const base = String(tagPart || '').trim().toLowerCase().split(/[-_]/)[0];
    return { base, q, idx };
  }).filter(e => e.q > 0 && e.base).sort((a, b) => (b.q - a.q) || (a.idx - b.idx));
  for (const item of entries) {
    if (SUPPORTED_SET.has(item.base)) return item.base;
  }
  return 'en';
}

export function tmdbLang(lang) {
  return LOCALE_META[normalizeLang(lang)].tmdb;
}

export function intlLocale(lang) {
  return LOCALE_META[normalizeLang(lang)].intl;
}

export function giphyLang(lang) {
  return LOCALE_META[normalizeLang(lang)].giphy;
}

// All 19 official TMDB movie genres across all 8 supported languages.
export const TMDB_GENRES = {
  28:    { en: 'Action',          tr: 'Aksiyon',     es: 'Acción',          de: 'Action',          pt: 'Ação',              fr: 'Action',          it: 'Azione',           sv: 'Action' },
  12:    { en: 'Adventure',       tr: 'Macera',      es: 'Aventura',        de: 'Abenteuer',       pt: 'Aventura',          fr: 'Aventure',        it: 'Avventura',        sv: 'Äventyr' },
  16:    { en: 'Animation',       tr: 'Animasyon',   es: 'Animación',       de: 'Animation',       pt: 'Animação',          fr: 'Animation',       it: 'Animazione',       sv: 'Animerat' },
  35:    { en: 'Comedy',          tr: 'Komedi',      es: 'Comedia',         de: 'Komödie',         pt: 'Comédia',           fr: 'Comédie',         it: 'Commedia',         sv: 'Komedi' },
  80:    { en: 'Crime',           tr: 'Suç',         es: 'Crimen',          de: 'Krimi',           pt: 'Crime',             fr: 'Crime',           it: 'Crime',            sv: 'Kriminal' },
  99:    { en: 'Documentary',     tr: 'Belgesel',    es: 'Documental',      de: 'Dokumentarfilm',  pt: 'Documentário',      fr: 'Documentaire',    it: 'Documentario',     sv: 'Dokumentär' },
  18:    { en: 'Drama',           tr: 'Dram',        es: 'Drama',           de: 'Drama',           pt: 'Drama',             fr: 'Drame',           it: 'Dramma',           sv: 'Drama' },
  10751: { en: 'Family',          tr: 'Aile',        es: 'Familia',         de: 'Familie',         pt: 'Família',           fr: 'Familial',        it: 'Famiglia',         sv: 'Familj' },
  14:    { en: 'Fantasy',         tr: 'Fantastik',   es: 'Fantasía',        de: 'Fantasy',         pt: 'Fantasia',          fr: 'Fantastique',     it: 'Fantasy',          sv: 'Fantasy' },
  36:    { en: 'History',         tr: 'Tarih',       es: 'Historia',        de: 'Historie',        pt: 'História',          fr: 'Histoire',        it: 'Storia',           sv: 'Historia' },
  27:    { en: 'Horror',          tr: 'Korku',       es: 'Terror',          de: 'Horror',          pt: 'Terror',            fr: 'Horreur',         it: 'Horror',           sv: 'Skräck' },
  10402: { en: 'Music',           tr: 'Müzik',       es: 'Música',          de: 'Musik',           pt: 'Música',            fr: 'Musique',         it: 'Musica',           sv: 'Musik' },
  9648:  { en: 'Mystery',         tr: 'Gizem',       es: 'Misterio',        de: 'Mystery',         pt: 'Mistério',          fr: 'Mystère',         it: 'Mistero',          sv: 'Mysterium' },
  10749: { en: 'Romance',         tr: 'Romantik',    es: 'Romance',         de: 'Liebesfilm',      pt: 'Romance',           fr: 'Romance',         it: 'Romance',          sv: 'Romantik' },
  878:   { en: 'Science Fiction', tr: 'Bilim Kurgu', es: 'Ciencia ficción', de: 'Science Fiction', pt: 'Ficção científica', fr: 'Science-Fiction', it: 'Fantascienza',     sv: 'Science Fiction' },
  10770: { en: 'TV Movie',        tr: 'TV Filmi',    es: 'Película de TV',  de: 'TV-Film',         pt: 'Cinema TV',         fr: 'Téléfilm',        it: 'Televisione film', sv: 'TV-film' },
  53:    { en: 'Thriller',        tr: 'Gerilim',     es: 'Suspense',        de: 'Thriller',        pt: 'Thriller',          fr: 'Thriller',        it: 'Thriller',         sv: 'Thriller' },
  10752: { en: 'War',             tr: 'Savaş',       es: 'Bélica',          de: 'Kriegsfilm',      pt: 'Guerra',            fr: 'Guerre',          it: 'Guerra',           sv: 'Krig' },
  37:    { en: 'Western',         tr: 'Western',     es: 'Western',         de: 'Western',         pt: 'Faroeste',          fr: 'Western',         it: 'Western',          sv: 'Västern' },
};

const GENRE_BY_NAME = new Map();
for (const [idStr, labels] of Object.entries(TMDB_GENRES)) {
  const id = Number(idStr);
  for (const val of Object.values(labels)) {
    const k = val.toLowerCase();
    if (!GENRE_BY_NAME.has(k)) GENRE_BY_NAME.set(k, id);
  }
}
// Extra common aliases
for (const [alias, id] of [
  ['sci-fi', 878], ['scifi', 878], ['bilim-kurgu', 878],
  ['savas', 10752], ['muzik', 10402], ['musical', 10402], ['müzikal', 10402], ['suc', 80],
]) {
  if (!GENRE_BY_NAME.has(alias)) GENRE_BY_NAME.set(alias, id);
}

export function genreLabel(enNameOrId, lang = 'en') {
  const nLang = normalizeLang(lang);
  if (enNameOrId === null || enNameOrId === undefined || enNameOrId === '') return '';
  const num = Number(enNameOrId);
  if (Number.isInteger(num) && Object.hasOwn(TMDB_GENRES, num)) {
    return TMDB_GENRES[num][nLang] || TMDB_GENRES[num].en;
  }
  const key = String(enNameOrId).trim().toLowerCase().replace(/\s+/g, ' ');
  const id = GENRE_BY_NAME.get(key);
  if (id !== undefined) {
    return TMDB_GENRES[id][nLang] || TMDB_GENRES[id].en;
  }
  return String(enNameOrId);
}
