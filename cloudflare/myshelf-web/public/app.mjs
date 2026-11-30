import * as store from './storage.mjs';
import * as peopleStore from './people-storage.mjs';
import {LIBRARY_PAGE_SIZE,LIBRARY_SORTS,sliceLibrary,libraryMetadataKeys,displayMovieTitle} from './library-model.mjs';
import {peopleState,peoplePending} from './people-model.mjs';
import {equal,iso} from './sync-model.mjs';
import {tr,en} from './strings.mjs';
import {nameAllowed} from './name-policy.mjs';
import {dailyPosters,posterDay,posterPicks} from './hero.mjs';
import {createCommunityPages} from './community-pages.mjs';
import {createStatsPage} from './stats-page.mjs';
import {createImportUI} from './import-ui.mjs';
import {initCinemaUX,withTransition,NOIR_SILHOUETTE_SVG} from './cinema-ux.mjs';
import {buildSampleWorkspace,mergeSampleMeta} from './sample-library.mjs';
import {computeCinemaStats} from './stats-model.mjs';

const $=s=>document.querySelector(s), e=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const savedLibView=localStorage.getItem('myshelf-library-view');
const savedTitleMode=localStorage.getItem('myshelf-title-mode');
const state={
  lang:localStorage.getItem('myshelf-language') || (navigator.language.toLowerCase().startsWith('tr') ? 'tr' : 'en'),
  titleMode:savedTitleMode==='localized' ? 'localized' : 'original',
  titleModeChosen:savedTitleMode==='original' || savedTitleMode==='localized',
  libraryView:['editorial','shelf','posters'].includes(savedLibView) ? savedLibView : 'editorial',
  guestMode:localStorage.getItem('myshelf-guest-mode')==='1',
  hideLibraryDiscover:false,
  user:null,owner:'guest',timed:false,syncing:false,error:null,view:0,query:'',discover:'trending',discoverGenre:0,page:1,
  libraryPage:1,libraryQuery:'',librarySort:'default',results:[],filter:'all',
  auth:{flow:'signin',step:'email',email:'',avatar:'cat-luna'},detail:null,
};
function catalogLangKey(){
  return (state.lang==='tr' && state.titleMode==='localized') ? 'tr' : 'en';
}
function catalogLangParam(){
  return catalogLangKey()==='tr' ? 'tr-TR' : 'en-US';
}
function setTitleMode(mode,{silent=false}={}){
  if(mode!=='original' && mode!=='localized')return;
  state.titleMode=mode;
  state.titleModeChosen=true;
  try{localStorage.setItem('myshelf-title-mode',mode);}catch{}
  community?.invalidateRecommendations?.(state.owner,{clearCurrent:true});
  if(!silent)toast(t(mode==='original' ? 'titleModeSavedOrig' : 'titleModeSavedLoc'));
  render();
  if($('#movie-dialog')?.open && state.detail)movie(state.detail.id,state.detail.key);
}
function switchTitleMode(){
  setTitleMode(state.titleMode==='original' ? 'localized' : 'original');
}
function titleModeBannerMarkup(){
  if(state.lang!=='tr' || state.titleModeChosen)return '';
  return `<section class="title-mode-banner" aria-label="${e(t('titleModeEyebrow'))}">`+
    `<div class="title-mode-head"><span class="eyebrow"><span class="dot"></span>${e(t('titleModeEyebrow'))}</span><h2>${e(t('titleModeBannerTitle'))}</h2><p>${e(t('titleModeBannerP'))}</p></div>`+
    `<div class="title-mode-grid">`+
      `<button type="button" class="title-mode-choice ${state.titleMode==='original'?'is-active':''}" data-title-mode="original">`+
        `<span class="title-mode-badge">${e(t('titleModeOrigBadge'))}</span>`+
        `<div class="title-mode-preview" aria-hidden="true">`+
          `<figure class="title-mode-poster"><img src="https://image.tmdb.org/t/p/w342/xlaY2zyzMfkhk0HSC5VUwzoZPU1.jpg" alt="" loading="lazy" decoding="async"><figcaption>Inception</figcaption></figure>`+
          `<figure class="title-mode-poster"><img src="https://image.tmdb.org/t/p/w342/vQWk5YBFWF4bZaofAbv0tShwBvQ.jpg" alt="" loading="lazy" decoding="async"><figcaption>Pulp Fiction</figcaption></figure>`+
        `</div>`+
        `<strong>${e(t('titleModeOrigTitle'))}</strong>`+
        `<small>${e(t('titleModeOrigDesc'))}</small>`+
      `</button>`+
      `<button type="button" class="title-mode-choice ${state.titleMode==='localized'?'is-active':''}" data-title-mode="localized">`+
        `<span class="title-mode-badge">${e(t('titleModeLocBadge'))}</span>`+
        `<div class="title-mode-preview" aria-hidden="true">`+
          `<figure class="title-mode-poster"><img src="https://image.tmdb.org/t/p/w342/xn0Kcg4e6p0mLxVS3nAWhNmW2Ni.jpg" alt="" loading="lazy" decoding="async"><figcaption>Başlangıç</figcaption></figure>`+
          `<figure class="title-mode-poster"><img src="https://image.tmdb.org/t/p/w342/AgY33Wtg4737MhYopJSFyKWhKsO.jpg" alt="" loading="lazy" decoding="async"><figcaption>Ucuz Roman</figcaption></figure>`+
        `</div>`+
        `<strong>${e(t('titleModeLocTitle'))}</strong>`+
        `<small>${e(t('titleModeLocDesc'))}</small>`+
      `</button>`+
    `</div>`+
  `</section>`;
}
function resolveFilmForView(id,metaMap){
  const trMeta=metaMap?.['tr:'+id] || null;
  const enMeta=metaMap?.['en:'+id] || null;
  if(!trMeta && !enMeta)return {id,title:'TMDB #'+id,release_date:''};
  const primary=state.lang==='tr' ? (trMeta || enMeta) : (enMeta || trMeta);
  const secondary=state.lang==='tr' ? enMeta : trMeta;
  const origLang=String(primary?.original_language || secondary?.original_language || '').toLowerCase();
  const preferTrArt=origLang==='tr' || (state.lang==='tr' && state.titleMode==='localized');
  const useOriginalArt=state.lang==='tr' && state.titleMode==='original' && origLang!=='tr';
  return {
    ...(secondary || {}),
    ...(primary || {}),
    international_title:enMeta?.title || primary?.international_title || secondary?.international_title,
    poster_path:(preferTrArt ? (trMeta?.poster_path || enMeta?.poster_path) : (useOriginalArt ? (enMeta?.poster_path || trMeta?.poster_path) : (primary?.poster_path || secondary?.poster_path))) || null,
    backdrop_path:(useOriginalArt ? (enMeta?.backdrop_path || trMeta?.backdrop_path) : (primary?.backdrop_path || secondary?.backdrop_path)) || null,
    credits:primary?.credits?.cast || primary?.credits?.crew ? primary.credits : secondary?.credits || null,
    overview:primary?.overview || secondary?.overview || '',
    genres:primary?.genres?.length ? primary.genres : secondary?.genres || [],
  };
}
function setGuestMode(on){
  state.guestMode=Boolean(on);
  try{if(on)localStorage.setItem('myshelf-guest-mode','1');else localStorage.removeItem('myshelf-guest-mode');}catch{}
}
function resolveLibraryWorkspace(realWork){
  const activeCount=Object.values(realWork?.entries || {}).filter(x=>x?.data && !x.data.deleted_at).length;
  if(state.owner==='guest' && activeCount===0 && !state.guestMode){
    return {work:buildSampleWorkspace(state.lang),isSample:true,realCount:0};
  }
  return {work:realWork,isSample:false,realCount:activeCount};
}
const DISCOVER_GENRES=[
  [28,'Aksiyon','Action'],[18,'Dram','Drama'],[878,'Bilim-Kurgu','Sci-Fi'],[80,'Suç','Crime'],
  [53,'Gerilim','Thriller'],[16,'Animasyon','Animation'],[14,'Fantastik','Fantasy'],[35,'Komedi','Comedy'],
  [10749,'Romantik','Romance'],[36,'Tarih','History'],[27,'Korku','Horror'],[99,'Belgesel','Documentary'],
];
const avatarIds=['luna','cocoa','sunshine','sage','coral','cloud','midnight','peach','sky','mocha','lilac','mint','cherry','gold','ocean','silver'].map(s=>'cat-'+s);
const t=key=>(state.lang==='tr' ? tr : en)[key] || key;
const image=(path,size='w342')=>/^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(path || '') ? 'https://image.tmdb.org/t/p/'+size+path : '';
let peopleRetryAt=0,peopleRole='actor',peoplePageNumber=1,libraryScope='',dragPodiumId=null;
let retryAt=0,failures=0,syncTimer,toastTimer,searchTimer,noteAutosaveTimer;

function setPageBackdrop(url,{ambient=false}={}){
  const el=$('#page-backdrop');
  if(!el)return;
  if(!url){
    el.replaceChildren();
    el.classList.remove('is-active','is-library-ambient');
    document.body.classList.remove('has-cinema-backdrop');
    return;
  }
  const img=document.createElement('img');
  img.className='page-cinema-backdrop-img';
  img.src=url;img.alt='';img.loading='eager';img.decoding='async';
  img.addEventListener('error',()=>setPageBackdrop(null));
  el.replaceChildren(img);
  el.classList.add('is-active');
  el.classList.toggle('is-library-ambient',Boolean(ambient));
  document.body.classList.add('has-cinema-backdrop');
}

function pickLivingBackdrop(activeEntries,meta,lang){
  const fallback=lang==='tr' ? 'en' : 'tr';
  const candidates=[];
  for(const entry of activeEntries){
    const d=entry?.data;
    if(!d || d.deleted_at || !entry.key.startsWith('tmdb:'))continue;
    if(!d.favorite && !(Number.isInteger(d.rating) && d.rating>=8))continue;
    const id=Number(entry.key.split(':')[1]);
    const m=resolveFilmForView(id,meta);
    const url=image(m?.backdrop_path,'w1280');
    if(url)candidates.push({id,url,title:displayMovieTitle(m,'',{mode:state.titleMode}),year:m.release_date?.slice(0,4) || ''});
  }
  if(!candidates.length)return null;
  let lastId='';
  try{lastId=sessionStorage.getItem('myshelf-last-backdrop-id') || '';}catch{}
  const fresh=candidates.filter(c=>String(c.id)!==lastId);
  const pool=fresh.length ? fresh : candidates;
  const chosen=pool[Math.floor(Math.random()*pool.length)];
  try{sessionStorage.setItem('myshelf-last-backdrop-id',String(chosen.id));}catch{}
  return chosen;
}

const bgApi=(path,body,owner=state.owner)=>api(path,body,owner,{priority:'low'});
const community=createCommunityPages({state,store,api,bgApi,t,e,image,card,render:()=>render(),navigate,errorText,toast});
const discoverCache=new Map();
const DISCOVER_CACHE_TTL=3*60*1000;
function cachedCatalogFetch(path,{background=false}={}){
  const now=Date.now();
  const hit=discoverCache.get(path);
  if(hit && hit.expires>now)return Promise.resolve(hit.data);
  const client=background ? bgApi : api;
  return client('catalog/'+path).then(data=>{
    if(discoverCache.size>24)discoverCache.delete(discoverCache.keys().next().value);
    discoverCache.set(path,{data,expires:Date.now()+DISCOVER_CACHE_TTL});
    return data;
  });
}
const statsPage=createStatsPage({state,store,t,e,image,toast,openMovie:(id,key)=>movie(id,key),setPageBackdrop,pickLivingBackdrop,resolveLibraryWorkspace,mergeSampleMeta,catalog});
const importUi=createImportUI({state,store,api,t,e,queueSync,render:()=>render(),toast,navigate});

function toast(text,{countdown=false}={}){
  const el=$('#toast');
  el.textContent=text;
  if(countdown){
    const bar=document.createElement('span');
    bar.className='toast-timer-bar';
    el.appendChild(bar);
  }
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>el.classList.remove('visible'),countdown ? 7000 : 4500);
}
function errorText(error){return t(error?.code || error?.message)===(error?.code || error?.message) ? t('genericError') : t(error.code || error.message);}
async function api(path,body,owner=state.owner,{priority}={}){
  let response;
  try{response=await fetch('/api/'+path,{method:body===undefined ? 'GET' : 'POST',credentials:'same-origin',signal:AbortSignal.timeout(15000),...(priority ? {priority} : {}),headers:{...(body===undefined ? {} : {'Content-Type':'application/json','X-MyShelf-Client':'web-v1'}),...(owner!=='guest' ? {'X-MyShelf-Owner':owner} : {})},body:body===undefined ? undefined : JSON.stringify(body)});}catch{const err=Error('cloud_unavailable');err.code='cloud_unavailable';throw err;}
  let value;try{value=await response.json();}catch{throw Error('invalid_response');}
  if(!response.ok){const err=Error(value.error || 'genericError');err.code=value.error;err.status=response.status;throw err;}return value;
}
function translateShell(){
  document.documentElement.lang=state.lang;
  document.querySelectorAll('[data-i18n]').forEach(el=>{el.textContent=t(el.dataset.i18n);});
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el=>{el.placeholder=t(el.dataset.i18nPlaceholder);});
  $('#language').textContent=state.lang==='tr' ? 'EN' : 'TR';
  header();
}
function header(){
  $('#account-actions').innerHTML=state.user ? `<button class="user-button" data-action="profile"><img class="medallion-avatar" src="/assets/avatars/${e(state.user.profile?.avatar_id || 'cat-luna')}.svg" alt=""><span>${e(state.user.profile?.display_name || state.user.username || t('profile'))}</span></button>` : `<div class="account-buttons"><button type="button" class="google-signin-header" data-google-signin aria-label="${e(t('googleSignin'))}" title="${e(t('googleSignin'))}"><img src="/assets/google-g.svg" width="16" height="16" alt=""><span>Google</span></button><button class="quiet" data-auth="signin">${t('signin')}</button><button class="quiet signup-link" data-auth="signup">${t('signup')}</button></div>`;
  document.querySelectorAll('.header nav a, .mobile-bottom-dock a').forEach(a=>a.classList.toggle('active',a.pathname===location.pathname));
}
async function session(){
  const response=await api('session');const nextOwner=response.user?.id || 'guest';
  state.user=response.user;if(nextOwner!==state.owner){state.owner=nextOwner;state.libraryPage=1;}
  await store.pref('last-account',state.user);
  if(state.user){const adopt=await store.pref('pending-guest-adoption');if(adopt===state.owner){await store.copyGuest(state.owner);await store.pref('pending-guest-adoption',null);}}
  header();return response.user;
}

