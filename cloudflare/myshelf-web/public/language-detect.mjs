/**
 * Lightweight, zero-dependency Twitter-style language detector for short cinema posts.
 * Core rule: NEVER show a "Translate" button unless we detect a DIFFERENT language
 * with clear confidence. Same-language, ASCII-folded, movie-title-only, and ambiguous
 * posts stay clean and waste zero translation quota.
 */

const NON_LATIN_SCRIPTS = [
  ['ja', /[\u3040-\u30FF]/g],
  ['ko', /[\uAC00-\uD7AF]/g],
  ['zh', /[\u4E00-\u9FFF]/g],
  ['ru', /[\u0400-\u04FF]/g],
  ['ar', /[\u0600-\u06FF]/g],
  ['el', /[\u0370-\u03FF]/g],
  ['he', /[\u0590-\u05FF]/g],
  ['hi', /[\u0900-\u097F]/g],
  ['th', /[\u0E00-\u0E7F]/g],
];

// Carefully curated unambiguous words per language (cross-language homographs excluded).
const WORDS = {
  tr: new Set([
    // Function & core words (with + without Turkish diacritics)
    'bir', 've', 'bu', 'şu', 'cok', 'çok', 'ama', 'fakat', 'ancak', 'lakin',
    'icin', 'için', 'ile', 'gibi', 'kadar', 'daha', 'bile', 'ise', 'veya', 'yada',
    'degil', 'değil', 'degildi', 'değildi', 'yok', 'var', 'vardi', 'vardı', 'yoktu',
    'ben', 'sen', 'biz', 'siz', 'onlar', 'beni', 'seni', 'bizi', 'bunu', 'sunu', 'şunu',
    'bana', 'sana', 'bize', 'bende', 'sende', 'kendi', 'kendini', 'herkes', 'herkese',
    'kimse', 'hic', 'hiç', 'hep', 'hala', 'hâlâ', 'artik', 'artık', 'simdi', 'şimdi',
    'sonra', 'once', 'önce', 'zaten', 'asla', 'belki', 'mutlaka', 'kesinlikle', 'gercekten',
    'gerçekten', 'bence', 'sence', 'baya', 'bayagi', 'bayağı', 'acayip', 'fazla', 'biraz',
    'sadece', 'yalnizca', 'yalnızca', 'cunku', 'çünkü', 'oyle', 'öyle', 'boyle', 'böyle',
    'nasil', 'nasıl', 'neden', 'niye', 'nereye', 'nerede', 'hangi', 'kac', 'kaç',
    'evet', 'hayir', 'hayır', 'tamam', 'aynen', 'keske', 'keşke', 'sakin', 'sakın', 'lutfen', 'lütfen',
    // Everyday + cinema + social Turkish (diacritic & ASCII)
    'guzel', 'güzel', 'guzeldi', 'güzeldi', 'iyi', 'iyiydi', 'harika', 'harikaydi', 'harikaydı',
    'sahane', 'şahane', 'muthis', 'müthiş', 'muthisti', 'müthişti', 'mukemmel', 'mükemmel',
    'efsane', 'efsaneydi', 'berbat', 'sacma', 'saçma', 'rezalet', 'fena', 'kotu', 'kötü',
    'izledim', 'izle', 'izleyin', 'izlemeli', 'izlenmeli', 'izlemeyen', 'izlemedim', 'izliyorum',
    'begendim', 'beğendim', 'bayildim', 'bayıldım', 'sevdim', 'sevmedim', 'agladim', 'ağladım',
    'guldum', 'güldüm', 'sasirdim', 'şaşırdım', 'bekliyorum', 'bekledigim', 'beklediğim',
    'oldu', 'olmus', 'olmuş', 'olacak', 'olan', 'olsa', 'olur', 'etkiledi', 'etkileyici',
    'sonu', 'sonunu', 'finali', 'sahne', 'sahneler', 'sahnesi', 'oyunculuk', 'oyunculuklar',
    'yonetmen', 'yönetmen', 'senaryo', 'kurgu', 'muzikleri', 'müzikleri', 'atmosferi',
    'dizi', 'sinema', 'bolum', 'bölüm', 'sezon', 'fragman', 'yapim', 'yapım', 'ozgun', 'özgün',
    'anlatim', 'anlatım', 'varolus', 'varoluş', 'amacini', 'amacını', 'sorgulayan',
    'oneri', 'öneri', 'oneririm', 'öneririm', 'tavsiye', 'ederim', 'mutlak', 'pisman', 'pişman',
    'yeni', 'guncelleme', 'güncelleme', 'yayinda', 'yayında', 'cikti', 'çıktı', 'geldi',
    'bugun', 'bugün', 'dun', 'dün', 'yarin', 'yarın', 'gece', 'aksam', 'akşam', 'hafta', 'yil', 'yıl', 'ilk',
    'kanka', 'moruk', 'abi', 'abla', 'hocam', 'dostum', 'yeminle', 'vallahi', 'valla', 'yaa', 'ulan',
    'selam', 'merhaba', 'tesekkurler', 'teşekkürler', 'sagol', 'sağol',
  ]),
  en: new Set([
    'the', 'and', 'this', 'that', 'these', 'those', 'with', 'from', 'have', 'has', 'had',
    'was', 'were', 'been', 'being', 'are', 'will', 'would', 'could', 'should', 'might',
    'must', 'can', 'not', 'but', 'for', 'about', 'into', 'through', 'during', 'before',
    'after', 'above', 'below', 'between', 'under', 'again', 'further', 'then', 'once',
    'here', 'there', 'when', 'where', 'why', 'how', 'all', 'any', 'both', 'each', 'few',
    'more', 'most', 'other', 'some', 'such', 'only', 'own', 'same', 'than', 'too', 'very',
    'just', 'still', 'never', 'always', 'ever', 'already', 'really', 'actually', 'honestly',
    'literally', 'probably', 'definitely', 'absolutely', 'totally', 'pretty', 'quite',
    'they', 'them', 'their', 'theirs', 'you', 'your', 'yours', 'she', 'her', 'his', 'him',
    'our', 'ours', 'who', 'whom', 'which', 'what', 'whose', 'because', 'while', 'though',
    'although', 'however', 'since', 'until', 'unless', 'whether', 'without', 'within',
    // Cinema & social English
    'movie', 'movies', 'films', 'watch', 'watched', 'watching', 'rewatch', 'rewatched',
    'ending', 'scene', 'scenes', 'acting', 'cast', 'director', 'script', 'cinematography',
    'soundtrack', 'score', 'pacing', 'story', 'storytelling', 'character', 'characters',
    'great', 'good', 'best', 'better', 'worst', 'amazing', 'incredible', 'awesome',
    'brilliant', 'fantastic', 'masterpiece', 'overrated', 'underrated', 'boring', 'mid',
    'peak', 'goat', 'crazy', 'insane', 'wild', 'wrecked', 'cried', 'crying', 'loved',
    'love', 'like', 'liked', 'hate', 'hated', 'think', 'thought', 'feel', 'felt', 'know',
    'need', 'want', 'make', 'made', 'going', 'gonna', 'wanna', 'gotta', 'ngl', 'tbh',
    'imo', 'imho', 'lowkey', 'highkey', 'bro', 'dude', 'guys', 'everyone', 'someone',
    'nothing', 'everything', 'something', 'anything', 'today', 'tonight', 'yesterday',
    'last', 'night', 'first', 'time', 'years', 'new', 'update', 'live', 'out', 'now',
    'recommend', 'recommended', 'highly', 'worth', 'skip', 'favorite', 'favourite',
  ]),
  es: new Set([
    'el', 'los', 'las', 'una', 'unos', 'unas', 'pero', 'muy', 'mas', 'más', 'por', 'para',
    'como', 'cómo', 'porque', 'cuando', 'donde', 'dónde', 'quien', 'quién', 'cual', 'cuál',
    'todo', 'toda', 'todos', 'todas', 'nada', 'algo', 'alguien', 'nadie', 'siempre', 'nunca',
    'también', 'tambien', 'tampoco', 'solo', 'sólo', 'aún', 'todavía', 'todavia', 'ahora',
    'después', 'despues', 'antes', 'entre', 'sobre', 'desde', 'hasta', 'sin', 'con', 'del',
    'esta', 'está', 'están', 'estan', 'esto', 'ese', 'esa', 'esos', 'esas', 'estoy', 'estaba',
    'estuvo', 'fue', 'soy', 'eres', 'somos', 'ser', 'estar', 'tengo', 'tiene',
    'tienen', 'hace', 'hacer', 'hecho', 'puede', 'puedo', 'quiero', 'creo', 'parece',
    'pelicula', 'película', 'peliculas', 'películas', 'peli', 'cine', 'escena', 'escenas',
    'actuación', 'actuacion', 'guion', 'guión', 'banda', 'sonora', 'obra', 'maestra',
    'increible', 'increíble', 'buenisima', 'buenísima', 'bueno', 'buena', 'mejor', 'peor',
    'encanto', 'encantó', 'gusto', 'gustó', 'recomiendo', 'recomendada', 'acabo', 'verla',
    'ver', 'visto', 'llore', 'lloré', 'genial', 'brutal', 'maravillosa', 'aburrida',
    'palabras', 'dejó', 'dejo', 'mucho', 'mucha', 'muchos', 'poco', 'hoy', 'ayer', 'noche',
  ]),
  de: new Set([
    'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'einem', 'einer',
    'und', 'oder', 'aber', 'doch', 'nicht', 'kein', 'keine', 'keinen', 'ist', 'war', 'sind',
    'waren', 'wird', 'wurde', 'haben', 'habe', 'hat', 'hatte', 'kann', 'konnte', 'muss',
    'musste', 'soll', 'will', 'wollte', 'ich', 'mich', 'mir', 'mein', 'meine', 'du', 'dich',
    'dir', 'er', 'ihn', 'ihm', 'sie', 'ihr', 'wir', 'uns', 'euch', 'sich',
    'mit', 'für', 'fuer', 'auf', 'aus', 'bei', 'nach', 'von', 'vom', 'zu', 'zum', 'zur',
    'über', 'ueber', 'unter', 'durch', 'gegen', 'ohne', 'noch', 'schon', 'sehr', 'wirklich',
    'einfach', 'immer', 'nie', 'wieder', 'heute', 'gestern', 'gerade', 'jetzt', 'hier', 'dort',
    'wenn', 'weil', 'dass', 'obwohl', 'alles', 'nichts', 'etwas', 'viel', 'mehr', 'wenig',
    'gesehen', 'geschaut', 'angeschaut', 'ende', 'szene', 'szenen', 'schauspieler', 'regie',
    'handlung', 'drehbuch', 'meisterwerk', 'unglaublich', 'großartig', 'grossartig', 'krass',
    'heftig', 'geil', 'hammer', 'empfehlung', 'empfehlen', 'unbedingt', 'zerstört', 'zerstoert',
    'geweint', 'gelacht', 'langweilig', 'schlecht', 'besser', 'beste', 'bester', 'bestes',
  ]),
  pt: new Set([
    'que', 'nao', 'não', 'uma', 'uns', 'umas', 'com', 'para', 'pra', 'pro', 'pelo', 'pela',
    'como', 'mais', 'menos', 'muito', 'muita', 'muitos', 'pouco', 'tudo', 'nada', 'algo',
    'esse', 'essa', 'esses', 'essas', 'isso', 'este', 'esta', 'isto', 'aquele', 'aquela',
    'voce', 'você', 'voces', 'vocês', 'ele', 'ela', 'eles', 'elas', 'nos', 'nós', 'meu',
    'minha', 'seu', 'sua', 'foi', 'sao', 'são', 'sou', 'estou', 'esta', 'está',
    'estava', 'estao', 'estão', 'tenho', 'tem', 'tinha', 'fazer', 'fez', 'feito', 'pode',
    'posso', 'quero', 'acho', 'achei', 'parece', 'mas', 'porque', 'quando', 'onde', 'quem',
    'tambem', 'também', 'ainda', 'sempre', 'nunca', 'agora', 'depois', 'antes', 'entre',
    'sobre', 'desde', 'sem', 'ate', 'até', 'ja', 'já', 'so', 'só', 'mesmo', 'aqui', 'ali',
    'filme', 'filmes', 'assisti', 'assistir', 'assistido', 'cena', 'cenas', 'roteiro',
    'atuação', 'atuacao', 'direção', 'direcao', 'trilha', 'sonora', 'bom', 'boa', 'otimo',
    'ótimo', 'otima', 'ótima', 'incrivel', 'incrível', 'demais', 'absurdo', 'perfeito',
    'maravilhoso', 'melhor', 'pior', 'recomendo', 'chorei', 'pegou', 'amei', 'adorei',
    'chato', 'ruim', 'ontem', 'hoje', 'noite', 'mano', 'cara', 'galera',
  ]),
  fr: new Set([
    'le', 'les', 'des', 'une', 'est', 'sont', 'était', 'etait', 'été', 'ete', 'être', 'etre',
    'avoir', 'avait', 'ont', 'suis', 'sommes', 'pas', 'plus', 'moins', 'très', 'tres', 'trop',
    'bien', 'mal', 'mais', 'avec', 'sans', 'pour', 'par', 'dans', 'sur', 'sous', 'chez',
    'entre', 'vers', 'depuis', 'avant', 'après', 'apres', 'pendant', 'comme', 'quand', 'où',
    'qui', 'que', 'quoi', 'dont', 'donc', 'alors', 'aussi', 'encore', 'déjà', 'deja', 'jamais',
    'toujours', 'souvent', 'vraiment', 'tellement', 'beaucoup', 'peu', 'tout', 'tous', 'toute',
    'toutes', 'rien', 'quelque', 'chose', 'autre', 'même', 'meme', 'ce', 'cet', 'cette', 'ces',
    'cela', 'ça', 'ca', 'je', 'tu', 'il', 'elle', 'nous', 'vous', 'ils', 'elles', 'mon', 'ma',
    'mes', 'ton', 'ta', 'tes', 'son', 'sa', 'ses', 'notre', 'votre', 'leur', 'leurs', 'oui', 'non',
    'vu', 'voir', 'regardé', 'regarde', 'chef', 'oeuvre', 'œuvre', 'incroyable', 'magnifique',
    'génial', 'genial', 'superbe', 'fou', 'dingue', 'fin', 'scène', 'scénario',
    'scenario', 'réalisation', 'realisation', 'acteurs', 'musique', 'adoré', 'adore', 'aimé',
    'aime', 'pleuré', 'pleure', 'recommande', 'absolu', 'absolument', 'ennuyeux', 'nul', 'hier',
  ]),
  it: new Set([
    'il', 'lo', 'gli', 'una', 'uno', 'che', 'non', 'molto', 'poco', 'più', 'piu', 'meno',
    'ma', 'però', 'pero', 'con', 'senza', 'per', 'tra', 'fra', 'nel', 'nella', 'nello',
    'nei', 'nelle', 'sul', 'sulla', 'dal', 'dalla', 'del', 'della', 'dello', 'dei', 'delle',
    'questo', 'questa', 'questi', 'queste', 'quello', 'quella', 'quelli', 'quelle',
    'sono', 'sei', 'siamo', 'siete', 'era', 'erano', 'stato', 'stata', 'stati', 'essere',
    'ho', 'hai', 'abbiamo', 'hanno', 'aveva', 'fatto', 'fare', 'può', 'puo', 'posso',
    'voglio', 'penso', 'credo', 'sembra', 'io', 'tu', 'lui', 'lei', 'noi', 'voi', 'loro',
    'mio', 'mia', 'tuo', 'tua', 'suo', 'sua', 'nostro', 'vostro', 'come', 'quando', 'dove',
    'perché', 'perche', 'chi', 'cosa', 'tutto', 'tutta', 'tutti', 'tutte', 'niente', 'nulla',
    'sempre', 'mai', 'ancora', 'già', 'gia', 'ora', 'adesso', 'dopo', 'prima', 'anche',
    'solo', 'proprio', 'davvero', 'veramente', 'troppo', 'abbastanza', 'così', 'cosi',
    'visto', 'vedere', 'guardato', 'capolavoro', 'bellissimo', 'bellissima', 'bello', 'bella',
    'incredibile', 'stupendo', 'fantastico', 'pazzesco', 'assurdo', 'finale', 'scena', 'scene',
    'regia', 'sceneggiatura', 'attori', 'colonna', 'sonora', 'consiglio', 'consigliato',
    'pianto', 'adorato', 'amato', 'noioso', 'brutto', 'meglio', 'peggio', 'ieri', 'oggi',
  ]),
  sv: new Set([
    'och', 'det', 'att', 'som', 'inte', 'jag', 'var', 'ett', 'med', 'för', 'på',
    'den', 'dem', 'till', 'från', 'fran', 'av', 'om', 'men', 'eller', 'så',
    'har', 'hade', 'kan', 'kunde', 'ska', 'skulle', 'vill', 'ville', 'måste', 'maste',
    'är', 'bli', 'blev', 'blivit', 'vara', 'varit', 'gör', 'gor', 'gjorde', 'gjort',
    'du', 'dig', 'han', 'honom', 'hon', 'henne', 'vi', 'oss', 'ni', 'er', 'mig', 'min',
    'mitt', 'mina', 'din', 'ditt', 'dina', 'sin', 'sitt', 'sina', 'vår', 'varje', 'alla',
    'allt', 'inget', 'något', 'nagot', 'någon', 'nagon', 'ingen', 'mycket', 'lite', 'mer',
    'mest', 'mindre', 'bara', 'också', 'ocksa', 'även', 'aven', 'redan', 'alltid', 'aldrig',
    'ofta', 'ibland', 'nu', 'här', 'har', 'där', 'dar', 'när', 'nar', 'varför', 'varfor',
    'hur', 'vad', 'vem', 'vilken', 'vilket', 'vilka', 'helt', 'verkligen', 'väldigt', 'valdigt',
    'riktigt', 'ganska', 'efter', 'före', 'innan', 'mellan', 'under', 'över', 'utan',
    'sett', 'såg', 'sag', 'titta', 'tittade', 'slutet', 'scen', 'scener', 'skådespelare',
    'regi', 'manus', 'mästerverk', 'masterverk', 'fantastisk', 'otrolig', 'otroligt', 'grym',
    'grymt', 'bra', 'bäst', 'bast', 'bättre', 'battre', 'sämst', 'dålig', 'dalig', 'tråkig',
    'rekommenderar', 'grät', 'älskade', 'alskade', 'igår', 'idag', 'ikväll',
  ]),
};

