/**
 * Cascading multi-language translator for public cinema community posts.
 * Order (best messy social-media / slang quality first, permanent global cache, zero-invoice fallbacks):
 *   0a. High-confidence same-language short-circuit (0 DB, 0 AI quota)
 *   0b. Cloudflare Edge Cache (7 days per POP, ~10ms, 0 quota)
 *   0c. Supabase Global Permanent DB Cache (mml_private.post_translations — shared across all users/regions forever!)
 *   1. Google Gemini API (gemini-3.5-flash-lite -> gemini-3.8-flash + live discovery)
 *   2. Groq API (openai/gpt-oss-20b -> openai/gpt-oss-120b + live discovery)
 *   3. DeepL API Free / Developer (optional key)
 *   4. Cloudflare Workers AI LLM (@cf/meta/llama-3.1-8b-instruct-fast)
 *   5. Azure Translator F0 (optional key)
 *   6. Cloudflare Workers AI NMT (@cf/meta/m2m100-1.2b)
 *   7. MyMemory API (final short-text keyless fallback)
 */

import { detectPostLang } from './public/language-detect.mjs';

export const SUPPORTED_TRANSLATE_TARGETS = {
  en: { name: 'English', deepl: 'EN-US', azure: 'en', m2m: 'en' },
  tr: { name: 'Turkish', deepl: 'TR', azure: 'tr', m2m: 'tr' },
  es: { name: 'Spanish', deepl: 'ES', azure: 'es', m2m: 'es' },
  de: { name: 'German', deepl: 'DE', azure: 'de', m2m: 'de' },
  pt: { name: 'Brazilian Portuguese', deepl: 'PT-BR', azure: 'pt', m2m: 'pt' },
  fr: { name: 'French', deepl: 'FR', azure: 'fr', m2m: 'fr' },
  it: { name: 'Italian', deepl: 'IT', azure: 'it', m2m: 'it' },
  sv: { name: 'Swedish', deepl: 'SV', azure: 'sv', m2m: 'sv' },
};

const MAX_TEXT_CHARS = 2000;
const PROVIDER_TIMEOUT_MS = 8500;
const DB_CACHE_TIMEOUT_MS = 2500;
const SHORT_COOLDOWN_MS = 10 * 60 * 1000;
const DB_MISSING_COOLDOWN_MS = 5 * 60 * 1000;
const LONG_COOLDOWN_MS = 60 * 60 * 1000;
const DISCOVERY_TTL_MS = 6 * 60 * 60 * 1000;
const WORKER_UA = 'MyShelf-Web/4.5 (+https://myshelf.cloud)';

const DEFAULT_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
];

const DEFAULT_GROQ_MODELS = [
  'openai/gpt-oss-20b',
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
];

const cooldownUntil = new Map();
const discoveredModels = new Map();

export function resetTranslateCooldowns() {
  cooldownUntil.clear();
  discoveredModels.clear();
}

function isCoolingDown(name, now = Date.now()) {
  const until = cooldownUntil.get(name) || 0;
  return until > now;
}

function setCooldown(name, ms, now = Date.now()) {
  cooldownUntil.set(name, now + ms);
}

export function cleanInputText(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').trim();
}

export function normalizeTargetLang(raw) {
  const code = String(raw || '').trim().toLowerCase().slice(0, 5);
  const base = code.split('-')[0];
  return Object.hasOwn(SUPPORTED_TRANSLATE_TARGETS, base) ? base : '';
}

function sanitizeTranslationOutput(raw, original) {
  if (typeof raw !== 'string') return '';
  let out = raw
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .replace(/<think>[\s\S]*?<\/think>\s*/gi, '')
    .trim();
  // Strip accidental code fences or wrapping quotes produced by LLMs
  out = out.replace(/^```(?:\w+)?\s*/i, '').replace(/\s*```$/, '').trim();
  if (
    out.length >= 2 &&
    ((out.startsWith('"') && out.endsWith('"') && !original.startsWith('"')) ||
      (out.startsWith('“') && out.endsWith('”') && !original.startsWith('“')))
  ) {
    out = out.slice(1, -1).trim();
  }
  if (!out || out.length > Math.max(original.length * 4 + 120, 2600)) return '';
  if (/MYMEMORY WARNING/i.test(out)) return '';
  return out;
}

