// Curated read-only Sample Library & Sample Stats shown to signed-out visitors
// before they sign in or start a guest shelf. Never persisted to IndexedDB user storage or synced.
import {normalizeLang} from './locales-meta.mjs';

export const SAMPLE_LIBRARY_SEEDS=[
  {
    id:157336,
    original_language:'en',titleEn:'Interstellar',titleTr:'Yıldızlararası',year:'2014',
    status:'Watched',rating:10,favorite:true,watched_date:'2026-10-18',
    noteTr:'Hans Zimmer’ın org tınıları ve zaman göreliliği sahnesi hâlâ tüylerimi diken diken ediyor.',
    noteEn:'Hans Zimmer’s organ score and the docking sequence still give me chills every time.',
  },
  {
    id:693134,
    original_language:'en',titleEn:'Dune: Part Two',titleTr:'Dune: Çöl Gezegeni Bölüm İki',year:'2024',
    status:'Watched',rating:9,favorite:true,watched_date:'2026-11-06',
    noteTr:'Çölün ölçeği ve ses tasarımı sinema salonunu tek başına dolduruyor.',
    noteEn:'The sheer scale of Arrakis and the sound design command the entire screening room.',
  },
  {
    id:155,
    original_language:'en',titleEn:'The Dark Knight',titleTr:'Kara Şövalye',year:'2008',
    status:'Watched',rating:10,favorite:true,watched_date:'2026-09-25',
    noteTr:'Süper kahraman kalıbını aşıp şehir ölçeğinde kusursuz bir suç gerilimine dönüşüyor.',
    noteEn:'Transcends the genre into a razor-sharp urban crime thriller.',
  },
  {
    id:238,
    original_language:'en',titleEn:'The Godfather',titleTr:'Baba',year:'1972',
    status:'Watched',rating:10,favorite:true,watched_date:'2026-05-15',
    noteTr:'Işık gölge kullanımı ve aile trajedisi hâlâ sinemanın zirvesi.',
    noteEn:'Chiaroscuro lighting and family tragedy remain the gold standard of cinema.',
  },
  {
    id:427008,
    original_language:'tr',titleTr:'Dağ II',titleEn:'Dağ II',year:'2016',
    status:'Watched',rating:9,favorite:true,watched_date:'2026-10-19',
    noteTr:'Gerçekçi sahne atmosferi ve silah arkadaşlığı duygusu Türk sinemasında ayrı bir yerde.',
    noteEn:'Gritty realism and brotherhood set it apart in modern Turkish cinema.',
  },
  {
    id:27205,
    original_language:'en',titleEn:'Inception',titleTr:'Başlangıç',year:'2010',
    status:'Watched',rating:9,favorite:true,watched_date:'2026-08-14',
    noteTr:'Katmanlı kurgu ve koridor sahnesinin ritmi bir an bile düşmüyor.',
    noteEn:'Layered editing and that zero-gravity hallway sequence never lose momentum.',
  },
  {
    id:496243,
    original_language:'ko',originalTitle:'기생충',titleEn:'Parasite',titleTr:'Parazit',year:'2019',
    status:'Watched',rating:10,favorite:true,watched_date:'2026-11-14',
    noteTr:'Sınıf ayrımını mimari ve merdivenler üzerinden anlatan keskin bir kara mizah.',
    noteEn:'Flawless dark satire telling class divide through architecture and staircases.',
  },
  {
    id:872585,
    original_language:'en',titleEn:'Oppenheimer',titleTr:'Oppenheimer',year:'2023',
    status:'Watched',rating:8,favorite:false,watched_date:'2026-07-19',
    noteTr:'Üç saatlik bir biyografiyi gerilim filmi temposunda nefes almadan izletiyor.',
    noteEn:'Turns a three-hour biographical drama into a breathless thriller.',
  },
  {
    id:569094,
    original_language:'en',titleEn:'Spider-Man: Across the Spider-Verse',titleTr:'Örümcek-Adam: Örümcek-Evrenine Geçiş',year:'2023',
    status:'Watched',rating:9,favorite:false,watched_date:'2026-10-03',
    noteTr:'Her kare elle boyanmış bir sanat kitabı sayfası gibi akıyor.',
    noteEn:'Every single frame moves like a hand-painted art book brought to life.',
  },
  {
    id:335984,
    original_language:'en',titleEn:'Blade Runner 2049',titleTr:'Blade Runner 2049: Bıçak Sırtı',year:'2017',
    status:'Watched',rating:8,favorite:false,watched_date:'2026-06-24',
    noteTr:'Roger Deakins’in sisli turuncu kadrajları tek başına bir sergi niteliğinde.',
    noteEn:'Roger Deakins’ amber haze compositions are a gallery exhibition in motion.',
  },
  {
    id:244786,
    original_language:'en',titleEn:'Whiplash',titleTr:'Whiplash',year:'2014',
    status:'Watchlist',rating:null,favorite:false,watched_date:null,
    noteTr:'',noteEn:'',
  },
  {
    id:129,
    original_language:'ja',originalTitle:'千と千尋の神隠し',titleEn:'Spirited Away',titleTr:'Ruhların Kaçışı',year:'2001',
    status:'Watchlist',rating:null,favorite:false,watched_date:null,
    noteTr:'',noteEn:'',
  },
];

