import * as store from './storage.mjs';
import * as peopleStore from './people-storage.mjs';
import {LIBRARY_PAGE_SIZE,LIBRARY_SORTS,sliceLibrary,libraryMetadataKeys,displayMovieTitle} from './library-model.mjs';
import {peopleState,peoplePending} from './people-model.mjs';
import {equal,iso} from './sync-model.mjs';
import {SUPPORTED_LANGS,LOCALE_META,normalizeLang,detectBrowserLang,tmdbLang,intlLocale,genreLabel,loadLocale,translateKey} from './strings.mjs';
import {nameAllowed,normalizeUsername} from './name-policy.mjs';
import {checkProfileBio} from './content-policy.mjs';
import {dailyPosters,posterDay,posterPicks} from './hero.mjs';
import {createCommunityPages} from './community-pages.mjs';
import {createReviewsUI} from './reviews-ui.mjs';
import {createStatsPage} from './stats-page.mjs';
import {createImportUI} from './import-ui.mjs';
import {initCinemaUX,withTransition,NOIR_SILHOUETTE_SVG} from './cinema-ux.mjs';
import {buildSampleWorkspace,mergeSampleMeta} from './sample-library.mjs';
import {computeCinemaStats} from './stats-model.mjs';
import {detectCountryCode,flagHtml,countryFieldHtml} from './country-flags.mjs';
import {MAX_SHELVES,normalizeShelves,serializeShelvesForCloud} from './shelves-model.mjs';
import {createShelvesUI} from './shelves-ui.mjs';
import {createFollowsUI} from './follows-ui.mjs';
import {createMessagesUI} from './messages-ui.mjs';
import {createStarterUI,isWebStarterSeen,markWebStarterSeen} from './starter-ui.mjs';
import {createArchiveWall,createBulkArchiveTracker} from './archive-mode.mjs';
import {ACHIEVEMENT_IDS,MAX_SHOWCASE_BADGES,computeAchievements,detectNewUnlocks,resolveShowcaseBadges} from './achievements-model.mjs';
import {armAchievementAudio,renderProfileBadgesStrip,showAchievementUnlockToast} from './achievements-ui.mjs';