// High-signal unambiguous single-word reactions (so even 1-2 word posts detect cleanly).
const STRONG_SINGLE_WORDS = {
  tr: new Set([
    'efsane', 'harika', 'muthis', 'müthiş', 'sahane', 'şahane', 'mukemmel', 'mükemmel',
    'bayildim', 'bayıldım', 'begendim', 'beğendim', 'izledim', 'izleyin', 'izlenmeli',
    'kesinlikle', 'gercekten', 'gerçekten', 'berbat', 'rezalet', 'sacma', 'saçma',
    'oneririm', 'öneririm', 'yeminle', 'vallahi', 'teşekkürler', 'tesekkurler',
  ]),
  en: new Set([
    'masterpiece', 'overrated', 'underrated', 'incredible', 'amazing', 'brilliant',
    'awesome', 'fantastic', 'definitely', 'absolutely', 'honestly', 'literally',
    'watched', 'rewatched', 'recommend', 'recommended',
  ]),
  es: new Set(['película', 'pelicula', 'increíble', 'buenísima', 'recomiendo', 'maravillosa']),
  de: new Set(['meisterwerk', 'unglaublich', 'großartig', 'empfehlung', 'unbedingt']),
  pt: new Set(['incrível', 'maravilhoso', 'recomendo', 'assisti', 'perfeito']),
  fr: new Set(['incroyable', 'magnifique', 'recommande', 'absolument', 'superbe']),
  it: new Set(['capolavoro', 'bellissimo', 'bellissima', 'incredibile', 'consigliato']),
  sv: new Set(['mästerverk', 'fantastisk', 'otroligt', 'rekommenderar', 'verkligen']),
};