const SEED_BY_ID=new Map(SAMPLE_LIBRARY_SEEDS.map(s=>[s.id,s]));

export function buildSampleWorkspace(lang='en'){
  const isTr=lang==='tr';
  const entries={};
  const total=SAMPLE_LIBRARY_SEEDS.length;
  SAMPLE_LIBRARY_SEEDS.forEach((seed,idx)=>{
    const key='tmdb:'+seed.id;
    const orderNum=String(total-idx).padStart(4,'0');
    entries[key]={
      key,
      sample:true,
      data:{
        status:seed.status,
        rating:seed.rating,
        favorite:seed.favorite,
        watched_date:seed.watched_date,
        note:(isTr ? seed.noteTr : seed.noteEn) || null,
        order_key:'sample:'+orderNum,
        added_at:`2026-11-${String(28-idx).padStart(2,'0')}T18:00:00Z`,
        deleted_at:null,
      },
    };
  });
  return {entries,isSample:true,enabled:false};
}

export function sampleFallbackMeta(lang='en'){
  const nLang=normalizeLang(lang);
  const isTr=nLang==='tr';
  const out={};
  for(const seed of SAMPLE_LIBRARY_SEEDS){
    const orig=seed.originalTitle || (seed.original_language==='tr' ? (seed.titleTr || seed.titleEn) : seed.titleEn);
    const title=isTr
      ? (seed.titleTr || seed.titleEn)
      : (seed.original_language==='tr' ? (seed.titleTr || seed.titleEn) : seed.titleEn);
    out[nLang+':'+seed.id]={
      id:seed.id,
      original_language:seed.original_language,
      original_title:orig,
      international_title:seed.titleEn,
      title,
      release_date:seed.year+'-01-01',
    };
  }
  return out;
}

export function mergeSampleMeta(cachedMeta,lang='en'){
  const nLang=normalizeLang(lang);
  const fallback=nLang!=='en' ? {...sampleFallbackMeta('en'),...sampleFallbackMeta(nLang)} : sampleFallbackMeta('en');
  const merged={...fallback};
  if(cachedMeta && typeof cachedMeta==='object'){
    for(const [k,v] of Object.entries(cachedMeta)){
      if(!v || typeof v!=='object')continue;
      const id=Number(v.id || String(k).split(':')[1]);
      const seed=SEED_BY_ID.get(id);
      merged[k]=seed && !v.international_title
        ? {...v,international_title:seed.titleEn}
        : v;
    }
  }
  return merged;
}