function buildSystemPrompt(targetName) {
  return (
    `You are a native-quality translator for a movie-lover social feed. ` +
    `Translate the user's post into natural, conversational ${targetName}. ` +
    `Understand typos, missing punctuation, informal slang, and cinema jargon gracefully. ` +
    `Keep emojis, @usernames, #hashtags, and line breaks intact. ` +
    `Output ONLY the translated text with no quotes, labels, or explanations. ` +
    `If the text is already completely in ${targetName}, output it unchanged.`
  );
}

/** Lightweight ISO-639-1 source guesser for NMT fallbacks (m2m100 / MyMemory). */
export function guessSourceLang(text, target) {
  const s = String(text || '');
  if (/[ğüşöçıİĞÜŞÖÇ]/.test(s)) return 'tr';
  if (/[¿¡ñÑ]/.test(s)) return 'es';
  if (/[ß]/.test(s)) return 'de';
  if (/[ãõÃÕ]/.test(s)) return 'pt';
  if (/[åÅ]/.test(s)) return 'sv';
  if (/[\u0400-\u04FF]/.test(s)) return 'ru';
  if (/[\u3040-\u30FF\u4E00-\u9FFF]/.test(s)) return 'ja';
  if (/[\uAC00-\uD7AF]/.test(s)) return 'ko';
  if (/[\u0600-\u06FF]/.test(s)) return 'ar';

  const low = ' ' + s.toLowerCase().replace(/[^a-zà-ÿ]+/g, ' ') + ' ';
  const scores = {
    tr: /\b(bir|ve|bu|cok|çok|ama|icin|için|film|guzel|güzel|iyi|degil|değil|bence|izledim|sonu|gercekten|gerçekten|kesinlikle)\b/g,
    en: /\b(the|and|this|that|movie|film|with|was|were|really|great|ending|watch|watched|about|just|like)\b/g,
    es: /\b(el|la|los|las|una|pero|muy|pelicula|película|esta|está|final|para|como|me|gusto|gustó)\b/g,
    de: /\b(der|die|das|und|ist|war|nicht|ein|eine|sehr|aber|ende|wirklich|habe|gesehen)\b/g,
    pt: /\b(que|nao|não|uma|com|muito|filme|mais|para|como|esse|essa|bom|demais|achei)\b/g,
    fr: /\b(le|la|les|des|une|est|pas|très|tres|mais|avec|pour|ce|cette|vraiment|vu)\b/g,
    it: /\b(il|la|gli|una|che|non|molto|film|ma|con|per|questo|questa|davvero|bello|visto)\b/g,
    sv: /\b(och|det|att|som|inte|jag|var|en|ett|med|för|på|den|mycket|bra|sett)\b/g,
  };
  let best = target === 'en' ? 'tr' : 'en';
  let bestScore = 0;
  for (const [lang, rx] of Object.entries(scores)) {
    const hits = (low.match(rx) || []).length;
    if (hits > bestScore) {
      bestScore = hits;
      best = lang;
    }
  }
  if (best === target) return target === 'en' ? 'tr' : 'en';
  return best;
}

async function sha256Hex(value) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function getCachedDiscovery(provider, now = Date.now()) {
  const entry = discoveredModels.get(provider);
  return entry && entry.expiresAt > now ? entry.models : null;
}

function setCachedDiscovery(provider, models, now = Date.now()) {
  discoveredModels.set(provider, { models, expiresAt: now + DISCOVERY_TTL_MS });
}

