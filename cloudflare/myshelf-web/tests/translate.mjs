import test from 'node:test';
import assert from 'node:assert/strict';

import {translatePostText, resetTranslateCooldowns, guessSourceLang} from '../translate.mjs';
import {detectPostLang, shouldOfferTranslate} from '../public/language-detect.mjs';
import worker from '../worker.mjs';

function makeMemoryCache() {
  const store = new Map();
  return {
    async match(req) {
      const hit = store.get(req.url);
      return hit ? hit.clone() : undefined;
    },
    async put(req, res) {
      store.set(req.url, res.clone());
    },
    size: () => store.size,
  };
}

test('cascading translator honors AQ. Gemini key, falls through on quota, and caches hits', async () => {
  resetTranslateCooldowns();
  const calls = [];
  const cache = makeMemoryCache();

  const fetchMock = async (url, opts) => {
    calls.push({ url: String(url), headers: opts?.headers || {} });
    if (String(url).includes('generativelanguage.googleapis.com')) {
      assert.equal(opts.headers['x-goog-api-key'], 'AQ.test-key-123');
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Bu film efsaneydi ya sonu inanılmazdı 😭' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    throw new Error('unexpected fetch: ' + url);
  };

  const first = await translatePostText({
    text: 'bro this movie was lowkey peak ngl ending was crazy 😭',
    target: 'tr',
    env: { GEMINI_API_KEY: 'AQ.test-key-123' },
    fetchFn: fetchMock,
    cache,
  });
  assert.equal(first.ok, true);
  assert.equal(first.provider, 'gemini');
  assert.equal(first.cached, false);
  assert.equal(first.translated, 'Bu film efsaneydi ya sonu inanılmazdı 😭');
  assert.equal(calls.length, 1);

  // Second request for identical text+target hits cache with 0 upstream calls
  const second = await translatePostText({
    text: 'bro this movie was lowkey peak ngl ending was crazy 😭',
    target: 'tr',
    env: { GEMINI_API_KEY: 'AQ.test-key-123' },
    fetchFn: async () => { throw new Error('must not call network on cache hit'); },
    cache,
  });
  assert.equal(second.ok, true);
  assert.equal(second.cached, true);
  assert.equal(second.translated, first.translated);
});

test('cascades Gemini 429 -> Groq 429 -> DeepL 456 -> Cloudflare LLM -> Azure -> CF m2m100 -> MyMemory', async () => {
  resetTranslateCooldowns();
  const trace = [];
  const fetchMock = async (url) => {
    const u = String(url);
    if (u.includes('generativelanguage.googleapis.com')) { trace.push('gemini'); return new Response('{}', { status: 429 }); }
    if (u.includes('api.groq.com')) { trace.push('groq'); return new Response('{}', { status: 429 }); }
    if (u.includes('api-free.deepl.com')) { trace.push('deepl'); return new Response('{}', { status: 456 }); }
    if (u.includes('cognitive.microsofttranslator.com')) { trace.push('azure'); return new Response('{}', { status: 429 }); }
    if (u.includes('api.mymemory.translated.net')) {
      trace.push('mymemory');
      return new Response(
        JSON.stringify({ responseData: { translatedText: 'Harika bir film.' } }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 500 });
  };
  const failingAI = {
    async run(model) {
      trace.push(model.includes('m2m100') ? 'cf-m2m100' : 'cf-llm');
      throw new Error('4006: You have used up your daily free allocation of 10000 neurons');
    },
  };

  const out = await translatePostText({
    text: 'A great film.',
    target: 'tr',
    env: {
      GEMINI_API_KEY: 'AQ.x',
      GROQ_API_KEY: 'gsk_x',
      DEEPL_API_KEY: 'key:fx',
      AZURE_TRANSLATOR_KEY: 'az_x',
      AZURE_TRANSLATOR_REGION: 'westeurope',
      AI: failingAI,
    },
    fetchFn: fetchMock,
  });
  assert.equal(out.ok, true);
  assert.equal(out.provider, 'mymemory');
  assert.equal(out.translated, 'Harika bir film.');
  assert.ok(trace.includes('gemini'));
  assert.ok(trace.includes('groq'));
  assert.ok(trace.includes('deepl'));
  assert.ok(trace.includes('cf-llm'));
  assert.ok(trace.includes('azure'));
  assert.ok(trace.includes('mymemory'));
});

test('supports all 8 target languages and rejects invalid requests', async () => {
  resetTranslateCooldowns();
  assert.equal(guessSourceLang('Çok güzel bir film!', 'es'), 'tr');
  assert.equal(guessSourceLang('¡Qué película increíble!', 'tr'), 'es');
  assert.equal(guessSourceLang('Ein großartiger Film!', 'tr'), 'de');

  const badTarget = await translatePostText({ text: 'Hello world', target: 'zz', env: {} });
  assert.equal(badTarget.ok, false);
  assert.equal(badTarget.status, 400);

  const empty = await translatePostText({ text: ' ', target: 'tr', env: {} });
  assert.equal(empty.ok, false);
  assert.equal(empty.status, 400);

  const cfAI = {
    async run(model) {
      if (model.includes('llama')) return { response: '¡Gran película!' };
      return {};
    },
  };
  const esRes = await translatePostText({ text: 'Great film!', target: 'es', env: { AI: cfAI } });
  assert.equal(esRes.ok, true);
  assert.equal(esRes.provider, 'cf-llm');
  assert.equal(esRes.translated, '¡Gran película!');
  assert.equal(esRes.target, 'es');
});

test('worker /api/translate enforces origin for web-v1 and allows native-v1 server proxy', async () => {
  resetTranslateCooldowns();
  const env = {
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    API_LIMITER: { async limit() { return { success: true }; } },
    AI: { async run() { return { response: 'Harika film!' }; } },
  };
  // Cross-origin browser POST must be blocked with 403
  const evil = await worker.fetch(
    new Request('https://myshelf.cloud/api/translate', {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        'X-MyShelf-Client': 'web-v1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Great film!', target: 'tr' }),
    }),
    env
  );
  assert.equal(evil.status, 403);

  // Native Flask backend POST (no Origin, X-MyShelf-Client: native-v1) succeeds
  const nativeOk = await worker.fetch(
    new Request('https://myshelf.cloud/api/translate', {
      method: 'POST',
      headers: {
        'X-MyShelf-Client': 'native-v1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Great film!', target: 'tr' }),
    }),
    env
  );
  assert.equal(nativeOk.status, 200);
  const data = await nativeOk.json();
  assert.equal(data.translated, 'Harika film!');
  assert.equal(data.provider, 'cf-llm');
});

