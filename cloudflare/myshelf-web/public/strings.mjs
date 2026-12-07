import en from './locales/en.mjs';
import tr from './locales/tr.mjs';
import {
  SUPPORTED_LANGS,
  LOCALE_META,
  normalizeLang,
  detectBrowserLang,
  tmdbLang,
  intlLocale,
  giphyLang,
  genreLabel,
} from './locales-meta.mjs';

export {
  en,
  tr,
  SUPPORTED_LANGS,
  LOCALE_META,
  normalizeLang,
  detectBrowserLang,
  tmdbLang,
  intlLocale,
  giphyLang,
  genreLabel,
};

const localeCache = new Map([
  ['en', en],
  ['tr', tr],
]);
const inflight = new Map();

export async function loadLocale(lang) {
  const code = normalizeLang(lang);
  if (localeCache.has(code)) return localeCache.get(code);
  if (inflight.has(code)) return inflight.get(code);
  const task = import(`./locales/${code}.mjs`)
    .then(mod => {
      const dict = mod?.default;
      if (dict && typeof dict === 'object') {
        const merged = { ...en, ...dict };
        localeCache.set(code, merged);
        return merged;
      }
      return en;
    })
    .catch(() => en)
    .finally(() => {
      if (inflight.get(code) === task) inflight.delete(code);
    });
  inflight.set(code, task);
  return task;
}

export function getLocaleSync(lang) {
  const code = normalizeLang(lang);
  return localeCache.get(code) || en;
}

export function translateKey(lang, key) {
  const dict = getLocaleSync(lang);
  return dict[key] ?? en[key] ?? key;
}