function rankGeminiModel(id) {
  const s = id.toLowerCase();
  if (/flash-lite/.test(s)) return 100;
  if (/flash/.test(s) && !/image|audio|live|tts/.test(s)) return 80;
  if (/gemini/.test(s) && !/pro/.test(s)) return 40;
  return 20;
}

async function discoverGeminiModels(key, fetchFn) {
  const cached = getCachedDiscovery('gemini');
  if (cached) return cached;
  try {
    const res = await fetchFn('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
      method: 'GET',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      headers: {
        Accept: 'application/json',
        'User-Agent': WORKER_UA,
        'x-goog-api-key': key,
      },
    });
    if (!res.ok) {
      setCachedDiscovery('gemini', []);
      return [];
    }
    const data = await res.json();
    const list = Array.isArray(data?.models) ? data.models : [];
    const excluded = /(embedding|imagen|veo|aqa|tts|audio|live|robotics|computer-use|deep-research|image|customtools|bison|gecko)/i;
    const candidates = list
      .filter((m) => Array.isArray(m?.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => String(m?.name || '').replace(/^models\//, ''))
      .filter((id) => id && /^gemini-/i.test(id) && !excluded.test(id))
      .sort((a, b) => rankGeminiModel(b) - rankGeminiModel(a) || b.localeCompare(a))
      .slice(0, 4);
    setCachedDiscovery('gemini', candidates);
    return candidates;
  } catch {
    return [];
  }
}

async function callGeminiModel(model, text, payload, key, fetchFn) {
  if (isCoolingDown(`gemini:${model}`)) return { ok: false, authFailed: false };
  try {
    const res = await fetchFn(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': WORKER_UA,
          'x-goog-api-key': key,
        },
        body: payload,
      }
    );
    if (!res.ok) {
      console.warn(`[translate] gemini ${model} status=${res.status}`);
      if (res.status === 401 || res.status === 403) {
        setCooldown('gemini', LONG_COOLDOWN_MS);
        return { ok: false, authFailed: true };
      }
      if (res.status === 429) setCooldown(`gemini:${model}`, SHORT_COOLDOWN_MS);
      else if (res.status === 404 || res.status === 400) setCooldown(`gemini:${model}`, LONG_COOLDOWN_MS);
      return { ok: false, authFailed: false, notFound: res.status === 404 };
    }
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const raw = parts
      .filter((p) => !p?.thought && typeof p?.text === 'string')
      .map((p) => p.text)
      .join('');
    const clean = sanitizeTranslationOutput(raw, text);
    if (clean) return { ok: true, result: { translated: clean, provider: 'gemini' } };
  } catch {
    return { ok: false, authFailed: false };
  }
  return { ok: false, authFailed: false };
}

async function tryGemini(text, target, env, fetchFn) {
  const key = String(env?.GEMINI_API_KEY || '').trim();
  if (!key || isCoolingDown('gemini')) return null;
  const targetName = SUPPORTED_TRANSLATE_TARGETS[target].name;
  const payload = JSON.stringify({
    systemInstruction: { parts: [{ text: buildSystemPrompt(targetName) }] },
    contents: [{ role: 'user', parts: [{ text }] }],
    generationConfig: { maxOutputTokens: 2048 },
  });

  const cached = getCachedDiscovery('gemini');
  const initialModels = cached && cached.length ? cached : DEFAULT_GEMINI_MODELS;
  const tried = new Set();
  let sawNotFound = false;

  for (const model of initialModels) {
    tried.add(model);
    const res = await callGeminiModel(model, text, payload, key, fetchFn);
    if (res.ok) return res.result;
    if (res.authFailed) return null;
    if (res.notFound) sawNotFound = true;
  }

  if (sawNotFound && !cached) {
    const discovered = await discoverGeminiModels(key, fetchFn);
    for (const model of discovered) {
      if (tried.has(model)) continue;
      const res = await callGeminiModel(model, text, payload, key, fetchFn);
      if (res.ok) return res.result;
      if (res.authFailed) return null;
    }
  }
  return null;
}

