import {createRecommender} from './recommendation-catalog.mjs';
import {GENRES} from './recommendation-model.mjs';
import {socialQuery,socialCursor,socialPage} from './social-model.mjs';
import {displayMovieTitle} from './library-model.mjs';
import {flagHtml} from './country-flags.mjs';
import {genreLabel,intlLocale,normalizeLang,tmdbLang} from './locales-meta.mjs';
const freqByMode={familiar:'88.4 MHz',balanced:'96.2 MHz',explore:'104.8 MHz'};

export function createCommunityPages({state,store,api,bgApi=api,t,e,image,card,render,navigate,errorText,toast,reviewsUi,followsUi,catalog}){
  const recommender=createRecommender(store,api);
  const bgRecommender=bgApi===api ? recommender : createRecommender(store,bgApi);
  let mode='balanced',refresh=false,requestNumber=0;
  const REC_TTL=12*60*60*1000,SOCIAL_TTL=2*60*1000;
  const BUFFER_PREFIX='rec-buffer-v2:';
  const recCache=new Map(),recInflight=new Map();
  const nextCache=new Map(),nextInflight=new Map();
  const socialCache=new Map(),socialInflight=new Map();
  const warmedKeys=new Set();
  const date=value=>new Intl.DateTimeFormat(intlLocale(state.lang),{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'));
  const skeleton=(label='recommendLoading')=>`<div class="recommendation-loading" role="status"><span class="spinner"></span><p>${t(label)}</p></div>`;
  const currentTitleMode=()=>state.titleMode || 'original';
  const cacheKeyFor=(owner,reqMode,lang,tMode)=>`${owner}:${reqMode}:${lang}:${tMode}`;

  async function readBuffer(owner){
    try{return (await store.pref(BUFFER_PREFIX+owner)) || {};}catch{return {};}
  }
  async function writeBuffer(owner,data){
    try{await store.pref(BUFFER_PREFIX+owner,data);}catch{}
  }
  function filterResultAgainstWork(result,work){
    if(!result || !Array.isArray(result.movies))return null;
    const excluded=new Set([
      ...Object.entries(work?.entries || {}).filter(([,entry])=>entry?.data && !entry.data.deleted_at).map(([k])=>k.startsWith('tmdb:')?Number(k.slice(5)):0).filter(Boolean),
      ...((work?.recommendations?.dismissed) || []),
    ]);
    const source=Array.isArray(result.reserve) && result.reserve.length ? result.reserve : result.movies;
    const localizedById=new Map(result.movies.map(m=>[m.id,m]));
    const kept=source.filter(m=>m?.id && !excluded.has(m.id)).slice(0,10).map(m=>localizedById.get(m.id) || m);
    if(kept.length<10 && source.length>=10)return null;
    return {...result,movies:kept};
  }

  function invalidateRecommendations(owner=state.owner,{clearCurrent=false}={}){
    for(const key of [...recCache.keys()])if(key.startsWith(owner+':'))recCache.delete(key);
    for(const key of [...nextCache.keys()])if(key.startsWith(owner+':'))nextCache.delete(key);
    for(const key of [...warmedKeys])if(key.startsWith(owner+':'))warmedKeys.delete(key);
    readBuffer(owner).then(buf=>{
      let dirty=false;
      for(const m of Object.keys(buf)){
        if(clearCurrent){delete buf[m];dirty=true;}
        else if(buf[m]?.next){buf[m].next=null;dirty=true;}
      }
      if(dirty)return writeBuffer(owner,buf);
    }).catch(()=>{});
  }

  function scheduleNextBuffer(owner,reqMode,lang,tMode,avoidIds=[]){
    if(typeof navigator!=='undefined' && !navigator.onLine)return Promise.resolve(null);
    const key=cacheKeyFor(owner,reqMode,lang,tMode);
    const hit=nextCache.get(key);
    if(hit && hit.expires>Date.now())return Promise.resolve(hit.result);
    const pending=nextInflight.get(key);
    if(pending)return pending;
    const task=bgRecommender.prepareNext(owner,{mode:reqMode,lang,titleMode:tMode,isCurrent:()=>true,avoidIds,fetchOverviews:normalizeLang(lang)!=='en'}).then(async result=>{
      if(result && result.movies?.length && !result.unavailable){
        const entry={...result,lang,titleMode:tMode,savedAt:Date.now()};
        nextCache.set(key,{result:entry,expires:Date.now()+REC_TTL});
        const buf=await readBuffer(owner);
        buf[reqMode]={...(buf[reqMode] || {}),next:entry};
        await writeBuffer(owner,buf);
        return entry;
      }
      return null;
    }).catch(()=>null).finally(()=>{
      if(nextInflight.get(key)===task)nextInflight.delete(key);
    });
    nextInflight.set(key,task);
    return task;
  }

  async function saveCurrentBuffer(owner,reqMode,lang,tMode,result){
    if(!result || !result.movies?.length)return;
    const key=cacheKeyFor(owner,reqMode,lang,tMode);
    const entry={...result,lang,titleMode:tMode,savedAt:Date.now()};
    recCache.set(key,{result:entry,expires:Date.now()+REC_TTL});
    const buf=await readBuffer(owner);
    buf[reqMode]={...(buf[reqMode] || {}),current:entry};
    await writeBuffer(owner,buf);
  }

  async function loadRecommendationsData(owner,reqMode,lang,tMode,forceRefresh,isCurrent,{background=false}={}){
    const key=cacheKeyFor(owner,reqMode,lang,tMode);
    const now=Date.now();
    if(!forceRefresh){
      const hit=recCache.get(key);
      if(hit && hit.expires>now){
        const work=await store.read(owner);
        const filtered=filterResultAgainstWork(hit.result,work);
        if(filtered && filtered.movies.length){
          recommender.adoptBuffer(owner,reqMode,hit.result);
          return filtered;
        }
        recCache.delete(key);
      }
      // Check persistent IndexedDB buffer so reopening / F5 renders in 0ms without TMDB requests.
      const buf=await readBuffer(owner);
      const savedCurrent=buf[reqMode]?.current;
      if(savedCurrent && savedCurrent.lang===lang && savedCurrent.titleMode===tMode && (now - (savedCurrent.savedAt || 0))<REC_TTL){
        const work=await store.read(owner);
        const filtered=filterResultAgainstWork(savedCurrent,work);
        if(filtered && filtered.movies.length){
          recCache.set(key,{result:savedCurrent,expires:now+REC_TTL});
          recommender.adoptBuffer(owner,reqMode,savedCurrent);
          // Warm the next buffer silently if not already queued.
          if(!buf[reqMode]?.next)scheduleNextBuffer(owner,reqMode,lang,tMode,filtered.movies.map(m=>m.id));
          return filtered;
        }
      }
      const pending=recInflight.get(key);
      if(pending)return pending;
    }else{
      // On explicit "New suggestions", consume pre-prepared double-buffer if valid.
      let candidate=nextCache.get(key)?.result || null;
      if(!candidate && nextInflight.has(key)){
        candidate=await nextInflight.get(key);
      }
      if(!candidate){
        const buf=await readBuffer(owner);
        const savedNext=buf[reqMode]?.next;
        if(savedNext && savedNext.lang===lang && savedNext.titleMode===tMode && (now - (savedNext.savedAt || 0))<REC_TTL){
          candidate=savedNext;
        }
      }
      if(candidate){
        const work=await store.read(owner);
        const filtered=filterResultAgainstWork(candidate,work);
        if(filtered && filtered.movies.length){
          nextCache.delete(key);
          const promoted={...filtered,lang,titleMode:tMode,savedAt:Date.now()};
          recCache.set(key,{result:promoted,expires:Date.now()+REC_TTL});
          recommender.adoptBuffer(owner,reqMode,promoted);
          await recommender.recordHistory(owner,reqMode,promoted.movies.map(m=>m.id));
          const buf=await readBuffer(owner);
          buf[reqMode]={current:promoted,next:null};
          await writeBuffer(owner,buf);
          // Immediately prepare the following batch in the background.
          scheduleNextBuffer(owner,reqMode,lang,tMode,promoted.movies.map(m=>m.id));
          return promoted;
        }
      }
    }
    const engine=background ? bgRecommender : recommender;
    const task=engine.recommend(owner,{mode:reqMode,lang,titleMode:tMode,refresh:forceRefresh,isCurrent:()=>true,fetchOverviews:normalizeLang(lang)!=='en'}).then(async result=>{
      await saveCurrentBuffer(owner,reqMode,lang,tMode,result);
      // After current picks are ready, silently prepare the next 24-film lookahead batch.
      if(!result.unavailable)scheduleNextBuffer(owner,reqMode,lang,tMode,(result.movies || []).map(m=>m.id));
      return result;
    }).finally(()=>{
      if(recInflight.get(key)===task)recInflight.delete(key);
    });
    if(!forceRefresh)recInflight.set(key,task);
    return task;
  }

  function loadSocialData(kind,query,cursor,{background=false}={}){
    const params=new URLSearchParams({view:kind,q:query});
    if(cursor)params.set('cursor',cursor);
    const key=params.toString();
    const now=Date.now();
    if(!cursor && !query){
      const hit=socialCache.get(key);
      if(hit && hit.expires>now)return Promise.resolve(hit.page);
      const pending=socialInflight.get(key);
      if(pending)return pending;
    }
    const client=background ? bgApi : api;
    const task=client('social?'+params).then(raw=>{
      const page=socialPage(raw,kind);
      if(!cursor && !query)socialCache.set(key,{page,expires:Date.now()+SOCIAL_TTL});
      return page;
    }).finally(()=>{
      if(socialInflight.get(key)===task)socialInflight.delete(key);
    });
    if(!cursor && !query)socialInflight.set(key,task);
    return task;
  }

  function prewarm(target='all'){
    if(typeof navigator!=='undefined' && !navigator.onLine)return Promise.resolve();
    const owner=state.owner,lang=state.lang,tMode=currentTitleMode();
    const tasks=[];
    if(target==='social' || target==='all'){
      tasks.push(loadSocialData('people','',null,{background:true}).catch(()=>{}));
    }
    if(target==='recommendations' || target==='all'){
      const warmKey=cacheKeyFor(owner,mode,lang,tMode);
      if(!warmedKeys.has(warmKey)){
        warmedKeys.add(warmKey);
        tasks.push(loadRecommendationsData(owner,mode,lang,tMode,false,()=>true,{background:true}).catch(()=>{
          warmedKeys.delete(warmKey);
        }));
      }
    }
    return Promise.all(tasks);
  }

  function recommendationCard(m,work,idx){
    const key='tmdb:'+m.id,entry=work.entries[key],saved=entry && !entry.data.deleted_at;
    const title=displayMovieTitle(m,'TMDB #'+m.id,{mode:state.titleMode || 'original',lang:state.lang});
    const year=m.release_date?.slice(0,4) || '';
    const scorePct=m.vote_average ? Math.round(Number(m.vote_average)*10) : null;
    const poster=image(m.poster_path,'w342');
    const backdrop=image(m.backdrop_path,'w780') || poster;
    const genres=(m.genre_ids || []).filter(id=>GENRES[id]).slice(0,3).map(id=>`<span class="genre-tag">${e(genreLabel(id,state.lang))}</span>`).join('');
    const reason=m.liked_title?t('recommendShared').replace('{title}',m.liked_title):t('recommendDiscovery');
    const rankNum=String(idx+1).padStart(2,'0');
    const dealCls=`deal-card deal-${Math.min(8,idx+1)}`;
    return `<article class="recommendation-item festival-card ${dealCls} ${backdrop?'has-rec-backdrop':''}">`+
      (backdrop ? `<div class="rec-card-backdrop" aria-hidden="true"><img src="${backdrop}" alt="" loading="lazy"></div>` : '')+
      `<span class="rec-rank-stamp" aria-hidden="true">#${rankNum}</span>`+
      `<div class="rec-card-body">`+
        `<button type="button" class="rec-card-poster" data-movie="${m.id}" aria-label="${e(title)}">${poster ? `<img src="${poster}" alt="${e(title)}" loading="lazy">` : `<span class="poster-fallback">${e(title)}</span>`}</button>`+
        `<div class="rec-card-info">`+
          `<div class="rec-card-kicker"><span class="dot"></span>${e([year,scorePct?`TMDB ${scorePct}%`:''].filter(Boolean).join(' · ') || 'TMDB')}</div>`+
          `<h3><button type="button" class="plain-title" data-movie="${m.id}">${e(title)}</button></h3>`+
          (genres ? `<div class="recommendation-tags">${genres}</div>` : '')+
          `<div class="rec-match-pill">✦ ${e(m.recommendation_highlight ? t('classicBadge') : reason)}</div>`+
          `<p class="rec-card-overview" data-rec-overview="${m.id}">${e(m.overview || '')}</p>`+
          `<div class="rec-primary-action">`+
            (saved
              ? `<button type="button" class="rec-cta-btn is-saved" data-movie="${m.id}">✓ ${e(t('saved'))}</button>`
              : `<button type="button" class="rec-cta-btn" data-add="${m.id}">+ ${e(t('add'))}</button>`)+
          `</div>`+
        `</div>`+
      `</div>`+
      `<div class="rec-decision-bar">`+
        (!saved ? `<button type="button" class="rec-decision-btn" data-add-watched="${m.id}">${e(t('markWatchedShort'))}</button>` : `<span></span>`)+
        `<button type="button" class="rec-decision-btn is-dismiss" data-recommendation-owner="${e(state.owner)}" data-hide-recommendation="${m.id}">${e(t('notInterested'))}</button>`+
      `</div>`+
    `</article>`;
  }

  const freqNumByMode={familiar:88.4,balanced:96.2,explore:104.8};
  let webFreqRaf=0,webTuningTimer=0;
  function animateWebRadioFreq(tuner,nextMode){
    if(!tuner)return;
    tuner.dataset.activeMode=nextMode;
    tuner.querySelectorAll('[data-recommendation-mode]').forEach(b=>{
      const on=b.dataset.recommendationMode===nextMode;
      b.classList.toggle('selected',on);
      b.setAttribute('aria-pressed',String(on));
    });
    const el=tuner.querySelector('[data-tuner-freq]');
    const target=freqNumByMode[nextMode] || 96.2;
    const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(el){
      cancelAnimationFrame(webFreqRaf);
      const cur=parseFloat(el.textContent);
      if(reduce || Number.isNaN(cur) || Math.abs(cur-target)<0.05){
        el.textContent=target.toFixed(1);
      }else{
        const t0=performance.now(),dur=440;
        const step=now=>{
          const p=Math.min(1,(now-t0)/dur),ease=1-Math.pow(1-p,3);
          el.textContent=(cur+(target-cur)*ease).toFixed(1);
          if(p<1)webFreqRaf=requestAnimationFrame(step);
          else el.textContent=target.toFixed(1);
        };
        webFreqRaf=requestAnimationFrame(step);
      }
    }
    if(!reduce){
      clearTimeout(webTuningTimer);
      tuner.classList.remove('is-tuning');
      void tuner.offsetWidth;
      tuner.classList.add('is-tuning');
      webTuningTimer=setTimeout(()=>tuner.classList.remove('is-tuning'),560);
    }
  }

  function tunerMarkup(){
    const curFreq=(freqNumByMode[mode] || 96.2).toFixed(1);
    return `<section class="discovery-tuner fm-radio-console" data-discovery-tuner data-active-mode="${mode}">`+
      `<div class="fm-radio-top">`+
        `<div class="fm-radio-brand"><span class="fm-onair-dot" aria-hidden="true"></span><span class="fm-radio-kicker">${e(t('radioKicker'))}</span></div>`+
        `<div class="fm-radio-telemetry"><div class="fm-signal-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div><div class="fm-freq-screen" aria-live="polite"><strong class="fm-freq-value" data-tuner-freq>${curFreq}</strong><span class="fm-freq-unit">MHz</span></div></div>`+
      `</div>`+
      `<div class="fm-radio-deck">`+
        `<div class="fm-band-glass" aria-hidden="true">`+
          `<div class="fm-band-scale"><span>86</span><span>88</span><span>90</span><span>92</span><span>94</span><span>96</span><span>98</span><span>100</span><span>102</span><span>104</span><span>106</span><span>108</span></div>`+
          `<div class="fm-band-ticks"></div>`+
          `<div class="fm-station-markers"><i class="fm-marker is-m1"></i><i class="fm-marker is-m2"></i><i class="fm-marker is-m3"></i></div>`+
          `<div class="fm-needle-rail"><div class="fm-needle-carriage"><span class="fm-needle-beam"></span><span class="fm-needle-head"></span></div></div>`+
        `</div>`+
        `<button type="button" class="fm-rotary-knob" data-radio-cycle title="${e(t('radioTuneTitle'))}" aria-label="${e(t('radioTuneAria'))}"><span class="fm-knob-ring" aria-hidden="true"></span><span class="fm-knob-cap" aria-hidden="true"><i class="fm-knob-notch"></i></span><span class="fm-knob-label">TUNE</span></button>`+
      `</div>`+
      `<div class="tuner-stations">`+
        [['familiar','CH 01 · 88.4 MHz'],['balanced','CH 02 · 96.2 MHz'],['explore','CH 03 · 104.8 MHz']].map(([k,code])=>
          `<button type="button" class="tuner-station-btn ${mode===k?'selected':''}" data-recommendation-mode="${k}" aria-pressed="${mode===k}">`+
            `<span class="tuner-station-code">${code}</span><strong>${e(t('mode_'+k))}</strong>`+
          `</button>`
        ).join('')+
      `</div>`+
    `</section>`;
  }

  async function hydrateCardOverviews(movies,isCurrent,owner,reqMode,lang,tMode){
    if(typeof navigator!=='undefined' && !navigator.onLine)return;
    const nLang=normalizeLang(lang);
    const isLocalized=nLang!=='en';
    const need=movies.filter(m=>{
      if(!m?.id || m.overview_checked===nLang)return false;
      if(isLocalized)return m.overview_lang!==nLang || !m.overview;
      return !m.overview;
    });
    if(!need.length)return;
    const apiLang=tmdbLang(nLang);
    let updated=false;
    for(let n=0;n<need.length;n+=4){
      if(!isCurrent())return;
      const batch=await Promise.allSettled(need.slice(n,n+4).map(async m=>{
        let cached=await store.metadata(nLang+':'+m.id);
        let text=(cached?.overview || '').trim();
        let backdrop=cached?.backdrop_path || m.backdrop_path || null;
        const freshCached=isLocalized ? cached?.localized_language===nLang : Boolean(text);
        if(!freshCached){
          const remote=await bgApi(`catalog/movie/${m.id}?language=${apiLang}`);
          if(remote?.id===m.id){
            const payload=isLocalized ? {...remote,localized_language:nLang} : remote;
            await store.cacheMetadata(nLang+':'+m.id,payload);
            text=(remote.overview || '').trim();
            backdrop=remote.backdrop_path || backdrop;
          }
        }
        const gotLocalized=isLocalized && Boolean(text);
        if(!text && isLocalized && !m.overview){
          const enCached=await store.metadata('en:'+m.id);
          text=(enCached?.overview || '').trim();
          if(!text){
            const enRemote=await bgApi(`catalog/movie/${m.id}?language=en-US`);
            if(enRemote?.id===m.id){
              await store.cacheMetadata('en:'+m.id,enRemote);
              text=(enRemote.overview || '').trim();
              backdrop=enRemote.backdrop_path || backdrop;
            }
          }
        }
        return {m,text,backdrop,gotLocalized};
      }));
      if(!isCurrent())return;
      for(const res of batch){
        if(res.status!=='fulfilled')continue;
        const {m,text,backdrop,gotLocalized}=res.value;
        m.overview_checked=nLang;
        if(text && text!==m.overview){
          m.overview=text;
          m.overview_lang=gotLocalized ? nLang : 'en';
          updated=true;
          const el=document.querySelector(`[data-rec-overview="${m.id}"]`);
          if(el)el.textContent=text;
        }
        if(backdrop && !m.backdrop_path){
          m.backdrop_path=backdrop;
          updated=true;
        }
      }
    }
    if(updated){
      const key=cacheKeyFor(owner,reqMode,nLang,tMode);
      const hit=recCache.get(key);
      if(hit)await saveCurrentBuffer(owner,reqMode,nLang,tMode,hit.result);
    }
  }

  async function recommendations(view){
    const owner=state.owner,number=++requestNumber,tMode=currentTitleMode();
    const isCurrent=()=>state.view===view && owner===state.owner && number===requestNumber;
    const requestedRefresh=refresh;refresh=false;
    const cacheKey=cacheKeyFor(owner,mode,state.lang,tMode);
    const hasWarm=!requestedRefresh && (recCache.get(cacheKey)?.expires || 0)>Date.now();
    const existingTuner=document.querySelector('#main .fm-radio-console');
    if(existingTuner && document.querySelector('#recommendation-results')){
      animateWebRadioFreq(existingTuner,mode);
      const hint=document.querySelector('.recommendation-mode-hint');
      if(hint)hint.textContent=t('modeHint_'+mode);
      const resBox=document.querySelector('#recommendation-results');
      if(resBox){
        resBox.setAttribute('aria-busy',hasWarm?'false':'true');
        if(!hasWarm)resBox.innerHTML=skeleton();
      }
    }else{
      document.querySelector('#main').innerHTML=`<div class="page-head"><div class="eyebrow"><span class="dot"></span>${t('recommendEyebrow')}</div><h1>${t('recommendTitle')}</h1><p>${t('recommendIntro')}</p></div>${tunerMarkup()}<div class="recommendation-toolbar"><p class="form-hint recommendation-mode-hint">${t('modeHint_'+mode)}</p><button class="button secondary small" data-refresh-recommendations>✦ ${t('newSuggestions')} ↻</button></div><section id="recommendation-results" aria-live="polite" aria-busy="${hasWarm?'false':'true'}">${hasWarm?'':skeleton()}</section><div class="section"></div>`;
    }
    const refreshButton=document.querySelector('[data-refresh-recommendations]');refreshButton.disabled=!hasWarm;
    try{
      const minSpinMs=requestedRefresh ? (matchMedia('(prefers-reduced-motion: reduce)').matches ? 150 : 550) : 0;
      const [result]=await Promise.all([
        loadRecommendationsData(owner,mode,state.lang,tMode,requestedRefresh,isCurrent),
        minSpinMs ? new Promise(resolve=>setTimeout(resolve,minSpinMs)) : Promise.resolve(),
      ]);
      if(!isCurrent())return;
      const work=await store.read(owner);
      const changed=result.profile_changed?`<div class="info-banner">${t('recommendChanged')}</div>`:'';
      const warning=result.unavailable?`<p class="form-hint recommendation-notice">${t('recommendLimited')}</p>`:'';
      const prefs=work.recommendations || {},hidden=Array.isArray(prefs.dismissed)?prefs.dismissed:[];
      const recentHidden=hidden.slice(-30).reverse();
      const hiddenMeta=recentHidden.length && store.metadataBatch ? await store.metadataBatch(recentHidden.flatMap(id=>[state.lang+':'+id,'recommendation-features:'+id])) : null;
      const hiddenRows=hiddenMeta ? recentHidden.map(id=>({id,movie:hiddenMeta[state.lang+':'+id] || hiddenMeta['recommendation-features:'+id]})) : await Promise.all(recentHidden.map(async id=>({id,movie:await store.metadata(state.lang+':'+id) || await store.metadata('recommendation-features:'+id)})));
      if(!isCurrent())return;
      const restore=hidden.length?`<details class="hidden-suggestions"><summary>${t('hiddenSuggestions')} (${hidden.length})</summary><p>${t('hiddenExplanation')}</p><button class="quiet red" data-recommendation-owner="${e(owner)}" data-restore-all-recommendations>${t('restoreAllSuggestions')}</button>${hiddenRows.map(row=>`<div><span>${e(row.movie?.title || 'TMDB #'+row.id)}</span><button class="quiet red" data-recommendation-owner="${e(owner)}" data-restore-recommendation="${row.id}">${t('showAgain')}</button></div>`).join('')}</details>`:'';
      const container=document.querySelector('#recommendation-results');
      container.innerHTML=changed+warning+(result.movies.length?`<div class="movie-grid recommendation-grid">${result.movies.map((m,i)=>recommendationCard(m,work,i)).join('')}</div>`:`<div class="empty"><h2>${t('recommendEmpty')}</h2><p>${t('recommendEmptyP')}</p><a class="button secondary" href="/discover" data-route>${t('browse')} →</a></div>`)+restore;
      container.setAttribute('aria-busy','false');
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        container.querySelectorAll('.deal-card').forEach((node,i)=>{
          node.animate([{opacity:0,transform:'translateY(16px) scale(0.96)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:400,delay:Math.min(i*45,320),easing:'cubic-bezier(0.22,1,0.36,1)',fill:'both'});
        });
      }
      const curLang=normalizeLang(state.lang);
      for(const m of result.movies){
        const metaKey=(curLang!=='en' && m.overview_lang===curLang) ? curLang+':'+m.id : (curLang==='en' ? 'en:'+m.id : null);
        if(metaKey){
          const existing=await store.metadata(metaKey);
          if(curLang!=='en' && existing?.localized_language===curLang)continue;
          await store.cacheMetadata(metaKey,{id:m.id,title:m.title,poster_path:m.poster_path,backdrop_path:m.backdrop_path,overview:m.overview,genre_ids:m.genre_ids,release_date:m.release_date,vote_average:m.vote_average,...(curLang!=='en'?{localized_language:curLang}:{})});
        }
      }
      hydrateCardOverviews(result.movies,isCurrent,owner,mode,state.lang,tMode).catch(()=>{});
    }catch(error){
      if(isCurrent()){
        document.querySelector('#recommendation-results').innerHTML=`<div class="empty"><h2>${t('recommendEmpty')}</h2><p>${e(errorText(error))}</p><a class="button secondary" href="/library" data-route>${t('openLibrary')}</a></div>`;
        document.querySelector('#recommendation-results').setAttribute('aria-busy','false');
      }
    }finally{if(isCurrent())refreshButton.disabled=false;}
  }

  const memberCard=row=>`<article class="member-card-shell"><a class="member-card" href="/u/${e(row.username)}"><img class="medallion-avatar" src="/assets/avatars/${e(row.avatar_id)}.svg" alt="" width="68" height="68"><div><strong class="social-name-row"><span>${e(row.display_name || row.username)}</span>${flagHtml(row.country_code,'sm',state.lang)}</strong><span>@${e(row.username)}</span></div><span class="member-arrow" aria-hidden="true">↗</span></a><div class="member-follow-slot" data-social-follow-slot="${e(row.username)}"></div></article>`;
  const activityCard=(row,m)=>`<article class="activity-card"><a class="activity-person" href="/u/${e(row.username)}"><img class="medallion-avatar" src="/assets/avatars/${e(row.avatar_id)}.svg" alt="" width="36" height="36"><div><strong class="social-name-row"><span>${e(row.display_name || row.username)}</span>${flagHtml(row.country_code,'xs',state.lang)}</strong><span>@${e(row.username)}</span></div></a><a class="activity-film" href="/movie/${row.tmdb_id}" data-route>${image(m.poster_path)?`<img src="${image(m.poster_path)}" alt="" width="72" height="108" loading="lazy">`:`<span class="activity-placeholder">${row.tmdb_id}</span>`}<div><span class="activity-watched">${t('watched')}</span><h3>${e(displayMovieTitle(m,'TMDB #'+row.tmdb_id,{mode:state.titleMode || 'original',lang:state.lang}))}</h3><p>${e(date(row.watched_date))}${row.rating?` <span class="card-rating">· ★ ${row.rating}/10</span>`:''}</p></div></a></article>`;

  async function social(view){
    const params=new URLSearchParams(location.search),rawView=params.get('view');
    const kind=rawView==='week'?'week':rawView==='feed'?'feed':'people';
    const query=socialQuery(params.get('q') || '');
    const cursor=params.get('cursor') || null;
    const tabURL=tab=>tab==='feed' ? ('/feed'+(query?'?'+new URLSearchParams({q:query}):'')) : ('/social?'+new URLSearchParams({view:tab,q:query}));
    const cacheKey=new URLSearchParams({view:kind,q:query}).toString();
    const hasWarm=kind!=='feed' && !cursor && !query && (socialCache.get(cacheKey)?.expires || 0)>Date.now();
    document.querySelector('#main').innerHTML=`<div class="page-head"><div class="eyebrow"><span class="dot"></span>${t('socialEyebrow')}</div><h1>${t('socialTitle')}</h1><p>${t('socialIntro')}</p></div><div class="toolbar social-toolbar"><div class="tabs"><a class="tab ${kind==='people'?'selected':''}" href="${e(tabURL('people'))}" data-route ${kind==='people'?'aria-current="page"':''}>${t('socialPeople')}</a><a class="tab ${kind==='week'?'selected':''}" href="${e(tabURL('week'))}" data-route ${kind==='week'?'aria-current="page"':''}>${t('socialWeek')}</a><a class="tab ${kind==='feed'?'selected':''}" href="${e(tabURL('feed'))}" data-route ${kind==='feed'?'aria-current="page"':''}>${t('socialFeed')}</a></div><form id="social-search-form" class="search-box"><input name="query" value="${e(query)}" placeholder="${t('socialSearch')}" aria-label="${t('socialSearch')}" maxlength="60"><button aria-label="${t('searchButton')}">⌕</button></form></div><p class="form-hint social-privacy">${t('socialPrivacy')}</p><section id="social-results" aria-live="polite" aria-busy="${hasWarm?'false':'true'}">${hasWarm?'':skeleton('socialLoading')}</section><div class="section"></div>`;
    if(kind==='feed' && reviewsUi){
      const tag=params.get('tag') || '';
      const rawMovie=params.get('tmdb_id') || '';
      const tmdbId=/^[1-9]\d{0,9}$/.test(rawMovie) ? Number(rawMovie) : null;
      await reviewsUi.renderReviewFeed(document.querySelector('#social-results'),{query,tag,tmdbId,cursor,view,catalogFn:catalog,basePath:'/social'});
      return;
    }
    try{
      const page=await loadSocialData(kind,query,cursor);if(view!==state.view)return;
      const next=page.next_cursor?`<div class="social-pagination"><a class="button secondary small" href="/social?${e(new URLSearchParams({view:kind,q:query,cursor:socialCursor(kind,query,page.next_cursor)}).toString())}" data-route>${t('nextPage')} →</a></div>`:'';
      const range=kind==='week'?`<p class="social-week-range">${e(date(page.week_start))} — ${e(date(page.week_end))}</p>`:'';
      const empty=`<div class="empty"><h2>${t(query?'socialNoMatches':kind==='people'?'socialEmptyPeople':'socialEmptyWeek')}</h2><p>${t(query?'socialTrySearch':kind==='people'?'socialEmptyPeopleP':'socialEmptyWeekP')}</p>${state.user&&!query?`<a class="text-link" href="/profile" data-route>${t('openProfile')} →</a>`:''}</div>`;
      const rows=kind==='people'?page.rows.map(memberCard).join(''):page.rows.map(row=>`<div data-activity-film="${row.tmdb_id}" data-activity-user="${e(row.username)}">${activityCard(row,{})}</div>`).join('');
      document.querySelector('#social-results').innerHTML=range+(page.rows.length?`<div class="${kind==='people'?'member-grid':'activity-grid'}">${rows}</div>`:empty)+next;
      document.querySelector('#social-results').setAttribute('aria-busy','false');
      if(kind==='people')followsUi?.hydrateSocialFollows?.(document.querySelector('#social-results'));
      if(kind==='week')for(let n=0;n<page.rows.length;n+=4){
        if(view!==state.view)return;
        const batch=await Promise.allSettled(page.rows.slice(n,n+4).map(async row=>{
          const nLang=normalizeLang(state.lang);
          const catLang=(nLang!=='en' && state.titleMode==='localized') ? nLang : 'en';
          let movie=await store.metadata(catLang+':'+row.tmdb_id);
          if(!movie){movie=await api(`catalog/movie/${row.tmdb_id}?language=${tmdbLang(catLang)}`);if(movie.id!==row.tmdb_id)throw Error('invalid_response');await store.cacheMetadata(catLang+':'+row.tmdb_id,movie);}
          return {row,movie};
        }));
        if(view!==state.view)return;
        for(const result of batch)if(result.status==='fulfilled'){
          const {row,movie}=result.value,element=document.querySelector(`[data-activity-film="${row.tmdb_id}"][data-activity-user="${row.username}"]`);
          if(element)element.innerHTML=activityCard(row,movie);
        }
        if(batch.every(r=>r.status==='rejected'))break;
      }
    }catch(error){if(view===state.view){document.querySelector('#social-results').innerHTML=`<div class="empty"><h2>${t('socialUnavailable')}</h2><p>${e(errorText(error))}</p><button class="button secondary small" data-retry-community>${t('retry')}</button></div>`;document.querySelector('#social-results').setAttribute('aria-busy','false');}}
  }

  async function feed(view){
    const params=new URLSearchParams(location.search);
    const query=socialQuery(params.get('q') || '');
    const tag=params.get('tag') || '';
    const rawMovie=params.get('tmdb_id') || '';
    const tmdbId=/^[1-9]\d{0,9}$/.test(rawMovie) ? Number(rawMovie) : null;
    const cursor=params.get('cursor') || null;
    document.querySelector('#main').innerHTML=`<div class="page-head"><div class="eyebrow"><span class="dot"></span>${t('feedEyebrow')}</div><h1>${t('feedTitle')}</h1><p>${t('feedIntro')}</p></div><div class="toolbar social-toolbar"><div class="tabs"><a class="tab selected" href="/feed" data-route aria-current="page">${t('socialFeed')}</a><a class="tab" href="/social?view=people" data-route>${t('socialPeople')}</a><a class="tab" href="/social?view=week" data-route>${t('socialWeek')}</a></div><form id="feed-search-form" class="search-box"><input name="query" value="${e(query)}" placeholder="${t('socialSearch')}" aria-label="${t('socialSearch')}" maxlength="60"><button aria-label="${t('searchButton')}">⌕</button></form></div><p class="form-hint social-privacy">${t('feedPrivacy')}</p><section id="feed-results" aria-live="polite" aria-busy="true">${skeleton('loadingReviews')}</section><div class="section"></div>`;
    if(reviewsUi){
      await reviewsUi.renderReviewFeed(document.querySelector('#feed-results'),{query,tag,tmdbId,cursor,view,catalogFn:catalog,basePath:'/feed'});
    }
  }

  async function handleClick(button){
    if(button.dataset.recommendationOwner && button.dataset.recommendationOwner!==state.owner)throw Error('account_changed');
    if(button.hasAttribute('data-radio-cycle')){
      const order=['familiar','balanced','explore'];
      mode=order[(order.indexOf(mode)+1)%order.length];
      await render();
      return true;
    }
    if(button.dataset.recommendationMode){mode=button.dataset.recommendationMode;await render();return true;}
    if(button.hasAttribute('data-refresh-recommendations')){refresh=true;await render();return true;}
    if(button.dataset.hideRecommendation){await recommender.dismiss(state.owner,Number(button.dataset.hideRecommendation));invalidateRecommendations(state.owner);toast(t('suggestionHidden'));await render();return true;}
    if(button.dataset.restoreRecommendation){const id=Number(button.dataset.restoreRecommendation);await store.mutate(state.owner,w=>{if(w.recommendations)w.recommendations.dismissed=w.recommendations.dismissed.filter(v=>v!==id);});invalidateRecommendations(state.owner,{clearCurrent:true});await render();return true;}
    if(button.hasAttribute('data-restore-all-recommendations')){await store.mutate(state.owner,w=>{if(w.recommendations)w.recommendations.dismissed=[];});invalidateRecommendations(state.owner,{clearCurrent:true});await render();return true;}
    if(button.hasAttribute('data-retry-community')){socialCache.clear();invalidateRecommendations(state.owner,{clearCurrent:true});await render();return true;}
    return false;
  }

  async function handleSubmit(form){
    if(form.id==='feed-search-form'){
      const query=socialQuery(new FormData(form).get('query') || '');
      navigate('/feed'+(query ? '?'+new URLSearchParams({q:query}) : ''));
      return true;
    }
    if(form.id!=='social-search-form')return false;
    const rawView=new URLSearchParams(location.search).get('view');
    const query=socialQuery(new FormData(form).get('query') || ''),kind=rawView==='week'?'week':rawView==='feed'?'feed':'people';
    navigate('/social?'+new URLSearchParams({view:kind,q:query}));return true;
  }
  return {recommendations,social,feed,handleClick,handleSubmit,prewarm,invalidateRecommendations};
}