const $=s=>document.querySelector(s), e=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const savedLibView=localStorage.getItem('myshelf-library-view');
const savedTitleMode=localStorage.getItem('myshelf-title-mode');
const state={
  lang:normalizeLang(localStorage.getItem('myshelf-language') || detectBrowserLang()),
  titleMode:savedTitleMode==='localized' ? 'localized' : 'original',
  titleModeChosen:savedTitleMode==='original' || savedTitleMode==='localized',
  libraryView:['editorial','shelf','posters'].includes(savedLibView) ? savedLibView : 'editorial',
  guestMode:localStorage.getItem('myshelf-guest-mode')==='1',
  hideLibraryDiscover:false,
  user:null,owner:'guest',timed:false,syncing:false,error:null,view:0,query:'',discover:'trending',discoverGenre:0,page:1,
  libraryPage:1,libraryQuery:'',librarySort:'default',activeShelf:null,results:[],filter:'all',
  auth:{flow:'signin',step:'email',email:'',avatar:'cat-luna'},detail:null,
};
function catalogLangKey(){
  return (state.lang!=='en' && state.titleMode==='localized') ? state.lang : 'en';
}
function catalogLangParam(){
  return tmdbLang(catalogLangKey());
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
  if(state.lang==='en' || state.titleModeChosen)return '';
  const lm=LOCALE_META[state.lang] || LOCALE_META.tr;
  const p1OrigUrl=lm.pair1Orig==='The Godfather'
    ? 'https://image.tmdb.org/t/p/w342/3bhkrj58Vtu7enYsRolD1fZdja1.jpg'
    : 'https://image.tmdb.org/t/p/w342/xlaY2zyzMfkhk0HSC5VUwzoZPU1.jpg';
  const p2OrigUrl=lm.pair2Orig==='Pulp Fiction'
    ? 'https://image.tmdb.org/t/p/w342/vQWk5YBFWF4bZaofAbv0tShwBvQ.jpg'
    : 'https://image.tmdb.org/t/p/w342/9cqNxx0GxF0bflZmeSMuL5tnGzr.jpg';
  const p1LocUrl=lm.pair1LocPoster ? ('https://image.tmdb.org/t/p/w342'+lm.pair1LocPoster) : p1OrigUrl;
  const p2LocUrl=lm.pair2LocPoster ? ('https://image.tmdb.org/t/p/w342'+lm.pair2LocPoster) : p2OrigUrl;
  return `<section class="title-mode-banner" aria-label="${e(t('titleModeEyebrow'))}">`+
    `<div class="title-mode-head"><span class="eyebrow"><span class="dot"></span>${e(t('titleModeEyebrow'))}</span><h2>${e(t('titleModeBannerTitle'))}</h2><p>${e(t('titleModeBannerP'))}</p></div>`+
    `<div class="title-mode-grid">`+
      `<button type="button" class="title-mode-choice ${state.titleMode==='original'?'is-active':''}" data-title-mode="original">`+
        `<span class="title-mode-badge">${e(t('titleModeOrigBadge'))}</span>`+
        `<div class="title-mode-preview" aria-hidden="true">`+
          `<figure class="title-mode-poster"><img src="${p1OrigUrl}" alt="" loading="lazy" decoding="async"><figcaption>${e(lm.pair1Orig)}</figcaption></figure>`+
          `<figure class="title-mode-poster"><img src="${p2OrigUrl}" alt="" loading="lazy" decoding="async"><figcaption>${e(lm.pair2Orig)}</figcaption></figure>`+
        `</div>`+
        `<strong>${e(t('titleModeOrigTitle'))}</strong>`+
        `<small>${e(t('titleModeOrigDesc'))}</small>`+
      `</button>`+
      `<button type="button" class="title-mode-choice ${state.titleMode==='localized'?'is-active':''}" data-title-mode="localized">`+
        `<span class="title-mode-badge">${e(t('titleModeLocBadge'))}</span>`+
        `<div class="title-mode-preview" aria-hidden="true">`+
          `<figure class="title-mode-poster"><img src="${p1LocUrl}" alt="" loading="lazy" decoding="async"><figcaption>${e(lm.pair1Loc)}</figcaption></figure>`+
          `<figure class="title-mode-poster"><img src="${p2LocUrl}" alt="" loading="lazy" decoding="async"><figcaption>${e(lm.pair2Loc)}</figcaption></figure>`+
        `</div>`+
        `<strong>${e(t('titleModeLocTitle'))}</strong>`+
        `<small>${e(t('titleModeLocDesc'))}</small>`+
      `</button>`+
    `</div>`+
  `</section>`;
}
function resolveFilmForView(id,metaMap){
  const uiLang=state.lang;
  const localMeta=uiLang!=='en' ? (metaMap?.[uiLang+':'+id] || null) : null;
  const enMeta=metaMap?.['en:'+id] || null;
  const trFallback=uiLang==='en' ? (metaMap?.['tr:'+id] || null) : null;
  if(!localMeta && !enMeta && !trFallback)return {id,title:'TMDB #'+id,release_date:''};
  const primary=uiLang!=='en' ? (localMeta || enMeta) : (enMeta || trFallback);
  const secondary=uiLang!=='en' ? enMeta : trFallback;
  const origLang=String(primary?.original_language || secondary?.original_language || '').toLowerCase();
  const preferLocalArt=uiLang!=='en' && (origLang===uiLang || state.titleMode==='localized');
  const useOriginalArt=uiLang!=='en' && state.titleMode==='original' && origLang!==uiLang;
  return {
    ...(secondary || {}),
    ...(primary || {}),
    international_title:enMeta?.title || primary?.international_title || secondary?.international_title,
    poster_path:(preferLocalArt ? (localMeta?.poster_path || enMeta?.poster_path) : (useOriginalArt ? (enMeta?.poster_path || localMeta?.poster_path) : (primary?.poster_path || secondary?.poster_path))) || null,
    backdrop_path:(useOriginalArt ? (enMeta?.backdrop_path || localMeta?.backdrop_path) : (primary?.backdrop_path || secondary?.backdrop_path)) || null,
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
  const wantSample=new URLSearchParams(location.search).get('sample')==='1';
  if(wantSample && state.owner==='guest' && activeCount===0){
    return {work:buildSampleWorkspace(state.lang),isSample:true,realCount:0};
  }
  return {work:realWork,isSample:false,realCount:activeCount};
}
const DISCOVER_GENRE_IDS=[28,18,878,80,53,16,14,35,10749,36,27,99];
const avatarIds=['luna','cocoa','sunshine','sage','coral','cloud','midnight','peach','sky','mocha','lilac','mint','cherry','gold','ocean','silver'].map(s=>'cat-'+s);
const t=key=>translateKey(state.lang,key);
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
  const candidates=[];
  for(const entry of activeEntries){
    const d=entry?.data;
    if(!d || d.deleted_at || !entry.key.startsWith('tmdb:'))continue;
    if(!d.favorite && !(Number.isInteger(d.rating) && d.rating>=8))continue;
    const id=Number(entry.key.split(':')[1]);
    const m=resolveFilmForView(id,meta);
    const url=image(m?.backdrop_path,'w1280');
    if(url)candidates.push({id,url,title:displayMovieTitle(m,'',{mode:state.titleMode,lang}),year:m.release_date?.slice(0,4) || ''});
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
async function ensureSharingStatus(){
  if(!state.user)return null;
  const w=await store.read(state.owner);
  if(w?.sharing && typeof w.sharing.is_public==='boolean')return w.sharing;
  try{
    const share=await api('profile/sharing-status',{});
    await store.mutate(state.owner,cur=>{cur.sharing=share;if(!cur.showcase_draft && share.owner_settings)cur.showcase_draft=share.owner_settings;});
    return share;
  }catch{return w?.sharing || null;}
}
async function publishProfileForFeed(){
  if(!state.user)return false;
  const w=await store.read(state.owner);
  let share=w?.sharing;
  if(!share || typeof share.revision!=='number'){
    share=await api('profile/sharing-status',{});
  }
  if(share?.is_public){
    await store.mutate(state.owner,cur=>{cur.sharing=share;});
    return true;
  }
  const existingDraft=w?.showcase_draft || share?.owner_settings || {};
  const payload={
    display_name:state.user.profile?.display_name || '',
    avatar_id:state.user.profile?.avatar_id || 'cat-luna',
    tmdb_ids:Array.isArray(existingDraft.tmdb_ids) ? existingDraft.tmdb_ids : [],
    show_ratings:Boolean(existingDraft.show_ratings),
    show_stats:Boolean(existingDraft.show_stats),
  };
  const reply=await api('profile/share',{
    operation_id:crypto.randomUUID(),
    expected_revision:share?.revision || 0,
    action:'publish',
    payload,
  });
  if(reply?.settings){
    await store.mutate(state.owner,cur=>{cur.sharing={...reply.settings,owner_settings:cur.showcase_draft || payload};});
  }
  return Boolean(reply?.settings?.is_public);
}
const reviewsUi=createReviewsUI({state,store,api,t,e,image,navigate,errorText,toast,openAuth:flow=>auth(flow),openProfileSetup:()=>openProfileSetup(),ensureSharingStatus,publishProfileForFeed});
const followsUi=createFollowsUI({state,api,t,e,navigate,toast,flagHtml});
const messagesUi=createMessagesUI({state,store,api,t,e,image,navigate,toast,queueSync,openAuth:flow=>auth(flow)});
const community=createCommunityPages({state,store,api,bgApi,t,e,image,card,render:()=>render(),navigate,errorText,toast,reviewsUi,followsUi,catalog});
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
const statsPage=createStatsPage({state,store,t,e,image,toast,queueSync,openMovie:(id,key)=>movie(id,key),setPageBackdrop,pickLivingBackdrop,resolveLibraryWorkspace,mergeSampleMeta,catalog,loadCustomShelves,loadShowcaseBadges,toggleShowcaseBadge,loadSocialBadgeStats});
const importUi=createImportUI({state,store,api,t,e,queueSync,render:()=>render(),toast,navigate});
const starterUi=createStarterUI({state,store,api,t,e,image,navigate,openAuth:flow=>auth(flow),setGuestMode,queueSync,toast,invalidateRecommendations:owner=>community.invalidateRecommendations(owner),onStarterDone:()=>{if(state.user && reviewsUi.isFirstPostPending(state.owner))navigate('/feed');else navigate('/library');}});
const archiveTracker=createBulkArchiveTracker();
const archiveWall=createArchiveWall({state,store,t,e,image,api,toast,queueSync,render:()=>render(),invalidateRecommendations:owner=>community.invalidateRecommendations(owner),setGuestMode,displayMovieTitle,catalogLangKey,catalogLangParam});

let toastDurationMs=4500;
let toastHoldBound=false;
function bindToastHoldOnce(el){
  if(!el || toastHoldBound)return;
  toastHoldBound=true;
  const pause=()=>clearTimeout(toastTimer);
  const resume=()=>{
    if(!el.classList.contains('visible'))return;
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>el.classList.remove('visible'),2800);
  };
  el.addEventListener('mouseenter',pause);
  el.addEventListener('focusin',pause);
  el.addEventListener('mouseleave',resume);
  el.addEventListener('focusout',ev=>{if(!el.contains(ev.relatedTarget))resume();});
}
function toast(text,{countdown=false,actionLabel='',onAction=null}={}){
  const el=$('#toast');
  bindToastHoldOnce(el);
  el.textContent='';
  const span=document.createElement('span');
  span.className='toast-msg';
  span.textContent=text;
  el.appendChild(span);
  if(actionLabel && typeof onAction==='function'){
    const act=document.createElement('button');
    act.type='button';
    act.className='toast-action-btn';
    act.textContent=actionLabel;
    act.addEventListener('click',async()=>{
      act.disabled=true;
      try{await onAction();}finally{el.classList.remove('visible');}
    });
    el.appendChild(act);
  }
  if(countdown){
    const bar=document.createElement('span');
    bar.className='toast-timer-bar';
    el.appendChild(bar);
  }
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastDurationMs=countdown ? 7000 : (actionLabel ? 6200 : 4500);
  toastTimer=setTimeout(()=>el.classList.remove('visible'),toastDurationMs);
}
function renderArchiveModeBar(){
  const bar=$('#archive-mode-bar');
  if(!bar)return;
  if(archiveTracker.isActive()){
    bar.hidden=false;
    bar.className='archive-mode-bar is-active';
    bar.innerHTML=`<div class="archive-bar-inner"><span class="archive-bar-copy"><strong>🗂 ${e(t('archiveModeActiveTitle'))}</strong><span>${e(t('archiveModeActiveDesc'))}</span></span><div class="archive-bar-actions"><button type="button" class="button secondary small" data-action="archive-wall">✦ ${e(t('archiveWallShortBtn'))}</button><button type="button" class="quiet" data-action="archive-exit">${e(t('archiveModeExitBtn'))}</button></div></div>`;
    return;
  }
  if(archiveTracker.isPromptActive()){
    const cnt=archiveTracker.pendingCount();
    bar.hidden=false;
    bar.className='archive-mode-bar is-prompt';
    const desc=cnt>0
      ? t('archivePromptDesc').replace('{count}',String(cnt))
      : t('archivePromptDescNoRetro');
    bar.innerHTML=`<div class="archive-bar-inner"><span class="archive-bar-copy"><strong>🗂 ${e(t('archivePromptTitle'))}</strong><span>${e(desc)}</span></span><div class="archive-bar-actions"><button type="button" class="button small" data-action="archive-enter">${e(t('archivePromptEnterBtn'))}</button><button type="button" class="quiet" data-action="archive-dismiss">${e(t('archivePromptDismissBtn'))}</button></div></div>`;
    return;
  }
  bar.hidden=true;
  bar.innerHTML='';
}
async function markFilmWatched(owner,key,title,{addTmdbId=null,preserveDate=null}={}){
  if(owner==='guest')setGuestMode(true);
  if(addTmdbId)await store.add(owner,addTmdbId);
  if(archiveTracker.isActive()){
    await store.edit(owner,key,{status:'Watched',watched_date:null});
    community.invalidateRecommendations(owner);
    if(addTmdbId)catalog(addTmdbId).catch(()=>{});
    toast(title ? t('archiveModeAddedNamed').replace('{title}',title) : t('archiveModeAddedToast'));
    queueSync();
    renderArchiveModeBar();
    return;
  }
  const today=preserveDate || new Date().toISOString().slice(0,10);
  await store.edit(owner,key,{status:'Watched',watched_date:today});
  community.invalidateRecommendations(owner);
  if(addTmdbId)catalog(addTmdbId).catch(()=>{});
  const isToday=!preserveDate;
  if(isToday){
    archiveTracker.recordWatchedToday(key,title || '');
    renderArchiveModeBar();
    const label=title ? t('watchedTodayNamedToast').replace('{title}',title) : t('watchedTodayToast');
    toast(label,{
      actionLabel:t('toastMakeDateless'),
      onAction:async()=>{
        await store.edit(owner,key,{watched_date:null});
        archiveTracker.recordDatelessSwitch(key);
        renderArchiveModeBar();
        queueSync();
        toast(t('madeDatelessToast'));
        await render();
      }
    });
  }else{
    toast(t('savedChanges'));
  }
  queueSync();
}
function errorText(error){return t(error?.code || error?.message)===(error?.code || error?.message) ? t('genericError') : t(error.code || error.message);}
const SOCIAL_BADGE_TRIGGER_PATHS=new Set(['reviews/upsert','reviews/feed-post','reviews/reply','follows/set','dm/send','profile/share']);
async function api(path,body,owner=state.owner,{priority}={}){
  let response;
  try{response=await fetch('/api/'+path,{method:body===undefined ? 'GET' : 'POST',credentials:'same-origin',signal:AbortSignal.timeout(15000),...(priority ? {priority} : {}),headers:{...(body===undefined ? {} : {'Content-Type':'application/json','X-MyShelf-Client':'web-v1'}),...(owner!=='guest' ? {'X-MyShelf-Owner':owner} : {})},body:body===undefined ? undefined : JSON.stringify(body)});}catch{const err=Error('cloud_unavailable');err.code='cloud_unavailable';throw err;}
  let value;try{value=await response.json();}catch{throw Error('invalid_response');}
  if(!response.ok){const err=Error(value.error || 'genericError');err.code=value.error;err.status=response.status;throw err;}
  if(body!==undefined && SOCIAL_BADGE_TRIGGER_PATHS.has(path) && owner && owner!=='guest'){
    socialBadgeCache={owner:null,expires:0,stats:null};
    scheduleAchievementCheck(owner,{forceSocial:true});
  }
  return value;
}
function renderLangMenu(){
  const btn=$('#language');
  const menu=$('#language-menu');
  const meta=LOCALE_META[state.lang] || LOCALE_META.en;
  if(btn){
    const codeEl=btn.querySelector('[data-lang-code]');
    if(codeEl)codeEl.textContent=meta.short;
    else btn.textContent=meta.short;
    btn.setAttribute('aria-label',t('langChangeAria')+' ('+meta.native+')');
  }
  if(menu){
    menu.setAttribute('aria-label',t('langMenuAria'));
    menu.innerHTML=SUPPORTED_LANGS.map(code=>{
      const lm=LOCALE_META[code];
      const active=code===state.lang;
      return `<button type="button" class="lang-menu-item${active?' is-active':''}" role="menuitemradio" aria-checked="${active}" data-select-lang="${code}"><span class="lang-menu-flag" aria-hidden="true">${lm.flag}</span><span class="lang-menu-name">${e(lm.native)}</span>${active?'<span class="lang-menu-check" aria-hidden="true">✓</span>':''}</button>`;
    }).join('');
  }
}
function closeLangMenu(){
  const btn=$('#language'),menu=$('#language-menu');
  if(menu)menu.hidden=true;
  if(btn)btn.setAttribute('aria-expanded','false');
}
function translateShell(){
  document.documentElement.lang=state.lang;
  document.querySelectorAll('[data-i18n]').forEach(el=>{el.textContent=t(el.dataset.i18n);});
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el=>{el.placeholder=t(el.dataset.i18nPlaceholder);});
  renderLangMenu();
  header();
}
function header(){
  $('#account-actions').innerHTML=state.user ? `${messagesUi ? messagesUi.renderHeaderDmHtml() : ''}${followsUi ? followsUi.renderHeaderBellHtml() : ''}<button class="user-button" data-action="profile"><img class="medallion-avatar" src="/assets/avatars/${e(state.user.profile?.avatar_id || 'cat-luna')}.svg" alt=""><span>${e(state.user.profile?.display_name || state.user.username || t('profile'))}</span></button>` : `<div class="account-buttons"><button type="button" class="google-signin-header" data-google-signin aria-label="${e(t('googleSignin'))}" title="${e(t('googleSignin'))}"><img src="/assets/google-g.svg" width="16" height="16" alt=""><span>Google</span></button><button class="quiet" data-auth="signin">${t('signin')}</button><button class="quiet signup-link" data-auth="signup">${t('signup')}</button></div>`;
  followsUi?.bindHeaderBell();
  document.querySelectorAll('.header nav a').forEach(a=>a.classList.toggle('active',a.pathname===location.pathname));
  const dockProfVisual=document.querySelector('[data-dock-profile-visual]');
  if(dockProfVisual){
    dockProfVisual.innerHTML=state.user
      ? `<span class="dock-avatar-ring"><img src="/assets/avatars/${e(state.user.profile?.avatar_id || 'cat-luna')}.svg" alt="" width="20" height="20"></span>`
      : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>`;
  }
  document.querySelectorAll('.mobile-bottom-dock a').forEach(a=>{
    const active=a.pathname==='/profile'
      ? (location.pathname==='/profile' || location.pathname==='/account' || location.pathname==='/people')
      : a.pathname===location.pathname;
    a.classList.toggle('active',active);
  });
}
async function session(){
  const response=await api('session');const nextOwner=response.user?.id || 'guest';
  state.user=response.user;if(nextOwner!==state.owner){state.owner=nextOwner;state.libraryPage=1;evaluateAchievementsForOwner(nextOwner,{baselineOnly:true});}
  await store.pref('last-account',state.user);
  if(state.user){const adopt=await store.pref('pending-guest-adoption');if(adopt===state.owner){await store.copyGuest(state.owner);await store.pref('pending-guest-adoption',null);}}
  header();followsUi?.refreshUnread();messagesUi?.refreshUnread();return response.user;
}

function card(movie,work,extra='',index=0){
  const id=movie.id,key='tmdb:'+id,entry=work.entries[key],saved=entry && !entry.data.deleted_at,isSample=Boolean(work?.isSample);
  const title=displayMovieTitle(movie,'TMDB #'+id,{mode:state.titleMode,lang:state.lang}),poster=image(movie.poster_path),backdrop=image(movie.backdrop_path,'w780') || poster;
  const year=movie.release_date?.slice(0,4) || '';
  const hasNote=saved && typeof entry.data.note==='string' && entry.data.note.trim().length>0;
  const noteFirstLine=hasNote ? entry.data.note.trim().replace(/\s+/g,' ') : '';
  const director=(movie.credits?.crew || []).find(p=>p.job==='Director')?.name || '';
  const isFav=Boolean(saved && entry.data.favorite);
  const ratingLabel=saved && entry.data.rating ? '★ '+entry.data.rating : movie.vote_average ? '★ '+Number(movie.vote_average).toFixed(1) : '';
  const backdropMarkup=backdrop ? `<div class="shelf-card-backdrop" aria-hidden="true"><img class="shelf-card-backdrop-img ${movie.backdrop_path?'':'is-poster-fallback'}" src="${backdrop}" alt="" loading="lazy"></div>` : '';
  const auraMarkup=poster ? `<div class="shelf-color-aura" aria-hidden="true"><img src="${poster}" alt="" loading="lazy"></div>` : '';
  const spineMarkup=`<div class="shelf-spine-face ${poster?'has-spine-art':''}" aria-hidden="true">${poster?`<img class="shelf-spine-art" src="${poster}" alt="" loading="lazy" draggable="false">`:''}<span class="shelf-spine-num">#${String(index+1).padStart(3,'0')}</span><span class="shelf-spine-title">${e(title)}</span><span class="shelf-spine-foot">${saved && entry.data.rating ? `<b>★${entry.data.rating}</b>` : ''}<span>${e(year || '—')}</span></span></div>`;
  const editorialDetail=saved ? `<div class="editorial-dossier"><span>${e([year,director,entry.data.watched_date].filter(Boolean).join(' · '))}</span>${noteFirstLine ? `<p class="card-note-whisper">“${e(noteFirstLine)}”</p>` : ''}</div>` : '';
  const moreAria=t('cardQuickActionsAria').replace('{title}',title);
  return `<article class="movie-card ${saved?'is-in-library':''} ${isSample?'is-sample-card':''} ${backdrop?'has-shelf-backdrop':''}" data-entry-key="tmdb:${id}" data-tmdb-id="${id}" data-display-title="${e(title)}" data-year="${e(year)}" data-poster="${e(poster || '')}" data-rating-label="${e(ratingLabel)}">`+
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
      `<div class="card-meta"><span>${e(year)}</span><span class="card-rating">${e(ratingLabel)}</span>${isSample?'':`<button type="button" class="card-more-btn" data-card-menu aria-label="${e(moreAria)}">⋯</button>`}</div>`+
      (noteFirstLine ? `<p class="poster-note-whisper">${e(noteFirstLine)}</p>` : '')+
      editorialDetail+
    `</div>`+
  `</article>`;
}

async function catalog(id){
  const uiLang=state.lang;
  const needOriginalArt=uiLang!=='en' && state.titleMode==='original';
  const key=uiLang+':'+id,old=await store.metadata(key);
  const enOld=needOriginalArt ? await store.metadata('en:'+id) : null;
  const hasPrimary=Boolean(old?.credits || (old && !navigator.onLine));
  const hasOriginal=!needOriginalArt || Boolean(enOld?.poster_path || !navigator.onLine || String(old?.original_language || '').toLowerCase()===uiLang);
  if(hasPrimary && hasOriginal){
    return needOriginalArt ? resolveFilmForView(id,{[uiLang+':'+id]:old,['en:'+id]:enOld}) : old;
  }
  const tasks=[];
  let primaryVal=old,enVal=enOld;
  if(!hasPrimary){
    tasks.push((async()=>{
      const value=await api(`catalog/movie/${id}?language=${tmdbLang(uiLang)}&append_to_response=credits`);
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
  return needOriginalArt ? resolveFilmForView(id,{[uiLang+':'+id]:primaryVal,['en:'+id]:enVal}) : primaryVal;
}

async function renderLibraryCards(items,work,prefetched=null,offset=0){
  const lang=state.lang;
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
      const cMoreAria=t('cardQuickActionsAria').replace('{title}',cTitle);
      return `<article class="movie-card is-in-library" data-entry-key="${e(entry.key)}" data-display-title="${e(cTitle)}" data-year="${e(cYear)}" data-poster="" data-rating-label="${entry.data.rating ? '★ '+entry.data.rating : ''}">`+
        `<div class="shelf-spine-face" aria-hidden="true"><span class="shelf-spine-num">#${String(spineIdx+1).padStart(3,'0')}</span><span class="shelf-spine-title">${e(cTitle)}</span><span class="shelf-spine-foot">${entry.data.rating?`<b>★${entry.data.rating}</b>`:''}<span>${e(cYear || '—')}</span></span></div>`+
        `<div class="poster-button"><button class="poster-open" data-custom="${e(entry.key)}"><span class="poster-fallback">${e(cTitle)}</span></button><span class="poster-label">${e(entry.data.status==='Watched'?t('watched'):t('watchlist'))}</span>${isFav ? `<span class="favorite-pill" aria-hidden="true">♥</span>` : ''}${hasNote ? `<span class="note-pill" title="${e(t('hasNote'))}" aria-label="${e(t('hasNote'))}">✎</span>` : ''}</div>`+
        `<div class="card-copy-wrap"><h3 class="card-title"><button class="plain-title" data-custom="${e(entry.key)}">${e(cTitle)}</button></h3><div class="card-meta"><span>${e(cYear)}</span><span class="card-rating">${entry.data.rating ? '★ '+entry.data.rating : ''}</span>${work?.isSample?'':`<button type="button" class="card-more-btn" data-card-menu aria-label="${e(cMoreAria)}">⋯</button>`}</div>${noteFirst?`<p class="poster-note-whisper">${e(noteFirst)}</p>`:''}<div class="editorial-dossier"><span>${e([cYear,entry.data.watched_date].filter(Boolean).join(' · '))}</span>${noteFirst?`<p class="card-note-whisper">“${e(noteFirst)}”</p>`:''}</div></div>`+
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
async function loadShelfOrder(owner){
  const raw=await store.pref('shelf-order:'+owner);
  return Array.isArray(raw) ? raw.filter(k=>typeof k==='string') : null;
}
async function loadCustomShelves(owner){
  const raw=await store.pref('custom-shelves:'+owner);
  if(Array.isArray(raw))return normalizeShelves(raw);
  if(raw && typeof raw==='object' && Array.isArray(raw.shelves))return normalizeShelves(raw.shelves);
  return [];
}
async function saveCustomShelves(owner,shelves,{dirty=true,editedAt=iso()}={}){
  const clean=normalizeShelves(shelves);
  await store.pref('custom-shelves:'+owner,{shelves:clean,dirty:Boolean(dirty),edited_at:editedAt});
  if(dirty && owner!=='guest')queueSync();
  else if(dirty)scheduleAchievementCheck(owner);
  return clean;
}
async function loadShowcaseBadges(owner){
  try{
    const raw=await store.pref('showcase-badges:'+owner);
    if(!Array.isArray(raw))return [];
    return raw.filter(id=>typeof id==='string' && ACHIEVEMENT_IDS.has(id)).slice(0,MAX_SHOWCASE_BADGES);
  }catch{return [];}
}
async function toggleShowcaseBadge(owner,badgeId,achievements){
  if(!ACHIEVEMENT_IDS.has(badgeId))return await loadShowcaseBadges(owner);
  const byId=new Map((achievements?.items || []).map(x=>[x.id,x]));
  if(!byId.get(badgeId)?.unlocked)return await loadShowcaseBadges(owner);
  const current=await loadShowcaseBadges(owner);
  let next;
  if(current.includes(badgeId)){
    next=current.filter(x=>x!==badgeId);
    toast(t('achUnpinnedToast'));
  }else if(current.length>=MAX_SHOWCASE_BADGES){
    toast(t('achPinFullToast').replace('{max}',String(MAX_SHOWCASE_BADGES)));
    return current;
  }else{
    next=[...current,badgeId];
    toast(t('achPinnedToast'));
  }
  await store.pref('showcase-badges:'+owner,next);
  return next;
}
let socialBadgeCache={owner:null,expires:0,stats:null};
async function loadSocialBadgeStats(owner,{force=false}={}){
  if(!owner || owner==='guest' || !state.user || !navigator.onLine)return null;
  const now=Date.now();
  if(!force && socialBadgeCache.owner===owner && socialBadgeCache.expires>now)return socialBadgeCache.stats;
  try{
    const res=await bgApi('achievements/social-stats',{},owner);
    const stats=res?.available && res?.stats && typeof res.stats==='object' ? res.stats : null;
    socialBadgeCache={owner,expires:now+25000,stats};
    return stats;
  }catch{
    socialBadgeCache={owner,expires:now+12000,stats:null};
    return null;
  }
}
let achCheckTimer=0;
async function evaluateAchievementsForOwner(owner,{baselineOnly=false,forceSocial=false}={}){
  if(!owner)return;
  try{
    const work=await store.read(owner);
    const active=Object.values(work?.entries || {}).filter(x=>x?.data && !x.data.deleted_at);
    if(owner==='guest' && !active.length && !state.guestMode)return;
    const keys=libraryMetadataKeys(active,state.lang);
    const meta=keys.length ? await store.metadataBatch(keys) : {};
    const shelves=await loadCustomShelves(owner);
    const socialStats=await loadSocialBadgeStats(owner,{force:forceSocial});
    const ach=computeAchievements(active,meta,null,{lang:state.lang,customShelvesCount:shelves.length,socialStats});
    const newlyUnlocked=detectNewUnlocks(localStorage,owner,ach);
    if(!baselineOnly && newlyUnlocked.length && owner===state.owner){
      showAchievementUnlockToast(newlyUnlocked,{e,t,onOpenGallery:()=>navigate('/stats#achievements')});
    }
  }catch{}
}
function scheduleAchievementCheck(owner=state.owner,{forceSocial=false}={}){
  clearTimeout(achCheckTimer);
  achCheckTimer=setTimeout(()=>evaluateAchievementsForOwner(owner,{forceSocial}),420);
}
async function syncShelves(owner){
  if(owner==='guest' || !navigator.onLine)return false;
  try{
    const localRaw=await store.pref('custom-shelves:'+owner);
    const localObj=(localRaw && typeof localRaw==='object' && !Array.isArray(localRaw))
      ? localRaw
      : {shelves:Array.isArray(localRaw)?normalizeShelves(localRaw):[],dirty:false,edited_at:null};
    const localOrder=(await loadShelfOrder(owner)) || [];
    const remote=await api('shelves/pull',undefined,owner);
    const remoteRev=Number(remote?.revision || 0);
    const remoteShelves=normalizeShelves(remote?.shelves || []);
    const remoteOrder=Array.isArray(remote?.shelf_order) ? remote.shelf_order.filter(k=>typeof k==='string') : [];
    const remoteEdited=remote?.edited_at || null;
    const shouldPush=Boolean(localObj.dirty) || (remoteRev===0 && (localObj.shelves.length>0 || localOrder.length>0));
    if(shouldPush){
      const editedAt=localObj.edited_at || iso();
      const localKindByName=new Map(normalizeShelves(localObj.shelves).map(sh=>[sh.name.toLowerCase(),sh.kind]));
      const res=await api('shelves/write',{shelves:serializeShelvesForCloud(localObj.shelves),shelf_order:localOrder.slice(0,500),edited_at:editedAt},owner);
      if(res?.status==='applied'){
        const applied=normalizeShelves(res.shelves).map(sh=>({
          ...sh,
          kind:localKindByName.get(sh.name.toLowerCase()) || sh.kind,
        }));
        await store.pref('custom-shelves:'+owner,{shelves:applied,dirty:false,edited_at:res.edited_at || editedAt});
        return false;
      }
      if(res?.status==='stale'){
        await store.pref('custom-shelves:'+owner,{shelves:normalizeShelves(res.shelves),dirty:false,edited_at:res.edited_at || remoteEdited});
        if(Array.isArray(res.shelf_order))await store.pref('shelf-order:'+owner,res.shelf_order);
        return true;
      }
    }else if(remoteRev>0 && (!localObj.edited_at || (remoteEdited && remoteEdited>localObj.edited_at))){
      const changed=JSON.stringify(remoteShelves)!==JSON.stringify(normalizeShelves(localObj.shelves));
      await store.pref('custom-shelves:'+owner,{shelves:remoteShelves,dirty:false,edited_at:remoteEdited});
      if(remoteOrder.length)await store.pref('shelf-order:'+owner,remoteOrder);
      return changed;
    }
  }catch(err){
    if(err?.code==='setup_required' || err?.status===404 || err?.status===422)return false;
  }
  return false;
}
function shelfLayoutOpts(shelves){
  return {
    shelves,
    activeShelf:state.activeShelf,
    otherLabel:t('shelfOtherFilms'),
    editLabel:t('shelfOrgTitle'),
    filmWord:t('filmCount'),
    filmWordOne:'film',
  };
}
function customShelfBarMarkup(shelves,isSample){
  if(isSample)return '';
  const allActive=state.activeShelf===null;
  const pills=(shelves || []).map((sh,idx)=>{
    const on=state.activeShelf===idx;
    return `<button type="button" class="custom-shelf-pill ${on?'is-active':''}" data-web-shelf="${idx}" aria-pressed="${on}"><span>${e(sh.name)}</span><small>${sh.record_keys.length}</small></button>`;
  }).join('');
  const addBtn=(shelves || []).length<MAX_SHELVES
    ? `<button type="button" class="custom-shelf-pill custom-shelf-add" data-open-web-shelf="new"><span>+ ${e(t('shelfNewBtn'))}</span></button>`
    : '';
  const editBtn=`<button type="button" class="custom-shelf-pill custom-shelf-edit-btn" data-open-web-shelf="edit"><span>${e(t('shelfOrgTitle'))}</span></button>`;
  return `<nav class="custom-shelf-bar" aria-label="${e(t('shelfCustomAria'))}">`+
    `<button type="button" class="custom-shelf-pill ${allActive?'is-active':''}" data-web-shelf="all" aria-pressed="${allActive}">${e(t('shelfAllShelves'))}</button>`+
    pills+addBtn+editBtn+
  `</nav>`;
}
async function saveShelfOrder(orderedKeys,opts={}){
  if(!Array.isArray(orderedKeys) || orderedKeys.length<2)return;
  const owner=state.owner;
  const work=await store.read(owner);
  if(work?.isSample){
    toast(t('shelfSampleReordered'));
    return;
  }
  const curShelves=await loadCustomShelves(owner);
  const explicitIdx=Number.isInteger(opts?.shelfIndex) ? opts.shelfIndex : (state.activeShelf!==null ? state.activeShelf : null);
  if(explicitIdx!==null && curShelves[explicitIdx]){
    const target=curShelves[explicitIdx];
    const existing=Array.isArray(target.record_keys) ? target.record_keys : [];
    const existingSet=new Set(existing);
    const valid=orderedKeys.filter(k=>existingSet.has(k));
    if(valid.length>=2){
      const validSet=new Set(valid);
      let j=0;
      target.record_keys=existing.map(k=>validSet.has(k) ? valid[j++] : k);
      await saveCustomShelves(owner,curShelves,{dirty:true});
      toast(t('shelfOrderSaved'));
      return;
    }
  }
  const prev=await loadShelfOrder(owner);
  const full=sliceLibrary(work.entries,{filter:'all',sort:'default',customOrder:prev,page:1,pageSize:5000}).items.map(x=>x.key);
  const fullSet=new Set(full);
  const valid=orderedKeys.filter(k=>fullSet.has(k));
  if(valid.length<2)return;
  const validSet=new Set(valid);
  let i=0;
  const merged=full.map(k=>validSet.has(k) ? valid[i++] : k);
  await store.pref('shelf-order:'+owner,merged);
  await saveCustomShelves(owner,curShelves,{dirty:true});
  if(state.librarySort!=='default'){
    state.librarySort='default';
    const sel=$('#library-sort');if(sel)sel.value='default';
  }
  toast(t('shelfOrderSaved'));
}
async function gridLibrary(work){
  const customShelves=work?.isSample ? [] : await loadCustomShelves(state.owner);
  if(state.activeShelf!==null && !customShelves[state.activeShelf])state.activeShelf=null;
  const activeShelfObj=state.activeShelf!==null ? customShelves[state.activeShelf] : null;
  const scope=[work?.isSample?'sample':state.owner,state.filter,state.libraryQuery.trim(),state.librarySort,state.activeShelf??'all'].join(':');
  if(scope!==libraryScope){libraryScope=scope;state.libraryPage=1;}
  let entriesMap=work.entries || {};
  let customOrder=work?.isSample ? null : await loadShelfOrder(state.owner);
  let pageSize=LIBRARY_PAGE_SIZE;
  if(activeShelfObj){
    const allowed=new Set(activeShelfObj.record_keys || []);
    const filtered={};
    for(const [k,v] of Object.entries(entriesMap))if(allowed.has(k))filtered[k]=v;
    entriesMap=filtered;
    if(state.librarySort==='default')customOrder=activeShelfObj.record_keys || [];
    pageSize=120;
  }
  let meta=null;
  if(work?.isSample || libraryNeedsAllMeta()){
    const active=Object.values(entriesMap).filter(x=>x?.data && !x.data.deleted_at);
    const cached=await store.metadataBatch(libraryMetadataKeys(active,state.lang));
    meta=work?.isSample ? mergeSampleMeta(cached,state.lang) : cached;
  }
  const slice=sliceLibrary(entriesMap,{filter:activeShelfObj?'all':state.filter,query:state.libraryQuery,sort:state.librarySort,meta:meta || {},lang:state.lang,titleMode:state.titleMode,customOrder,page:state.libraryPage,pageSize});
  let items=slice.items;
  // In 3D Shelf "All shelves" view, ensure every film placed on a custom shelf is present on page 1 so tiers are complete.
  if(!activeShelfObj && state.libraryView==='shelf' && state.libraryPage===1 && customShelves.length && !state.libraryQuery.trim()){
    const loaded=new Set(items.map(x=>x.key));
    const extras=[];
    for(const sh of customShelves){
      for(const rk of sh.record_keys || []){
        if(!loaded.has(rk) && entriesMap[rk]?.data && !entriesMap[rk].data.deleted_at){
          loaded.add(rk);
          extras.push(entriesMap[rk]);
        }
      }
    }
    if(extras.length)items=[...items,...extras];
  }
  const cards=await renderLibraryCards(items,work,meta,0);
  return {...slice,items,cards,meta,customShelves};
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

function webCardPreview(el){
  if(!(el instanceof Element))return null;
  const scope=el.closest('.movie-card,.recommendation-item,.hero-poster,.person-card-wrap,.member-card,.activity-card,.review-card') || el;
  const img=scope.querySelector('img[src]');
  const src=img?.currentSrc || img?.getAttribute('src') || '';
  const safeSrc=(src.startsWith('/') || src.startsWith('https://image.tmdb.org/')) ? src : '';
  const title=(scope.querySelector('h3,h2,strong,.shelf-spine-title')?.textContent || el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g,' ').trim().slice(0,110);
  if(!title && !safeSrc)return null;
  return {title,poster:safeSrc};
}
function webMovieSkeletonHtml(preview){
  const poster=preview?.poster
    ? `<img class="detail-poster skel-poster-real" src="${e(preview.poster)}" alt="${e(preview.title || '')}">`
    : `<div class="detail-poster skel-box"></div>`;
  const heading=preview?.title
    ? `<h1 id="movie-title">${e(preview.title)}</h1>`
    : `<div class="skel-box skel-h1"></div>`;
  return `<div class="detail-stage" aria-busy="true"><div class="movie-detail"><div class="detail-side">${poster}</div><div>${heading}<div class="skel-meta-row"><span class="skel-box skel-pill"></span><span class="skel-box skel-pill is-short"></span></div><div class="skel-lines"><div class="skel-box skel-line"></div><div class="skel-box skel-line"></div><div class="skel-box skel-line is-mid"></div><div class="skel-box skel-line is-short"></div></div><div class="skel-cast-strip">${Array.from({length:6},()=>`<div class="skel-cast-item"><div class="skel-box skel-avatar-lg"></div><div class="skel-box skel-line is-short"></div></div>`).join('')}</div></div></div></div>`;
}
function webPosterGridSkeletonHtml(n=10){
  return Array.from({length:n},()=>`<div class="skel-box skel-poster-card"></div>`).join('');
}
function webPersonSkeletonHtml(preview){
  const photo=preview?.poster
    ? `<img class="skel-person-photo-real" src="${e(preview.poster)}" alt="${e(preview.title || '')}">`
    : `<div class="skel-box skel-person-photo"></div>`;
  const heading=preview?.title
    ? `<h1>${e(preview.title)}</h1>`
    : `<div class="skel-box skel-h1 is-short"></div>`;
  return `<div class="skel-shell" aria-busy="true"><section class="person-profile">${photo}<div class="skel-person-info">${heading}<div class="skel-lines"><div class="skel-box skel-line"></div><div class="skel-box skel-line is-mid"></div></div></div></section><div class="movie-grid">${webPosterGridSkeletonHtml(10)}</div></div>`;
}

async function moviePage(id,view,preview=null){
  $('#movie-dialog').close();$('#movie-content').replaceChildren();state.detail=null;
  $('#main').innerHTML=`<section class="movie-page"><a class="text-link movie-back" href="/" data-route>← ${t('backHome')}</a><div id="movie-page-content">${webMovieSkeletonHtml(preview)}</div></section>`;
  await movie(id,null,{container:$('#movie-page-content'),modal:false,view,preview});
  if(view===state.view && state.detail?.id===id)document.title=displayMovieTitle(state.detail.movie,'TMDB #'+id,{mode:state.titleMode})+' · MyMovieList';
}

async function discover(view){
  const genrePills=`<div class="discover-genre-bar" role="group" aria-label="Genres">`+
    `<button type="button" class="discover-genre-chip ${state.discoverGenre===0?'selected':''}" data-discover-genre="0">${e(t('allGenres'))}</button>`+
    DISCOVER_GENRE_IDS.map(gid=>`<button type="button" class="discover-genre-chip ${state.discoverGenre===gid?'selected':''}" data-discover-genre="${gid}">${e(genreLabel(gid,state.lang))}</button>`).join('')+
  `</div>`;
  $('#main').innerHTML=`<div class="page-head discover-hero-glass"><div class="eyebrow"><span class="dot"></span>${t('discover')}</div><h1>${t('discoverTitle')}</h1><p>${t('discoverp')}</p><div class="toolbar discover-toolbar"><form id="search-form" class="search-box"><input name="query" placeholder="${t('search')}" aria-label="${t('search')}" value="${e(state.query)}" maxlength="200"><button aria-label="${t('searchButton')}">⌕</button></form><div class="tabs">${['trending','topRated','classics'].map(k=>`<button class="tab ${state.discover===k && !state.discoverGenre?'selected':''}" data-discover="${k}">${t(k==='trending'?'trendingTab':k)}</button>`).join('')}</div><button type="button" class="button secondary small archive-wall-trigger" data-action="archive-wall">🗂 ${e(t('archiveWallOpenBtn'))}</button><label class="check-row discover-hide-toggle"><input type="checkbox" id="discover-hide-saved" ${state.hideLibraryDiscover?'checked':''}><span>${e(t('hideInLibrary'))}</span></label></div>${genrePills}</div>${titleModeBannerMarkup()}<div class="movie-grid cinema-poster-wall ${state.hideLibraryDiscover?'hide-saved-cards':''}" id="discover-grid">${webPosterGridSkeletonHtml(10)}</div><div class="load-more"><button class="button secondary" id="load-more">${t('loadMore')}</button></div>`;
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
    ? `<div class="empty"><h2>${t('emptyLibrary')}</h2><p>${e(t('emptyLibraryStarterP'))}</p><div class="actions center-actions"><button type="button" class="button" data-action="archive-wall">🗂 ${e(t('archiveWallOpenBtn'))}</button><a class="button secondary" href="/starter" data-route>✦ ${e(t('emptyLibraryStarterBtn'))}</a><a class="button secondary" href="/discover" data-route>${t('browse')} →</a><button class="button secondary" data-action="external-import">${t('importExternal')}</button></div></div>`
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
  const lm=LOCALE_META[state.lang] || LOCALE_META.en;
  const titleModePill=state.lang!=='en'
    ? `<button type="button" class="title-mode-pill" data-toggle-title-mode title="${e(t('titleModeSettingsP'))}"><span class="title-mode-pill-k">${e(t('titleModePillLabel'))}:</span><strong>${e(state.titleMode==='original'?'The Godfather':lm.godfather)}</strong></button>`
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
      `<button class="kpi-chip kpi-bento is-watched ${state.filter==='watched'?'active':''}" data-filter="watched" aria-pressed="${state.filter==='watched'}" title="${e(state.filter==='watched'?t('clearFilterAllFilms'):t('statsWatched'))}"><span class="kpi-bento-head"><span>${e(t('statsWatched'))}</span><i class="kpi-bento-ico">✓</i></span><strong>${watchedCount}</strong><progress class="kpi-meter" value="${watchedPct}" max="100"></progress></button>`+
      `<button class="kpi-chip kpi-bento is-watchlist ${state.filter==='watchlist'?'active':''}" data-filter="watchlist" aria-pressed="${state.filter==='watchlist'}" title="${e(state.filter==='watchlist'?t('clearFilterAllFilms'):t('statsWatchlist'))}"><span class="kpi-bento-head"><span>${e(t('statsWatchlist'))}</span><i class="kpi-bento-ico">◷</i></span><strong>${watchlistCount}</strong><progress class="kpi-meter" value="${watchPct}" max="100"></progress></button>`+
      `<button class="kpi-chip kpi-bento is-fav ${state.filter==='favorites'?'active':''}" data-filter="favorites" aria-pressed="${state.filter==='favorites'}" title="${e(state.filter==='favorites'?t('clearFilterAllFilms'):t('statsFavorites'))}"><span class="kpi-bento-head"><span>${e(t('statsFavorites'))}</span><i class="kpi-bento-ico">♡</i></span><strong>${favCount}</strong><progress class="kpi-meter" value="${favPct}" max="100"></progress></button>`+
      `<a class="kpi-chip kpi-bento is-avg" href="/stats" data-route><span class="kpi-bento-head"><span>${e(t('statsAvgRating'))}</span><i class="kpi-bento-ico">★</i></span><strong class="gold-text">${avgRating==='—'?'—':avgRating+'/10'}</strong><progress class="kpi-meter" value="${avgPct}" max="100"></progress></a>`+
    `</div>` : '')+
    `<div class="toolbar library-toolbar">`+
      (state.filter!=='all' ? `<button type="button" class="active-status-chip" data-filter="all" title="${e(t('clearFilterChipTitle'))}"><span>${e(t(state.filter))}</span><span class="active-status-chip-x" aria-hidden="true">×</span></button>` : '')+
      `<div class="library-controls">`+
        `<div class="search-box library-search-box"><input id="library-search" type="search" placeholder="${e(t('librarySearch'))}" aria-label="${e(t('librarySearch'))}" value="${e(state.libraryQuery)}" maxlength="120"></div>`+
        `<select id="library-sort" class="library-sort" aria-label="${e(t('librarySort'))}">${LIBRARY_SORTS.map(s=>`<option value="${s}" ${state.librarySort===s?'selected':''}>${e(t('sort_'+s))}</option>`).join('')}</select>`+
      `</div>`+
      viewSwitcher+
      titleModePill+
      (isSample ? '' : `<div class="actions library-io-actions"><button type="button" class="quiet accent-link" data-action="archive-wall">🗂 ${e(t('archiveWallOpenBtn'))}</button><button class="quiet accent-link" data-action="external-import">${t('importExternal')}</button><button class="quiet" data-action="export">${t('export')} ↗</button><label class="quiet import-label">${t('import')}<input type="file" id="import-file" accept="application/json,.json" hidden></label></div>`)+
    `</div>`+
    `<div id="web-shelf-bar-wrap">${customShelfBarMarkup(grid.customShelves,isSample)}</div>`+
    `<div id="library-results">${grid.cards ? `<div class="movie-grid view-${state.libraryView}" id="library-grid">${grid.cards}</div><div class="load-more" id="library-more">${libraryMoreMarkup(grid)}</div>` : emptyBlock}</div><div class="section"></div>`;
  initWebShelfScrollHints();
  cinemaUx?.layoutShelfRows?.($('#library-grid'),shelfLayoutOpts(grid.customShelves));
  hydrate(work,view,grid.items);
}

function initWebShelfScrollHints(){
  const bar=document.querySelector('#web-shelf-bar-wrap .custom-shelf-bar');
  if(!bar)return;
  const active=bar.querySelector('.custom-shelf-pill.is-active');
  if(active && bar.scrollWidth>bar.clientWidth)active.scrollIntoView({block:'nearest',inline:'nearest'});
  if(!CSS.supports('animation-timeline','scroll()') && bar.dataset.scrollHintBound!=='1'){
    bar.dataset.scrollHintBound='1';
    const first=bar.firstElementChild,last=bar.lastElementChild;
    if(first && last && first!==last && typeof IntersectionObserver==='function'){
      const obs=new IntersectionObserver(entries=>{
        for(const {target,intersectionRatio} of entries){
          bar.classList.toggle(target===first?'more-start':'more-end',intersectionRatio<1);
        }
      },{root:bar,threshold:1,rootMargin:'1px'});
      obs.observe(first);obs.observe(last);
    }
  }
}

async function refreshLibraryResults(){
  const container=$('#library-results');
  if(!container || location.pathname!=='/library')return;
  const view=state.view,owner=state.owner;
  const {work,isSample}=resolveLibraryWorkspace(await store.read(owner));
  const activeCount=Object.values(work.entries).filter(x=>!x.data.deleted_at).length;
  const grid=await gridLibrary(work);
  if(view!==state.view || owner!==state.owner || location.pathname!=='/library')return;
  const barWrap=$('#web-shelf-bar-wrap');
  if(barWrap){barWrap.innerHTML=customShelfBarMarkup(grid.customShelves,isSample);initWebShelfScrollHints();}
  if(grid.cards){
    container.innerHTML=`<div class="movie-grid view-${state.libraryView}" id="library-grid">${grid.cards}</div><div class="load-more" id="library-more">${libraryMoreMarkup(grid)}</div>`;
    cinemaUx?.layoutShelfRows?.($('#library-grid'),shelfLayoutOpts(grid.customShelves));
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
  const uiLang=state.lang;
  const needOriginalArt=uiLang!=='en' && state.titleMode==='original';
  const keys=targets.flatMap(entry=>{const id=Number(entry.key.split(':')[1]);return needOriginalArt ? [uiLang+':'+id,'en:'+id] : [uiLang+':'+id];});
  const cached=await store.metadataBatch(keys);
  const missing=targets.filter(entry=>{
    const id=Number(entry.key.split(':')[1]);
    const primary=cached[uiLang+':'+id];
    if(!primary?.credits)return true;
    if(needOriginalArt && String(primary.original_language || '').toLowerCase()!==uiLang && !cached['en:'+id]?.poster_path)return true;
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
  const customShelves=await loadCustomShelves(state.owner);
  const socialStats=await loadSocialBadgeStats(state.owner);
  const profileAchievements=computeAchievements(active,pickMeta,null,{lang:state.lang,customShelvesCount:customShelves.length,socialStats});
  const profileShowcaseBadges=resolveShowcaseBadges(profileAchievements,await loadShowcaseBadges(state.owner));
  const profileBadgesHtml=renderProfileBadgesStrip(profileShowcaseBadges,profileAchievements,{e,t});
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
  const lm=LOCALE_META[state.lang] || LOCALE_META.en;
  const titleModeSettings=`<section class="settings-panel"><h2>${e(t('titleModeSettingsTitle'))}</h2><p>${e(t('titleModeSettingsP'))}</p><div class="title-mode-grid"><button type="button" class="title-mode-choice ${state.titleMode==='original'?'is-active':''}" data-title-mode="original"><span class="title-mode-badge">${e(t('titleModeOrigBadge'))}</span><div class="title-mode-preview" aria-hidden="true"><span>The Godfather</span><span>${e(lm.nativeClassic)}</span></div><strong>${e(t('titleModeOrigTitle'))}</strong><small>${e(t('titleModeOrigDesc'))}</small></button><button type="button" class="title-mode-choice ${state.titleMode==='localized'?'is-active':''}" data-title-mode="localized"><span class="title-mode-badge">${e(t('titleModeLocBadge'))}</span><div class="title-mode-preview" aria-hidden="true"><span>${e(lm.godfather)}</span><span>${e(lm.nativeClassic)}</span></div><strong>${e(t('titleModeLocTitle'))}</strong><small>${e(t('titleModeLocDesc'))}</small></button></div></section>`;
  const frozenBanner=state.user?.deletion?.scheduled
    ? `<section class="settings-panel delete-status-card is-recovery" role="status"><p class="eyebrow">${e(t('deleteFrozenEyebrow'))}</p><h2>${e(t('deleteScheduledTitle'))}</h2><p>${e(t('deleteScheduledBody').replace('{days}',String(state.user.deletion.days_remaining || 0)).replace('{date}',formatDeletionDate(state.user.deletion.scheduled_for)))}</p><div class="actions"><button type="button" class="button small" data-action="cancel-account-deletion">${e(t('deleteCancelBtn'))}</button></div></section>`
    : '';
  const deletePanel=`<section class="settings-panel delete-danger-panel"><h2>${e(t('deleteAccountTitle'))}</h2><p>${e(t('deleteAccountSettingsP'))}</p><div class="actions"><a class="button secondary small is-danger-outline" href="/delete-account" data-route>${e(t('deleteAccountTitle'))} →</a></div></section>`;
  $('#main').innerHTML=`${frozenBanner}<div class="profile-header"><img class="medallion-avatar" src="/assets/avatars/${e(p.avatar_id)}.svg" alt=""><div><h1 class="profile-name-row"><span>${e(p.display_name || state.user.username || t('yourProfile'))}</span>${flagHtml(p.country_code,'lg',state.lang)}</h1><div class="handle">${state.user.username?'@'+e(state.user.username):''}</div><div class="profile-follow-row"><button type="button" class="profile-follow-stat" data-web-hero-follow="followers"><strong data-web-hero-fc-ers>0</strong><span data-web-hero-fl-ers>${e(t('followCountFollowers'))}</span></button><button type="button" class="profile-follow-stat" data-web-hero-follow="following"><strong data-web-hero-fc-ing>0</strong><span data-web-hero-fl-ing>${e(t('followCountFollowing'))}</span></button></div>${p.bio?`<p class="profile-bio-text">${e(p.bio)}</p>`:''}</div><button class="button secondary small" data-action="edit-profile">${t('editProfile')}</button></div><div class="stat-row">${[[active.length,'all'],[active.filter(e=>e.data.status==='Watched').length,'watched'],[active.filter(e=>e.data.favorite).length,'favorites']].map(([n,k])=>`<div class="stat"><strong>${n}</strong><span>${t(k)}</span></div>`).join('')}</div>${profileBadgesHtml}<div class="status-line"><span class="dot"></span><span id="sync-label">${syncLabel(work)}</span></div><section class="settings-panel"><h2>${e(t('profileFollowsTitle'))}</h2><p>${e(t('profileFollowsP'))}</p><div id="profile-follows-mount"></div><div id="profile-dm-policy-mount"></div></section><section class="settings-panel"><h2>${t('favoritePeople')}</h2><p>${t('peoplePrivate')}</p><div class="actions"><a class="button secondary small" href="/people" data-route>♡ ${t('viewPeople')} →</a><a class="button secondary small" href="/stats" data-route>◔ ${t('stats')} →</a></div></section><section class="settings-panel"><h2>${t('showcase')}</h2><p>${t('showcaseP')}</p>${share?.owner_settings || draft.tmdb_ids.length || state.timed ? `${podiumRow}<div class="showcase-picks">${picks.join('')}</div><label class="check-row"><input type="checkbox" id="share-public" ${share?.is_public?'checked':''}>${t('publicShowcase')}</label><label class="check-row"><input type="checkbox" id="share-ratings" ${draft.show_ratings?'checked':''}>${t('shareRatings')}</label><label class="check-row"><input type="checkbox" id="share-stats" ${draft.show_stats?'checked':''}>${t('shareStats')}</label><label class="check-row"><input type="checkbox" id="share-people" ${draft.show_people?'checked':''}>${t('sharePeople')}</label><label class="check-row"><input type="checkbox" id="share-studios" ${draft.show_studios?'checked':''}>${t('shareStudios')}</label>${visMatrix}<div class="actions"><button class="button small" data-action="save-showcase">${t('saveShowcase')}</button>${state.user.username?`<a class="quiet" href="/u/${e(state.user.username)}" target="_blank" rel="noopener">${t('viewShowcase')}</a>`:''}</div>` : `<p>${t('showcaseApp')}</p>${state.user.username?`<a class="text-link" href="/u/${e(state.user.username)}" target="_blank" rel="noopener">${t('viewShowcase')}</a>`:''}`}<p class="form-hint">${t('privateNotice')}</p></section>${titleModeSettings}<section class="settings-panel"><h2>${e(t('blockedUsersTitle'))}</h2><p>${e(t('blockedUsersP'))}</p><div id="blocked-users-mount"></div></section><section class="settings-panel"><h2>${t('backupTitle')}</h2><p>${t('backupP')}</p><div class="actions"><button class="button small" data-action="external-import">${t('importExternal')}</button><button class="button secondary small" data-action="export">${t('export')}</button><label class="button secondary small import-label">${t('import')}<input type="file" id="import-file" accept="application/json,.json" hidden></label></div><div class="actions"><button class="quiet red" data-action="copy-guest">${t('guestCopy')}</button></div><p class="form-hint">${t('copyP')}</p><label class="check-row"><input type="checkbox" id="sync-enabled" ${work.enabled?'checked':''}>${t('enableSync')}</label></section>${conflicts.length?`<section class="settings-panel"><h2>${t('conflicts')}</h2><p>${t('conflictsP')}</p>${conflicts.map(c=>`<div class="conflict"><div class="conflict-cols"><div><strong>${t('localVersion')}</strong><pre>${personalSummary(c.data)}</pre><button class="button secondary small" data-resolve="local" data-key="${e(c.key)}" data-revision="${c.conflict.revision}">${t('keepLocal')}</button></div><div><strong>${t('cloudVersion')}</strong><pre>${personalSummary(c.conflict.remote)}</pre><button class="button secondary small" data-resolve="remote" data-key="${e(c.key)}" data-revision="${c.conflict.revision}">${t('keepRemote')}</button></div></div></div>`).join('')}<p>${t('historyNotice')}</p></section>`:''}${deletePanel}<div class="actions"><button class="quiet red" data-action="signout">${t('signout')}</button></div><div class="section"></div>`;
  followsUi.mountProfileFollows($('#profile-follows-mount'));
  messagesUi.mountDmPolicyPicker($('#profile-dm-policy-mount'));
  reviewsUi.mountBlockedUsers($('#blocked-users-mount'));
}

function formatDeletionDate(isoStr){
  if(!isoStr)return '';
  try{
    const d=new Date(isoStr);
    if(Number.isNaN(d.getTime()))return String(isoStr).slice(0,10);
    return new Intl.DateTimeFormat(intlLocale(state.lang),{dateStyle:'long'}).format(d);
  }catch{return String(isoStr).slice(0,10);}
}

async function deleteAccountPage(view){
  let deletion=state.user?.deletion || {scheduled:false,requested_at:null,scheduled_for:null,days_remaining:0};
  if(state.user && navigator.onLine){
    try{
      const fresh=await api('account/deletion-status');
      if(fresh && typeof fresh.scheduled==='boolean'){
        deletion=fresh;
        state.user.deletion=fresh;
      }
    }catch{}
  }
  if(view!==state.view)return;
  const justFrozenHtml=state.justFrozenUntil
    ? `<section class="settings-panel delete-status-card is-frozen" role="status"><h2>${e(t('deleteFrozenDoneTitle'))}</h2><p>${e(t('deleteFrozenDoneBody').replace('{date}',formatDeletionDate(state.justFrozenUntil)))}</p><p class="form-hint">${e(t('deleteFrozenDoneHint'))}</p></section>`
    : '';
  let mainCard='';
  if(state.user){
    if(deletion?.scheduled){
      mainCard=`<section class="settings-panel delete-status-card is-recovery">`+
        `<p class="eyebrow">${e(t('deleteFrozenEyebrow'))}</p>`+
        `<h2>${e(t('deleteScheduledTitle'))}</h2>`+
        `<p>${e(t('deleteScheduledBody').replace('{days}',String(deletion.days_remaining || 0)).replace('{date}',formatDeletionDate(deletion.scheduled_for)))}</p>`+
        `<div class="actions"><button type="button" class="button small" data-action="cancel-account-deletion">${e(t('deleteCancelBtn'))}</button></div>`+
      `</section>`;
    }else{
      mainCard=`<section class="settings-panel delete-danger-panel">`+
        `<h2>${e(t('deleteSelfTitle'))}</h2>`+
        `<p class="form-hint">${e(t('deleteSignedInAs'))} <strong>${e(state.user.email || '')}</strong>${state.user.username ? ` (<code>@${e(state.user.username)}</code>)` : ''}</p>`+
        `<ul class="delete-steps-list">`+
          `<li><strong>${e(t('deleteStep1Label'))}</strong> ${e(t('deleteStep1Body'))}</li>`+
          `<li><strong>${e(t('deleteStep2Label'))}</strong> ${e(t('deleteStep2Body'))}</li>`+
          `<li><strong>${e(t('deleteStep3Label'))}</strong> ${e(t('deleteStep3Body'))}</li>`+
        `</ul>`+
        `<form id="delete-account-form" class="delete-account-form">`+
          `<label class="field">${e(t('deleteReasonLabel'))}<input type="text" name="reason" maxlength="200" placeholder="${e(t('deleteReasonPh'))}"></label>`+
          `<label class="check-row delete-confirm-check"><input type="checkbox" name="confirm" value="1" required><span>${e(t('deleteConfirmCheck'))}</span></label>`+
          `<div class="form-error" id="delete-account-error" role="alert"></div>`+
          `<div class="actions"><button type="submit" class="button small is-danger-btn">${e(t('deleteSubmitBtn'))}</button><a class="button secondary small" href="/profile" data-route>${e(t('cancel'))}</a></div>`+
        `</form>`+
      `</section>`;
    }
  }else{
    mainCard=`<section class="settings-panel">`+
      `<h2>${e(t('deleteSignInTitle'))}</h2>`+
      `<p>${e(t('deleteSignInBody'))}</p>`+
      `<div class="actions"><button type="button" class="button small" data-auth="signin">${e(t('signin'))} →</button></div>`+
    `</section>`;
  }
  const manualCard=`<section class="settings-panel delete-manual-panel">`+
    `<h2>${e(t('deleteManualTitle'))}</h2>`+
    `<p>${e(t('deleteManualBody'))}</p>`+
    `<div class="actions"><a class="button secondary small" href="mailto:studioakcan@gmail.com?subject=MyMovieList%20Account%20Deletion">✉ studioakcan@gmail.com</a></div>`+
    `<p class="form-hint">${e(t('deleteManualHint'))}</p>`+
  `</section>`;
  $('#main').innerHTML=`<div class="delete-account-shell">`+
    `<section class="page-head"><div class="eyebrow"><span class="dot"></span><span>${e(t('deletePageEyebrow'))}</span></div><h1>${e(t('deletePageHeading'))}</h1><p>${e(t('deletePageIntro'))}</p></section>`+
    justFrozenHtml+mainCard+manualCard+
  `</div>`;
}

async function render(preview=null){
  const view=++state.view;const personRoute=/^\/person\/([1-9]\d{0,9})\/?$/.exec(location.pathname);const filmRoute=/^\/movie\/([1-9]\d{0,9})\/?$/.exec(location.pathname);const dmRoute=/^\/messages(?:\/([A-Za-z][A-Za-z0-9_]{2,23}))?\/?$/.exec(location.pathname);
  const isStarter=location.pathname==='/starter';
  document.body.classList.toggle('is-starter-page',isStarter);
  if(!dmRoute)messagesUi?.stopPolling();
  if(location.pathname!=='/library' && location.pathname!=='/stats' && !filmRoute)setPageBackdrop(null);
  header();document.title=(isStarter?t('starterPageTitle'):location.pathname==='/delete-account'?t('deleteAccountTitle'):location.pathname==='/library'?t('library'):location.pathname==='/stats'?t('stats'):location.pathname==='/profile'?t('profile'):location.pathname==='/discover'?t('discover'):location.pathname==='/people'?t('favoritePeople'):location.pathname==='/recommendations'?t('forYou'):location.pathname==='/social'?t('social'):location.pathname==='/feed'?t('socialFeed'):dmRoute?t('dmTitle'):'MyMovieList')+' · MyShelf';
  try{if(isStarter)await starterUi.renderStarter(view);else if(location.pathname==='/delete-account')await deleteAccountPage(view);else if(location.pathname==='/discover')await discover(view);else if(location.pathname==='/library')await library(view);else if(location.pathname==='/stats')await statsPage(view);else if(location.pathname==='/profile' || location.pathname==='/account')await profilePage(view);else if(location.pathname==='/feed')await community.feed(view);else if(dmRoute)await messagesUi.renderMessagesPage(view,dmRoute[1] || '');else if(personRoute)await personPage(Number(personRoute[1]),view,preview);else if(location.pathname==='/people')await favoritePeople(view);else if(location.pathname==='/recommendations')await community.recommendations(view);else if(location.pathname==='/social')await community.social(view);else if(filmRoute)await moviePage(Number(filmRoute[1]),view,preview);else await home(view);}catch(err){if(view===state.view)$('#main').innerHTML=`<div class="empty"><h2>MyMovieList</h2><p>${e(errorText(err))}</p><a class="button" href="/" data-route>${t('browse')}</a></div>`;}
}
function navigate(path,preview=null){
  history.pushState({},'',path);
  window.scrollTo(0,0);
  withTransition(()=>render(preview));
}
function avatars(selected){return `<div class="avatar-grid">${avatarIds.map(id=>`<button type="button" class="avatar-option ${id===selected?'selected':''}" data-avatar="${id}" aria-label="${e(id.replace('cat-',''))}" aria-pressed="${id===selected}"><img class="medallion-avatar" src="/assets/avatars/${id}.svg" alt=""></button>`).join('')}</div>`;}
function field(label,name,type='text',value='',attrs=''){return `<label class="field">${t(label)}<input name="${name}" type="${type}" value="${e(value)}" required ${attrs}></label>`;}
function auth(flow,step='email'){state.auth={flow,step,email:'',avatar:'cat-luna',country:detectCountryCode()};authRender();$('#auth-dialog').showModal();}
function authRender(){
  const a=state.auth;let title,description,fields,submit;
  const copyDiagram=a.flow==='signup' ? `<div class="vault-copy-diagram" aria-hidden="true"><div class="vault-node"><strong>${e(t('vaultThisDevice'))}</strong><span>IndexedDB v2</span></div><div class="vault-arrow"><span>${e(t('vaultSafeCopy'))}</span><svg viewBox="0 0 64 16" width="48" height="12" fill="none"><path d="M2 8h56M51 3l7 5-7 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></div><div class="vault-node is-cloud"><strong>${e(t('vaultPrivateCloud'))}</strong><span>Supabase Sync</span></div></div>` : '';
  const termsLinkHtml=`<a href="/terms" target="_blank" rel="noopener">${e(t('termsLink'))}</a>`;
  const privacyLinkHtml=`<a href="/privacy" target="_blank" rel="noopener">${e(t('privacyPolicyLink'))}</a>`;
  const termsCheck=a.flow==='signup' && a.step==='email'
    ? `<label class="check-row auth-terms-check"><input type="checkbox" name="accept_terms" value="1" required><span>${t('authAcceptTerms').replace('{terms}',termsLinkHtml).replace('{privacy}',privacyLinkHtml)}</span></label>`
    : '';
  if(a.flow==='signin'){title='loginTitle';description='loginp';fields=field('email','email','email',a.email,'autocomplete="email" maxlength="254"')+field('password','password','password','','autocomplete="current-password" minlength="8" maxlength="512"');submit='signin';}
  else if(a.step==='email'){title=a.flow==='signup'?'signupTitle':'recoveryTitle';description=a.flow==='signup'?'signupP':'recoveryP';fields=field('email','email','email',a.email,'autocomplete="email" maxlength="254"')+(a.flow==='signup'?termsCheck+copyDiagram+`<p class="form-hint">${t('signupDisclosure')}</p>`:'');submit='sendCode';}
  else if(a.step==='code'){title='verifyTitle';description='verifyP';fields=`<p class="form-hint">${e(a.email)}</p>`+field('code','code','text','','inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" maxlength="10"');submit='verify';}
  else if(a.step==='username'){title='usernameTitle';description='usernameP';fields=field('username','username','text','','autocomplete="username" autocapitalize="none" spellcheck="false" pattern="[A-Za-z](?!.*__)[A-Za-z0-9_]{1,22}[A-Za-z0-9]" minlength="3" maxlength="24"')+`<p class="form-hint">${t('usernameHint')}</p>`;submit='continue';}
  else{title=a.flow==='signup'?'passwordTitle':'resetTitle';description=a.flow==='signup'?'passwordP':'resetP';fields=field('newPassword','password','password','','autocomplete="new-password" minlength="8" maxlength="512"')+field('confirmPassword','confirm','password','','autocomplete="new-password" minlength="8" maxlength="512"')+(a.flow==='signup'?field('displayName','display_name','text','','maxlength="40" autocomplete="nickname"')+countryFieldHtml(a.country,state.lang,{label:t('countryFieldLabel'),noneLabel:t('countryFieldNone'),hint:t('countryHintSignup')})+`<p class="subheading">${t('avatar')}</p>`+avatars(a.avatar)+copyDiagram:'');submit=a.flow==='signup'?'createAccount':'updatePassword';}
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
      await api('auth/signin',{email:fd.get('email'),password:fd.get('password')});markWebStarterSeen();await session();$('#auth-dialog').close();retryAt=0;queueSync();if(location.pathname==='/delete-account')await render();else navigate('/library');scheduleWebPrewarm();
    }else if(a.step==='email'){
      if(a.flow==='signup' && !fd.get('accept_terms'))throw Error('termsRequired');
      a.email=fd.get('email');await api('auth/begin-'+(a.flow==='signup'?'signup':'recovery'),{email:a.email});a.step='code';authRender();
    }else if(a.step==='code'){
      const r=await api('auth/verify',{email:a.email,code:fd.get('code'),flow:a.flow});
      if(r.existing){a.flow='signin';a.step='email';authRender();$('#auth-error').textContent=t('existingAccount');}
      else{if(a.flow==='signup' && r.user_id)await store.pref('pending-guest-adoption',r.user_id);a.step=a.flow==='signup'?'username':'password';authRender();}
    }else if(a.step==='username'){
      const cleanU=normalizeUsername(String(fd.get('username') || ''),{writing:true});
      if(!cleanU)throw Error('invalid_username');
      const r=await api('auth/claim-username',{username:cleanU});if(r.status==='taken')throw Error('usernameTaken');if(r.status==='locked' && r.username!==cleanU)throw Error('usernameLocked');a.step='password';authRender();
    }else{
      if(fd.get('password')!==fd.get('confirm'))throw Error('passwordMismatch');
      if(a.flow==='signup'){
        if(!nameAllowed(fd.get('display_name') || ''))throw Error('invalid_fields');
        await api('auth/complete-signup',{password:fd.get('password'),profile:{display_name:fd.get('display_name') || '',avatar_id:a.avatar,country_code:String(fd.get('country_code') || '').trim().toUpperCase()}});markWebStarterSeen();await session();$('#auth-dialog').close();retryAt=0;queueSync();reviewsUi.markFirstPostPending(state.owner);const newWork=await store.read(state.owner);const newCount=Object.values(newWork?.entries || {}).filter(x=>x?.data && !x.data.deleted_at).length;if(newCount===0){navigate('/starter');}else{navigate('/feed');}
      }else{await api('auth/reset-password',{password:fd.get('password')});a.flow='signin';a.step='email';authRender();$('#auth-error').textContent=t('passwordUpdated');}
    }
  }catch(err){$('#auth-error').textContent=errorText(err);}finally{if(button.isConnected)button.disabled=false;}
}

async function movie(id,key=null,{container=$('#movie-content'),modal=true,view,preview=null}={}){
  const owner=state.owner;key ||= 'tmdb:'+id;
  if(modal && !key.startsWith('custom:')){
    container.innerHTML=webMovieSkeletonHtml(preview);
    if(!$('#movie-dialog').open)$('#movie-dialog').showModal();
  }
  const work=await store.read(owner);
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
  const datePlaceholder=t('dateChoosePh');
  const dateDisplay=d?.watched_date ? formatCinemaDateHuman(d.watched_date) : datePlaceholder;
  const dateFieldHtml=`<div class="field"><span class="field-label">${t('watchedDate')}</span><div class="cinema-date-field" data-cinema-date-field><input type="hidden" name="watched_date" value="${e(d?.watched_date || '')}" data-cinema-date-input><button type="button" class="cinema-date-trigger ${d?.watched_date?'has-value':''}" data-cinema-date-open aria-haspopup="dialog" aria-controls="cinema-date-dialog"><span class="cinema-date-ico" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 9.5h18"/></svg></span><span class="cinema-date-text" data-cinema-date-label data-placeholder="${e(datePlaceholder)}">${e(dateDisplay)}</span><span class="cinema-date-caret" aria-hidden="true">▾</span></button><button type="button" class="cinema-date-clear-btn" data-cinema-date-clear aria-label="${e(t('dateClearAria'))}" ${d?.watched_date?'':'hidden'}>×</button></div></div>`;
  const ticketVault=d ? `<div class="ticket-vault"><div class="ticket-vault-head"><span class="ticket-serial">🎟 ${e(t('ticketSerial'))} · #MML-${serialId}</span><span class="ticket-stamp">${e(d.watched_date || 'VAULT')}</span></div><form id="detail-form" class="detail-form"><div class="field"><span class="field-label">${t('quickRate')}</span>${quickRatings}</div><div class="detail-row"><label class="field">${t('status')}<select name="status"><option value="Watchlist" ${d.status==='Watchlist'?'selected':''}>${t('watchlist')}</option><option value="Watched" ${d.status==='Watched'?'selected':''}>${t('watched')}</option></select></label><label class="field">${t('rating')}<select name="rating"><option value="">${t('unrated')}</option>${Array.from({length:10},(_,i)=>`<option value="${i+1}" ${d.rating===i+1?'selected':''}>${i+1}/10</option>`).join('')}</select></label></div>${dateFieldHtml}<label class="field">${t('note')}<textarea class="ticket-textarea" name="note" maxlength="20000" placeholder="${t('notePlaceholder')}">${e(d.note || '')}</textarea></label><label class="check-row"><input type="checkbox" name="favorite" ${d.favorite?'checked':''}>${t('favorite')}</label><div class="actions"><button class="button small" type="submit">${t('save')}</button><button type="button" class="quiet" data-action="remove">${t('remove')}</button><span class="autosave-indicator" id="web-note-autosave" role="status" aria-live="polite"></span></div><p class="ticket-seal-note">🔒 ${e(t(sealKey))}</p></form></div>` : '';
  const modalBackdrop=(modal && backdrop) ? `<div class="detail-backdrop"><img src="${backdrop}" alt="" loading="eager"></div>` : '';
  const bodyGrid=(!modal && d)
    ? `<div class="detail-dual-grid"><div class="detail-vault-col">${ticketVault}</div><div class="detail-synopsis-col"><h2 class="subheading">${t('filmDetails')}</h2><p class="overview">${e(m.overview || t('noOverview'))}</p></div></div>`
    : `<p class="overview">${e(m.overview || t('noOverview'))}</p>${ticketVault}`;
  const movieTitle=displayMovieTitle(m,'TMDB #'+id,{mode:state.titleMode});
  container.innerHTML=`<div class="detail-stage ${modalBackdrop?'has-backdrop':''} ${!modal && backdrop?'is-fullpage-glass':''}">${modalBackdrop}<div class="movie-detail"><div class="detail-side">${image(m.poster_path)?`<img class="detail-poster" src="${image(m.poster_path,'w500')}" alt="${e(movieTitle)}">`:`<div class="detail-poster poster-fallback">${e(movieTitle)}</div>`}${!d?`<button class="button" data-add="${Number(id)}">${t('add')} +</button>`:''}</div><div><h1 id="movie-title">${e(movieTitle)}</h1><div class="detail-meta"><span>${e(m.release_date?.slice(0,4) || '')}</span>${m.runtime?`<span>${m.runtime} ${t('minutes')}</span>`:''}${m.vote_average?`<span class="card-rating">★ ${Number(m.vote_average).toFixed(1)}</span>`:''}</div><div class="genre-tags">${(m.genres || []).map(g=>`<span class="genre-tag">${e(g.name)}</span>`).join('')}</div>${bodyGrid}${directors.length?`<h2 class="subheading">${t('director')}</h2><div class="people-row">${directors.map(p=>personCard(p,'director',work)).join('')}</div>`:''}${people.length?`<h2 class="subheading">${t('cast')}</h2><div class="people-row">${people.map(p=>personCard(p,'actor',work)).join('')}</div>`:''}</div></div>${Number.isSafeInteger(m.id)?`<div class="movie-reviews-mount" data-movie-reviews="${m.id}"></div>`:''}</div>`;
  cinemaUx?.setAmbientSeed(movieTitle);
  await Promise.all([...people,...directors].filter(p=>Number.isSafeInteger(p.id)).map(p=>store.cacheMetadata('person:'+p.id,{id:p.id,name:p.name,profile_path:p.profile_path})));
  if(modal && !$('#movie-dialog').open)$('#movie-dialog').showModal();
  if(Number.isSafeInteger(m.id)){
    const revEl=container.querySelector('[data-movie-reviews]');
    if(revEl)reviewsUi.mountMovieReviews(revEl,m.id,{initialRating:d?.rating ?? null,view});
  }
}

function editProfile(){
  const dialog=$('#profile-dialog');
  dialog.dataset.locked='';
  const closeBtn=dialog.querySelector('.dialog-close');
  if(closeBtn)closeBtn.hidden=false;
  const p=state.user.profile;state.profileAvatar=p.avatar_id;
  const bioVal=p.bio || '';
  const bioLabel=t('profileBioLabel');
  const bioPh=t('profileBioPlaceholder');
  const bioHint=t('profileBioHint');
  $('#profile-content').innerHTML=`<div class="auth-body"><h1 id="profile-title">${t('editProfile')}</h1><p>${t('fixedUsername')}</p><div class="handle">@${e(state.user.username || '')}</div><form id="profile-form">${field('displayName','display_name','text',p.display_name,'maxlength="40" autocomplete="nickname"')}<label class="field"><span class="profile-bio-label-row"><span>${e(bioLabel)}</span><span class="profile-bio-counter" data-bio-counter>${[...bioVal].length} / 160</span></span><textarea name="bio" class="profile-bio-input" maxlength="160" rows="2" placeholder="${e(bioPh)}">${e(bioVal)}</textarea></label><p class="form-hint">${e(bioHint)}</p>${countryFieldHtml(p.country_code || '',state.lang,{label:t('countryFieldLabel'),noneLabel:t('countryFieldNone'),hint:t('countryHintProfile')})}<p class="subheading">${t('avatar')}</p>${avatars(p.avatar_id)}<div class="form-error" id="profile-error" role="alert"></div><button class="button full">${t('save')}</button></form></div>`;
  $('#profile-form [name=display_name]').required=false;
  const bioField=$('#profile-form [name=bio]');
  bioField?.addEventListener('input',()=>{const c=$('#profile-form [data-bio-counter]');if(c)c.textContent=`${[...bioField.value].length} / 160`;});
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
    : `${field('username','username','text','','autocomplete="username" autocapitalize="none" spellcheck="false" pattern="[A-Za-z](?!.*__)[A-Za-z0-9_]{1,22}[A-Za-z0-9]" minlength="3" maxlength="24"')}<p class="form-hint">${t('usernameHint')}</p><p class="form-hint">https://myshelf.cloud/u/<strong id="setup-username-preview">${e(t('setupUsernamePlaceholder'))}</strong></p>`;
  $('#profile-content').innerHTML=`<div class="auth-body"><h1 id="profile-title">${t('googleSetupTitle')}</h1><p>${t('googleSetupP')}</p><form id="profile-setup-form">${handleMarkup}${field('displayName','display_name','text',p.display_name || '','maxlength="40" autocomplete="nickname"')}${countryFieldHtml(p.country_code || detectCountryCode(),state.lang,{label:t('countryFieldLabel'),noneLabel:t('countryFieldNone'),hint:t('countryHintSignup')})}<p class="subheading">${t('avatar')}</p>${avatars(state.profileAvatar)}<div class="form-error" id="profile-setup-error" role="alert"></div><button class="button full" type="submit">${t('googleSetupComplete')} →</button></form><div class="auth-links"><button type="button" class="quiet" data-action="signout">${t('googleSetupAlt')}</button></div></div>`;
  const uInput=$('#profile-setup-form [name="username"]');
  uInput?.addEventListener('input',()=>{
    const preview=$('#setup-username-preview');
    if(preview)preview.textContent=uInput.value.trim().toLowerCase() || t('setupUsernamePlaceholder');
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
    const person=await api(`catalog/person/${id}?language=${tmdbLang(state.lang)}${credits?'&append_to_response=movie_credits':''}`);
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
async function personPage(id,view,preview=null){
  const owner=state.owner;
  $('#main').innerHTML=webPersonSkeletonHtml(preview);
  const work=await store.read(owner),p=await personCatalog(id,true),credits=p.movie_credits || {};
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
function queueSync(){clearTimeout(syncTimer);syncTimer=setTimeout(()=>runSync(),650);scheduleAchievementCheck(state.owner);}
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
      const shelvesChanged=work.enabled ? await syncShelves(owner) : false;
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
          if(err?.code==='invalid_fields' && p && typeof p==='object' && 'bio' in p){
            const {bio,...withoutBio}=p;
            try{
              reply=await api('profile/share',{...frozen,operation_id:crypto.randomUUID(),payload:withoutBio},owner);
            }catch(err2){
              if(err2?.code==='invalid_fields' && ('show_people' in withoutBio || 'show_studios' in withoutBio || 'studio_ids' in withoutBio)){
                const {show_people,show_studios,studio_ids,...legacyPayload}=withoutBio;
                reply=await api('profile/share',{...frozen,operation_id:crypto.randomUUID(),payload:legacyPayload},owner);
              }else{throw err2;}
            }
          }else if(err?.code==='invalid_fields' && p && typeof p==='object' && ('show_people' in p || 'show_studios' in p || 'studio_ids' in p)){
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
      if(owner===state.owner && (['/library','/profile','/people'].includes(location.pathname) || location.pathname==='/recommendations' && entriesChanged || shelvesChanged && location.pathname==='/library'))await render();
      if(store.pending(latestAfterSync) || Date.now()>=peopleRetryAt && peoplePending(latestAfterSync))queueSync();
    }catch(err){state.error=err.code || err.message;failures++;retryAt=Date.now()+Math.min(1800000,30000*2**Math.min(failures-1,5));}
    finally{state.syncing=false;await updateStatus();}
  };
  if(navigator.locks)await navigator.locks.request('myshelf-sync:'+owner,{ifAvailable:true},lock=>lock?run():undefined);else await run();
}

async function switchLanguage(nextLang){
  closeLangMenu();
  const next=nextLang
    ? normalizeLang(nextLang)
    : SUPPORTED_LANGS[(SUPPORTED_LANGS.indexOf(state.lang)+1)%SUPPORTED_LANGS.length];
  if(next===state.lang && nextLang)return;
  state.lang=next;
  try{localStorage.setItem('myshelf-language',state.lang);}catch{}
  await loadLocale(state.lang);
  translateShell();
  renderCookieNotice();
  renderArchiveModeBar();
  window.dispatchEvent(new Event('myshelf-lang-changed'));
  render();
  scheduleWebPrewarm();
  if($('#movie-dialog')?.open && state.detail)movie(state.detail.id,state.detail.key);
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
  if(button.dataset.route!==undefined && button.origin===location.origin){if(event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)return;event.preventDefault();const preview=webCardPreview(button);for(const d of document.querySelectorAll('dialog[open]'))d.close();navigate(button.pathname+button.search+button.hash,preview);return;}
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
  if(button.dataset.webShelf!==undefined){
    const raw=button.dataset.webShelf;
    state.activeShelf=raw==='all' ? null : Number(raw);
    state.libraryPage=1;
    await refreshLibraryResults();
    return;
  }
  if(button.dataset.openWebShelf!==undefined){
    const raw=button.dataset.openWebShelf;
    const presetIndex=(raw==='new' || raw==='edit' || raw==='') ? null : Number(raw);
    const mode=raw==='new' ? 'category' : null;
    await shelvesUi.open({presetIndex,mode});
    return;
  }
  if(button.dataset.libView){
    const next=button.dataset.libView;
    setLibraryView(next);
    const shelves=await loadCustomShelves(state.owner);
    withTransition(()=>{
      const g=$('#library-grid');
      if(g){
        g.classList.remove('view-shelf','view-posters','view-editorial');
        g.classList.add('view-'+next);
        cinemaUx?.layoutShelfRows?.(g,{...shelfLayoutOpts(shelves),force:true});
      }
      document.querySelectorAll('[data-lib-view]').forEach(b=>{const on=b.dataset.libView===next;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));});
    });
    if(next==='shelf' && shelves.length)await refreshLibraryResults();
    return;
  }
  if(await reviewsUi.handleClick(button))return;
  if(await community.handleClick(button))return;
  if(importUi.handleClick(button))return;
  if(await statsPage.handleClick(button))return;
  if(button.hasAttribute('data-cinema-date-open')){openWebDateDialog(button.closest('[data-cinema-date-field]'));return;}
  if(button.hasAttribute('data-cinema-date-clear')){const f=button.closest('[data-cinema-date-field]');syncWebDateField(f,'');f?.querySelector('[data-cinema-date-open]')?.focus();return;}
  if(button.dataset.clearLibraryFilters!==undefined){state.filter='all';state.activeShelf=null;state.libraryQuery='';state.librarySort='default';state.libraryPage=1;await render();return;}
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
  if(button.hasAttribute('data-card-menu')){event.preventDefault();event.stopPropagation();await openWebActionSheet(button.closest('.movie-card'));return;}
  if(button.dataset.movie){await movie(Number(button.dataset.movie),null,{preview:webCardPreview(button)});return;}
  if(button.dataset.custom){await movie(null,button.dataset.custom);return;}
  if(button.dataset.add){
    if(button.classList.contains('saved')){event.preventDefault();event.stopPropagation();await openWebActionSheet(button.closest('.movie-card'));return;}
    const id=Number(button.dataset.add),owner=state.owner;button.disabled=true;
    try{if(owner==='guest')setGuestMode(true);await store.add(owner,id);community.invalidateRecommendations(owner);catalog(id).catch(()=>{});toast(t('added'));queueSync();if($('#movie-dialog').open && state.detail?.id===id)await movie(id);else await render();}finally{button.disabled=false;}return;
  }
  if(button.dataset.addWatched){
    const id=Number(button.dataset.addWatched),owner=state.owner;button.disabled=true;
    const cardTitle=button.closest('.movie-card')?.querySelector('.plain-title')?.textContent?.trim() || '';
    try{await markFilmWatched(owner,'tmdb:'+id,cardTitle,{addTmdbId:id});await render();}finally{button.disabled=false;}return;
  }
  if(button.dataset.filter){const next=button.dataset.filter;state.filter=(state.filter===next && next!=='all') ? 'all' : next;state.activeShelf=null;state.libraryPage=1;withTransition(()=>render());return;}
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
      const customOrder=await loadShelfOrder(owner);
      const slice=sliceLibrary(work.entries,{filter,query,sort,meta:meta || {},lang:state.lang,titleMode:state.titleMode,customOrder,page:state.libraryPage,pageSize:LIBRARY_PAGE_SIZE});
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
  const action=button.dataset.action;
  if(action==='dismiss-cookie-notice'){
    try{localStorage.setItem('mml-cookie-notice','1');}catch{}
    const bar=$('#cookie-notice');if(bar)bar.hidden=true;
    return;
  }
  if(action==='archive-wall'){await archiveWall.open();return;}
  if(action==='archive-enter'){
    const toConvert=archiveTracker.activateArchiveMode();
    const owner=state.owner;
    for(const item of toConvert){
      await store.edit(owner,item.key,{watched_date:null});
    }
    if(toConvert.length)queueSync();
    renderArchiveModeBar();
    toast(toConvert.length ? t('archiveModeEnteredToast').replace('{count}',String(toConvert.length)) : t('archiveModeEnteredSimple'));
    await render();
    return;
  }
  if(action==='archive-dismiss'){archiveTracker.dismissPrompt();renderArchiveModeBar();return;}
  if(action==='archive-exit'){archiveTracker.exitArchiveMode();renderArchiveModeBar();toast(t('archiveModeExitedToast'));return;}
  if(action==='profile'){navigate('/profile');}
  else if(action==='start-guest'){
    setGuestMode(true);state.filter='all';state.libraryQuery='';state.librarySort='default';state.libraryPage=1;
    toast(t('guestStartedToast'));await render();
  }else if(action==='preview-sample'){
    setGuestMode(false);state.filter='all';state.libraryQuery='';state.librarySort='default';state.libraryPage=1;
    await render();
  }else if(action==='edit-profile')editProfile();
  else if(action==='resend'){button.disabled=true;try{await api('auth/begin-'+(state.auth.flow==='signup'?'signup':'recovery'),{email:state.auth.email});toast(t('sendCode'));}finally{button.disabled=false;}}
  else if(action==='cancel-account-deletion'){
    button.disabled=true;
    try{
      await api('account/cancel-deletion',{});
      if(state.user)state.user.deletion={scheduled:false,requested_at:null,scheduled_for:null,days_remaining:0};
      state.justFrozenUntil='';
      await store.pref('last-account',state.user);
      toast(t('deleteCanceledToast'));
      await render();
    }catch(err){toast(errorText(err));}
    finally{if(button.isConnected)button.disabled=false;}
  }else if(action==='signout'){
    const prevOwner=state.owner;
    const pDialog=$('#profile-dialog');
    if(pDialog){pDialog.dataset.locked='';const cb=pDialog.querySelector('.dialog-close');if(cb)cb.hidden=false;if(pDialog.open)pDialog.close();}
    await api('auth/signout',{});archiveTracker.reset();renderArchiveModeBar();community.invalidateRecommendations(prevOwner);state.user=null;state.owner='guest';state.libraryPage=1;state.error=null;await store.pref('last-account',null);navigate('/');header();scheduleWebPrewarm();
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
    if(await reviewsUi.handleSubmit(form))return;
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
      if(!state.user?.username && !normalizeUsername(rawUsername,{writing:true})){if(errEl)errEl.textContent=t('invalid_username');return;}
      if(btn)btn.disabled=true;
      try{
        const wasNewHandle=!state.user?.username;
        const countryCode=String(fd.get('country_code') || '').trim().toUpperCase();
        const payload={profile:{display_name:displayName,avatar_id:state.profileAvatar,country_code:countryCode}};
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
        header();queueSync();
        if(wasNewHandle){
          reviewsUi.markFirstPostPending(state.owner);
          const gWork=await store.read(state.owner);
          const gCount=Object.values(gWork?.entries || {}).filter(x=>x?.data && !x.data.deleted_at).length;
          toast(t('googleSetupDone'));
          if(gCount===0){navigate('/starter');}
          else{navigate('/feed');}
        }else{
          await render();toast(t('googleSetupDone'));
        }
      }catch(err){
        if(errEl)errEl.textContent=errorText(err);
        else toast(errorText(err));
      }finally{if(btn?.isConnected)btn.disabled=false;}
    }else if(form.id==='delete-account-form'){
      const errEl=$('#delete-account-error');if(errEl)errEl.textContent='';
      const fd=new FormData(form);
      if(!fd.has('confirm')){if(errEl)errEl.textContent=t('deleteConfirmRequired');return;}
      const btn=form.querySelector('[type=submit]');
      if(btn)btn.disabled=true;
      try{
        const prevOwner=state.owner;
        const res=await api('account/request-deletion',{confirm:true,reason:String(fd.get('reason') || '').trim().slice(0,200)});
        community.invalidateRecommendations(prevOwner);
        state.justFrozenUntil=String(res?.scheduled_for || '');
        state.user=null;state.owner='guest';state.libraryPage=1;state.error=null;
        await store.pref('last-account',null);
        header();toast(t('deleteFrozenToast'));await render();
      }catch(err){
        const msg=errorText(err);
        if(errEl)errEl.textContent=msg;
        else toast(msg);
      }finally{if(btn?.isConnected)btn.disabled=false;}
    }else if(form.id==='profile-form'){
      const errEl=$('#profile-error');if(errEl)errEl.textContent='';
      const fd=new FormData(form);
      const bioCheck=checkProfileBio(String(fd.get('bio') || ''),{maxLength:160});
      if(!bioCheck.ok){if(errEl)errEl.textContent=errorText({code:bioCheck.code});else toast(errorText({code:bioCheck.code}));return;}
      const p={display_name:String(fd.get('display_name') || '').trim(),avatar_id:state.profileAvatar,country_code:String(fd.get('country_code') || '').trim().toUpperCase(),bio:bioCheck.cleaned};
      if(!nameAllowed(p.display_name)){if(errEl)errEl.textContent=errorText({code:'invalid_fields'});else toast(errorText({code:'invalid_fields'}));return;}
      await store.mutate(state.owner,w=>{w.profile_pending={id:crypto.randomUUID(),profile:p};if(w.sharing?.is_public && w.showcase_draft)w.share_outbox={operation_id:crypto.randomUUID(),expected_revision:w.sharing.revision,action:'update',payload:{...w.showcase_draft,...p}};});
      state.user.profile=p;await store.pref('last-account',state.user);header();$('#profile-dialog').close();queueSync();await render();toast(t('savedChanges'));
    }
  }catch(err){toast(errorText(err));}
});

document.addEventListener('change',async event=>{
  try{
    if(event.target.matches?.('select[data-country-select]')){
      const wrap=event.target.closest('.country-select-wrap');
      const preview=wrap?.querySelector('[data-country-flag-preview]');
      if(preview)preview.innerHTML=flagHtml(event.target.value,'md',state.lang) || '<span class="country-flag-empty" aria-hidden="true">◎</span>';
      return;
    }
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
  reviewsUi.handleInput(event.target);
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

const shelvesUi=createShelvesUI({
  state,store,t,e,image,resolveFilmForView,
  loadCustomShelves,
  saveCustomShelves:(owner,shelves)=>saveCustomShelves(owner,shelves,{dirty:true}),
  onShelvesChanged:async()=>{if(location.pathname==='/library')await refreshLibraryResults();},
  toast,
});

const cinemaUx=initCinemaUX({
  state,store,api,t,e,image,navigate,render:()=>render(),queueSync,toast,
  openMovie:(id,key)=>movie(id,key),
  switchLanguage,
  switchTitleMode,
  setLibraryView,
  onReorderShelf:saveShelfOrder,
  onRefresh:async()=>{retryAt=0;if(state.owner!=='guest' && navigator.onLine)await sync();await render();},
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

await loadLocale(state.lang);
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

/* ── Custom Obsidian & Gold Date Picker ─────────────────────────────── */
function cdpMonthNames(lang){
  const loc=intlLocale(lang);
  try{
    const fmt=new Intl.DateTimeFormat(loc,{month:'long'});
    return Array.from({length:12},(_,i)=>{
      const s=fmt.format(new Date(2026,i,15));
      return s.charAt(0).toUpperCase()+s.slice(1);
    });
  }catch{
    return ['January','February','March','April','May','June','July','August','September','October','November','December'];
  }
}
function cdpDayNames(lang){
  const loc=intlLocale(lang);
  try{
    const fmt=new Intl.DateTimeFormat(loc,{weekday:'short'});
    // 2026-01-05 is a Monday -> Mon..Sun
    return Array.from({length:7},(_,i)=>fmt.format(new Date(2026,0,5+i)).replace(/\.$/,'').slice(0,2));
  }catch{
    return ['Mo','Tu','We','Th','Fr','Sa','Su'];
  }
}
function cdpIso(y,m,d){return `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;}
function cdpTodayParts(){const n=new Date();return {y:n.getFullYear(),m:n.getMonth(),d:n.getDate(),iso:cdpIso(n.getFullYear(),n.getMonth(),n.getDate())};}
function cdpParseIso(raw){
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw || '').trim());
  if(!m)return null;
  const y=Number(m[1]),mo=Number(m[2])-1,d=Number(m[3]);
  const dt=new Date(y,mo,d);
  if(dt.getFullYear()!==y || dt.getMonth()!==mo || dt.getDate()!==d)return null;
  return {y,m:mo,d,iso:`${m[1]}-${m[2]}-${m[3]}`};
}
function formatCinemaDateHuman(isoStr){
  const p=cdpParseIso(isoStr);if(!p)return '';
  try{
    return new Intl.DateTimeFormat(intlLocale(state.lang),{day:'numeric',month:'short',year:'numeric'}).format(new Date(p.y,p.m,p.d));
  }catch{
    return isoStr;
  }
}
const webCdp={field:null,viewYear:2026,viewMonth:0,selectedIso:''};
function syncWebDateField(field,value){
  if(!field)return;
  const input=field.querySelector('[data-cinema-date-input]');
  const trigger=field.querySelector('[data-cinema-date-open]');
  const label=field.querySelector('[data-cinema-date-label]');
  const clearBtn=field.querySelector('[data-cinema-date-clear]');
  const clean=cdpParseIso(value)?.iso || '';
  if(input && input.value!==clean){input.value=clean;input.dispatchEvent(new Event('change',{bubbles:true}));}
  const ph=label?.dataset.placeholder || t('dateChoosePh');
  if(label)label.textContent=clean ? formatCinemaDateHuman(clean) : ph;
  if(trigger)trigger.classList.toggle('has-value',Boolean(clean));
  if(clearBtn)clearBtn.hidden=!clean;
}
function renderWebDateDialog(){
  const dialog=$('#cinema-date-dialog');if(!dialog)return;
  const months=cdpMonthNames(state.lang);
  const days=cdpDayNames(state.lang);
  const today=cdpTodayParts();
  const eyebrow=dialog.querySelector('[data-cdp-eyebrow]');
  if(eyebrow)eyebrow.textContent=t('datePickerEyebrow');
  const readout=dialog.querySelector('[data-cdp-readout]');
  if(readout)readout.textContent=webCdp.selectedIso ? formatCinemaDateHuman(webCdp.selectedIso) : t('dateNoneSelected');
  const qToday=dialog.querySelector('[data-cdp-quick="today"]');if(qToday)qToday.textContent=t('dateQuickToday');
  const qYest=dialog.querySelector('[data-cdp-quick="yesterday"]');if(qYest)qYest.textContent=t('dateQuickYesterday');
  const qClr=dialog.querySelector('[data-cdp-quick="clear"]');if(qClr)qClr.textContent=t('dateQuickClear');
  const monthSel=dialog.querySelector('[data-cdp-month]');
  if(monthSel){
    monthSel.replaceChildren();
    months.forEach((name,idx)=>{const o=document.createElement('option');o.value=String(idx);o.textContent=name;monthSel.appendChild(o);});
    monthSel.value=String(webCdp.viewMonth);
  }
  const yearSel=dialog.querySelector('[data-cdp-year]');
  if(yearSel){
    if(yearSel.options.length===0){
      for(let yr=today.y;yr>=1920;yr--){const o=document.createElement('option');o.value=String(yr);o.textContent=String(yr);yearSel.appendChild(o);}
    }
    yearSel.value=String(webCdp.viewYear);
  }
  const nextBtn=dialog.querySelector('[data-cdp-next]');
  if(nextBtn)nextBtn.disabled=(webCdp.viewYear>today.y) || (webCdp.viewYear===today.y && webCdp.viewMonth>=today.m);
  const weekRow=dialog.querySelector('[data-cdp-weekdays]');
  if(weekRow){
    weekRow.replaceChildren();
    days.forEach(d=>{const s=document.createElement('span');s.textContent=d;weekRow.appendChild(s);});
  }
  const grid=dialog.querySelector('[data-cdp-grid]');if(!grid)return;
  grid.replaceChildren();
  const startOffset=(new Date(webCdp.viewYear,webCdp.viewMonth,1).getDay()+6)%7;
  const daysInMonth=new Date(webCdp.viewYear,webCdp.viewMonth+1,0).getDate();
  const frag=document.createDocumentFragment();
  for(let i=0;i<startOffset;i++){const pad=document.createElement('span');pad.className='cdp-pad';pad.setAttribute('aria-hidden','true');frag.appendChild(pad);}
  for(let d=1;d<=daysInMonth;d++){
    const isoStr=cdpIso(webCdp.viewYear,webCdp.viewMonth,d);
    const btn=document.createElement('button');btn.type='button';btn.className='cdp-day';btn.textContent=String(d);btn.dataset.cdpDay=isoStr;
    if(isoStr===today.iso)btn.classList.add('is-today');
    if(isoStr===webCdp.selectedIso){btn.classList.add('is-selected');btn.setAttribute('aria-selected','true');}
    if(isoStr>today.iso)btn.disabled=true;
    frag.appendChild(btn);
  }
  grid.appendChild(frag);
}
function openWebDateDialog(field){
  const dialog=$('#cinema-date-dialog');if(!dialog || !field)return;
  const input=field.querySelector('[data-cinema-date-input]');
  const parsed=cdpParseIso(input?.value || '');
  const today=cdpTodayParts();
  webCdp.field=field;
  webCdp.selectedIso=parsed ? parsed.iso : '';
  webCdp.viewYear=parsed ? Math.min(parsed.y,today.y) : today.y;
  webCdp.viewMonth=parsed ? parsed.m : today.m;
  renderWebDateDialog();
  if(!dialog.open)dialog.showModal();
}
function bindWebCinemaDatePicker(){
  const dialog=$('#cinema-date-dialog');if(!dialog || dialog.dataset.cdpBound)return;
  dialog.dataset.cdpBound='1';
  dialog.addEventListener('click',event=>{
    if(event.target===dialog){
      const r=dialog.getBoundingClientRect();
      if(!(r.top<=event.clientY && event.clientY<=r.bottom && r.left<=event.clientX && event.clientX<=r.right))dialog.close();
      return;
    }
    const btn=event.target.closest('button');if(!btn)return;
    if(btn.hasAttribute('data-cdp-close')){dialog.close();return;}
    if(btn.hasAttribute('data-cdp-prev')){
      if(webCdp.viewMonth===0){if(webCdp.viewYear>1920){webCdp.viewYear--;webCdp.viewMonth=11;}}else{webCdp.viewMonth--;}
      renderWebDateDialog();return;
    }
    if(btn.hasAttribute('data-cdp-next')){
      const today=cdpTodayParts();
      if(webCdp.viewYear<today.y || (webCdp.viewYear===today.y && webCdp.viewMonth<today.m)){
        if(webCdp.viewMonth===11){webCdp.viewYear++;webCdp.viewMonth=0;}else{webCdp.viewMonth++;}
        renderWebDateDialog();
      }
      return;
    }
    if(btn.dataset.cdpQuick){
      const mode=btn.dataset.cdpQuick;let picked='';
      if(mode==='today')picked=cdpTodayParts().iso;
      else if(mode==='yesterday'){const y=new Date();y.setDate(y.getDate()-1);picked=cdpIso(y.getFullYear(),y.getMonth(),y.getDate());}
      syncWebDateField(webCdp.field,picked);dialog.close();
      webCdp.field?.querySelector('[data-cinema-date-open]')?.focus();return;
    }
    if(btn.dataset.cdpDay && !btn.disabled){
      syncWebDateField(webCdp.field,btn.dataset.cdpDay);dialog.close();
      webCdp.field?.querySelector('[data-cinema-date-open]')?.focus();
    }
  });
  dialog.querySelector('[data-cdp-month]')?.addEventListener('change',ev=>{
    webCdp.viewMonth=Number(ev.target.value) || 0;
    const today=cdpTodayParts();
    if(webCdp.viewYear===today.y && webCdp.viewMonth>today.m)webCdp.viewMonth=today.m;
    renderWebDateDialog();
  });
  dialog.querySelector('[data-cdp-year]')?.addEventListener('change',ev=>{
    webCdp.viewYear=Number(ev.target.value) || cdpTodayParts().y;
    const today=cdpTodayParts();
    if(webCdp.viewYear===today.y && webCdp.viewMonth>today.m)webCdp.viewMonth=today.m;
    renderWebDateDialog();
  });
}

let webSupportsDisplayTransition;
function webCanTransitionDisplay(){
  if(webSupportsDisplayTransition!==undefined)return webSupportsDisplayTransition;
  if(!window.CSS?.supports?.('transition-behavior','allow-discrete') || !document.body)return false;
  const probe=document.createElement('div');
  probe.style.setProperty('transition','display 1s allow-discrete','important');
  probe.style.setProperty('display','block');
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.setProperty('display','none');
  webSupportsDisplayTransition=getComputedStyle(probe).display==='block';
  probe.remove();
  return webSupportsDisplayTransition;
}
function webSupportsTopLayerExit(){
  return Boolean(window.CSS?.supports?.('overlay','auto') && webCanTransitionDisplay());
}
async function closeWebTopLayerDialog(dialog){
  if(!dialog || !dialog.open)return;
  if(!webSupportsTopLayerExit()){
    dialog.setAttribute('data-closing','');
    const animations=typeof dialog.getAnimations==='function' ? dialog.getAnimations({subtree:true}) : [];
    if(animations.length>0){
      await Promise.race([Promise.allSettled(animations.map(a=>a.finished)),new Promise(r=>setTimeout(r,2000))]);
    }
    if(!dialog.hasAttribute('data-closing'))return;
    dialog.removeAttribute('data-closing');
  }
  if(dialog.open)dialog.close();
}
function createWebSheetRow({icon,label,sublabel='',tone='',onClick}){
  const btn=document.createElement('button');
  btn.type='button';
  btn.className='cas-btn'+(tone ? ' is-'+tone : '');
  const ico=document.createElement('span');ico.className='cas-btn-icon';ico.setAttribute('aria-hidden','true');ico.textContent=icon;
  const copy=document.createElement('span');copy.className='cas-btn-copy';
  const strong=document.createElement('strong');strong.textContent=label;copy.append(strong);
  if(sublabel){const sm=document.createElement('small');sm.textContent=sublabel;copy.append(sm);}
  const arrow=document.createElement('span');arrow.className='cas-btn-arrow';arrow.setAttribute('aria-hidden','true');arrow.textContent='›';
  btn.append(ico,copy,arrow);
  btn.addEventListener('click',onClick);
  return btn;
}
async function openWebActionSheet(card){
  const dialog=$('#cinema-action-sheet');
  if(!dialog || !card || card.classList.contains('is-sample-card'))return;
  dialog.removeAttribute('data-closing');
  const owner=state.owner;
  const key=card.dataset.entryKey || '';
  const tmdbId=card.dataset.tmdbId ? Number(card.dataset.tmdbId) : (key.startsWith('tmdb:') ? Number(key.split(':')[1]) : 0);
  const work=await store.read(owner);
  const entry=key ? work.entries?.[key] : null;
  const saved=Boolean(entry && !entry.data?.deleted_at);
  const isFav=Boolean(saved && entry.data.favorite);
  const isWatched=Boolean(saved && entry.data.status==='Watched');
  const title=card.dataset.displayTitle || card.querySelector('.card-title')?.textContent?.trim() || '';
  const year=card.dataset.year || '';
  const poster=card.dataset.poster || card.querySelector('.poster-open img')?.getAttribute('src') || '';
  const ratingLabel=saved && entry.data.rating ? `★ ${entry.data.rating}/10` : (card.dataset.ratingLabel || '');
  const statusText=saved ? (isWatched ? t('watched') : t('watchlist')) : '';
  const subtitle=[year,statusText,ratingLabel].filter(Boolean).join(' · ');

  const posterEl=dialog.querySelector('[data-cas-poster]');
  if(posterEl){
    posterEl.replaceChildren();
    if(poster){const img=document.createElement('img');img.src=poster;img.alt='';img.decoding='async';posterEl.append(img);}
    else{const ph=document.createElement('span');ph.className='cas-poster-ph';ph.textContent='◈';posterEl.append(ph);}
  }
  const eyebrowEl=dialog.querySelector('[data-cas-eyebrow]');
  if(eyebrowEl)eyebrowEl.textContent=saved ? t('sheetEyebrowLibrary') : t('sheetEyebrowExplore');
  const titleEl=dialog.querySelector('[data-cas-title]');
  if(titleEl)titleEl.textContent=title;
  const subEl=dialog.querySelector('[data-cas-sub]');
  if(subEl){subEl.textContent=subtitle;subEl.hidden=!subtitle;}

  const actions=[];
  if(saved){
    actions.push({
      icon:isFav ? '♥' : '♡',
      label:isFav ? t('sheetRemoveFav') : t('sheetAddFav'),
      tone:isFav ? 'rose' : 'default',
      onClick:async()=>{
        await closeWebTopLayerDialog(dialog);
        await store.edit(owner,key,{favorite:!isFav});
        community.invalidateRecommendations(owner);
        toast(isFav ? t('sheetRemovedFavToast') : t('sheetAddedFavToast'));
        queueSync();await render();
      }
    });
    actions.push({
      icon:isWatched ? '◷' : '✓',
      label:isWatched ? t('sheetMoveToWatchlist') : t('sheetMarkWatched'),
      tone:isWatched ? 'default' : 'emerald',
      onClick:async()=>{
        await closeWebTopLayerDialog(dialog);
        if(isWatched){
          await store.edit(owner,key,{status:'Watchlist'});
          community.invalidateRecommendations(owner);
          toast(t('savedChanges'));
          queueSync();
        }else{
          await markFilmWatched(owner,key,title || '',{preserveDate:entry.data.watched_date || null});
        }
        await render();
      }
    });
    actions.push({
      icon:'✎',
      label:t('sheetRateEdit'),
      sublabel:t('sheetRateEditSub'),
      tone:'gold',
      onClick:async()=>{
        await closeWebTopLayerDialog(dialog);
        if(tmdbId)await movie(tmdbId);else await movie(null,key);
      }
    });
    actions.push({
      icon:'✕',
      label:t('remove'),
      tone:'danger',
      onClick:async()=>{
        await closeWebTopLayerDialog(dialog);
        await store.edit(owner,key,{deleted_at:iso()});
        community.invalidateRecommendations(owner);
        toast(t('removed'),{countdown:true});
        state.undo={owner,key};
        const undoBtn=Object.assign(document.createElement('button'),{textContent:' '+t('undo'),className:'quiet red'});
        undoBtn.dataset.action='undo';
        $('#toast')?.insertBefore(undoBtn,$('#toast')?.querySelector('.toast-timer-bar'));
        queueSync();await render();
      }
    });
  }else if(tmdbId){
    actions.push({
      icon:'+',
      label:t('sheetAddWatchlist'),
      sublabel:t('sheetAddWatchlistSub'),
      tone:'gold',
      onClick:async()=>{
        await closeWebTopLayerDialog(dialog);
        if(owner==='guest')setGuestMode(true);
        await store.add(owner,tmdbId);
        community.invalidateRecommendations(owner);
        catalog(tmdbId).catch(()=>{});
        toast(t('added'));queueSync();await render();
      }
    });
    actions.push({
      icon:'✓',
      label:t('sheetAddWatched'),
      sublabel:t('sheetAddWatchedSub'),
      tone:'emerald',
      onClick:async()=>{
        await closeWebTopLayerDialog(dialog);
        await markFilmWatched(owner,'tmdb:'+tmdbId,title || '',{addTmdbId:tmdbId});
        await render();
      }
    });
    actions.push({
      icon:'→',
      label:t('sheetOpenDetails'),
      onClick:async()=>{
        await closeWebTopLayerDialog(dialog);
        await movie(tmdbId);
      }
    });
  }
  const actionsEl=dialog.querySelector('[data-cas-actions]');
  if(actionsEl)actionsEl.replaceChildren(...actions.map(createWebSheetRow));
  if(!dialog.open)dialog.showModal();
}
function bindWebCinemaActionSheet(){
  const dialog=$('#cinema-action-sheet');if(!dialog || dialog.dataset.casBound)return;
  dialog.dataset.casBound='1';
  dialog.addEventListener('cancel',ev=>{ev.preventDefault();closeWebTopLayerDialog(dialog);});
  dialog.addEventListener('click',ev=>{
    if(ev.target.closest('[data-cas-close]')){closeWebTopLayerDialog(dialog);return;}
    if(!('closedBy' in HTMLDialogElement.prototype) && ev.target===dialog){
      const r=dialog.getBoundingClientRect();
      const inside=r.top<=ev.clientY && ev.clientY<=r.top+r.height && r.left<=ev.clientX && ev.clientX<=r.left+r.width;
      if(!inside)closeWebTopLayerDialog(dialog);
    }
  });
  let holdTimer=0,glowTimer=0,activeHold=null,triggeredPid=null,suppressUntil=0;
  function clearHold(){
    clearTimeout(holdTimer);clearTimeout(glowTimer);holdTimer=0;glowTimer=0;
    if(activeHold?.card)activeHold.card.classList.remove('is-press-holding');
    activeHold=null;
  }
  document.addEventListener('pointerdown',ev=>{
    if(ev.pointerType!=='touch' && ev.pointerType!=='pen')return;
    if(ev.target.closest('button.quick-add, button.card-more-btn, input, select, textarea'))return;
    const card=ev.target.closest('.cinema-poster-wall .movie-card, .movie-grid.view-posters .movie-card');
    if(!card || card.classList.contains('is-sample-card'))return;
    clearHold();triggeredPid=null;
    activeHold={card,pid:ev.pointerId,x:ev.clientX,y:ev.clientY};
    glowTimer=setTimeout(()=>{if(activeHold?.card===card)card.classList.add('is-press-holding');},130);
    holdTimer=setTimeout(()=>{
      if(!activeHold || activeHold.pid!==ev.pointerId || !card.isConnected)return;
      const pid=activeHold.pid;
      clearHold();triggeredPid=pid;suppressUntil=Date.now()+650;
      try{navigator.vibrate?.(14);}catch{}
      openWebActionSheet(card);
    },380);
  },{passive:true});
  document.addEventListener('pointermove',ev=>{
    if(!activeHold || ev.pointerId!==activeHold.pid)return;
    if(Math.hypot(ev.clientX-activeHold.x,ev.clientY-activeHold.y)>10)clearHold();
  },{passive:true});
  document.addEventListener('pointerup',ev=>{
    if(activeHold && ev.pointerId===activeHold.pid)clearHold();
    if(triggeredPid!==null && ev.pointerId===triggeredPid){triggeredPid=null;suppressUntil=Date.now()+360;}
  });
  document.addEventListener('pointercancel',ev=>{
    if(activeHold && ev.pointerId===activeHold.pid)clearHold();
    if(triggeredPid!==null && ev.pointerId===triggeredPid)triggeredPid=null;
  });
  document.addEventListener('click',ev=>{
    if(Date.now()<suppressUntil && !ev.target.closest('#cinema-action-sheet')){
      ev.preventDefault();ev.stopPropagation();
    }
  },true);
}

const langSwitcherEl=document.querySelector('[data-lang-switcher]');
if(langSwitcherEl){
  langSwitcherEl.addEventListener('click',ev=>{
    const langBtn=ev.target.closest?.('#language');
    if(langBtn){
      ev.preventDefault();
      ev.stopPropagation();
      const menu=$('#language-menu');
      if(menu){
        const opening=menu.hidden;
        if(opening)renderLangMenu();
        menu.hidden=!opening;
        langBtn.setAttribute('aria-expanded',String(opening));
      }else{
        switchLanguage();
      }
      return;
    }
    const item=ev.target.closest?.('[data-select-lang]');
    if(item){
      ev.preventDefault();
      ev.stopPropagation();
      switchLanguage(item.dataset.selectLang);
    }
  });
}
document.addEventListener('click',ev=>{
  if(!ev.target.closest?.('[data-lang-switcher]'))closeLangMenu();
});
document.addEventListener('keydown',ev=>{
  if(ev.key==='Escape')closeLangMenu();
});
function isIosDevice(){
  const ua=navigator.userAgent || '';
  if(/\b(iPhone|iPad|iPod)\b/i.test(ua))return true;
  return navigator.platform==='MacIntel' && (navigator.maxTouchPoints || 0)>1;
}
function configurePwaInstallMode(){
  const ios=isIosDevice();
  if(!ios){
    // PC & Android have dedicated native apps — keep PWA install disabled on those platforms.
    document.querySelectorAll('link[rel="manifest"]').forEach(el=>el.remove());
    window.addEventListener('beforeinstallprompt',ev=>{ev.preventDefault();});
    return;
  }
  if(!document.querySelector('link[rel="manifest"]')){
    const link=document.createElement('link');
    link.rel='manifest';
    link.href='/manifest.webmanifest';
    document.head.append(link);
  }
  const standalone=Boolean(navigator.standalone || window.matchMedia?.('(display-mode: standalone)')?.matches);
  if(standalone)return;
  let dismissed=false;
  try{dismissed=localStorage.getItem('mml_ios_install_dismissed')==='1';}catch{}
  if(dismissed)return;
  const renderBanner=()=>{
    let el=document.getElementById('ios-pwa-banner');
    if(!el){
      el=document.createElement('aside');
      el.id='ios-pwa-banner';
      el.className='ios-pwa-banner';
      el.setAttribute('role','region');
      document.body.append(el);
    }
    el.setAttribute('aria-label',t('iosPwaTitle'));
    el.innerHTML=
      `<img class="ios-pwa-icon" src="/assets/logo.png" width="38" height="38" alt="">`+
      `<div class="ios-pwa-copy"><strong>${e(t('iosPwaTitle'))}</strong><p>${e(t('iosPwaBody'))}</p></div>`+
      `<button type="button" class="ios-pwa-close" aria-label="${e(t('close'))}">×</button>`;
    el.querySelector('.ios-pwa-close')?.addEventListener('click',()=>{
      try{localStorage.setItem('mml_ios_install_dismissed','1');}catch{}
      el.remove();
    });
  };
  renderBanner();
  window.addEventListener('myshelf-lang-changed',()=>{if(document.getElementById('ios-pwa-banner'))renderBanner();});
}
translateShell();renderCookieNotice();bindWebCinemaDatePicker();bindWebCinemaActionSheet();armAchievementAudio();configurePwaInstallMode();
if(state.user){
  markWebStarterSeen();
}else if(state.owner==='guest' && !isWebStarterSeen() && (location.pathname==='/' || location.pathname==='/library')){
  const guestWork=await store.read('guest');
  const guestCount=Object.values(guestWork?.entries || {}).filter(x=>x?.data && !x.data.deleted_at).length;
  if(guestCount===0){
    history.replaceState({},'','/starter');
  }else{
    markWebStarterSeen();
  }
}
await render();
evaluateAchievementsForOwner(state.owner,{baselineOnly:true});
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