function rankGroqModel(id) {
  const s = id.toLowerCase();
  if (s.includes('gpt-oss-20b')) return 100;
  if (s.includes('gpt-oss-120b')) return 95;
  if (s.includes('qwen')) return 90;
  if (s.includes('llama-4') || s.includes('llama-3.3')) return 85;
  if (s.includes('llama')) return 75;
  if (s.includes('kimi') || s.includes('gemma') || s.includes('mistral')) return 70;
  return 40;
}

async function discoverGroqModels(key, fetchFn) {
  const cached = getCachedDiscovery('groq');
  if (cached) return cached;
  try {
    const res = await fetchFn('https://api.groq.com/openai/v1/models', {
      method: 'GET',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      headers: {
        Accept: 'application/json',
        'User-Agent': WORKER_UA,
        Authorization: `Bearer ${key}`,
      },
    });
    if (!res.ok) {
      setCachedDiscovery('groq', []);
      return [];
    }
    const data = await res.json();
    const list = Array.isArray(data?.data) ? data.data : [];
    const excluded = /(whisper|tts|playai|orpheus|guard|safeguard|moderation|embed|rerank|compound|transcri|speech|audio)/i;
    const candidates = list
      .filter((m) => m?.active !== false && typeof m?.id === 'string')
      .map((m) => m.id)
      .filter((id) => id && !excluded.test(id))
      .sort((a, b) => rankGroqModel(b) - rankGroqModel(a) || a.localeCompare(b))
      .slice(0, 4);
    setCachedDiscovery('groq', candidates);
    return candidates;
  } catch {
    return [];
  }
}

async function callGroqModel(model, text, targetName, key, fetchFn) {
  if (isCoolingDown(`groq:${model}`)) return { ok: false, authFailed: false };
  try {
    const res = await fetchFn('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': WORKER_UA,
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        max_completion_tokens: 1536,
        messages: [
          { role: 'system', content: buildSystemPrompt(targetName) },
          { role: 'user', content: text },
        ],
      }),
    });
    if (!res.ok) {
      console.warn(`[translate] groq ${model} status=${res.status}`);
      if (res.status === 401) {
        setCooldown('groq', LONG_COOLDOWN_MS);
        return { ok: false, authFailed: true };
      }
      if (res.status === 404 || res.status === 400) setCooldown(`groq:${model}`, LONG_COOLDOWN_MS);
      else if (res.status === 429 || res.status === 402 || res.status === 403) setCooldown(`groq:${model}`, SHORT_COOLDOWN_MS);
      return { ok: false, authFailed: false, notFound: res.status === 404 };
    }
    const data = await res.json();
    const raw = data?.choices?.[0]?.message?.content || '';
    const clean = sanitizeTranslationOutput(raw, text);
    if (clean) return { ok: true, result: { translated: clean, provider: 'groq' } };
  } catch {
    return { ok: false, authFailed: false };
  }
  return { ok: false, authFailed: false };
}

async function tryGroq(text, target, env, fetchFn) {
  const key = String(env?.GROQ_API_KEY || '').trim();
  if (!key || isCoolingDown('groq')) return null;
  const targetName = SUPPORTED_TRANSLATE_TARGETS[target].name;

  const cached = getCachedDiscovery('groq');
  const initialModels = cached && cached.length ? cached : DEFAULT_GROQ_MODELS;
  const tried = new Set();
  let sawNotFound = false;

  for (const model of initialModels) {
    tried.add(model);
    const res = await callGroqModel(model, text, targetName, key, fetchFn);
    if (res.ok) return res.result;
    if (res.authFailed) return null;
    if (res.notFound) sawNotFound = true;
  }

  if (sawNotFound && !cached) {
    const discovered = await discoverGroqModels(key, fetchFn);
    for (const model of discovered) {
      if (tried.has(model)) continue;
      const res = await callGroqModel(model, text, targetName, key, fetchFn);
      if (res.ok) return res.result;
      if (res.authFailed) return null;
    }
  }
  return null;
}