const TR_SUFFIX_RE = /(?:iyor|ıyor|uyor|üyor|iyorum|ıyoruz|yorsun|yoruz|dım|dum|düm|tım|tum|tüm|miş|mış|muş|müş|dimiz|dımız|ları|leri|lari|daki|deki|taki|teki|meli|malı|mali|acak|ecek|acağım|eceğim|acagim|ecegim|lık|luk|lük|sız|suz|süz|nın|nun|nün|ydı|ydu|ydü|ydi|ndeki|ndaki|yle|yla|yım|yum|yüm|sın|sun|sün|siniz|sınız|sunuz|sünüz|miştim|mıştım|mistim|mıstım|yorum|yor|duk|dük|tuk|tük|dık|tık|dik|tik|dim|tim|lerim|larım|larim|lerden|lardan|inde|ında|unda|ünde)$/i;
const EN_SUFFIX_RE = /(?:ould|ight|ness|less|ship|hood|tly|nly|ving|king|ching|thing|ing)$/i;
const DE_SUFFIX_RE = /(?:ung|keit|heit|schaft|lich|isch|chen)$/i;
const ES_SUFFIX_RE = /(?:ción|sión|miento|ísimo|ísima|ando|iendo)$/i;
const FR_SUFFIX_RE = /(?:eux|euse|ique|eaux|aient)$/i;