function card(movie,work,extra='',index=0){
  const id=movie.id,key='tmdb:'+id,entry=work.entries[key],saved=entry && !entry.data.deleted_at,isSample=Boolean(work?.isSample);
  const title=displayMovieTitle(movie,'TMDB #'+id,{mode:state.titleMode}),poster=image(movie.poster_path),backdrop=image(movie.backdrop_path,'w780') || poster;
  const year=movie.release_date?.slice(0,4) || '';
  const hasNote=saved && typeof entry.data.note==='string' && entry.data.note.trim().length>0;
  const noteFirstLine=hasNote ? entry.data.note.trim().replace(/\s+/g,' ') : '';
  const director=(movie.credits?.crew || []).find(p=>p.job==='Director')?.name || '';
  const isFav=Boolean(saved && entry.data.favorite);
  const ratingLabel=saved && entry.data.rating ? '★ '+entry.data.rating : movie.vote_average ? '★ '+Number(movie.vote_average).toFixed(1) : '';
  const backdropMarkup=backdrop ? `<div class="shelf-card-backdrop" aria-hidden="true"><img class="shelf-card-backdrop-img ${movie.backdrop_path?'':'is-poster-fallback'}" src="${backdrop}" alt="" loading="lazy"></div>` : '';
  const auraMarkup=poster ? `<div class="shelf-color-aura" aria-hidden="true"><img src="${poster}" alt="" loading="lazy"></div>` : '';
  const spineMarkup=`<div class="shelf-spine-face ${poster?'has-spine-art':''}" aria-hidden="true">${poster?`<img class="shelf-spine-art" src="${poster}" alt="" loading="lazy">`:''}<span class="shelf-spine-num">#${String(index+1).padStart(3,'0')}</span><span class="shelf-spine-title">${e(title)}</span><span class="shelf-spine-foot">${saved && entry.data.rating ? `<b>★${entry.data.rating}</b>` : ''}<span>${e(year || '—')}</span></span></div>`;
  const editorialDetail=saved ? `<div class="editorial-dossier"><span>${e([year,director,entry.data.watched_date].filter(Boolean).join(' · '))}</span>${noteFirstLine ? `<p class="card-note-whisper">“${e(noteFirstLine)}”</p>` : ''}</div>` : '';
  return `<article class="movie-card ${saved?'is-in-library':''} ${isSample?'is-sample-card':''} ${backdrop?'has-shelf-backdrop':''}">`+
    auraMarkup+
    backdropMarkup+
    spineMarkup+
    `<div class="poster-button">`+
      `<button class="poster-open" data-movie="${id}" aria-label="${e(title)}">${poster ? `<img src="${poster}" alt="${e(title)}" loading="lazy">` : `<span class="poster-fallback">${e(title)}</span>`}</button>`+
      `${extra ? `<span class="poster-label">${e(extra)}</span>` : ''}`+
      `${isFav ? `<span class="favorite-pill" aria-hidden="true">♥</span>` : ''}`+
      `${hasNote ? `<span class="note-pill" title="${e(t('hasNote'))}" aria-label="${e(t('hasNote'))}">✎</span>` : ''}`+
      `${isSample ? '' : `<button class="quick-add ${saved?'saved':''}" data-add="${id}" aria-label="${e((saved?t('saved'):t('add'))+' · '+title)}">${saved?'✓':'+'}</button>`}`+
    `</div>`+
    `<div class="card-copy-wrap">`+
      `<h3 class="card-title"><button class="plain-title" data-movie="${id}">${e(title)}</button></h3>`+
      `<div class="card-meta"><span>${e(year)}</span><span class="card-rating">${e(ratingLabel)}</span></div>`+
      (noteFirstLine ? `<p class="poster-note-whisper">${e(noteFirstLine)}</p>` : '')+
      editorialDetail+
    `</div>`+
  `</article>`;
}

async function catalog(id){
  const needOriginalArt=state.lang==='tr' && state.titleMode==='original';
  const key=state.lang+':'+id,old=await store.metadata(key);
  const enOld=needOriginalArt ? await store.metadata('en:'+id) : null;
  const hasPrimary=Boolean(old?.credits || (old && !navigator.onLine));
  const hasOriginal=!needOriginalArt || Boolean(enOld?.poster_path || !navigator.onLine || String(old?.original_language || '').toLowerCase()==='tr');
  if(hasPrimary && hasOriginal){
    return needOriginalArt ? resolveFilmForView(id,{['tr:'+id]:old,['en:'+id]:enOld}) : old;
  }
  const tasks=[];
  let primaryVal=old,enVal=enOld;
  if(!hasPrimary){
    tasks.push((async()=>{
      const value=await api(`catalog/movie/${id}?language=${state.lang==='tr'?'tr-TR':'en-US'}&append_to_response=credits`);
      if(value.id!==Number(id))throw Error('invalid_response');
      await store.cacheMetadata(key,value);
      primaryVal=value;
    })());
  }
  if(!hasOriginal){
    tasks.push((async()=>{
      try{
        const value=await api(`catalog/movie/${id}?language=en-US`);
        if(value.id===Number(id)){await store.cacheMetadata('en:'+id,value);enVal=value;}
      }catch{}
    })());
  }
  await Promise.all(tasks);
  if(!primaryVal)throw Error('catalog_unavailable');
  return needOriginalArt ? resolveFilmForView(id,{['tr:'+id]:primaryVal,['en:'+id]:enVal}) : primaryVal;
}

async function renderLibraryCards(items,work,prefetched=null,offset=0){
  const lang=state.lang,fallback=lang==='tr'?'en':'tr';
  const rawMeta=prefetched || await store.metadataBatch(libraryMetadataKeys(items,lang));
  const meta=work?.isSample ? mergeSampleMeta(rawMeta,lang) : rawMeta;
  return items.map((entry,idx)=>{
    const spineIdx=offset+idx;
    if(entry.data.custom){
      const hasNote=typeof entry.data.note==='string' && entry.data.note.trim().length>0;
      const noteFirst=hasNote ? entry.data.note.trim().split(/\r?\n/)[0] : '';
      const isFav=Boolean(entry.data.favorite);
      const cTitle=entry.data.custom.title;
      const cYear=entry.data.custom.year || '';
      return `<article class="movie-card is-in-library">`+
        `<div class="shelf-spine-face" aria-hidden="true"><span class="shelf-spine-num">#${String(spineIdx+1).padStart(3,'0')}</span><span class="shelf-spine-title">${e(cTitle)}</span><span class="shelf-spine-foot">${entry.data.rating?`<b>★${entry.data.rating}</b>`:''}<span>${e(cYear || '—')}</span></span></div>`+
        `<div class="poster-button"><button class="poster-open" data-custom="${e(entry.key)}"><span class="poster-fallback">${e(cTitle)}</span></button><span class="poster-label">${e(entry.data.status==='Watched'?t('watched'):t('watchlist'))}</span>${isFav ? `<span class="favorite-pill" aria-hidden="true">♥</span>` : ''}${hasNote ? `<span class="note-pill" title="${e(t('hasNote'))}" aria-label="${e(t('hasNote'))}">✎</span>` : ''}</div>`+
        `<div class="card-copy-wrap"><h3 class="card-title"><button class="plain-title" data-custom="${e(entry.key)}">${e(cTitle)}</button></h3><div class="card-meta"><span>${e(cYear)}</span><span class="card-rating">${entry.data.rating ? '★ '+entry.data.rating : ''}</span></div>${noteFirst?`<p class="poster-note-whisper">${e(noteFirst)}</p>`:''}<div class="editorial-dossier"><span>${e([cYear,entry.data.watched_date].filter(Boolean).join(' · '))}</span>${noteFirst?`<p class="card-note-whisper">“${e(noteFirst)}”</p>`:''}</div></div>`+
      `</article>`;
    }
    const id=Number(entry.key.split(':')[1]);
    const movie=resolveFilmForView(id,meta);
    return card(movie,work,entry.data.status==='Watched'?t('watched'):t('watchlist'),spineIdx);
  }).join('');
}

function libraryMoreMarkup(slice){
  return slice.hasMore ? `<button class="button secondary" id="library-load-more">${t('loadMore')} <span class="load-more-count">${slice.shown} / ${slice.total}</span></button>` : '';
}
function libraryNeedsAllMeta(){
  return Boolean(state.libraryQuery.trim()) || ['year_desc','year_asc','title_asc'].includes(state.librarySort);
}
async function gridLibrary(work){
  const scope=[work?.isSample?'sample':state.owner,state.filter,state.libraryQuery.trim(),state.librarySort].join(':');
  if(scope!==libraryScope){libraryScope=scope;state.libraryPage=1;}
  let meta=null;
  if(work?.isSample || libraryNeedsAllMeta()){
    const active=Object.values(work.entries || {}).filter(x=>x?.data && !x.data.deleted_at);
    const cached=await store.metadataBatch(libraryMetadataKeys(active,state.lang));
    meta=work?.isSample ? mergeSampleMeta(cached,state.lang) : cached;
  }
  const slice=sliceLibrary(work.entries,{filter:state.filter,query:state.libraryQuery,sort:state.librarySort,meta:meta || {},lang:state.lang,titleMode:state.titleMode,page:state.libraryPage,pageSize:LIBRARY_PAGE_SIZE});
  const cards=await renderLibraryCards(slice.items,work,meta,0);
  return {...slice,cards,meta};
}
function syncLabel(work){if(state.owner==='guest')return t('guest');if(!navigator.onLine)return t('offline');if(state.syncing)return t('syncing');if(state.error==='sign_in_required')return t('signInAgain');if(!work.enabled)return t('paused');if(Object.values(work.entries).some(e=>e.conflict))return t('conflictStatus');return store.pending(work) || peoplePending(work) || work.share_outbox || work.profile_pending || state.error ? t('pending') : t('upToDate');}

async function home(view){
  const work=await store.read(state.owner);
  $('#main').innerHTML=
    `<section class="cinema-spotlight-hero">`+
      `<div class="spotlight-backdrop" id="hero-spotlight-backdrop" aria-hidden="true"></div>`+
      `<div class="spotlight-grid">`+
        `<div class="spotlight-copy">`+
          `<div class="eyebrow"><span class="dot"></span>${t('eyebrow')}</div>`+
          `<h1>${t('hero1')}<br><span>${t('hero2')}</span></h1>`+
          `<p class="spotlight-lead">${t('intro')}</p>`+
          `<div class="spotlight-search-wrap" data-hero-search>`+
            `<form id="hero-search-form" class="spotlight-search-box" role="search">`+
              `<span class="spotlight-search-ico" aria-hidden="true">⌕</span>`+
              `<input name="query" type="search" autocomplete="off" role="combobox" aria-autocomplete="list" aria-controls="hero-suggestions" aria-expanded="false" placeholder="${e(t('heroSearchPlaceholder'))}" aria-label="${e(t('heroSearchPlaceholder'))}" maxlength="200">`+
              `<button type="submit" class="button small">${t('searchButton')}</button>`+
            `</form>`+
            `<ul id="hero-suggestions" class="spotlight-search-dropdown" role="listbox" hidden></ul>`+
          `</div>`+
          `<div class="actions spotlight-actions">`+
            `<a class="button" href="/discover" data-route>${t('start')} <span>→</span></a>`+
            `<a class="button secondary" href="/library" data-route>${t('library')}</a>`+
            `<span class="hero-note">${t('guestNote')}</span>`+
          `</div>`+
        `</div>`+
        `<aside class="spotlight-dock" aria-label="${t('dailyPosters')}">`+
          `<div class="spotlight-dock-head">`+
            `<span class="hero-kicker">✦ ${t('dailyPosters')}</span>`+
            `<a id="hero-spotlight-link" class="spotlight-detail-link" href="/discover" data-route>${t('spotlightViewFilm')}</a>`+
          `</div>`+
          `<div class="spotlight-now" aria-live="polite" aria-atomic="true">`+
            `<strong id="hero-caption-title">${t('posterHint')}</strong>`+
            `<span id="hero-caption-meta">${t('posterRefresh')}</span>`+
          `</div>`+
          `<div class="spotlight-strip" id="hero-posters"></div>`+
        `</aside>`+
      `</div>`+
    `</section>`+
    titleModeBannerMarkup()+
    `<section class="web-bento-grid" aria-label="Features">`+
      `<a class="web-bento-card is-wide is-shelf-bento" href="/library" data-route>`+
        `<div class="bento-copy"><span class="bento-num">01</span><h3>${e(t('bentoShelfTitle'))}</h3><p>${e(t('bentoShelfP'))}</p></div>`+
        `<div class="bento-mini-spines" aria-hidden="true"><i class="mini-spine s1"></i><i class="mini-spine s2"></i><i class="mini-spine s3 is-open"></i><i class="mini-spine s4"></i><i class="mini-spine s5"></i></div>`+
      `</a>`+
      `<a class="web-bento-card is-stats-bento" href="/stats" data-route>`+
        `<div class="bento-copy"><span class="bento-num">02</span><h3>${e(t('bentoStatsTitle'))}</h3><p>${e(t('bentoStatsP'))}</p></div>`+
        `<svg class="bento-mini-radar" viewBox="0 0 120 90" aria-hidden="true"><polygon points="60,10 100,32 100,66 60,86 20,66 20,32" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1"/><polygon points="60,18 92,36 86,62 60,78 32,58 38,34" fill="rgba(229,199,135,0.24)" stroke="#e5c787" stroke-width="1.6"/><circle cx="60" cy="18" r="2.8" fill="#fae4ac"/><circle cx="92" cy="36" r="2.8" fill="#fae4ac"/><circle cx="32" cy="58" r="2.8" fill="#c4b1ff"/></svg>`+
      `</a>`+
      `<a class="web-bento-card is-vault-bento" href="/library" data-route>`+
        `<div class="bento-copy"><span class="bento-num">03</span><h3>${e(t('bentoVaultTitle'))}</h3><p>${e(t('bentoVaultP'))}</p></div>`+
        `<div class="bento-mini-ticket" aria-hidden="true"><span>🎟 #MML-VAULT</span><b>🔒 ${e(t('personalNote'))}</b></div>`+
      `</a>`+
      `<a class="web-bento-card is-wide is-sync-bento" href="https://github.com/keremakcn/MyMovieList/releases/latest" target="_blank" rel="noopener">`+
        `<div class="bento-copy"><span class="bento-num">04</span><h3>${e(t('bentoSyncTitle'))}</h3><p>${e(t('bentoSyncP'))}</p></div>`+
        `<div class="bento-platforms" aria-hidden="true"><span>Windows .exe</span><span>Android .apk</span><span>macOS</span><span class="is-gold">Web PWA</span></div>`+
      `</a>`+
    `</section>`+
    `<section class="section"><div class="section-heading"><div><h2>${t('trending')}</h2><p>${t('trendingp')}</p></div><a class="text-link" href="/discover" data-route>${t('seeAll')}</a></div><div class="movie-grid home-grid cinema-poster-wall" id="home-films"><div class="status-line"><span class="spinner"></span></div></div></section>`+
    `<section class="join-banner"><div><h2>${t('join')}</h2><p>${t('joinp')}</p></div><a class="button" href="https://github.com/keremakcn/MyMovieList/releases/latest" target="_blank" rel="noopener">${t('download')}</a></section>`;
  {
    const wrap=$('[data-hero-search]');
    const input=wrap?.querySelector('input[name="query"]');
    const list=wrap?.querySelector('#hero-suggestions');
    if(wrap && input && list){
      let timer,rev=0,selected=-1,items=[];
      const close=()=>{++rev;clearTimeout(timer);list.hidden=true;input.setAttribute('aria-expanded','false');selected=-1;};
      const select=idx=>{selected=idx;[...list.children].forEach((el,i)=>el.setAttribute('aria-selected',String(i===idx)));if(idx>=0 && list.children[idx])list.children[idx].scrollIntoView({block:'nearest'});};
      const openItem=idx=>{const m=items[idx];if(!m)return;close();movie(m.id);};
      const draw=rows=>{
        items=rows || [];selected=-1;list.replaceChildren();
        items.forEach((m,idx)=>{
          const li=document.createElement('li');
          li.className='spotlight-search-option';li.setAttribute('role','option');li.setAttribute('aria-selected','false');
          const title=displayMovieTitle(m,'TMDB #'+m.id,{mode:state.titleMode});
          const poster=image(m.poster_path,'w185');
          const year=m.release_date?.slice(0,4) || '';
          const rating=m.vote_average ? '★ '+Number(m.vote_average).toFixed(1) : '';
          li.innerHTML=`${poster ? `<img class="spotlight-search-thumb" src="${poster}" alt="" loading="lazy">` : ''}<span class="spotlight-search-copy"><strong>${e(title)}</strong><small>${e([year,rating].filter(Boolean).join(' · '))}</small></span>`;
          li.addEventListener('pointerdown',ev=>ev.preventDefault());
          li.addEventListener('click',()=>openItem(idx));
          li.addEventListener('pointermove',()=>select(idx));
          list.append(li);
        });
        list.hidden=!items.length;input.setAttribute('aria-expanded',String(Boolean(items.length)));
      };
      const schedule=()=>{
        close();
        const q=input.value.trim();
        if(q.length<2)return;
        const cur=rev;
        timer=setTimeout(async()=>{
          try{
            const res=await api(`catalog/search/movie?query=${encodeURIComponent(q)}&language=${catalogLangParam()}&include_adult=false&page=1`);
            if(cur!==rev || !input.isConnected)return;
            draw((res.results || []).filter(m=>m?.id && !m.adult).slice(0,6));
          }catch{if(cur===rev)close();}
        },240);
      };
      input.addEventListener('input',schedule);
      input.addEventListener('focus',()=>{if(input.value.trim().length>=2)schedule();});
      input.addEventListener('keydown',ev=>{
        if(list.hidden || !items.length)return;
        if(ev.key==='ArrowDown'){ev.preventDefault();select((selected+1)%items.length);}
        else if(ev.key==='ArrowUp'){ev.preventDefault();select((selected-1+items.length)%items.length);}
        else if(ev.key==='Enter' && selected>=0){ev.preventDefault();openItem(selected);}
        else if(ev.key==='Escape'){ev.preventDefault();close();}
      });
      wrap.addEventListener('focusout',()=>setTimeout(()=>{if(!wrap.contains(document.activeElement))close();},0));
    }
  }
  let weekly=[];
  await Promise.allSettled([
    refreshHero(view),
    (async()=>{
      try{
        const catKey=catalogLangKey();
        const trendPath=`trending/movie/week?language=${catalogLangParam()}&page=1`;
        const response=await cachedCatalogFetch(trendPath);
        if(view!==state.view)return;
        weekly=(response.results || []).filter(m=>!m.adult).slice(0,12);
        $('#home-films').innerHTML=weekly.map((m,i)=>card(m,work,'',i)).join('');
        for(const m of weekly)await store.cacheMetadata(catKey+':'+m.id,m);
      }catch(err){if(view===state.view)$('#home-films').innerHTML=`<p>${e(errorText(err))}</p>`;}
    })()
  ]);
  if(view===state.view && !$('#hero-posters').children.length){
    const fallback=posterPicks(weekly);
    if(fallback.length)showHero(fallback,'');
    else $('#hero-caption-meta').textContent=t('posterUnavailable');
  }
}