async function tryDeepL(text, target, env, fetchFn) {
  const key = String(env?.DEEPL_API_KEY || '').trim();
  if (!key || isCoolingDown('deepl')) return null;
  const endpoint = key.endsWith(':fx')
    ? 'https://api-free.deepl.com/v2/translate'
    : 'https://api.deepl.com/v2/translate';
  try {
    const res = await fetchFn(endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': WORKER_UA,
        Authorization: `DeepL-Auth-Key ${key}`,
      },
      body: JSON.stringify({
        text: [text],
        target_lang: SUPPORTED_TRANSLATE_TARGETS[target].deepl,
      }),
    });
    if (res.status === 456 || res.status === 429 || res.status === 403) {
      setCooldown('deepl', res.status === 456 ? LONG_COOLDOWN_MS : SHORT_COOLDOWN_MS);
      return null;
    }
    if (!res.ok) return null;
    const data = await res.json();
    const raw = data?.translations?.[0]?.text || '';
    const clean = sanitizeTranslationOutput(raw, text);
    if (clean) {
      return {
        translated: clean,
        provider: 'deepl',
        detected_lang: String(data?.translations?.[0]?.detected_source_language || '').toLowerCase() || undefined,
      };
    }
  } catch {
    return null;
  }
  return null;
}

async function tryCloudflareLlm(text, target, env) {
  if (!env?.AI || typeof env.AI.run !== 'function' || isCoolingDown('cf-ai')) return null;
  const targetName = SUPPORTED_TRANSLATE_TARGETS[target].name;
  try {
    const res = await env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
      messages: [
        { role: 'system', content: buildSystemPrompt(targetName) },
        { role: 'user', content: text },
      ],
      max_tokens: 768,
      temperature: 0.15,
    });
    const raw = typeof res?.response === 'string' ? res.response : '';
    const clean = sanitizeTranslationOutput(raw, text);
    if (clean) return { translated: clean, provider: 'cf-llm' };
  } catch (err) {
    if (String(err?.message || '').includes('4006')) {
      setCooldown('cf-ai', LONG_COOLDOWN_MS);
    }
  }
  return null;
}

async function tryAzure(text, target, env, fetchFn) {
  const key = String(env?.AZURE_TRANSLATOR_KEY || '').trim();
  if (!key || isCoolingDown('azure')) return null;
  const region = String(env?.AZURE_TRANSLATOR_REGION || 'westeurope').trim();
  try {
    const res = await fetchFn(
      `https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&to=${SUPPORTED_TRANSLATE_TARGETS[target].azure}`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
        headers: {
          'Content-Type': 'application/json',
          'Ocp-Apim-Subscription-Key': key,
          'Ocp-Apim-Subscription-Region': region,
        },
        body: JSON.stringify([{ Text: text }]),
      }
    );
    if (res.status === 429 || res.status === 403 || res.status === 401) {
      setCooldown('azure', SHORT_COOLDOWN_MS);
      return null;
    }
    if (!res.ok) return null;
    const data = await res.json();
    const raw = data?.[0]?.translations?.[0]?.text || '';
    const clean = sanitizeTranslationOutput(raw, text);
    if (clean) {
      return {
        translated: clean,
        provider: 'azure',
        detected_lang: data?.[0]?.detectedLanguage?.language || undefined,
      };
    }
  } catch {
    return null;
  }
  return null;
}

async function tryCloudflareM2M(text, target, env, sourceHint) {
  if (!env?.AI || typeof env.AI.run !== 'function' || isCoolingDown('cf-ai')) return null;
  const src = sourceHint && sourceHint !== target ? sourceHint : guessSourceLang(text, target);
  try {
    const res = await env.AI.run('@cf/meta/m2m100-1.2b', {
      text,
      source_lang: src,
      target_lang: SUPPORTED_TRANSLATE_TARGETS[target].m2m,
    });
    const raw = typeof res?.translated_text === 'string' ? res.translated_text : '';
    const clean = sanitizeTranslationOutput(raw, text);
    if (clean) return { translated: clean, provider: 'cf-m2m100', detected_lang: src };
  } catch (err) {
    if (String(err?.message || '').includes('4006')) {
      setCooldown('cf-ai', LONG_COOLDOWN_MS);
    }
  }
  return null;
}