const EN_CONTRACTIONS_RE = /\b(?:i['’]m|don['’]t|didn['’]t|doesn['’]t|can['’]t|won['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t|it['’]s|that['’]s|what['’]s|he['’]s|she['’]s|we['’]re|they['’]re|you['’]re|i['’]ve|i['’]ll|i['’]d|let['’]s|ain['’]t|y['’]all)\b/gi;
const FR_CONTRACTIONS_RE = /\b(?:c['’]est|j['’]ai|n['’]est|qu['’]il|qu['’]on|d['’]un|d['’]une|s['’]est|m['’]a|t['’]as|j['’]adore|j['’]aime)\b/gi;
const IT_CONTRACTIONS_RE = /\b(?:l['’]ho|c['’]è|un['’]altra|dell['’]|nell['’]|all['’])\b/gi;
const TR_APOSTROPHE_RE = /[a-zçğıöşüÇĞİÖŞÜ]{2,}['’](?:da|de|ta|te|dan|den|tan|ten|nin|nın|nun|nün|in|ın|un|ün|ye|ya|yi|yı|yu|yü|le|la|i|ı|u|ü)\b/gi;

function normalizeLower(str) {
  // Fix JS Unicode gotcha: 'İ'.toLowerCase() -> 'i\u0307' (combining dot breaks word lookup)
  return String(str || '').replace(/İ/g, 'i').replace(/I/g, 'i').toLowerCase().replace(/\u0307/g, '');
}

/**
 * Detect the dominant language of a short social post.
 * Returns { lang, score, secondLang, secondScore, scores, foreignScript, confidence }.
 */
export function detectPostLang(rawText) {
  const cleaned = String(rawText || '')
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/[@#][^\s]+/g, ' ')
    .replace(/[0-9]/g, ' ')
    .trim();

  const allLetters = cleaned.replace(/[^\p{L}]/gu, '');
  const empty = { lang: null, score: 0, secondLang: null, secondScore: 0, scores: {}, foreignScript: false, confidence: 'none' };
  if (allLetters.length < 4) return empty;

  // 1. Non-Latin script check (deterministic)
  let bestScript = null;
  let bestScriptCount = 0;
  for (const [code, rx] of NON_LATIN_SCRIPTS) {
    const count = (cleaned.match(rx) || []).length;
    if (count > bestScriptCount) {
      bestScriptCount = count;
      bestScript = code;
    }
  }
  if (bestScript && bestScriptCount >= 3 && bestScriptCount / allLetters.length >= 0.35) {
    return {
      lang: bestScript,
      score: bestScriptCount * 3,
      secondLang: null,
      secondScore: 0,
      scores: { [bestScript]: bestScriptCount * 3 },
      foreignScript: true,
      confidence: 'high',
    };
  }

  // 2. Latin-script scoring across all 8 supported languages
  const scores = { tr: 0, en: 0, es: 0, de: 0, pt: 0, fr: 0, it: 0, sv: 0 };

  // Apostrophe contraction & Turkish proper-noun suffix patterns (evaluated before stripping apostrophes)
  scores.en += (cleaned.match(EN_CONTRACTIONS_RE) || []).length * 2.6;
  scores.fr += (cleaned.match(FR_CONTRACTIONS_RE) || []).length * 2.6;
  scores.it += (cleaned.match(IT_CONTRACTIONS_RE) || []).length * 2.6;
  scores.tr += (cleaned.match(TR_APOSTROPHE_RE) || []).length * 3.0;

  // Spanish inverted punctuation
  if (/[¿¡]/.test(cleaned)) scores.es += 3.2;

  const rawWords = cleaned.match(/[\p{L}]+/gu) || [];
  const seenDiacriticWords = new Set();

  for (const rw of rawWords) {
    const w = normalizeLower(rw);
    if (!w) continue;

    // Per-word distinctive diacritics (deduplicated so a single title like "Dağ II" doesn't dominate)
    if (!seenDiacriticWords.has(w)) {
      seenDiacriticWords.add(w);
      if (/[ğşıİĞŞ]/.test(rw)) scores.tr += 3.0;
      if (/[çöüÇÖÜ]/.test(rw)) scores.tr += 0.5;
      if (/[ñÑ]/.test(rw)) scores.es += 3.2;
      if (/[áéíóúÁÉÍÓÚ]/.test(rw)) { scores.es += 0.45; scores.pt += 0.35; }
      if (/[ß]/.test(rw)) scores.de += 3.5;
      if (/[äöüÄÖÜ]/.test(rw)) { scores.de += 0.65; scores.sv += 0.35; }
      if (/[ãõÃÕ]/.test(rw)) scores.pt += 3.2;
      if (/[êâôçÊÂÔÇ]/.test(rw)) { scores.pt += 0.4; scores.fr += 0.45; }
      if (/[œŒ]/.test(rw)) scores.fr += 3.5;
      if (/[èùêîÈÙÊÎ]/.test(rw)) scores.fr += 0.8;
      if (/[àìòùÀÌÒÙ]/.test(rw)) scores.it += 0.55;
      if (/[åÅ]/.test(rw)) scores.sv += 3.2;
    }

    // Vocabulary lookup
    const trFolded = /[çğıöşü]/.test(w)
      ? w.replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
      : w;
    for (const [code, set] of Object.entries(WORDS)) {
      const hit = set.has(w) || (code === 'tr' && trFolded !== w && set.has(trFolded));
      if (hit) {
        const strong = STRONG_SINGLE_WORDS[code]?.has(w) || (code === 'tr' && STRONG_SINGLE_WORDS.tr.has(trFolded));
        scores[code] += strong ? 2.6 : 2.0;
      }
    }

    // Morphological suffix hints (only on words len >= 5 so short words never misfire)
    if (w.length >= 5) {
      if (TR_SUFFIX_RE.test(w)) scores.tr += 1.4;
      if (EN_SUFFIX_RE.test(w)) scores.en += 0.7;
      if (DE_SUFFIX_RE.test(w)) scores.de += 1.2;
      if (ES_SUFFIX_RE.test(w)) scores.es += 1.0;
      if (FR_SUFFIX_RE.test(w)) scores.fr += 0.9;
    }
  }

  let bestLang = null;
  let bestScore = 0;
  let secondLang = null;
  let secondScore = 0;

  for (const [code, val] of Object.entries(scores)) {
    if (val > bestScore) {
      secondLang = bestLang;
      secondScore = bestScore;
      bestLang = code;
      bestScore = val;
    } else if (val > secondScore) {
      secondLang = code;
      secondScore = val;
    }
  }

  if (!bestLang || bestScore < 2.0) {
    return { lang: null, score: bestScore, secondLang, secondScore, scores, foreignScript: false, confidence: 'none' };
  }

  let confidence = 'low';
  if (bestScore >= 5.0 && bestScore >= secondScore * 2.2 + 1.5) confidence = 'high';
  else if (bestScore >= 2.5 && bestScore >= secondScore * 1.5 + 0.8) confidence = 'medium';

  return {
    lang: bestLang,
    score: bestScore,
    secondLang,
    secondScore,
    scores,
    foreignScript: false,
    confidence,
  };
}

/**
 * Twitter-style visibility rule:
 * Show the "Translate" CTA ONLY when the post is confidently in a DIFFERENT language
 * from the user's active UI language. Ambiguous / same-language / title-only posts stay hidden.
 */
export function shouldOfferTranslate(rawText, targetLang) {
  const target = String(targetLang || 'en').trim().toLowerCase().slice(0, 2);
  const det = detectPostLang(rawText);
  if (!det.lang) return false;
  if (det.lang === target) return false;
  if (det.foreignScript) return true;
  const targetScore = det.scores[target] || 0;
  return det.score >= 2.5 && det.score >= targetScore * 1.6 + 1.0;
}