async function refreshHero(view=state.view){
  const stage=$('#hero-posters');
  const catLang=catalogLangKey();
  const stamp=posterDay()+':'+catLang;
  if(!stage || stage.dataset.day===stamp)return;
  const language=state.lang;
  const selection=await dailyPosters(catLang,{pref:store.pref,fetchCatalog:api});
  if(view!==state.view || language!==state.lang || catLang!==catalogLangKey() || !stage.isConnected)return;
  if(stage.dataset.day!==(selection.day+':'+catLang) || !stage.children.length)showHero(selection.films,selection.day+':'+catLang);
}
function showHero(films,day){
  const stage=$('#hero-posters');stage.dataset.day=day;
  stage.innerHTML=films.map((m,i)=>{const title=displayMovieTitle(m,'',{mode:state.titleMode});return `<a class="hero-poster ${i===0?'is-active':''}" href="/movie/${m.id}" data-route aria-label="${e(title+' · '+t('filmDetails'))}"><img src="${image(m.poster_path,'w500')}" alt="${e(title)}" width="500" height="750"${i===0?' fetchpriority="high"':''} decoding="async"><span class="hero-poster-open" aria-hidden="true">↗</span></a>`;}).join('');
  const links=[...stage.children],captionTitle=$('#hero-caption-title'),captionMeta=$('#hero-caption-meta'),bdBox=$('#hero-spotlight-backdrop'),detailLink=$('#hero-spotlight-link');
  let activeIndex=0;
  const activate=(index,{initial=false}={})=>{
    if(index<0 || index>=films.length)return;
    activeIndex=index;
    links.forEach((item,i)=>item.classList.toggle('is-active',i===index));
    const film=films[index];
    const filmTitle=film ? displayMovieTitle(film,'',{mode:state.titleMode}) : '';
    if(captionTitle)captionTitle.textContent=film ? filmTitle : t('posterHint');
    if(captionMeta)captionMeta.textContent=film ? [film.release_date?.slice(0,4),film.vote_average>0?'★ '+Number(film.vote_average).toFixed(1):''].filter(Boolean).join(' · ') : t('posterRefresh');
    if(detailLink && film)detailLink.setAttribute('href','/movie/'+film.id);
    if(bdBox && film){
      const url=image(film.backdrop_path,'w1280') || image(film.poster_path,'w500');
      if(url && bdBox.dataset.src!==url){
        bdBox.dataset.src=url;
        const img=document.createElement('img');
        img.src=url;img.alt='';img.decoding='async';
        if(initial)img.fetchPriority='high';
        bdBox.replaceChildren(img);
      }
      cinemaUx?.setAmbientSeed(filmTitle);
    }
  };
  links.forEach((link,i)=>{
    link.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch')activate(i);});
    link.addEventListener('focus',()=>activate(i));
  });
  activate(activeIndex,{initial:true});
}

async function moviePage(id,view){
  $('#movie-dialog').close();$('#movie-content').replaceChildren();state.detail=null;
  $('#main').innerHTML=`<section class="movie-page"><a class="text-link movie-back" href="/" data-route>← ${t('backHome')}</a><div id="movie-page-content"><div class="status-line"><span class="spinner"></span></div></div></section>`;
  await movie(id,null,{container:$('#movie-page-content'),modal:false,view});
  if(view===state.view && state.detail?.id===id)document.title=displayMovieTitle(state.detail.movie,'TMDB #'+id,{mode:state.titleMode})+' · MyMovieList';
}

async function discover(view){
  const genrePills=`<div class="discover-genre-bar" role="group" aria-label="Genres">`+
    `<button type="button" class="discover-genre-chip ${state.discoverGenre===0?'selected':''}" data-discover-genre="0">${e(t('allGenres'))}</button>`+
    DISCOVER_GENRES.map(([gid,trName,enName])=>`<button type="button" class="discover-genre-chip ${state.discoverGenre===gid?'selected':''}" data-discover-genre="${gid}">${e(state.lang==='tr'?trName:enName)}</button>`).join('')+
  `</div>`;
  $('#main').innerHTML=`<div class="page-head discover-hero-glass"><div class="eyebrow"><span class="dot"></span>${t('discover')}</div><h1>${t('discoverTitle')}</h1><p>${t('discoverp')}</p><div class="toolbar discover-toolbar"><form id="search-form" class="search-box"><input name="query" placeholder="${t('search')}" aria-label="${t('search')}" value="${e(state.query)}" maxlength="200"><button aria-label="${t('searchButton')}">⌕</button></form><div class="tabs">${['trending','topRated','classics'].map(k=>`<button class="tab ${state.discover===k && !state.discoverGenre?'selected':''}" data-discover="${k}">${t(k==='trending'?'trendingTab':k)}</button>`).join('')}</div><label class="check-row discover-hide-toggle"><input type="checkbox" id="discover-hide-saved" ${state.hideLibraryDiscover?'checked':''}><span>${e(t('hideInLibrary'))}</span></label></div>${genrePills}</div>${titleModeBannerMarkup()}<div class="movie-grid cinema-poster-wall ${state.hideLibraryDiscover?'hide-saved-cards':''}" id="discover-grid"></div><div class="load-more"><button class="button secondary" id="load-more">${t('loadMore')}</button></div>`;
  await loadDiscover(view);
}
async function loadDiscover(view=state.view){
  const button=$('#load-more');if(button)button.disabled=true;
  let path;
  if(state.query){
    path='search/movie?query='+encodeURIComponent(state.query);
  }else if(state.discoverGenre){
    path='discover/movie?sort_by=popularity.desc&vote_count.gte=200&with_genres='+state.discoverGenre;
  }else if(state.discover==='trending'){
    path='trending/movie/week?';
  }else{
    path='discover/movie?sort_by=vote_average.desc&vote_count.gte=1000&'+(state.discover==='classics' ? 'primary_release_date.lte='+(new Date().getFullYear()-10)+'-12-31&' : '');
  }
  const catKey=catalogLangKey();
  path+=(path.endsWith('?') || path.endsWith('&') ? '' : '&')+'language='+catalogLangParam()+'&page='+state.page;
  try{
    const response=state.query ? await api('catalog/'+path) : await cachedCatalogFetch(path);if(view!==state.view)return;
    const films=(response.results || []).filter(m=>!m.adult);state.results=state.page===1 ? films : [...state.results,...films];
    const unique=[...new Map(state.results.map(m=>[m.id,m])).values()],work=await store.read(state.owner);
    $('#discover-grid').innerHTML=unique.length ? unique.map((m,i)=>card(m,work,'',i)).join('') : `<div class="empty"><h2>${t('emptySearch')}</h2><p>${t('emptySearchp')}</p></div>`;
    for(const m of films)await store.cacheMetadata(catKey+':'+m.id,m);
    if(button)button.hidden=state.page>=response.total_pages || !films.length;
  }catch(err){if(view===state.view)toast(errorText(err));}finally{if(button)button.disabled=false;}
}

function setLibraryView(next){
  if(!['shelf','posters','editorial'].includes(next))return;
  state.libraryView=next;
  try{localStorage.setItem('myshelf-library-view',next);}catch{}
}

async function library(view){
  const realWork=await store.read(state.owner);
  const {work,isSample}=resolveLibraryWorkspace(realWork);
  const active=Object.values(work.entries).filter(x=>!x.data.deleted_at),count=active.length;
  const watchedCount=active.filter(x=>x.data.status==='Watched').length;
  const watchlistCount=active.filter(x=>x.data.status==='Watchlist').length;
  const favCount=active.filter(x=>x.data.favorite).length;
  const ratedEntries=active.filter(x=>Number.isInteger(x.data.rating));
  const avgNum=ratedEntries.length ? (ratedEntries.reduce((sum,x)=>sum+x.data.rating,0)/ratedEntries.length) : null;
  const avgRating=avgNum!==null ? avgNum.toFixed(1) : '—';
  const grid=await gridLibrary(work);if(view!==state.view)return;
  const allMeta=grid.meta || await store.metadataBatch(libraryMetadataKeys(active.slice(0,80),state.lang));
  if(view!==state.view)return;
  const living=pickLivingBackdrop(active,allMeta,state.lang);
  setPageBackdrop(living?.url || null,{ambient:true});
  const emptyBlock=count===0
    ? `<div class="empty"><h2>${t('emptyLibrary')}</h2><p>${t('emptyLibraryp')}</p><div class="actions center-actions"><a class="button" href="/discover" data-route>${t('browse')} →</a><button class="button secondary" data-action="external-import">${t('importExternal')}</button>${state.owner==='guest'?`<button type="button" class="quiet accent-link" data-action="preview-sample">✦ ${t('previewSampleLink')}</button>`:''}</div></div>`
    : `<div class="empty"><h2>${t('libraryNoMatch')}</h2><p>${t('libraryNoMatchP')}</p><div class="actions center-actions"><button class="button secondary" data-clear-library-filters>${t('clearFilters')}</button></div></div>`;
  const viewSwitcher=`<div class="web-view-switcher" role="group" aria-label="View mode">`+
    [['editorial','viewEditorial','☰'],['shelf','viewShelf','▮▮'],['posters','viewPosters','⊞']].map(([id,lbl,sym])=>
      `<button type="button" class="web-view-btn ${state.libraryView===id?'selected':''}" data-lib-view="${id}" aria-pressed="${state.libraryView===id}"><span>${sym}</span> ${e(t(lbl))}</button>`
    ).join('')+
  `</div>`;
  const backdropTag=`<span class="living-backdrop-tag" id="library-backdrop-tag"${living?'':' hidden'}>${living ? `✦ ${e(living.title)}${living.year?' · '+e(living.year):''}` : ''}</span>`;
  const watchedPct=count ? Math.round((watchedCount*100)/count) : 0;
  const watchPct=count ? Math.round((watchlistCount*100)/count) : 0;
  const favPct=count ? Math.round((favCount*100)/count) : 0;
  const avgPct=avgNum!==null ? Math.round(avgNum*10) : 0;
  const sampleBanner=isSample
    ? `<section class="sample-library-banner" aria-label="${e(t('sampleLibraryBadge'))}">`+
        `<div class="sample-banner-copy"><strong>✦ ${e(t('sampleBannerTitle'))}</strong><p>${e(t('sampleBannerP'))}</p></div>`+
        `<div class="actions sample-banner-actions">`+
          `<button type="button" class="button small" data-auth="signin">${t('signin')}</button>`+
          `<button type="button" class="button secondary small" data-auth="signup">${t('signup')}</button>`+
          `<button type="button" class="button sample-guest-btn small" data-action="start-guest">${t('startGuestBtn')}</button>`+
        `</div>`+
      `</section>`
    : (state.owner==='guest' ? `<div class="info-banner">${t('guestBanner')} <button class="quiet red" data-auth="signup">${t('signup')} →</button></div>` : '');
  const titleModePill=state.lang==='tr'
    ? `<button type="button" class="title-mode-pill" data-toggle-title-mode title="${e(t('titleModeSettingsP'))}"><span class="title-mode-pill-k">${e(t('titleModePillLabel'))}:</span><strong>${e(state.titleMode==='original'?t('titleModeShortOrig'):t('titleModeShortLoc'))}</strong></button>`
    : '';
  $('#main').innerHTML=
    `<div class="page-head library-hero-glass ${isSample?'is-sample-hero':''}">`+
      `<div class="eyebrow">${isSample ? `<span class="sample-pill-badge">✦ ${e(t('sampleLibraryBadge'))}</span>` : `<span class="dot"></span>`}${count} ${t('filmCount')}</div>`+
      `<h1>${isSample ? t('sampleLibraryTitle') : t('libraryTitle')}</h1>`+
      `<p>${isSample ? t('sampleLibraryP') : t('libraryp')}</p>`+
      backdropTag+
      (isSample
        ? `<div class="library-head-links"><a class="text-link" href="/stats" data-route>◔ ${t('sampleStatsTitle').replace(/\.$/,'')} →</a></div>`
        : `<div class="library-head-links"><a class="text-link" href="/stats" data-route>◔ ${t('stats')} →</a><a class="text-link" href="/people" data-route>♡ ${t('favoritePeople')} →</a></div><div class="status-line ${state.error || store.pending(work) ? 'attention':''}"><span class="dot"></span><span id="sync-label">${syncLabel(work)}</span></div>`)+
    `</div>`+
    sampleBanner+
    titleModeBannerMarkup()+
    (count>0 ? `<div class="library-kpis library-bento-v3">`+
      `<button class="kpi-chip kpi-bento is-watched ${state.filter==='watched'?'active':''}" data-filter="watched"><span class="kpi-bento-head"><span>${e(t('statsWatched'))}</span><i class="kpi-bento-ico">✓</i></span><strong>${watchedCount}</strong><progress class="kpi-meter" value="${watchedPct}" max="100"></progress></button>`+
      `<button class="kpi-chip kpi-bento is-watchlist ${state.filter==='watchlist'?'active':''}" data-filter="watchlist"><span class="kpi-bento-head"><span>${e(t('statsWatchlist'))}</span><i class="kpi-bento-ico">◷</i></span><strong>${watchlistCount}</strong><progress class="kpi-meter" value="${watchPct}" max="100"></progress></button>`+
      `<button class="kpi-chip kpi-bento is-fav ${state.filter==='favorites'?'active':''}" data-filter="favorites"><span class="kpi-bento-head"><span>${e(t('statsFavorites'))}</span><i class="kpi-bento-ico">♡</i></span><strong>${favCount}</strong><progress class="kpi-meter" value="${favPct}" max="100"></progress></button>`+
      `<a class="kpi-chip kpi-bento is-avg" href="/stats" data-route><span class="kpi-bento-head"><span>${e(t('statsAvgRating'))}</span><i class="kpi-bento-ico">★</i></span><strong class="gold-text">${avgRating==='—'?'—':avgRating+'/10'}</strong><progress class="kpi-meter" value="${avgPct}" max="100"></progress></a>`+
    `</div>` : '')+
    `<div class="toolbar library-toolbar">`+
      `<div class="tabs sliding-tabs">${['all','watchlist','watched','favorites'].map(k=>`<button class="tab ${state.filter===k?'selected':''}" data-filter="${k}">${t(k)}</button>`).join('')}</div>`+
      `<div class="library-controls">`+
        `<div class="search-box library-search-box"><input id="library-search" type="search" placeholder="${e(t('librarySearch'))}" aria-label="${e(t('librarySearch'))}" value="${e(state.libraryQuery)}" maxlength="120"></div>`+
        `<select id="library-sort" class="library-sort" aria-label="${e(t('librarySort'))}">${LIBRARY_SORTS.map(s=>`<option value="${s}" ${state.librarySort===s?'selected':''}>${e(t('sort_'+s))}</option>`).join('')}</select>`+
      `</div>`+
      viewSwitcher+
      titleModePill+
      (isSample ? '' : `<div class="actions library-io-actions"><button class="quiet accent-link" data-action="external-import">${t('importExternal')}</button><button class="quiet" data-action="export">${t('export')} ↗</button><label class="quiet import-label">${t('import')}<input type="file" id="import-file" accept="application/json,.json" hidden></label></div>`)+
    `</div>`+
    `<div id="library-results">${grid.cards ? `<div class="movie-grid view-${state.libraryView}" id="library-grid">${grid.cards}</div><div class="load-more" id="library-more">${libraryMoreMarkup(grid)}</div>` : emptyBlock}</div><div class="section"></div>`;
  cinemaUx?.layoutShelfRows?.($('#library-grid'));
  hydrate(work,view,grid.items);
}