async function tryMyMemory(text, target, fetchFn, sourceHint) {
  if (isCoolingDown('mymemory')) return null;
  // MyMemory enforces a strict 500-byte query cap.
  if (new TextEncoder().encode(text).length > 450) return null;
  const src = sourceHint && sourceHint !== target ? sourceHint : guessSourceLang(text, target);
  try {
    const params = new URLSearchParams({
      q: text,
      langpair: `${src}|${target}`,
      de: 'support@myshelf.cloud',
    });
    const res = await fetchFn(`https://api.mymemory.translated.net/get?${params.toString()}`, {
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      headers: { Accept: 'application/json' },
    });
    if (res.status === 429) {
      setCooldown('mymemory', LONG_COOLDOWN_MS);
      return null;
    }
    if (!res.ok) return null;
    const data = await res.json();
    const raw = data?.responseData?.translatedText || '';
    const clean = sanitizeTranslationOutput(raw, text);
    if (clean) return { translated: clean, provider: 'mymemory', detected_lang: src };
  } catch {
    return null;
  }
  return null;
}

function dbServiceHeaders(key) {
  const isOpaque = key.startsWith('sb_secret_');
  return {
    apikey: key,
    ...(isOpaque ? {} : { Authorization: `Bearer ${key}` }),
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'User-Agent': WORKER_UA,
  };
}

async function lookupDbTranslation(hash, target, env, fetchFn) {
  const base = String(env?.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(env?.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!base || !key || isCoolingDown('db-cache')) return null;
  try {
    const res = await fetchFn(`${base}/rest/v1/rpc/mml_get_post_translation`, {
      method: 'POST',
      signal: AbortSignal.timeout(DB_CACHE_TIMEOUT_MS),
      headers: dbServiceHeaders(key),
      body: JSON.stringify({ p_content_hash: hash, p_target_lang: target }),
    });
    if (res.status === 404 || res.status === 400) {
      // Migration 021 not applied yet; back off briefly so live calls stay fast.
      setCooldown('db-cache', DB_MISSING_COOLDOWN_MS);
      return null;
    }
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.hit && typeof data.translated === 'string' && data.translated.trim()) {
      return {
        translated: data.translated,
        provider: String(data.provider || 'db'),
        detected_lang: typeof data.detected_lang === 'string' && data.detected_lang ? data.detected_lang : undefined,
      };
    }
  } catch {
    return null;
  }
  return null;
}

async function saveDbTranslation(hash, target, payload, env, fetchFn) {
  const base = String(env?.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(env?.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!base || !key || isCoolingDown('db-cache') || !payload?.translated || payload.same) return;
  try {
    const res = await fetchFn(`${base}/rest/v1/rpc/mml_put_post_translation`, {
      method: 'POST',
      signal: AbortSignal.timeout(DB_CACHE_TIMEOUT_MS),
      headers: dbServiceHeaders(key),
      body: JSON.stringify({
        p_content_hash: hash,
        p_target_lang: target,
        p_translated_text: payload.translated,
        p_detected_lang: payload.detected_lang || null,
        p_provider: payload.provider || 'gemini',
      }),
    });
    if (res.status === 404 || res.status === 400) {
      setCooldown('db-cache', DB_MISSING_COOLDOWN_MS);
    }
  } catch {
    // Non-fatal: translation was still served cleanly
  }
}

async function putEdgeCache(cache, cacheReq, payload) {
  if (!cache) return;
  try {
    await cache.put(
      cacheReq,
      new Response(JSON.stringify(payload), {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=604800',
        },
      })
    );
  } catch {
    // Ignore cache write failure
  }
}

