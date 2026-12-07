import {displayMovieTitle} from './library-model.mjs';
import {LOCALE_META,normalizeLang,tmdbLang} from './locales-meta.mjs';

const STARTER_SEEN_KEY = 'myshelf-starter-seen';

const FALLBACK_FILMS = [
  {id:27205,title:'Inception',tr_title:'Başlangıç',release_date:'2010-07-16',poster_path:'/xlaY2zyzMfkhk0HSC5VUwzoZPU1.jpg',tr_poster_path:'/xn0Kcg4e6p0mLxVS3nAWhNmW2Ni.jpg',vote_average:8.4,original_language:'en'},
  {id:157336,title:'Interstellar',tr_title:'Yıldızlararası',release_date:'2014-11-05',poster_path:'/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg',vote_average:8.4,original_language:'en'},
  {id:155,title:'The Dark Knight',tr_title:'Kara Şövalye',release_date:'2008-07-16',poster_path:'/qJ2tW6WMUDux911r6m7haRef0WH.jpg',vote_average:8.5,original_language:'en'},
  {id:680,title:'Pulp Fiction',tr_title:'Ucuz Roman',release_date:'1994-09-10',poster_path:'/vQWk5YBFWF4bZaofAbv0tShwBvQ.jpg',tr_poster_path:'/AgY33Wtg4737MhYopJSFyKWhKsO.jpg',vote_average:8.5,original_language:'en'},
  {id:238,title:'The Godfather',tr_title:'Baba',release_date:'1972-03-14',poster_path:'/3bhkrj58Vtu7enYsRolD1fZdja1.jpg',vote_average:8.7,original_language:'en'},
  {id:603,title:'The Matrix',tr_title:'Matrix',release_date:'1999-03-30',poster_path:'/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg',vote_average:8.2,original_language:'en'},
  {id:550,title:'Fight Club',tr_title:'Dövüş Kulübü',release_date:'1999-10-15',poster_path:'/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg',vote_average:8.4,original_language:'en'},
  {id:496243,title:'Parasite',tr_title:'Parazit',release_date:'2019-05-30',poster_path:'/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg',vote_average:8.5,original_language:'ko'},
  {id:693134,title:'Dune: Part Two',tr_title:'Dune: Çöl Gezegeni Bölüm İki',release_date:'2024-02-27',poster_path:'/6izwz7rsy95ARzTR3poZ8H6c5pp.jpg',vote_average:8.2,original_language:'en'},
  {id:278,title:'The Shawshank Redemption',tr_title:'Esaretin Bedeli',release_date:'1994-09-23',poster_path:'/9cqNxx0GxF0bflZmeSMuL5tnGzr.jpg',vote_average:8.7,original_language:'en'},
  {id:13,title:'Forrest Gump',tr_title:'Forrest Gump',release_date:'1994-06-23',poster_path:'/arw2vcBveWOVZr6pxd9XTd1TdQa.jpg',vote_average:8.5,original_language:'en'},
  {id:122,title:'The Lord of the Rings: The Return of the King',tr_title:'Yüzüklerin Efendisi: Kralın Dönüşü',release_date:'2003-12-17',poster_path:'/rCzpDGLbOoPwLjy3OAm5NUPOTrC.jpg',vote_average:8.5,original_language:'en'},
  {id:872585,title:'Oppenheimer',tr_title:'Oppenheimer',release_date:'2023-07-19',poster_path:'/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg',vote_average:8.1,original_language:'en'},
  {id:807,title:'Se7en',tr_title:'Yedi',release_date:'1995-09-22',poster_path:'/191nKfP0ehp3uIvWqgPbFmI4lv9.jpg',vote_average:8.4,original_language:'en'},
  {id:32055,title:'Hababam Sınıfı',tr_title:'Hababam Sınıfı',release_date:'1975-04-01',poster_path:'/9V3G6S93qS16B9iG08fD5iS8F8u.jpg',vote_average:8.5,original_language:'tr'},
  {id:417384,title:'Dağ II',tr_title:'Dağ II',release_date:'2016-11-04',poster_path:'/48Q5Q8aP4lQ0oC2h0B17m7W6l7Q.jpg',vote_average:8.1,original_language:'tr'},
];