async function refreshLibraryResults(){
  const container=$('#library-results');
  if(!container || location.pathname!=='/library')return;
  const view=state.view,owner=state.owner;
  const {work}=resolveLibraryWorkspace(await store.read(owner));
  const activeCount=Object.values(work.entries).filter(x=>!x.data.deleted_at).length;
  const grid=await gridLibrary(work);
  if(view!==state.view || owner!==state.owner || location.pathname!=='/library')return;
  if(grid.cards){
    container.innerHTML=`<div class="movie-grid view-${state.libraryView}" id="library-grid">${grid.cards}</div><div class="load-more" id="library-more">${libraryMoreMarkup(grid)}</div>`;
    cinemaUx?.layoutShelfRows?.($('#library-grid'));
    hydrate(work,view,grid.items);
  }else{
    container.innerHTML=activeCount===0
      ? `<div class="empty"><h2>${t('emptyLibrary')}</h2><p>${t('emptyLibraryp')}</p><div class="actions center-actions"><a class="button" href="/discover" data-route>${t('browse')} →</a><button class="button secondary" data-action="external-import">${t('importExternal')}</button>${state.owner==='guest'?`<button type="button" class="quiet accent-link" data-action="preview-sample">✦ ${t('previewSampleLink')}</button>`:''}</div></div>`
      : `<div class="empty"><h2>${t('libraryNoMatch')}</h2><p>${t('libraryNoMatchP')}</p><div class="actions center-actions"><button class="button secondary" data-clear-library-filters>${t('clearFilters')}</button></div></div>`;
  }
}

async function hydrate(work,view,items){
  const source=items || Object.values(work.entries).filter(e=>!e.data.deleted_at);
  const targets=source.filter(e=>e.key.startsWith('tmdb:') && !e.data.deleted_at).slice(0,24);
  if(!targets.length || !navigator.onLine)return;
  const needOriginalArt=state.lang==='tr' && state.titleMode==='original';
  const keys=targets.flatMap(entry=>{const id=Number(entry.key.split(':')[1]);return needOriginalArt ? ['tr:'+id,'en:'+id] : [state.lang+':'+id];});
  const cached=await store.metadataBatch(keys);
  const missing=targets.filter(entry=>{
    const id=Number(entry.key.split(':')[1]);
    const primary=cached[state.lang+':'+id];
    if(!primary?.credits)return true;
    if(needOriginalArt && String(primary.original_language || '').toLowerCase()!=='tr' && !cached['en:'+id]?.poster_path)return true;
    return false;
  });
  if(!missing.length)return;
  let updated=false;
  for(let i=0;i<missing.length;i+=4){
    if(!navigator.onLine || view!==state.view)return;
    const chunk=missing.slice(i,i+4);
    const results=await Promise.allSettled(chunk.map(entry=>catalog(Number(entry.key.split(':')[1]))));
    if(results.some(r=>r.status==='fulfilled'))updated=true;
    if(results.every(r=>r.status==='rejected'))break;
  }
  if(updated && view===state.view && location.pathname==='/library'){
    const resolved=resolveLibraryWorkspace(await store.read(state.owner));
    const nextGrid=await gridLibrary(resolved.work);
    if(view!==state.view)return;
    const grid=$('#library-grid');if(grid)grid.innerHTML=nextGrid.cards;
    const more=$('#library-more');if(more)more.innerHTML=libraryMoreMarkup(nextGrid);
    cinemaUx?.layoutShelfRows?.($('#library-grid'));
    const active=Object.values(resolved.work.entries).filter(x=>!x.data.deleted_at);
    const allMeta=nextGrid.meta || await store.metadataBatch(libraryMetadataKeys(active.slice(0,80),state.lang));
    const living=pickLivingBackdrop(active,allMeta,state.lang);
    if(living?.url){
      setPageBackdrop(living.url,{ambient:true});
      const tag=$('#library-backdrop-tag');
      if(tag){tag.textContent=`✦ ${living.title}${living.year?' · '+living.year:''}`;tag.hidden=false;}
    }
  }
}

function personalSummary(data){
  return e([t('status')+': '+t(data.status==='Watched'?'watched':'watchlist'),t('rating')+': '+(data.rating || t('unrated')),t('favorite')+': '+(data.favorite?'✓':'—'),t('watchedDate')+': '+(data.watched_date || '—'),...(data.deleted_at?[t('removed')]:[]),'',t('note')+':',data.note || '—'].join('\n'));
}

async function profilePage(view){
  if(!state.user){navigate('/library');auth('signin');return;}
  const work=await store.read(state.owner),active=Object.values(work.entries).filter(e=>!e.data.deleted_at),p=state.user.profile;
  const conflicts=Object.values(work.entries).filter(e=>e.conflict);
  let share=work.sharing,draft=work.showcase_draft;
  if(navigator.onLine)try{
    share=await api('profile/sharing-status',{});await store.mutate(state.owner,w=>{w.sharing=share;if(!w.showcase_draft && share.owner_settings)w.showcase_draft=share.owner_settings;});draft=(await store.read(state.owner)).showcase_draft;
  }catch{}
  if(view!==state.view)return;
  draft ||= {tmdb_ids:[],show_ratings:false,show_stats:false,show_people:false,show_studios:false};
  const tmdbActive=active.filter(e=>e.key.startsWith('tmdb:'));
  const pickMeta=await store.metadataBatch(libraryMetadataKeys(tmdbActive,state.lang));
  const podiumRow=draft.tmdb_ids.length
    ? `<p class="form-hint">${e(t('dragPodiumHint'))}</p><div class="curator-podium-row">${draft.tmdb_ids.map((id,idx)=>{const m=resolveFilmForView(id,pickMeta);const mt=displayMovieTitle(m,'TMDB #'+id,{mode:state.titleMode});return `<div class="podium-slot" draggable="true" data-podium-slot="${id}"><span class="podium-rank-num">#${idx+1}</span>${image(m?.poster_path)?`<img src="${image(m.poster_path)}" alt="${e(mt)}">`:`<span class="poster-fallback">${id}</span>`}<strong>${e(mt)}</strong></div>`;}).join('')}</div>`
    : '';
  const picks=tmdbActive.map(entry=>{const id=Number(entry.key.split(':')[1]),m=resolveFilmForView(id,pickMeta),mt=displayMovieTitle(m,'TMDB #'+id,{mode:state.titleMode});return `<button class="showcase-pick ${draft.tmdb_ids.includes(id)?'selected':''}" data-pick="${id}" aria-label="${e(mt)}" aria-pressed="${draft.tmdb_ids.includes(id)}">${image(m?.poster_path) ? `<img src="${image(m.poster_path)}" alt="${e(mt)}" loading="lazy">` : `<span class="poster-fallback">${id}</span>`}${draft.tmdb_ids.includes(id) ? `<span>${draft.tmdb_ids.indexOf(id)+1}</span>` : ''}</button>`;});
  const visMatrix=
    `<div class="visibility-preview-box" aria-label="${e(t('visPreviewTitle'))}">`+
      `<div class="visibility-col"><strong>👁 ${e(t('visPublicCol'))}</strong><ul>`+
        `<li>✓ ${e(t('visIdentity'))}</li>`+
        `<li>✓ ${e(t('visSixFilms'))}</li>`+
        `<li id="vis-preview-ratings" data-off="${!draft.show_ratings}">${draft.show_ratings?'✓':'—'} ${e(t('shareRatings'))}</li>`+
        `<li id="vis-preview-stats" data-off="${!draft.show_stats}">${draft.show_stats?'✓':'—'} ${e(t('shareStats'))}</li>`+
        `<li id="vis-preview-people" data-off="${!draft.show_people}">${draft.show_people?'✓':'—'} ${e(t('sharePeople'))}</li>`+
        `<li id="vis-preview-studios" data-off="${!draft.show_studios}">${draft.show_studios?'✓':'—'} ${e(t('shareStudios'))}</li>`+
      `</ul></div>`+
      `<div class="visibility-col is-locked"><strong>🔒 ${e(t('visPrivateCol'))}</strong><ul>`+
        `<li>🔒 ${e(t('visNotesSealed'))}</li>`+
        `<li>🔒 ${e(t('visLibrarySealed'))}</li>`+
        `<li>🔒 ${e(t('visEmailSealed'))}</li>`+
      `</ul></div>`+
    `</div>`;
  const titleModeSettings=`<section class="settings-panel"><h2>${e(t('titleModeSettingsTitle'))}</h2><p>${e(t('titleModeSettingsP'))}</p><div class="title-mode-grid"><button type="button" class="title-mode-choice ${state.titleMode==='original'?'is-active':''}" data-title-mode="original"><span class="title-mode-badge">${e(t('titleModeOrigBadge'))}</span><div class="title-mode-preview" aria-hidden="true"><span>The Godfather</span><span>Dağ II</span></div><strong>${e(t('titleModeOrigTitle'))}</strong><small>${e(t('titleModeOrigDesc'))}</small></button><button type="button" class="title-mode-choice ${state.titleMode==='localized'?'is-active':''}" data-title-mode="localized"><span class="title-mode-badge">${e(t('titleModeLocBadge'))}</span><div class="title-mode-preview" aria-hidden="true"><span>Baba</span><span>Dağ II</span></div><strong>${e(t('titleModeLocTitle'))}</strong><small>${e(t('titleModeLocDesc'))}</small></button></div></section>`;
  $('#main').innerHTML=`<div class="profile-header"><img class="medallion-avatar" src="/assets/avatars/${e(p.avatar_id)}.svg" alt=""><div><h1>${e(p.display_name || state.user.username || t('yourProfile'))}</h1><div class="handle">${state.user.username?'@'+e(state.user.username):''}</div></div><button class="button secondary small" data-action="edit-profile">${t('editProfile')}</button></div><div class="stat-row">${[[active.length,'all'],[active.filter(e=>e.data.status==='Watched').length,'watched'],[active.filter(e=>e.data.favorite).length,'favorites']].map(([n,k])=>`<div class="stat"><strong>${n}</strong><span>${t(k)}</span></div>`).join('')}</div><div class="status-line"><span class="dot"></span><span id="sync-label">${syncLabel(work)}</span></div><section class="settings-panel"><h2>${t('favoritePeople')}</h2><p>${t('peoplePrivate')}</p><div class="actions"><a class="button secondary small" href="/people" data-route>♡ ${t('viewPeople')} →</a><a class="button secondary small" href="/stats" data-route>◔ ${t('stats')} →</a></div></section><section class="settings-panel"><h2>${t('showcase')}</h2><p>${t('showcaseP')}</p>${share?.owner_settings || draft.tmdb_ids.length || state.timed ? `${podiumRow}<div class="showcase-picks">${picks.join('')}</div><label class="check-row"><input type="checkbox" id="share-public" ${share?.is_public?'checked':''}>${t('publicShowcase')}</label><label class="check-row"><input type="checkbox" id="share-ratings" ${draft.show_ratings?'checked':''}>${t('shareRatings')}</label><label class="check-row"><input type="checkbox" id="share-stats" ${draft.show_stats?'checked':''}>${t('shareStats')}</label><label class="check-row"><input type="checkbox" id="share-people" ${draft.show_people?'checked':''}>${t('sharePeople')}</label><label class="check-row"><input type="checkbox" id="share-studios" ${draft.show_studios?'checked':''}>${t('shareStudios')}</label>${visMatrix}<div class="actions"><button class="button small" data-action="save-showcase">${t('saveShowcase')}</button>${state.user.username?`<a class="quiet" href="/u/${e(state.user.username)}" target="_blank" rel="noopener">${t('viewShowcase')}</a>`:''}</div>` : `<p>${t('showcaseApp')}</p>${state.user.username?`<a class="text-link" href="/u/${e(state.user.username)}" target="_blank" rel="noopener">${t('viewShowcase')}</a>`:''}`}<p class="form-hint">${t('privateNotice')}</p></section>${titleModeSettings}<section class="settings-panel"><h2>${t('backupTitle')}</h2><p>${t('backupP')}</p><div class="actions"><button class="button small" data-action="external-import">${t('importExternal')}</button><button class="button secondary small" data-action="export">${t('export')}</button><label class="button secondary small import-label">${t('import')}<input type="file" id="import-file" accept="application/json,.json" hidden></label></div><div class="actions"><button class="quiet red" data-action="copy-guest">${t('guestCopy')}</button></div><p class="form-hint">${t('copyP')}</p><label class="check-row"><input type="checkbox" id="sync-enabled" ${work.enabled?'checked':''}>${t('enableSync')}</label></section>${conflicts.length?`<section class="settings-panel"><h2>${t('conflicts')}</h2><p>${t('conflictsP')}</p>${conflicts.map(c=>`<div class="conflict"><div class="conflict-cols"><div><strong>${t('localVersion')}</strong><pre>${personalSummary(c.data)}</pre><button class="button secondary small" data-resolve="local" data-key="${e(c.key)}" data-revision="${c.conflict.revision}">${t('keepLocal')}</button></div><div><strong>${t('cloudVersion')}</strong><pre>${personalSummary(c.conflict.remote)}</pre><button class="button secondary small" data-resolve="remote" data-key="${e(c.key)}" data-revision="${c.conflict.revision}">${t('keepRemote')}</button></div></div></div>`).join('')}<p>${t('historyNotice')}</p></section>`:''}<div class="actions"><button class="quiet red" data-action="signout">${t('signout')}</button></div><div class="section"></div>`;
}