function runBg(waitUntil, promise) {
  if (typeof waitUntil === 'function') {
    waitUntil(promise.catch(() => {}));
    return null;
  }
  return promise;
}

export async function translatePostText({ text: rawText, target: rawTarget, source: rawSource, env, fetchFn = fetch, cache = null, waitUntil = null }) {
  const text = cleanInputText(rawText);
  const target = normalizeTargetLang(rawTarget);
  const sourceHint = normalizeTargetLang(rawSource) || '';
  if (!text || text.length < 2 || text.length > MAX_TEXT_CHARS || !target) {
    return { ok: false, status: 400, error: 'invalid_request' };
  }

  // Layer 0a: High-confidence same-language guard (0 DB, 0 AI quota)
  const detected = detectPostLang(text);
  if (detected.lang === target && detected.confidence === 'high') {
    return {
      ok: true,
      status: 200,
      translated: text,
      target,
      provider: 'noop',
      detected_lang: target,
      same: true,
      cached: true,
      cache_layer: 'noop',
    };
  }

  const hash = await sha256Hex(`${target}\n${text}`);
  const cacheReq = new Request(`https://translate-cache.myshelf.cloud/v3/${target}/${hash}`);

  // Layer 0b: Cloudflare Edge Cache (fast regional hit, 0 DB, 0 AI)
  if (cache) {
    try {
      const hit = await cache.match(cacheReq);
      if (hit) {
        const cachedData = await hit.json();
        if (cachedData?.translated) {
          return { ok: true, status: 200, ...cachedData, cached: true, cache_layer: 'edge' };
        }
      }
    } catch {
      // Ignore cache lookup failure
    }
  }

  // Layer 0c: Supabase Permanent Global DB Cache (shared across every user, region & platform forever)
  const dbHit = await lookupDbTranslation(hash, target, env, fetchFn);
  if (dbHit) {
    const dbPayload = {
      translated: dbHit.translated,
      target,
      provider: dbHit.provider,
      same: false,
      ...(dbHit.detected_lang ? { detected_lang: dbHit.detected_lang } : {}),
    };
    const edgeWrite = runBg(waitUntil, putEdgeCache(cache, cacheReq, dbPayload));
    if (edgeWrite) await edgeWrite;
    return { ok: true, status: 200, ...dbPayload, cached: true, cache_layer: 'db' };
  }

  // Layer 1-7: Cascading AI / NMT providers (runs ONCE ever per unique post+target)
  const effectiveSource = sourceHint || (detected.lang && detected.lang !== target ? detected.lang : '');
  const result =
    (await tryGemini(text, target, env, fetchFn)) ||
    (await tryGroq(text, target, env, fetchFn)) ||
    (await tryDeepL(text, target, env, fetchFn)) ||
    (await tryCloudflareLlm(text, target, env)) ||
    (await tryAzure(text, target, env, fetchFn)) ||
    (await tryCloudflareM2M(text, target, env, effectiveSource)) ||
    (await tryMyMemory(text, target, fetchFn, effectiveSource));

  if (!result) {
    return { ok: false, status: 503, error: 'translation_unavailable' };
  }

  const same =
    result.translated.replace(/\s+/g, ' ').trim().toLowerCase() ===
    text.replace(/\s+/g, ' ').trim().toLowerCase();

  const resolvedDetectedLang =
    result.detected_lang ||
    (detected.lang && detected.lang !== target ? detected.lang : undefined);

  const payload = {
    translated: result.translated,
    target,
    provider: result.provider,
    same,
    ...(resolvedDetectedLang ? { detected_lang: resolvedDetectedLang } : {}),
  };

  const bgWrites = Promise.all([
    putEdgeCache(cache, cacheReq, payload),
    same ? Promise.resolve() : saveDbTranslation(hash, target, payload, env, fetchFn),
  ]);
  const awaited = runBg(waitUntil, bgWrites);
  if (awaited) await awaited;

  return { ok: true, status: 200, ...payload, cached: false };
}