test('auto-discovers live Gemini and Groq models on 404 and strips reasoning output', async () => {
  resetTranslateCooldowns();
  const seen = [];
  const geminiFetch = async (url, opts) => {
    const u = String(url);
    seen.push(u);
    if (u.includes('/v1beta/models?pageSize=100')) {
      return new Response(
        JSON.stringify({
          models: [
            { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
            { name: 'models/gemini-4.0-flash-lite', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
        { status: 200 }
      );
    }
    if (u.includes('gemini-4.0-flash-lite:generateContent')) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { thought: true, text: 'Internal translation reasoning...' },
                  { text: 'Mükemmel film!' },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  };

  const gRes = await translatePostText({
    text: 'Perfect film!',
    target: 'tr',
    env: { GEMINI_API_KEY: 'AQ.future' },
    fetchFn: geminiFetch,
  });
  assert.equal(gRes.ok, true);
  assert.equal(gRes.provider, 'gemini');
  assert.equal(gRes.translated, 'Mükemmel film!');
  assert.ok(seen.some((u) => u.includes('/v1beta/models?pageSize=100')));

  resetTranslateCooldowns();
  const groqFetch = async (url, opts) => {
    const u = String(url);
    if (u === 'https://api.groq.com/openai/v1/models') {
      return new Response(
        JSON.stringify({
          data: [
            { id: 'whisper-large-v3', active: true },
            { id: 'qwen/qwen4-14b-fast', active: true },
          ],
        }),
        { status: 200 }
      );
    }
    if (u === 'https://api.groq.com/openai/v1/chat/completions') {
      const body = JSON.parse(opts.body);
      if (body.model === 'qwen/qwen4-14b-fast') {
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: '<think>translating...</think>İnanılmaz son!' } }],
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    }
    return new Response('{}', { status: 500 });
  };

  const qRes = await translatePostText({
    text: 'Incredible ending!',
    target: 'tr',
    env: { GROQ_API_KEY: 'gsk_future' },
    fetchFn: groqFetch,
  });
  assert.equal(qRes.ok, true);
  assert.equal(qRes.provider, 'groq');
  assert.equal(qRes.translated, 'İnanılmaz son!');
});

test('Twitter-style shouldOfferTranslate hides same-language, ASCII-folded, and ambiguous posts', () => {
  // Turkish posts (including ASCII-only, ALL CAPS, mixed film title, single strong word)
  const trPosts = [
    'YENİ GÜNCELLEME YAYINDA ⚠️',
    'YENI GUNCELLEME YAYINDA',
    'bu film cok guzeldi kanka izleyin',
    'Donnie Darko efsane film',
    'kesinlikle bayildim',
    'sonu beni benden aldi yeminle 😭',
    '#JakeGyllenhaal in ilk filmlerinden, 25 yıl olmuş. Donnie Darko kendi varoluş amacını sorgulayan özgün bir anlatım izlenmeli. #öneri',
    "Interstellar'ı izledim bence çok iyiydi",
    'plot twist çok iyiydi',
    'harika!!',
  ];
  for (const post of trPosts) {
    assert.equal(shouldOfferTranslate(post, 'tr'), false, `TR UI must hide button for TR post: ${post}`);
    assert.equal(shouldOfferTranslate(post, 'en'), true, `EN UI must show button for TR post: ${post}`);
  }

  // English posts (including slang & Turkish movie title inside English sentence)
  const enPosts = [
    'bro this movie was lowkey peak ngl ending wrecked me fr 😭 #interstellar',
    '10/10 masterpiece',
    'just watched dune 2 and wow',
    'Watched Dağ II last night, incredible war movie',
    'Honestly one of the best endings I have ever seen',
  ];
  for (const post of enPosts) {
    assert.equal(shouldOfferTranslate(post, 'en'), false, `EN UI must hide button for EN post: ${post}`);
    assert.equal(shouldOfferTranslate(post, 'tr'), true, `TR UI must show button for EN post: ${post}`);
  }

  // Ambiguous / movie-title-only / short reactions -> NEVER show in ANY language
  const ambiguous = [
    'Interstellar 🔥',
    'Donnie Darko',
    '10/10 🔥🔥🔥',
    'hahaha',
    'ok',
    'lol',
    'Die Hard',
    '#öneri #izledim',
  ];
  for (const post of ambiguous) {
    assert.equal(shouldOfferTranslate(post, 'tr'), false, `TR UI must hide ambiguous post: ${post}`);
    assert.equal(shouldOfferTranslate(post, 'en'), false, `EN UI must hide ambiguous post: ${post}`);
  }

  // Other European languages hide in their own UI and show in TR/EN
  const euroCases = [
    ['es', '¡Qué película tan increíble, el final me dejó sin palabras!'],
    ['de', 'Der Film war einfach unglaublich, das Ende hat mich zerstört'],
    ['fr', "Ce film est un chef-d'œuvre absolu, j'ai adoré la fin"],
    ['pt', 'Esse filme é muito bom, o final me pegou demais'],
    ['it', 'Questo film è un capolavoro, finale incredibile'],
    ['sv', 'Vilken fantastisk film, slutet var helt otroligt'],
  ];
  for (const [lang, post] of euroCases) {
    assert.equal(shouldOfferTranslate(post, lang), false, `${lang} UI must hide own post`);
    assert.equal(shouldOfferTranslate(post, 'tr'), true, `TR UI must show ${lang} post`);
    assert.equal(shouldOfferTranslate(post, 'en'), true, `EN UI must show ${lang} post`);
  }

  // Non-Latin scripts always show for Latin UI languages
  for (const post of ['Этот фильм просто шедевр', '最高の映画だった', '진짜 미친 영화']) {
    assert.equal(shouldOfferTranslate(post, 'tr'), true);
    assert.equal(shouldOfferTranslate(post, 'en'), true);
  }

  // High-confidence detection returns expected language code
  assert.equal(detectPostLang('bu film cok guzeldi kanka izleyin').lang, 'tr');
  assert.equal(detectPostLang('Watched Dağ II last night, incredible war movie').lang, 'en');
});

test('persists translations globally in Supabase DB cache and skips AI on same-language or DB hit', async () => {
  resetTranslateCooldowns();
  const dbStore = new Map();
  let geminiCalls = 0;

  const fetchMock = async (url, opts) => {
    const u = String(url);
    if (u.endsWith('/rest/v1/rpc/mml_get_post_translation')) {
      const b = JSON.parse(opts.body);
      const hit = dbStore.get(`${b.p_target_lang}:${b.p_content_hash}`);
      return new Response(
        JSON.stringify(hit ? { hit: true, ...hit } : { hit: false }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.endsWith('/rest/v1/rpc/mml_put_post_translation')) {
      const b = JSON.parse(opts.body);
      dbStore.set(`${b.p_target_lang}:${b.p_content_hash}`, {
        translated: b.p_translated_text,
        detected_lang: b.p_detected_lang,
        provider: b.p_provider,
      });
      return new Response(JSON.stringify({ saved: true }), { status: 200 });
    }
    if (u.includes('generativelanguage.googleapis.com')) {
      geminiCalls++;
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Bu film gerçekten şahesermiş!' }] } }],
        }),
        { status: 200 }
      );
    }
    throw new Error('unexpected fetch: ' + u);
  };

  const env = {
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test_key',
    GEMINI_API_KEY: 'AQ.test',
  };

  // User A in Istanbul (empty Edge Cache, empty DB) -> calls Gemini ONCE and saves to DB
  const popA = makeMemoryCache();
  const resA = await translatePostText({
    text: 'This movie is genuinely a masterpiece!',
    target: 'tr',
    env,
    fetchFn: fetchMock,
    cache: popA,
  });
  assert.equal(resA.ok, true);
  assert.equal(resA.provider, 'gemini');
  assert.equal(resA.detected_lang, 'en');
  assert.equal(resA.cached, false);
  assert.equal(geminiCalls, 1);
  assert.equal(dbStore.size, 1);

  // User B in Berlin (DIFFERENT Cloudflare POP -> empty popB Edge Cache!) -> hits Supabase DB with ZERO Gemini calls!
  const popB = makeMemoryCache();
  const resB = await translatePostText({
    text: 'This movie is genuinely a masterpiece!',
    target: 'tr',
    env,
    fetchFn: fetchMock,
    cache: popB,
  });
  assert.equal(resB.ok, true);
  assert.equal(resB.cached, true);
  assert.equal(resB.cache_layer, 'db');
  assert.equal(resB.translated, 'Bu film gerçekten şahesermiş!');
  assert.equal(resB.detected_lang, 'en');
  assert.equal(geminiCalls, 1); // STILL 1 — never re-translated!

  // User C in Berlin -> now hits popB Edge Cache with ZERO DB and ZERO Gemini calls!
  const resC = await translatePostText({
    text: 'This movie is genuinely a masterpiece!',
    target: 'tr',
    env,
    fetchFn: async () => { throw new Error('must hit popB edge cache without network'); },
    cache: popB,
  });
  assert.equal(resC.ok, true);
  assert.equal(resC.cached, true);
  assert.equal(resC.cache_layer, 'edge');

  // High-confidence same-language request -> short-circuits with provider: 'noop' (0 DB, 0 AI)
  const sameRes = await translatePostText({
    text: 'Bu film gerçekten çok güzeldi, kesinlikle izleyin!',
    target: 'tr',
    env,
    fetchFn: async () => { throw new Error('must short-circuit same-language without network'); },
    cache: makeMemoryCache(),
  });
  assert.equal(sameRes.ok, true);
  assert.equal(sameRes.same, true);
  assert.equal(sameRes.provider, 'noop');
  assert.equal(sameRes.cache_layer, 'noop');
});