async function updates(view){
  $('#main').innerHTML=`<div class="page-head"><h1>${t('updatesTitle')}</h1><p>${t('updatesP')}</p></div><div class="updates-list"><section class="update-entry"><div class="eyebrow">${t('latestRelease')}</div><h2 id="release-tag">MyMovieList</h2><div class="actions"><a class="button secondary small" href="https://github.com/keremakcn/MyMovieList/releases/latest" target="_blank" rel="noopener">${t('releaseLink')}</a></div></section><section class="update-entry"><span class="updates-status">${t('webBeta')}</span><h2>${t('webUpdate')}</h2><p>${t('webUpdateP')}</p></section><section class="update-entry"><span class="updates-status">${t('webActive')}</span><h2>${t('recommendUpdate')}</h2><ul>${['recommend1','recommend2','recommend3'].map(k=>`<li>${t(k)}</li>`).join('')}</ul><p class="form-hint">${t('developmentNote')}</p><div class="actions"><a class="text-link" href="/recommendations" data-route>${t('forYou')} →</a><a class="text-link" href="/social" data-route>${t('social')} →</a></div></section></div><div class="section"></div>`;
  try{const r=await api('releases');if(view===state.view && r.tag)$('#release-tag').textContent='MyMovieList '+r.tag;}catch{}
}

async function render(){
  const view=++state.view;const personRoute=/^\/person\/([1-9]\d{0,9})\/?$/.exec(location.pathname);const filmRoute=/^\/movie\/([1-9]\d{0,9})\/?$/.exec(location.pathname);
  if(location.pathname!=='/library' && location.pathname!=='/stats' && !filmRoute)setPageBackdrop(null);
  header();document.title=(location.pathname==='/library'?t('library'):location.pathname==='/stats'?t('stats'):location.pathname==='/profile'?t('profile'):location.pathname==='/discover'?t('discover'):location.pathname==='/people'?t('favoritePeople'):location.pathname==='/recommendations'?t('forYou'):location.pathname==='/social'?t('social'):'MyMovieList')+' · MyShelf';
  try{if(location.pathname==='/discover')await discover(view);else if(location.pathname==='/library')await library(view);else if(location.pathname==='/stats')await statsPage(view);else if(location.pathname==='/profile' || location.pathname==='/account')await profilePage(view);else if(location.pathname==='/updates')await updates(view);else if(personRoute)await personPage(Number(personRoute[1]),view);else if(location.pathname==='/people')await favoritePeople(view);else if(location.pathname==='/recommendations')await community.recommendations(view);else if(location.pathname==='/social')await community.social(view);else if(filmRoute)await moviePage(Number(filmRoute[1]),view);else await home(view);}catch(err){if(view===state.view)$('#main').innerHTML=`<div class="empty"><h2>MyMovieList</h2><p>${e(errorText(err))}</p><a class="button" href="/" data-route>${t('browse')}</a></div>`;}
}
function navigate(path){
  history.pushState({},'',path);
  window.scrollTo(0,0);
  withTransition(()=>render());
}
function avatars(selected){return `<div class="avatar-grid">${avatarIds.map(id=>`<button type="button" class="avatar-option ${id===selected?'selected':''}" data-avatar="${id}" aria-label="${e(id.replace('cat-',''))}" aria-pressed="${id===selected}"><img class="medallion-avatar" src="/assets/avatars/${id}.svg" alt=""></button>`).join('')}</div>`;}
function field(label,name,type='text',value='',attrs=''){return `<label class="field">${t(label)}<input name="${name}" type="${type}" value="${e(value)}" required ${attrs}></label>`;}
function auth(flow,step='email'){state.auth={flow,step,email:'',avatar:'cat-luna'};authRender();$('#auth-dialog').showModal();}
function authRender(){
  const a=state.auth;let title,description,fields,submit;
  const copyDiagram=a.flow==='signup' ? `<div class="vault-copy-diagram" aria-hidden="true"><div class="vault-node"><strong>${e(t('vaultThisDevice'))}</strong><span>IndexedDB v2</span></div><div class="vault-arrow"><span>${e(t('vaultSafeCopy'))}</span><svg viewBox="0 0 64 16" width="48" height="12" fill="none"><path d="M2 8h56M51 3l7 5-7 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></div><div class="vault-node is-cloud"><strong>${e(t('vaultPrivateCloud'))}</strong><span>Supabase Sync</span></div></div>` : '';
  const termsCheck=a.flow==='signup' && a.step==='email'
    ? `<label class="check-row auth-terms-check"><input type="checkbox" name="accept_terms" value="1" required><span>${state.lang==='tr' ? '<a href="/terms" target="_blank" rel="noopener">Kullanım Şartları</a>’nı ve <a href="/privacy" target="_blank" rel="noopener">Gizlilik Politikası</a>’nı okudum, kabul ediyorum.' : 'I have read and accept the <a href="/terms" target="_blank" rel="noopener">Terms of Use</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.'}</span></label>`
    : '';
  if(a.flow==='signin'){title='loginTitle';description='loginp';fields=field('email','email','email',a.email,'autocomplete="email" maxlength="254"')+field('password','password','password','','autocomplete="current-password" minlength="8" maxlength="512"');submit='signin';}
  else if(a.step==='email'){title=a.flow==='signup'?'signupTitle':'recoveryTitle';description=a.flow==='signup'?'signupP':'recoveryP';fields=field('email','email','email',a.email,'autocomplete="email" maxlength="254"')+(a.flow==='signup'?termsCheck+copyDiagram+`<p class="form-hint">${t('signupDisclosure')}</p>`:'');submit='sendCode';}
  else if(a.step==='code'){title='verifyTitle';description='verifyP';fields=`<p class="form-hint">${e(a.email)}</p>`+field('code','code','text','','inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" maxlength="10"');submit='verify';}
  else if(a.step==='username'){title='usernameTitle';description='usernameP';fields=field('username','username','text','','autocomplete="username" pattern="[a-z][a-z0-9_]{2,23}" minlength="3" maxlength="24"')+`<p class="form-hint">${t('usernameHint')}</p>`;submit='continue';}
  else{title=a.flow==='signup'?'passwordTitle':'resetTitle';description=a.flow==='signup'?'passwordP':'resetP';fields=field('newPassword','password','password','','autocomplete="new-password" minlength="8" maxlength="512"')+field('confirmPassword','confirm','password','','autocomplete="new-password" minlength="8" maxlength="512"')+(a.flow==='signup'?field('displayName','display_name','text','','maxlength="40" autocomplete="nickname"')+`<p class="subheading">${t('avatar')}</p>`+avatars(a.avatar)+copyDiagram:'');submit=a.flow==='signup'?'createAccount':'updatePassword';}
  $('#auth-content').innerHTML=`<div class="auth-body">${a.flow!=='signin'?`<div class="steps">${['email','code','username','password'].filter(k=>a.flow==='signup' || k!=='username').map(k=>`<span class="${['email','code','username','password'].indexOf(k)<=['email','code','username','password'].indexOf(a.step)?'done':''}"></span>`).join('')}</div>`:''}<h1 id="auth-title">${t(title)}</h1><p>${t(description)}</p><form id="auth-form">${fields}<div class="form-error" id="auth-error" role="alert"></div><button class="button full" type="submit">${t(submit)} →</button></form><div class="auth-links">${a.flow==='signin'?`<button class="quiet" data-auth="recovery">${t('forgot')}</button><button class="quiet red" data-auth="signup">${t('signup')}</button>`:a.step==='code'?`<button class="quiet" data-action="resend">${t('resend')}</button><button class="quiet" data-auth="signin">${t('signin')}</button>`:`<button class="quiet" data-auth="signin">${t('alreadyAccount')} ${t('signin')}</button>`}</div></div>`;
  if(a.flow==='signin' || (a.flow==='signup' && a.step==='email')){
    const gLabel=a.flow==='signup' ? t('googleSignup') : t('googleSignin');
    $('#auth-form').insertAdjacentHTML('afterend',`<div class="auth-divider" aria-hidden="true"><span>${e(t('or'))}</span></div><button type="button" class="google-signin" data-google-signin><img src="/assets/google-g.svg" width="20" height="20" alt="">${e(gLabel)}</button>`);
  }
  if(a.flow==='signup' && a.step==='password')$('#auth-form [name="display_name"]').required=false;
}
async function submitAuth(form){
  const a=state.auth,fd=new FormData(form),button=form.querySelector('[type=submit]');button.disabled=true;$('#auth-error').textContent='';
  try{
    if(a.flow==='signin'){
      await api('auth/signin',{email:fd.get('email'),password:fd.get('password')});await session();$('#auth-dialog').close();retryAt=0;queueSync();navigate('/library');scheduleWebPrewarm();
    }else if(a.step==='email'){
      if(a.flow==='signup' && !fd.get('accept_terms'))throw Error('termsRequired');
      a.email=fd.get('email');await api('auth/begin-'+(a.flow==='signup'?'signup':'recovery'),{email:a.email});a.step='code';authRender();
    }else if(a.step==='code'){
      const r=await api('auth/verify',{email:a.email,code:fd.get('code'),flow:a.flow});
      if(r.existing){a.flow='signin';a.step='email';authRender();$('#auth-error').textContent=t('existingAccount');}
      else{if(a.flow==='signup' && r.user_id)await store.pref('pending-guest-adoption',r.user_id);a.step=a.flow==='signup'?'username':'password';authRender();}
    }else if(a.step==='username'){
      const r=await api('auth/claim-username',{username:fd.get('username')});if(r.status==='taken')throw Error('usernameTaken');if(r.status==='locked' && r.username!==fd.get('username'))throw Error('usernameLocked');a.step='password';authRender();
    }else{
      if(fd.get('password')!==fd.get('confirm'))throw Error('passwordMismatch');
      if(a.flow==='signup'){
        if(!nameAllowed(fd.get('display_name') || ''))throw Error('invalid_fields');
        await api('auth/complete-signup',{password:fd.get('password'),profile:{display_name:fd.get('display_name') || '',avatar_id:a.avatar}});await session();$('#auth-dialog').close();retryAt=0;queueSync();navigate('/library');
      }else{await api('auth/reset-password',{password:fd.get('password')});a.flow='signin';a.step='email';authRender();$('#auth-error').textContent=t('passwordUpdated');}
    }
  }catch(err){$('#auth-error').textContent=errorText(err);}finally{if(button.isConnected)button.disabled=false;}
}

async function movie(id,key=null,{container=$('#movie-content'),modal=true,view}={}){
  const owner=state.owner,work=await store.read(owner);key ||= 'tmdb:'+id;
  const entry=work.entries[key];let m;
  if(key.startsWith('custom:'))m={id:null,title:entry.data.custom.title,release_date:String(entry.data.custom.year || ''),overview:''};
  else{try{m=await catalog(id);}catch(err){m=await store.metadata(state.lang+':'+id) || {id:Number(id),title:'TMDB #'+id};toast(errorText(err));}}
  if(owner!==state.owner || view!==undefined && view!==state.view || !container.isConnected)return;
  state.detail={id:m.id,key,owner,movie:m,initial:entry ? structuredClone(entry.data) : null};
  const d=entry && !entry.data.deleted_at ? entry.data : null;
  const people=(m.credits?.cast || []).slice(0,12),directors=(m.credits?.crew || []).filter(p=>p.job==='Director');
  const backdrop=image(m.backdrop_path,'w1280');
  if(!modal)setPageBackdrop(backdrop || null,{ambient:false});
  const quickRatings=d ? `<div class="rating-strip" role="group" aria-label="${e(t('quickRate'))}">${Array.from({length:10},(_,i)=>`<button type="button" class="rate-pill ${d.rating===i+1?'selected':''}" data-quick-rate="${i+1}" aria-pressed="${d.rating===i+1}">${i+1}</button>`).join('')}${d.rating?`<button type="button" class="rate-pill rate-clear" data-quick-rate="" aria-label="${e(t('clearRating'))}">×</button>`:''}</div>` : '';
  const serialId=m.id ? String(m.id).padStart(5,'0') : 'LOCAL';
  const sealKey=(state.user && work.sync_enabled!==false) ? 'ticketVaultSealCloud' : 'ticketVaultSeal';
  const ticketVault=d ? `<div class="ticket-vault"><div class="ticket-vault-head"><span class="ticket-serial">🎟 ${e(t('ticketSerial'))} · #MML-${serialId}</span><span class="ticket-stamp">${e(d.watched_date || 'VAULT')}</span></div><form id="detail-form" class="detail-form"><div class="field"><span class="field-label">${t('quickRate')}</span>${quickRatings}</div><div class="detail-row"><label class="field">${t('status')}<select name="status"><option value="Watchlist" ${d.status==='Watchlist'?'selected':''}>${t('watchlist')}</option><option value="Watched" ${d.status==='Watched'?'selected':''}>${t('watched')}</option></select></label><label class="field">${t('rating')}<select name="rating"><option value="">${t('unrated')}</option>${Array.from({length:10},(_,i)=>`<option value="${i+1}" ${d.rating===i+1?'selected':''}>${i+1}/10</option>`).join('')}</select></label></div><label class="field">${t('watchedDate')}<input type="date" name="watched_date" value="${e(d.watched_date || '')}"></label><label class="field">${t('note')}<textarea class="ticket-textarea" name="note" maxlength="20000" placeholder="${t('notePlaceholder')}">${e(d.note || '')}</textarea></label><label class="check-row"><input type="checkbox" name="favorite" ${d.favorite?'checked':''}>${t('favorite')}</label><div class="actions"><button class="button small" type="submit">${t('save')}</button><button type="button" class="quiet" data-action="remove">${t('remove')}</button><span class="autosave-indicator" id="web-note-autosave" role="status" aria-live="polite"></span></div><p class="ticket-seal-note">🔒 ${e(t(sealKey))}</p></form></div>` : '';
  const modalBackdrop=(modal && backdrop) ? `<div class="detail-backdrop"><img src="${backdrop}" alt="" loading="eager"></div>` : '';
  const bodyGrid=(!modal && d)
    ? `<div class="detail-dual-grid"><div class="detail-vault-col">${ticketVault}</div><div class="detail-synopsis-col"><h2 class="subheading">${t('filmDetails')}</h2><p class="overview">${e(m.overview || t('noOverview'))}</p></div></div>`
    : `<p class="overview">${e(m.overview || t('noOverview'))}</p>${ticketVault}`;
  const movieTitle=displayMovieTitle(m,'TMDB #'+id,{mode:state.titleMode});
  container.innerHTML=`<div class="detail-stage ${modalBackdrop?'has-backdrop':''} ${!modal && backdrop?'is-fullpage-glass':''}">${modalBackdrop}<div class="movie-detail"><div class="detail-side">${image(m.poster_path)?`<img class="detail-poster" src="${image(m.poster_path,'w500')}" alt="${e(movieTitle)}">`:`<div class="detail-poster poster-fallback">${e(movieTitle)}</div>`}${!d?`<button class="button" data-add="${Number(id)}">${t('add')} +</button>`:''}</div><div><h1 id="movie-title">${e(movieTitle)}</h1><div class="detail-meta"><span>${e(m.release_date?.slice(0,4) || '')}</span>${m.runtime?`<span>${m.runtime} ${t('minutes')}</span>`:''}${m.vote_average?`<span class="card-rating">★ ${Number(m.vote_average).toFixed(1)}</span>`:''}</div><div class="genre-tags">${(m.genres || []).map(g=>`<span class="genre-tag">${e(g.name)}</span>`).join('')}</div>${bodyGrid}${directors.length?`<h2 class="subheading">${t('director')}</h2><div class="people-row">${directors.map(p=>personCard(p,'director',work)).join('')}</div>`:''}${people.length?`<h2 class="subheading">${t('cast')}</h2><div class="people-row">${people.map(p=>personCard(p,'actor',work)).join('')}</div>`:''}</div></div></div>`;
  cinemaUx?.setAmbientSeed(movieTitle);
  await Promise.all([...people,...directors].filter(p=>Number.isSafeInteger(p.id)).map(p=>store.cacheMetadata('person:'+p.id,{id:p.id,name:p.name,profile_path:p.profile_path})));
  if(modal && !$('#movie-dialog').open)$('#movie-dialog').showModal();
}