export function isWebStarterSeen(){
  try{return localStorage.getItem(STARTER_SEEN_KEY)==='1';}catch{return false;}
}

export function markWebStarterSeen(){
  try{localStorage.setItem(STARTER_SEEN_KEY,'1');}catch{}
}

export function createStarterUI({state,store,api,t,e,image,navigate,openAuth,setGuestMode,queueSync,toast,invalidateRecommendations,onStarterDone}){
  let activeTab='popular';
  let activeQuery='';
  let currentPage=1;
  let hasMore=false;
  let reqSeq=0;
  let searchTimer=0;
  let saving=false;
  const selected=new Map();
  const filmIndex=new Map();

  const currentMeta=()=>LOCALE_META[normalizeLang(state.lang)] || LOCALE_META.en;
  const catalogLang=()=>state.lang!=='en' && state.titleMode==='localized' ? normalizeLang(state.lang) : 'en';
  const langParam=()=>tmdbLang(catalogLang());

  function normalizeFilm(raw,forceLocal=false){
    const nLang=normalizeLang(state.lang);
    const origLang=String(raw.original_language || '').toLowerCase();
    const useTrFallback=nLang==='tr' && (forceLocal || origLang==='tr' || state.titleMode==='localized');
    const title=useTrFallback && raw.tr_title ? raw.tr_title : displayMovieTitle(raw,'TMDB #'+raw.id,{mode:state.titleMode || 'original',lang:nLang});
    const posterPath=useTrFallback && raw.tr_poster_path ? raw.tr_poster_path : raw.poster_path;
    const year=(raw.release_date || '').slice(0,4) || '';
    const score=Number.isFinite(Number(raw.vote_average)) && Number(raw.vote_average)>0 ? Math.round(Number(raw.vote_average)*10) : null;
    return {
      id:Number(raw.id),
      title,
      year,
      poster_path:posterPath || null,
      poster_url:image(posterPath,'w342'),
      backdrop_path:raw.backdrop_path || null,
      release_date:raw.release_date || '',
      vote_average:raw.vote_average || 0,
      genre_ids:Array.isArray(raw.genre_ids) ? raw.genre_ids : [],
      original_language:origLang || 'en',
      original_title:raw.original_title || raw.title || title,
      score_percent:score,
    };
  }

  async function fetchFilms(tab,query,page){
    const q=query.trim();
    const lp=langParam();
    const lm=currentMeta();
    const isLocalTab=tab==='local' || tab==='turkish';
    let path='';
    if(q){
      path=`catalog/search/movie?query=${encodeURIComponent(q)}&include_adult=false&language=${lp}&page=${page}`;
    }else if(tab==='classics'){
      path=`catalog/discover/movie?sort_by=vote_average.desc&include_adult=false&vote_count.gte=4000&language=${lp}&page=${page}`;
    }else if(tab==='trending'){
      path=`catalog/trending/movie/week?language=${lp}&page=${page}`;
    }else if(isLocalTab){
      const localLang=lm.localCinemaLang || 'tr';
      path=`catalog/discover/movie?sort_by=vote_count.desc&include_adult=false&with_original_language=${localLang}&vote_count.gte=150&language=${tmdbLang(state.lang)}&page=${page}`;
    }else{
      path=`catalog/discover/movie?sort_by=vote_count.desc&include_adult=false&vote_count.gte=5000&language=${lp}&page=${page}`;
    }
    try{
      const data=await api(path);
      const rawList=(data?.results || []).filter(m=>Number.isSafeInteger(m?.id) && m.id>0 && !m.adult);
      const movies=rawList.map(m=>normalizeFilm(m,isLocalTab)).filter(m=>q || m.poster_url);
      const totalPages=Math.min(10,Number(data?.total_pages || 1));
      return {movies,hasMore:page<totalPages,fallback:false};
    }catch{
      let fb=FALLBACK_FILMS;
      if(isLocalTab && lm.localCinemaLang==='tr')fb=fb.filter(m=>m.original_language==='tr');
      if(q){
        const n=q.toLowerCase();
        fb=fb.filter(m=>m.title.toLowerCase().includes(n) || (m.tr_title || '').toLowerCase().includes(n));
      }
      return {movies:page===1 ? fb.map(m=>normalizeFilm(m,isLocalTab)) : [],hasMore:false,fallback:true};
    }
  }

  function cardMarkup(movie){
    const pick=selected.get(movie.id);
    const status=pick?.status || '';
    const isWatched=status==='Watched';
    const isWatchlist=status==='Watchlist';
    const watchedLbl=t('starterWatched');
    const watchlistLbl=t('starterWatchlist');
    const addWlLbl=t('starterAddWatchlist');
    const remWlLbl=t('starterRemoveWatchlist');
    const badge=isWatched ? `✓ ${watchedLbl}` : isWatchlist ? watchlistLbl : '';
    const poster=movie.poster_url
      ? `<img class="starter-poster" src="${e(movie.poster_url)}" alt="" width="160" height="240" loading="lazy" decoding="async" draggable="false">`
      : `<div class="starter-poster starter-poster-empty" aria-hidden="true">◈</div>`;
    return `<article class="starter-card${isWatched?' is-watched':''}${isWatchlist?' is-watchlist':''}" data-starter-card="${movie.id}">`+
      `<div class="starter-poster-box">`+
        poster+
        (movie.score_percent!==null ? `<span class="starter-score" aria-hidden="true">${movie.score_percent}%</span>` : '')+
        `<span class="starter-state-badge" data-starter-badge${badge?'':' hidden'}>${e(badge)}</span>`+
        `<button type="button" class="starter-watchlist-btn${isWatchlist?' is-active':''}" data-starter-watchlist="${movie.id}" aria-pressed="${isWatchlist}" aria-label="${e((isWatchlist?remWlLbl:addWlLbl)+' — '+movie.title)}" title="${e(isWatchlist?remWlLbl:addWlLbl)}">`+
          `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 1.8"/></svg>`+
        `</button>`+
      `</div>`+
      `<button type="button" class="starter-card-main" data-starter-toggle="${movie.id}" aria-pressed="${isWatched}">`+
        `<span class="starter-card-title">${e(movie.title)}</span>`+
        `<span class="starter-card-year">${e(movie.year)}</span>`+
      `</button>`+
    `</article>`;
  }

  function syncCard(root,id){
    const card=root.querySelector(`[data-starter-card="${id}"]`);
    if(!card)return;
    const status=selected.get(id)?.status || '';
    const isWatched=status==='Watched';
    const isWatchlist=status==='Watchlist';
    card.classList.toggle('is-watched',isWatched);
    card.classList.toggle('is-watchlist',isWatchlist);
    card.querySelector('[data-starter-toggle]')?.setAttribute('aria-pressed',String(isWatched));
    const wl=card.querySelector('[data-starter-watchlist]');
    if(wl){
      wl.classList.toggle('is-active',isWatchlist);
      wl.setAttribute('aria-pressed',String(isWatchlist));
    }
    const badge=card.querySelector('[data-starter-badge]');
    if(badge){
      if(isWatched){badge.textContent=`✓ ${t('starterWatched')}`;badge.hidden=false;}
      else if(isWatchlist){badge.textContent=t('starterWatchlist');badge.hidden=false;}
      else{badge.textContent='';badge.hidden=true;}
    }
  }

  function updateDock(root){
    const thumbsEl=root.querySelector('[data-starter-thumbs]');
    const countEl=root.querySelector('[data-starter-count]');
    const hintEl=root.querySelector('[data-starter-hint]');
    const saveBtn=root.querySelector('[data-starter-save]');
    let watched=0,watchlist=0;
    const vals=Array.from(selected.values());
    for(const v of vals){if(v.status==='Watched')watched++;else if(v.status==='Watchlist')watchlist++;}
    const total=watched+watchlist;
    if(thumbsEl){
      thumbsEl.innerHTML=vals.filter(v=>v.poster_url).slice(-4).map(v=>`<img src="${e(v.poster_url)}" alt="" width="28" height="42" decoding="async">`).join('');
    }
    if(total===0){
      if(countEl)countEl.textContent=t('starterNoneSelected');
      if(hintEl)hintEl.textContent=t('starterHintInitial');
      if(saveBtn){saveBtn.disabled=true;saveBtn.textContent=t('starterGoLibrary');}
    }else{
      const parts=[];
      if(watched)parts.push(t('starterCountWatched').replace('{n}',String(watched)));
      if(watchlist)parts.push(t('starterCountWatchlist').replace('{n}',String(watchlist)));
      if(countEl)countEl.textContent=parts.join(' · ');
      if(hintEl){
        hintEl.textContent=total<3 ? t('starterHintFew') : t('starterHintReady');
      }
      if(saveBtn && !saving){
        saveBtn.disabled=false;
        saveBtn.textContent=t('starterGoLibraryCount').replace('{n}',String(total));
      }
    }
  }

  async function load(root,{page=1,append=false}={}){
    const mySeq=++reqSeq;
    const grid=root.querySelector('[data-starter-grid]');
    const moreWrap=root.querySelector('[data-starter-more-wrap]');
    const moreBtn=root.querySelector('[data-starter-more]');
    const noteEl=root.querySelector('[data-starter-note]');
    if(!grid)return;
    if(!append){
      grid.setAttribute('aria-busy','true');
      grid.innerHTML=Array.from({length:12},()=>'<div class="starter-skeleton" aria-hidden="true"></div>').join('');
      if(moreWrap)moreWrap.hidden=true;
    }else if(moreBtn){
      moreBtn.disabled=true;
    }
    if(noteEl){noteEl.hidden=true;noteEl.textContent='';}

    const res=await fetchFilms(activeTab,activeQuery,page);
    if(mySeq!==reqSeq || !root.isConnected)return;
    currentPage=page;
    hasMore=res.hasMore;
    for(const m of res.movies)filmIndex.set(m.id,m);
    if(res.fallback && noteEl){
      noteEl.textContent=t('starterOfflineNote');
      noteEl.hidden=false;
    }
    if(!append && res.movies.length===0){
      grid.innerHTML=`<div class="starter-empty"><p>${e(t('starterEmptySearch'))}</p></div>`;
    }else if(append){
      const existing=new Set(Array.from(grid.querySelectorAll('[data-starter-card]')).map(el=>Number(el.dataset.starterCard)));
      const fresh=res.movies.filter(m=>!existing.has(m.id));
      grid.insertAdjacentHTML('beforeend',fresh.map(cardMarkup).join(''));
    }else{
      grid.innerHTML=res.movies.map(cardMarkup).join('');
    }
    grid.setAttribute('aria-busy','false');
    if(moreWrap)moreWrap.hidden=!hasMore;
    if(moreBtn)moreBtn.disabled=false;
    updateDock(root);
  }

  async function renderStarter(view){
    const lm=currentMeta();
    const work=await store.read(state.owner);
    if(view!==state.view)return;
    // Seed any already-saved entries so revisiting /starter keeps current choices
    for(const entry of Object.values(work.entries || {})){
      if(!entry?.data || entry.data.deleted_at || !entry.key.startsWith('tmdb:'))continue;
      const id=Number(entry.key.slice(5));
      if(!selected.has(id)){
        selected.set(id,{id,status:entry.data.status || 'Watched',poster_url:'',title:'TMDB #'+id});
      }
    }
    activeTab='popular';
    activeQuery='';
    currentPage=1;

    const main=document.querySelector('#main');
    main.innerHTML=`<div class="starter-shell" id="web-starter-picker">`+
      `<header class="starter-header"><div class="starter-header-inner">`+
        `<div class="starter-top-row">`+
          `<a class="starter-brand" href="/" data-route aria-label="MyMovieList"><img src="/assets/logo.png" width="30" height="30" alt=""><span>MyMovie<b class="brand-accent">List</b><i class="brand-dot">.</i></span></a>`+
          `<div class="starter-top-actions">`+
            (!state.user ? `<button type="button" class="starter-top-link" data-starter-signin>${e(t('signin'))}</button>` : '')+
            `<button type="button" class="starter-top-skip" data-starter-skip>${e(t('starterSkipForNow'))}</button>`+
          `</div>`+
        `</div>`+
        `<div class="starter-hero-copy">`+
          `<h1>${e(t('starterHeroTitle'))}</h1>`+
          `<p>${e(t('starterHeroP'))}</p>`+
        `</div>`+
        `<div class="starter-controls">`+
          `<form class="starter-search-bar" role="search" data-starter-search-form>`+
            `<span class="starter-search-icon" aria-hidden="true">⌕</span>`+
            `<input id="web-starter-search" type="search" autocomplete="off" maxlength="120" aria-label="${e(t('starterSearchLabel'))}" placeholder="${e(t('starterSearchPh'))}" data-starter-search>`+
            `<button type="button" class="starter-search-clear" data-starter-search-clear aria-label="${e(t('starterSearchClear'))}" hidden>×</button>`+
          `</form>`+
          `<div class="starter-tabs" role="tablist" aria-label="${e(t('starterCategoriesAria'))}">`+
            `<button type="button" role="tab" class="starter-tab" data-starter-tab="popular" aria-selected="true" tabindex="0">🔥 ${e(t('starterTabPopular'))}</button>`+
            `<button type="button" role="tab" class="starter-tab" data-starter-tab="classics" aria-selected="false" tabindex="-1">⭐ ${e(t('starterTabClassics'))}</button>`+
            `<button type="button" role="tab" class="starter-tab" data-starter-tab="trending" aria-selected="false" tabindex="-1">🎬 ${e(t('starterTabTrending'))}</button>`+
            (lm.hasLocalCinema ? `<button type="button" role="tab" class="starter-tab" data-starter-tab="local" aria-selected="false" tabindex="-1">${e(lm.localCinemaLabel)}</button>` : '')+
          `</div>`+
        `</div>`+
      `</div></header>`+
      `<section class="starter-stage"><p class="starter-status-note" data-starter-note role="status" aria-live="polite" hidden></p><div class="starter-grid" data-starter-grid aria-live="polite" aria-busy="true"></div><div class="starter-more-wrap" data-starter-more-wrap hidden><button type="button" class="button secondary" data-starter-more>${e(t('starterLoadMore'))}</button></div></section>`+
      `<footer class="starter-dock"><div class="starter-dock-inner">`+
        `<div class="starter-dock-summary"><div class="starter-dock-thumbs" data-starter-thumbs aria-hidden="true"></div><div class="starter-dock-text"><strong data-starter-count></strong><small data-starter-hint></small></div></div>`+
        `<div class="starter-dock-actions"><button type="button" class="button secondary starter-dock-skip" data-starter-skip>${e(t('starterSkip'))}</button><button type="button" class="starter-save-btn" data-starter-save disabled>${e(t('starterGoLibrary'))}</button></div>`+
      `</div></footer>`+
    `</div>`;

    const root=main.querySelector('#web-starter-picker');
    const grid=root.querySelector('[data-starter-grid]');
    const tabs=Array.from(root.querySelectorAll('[data-starter-tab]'));
    const searchInput=root.querySelector('[data-starter-search]');
    const searchClear=root.querySelector('[data-starter-search-clear]');
    const searchForm=root.querySelector('[data-starter-search-form]');
    const moreBtn=root.querySelector('[data-starter-more]');
    const saveBtn=root.querySelector('[data-starter-save]');

    function selectTab(nextTab,focusTab=false){
      activeTab=nextTab;
      activeQuery='';
      if(searchInput)searchInput.value='';
      if(searchClear)searchClear.hidden=true;
      tabs.forEach(btn=>{
        const on=btn.dataset.starterTab===nextTab;
        btn.setAttribute('aria-selected',String(on));
        btn.tabIndex=on ? 0 : -1;
        if(on){
          if(focusTab)btn.focus();
          btn.scrollIntoView?.({block:'nearest',inline:'nearest'});
        }
      });
      load(root,{page:1,append:false});
    }

    tabs.forEach((btn,idx)=>{
      btn.addEventListener('click',()=>selectTab(btn.dataset.starterTab,false));
      btn.addEventListener('keydown',ev=>{
        if(ev.key==='ArrowRight' || ev.key==='ArrowLeft'){
          ev.preventDefault();
          const nextIdx=(idx+(ev.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
          tabs[nextIdx].focus();
        }else if(ev.key==='Home'){ev.preventDefault();tabs[0].focus();}
        else if(ev.key==='End'){ev.preventDefault();tabs[tabs.length-1].focus();}
        else if(ev.key==='Enter' || ev.key===' '){ev.preventDefault();selectTab(btn.dataset.starterTab,true);}
      });
    });

    grid.addEventListener('click',ev=>{
      const wlBtn=ev.target.closest('[data-starter-watchlist]');
      if(wlBtn){
        ev.stopPropagation();
        const id=Number(wlBtn.dataset.starterWatchlist);
        const cur=selected.get(id)?.status;
        if(cur==='Watchlist')selected.delete(id);
        else{const m=filmIndex.get(id);if(m)selected.set(id,{...m,status:'Watchlist'});}
        syncCard(root,id);updateDock(root);
        return;
      }
      const toggleBtn=ev.target.closest('[data-starter-toggle]');
      const card=ev.target.closest('[data-starter-card]');
      const id=Number(toggleBtn?.dataset.starterToggle || card?.dataset.starterCard);
      if(!id)return;
      const cur=selected.get(id)?.status;
      if(cur==='Watched')selected.delete(id);
      else{const m=filmIndex.get(id);if(m)selected.set(id,{...m,status:'Watched'});}
      syncCard(root,id);updateDock(root);
    });

    searchForm?.addEventListener('submit',ev=>{
      ev.preventDefault();
      clearTimeout(searchTimer);
      activeQuery=(searchInput?.value || '').trim();
      if(searchClear)searchClear.hidden=!activeQuery;
      load(root,{page:1,append:false});
    });
    searchInput?.addEventListener('input',()=>{
      const val=searchInput.value.trim();
      if(searchClear)searchClear.hidden=!val;
      clearTimeout(searchTimer);
      searchTimer=setTimeout(()=>{
        if(val===activeQuery)return;
        activeQuery=val;
        load(root,{page:1,append:false});
      },260);
    });
    searchClear?.addEventListener('click',()=>{
      searchInput.value='';searchClear.hidden=true;activeQuery='';searchInput.focus();
      load(root,{page:1,append:false});
    });
    moreBtn?.addEventListener('click',()=>{if(hasMore)load(root,{page:currentPage+1,append:true});});

    root.querySelector('[data-starter-signin]')?.addEventListener('click',()=>{
      markWebStarterSeen();
      openAuth('signin');
    });

    root.querySelectorAll('[data-starter-skip]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        markWebStarterSeen();
        setGuestMode(true);
        if(onStarterDone)onStarterDone([]);
        else navigate('/library');
      });
    });

    saveBtn?.addEventListener('click',async()=>{
      if(saving || selected.size===0)return;
      saving=true;
      saveBtn.disabled=true;
      saveBtn.textContent=t('starterSaving');
      try{
        const owner=state.owner;
        const nLang=normalizeLang(state.lang);
        if(owner==='guest')setGuestMode(true);
        const items=Array.from(selected.values());
        for(const item of items){
          await store.add(owner,item.id);
          await store.edit(owner,'tmdb:'+item.id,{status:item.status});
          if(item.poster_path || item.title){
            const metaPayload={
              id:item.id,
              title:item.title,
              original_title:item.original_title || item.title,
              original_language:item.original_language || 'en',
              poster_path:item.poster_path,
              backdrop_path:item.backdrop_path,
              release_date:item.release_date || (item.year ? `${item.year}-01-01` : ''),
              vote_average:item.vote_average || 0,
              genre_ids:item.genre_ids || [],
            };
            const metaLang=(nLang!=='en' && (item.original_language===nLang || state.titleMode==='localized')) ? nLang : 'en';
            await store.cacheMetadata(metaLang+':'+item.id,metaPayload);
          }
        }
        markWebStarterSeen();
        invalidateRecommendations?.(owner);
        queueSync?.();
        toast(t('starterAddedToast').replace('{n}',String(items.length)));
        if(onStarterDone)onStarterDone(items);
        else navigate('/library');
      }catch(err){
        toast(t('starterSaveFailed'));
      }finally{
        saving=false;
        updateDock(root);
      }
    });

    updateDock(root);
    await load(root,{page:1,append:false});
  }

  return {renderStarter};
}