function editProfile(){
  const dialog=$('#profile-dialog');
  dialog.dataset.locked='';
  const closeBtn=dialog.querySelector('.dialog-close');
  if(closeBtn)closeBtn.hidden=false;
  const p=state.user.profile;state.profileAvatar=p.avatar_id;
  $('#profile-content').innerHTML=`<div class="auth-body"><h1 id="profile-title">${t('editProfile')}</h1><p>${t('fixedUsername')}</p><div class="handle">@${e(state.user.username || '')}</div><form id="profile-form">${field('displayName','display_name','text',p.display_name,'maxlength="40" autocomplete="nickname"')}<p class="subheading">${t('avatar')}</p>${avatars(p.avatar_id)}<div class="form-error" id="profile-error" role="alert"></div><button class="button full">${t('save')}</button></form></div>`;
  $('#profile-form [name=display_name]').required=false;
  dialog.showModal();
}
function openProfileSetup(){
  if(!state.user)return;
  const dialog=$('#profile-dialog');
  const p=state.user.profile || {display_name:'',avatar_id:'cat-luna'};
  const hasHandle=Boolean(state.user.username);
  state.profileAvatar=p.avatar_id || 'cat-luna';
  dialog.dataset.locked=hasHandle ? '' : '1';
  const closeBtn=dialog.querySelector('.dialog-close');
  if(closeBtn)closeBtn.hidden=!hasHandle;
  const handleMarkup=hasHandle
    ? `<div class="handle">@${e(state.user.username)}</div>`
    : `${field('username','username','text','','autocomplete="username" autocapitalize="none" spellcheck="false" pattern="[A-Za-z][A-Za-z0-9_]{2,23}" minlength="3" maxlength="24"')}<p class="form-hint">${t('usernameHint')}</p><p class="form-hint">https://myshelf.cloud/u/<strong id="setup-username-preview">${e(state.lang==='tr'?'kullanici_adin':'your_username')}</strong></p>`;
  $('#profile-content').innerHTML=`<div class="auth-body"><h1 id="profile-title">${t('googleSetupTitle')}</h1><p>${t('googleSetupP')}</p><form id="profile-setup-form">${handleMarkup}${field('displayName','display_name','text',p.display_name || '','maxlength="40" autocomplete="nickname"')}<p class="subheading">${t('avatar')}</p>${avatars(state.profileAvatar)}<div class="form-error" id="profile-setup-error" role="alert"></div><button class="button full" type="submit">${t('googleSetupComplete')} →</button></form><div class="auth-links"><button type="button" class="quiet" data-action="signout">${t('googleSetupAlt')}</button></div></div>`;
  const uInput=$('#profile-setup-form [name="username"]');
  uInput?.addEventListener('input',()=>{
    const preview=$('#setup-username-preview');
    if(preview)preview.textContent=uInput.value.trim().toLowerCase() || (state.lang==='tr'?'kullanici_adin':'your_username');
  });
  if(!dialog.open)dialog.showModal();
  (uInput || $('#profile-setup-form [name="display_name"]'))?.focus();
}
$('#profile-dialog')?.addEventListener('cancel',event=>{
  if($('#profile-dialog')?.dataset.locked==='1')event.preventDefault();
});
const heartIcon=selected=>`<svg viewBox="0 0 24 24" width="18" height="18" fill="${selected?'currentColor':'none'}" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20.5 5.5a5 5 0 0 0-7 0L12 7l-1.5-1.5a5 5 0 0 0-7 7L12 21l8.5-8.5a5 5 0 0 0 0-7z"/></svg>`;
const personAction=(role,selected)=>t(role==='actor'?(selected?'removeActor':'addActor'):(selected?'removeDirector':'addDirector'));
function personButton(p,role,work,label=false){
  const selected=!!peopleState(work).entries[role+':'+p.id]?.data.favorite;
  return `<button type="button" class="person-heart ${selected?'selected':''}" data-person-favorite="${Number(p.id)}" data-person-role="${role}" data-person-name="${e(p.name)}" title="${t(role==='actor'?'favoriteActor':'favoriteDirector')}" data-owner="${e(state.owner)}" ${label?'data-favorite-label':''} aria-pressed="${selected}" aria-label="${e(personAction(role,selected)+' · '+p.name)}">${heartIcon(selected)}${label?`<span>${t(role==='actor'?'favoriteActor':'favoriteDirector')}</span>`:''}</button>`;
}
function personCard(p,role,work){
  return `<div class="person-card-wrap"><a class="person" href="/person/${Number(p.id)}" data-route>${image(p.profile_path,'w185')?`<img src="${image(p.profile_path,'w185')}" alt="" loading="lazy">`:`<span class="person-placeholder noir-placeholder">${NOIR_SILHOUETTE_SVG}</span>`}<strong>${e(p.name)}</strong></a>${personButton(p,role,work)}</div>`;
}
async function personCatalog(id,credits=false){
  const key='person:'+state.lang+':'+id,cached=await store.metadata(key);
  if(cached && (cached.movie_credits || !credits))return cached;
  try{
    const person=await api(`catalog/person/${id}?language=${state.lang==='tr'?'tr-TR':'en-US'}${credits?'&append_to_response=movie_credits':''}`);
    if(person.id!==id)throw Error('invalid_response');
    await store.cacheMetadata(key,person);await store.cacheMetadata('person:'+id,{id,name:person.name,profile_path:person.profile_path});return person;
  }catch(error){const fallback=cached || await store.metadata('person:'+id);if(fallback)return fallback;throw error;}
}
async function favoritePeople(view){
  const owner=state.owner,work=await store.read(owner),entries=Object.values(peopleState(work).entries).filter(x=>x.data.favorite);
  const counts=Object.fromEntries(['actor','director'].map(role=>[role,entries.filter(x=>x.data.role===role).length]));
  const list=entries.filter(x=>x.data.role===peopleRole).sort((a,b)=>b.data.edited_at.localeCompare(a.data.edited_at) || a.data.person_id-b.data.person_id);
  const pages=Math.max(1,Math.ceil(list.length/24));peoplePageNumber=Math.min(peoplePageNumber,pages);
  const selected=list.slice((peoplePageNumber-1)*24,peoplePageNumber*24);
  const personMeta=await store.metadataBatch(selected.flatMap(x=>['person:'+state.lang+':'+x.data.person_id,'person:'+x.data.person_id]));
  const known=selected.map(x=>personMeta['person:'+state.lang+':'+x.data.person_id] || personMeta['person:'+x.data.person_id] || {id:x.data.person_id,name:'TMDB #'+x.data.person_id});
  if(view!==state.view || owner!==state.owner)return;
  $('#main').innerHTML=`<div class="page-head"><div class="eyebrow">${t('profile')}</div><h1>${t('favoritePeople')}</h1><p>${t('peopleIntro')}</p><a class="text-link" href="${state.user?'/profile':'/library'}" data-route>← ${t(state.user?'profile':'library')}</a></div><div class="toolbar"><div class="tabs">${['actor','director'].map(role=>`<button class="tab ${peopleRole===role?'selected':''}" data-people-role="${role}">${t(role==='actor'?'favoriteActors':'favoriteDirectors')} <span>${counts[role]}</span></button>`).join('')}</div></div><p class="form-hint">${t('peoplePrivate')}</p>${Date.now()<peopleRetryAt?`<p class="form-hint">${t('peopleSyncWaiting')}</p>`:''}<div class="favorite-people-grid">${known.map(p=>personCard(p,peopleRole,work)).join('')}</div>${!known.length?`<div class="empty"><p>${t('peopleEmpty')}</p><a class="button secondary" href="/discover" data-route>${t('browse')}</a></div>`:''}${pages>1?`<div class="actions people-pagination">${peoplePageNumber>1?`<button class="button secondary small" data-people-page="${peoplePageNumber-1}">${t('previousPage')}</button>`:''}<span>${peoplePageNumber} / ${pages}</span>${peoplePageNumber<pages?`<button class="button secondary small" data-people-page="${peoplePageNumber+1}">${t('nextPage')}</button>`:''}</div>`:''}<div class="section"></div>`;
  if(navigator.onLine){
    for(let n=0;n<known.length;n+=4){
      if(view!==state.view || owner!==state.owner)return;
      const targets=known.slice(n,n+4).filter(p=>p.name.startsWith('TMDB #'));
      const results=await Promise.allSettled(targets.map(p=>personCatalog(p.id)));
      if(view!==state.view || owner!==state.owner)return;
      for(const result of results)if(result.status==='fulfilled'){
        const p=result.value,cardNode=$(`.favorite-people-grid a[href="/person/${p.id}"]`)?.parentElement;
        if(cardNode)cardNode.outerHTML=personCard(p,peopleRole,await store.read(owner));
      }
      if(results.some(r=>r.status==='rejected'))break;
    }
  }
}
async function personPage(id,view){
  const owner=state.owner,work=await store.read(owner),p=await personCatalog(id,true),credits=p.movie_credits || {};
  if(view!==state.view || owner!==state.owner)return;
  const roles=[...(credits.cast?.length || p.known_for_department==='Acting'?['actor']:[]),...(credits.crew?.some(x=>x.job==='Director') || p.known_for_department==='Directing'?['director']:[])];
  const films=[...new Map([...(credits.cast || []),...(credits.crew || [])].filter(m=>m.id && !m.adult).sort((a,b)=>(b.popularity || 0)-(a.popularity || 0)).map(m=>[m.id,m])).values()].slice(0,48);
  const eras=[...new Set(films.map(m=>Number(m.release_date?.slice(0,4))).filter(y=>y>=1880 && y<=2100).map(y=>Math.floor(y/10)*10))].sort((a,b)=>b-a);
  const eraRibbon=eras.length ? `<div class="era-timeline-ribbon"><span>🎞 ${e(t('eraTimeline'))}</span><div class="era-stops">${eras.map(d=>`<span class="era-pill">${state.lang==='tr'?d+"'ler":d+'s'}</span>`).join('')}</div></div>` : '';
  document.title=p.name+' · MyShelf';
  $('#main').innerHTML=`<a class="text-link" href="/people" data-route>← ${t('favoritePeople')}</a><section class="person-profile">${image(p.profile_path,'w185')?`<img src="${image(p.profile_path,'w185')}" alt="${e(p.name)}">`:`<span class="person-placeholder noir-placeholder">${NOIR_SILHOUETTE_SVG}</span>`}<div><h1>${e(p.name)}</h1><div class="actions">${roles.map(role=>personButton(p,role,work,true)).join('')}</div>${p.biography?`<details class="person-biography"><summary>${t('biography')}</summary><p>${e(p.biography)}</p></details>`:''}</div></section><p class="form-hint">${t('peoplePrivate')}</p><h2 class="section-title">${t('filmography')}</h2>${eraRibbon}<div class="movie-grid">${films.map((m,i)=>card(m,work,'',i)).join('')}</div><div class="section"></div>`;
}
function refreshPersonButtons(work){
  document.querySelectorAll('[data-person-favorite]').forEach(button=>{
    if(button.dataset.owner!==state.owner)return;
    const selected=!!peopleState(work).entries[button.dataset.personRole+':'+button.dataset.personFavorite]?.data.favorite;
    button.setAttribute('aria-pressed',String(selected));button.classList.toggle('selected',selected);
    button.innerHTML=heartIcon(selected)+(button.dataset.favoriteLabel!==undefined?`<span>${t(button.dataset.personRole==='actor'?'favoriteActor':'favoriteDirector')}</span>`:'');
    button.setAttribute('aria-label',personAction(button.dataset.personRole,selected)+' · '+button.dataset.personName);
  });
}
async function syncPeople(owner){
  if(Date.now()<peopleRetryAt)return;
  try{
    for(let n=0;n<20;n++){
      if(owner!==state.owner)return;
      const op=await peopleStore.next(owner);if(!op)break;
      const reply=await api('people/push',{operation:op},owner);await peopleStore.acknowledge(owner,op,reply);
    }
    if(Object.values(peopleState(await store.read(owner)).entries).some(e=>e.outbox)){queueSync();return;}
    for(let n=0;n<10;n++){
      if(owner!==state.owner)return;
      const work=await store.read(owner),page=await api('people/pull',{cursor:peopleState(work).cursor},owner);
      await peopleStore.page(owner,page);if(page.changes.length<100)break;
    }
    peopleRetryAt=0;if(owner===state.owner)refreshPersonButtons(await store.read(owner));
  }catch(error){if(['sign_in_required','account_changed'].includes(error.code))throw error;peopleRetryAt=Date.now()+60000;}
}
async function updateStatus(){const label=$('#sync-label');if(label)label.textContent=syncLabel(await store.read(state.owner));}
function queueSync(){clearTimeout(syncTimer);syncTimer=setTimeout(()=>runSync(),650);}
async function runSync(){
  if(state.owner==='guest' || !navigator.onLine || state.syncing || Date.now()<retryAt)return;
  const owner=state.owner;
  const work=await store.read(owner);if(!work.enabled && work.share_outbox?.action!=='unpublish')return;
  const run=async()=>{
    if(owner!==state.owner)return;state.syncing=true;await updateStatus();
    try{
      const start=Date.now(),timing=await api('status',undefined,owner);state.timed=timing.field_sync===true;
      await store.mutate(owner,w=>w.clock_offset=Date.parse(timing.server_time)-(start+Date.now())/2);
      if(work.enabled){
        for(let n=0;n<20;n++){
          if(owner!==state.owner)return;
          const op=await store.next(owner);if(!op)break;
          const reply=await api('sync/push',{operation:op,timed:state.timed},owner);
          if(reply.record_key!==op.record_key)throw Error('invalid_response');
          if(reply.status==='applied')await store.acknowledge(owner,op,reply.revision);
          else if(reply.status==='conflict')await store.reject(owner,op,reply.remote);
          else throw Error('invalid_response');
        }
        if(Object.values((await store.read(owner)).entries).some(e=>e.outbox)){queueSync();return;}
        for(let n=0;n<10;n++){
          if(owner!==state.owner)return;
          const current=await store.read(owner),page=await api('sync/pull',{cursor:current.cursor,timed:state.timed},owner);await store.page(owner,page);if(page.changes.length<100)break;
        }
      }
      if(work.enabled)await syncPeople(owner);
      let current=await store.read(owner);
      if(current.profile_pending && work.enabled){
        const frozen=current.profile_pending;await api('profile/update',{profile:frozen.profile},owner);
        await store.mutate(owner,w=>{if(w.profile_pending?.id===frozen.id)w.profile_pending=null;});
      }
      current=await store.read(owner);
      if(current.share_outbox && (work.enabled || current.share_outbox.action==='unpublish') && (!store.pending(current) || current.share_outbox.action==='unpublish')){
        const frozen=current.share_outbox;
        let reply;
        try{
          reply=await api('profile/share',frozen,owner);
        }catch(err){
          const p=frozen.payload;
          if(err?.code==='invalid_fields' && p && typeof p==='object' && ('show_people' in p || 'show_studios' in p || 'studio_ids' in p)){
            const {show_people,show_studios,studio_ids,...legacyPayload}=p;
            reply=await api('profile/share',{...frozen,operation_id:crypto.randomUUID(),payload:legacyPayload},owner);
          }else{throw err;}
        }
        if(!['applied','conflict'].includes(reply.status))throw Error('invalid_response');
        await store.mutate(owner,w=>{w.sharing={...reply.settings,owner_settings:w.showcase_draft};if(w.share_outbox?.operation_id===frozen.operation_id)w.share_outbox=null;});
        if(reply.status==='conflict')toast(t('privacyChanged'));
      }
      state.error=null;failures=0;retryAt=0;
      const latestAfterSync=await store.read(owner);
      const entriesChanged=!equal(work.entries,latestAfterSync.entries);
      if(entriesChanged)community.invalidateRecommendations(owner);
      if(owner===state.owner && (['/library','/profile','/people'].includes(location.pathname) || location.pathname==='/recommendations' && entriesChanged))await render();
      if(store.pending(latestAfterSync) || Date.now()>=peopleRetryAt && peoplePending(latestAfterSync))queueSync();
    }catch(err){state.error=err.code || err.message;failures++;retryAt=Date.now()+Math.min(1800000,30000*2**Math.min(failures-1,5));}
    finally{state.syncing=false;await updateStatus();}
  };
  if(navigator.locks)await navigator.locks.request('myshelf-sync:'+owner,{ifAvailable:true},lock=>lock?run():undefined);else await run();
}

function switchLanguage(){
  state.lang=state.lang==='tr'?'en':'tr';
  localStorage.setItem('myshelf-language',state.lang);
  translateShell();
  render();
  scheduleWebPrewarm();
  if($('#movie-dialog').open)movie(state.detail.id,state.detail.key);
}

async function click(event){
  if(await statsPage.handleClick(event.target))return;
  const button=event.target.closest('button,a,label');
  if(!button){
    const edCard=event.target.closest('.view-editorial .movie-card');
    if(edCard){
      const openBtn=edCard.querySelector('.poster-open[data-movie], .poster-open[data-custom]');
      if(openBtn?.dataset.movie){await movie(Number(openBtn.dataset.movie));return;}
      if(openBtn?.dataset.custom){await movie(null,openBtn.dataset.custom);return;}
    }
    return;
  }
  if(button.dataset.route!==undefined && button.origin===location.origin){if(event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)return;event.preventDefault();for(const d of document.querySelectorAll('dialog[open]'))d.close();navigate(button.pathname+button.search+button.hash);return;}
  if(button.dataset.auth){if($('#auth-dialog').open)$('#auth-dialog').close();auth(button.dataset.auth);return;}
  if(button.hasAttribute('data-google-signin')){
    button.disabled=true;
    try{
      const result=await api('auth/google/start',{});
      try{sessionStorage.setItem('myshelf-google-returning','1');}catch{}
      location.assign(result.url);
    }catch(err){
      const errEl=$('#auth-error');
      if(errEl && $('#auth-dialog')?.open)errEl.textContent=errorText(err);
      else toast(errorText(err));
    }finally{button.disabled=false;}
    return;
  }
  if(button.dataset.close){$('#'+button.dataset.close).close();return;}
  if(button.dataset.titleMode){setTitleMode(button.dataset.titleMode);return;}
  if(button.dataset.toggleTitleMode!==undefined){switchTitleMode();return;}
  if(button.dataset.libView){
    const next=button.dataset.libView;
    setLibraryView(next);
    withTransition(()=>{
      const g=$('#library-grid');
      if(g){
        g.classList.remove('view-shelf','view-posters','view-editorial');
        g.classList.add('view-'+next);
        cinemaUx?.layoutShelfRows?.(g);
      }
      document.querySelectorAll('[data-lib-view]').forEach(b=>{const on=b.dataset.libView===next;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));});
    });
    return;
  }
  if(await community.handleClick(button))return;
  if(importUi.handleClick(button))return;
  if(await statsPage.handleClick(button))return;
  if(button.dataset.clearLibraryFilters!==undefined){state.filter='all';state.libraryQuery='';state.librarySort='default';state.libraryPage=1;await render();return;}
  if(button.dataset.quickRate!==undefined){
    const val=button.dataset.quickRate,form=$('#detail-form'),select=form?.querySelector('select[name="rating"]');
    if(select){select.value=val;form.querySelectorAll('[data-quick-rate]').forEach(b=>{const active=b.dataset.quickRate===val && val!=='';b.classList.toggle('selected',active);b.setAttribute('aria-pressed',String(active));});}
    return;
  }
  if(button.dataset.personFavorite){
    const owner=state.owner,id=Number(button.dataset.personFavorite),role=button.dataset.personRole;
    if(button.dataset.owner!==owner)throw Error('account_changed');
    button.disabled=true;
    try{
      await peopleStore.editPerson(owner,id,role,button.getAttribute('aria-pressed')!=='true');
      if(owner!==state.owner)return;
      const work=await store.read(owner),selected=!!peopleState(work).entries[role+':'+id]?.data.favorite;
      document.querySelectorAll(`[data-person-favorite="${id}"][data-person-role="${role}"]`).forEach(b=>{b.setAttribute('aria-pressed',String(selected));b.classList.toggle('selected',selected);b.innerHTML=heartIcon(selected)+(b.dataset.favoriteLabel!==undefined?`<span>${t(role==='actor'?'favoriteActor':'favoriteDirector')}</span>`:'');b.setAttribute('aria-label',personAction(role,selected)+' · '+b.dataset.personName);});
      queueSync();toast(t(selected?'personAdded':'personRemoved'));
      if(location.pathname==='/people')await render();
    }finally{if(button.isConnected)button.disabled=false;}return;
  }
  if(button.dataset.peopleRole){peopleRole=button.dataset.peopleRole;peoplePageNumber=1;await render();return;}
  if(button.dataset.peoplePage){peoplePageNumber=Number(button.dataset.peoplePage);await render();return;}
  if(button.dataset.movie){await movie(Number(button.dataset.movie));return;}
  if(button.dataset.custom){await movie(null,button.dataset.custom);return;}
  if(button.dataset.add){
    const id=Number(button.dataset.add),owner=state.owner;button.disabled=true;
    try{if(owner==='guest')setGuestMode(true);await store.add(owner,id);community.invalidateRecommendations(owner);catalog(id).catch(()=>{});toast(t('added'));queueSync();if($('#movie-dialog').open && state.detail?.id===id)await movie(id);else await render();}finally{button.disabled=false;}return;
  }
  if(button.dataset.addWatched){
    const id=Number(button.dataset.addWatched),owner=state.owner;button.disabled=true;
    try{if(owner==='guest')setGuestMode(true);const today=new Date().toISOString().slice(0,10);await store.add(owner,id);await store.edit(owner,'tmdb:'+id,{status:'Watched',watched_date:today});community.invalidateRecommendations(owner);catalog(id).catch(()=>{});toast(t('added'));queueSync();await render();}finally{button.disabled=false;}return;
  }
  if(button.dataset.filter){state.filter=button.dataset.filter;state.libraryPage=1;withTransition(()=>render());return;}
  if(button.dataset.discover){state.discover=button.dataset.discover;state.discoverGenre=0;state.query='';state.page=1;await render();return;}
  if(button.dataset.discoverGenre!==undefined){state.discoverGenre=Number(button.dataset.discoverGenre) || 0;state.query='';state.page=1;await render();return;}
  if(button.dataset.avatar){const id=button.dataset.avatar;if(!avatarIds.includes(id))return;if(button.closest('#profile-dialog'))state.profileAvatar=id;else state.auth.avatar=id;button.parentElement.querySelectorAll('button').forEach(b=>{b.classList.toggle('selected',b.dataset.avatar===id);b.setAttribute('aria-pressed',b.dataset.avatar===id);});return;}
  if(button.dataset.pick){
    const id=Number(button.dataset.pick),work=await store.read(state.owner),picks=[...(work.showcase_draft?.tmdb_ids || [])];
    if(picks.includes(id))picks.splice(picks.indexOf(id),1);else if(picks.length<6)picks.push(id);else{toast(t('chooseSix'));return;}
    await store.mutate(state.owner,w=>w.showcase_draft={...(w.showcase_draft || {show_ratings:false,show_stats:false,show_people:false,show_studios:false}),tmdb_ids:picks});
    const settings={is_public:$('#share-public')?.checked,ratings:$('#share-ratings')?.checked,stats:$('#share-stats')?.checked,people:$('#share-people')?.checked,studios:$('#share-studios')?.checked};
    await render();
    if($('#share-public')){$('#share-public').checked=settings.is_public;$('#share-ratings').checked=settings.ratings;$('#share-stats').checked=settings.stats;if($('#share-people'))$('#share-people').checked=settings.people;if($('#share-studios'))$('#share-studios').checked=settings.studios;}
    return;
  }
  if(button.dataset.resolve){await store.resolve(state.owner,button.dataset.key,button.dataset.resolve,Number(button.dataset.revision));queueSync();await render();return;}
  if(button.id==='load-more'){state.page++;await loadDiscover();return;}
  if(button.id==='library-load-more'){
    button.disabled=true;
    try{
      const owner=state.owner,filter=state.filter,query=state.libraryQuery,sort=state.librarySort,view=state.view,prevShown=state.libraryPage*LIBRARY_PAGE_SIZE;
      state.libraryPage++;
      const work=await store.read(owner);
      if(view!==state.view || owner!==state.owner || filter!==state.filter || query!==state.libraryQuery || sort!==state.librarySort)return;
      let meta=null;
      if(libraryNeedsAllMeta()){
        const active=Object.values(work.entries || {}).filter(x=>x?.data && !x.data.deleted_at);
        meta=await store.metadataBatch(libraryMetadataKeys(active,state.lang));
      }
      const slice=sliceLibrary(work.entries,{filter,query,sort,meta:meta || {},lang:state.lang,titleMode:state.titleMode,page:state.libraryPage,pageSize:LIBRARY_PAGE_SIZE});
      const grid=$('#library-grid');
      if(grid){
        cinemaUx?.unwrapShelfRows?.(grid);
        if(grid.children.length===prevShown){
          const addedItems=slice.items.slice(prevShown);
          const moreCards=await renderLibraryCards(addedItems,work,meta,prevShown);
          if(view!==state.view || owner!==state.owner || filter!==state.filter || query!==state.libraryQuery || sort!==state.librarySort)return;
          grid.insertAdjacentHTML('beforeend',moreCards);
          cinemaUx?.layoutShelfRows?.(grid);
          hydrate(work,view,addedItems);
        }else{
          const fullCards=await renderLibraryCards(slice.items,work,meta,0);
          if(view!==state.view || owner!==state.owner || filter!==state.filter || query!==state.libraryQuery || sort!==state.librarySort)return;
          grid.innerHTML=fullCards;
          cinemaUx?.layoutShelfRows?.(grid);
          hydrate(work,view,slice.items);
        }
      }
      const more=$('#library-more');if(more)more.innerHTML=libraryMoreMarkup(slice);
    }finally{if(button.isConnected)button.disabled=false;}
    return;
  }
  if(button.id==='language'){switchLanguage();renderCookieNotice();return;}
  const action=button.dataset.action;
  if(action==='dismiss-cookie-notice'){
    try{localStorage.setItem('mml-cookie-notice','1');}catch{}
    const bar=$('#cookie-notice');if(bar)bar.hidden=true;
    return;
  }
  if(action==='profile'){navigate('/profile');}
  else if(action==='start-guest'){
    setGuestMode(true);state.filter='all';state.libraryQuery='';state.librarySort='default';state.libraryPage=1;
    toast(t('guestStartedToast'));await render();
  }else if(action==='preview-sample'){
    setGuestMode(false);state.filter='all';state.libraryQuery='';state.librarySort='default';state.libraryPage=1;
    await render();
  }else if(action==='edit-profile')editProfile();
  else if(action==='resend'){button.disabled=true;try{await api('auth/begin-'+(state.auth.flow==='signup'?'signup':'recovery'),{email:state.auth.email});toast(t('sendCode'));}finally{button.disabled=false;}}
  else if(action==='signout'){
    const prevOwner=state.owner;
    const pDialog=$('#profile-dialog');
    if(pDialog){pDialog.dataset.locked='';const cb=pDialog.querySelector('.dialog-close');if(cb)cb.hidden=false;if(pDialog.open)pDialog.close();}
    await api('auth/signout',{});community.invalidateRecommendations(prevOwner);state.user=null;state.owner='guest';state.libraryPage=1;state.error=null;await store.pref('last-account',null);navigate('/');header();scheduleWebPrewarm();
  }else if(action==='export'){
    const doc=await store.exportLibrary(state.owner),url=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='MyMovieList-library.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(t('exported'));
  }else if(action==='copy-guest'){await store.copyGuest(state.owner);community.invalidateRecommendations(state.owner);toast(t('copied'));queueSync();await render();}
  else if(action==='remove'){
    const {owner,key}=state.detail;if(owner!==state.owner)throw Error('account_changed');await store.edit(owner,key,{deleted_at:iso()});community.invalidateRecommendations(owner);$('#movie-dialog').close();toast(t('removed'),{countdown:true});state.undo={owner,key};const undoBtn=Object.assign(document.createElement('button'),{textContent:' '+t('undo'),className:'quiet red'});undoBtn.dataset.action='undo';$('#toast').insertBefore(undoBtn,$('#toast').querySelector('.toast-timer-bar'));queueSync();await render();
  }else if(action==='undo' && state.undo?.owner===state.owner){await store.edit(state.owner,state.undo.key,{deleted_at:null});community.invalidateRecommendations(state.owner);state.undo=null;queueSync();await render();toast(t('savedChanges'));}
  else if(action==='save-showcase'){
    const current=await store.read(state.owner),publish=$('#share-public').checked;
    const showPeople=Boolean($('#share-people')?.checked);
    const showStudios=Boolean($('#share-studios')?.checked);
    let studioIds=[];
    if(showStudios){
      const active=Object.values(current.entries || {}).filter(x=>x?.data && !x.data.deleted_at);
      const meta=await store.metadataBatch(libraryMetadataKeys(active,state.lang));
      const stats=computeCinemaStats(active,meta,{lang:state.lang,titleMode:state.titleMode});
      studioIds=[...new Set((stats.topStudios || []).map(s=>Number(s.id)).filter(id=>Number.isSafeInteger(id) && id>0))].slice(0,6);
    }
    const draft={...state.user.profile,tmdb_ids:current.showcase_draft?.tmdb_ids || [],show_ratings:$('#share-ratings').checked,show_stats:$('#share-stats').checked,show_people:showPeople,show_studios:showStudios,studio_ids:studioIds};
    const nextAction=publish ? (current.sharing?.is_public?'update':'publish') : 'unpublish';
    await store.mutate(state.owner,w=>{w.showcase_draft=draft;w.share_outbox={operation_id:crypto.randomUUID(),expected_revision:w.sharing?.revision || 0,action:nextAction,payload:nextAction==='unpublish'?{}:draft};});toast(t('sharePending'));queueSync();
  }
}
document.addEventListener('click',event=>click(event).catch(err=>toast(errorText(err))));
document.addEventListener('keydown',event=>{statsPage.handleKeydown?.(event);});
$('#stats-drilldown-dialog')?.addEventListener('click',event=>{if(event.target.id==='stats-drilldown-dialog')event.target.close();});

// Drag-and-drop reordering on 6-Film Curator Podium
document.addEventListener('dragstart',event=>{
  const slot=event.target.closest?.('[data-podium-slot]');
  if(!slot)return;
  dragPodiumId=Number(slot.dataset.podiumSlot);
  slot.classList.add('is-dragging');
});
document.addEventListener('dragover',event=>{
  const slot=event.target.closest?.('[data-podium-slot]');
  if(!slot || dragPodiumId===null)return;
  event.preventDefault();
  slot.classList.add('is-drag-target');
});
document.addEventListener('dragleave',event=>{
  const slot=event.target.closest?.('[data-podium-slot]');
  if(slot)slot.classList.remove('is-drag-target');
});
document.addEventListener('drop',async event=>{
  const slot=event.target.closest?.('[data-podium-slot]');
  if(!slot || dragPodiumId===null)return;
  event.preventDefault();
  slot.classList.remove('is-drag-target');
  const targetId=Number(slot.dataset.podiumSlot);
  const fromId=dragPodiumId;dragPodiumId=null;
  if(fromId===targetId)return;
  const work=await store.read(state.owner);
  const picks=[...(work.showcase_draft?.tmdb_ids || [])];
  const fi=picks.indexOf(fromId),ti=picks.indexOf(targetId);
  if(fi<0 || ti<0)return;
  picks.splice(fi,1);picks.splice(ti,0,fromId);
  await store.mutate(state.owner,w=>{w.showcase_draft={...(w.showcase_draft || {show_ratings:false,show_stats:false,show_people:false,show_studios:false}),tmdb_ids:picks};});
  const settings={is_public:$('#share-public')?.checked,ratings:$('#share-ratings')?.checked,stats:$('#share-stats')?.checked,people:$('#share-people')?.checked,studios:$('#share-studios')?.checked};
  await render();
  if($('#share-public')){$('#share-public').checked=settings.is_public;$('#share-ratings').checked=settings.ratings;$('#share-stats').checked=settings.stats;if($('#share-people'))$('#share-people').checked=settings.people;if($('#share-studios'))$('#share-studios').checked=settings.studios;}
});
document.addEventListener('dragend',()=>{
  dragPodiumId=null;
  document.querySelectorAll('.podium-slot').forEach(s=>s.classList.remove('is-dragging','is-drag-target'));
});

document.addEventListener('submit',async event=>{
  const form=event.target;event.preventDefault();
  try{
    if(await community.handleSubmit(form))return;
    if(form.id==='auth-form'){await submitAuth(form);return;}
    if(form.id==='hero-search-form'){
      const q=String(new FormData(form).get('query') || '').trim();
      state.query=q;state.discoverGenre=0;state.page=1;
      navigate('/discover');
      return;
    }
    if(form.id==='search-form'){state.query=new FormData(form).get('query').trim();state.discoverGenre=0;state.page=1;await loadDiscover();return;}
    if(form.id==='detail-form'){
      if(state.detail.owner!==state.owner)throw Error('account_changed');const data=new FormData(form);
      const submitted={status:data.get('status'),rating:data.get('rating')?Number(data.get('rating')):null,note:data.get('note') || null,favorite:data.has('favorite'),watched_date:data.get('watched_date') || null};
      const changed=Object.fromEntries(Object.entries(submitted).filter(([k,v])=>!equal(v,state.detail.initial?.[k])));
      await store.edit(state.owner,state.detail.key,changed);community.invalidateRecommendations(state.owner);Object.assign(state.detail.initial,changed);toast(t('savedChanges'));queueSync();await render();
    }else if(form.id==='profile-setup-form'){
      const errEl=$('#profile-setup-error');
      const btn=form.querySelector('[type=submit]');
      if(errEl)errEl.textContent='';
      const fd=new FormData(form);
      const displayName=String(fd.get('display_name') || '').trim();
      const rawUsername=String(fd.get('username') || '').trim().toLowerCase();
      if(!displayName){if(errEl)errEl.textContent=t('display_name_required');return;}
      if(!nameAllowed(displayName)){if(errEl)errEl.textContent=t('invalid_fields');return;}
      if(!state.user?.username && !/^[a-z][a-z0-9_]{2,23}$/.test(rawUsername)){if(errEl)errEl.textContent=t('invalid_username');return;}
      if(btn)btn.disabled=true;
      try{
        const payload={profile:{display_name:displayName,avatar_id:state.profileAvatar}};
        if(!state.user?.username)payload.username=rawUsername;
        const r=await api('profile/setup',payload);
        state.user.username=r.username || state.user.username;
        state.user.profile=r.profile || payload.profile;
        await store.pref('last-account',state.user);
        const pDialog=$('#profile-dialog');
        pDialog.dataset.locked='';
        const cb=pDialog.querySelector('.dialog-close');
        if(cb)cb.hidden=false;
        pDialog.close();
        header();queueSync();await render();toast(t('googleSetupDone'));
      }catch(err){
        if(errEl)errEl.textContent=errorText(err);
        else toast(errorText(err));
      }finally{if(btn?.isConnected)btn.disabled=false;}
    }else if(form.id==='profile-form'){
      const p={display_name:new FormData(form).get('display_name').trim(),avatar_id:state.profileAvatar};
      if(!nameAllowed(p.display_name))throw Error('invalid_fields');
      await store.mutate(state.owner,w=>{w.profile_pending={id:crypto.randomUUID(),profile:p};if(w.sharing?.is_public && w.showcase_draft)w.share_outbox={operation_id:crypto.randomUUID(),expected_revision:w.sharing.revision,action:'update',payload:{...w.showcase_draft,...p}};});
      state.user.profile=p;await store.pref('last-account',state.user);header();$('#profile-dialog').close();queueSync();await render();toast(t('savedChanges'));
    }
  }catch(err){toast(errorText(err));}
});

document.addEventListener('change',async event=>{
  try{
    if(importUi.handleChange(event.target))return;
    if(event.target.id==='discover-hide-saved'){
      state.hideLibraryDiscover=event.target.checked;
      $('#discover-grid')?.classList.toggle('hide-saved-cards',state.hideLibraryDiscover);
      return;
    }
    if(['share-ratings','share-stats','share-people','share-studios'].includes(event.target.id)){
      const rOn=$('#share-ratings')?.checked,sOn=$('#share-stats')?.checked,pOn=$('#share-people')?.checked,stOn=$('#share-studios')?.checked;
      const rEl=$('#vis-preview-ratings'),sEl=$('#vis-preview-stats'),pEl=$('#vis-preview-people'),stEl=$('#vis-preview-studios');
      if(rEl){rEl.dataset.off=String(!rOn);rEl.textContent=(rOn?'✓ ':'— ')+t('shareRatings');}
      if(sEl){sEl.dataset.off=String(!sOn);sEl.textContent=(sOn?'✓ ':'— ')+t('shareStats');}
      if(pEl){pEl.dataset.off=String(!pOn);pEl.textContent=(pOn?'✓ ':'— ')+t('sharePeople');}
      if(stEl){stEl.dataset.off=String(!stOn);stEl.textContent=(stOn?'✓ ':'— ')+t('shareStudios');}
      return;
    }
    if(event.target.id==='library-sort'){state.librarySort=event.target.value;state.libraryPage=1;await refreshLibraryResults();return;}
    if(event.target.matches('#detail-form select[name="rating"]')){
      const val=event.target.value;
      event.target.form?.querySelectorAll('[data-quick-rate]').forEach(b=>{const active=b.dataset.quickRate===val && val!=='';b.classList.toggle('selected',active);b.setAttribute('aria-pressed',String(active));});
      return;
    }
    if(event.target.id==='import-file'){
      const file=event.target.files[0];if(!file)return;if(file.size>8*1024*1024)throw Error('invalid_import');const doc=JSON.parse(await file.text());await store.importLibrary(state.owner,doc);community.invalidateRecommendations(state.owner);queueSync();await render();toast(t('imported'));
    }else if(event.target.id==='sync-enabled'){await store.mutate(state.owner,w=>w.enabled=event.target.checked);retryAt=0;queueSync();await updateStatus();}
  }catch(err){toast(errorText(err));}
});

async function autosaveWebNote(textarea){
  if(!textarea || !state.detail || state.detail.owner!==state.owner)return;
  const trimmed=textarea.value.trim();
  if(trimmed.length<=40 || trimmed===(state.detail.initial?.note || '').trim())return;
  const indicator=$('#web-note-autosave');
  if(indicator){indicator.textContent=t('autoSaving');indicator.dataset.state='saving';}
  try{
    await store.edit(state.owner,state.detail.key,{note:trimmed});
    if(state.detail.initial)state.detail.initial.note=trimmed;
    if(indicator){indicator.textContent=t('autoSaved');indicator.dataset.state='saved';}
    queueSync();
  }catch{}
}
document.addEventListener('input',event=>{
  if(event.target.matches?.('#detail-form textarea[name="note"]')){
    clearTimeout(noteAutosaveTimer);
    const trimmed=event.target.value.trim();
    const indicator=$('#web-note-autosave');
    if(trimmed.length>40 && trimmed!==(state.detail?.initial?.note || '').trim()){
      if(indicator){indicator.textContent=t('unsavedDraft');indicator.dataset.state='dirty';}
      noteAutosaveTimer=setTimeout(()=>autosaveWebNote(event.target),1100);
    }
    return;
  }
  if(event.target.id!=='library-search')return;
  state.libraryQuery=event.target.value;state.libraryPage=1;
  clearTimeout(searchTimer);
  searchTimer=setTimeout(()=>refreshLibraryResults().catch(err=>toast(errorText(err))),140);
});
document.addEventListener('focusout',event=>{
  if(event.target.matches?.('#detail-form textarea[name="note"]')){
    clearTimeout(noteAutosaveTimer);
    autosaveWebNote(event.target);
  }
});

document.addEventListener('error',event=>{if(event.target instanceof HTMLImageElement){const img=event.target;if(img.closest('.detail-backdrop')){img.closest('.detail-backdrop').remove();return;}if(img.closest('.poster-open')){img.replaceWith(Object.assign(document.createElement('span'),{className:'poster-fallback',textContent:img.alt}));}else if(img.closest('.hero-poster')){img.replaceWith(Object.assign(document.createElement('span'),{className:'hero-poster-fallback',textContent:img.alt}));}else if(img.closest('.person')){const span=document.createElement('span');span.className='person-placeholder noir-placeholder';span.innerHTML=NOIR_SILHOUETTE_SVG;img.replaceWith(span);}}},true);
window.addEventListener('popstate',()=>{for(const d of document.querySelectorAll('dialog[open]'))d.close();render();});
window.addEventListener('online',()=>{retryAt=0;queueSync();updateStatus();});
window.addEventListener('offline',updateStatus);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){queueSync();refreshHero().catch(()=>{});}});
setInterval(()=>{if(document.visibilityState==='visible')runSync();},30000);
setInterval(()=>{if(document.visibilityState==='visible')refreshHero().catch(()=>{});},60000);

const cinemaUx=initCinemaUX({
  state,store,api,t,e,image,navigate,render:()=>render(),queueSync,toast,
  openMovie:(id,key)=>movie(id,key),
  switchLanguage,
  switchTitleMode,
  setLibraryView,
  openImport:()=>importUi.open(),
});

function renderCookieNotice(){
  const bar=$('#cookie-notice');
  if(!bar)return;
  let dismissed=false;
  try{dismissed=localStorage.getItem('mml-cookie-notice')==='1';}catch{}
  if(dismissed){bar.hidden=true;return;}
  bar.innerHTML=`<div class="cookie-notice-copy"><strong>${e(t('cookieNoticeTitle'))}</strong><p>${e(t('cookieNoticeBody'))}</p></div><div class="cookie-notice-actions"><a class="button secondary small" href="/privacy">${e(t('privacyLink'))}</a><button type="button" class="button small" data-action="dismiss-cookie-notice">${e(t('cookieNoticeOk'))}</button></div>`;
  bar.hidden=false;
}

translateShell();
renderCookieNotice();
try{
  await session();
}catch(err){
  if(err.status===401){state.user=null;state.owner='guest';state.libraryPage=1;await store.pref('last-account',null);}
  else{const last=await store.pref('last-account');if(last){state.user=last;state.owner=last.id;state.libraryPage=1;}state.error=err.code || 'cloud_unavailable';}
}
let prewarmToken=0;
function scheduleBackgroundTask(fn){
  if(window.scheduler && typeof window.scheduler.postTask==='function'){
    window.scheduler.postTask(fn,{priority:'background'}).catch(()=>{});
  }else{
    setTimeout(fn,0);
  }
}
function waitForHomeVisualReady(maxWaitMs=2200){
  const imgs=[$('#hero-spotlight-backdrop img'),...document.querySelectorAll('#hero-posters img')].filter(Boolean);
  const pending=imgs.filter(img=>!img.complete);
  const settleImages=pending.length
    ? Promise.race([
        Promise.allSettled(pending.map(img=>new Promise(resolve=>{
          img.addEventListener('load',resolve,{once:true});
          img.addEventListener('error',resolve,{once:true});
        }))),
        new Promise(resolve=>setTimeout(resolve,maxWaitMs)),
      ])
    : Promise.resolve();
  return settleImages.then(()=>new Promise(resolve=>{
    requestAnimationFrame(()=>requestAnimationFrame(resolve));
  }));
}
function scheduleWebPrewarm({deferSync=false}={}){
  if(!navigator.onLine)return;
  const token=++prewarmToken;
  waitForHomeVisualReady().then(()=>{
    if(token!==prewarmToken || !navigator.onLine)return;
    scheduleBackgroundTask(async()=>{
      if(token!==prewarmToken || !navigator.onLine)return;
      // Strictly Home-first: only after Home hero & posters finish painting do we
      // start cloud sync and warm secondary tabs one-by-one with priority:'low'.
      if(deferSync)queueSync();
      if(location.pathname!=='/discover'){
        const trendPath=`trending/movie/week?language=${catalogLangParam()}&page=1`;
        await cachedCatalogFetch(trendPath,{background:true}).catch(()=>{});
      }
      if(token!==prewarmToken || !navigator.onLine)return;
      if(location.pathname!=='/social'){
        await community.prewarm('social');
      }
      if(token!==prewarmToken || !navigator.onLine)return;
      if(location.pathname!=='/recommendations'){
        setTimeout(()=>{
          if(token===prewarmToken && navigator.onLine){
            scheduleBackgroundTask(()=>community.prewarm('recommendations'));
          }
        },500);
      }
    });
  });
}
document.addEventListener('pointerover',event=>{
  if(event.pointerType==='touch')return;
  const link=event.target.closest?.('nav a[data-route]');
  if(!link)return;
  if(link.pathname==='/recommendations')community.prewarm('recommendations');
  else if(link.pathname==='/social')community.prewarm('social');
  else if(link.pathname==='/discover')cachedCatalogFetch(`trending/movie/week?language=${catalogLangParam()}&page=1`,{background:true}).catch(()=>{});
},{passive:true});

translateShell();renderCookieNotice();await render();
scheduleWebPrewarm({deferSync:true});
if(new URLSearchParams(location.search).get('google')==='failed'){
  history.replaceState({},'',location.pathname);
  auth('signin');
  $('#auth-error').textContent=t('googleSigninFailed');
}else if(state.user){
  let fromGoogle=false;
  try{fromGoogle=sessionStorage.getItem('myshelf-google-returning')==='1';sessionStorage.removeItem('myshelf-google-returning');}catch{}
  if(!state.user.username || (fromGoogle && !String(state.user.profile?.display_name || '').trim())){
    openProfileSetup();
  }
}
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
