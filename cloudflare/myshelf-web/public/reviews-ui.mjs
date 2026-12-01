import {checkReviewText} from './content-policy.mjs';
import {displayMovieTitle} from './library-model.mjs';

function b64urlJson(obj){
  const bytes=new TextEncoder().encode(JSON.stringify(obj));
  let bin='';for(const b of bytes)bin+=String.fromCharCode(b);
  return btoa(bin).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
}

export function createReviewsUI({state,store,api,t,e,image,navigate,errorText,toast,openAuth,openProfileSetup}){
  let ugcAccepted=false;
  let activeReport=null;
  const reviewState=new Map(); // tmdbId -> {data, container, initialRating, editing}
  const feedState={container:null,query:'',cursor:null,data:null,view:0,catalogFn:null,basePath:'/feed'};
  const feedPickCandidates=new Map(); // tmdbId -> {id,title,year,poster_path,rating}
  const feedLibraryRatings=new Map(); // tmdbId -> rating
  let selectedFeedFilm=null;
  let feedSearchTimer=null;
  let feedSearchSeq=0;

  const fmtDate=isoStr=>{
    if(!isoStr)return '';
    try{
      return new Intl.DateTimeFormat(state.lang==='tr'?'tr-TR':'en-US',{day:'numeric',month:'short',year:'numeric'}).format(new Date(isoStr));
    }catch{return String(isoStr).slice(0,10);}
  };

  function setupReportDialogLightDismiss(){
    const dialog=document.querySelector('#report-dialog');
    if(!dialog || dialog.dataset.ldBound)return;
    dialog.dataset.ldBound='1';
    if(!('closedBy' in HTMLDialogElement.prototype)){
      dialog.addEventListener('click',event=>{
        if(event.target!==dialog)return;
        const rect=dialog.getBoundingClientRect();
        const inside=rect.top<=event.clientY && event.clientY<=rect.top+rect.height && rect.left<=event.clientX && event.clientX<=rect.left+rect.width;
        if(!inside)dialog.close();
      });
    }
  }

  function renderBody(text,isSpoiler,targetKey){
    if(!isSpoiler)return `<p class="review-body-text">${e(text).replace(/\n/g,'<br>')}</p>`;
    return `<div class="spoiler-box" data-spoiler-box="${e(targetKey)}" data-revealed="false">`+
      `<p class="review-body-text is-spoiler-blur" aria-hidden="true">${e(text).replace(/\n/g,'<br>')}</p>`+
      `<button type="button" class="spoiler-reveal-btn" data-toggle-spoiler="${e(targetKey)}">⚠ ${e(t('spoilerCurtain'))}</button>`+
    `</div>`;
  }

  function replyCard(rp,origin){
    const avatar=`/assets/avatars/${e(rp.avatar_id || 'cat-luna')}.svg`;
    const menuItems=[];
    if(rp.can_delete){
      menuItems.push(`<button type="button" class="review-menu-item is-danger" data-delete-reply="${e(rp.id)}" data-reply-origin="${e(origin)}">${e(t('deleteReply'))}</button>`);
    }
    if(state.user && !rp.is_mine){
      menuItems.push(`<button type="button" class="review-menu-item" data-report-type="reply" data-report-id="${e(rp.id)}" data-report-user="${e(rp.username)}">${e(t('reportContent'))}</button>`);
      menuItems.push(`<button type="button" class="review-menu-item is-danger" data-block-user="${e(rp.username)}">${e(t('blockUser').replace('{user}','@'+rp.username))}</button>`);
    }
    const menu=menuItems.length
      ? `<details class="review-more-menu"><summary aria-label="${e(t('moreActions'))}">⋯</summary><div class="review-more-pop">${menuItems.join('')}</div></details>`
      : '';
    return `<article class="review-reply" data-reply-card="${e(rp.id)}">`+
      `<div class="review-reply-head">`+
        `<a class="review-author" href="/u/${e(rp.username)}"><img class="medallion-avatar is-xs" src="${avatar}" alt="" width="24" height="24"><span><strong>${e(rp.display_name || rp.username)}</strong> <small>@${e(rp.username)}</small></span></a>`+
        `<div class="review-meta-right"><time>${e(fmtDate(rp.created_at))}</time>${menu}</div>`+
      `</div>`+
      renderBody(rp.body,rp.is_spoiler,'reply:'+rp.id)+
    `</article>`;
  }

  function replyComposer(reviewId,origin){
    if(!state.user){
      return `<p class="review-reply-hint"><button type="button" class="quiet" data-auth="signin">${e(t('signInToReply'))}</button></p>`;
    }
    if(!state.user.username){
      return `<p class="review-reply-hint">${e(t('chooseUsernameToReview'))}</p>`;
    }
    return `<form class="review-reply-form" data-reply-form="${e(reviewId)}" data-reply-origin="${e(origin)}" hidden>`+
      `<textarea name="body" rows="2" maxlength="500" required placeholder="${e(t('replyPlaceholder'))}"></textarea>`+
      `<div class="review-reply-controls">`+
        `<label class="check-row is-compact"><input type="checkbox" name="is_spoiler"><span>${e(t('markSpoiler'))}</span></label>`+
        (!ugcAccepted ? `<label class="check-row is-compact"><input type="checkbox" name="accept_ugc" required><span>${e(t('acceptUgcShort'))}</span></label>` : '')+
        `<button type="submit" class="button small">${e(t('postReply'))}</button>`+
      `</div>`+
    `</form>`;
  }

  function reviewCard(r,{origin='detail',movieHtml=''}={}){
    const avatar=`/assets/avatars/${e(r.avatar_id || 'cat-luna')}.svg`;
    const replies=Array.isArray(r.replies) ? r.replies : [];
    const menuItems=[];
    if(r.is_mine && origin==='detail'){
      menuItems.push(`<button type="button" class="review-menu-item" data-edit-my-review="${r.tmdb_id}">${e(t('edit'))}</button>`);
    }
    if(r.is_mine){
      menuItems.push(`<button type="button" class="review-menu-item is-danger" data-delete-review="${e(r.id)}" data-review-tmdb="${r.tmdb_id}">${e(t('deleteReview'))}</button>`);
    }
    if(state.user && !r.is_mine){
      menuItems.push(`<button type="button" class="review-menu-item" data-report-type="review" data-report-id="${e(r.id)}" data-report-user="${e(r.username)}">${e(t('reportContent'))}</button>`);
      menuItems.push(`<button type="button" class="review-menu-item is-danger" data-block-user="${e(r.username)}">${e(t('blockUser').replace('{user}','@'+r.username))}</button>`);
    }
    const menu=menuItems.length
      ? `<details class="review-more-menu"><summary aria-label="${e(t('moreActions'))}">⋯</summary><div class="review-more-pop">${menuItems.join('')}</div></details>`
      : '';
    return `<article class="review-card ${origin==='feed'?'is-feed-card':''}" data-review-card="${e(r.id)}" data-review-author="${e(r.username)}">`+
      `<div class="review-card-head">`+
        `<a class="review-author" href="/u/${e(r.username)}"><img class="medallion-avatar is-sm" src="${avatar}" alt="" width="34" height="34"><span><strong>${e(r.display_name || r.username)}</strong><small>@${e(r.username)} · ${e(fmtDate(origin==='feed'?(r.shared_at || r.created_at):r.created_at))}</small></span></a>`+
        `<div class="review-meta-right">`+
          (r.rating ? `<span class="review-rating-pill">★ ${Number(r.rating)}/10</span>` : '')+
          (r.share_to_feed && origin==='detail' ? `<span class="review-shared-pill">${e(t('sharedToFeedBadge'))}</span>` : '')+
          menu+
        `</div>`+
      `</div>`+
      movieHtml+
      renderBody(r.body,r.is_spoiler,'review:'+r.id)+
      `<div class="review-card-actions">`+
        `<button type="button" class="review-action-btn ${r.liked_by_me?'is-liked':''}" data-review-like="${e(r.id)}" aria-pressed="${Boolean(r.liked_by_me)}"><span class="like-heart">${r.liked_by_me?'♥':'♡'}</span> <span data-like-count>${Number(r.like_count || 0)}</span></button>`+
        `<button type="button" class="review-action-btn" data-toggle-reply-form="${e(r.id)}">💬 ${e(t('replyAction'))} <span data-reply-count>${Number(r.reply_count ?? replies.length)}</span></button>`+
      `</div>`+
      `<div class="review-replies" data-replies-list="${e(r.id)}">`+
        replies.map(rp=>replyCard(rp,origin)).join('')+
        replyComposer(r.id,origin)+
      `</div>`+
    `</article>`;
  }

  function reviewComposer(tmdbId,myReview,initialRating,hasUsername,editing){
    if(!state.user){
      return `<div class="review-auth-cta"><p>${e(t('signInToReviewP'))}</p><button type="button" class="button secondary small" data-auth="signin">${e(t('signin'))}</button></div>`;
    }
    if(!hasUsername && !state.user.username){
      return `<div class="review-auth-cta"><p>${e(t('chooseUsernameToReview'))}</p><button type="button" class="button secondary small" data-action="complete-username">${e(t('googleSetupComplete'))}</button></div>`;
    }
    if(myReview && !editing){
      return `<div class="review-mine-bar"><span>✓ ${e(t('alreadyReviewedFilm'))}</span><div class="actions"><button type="button" class="button secondary small" data-edit-my-review="${tmdbId}">${e(t('editMyReview'))}</button><button type="button" class="quiet red" data-delete-review="${e(myReview.id)}" data-review-tmdb="${tmdbId}">${e(t('deleteReview'))}</button></div></div>`;
    }
    const chosenRating=myReview ? (myReview.rating ?? '') : (initialRating ?? '');
    const ratingButtons=Array.from({length:10},(_,i)=>{
      const val=i+1;
      const active=Number(chosenRating)===val;
      return `<button type="button" class="rate-pill ${active?'selected':''}" data-review-rate="${val}" aria-pressed="${active}">${val}</button>`;
    }).join('');
    return `<form class="review-composer" data-review-form="${tmdbId}">`+
      `<div class="review-composer-head"><strong>${e(myReview ? t('editMyReview') : t('writeReviewTitle'))}</strong><small>${e(t('publicReviewNotice'))}</small></div>`+
      `<div class="review-rate-row"><span class="field-label">${e(t('reviewRatingOptional'))}</span><div class="rating-strip" role="group">${ratingButtons}<button type="button" class="rate-pill rate-clear" data-review-rate="" aria-label="${e(t('clearRating'))}">×</button></div><input type="hidden" name="rating" value="${e(chosenRating)}"></div>`+
      `<label class="field"><textarea name="body" rows="3" maxlength="1000" required placeholder="${e(t('reviewPlaceholder'))}">${e(myReview?.body || '')}</textarea><span class="review-char-hint" data-review-chars>${(myReview?.body || '').length} / 1000</span></label>`+
      `<div class="review-composer-flags">`+
        `<label class="check-row is-compact"><input type="checkbox" name="is_spoiler" ${myReview?.is_spoiler?'checked':''}><span>⚠ ${e(t('markSpoiler'))}</span></label>`+
        `<label class="check-row is-compact"><input type="checkbox" name="share_to_feed" ${myReview?.share_to_feed?'checked':''}><span>✦ ${e(t('shareToFeedLabel'))}</span></label>`+
      `</div>`+
      (!ugcAccepted ? `<label class="check-row is-ugc-consent"><input type="checkbox" name="accept_ugc" required><span>${e(t('acceptUgcLong'))} <a href="/terms" target="_blank" rel="noopener">${e(t('termsLink'))}</a></span></label>` : '')+
      `<div class="form-error" data-review-error role="alert"></div>`+
      `<div class="actions">`+
        `<button type="submit" class="button small">${e(myReview ? t('save') : t('publishReview'))}</button>`+
        (myReview ? `<button type="button" class="quiet" data-cancel-review-edit="${tmdbId}">${e(t('cancel'))}</button>` : '')+
      `</div>`+
    `</form>`;
  }

  function paintMovieReviews(tmdbId){
    const slot=reviewState.get(tmdbId);
    if(!slot || !slot.container?.isConnected)return;
    const {data,container,initialRating,editing}=slot;
    const reviews=Array.isArray(data?.reviews) ? data.reviews : [];
    const total=reviews.length;
    container.innerHTML=
      `<section class="community-reviews-section" aria-label="${e(t('communityReviews'))}">`+
        `<div class="community-reviews-head"><div><p class="eyebrow"><span class="dot"></span>${e(t('communityReviewsEyebrow'))}</p><h2>${e(t('communityReviews'))}</h2></div><span class="review-count-pill">${total}</span></div>`+
        reviewComposer(tmdbId,data?.my_review || null,initialRating,Boolean(data?.has_username),Boolean(editing))+
        (reviews.length
          ? `<div class="reviews-list">${reviews.map(r=>reviewCard(r,{origin:'detail'})).join('')}</div>`
          : `<div class="reviews-empty"><p>${e(t('noReviewsYet'))}</p></div>`)+
        (data?.next_cursor ? `<div class="reviews-more"><button type="button" class="button secondary small" data-reviews-more="${tmdbId}">${e(t('loadMore'))}</button></div>` : '')+
      `</section>`;
  }

  async function mountMovieReviews(container,tmdbId,{initialRating=null,view}={}){
    if(!container || !Number.isSafeInteger(Number(tmdbId)))return;
    const id=Number(tmdbId);
    container.innerHTML=`<section class="community-reviews-section"><div class="status-line"><span class="spinner"></span> ${e(t('loadingReviews'))}</div></section>`;
    try{
      const data=await api(`reviews/movie?tmdb_id=${id}`);
      if(view!==undefined && view!==state.view)return;
      if(!container.isConnected)return;
      ugcAccepted=Boolean(data.ugc_accepted);
      reviewState.set(id,{data,container,initialRating,editing:false});
      paintMovieReviews(id);
    }catch(err){
      if(!container.isConnected)return;
      if(err?.code==='setup_required'){
        container.innerHTML=`<section class="community-reviews-section"><div class="reviews-empty"><p>${e(t('reviewsPreparing'))}</p></div></section>`;
      }else{
        container.innerHTML=`<section class="community-reviews-section"><div class="reviews-empty"><p>${e(errorText(err))}</p></div></section>`;
      }
    }
  }

  async function loadRecentLibraryPicks(){
    feedLibraryRatings.clear();
    if(!state.user || !store?.read)return [];
    try{
      const work=await store.read(state.owner);
      const active=Object.values(work?.entries || {}).filter(en=>en?.key?.startsWith('tmdb:') && en.data && !en.data.deleted_at);
      for(const en of active){
        const tid=Number(en.key.slice(5));
        if(Number.isInteger(en.data.rating) && en.data.rating>=1 && en.data.rating<=10)feedLibraryRatings.set(tid,en.data.rating);
      }
      active.sort((a,b)=>{
        const aw=a.data.watched_date || '';
        const bw=b.data.watched_date || '';
        if(aw!==bw)return bw.localeCompare(aw);
        return String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
      });
      const top=active.slice(0,6);
      if(!top.length)return [];
      const catLang=(state.lang==='tr' && state.titleMode==='localized') ? 'tr' : 'en';
      const ids=top.map(en=>Number(en.key.slice(5)));
      const meta=store.metadataBatch ? await store.metadataBatch(ids.flatMap(id=>[catLang+':'+id,'en:'+id,'tr:'+id])) : {};
      const picks=[];
      for(const en of top){
        const id=Number(en.key.slice(5));
        const m=meta[catLang+':'+id] || meta['en:'+id] || meta['tr:'+id];
        if(!m)continue;
        const item={
          id,
          title:displayMovieTitle(m,'TMDB #'+id,{mode:state.titleMode || 'original'}),
          year:m.release_date?.slice(0,4) || '',
          poster_path:m.poster_path || '',
          rating:feedLibraryRatings.get(id) ?? null,
        };
        feedPickCandidates.set(id,item);
        picks.push(item);
      }
      return picks;
    }catch{return [];}
  }

  function selectedFeedFilmMarkup(film){
    const poster=image(film.poster_path,'w185');
    return `<div class="feed-selected-film">`+
      (poster ? `<img src="${poster}" alt="" width="40" height="60">` : `<span class="feed-movie-ph">🎬</span>`)+
      `<div class="feed-selected-info"><strong>${e(film.title)}</strong>${film.year?`<small>${e(film.year)}</small>`:''}</div>`+
      `<button type="button" class="button secondary small" data-feed-clear-film>${e(t('feedChangeFilm'))} ×</button>`+
    `</div>`;
  }

  function feedComposerMarkup(hasUsername,recentPicks=[]){
    if(!state.user){
      return `<section class="feed-composer-card is-guest">`+
        `<p>${e(t('feedSignInCta'))}</p>`+
        `<div class="actions"><button type="button" class="button small" data-auth="signin">${e(t('signin'))}</button><button type="button" class="button secondary small" data-auth="signup">${e(t('signup'))}</button></div>`+
      `</section>`;
    }
    if(!hasUsername && !state.user.username){
      return `<section class="feed-composer-card is-guest">`+
        `<p>${e(t('chooseUsernameToReview'))}</p>`+
        `<button type="button" class="button small" data-action="complete-username">${e(t('googleSetupComplete'))}</button>`+
      `</section>`;
    }
    const avatar=`/assets/avatars/${e(state.user.profile?.avatar_id || 'cat-luna')}.svg`;
    const chosenRating=selectedFeedFilm?.rating ?? '';
    const ratingButtons=Array.from({length:10},(_,i)=>{
      const val=i+1;
      const active=Number(chosenRating)===val;
      return `<button type="button" class="rate-pill ${active?'selected':''}" data-review-rate="${val}" aria-pressed="${active}">${val}</button>`;
    }).join('');
    const recentHtml=recentPicks.length
      ? `<div class="feed-recent-picks"><span class="feed-recent-label">${e(t('feedRecentPicks'))}:</span>${recentPicks.map(p=>`<button type="button" class="feed-recent-chip" data-feed-pick="${p.id}">🎬 ${e(p.title)}${p.rating?` <b>★${p.rating}</b>`:''}</button>`).join('')}</div>`
      : '';
    return `<section class="feed-composer-card" aria-label="${e(t('feedComposeTitle'))}">`+
      `<form class="feed-composer-form" data-feed-composer>`+
        `<div class="feed-composer-top">`+
          `<img class="medallion-avatar is-sm" src="${avatar}" alt="" width="38" height="38">`+
          `<div><strong>${e(t('feedComposeTitle'))}</strong><small>${e(t('feedComposeNotice'))}</small></div>`+
        `</div>`+
        `<input type="hidden" name="tmdb_id" value="${selectedFeedFilm?selectedFeedFilm.id:''}">`+
        `<div class="feed-picker-slot" data-feed-picker-slot>`+
          (selectedFeedFilm ? selectedFeedFilmMarkup(selectedFeedFilm) :
            `<div class="feed-film-search-wrap">`+
              `<input type="search" class="feed-film-search-input" data-feed-film-search autocomplete="off" maxlength="80" placeholder="${e(t('feedPickFilmPlaceholder'))}" aria-label="${e(t('feedPickFilmPlaceholder'))}">`+
              `<div class="feed-picker-results" data-feed-picker-results hidden role="listbox"></div>`+
            `</div>${recentHtml}`)+
        `</div>`+
        `<div class="review-rate-row"><span class="field-label">${e(t('reviewRatingOptional'))}</span><div class="rating-strip" role="group">${ratingButtons}<button type="button" class="rate-pill rate-clear" data-review-rate="" aria-label="${e(t('clearRating'))}">×</button></div><input type="hidden" name="rating" value="${e(chosenRating)}"></div>`+
        `<label class="field"><textarea name="body" rows="3" maxlength="1000" required placeholder="${e(t('feedPostPlaceholder'))}"></textarea><span class="review-char-hint" data-review-chars>0 / 1000</span></label>`+
        `<div class="feed-composer-foot">`+
          `<div class="review-composer-flags">`+
            `<label class="check-row is-compact"><input type="checkbox" name="is_spoiler"><span>⚠ ${e(t('markSpoiler'))}</span></label>`+
            (!ugcAccepted ? `<label class="check-row is-compact"><input type="checkbox" name="accept_ugc" required><span>${e(t('acceptUgcShort'))} <a href="/terms" target="_blank" rel="noopener">${e(t('termsLink'))}</a></span></label>` : '')+
          `</div>`+
          `<button type="submit" class="button small">${e(t('feedPostAction'))}</button>`+
        `</div>`+
        `<div class="form-error" data-review-error role="alert"></div>`+
      `</form>`+
    `</section>`;
  }

  function applyFeedFilmSelection(form,film){
    if(!form)return;
    selectedFeedFilm=film;
    const idInput=form.querySelector('input[name="tmdb_id"]');
    if(idInput)idInput.value=film ? String(film.id) : '';
    const slot=form.querySelector('[data-feed-picker-slot]');
    if(slot){
      if(film){
        slot.innerHTML=selectedFeedFilmMarkup(film);
      }else{
        const recentHtml=feedState.recentPicks?.length
          ? `<div class="feed-recent-picks"><span class="feed-recent-label">${e(t('feedRecentPicks'))}:</span>${feedState.recentPicks.map(p=>`<button type="button" class="feed-recent-chip" data-feed-pick="${p.id}">🎬 ${e(p.title)}${p.rating?` <b>★${p.rating}</b>`:''}</button>`).join('')}</div>`
          : '';
        slot.innerHTML=`<div class="feed-film-search-wrap"><input type="search" class="feed-film-search-input" data-feed-film-search autocomplete="off" maxlength="80" placeholder="${e(t('feedPickFilmPlaceholder'))}" aria-label="${e(t('feedPickFilmPlaceholder'))}"><div class="feed-picker-results" data-feed-picker-results hidden role="listbox"></div></div>${recentHtml}`;
        slot.querySelector('[data-feed-film-search]')?.focus();
      }
    }
    const libRating=film ? (film.rating ?? feedLibraryRatings.get(film.id) ?? '') : '';
    const rateInput=form.querySelector('input[name="rating"]');
    if(rateInput)rateInput.value=libRating==='' || libRating===null ? '' : String(libRating);
    form.querySelectorAll('[data-review-rate]').forEach(b=>{
      const on=libRating!=='' && libRating!==null && b.dataset.reviewRate===String(libRating);
      b.classList.toggle('selected',on);
      b.setAttribute('aria-pressed',String(on));
    });
    const errEl=form.querySelector('[data-review-error]');
    if(errEl)errEl.textContent='';
    if(film)form.querySelector('textarea[name="body"]')?.focus();
  }

  async function renderReviewFeed(container,{query='',cursor=null,view,catalogFn,basePath='/feed'}){
    feedState.container=container;feedState.query=query;feedState.cursor=cursor;feedState.view=view;feedState.catalogFn=catalogFn;feedState.basePath=basePath;
    try{
      const params=new URLSearchParams();
      if(query)params.set('q',query);
      if(cursor)params.set('cursor',cursor);
      const [data,recentPicks]=await Promise.all([
        api('reviews/feed'+(params.toString() ? '?'+params : '')),
        loadRecentLibraryPicks(),
      ]);
      if(view!==state.view || !container.isConnected)return;
      ugcAccepted=Boolean(data.ugc_accepted);
      feedState.data=data;
      feedState.recentPicks=recentPicks;
      const rows=Array.isArray(data.rows) ? data.rows : [];
      const catLang=(state.lang==='tr' && state.titleMode==='localized') ? 'tr' : 'en';
      const ids=[...new Set(rows.map(r=>Number(r.tmdb_id)).filter(n=>n>0))];
      const cachedMeta=ids.length && store.metadataBatch ? await store.metadataBatch(ids.flatMap(id=>[catLang+':'+id,'en:'+id,'tr:'+id])) : {};
      const movieBox=r=>{
        const m=cachedMeta[catLang+':'+r.tmdb_id] || cachedMeta['en:'+r.tmdb_id] || cachedMeta['tr:'+r.tmdb_id] || {id:r.tmdb_id};
        const title=displayMovieTitle(m,'TMDB #'+r.tmdb_id,{mode:state.titleMode || 'original'});
        const poster=image(m.poster_path,'w185');
        const year=m.release_date?.slice(0,4) || '';
        return `<a class="feed-movie-chip" href="/movie/${r.tmdb_id}" data-route data-feed-movie="${r.tmdb_id}">`+
          (poster ? `<img src="${poster}" alt="" width="44" height="66" loading="lazy">` : `<span class="feed-movie-ph">🎬</span>`)+
          `<div><strong>${e(title)}</strong>${year?`<small>${e(year)}</small>`:''}</div>`+
          `<span class="feed-movie-go" aria-hidden="true">→</span>`+
        `</a>`;
      };
      const composer=!cursor ? feedComposerMarkup(Boolean(data.has_username),recentPicks) : '';
      const empty=`<div class="empty"><h2>${e(t(query?'feedNoMatches':'feedEmptyTitle'))}</h2><p>${e(t(query?'socialTrySearch':'feedEmptyP'))}</p><a class="button secondary small" href="/discover" data-route>${e(t('browse'))} →</a></div>`;
      const nextParams=new URLSearchParams();
      if(basePath==='/social')nextParams.set('view','feed');
      if(query)nextParams.set('q',query);
      if(data.next_cursor)nextParams.set('cursor',b64urlJson(data.next_cursor));
      const nextBtn=data.next_cursor
        ? `<div class="social-pagination"><a class="button secondary small" href="${e(basePath+'?'+nextParams.toString())}" data-route>${e(t('nextPage'))} →</a></div>`
        : '';
      container.innerHTML=composer+(rows.length ? `<div class="feed-list">${rows.map(r=>reviewCard(r,{origin:'feed',movieHtml:movieBox(r)})).join('')}</div>` : empty)+nextBtn;
      container.setAttribute('aria-busy','false');
      // Lazily hydrate any uncached film poster/title in feed cards
      const missing=ids.filter(id=>!cachedMeta[catLang+':'+id] && !cachedMeta['en:'+id]);
      for(let n=0;n<missing.length;n+=4){
        if(view!==state.view || !container.isConnected)return;
        const batch=await Promise.allSettled(missing.slice(n,n+4).map(id=>catalogFn ? catalogFn(id) : api(`catalog/movie/${id}?language=${catLang==='tr'?'tr-TR':'en-US'}`)));
        if(view!==state.view || !container.isConnected)return;
        for(const res of batch){
          if(res.status!=='fulfilled' || !res.value?.id)continue;
          const m=res.value;
          const title=displayMovieTitle(m,'TMDB #'+m.id,{mode:state.titleMode || 'original'});
          const poster=image(m.poster_path,'w185');
          const year=m.release_date?.slice(0,4) || '';
          container.querySelectorAll(`[data-feed-movie="${m.id}"]`).forEach(el=>{
            el.innerHTML=(poster ? `<img src="${poster}" alt="" width="44" height="66" loading="lazy">` : `<span class="feed-movie-ph">🎬</span>`)+`<div><strong>${e(title)}</strong>${year?`<small>${e(year)}</small>`:''}</div><span class="feed-movie-go" aria-hidden="true">→</span>`;
          });
        }
      }
    }catch(err){
      if(view!==state.view || !container.isConnected)return;
      container.innerHTML=`<div class="empty"><h2>${e(t('socialUnavailable'))}</h2><p>${e(err?.code==='setup_required' ? t('reviewsPreparing') : errorText(err))}</p><button class="button secondary small" data-retry-community>${e(t('retry'))}</button></div>`;
      container.setAttribute('aria-busy','false');
    }
  }

  async function mountBlockedUsers(container){
    if(!container || !state.user)return;
    container.innerHTML=`<p class="form-hint">${e(t('loadingBlocked'))}</p>`;
    try{
      const data=await api('blocks');
      if(!container.isConnected)return;
      const list=Array.isArray(data?.blocked) ? data.blocked : [];
      if(!list.length){
        container.innerHTML=`<p class="form-hint">${e(t('noBlockedUsers'))}</p>`;
        return;
      }
      container.innerHTML=`<div class="blocked-users-list">${list.map(u=>`<div class="blocked-user-row" data-blocked-row="${e(u.username)}"><div class="review-author"><img class="medallion-avatar is-xs" src="/assets/avatars/${e(u.avatar_id || 'cat-luna')}.svg" alt="" width="28" height="28"><span><strong>${e(u.display_name || u.username)}</strong> <small>@${e(u.username)}</small></span></div><button type="button" class="button secondary small" data-unblock-user="${e(u.username)}">${e(t('unblockUser'))}</button></div>`).join('')}</div>`;
    }catch{
      if(container.isConnected)container.innerHTML=`<p class="form-hint">${e(t('noBlockedUsers'))}</p>`;
    }
  }

  function openReportDialog({targetType,targetId,username}){
    setupReportDialogLightDismiss();
    const dialog=document.querySelector('#report-dialog');
    const content=document.querySelector('#report-content');
    if(!dialog || !content)return;
    activeReport={targetType,targetId,username};
    const reasons=[
      ['unmarked_spoiler','reportReason_unmarked_spoiler'],
      ['hate_speech','reportReason_hate_speech'],
      ['profanity','reportReason_profanity'],
      ['spam','reportReason_spam'],
      ['other','reportReason_other'],
    ];
    content.innerHTML=`<div class="auth-body">`+
      `<h2 id="report-title">${e(t('reportDialogTitle'))}</h2>`+
      `<p>${e(t('reportDialogP').replace('{user}','@'+username))}</p>`+
      `<form id="report-form" class="report-form">`+
        `<div class="report-reasons">${reasons.map(([val,key],i)=>`<label class="report-reason-opt"><input type="radio" name="reason" value="${val}" ${i===0?'checked':''}><span>${e(t(key))}</span></label>`).join('')}</div>`+
        `<label class="field">${e(t('reportDetailsOptional'))}<textarea name="details" rows="2" maxlength="300" placeholder="${e(t('reportDetailsPlaceholder'))}"></textarea></label>`+
        `<div class="form-error" id="report-error" role="alert"></div>`+
        `<div class="actions"><button type="submit" class="button small">${e(t('submitReport'))}</button><button type="button" class="quiet" data-close="report-dialog">${e(t('cancel'))}</button></div>`+
      `</form>`+
    `</div>`;
    dialog.showModal();
  }

  async function handleClick(button){
    if(button.dataset.toggleSpoiler){
      const box=document.querySelector(`[data-spoiler-box="${CSS.escape(button.dataset.toggleSpoiler)}"]`);
      if(!box)return true;
      const revealed=box.dataset.revealed==='true';
      box.dataset.revealed=String(!revealed);
      const p=box.querySelector('.review-body-text');
      if(p){p.classList.toggle('is-spoiler-blur',revealed);p.setAttribute('aria-hidden',String(revealed));}
      button.textContent=revealed ? ('⚠ '+t('spoilerCurtain')) : t('hideSpoiler');
      return true;
    }
    if(button.dataset.reviewRate!==undefined){
      const form=button.closest('form[data-review-form], form[data-feed-composer]');
      if(!form)return true;
      const val=button.dataset.reviewRate;
      const hidden=form.querySelector('input[name="rating"]');
      if(hidden)hidden.value=val;
      form.querySelectorAll('[data-review-rate]').forEach(b=>{
        const on=b.dataset.reviewRate===val && val!=='';
        b.classList.toggle('selected',on);
        b.setAttribute('aria-pressed',String(on));
      });
      return true;
    }
    if(button.dataset.feedPick){
      const id=Number(button.dataset.feedPick);
      const film=feedPickCandidates.get(id);
      if(film)applyFeedFilmSelection(button.closest('form[data-feed-composer]'),film);
      return true;
    }
    if(button.hasAttribute('data-feed-clear-film')){
      applyFeedFilmSelection(button.closest('form[data-feed-composer]'),null);
      return true;
    }
    if(button.dataset.editMyReview){
      const id=Number(button.dataset.editMyReview);
      const slot=reviewState.get(id);
      if(slot){slot.editing=true;paintMovieReviews(id);}
      return true;
    }
    if(button.dataset.cancelReviewEdit){
      const id=Number(button.dataset.cancelReviewEdit);
      const slot=reviewState.get(id);
      if(slot){slot.editing=false;paintMovieReviews(id);}
      return true;
    }
    if(button.dataset.action==='complete-username'){
      openProfileSetup?.();
      return true;
    }
    if(button.dataset.toggleReplyForm){
      const form=document.querySelector(`form[data-reply-form="${CSS.escape(button.dataset.toggleReplyForm)}"]`);
      if(form){
        form.hidden=!form.hidden;
        if(!form.hidden)form.querySelector('textarea')?.focus();
      }else if(!state.user){
        openAuth?.('signin');
      }
      return true;
    }
    if(button.dataset.reviewLike){
      if(!state.user){openAuth?.('signin');return true;}
      const id=button.dataset.reviewLike;
      button.disabled=true;
      try{
        const res=await api('reviews/like',{review_id:id});
        button.classList.toggle('is-liked',Boolean(res.liked));
        button.setAttribute('aria-pressed',String(Boolean(res.liked)));
        const heart=button.querySelector('.like-heart');
        if(heart)heart.textContent=res.liked?'♥':'♡';
        const cnt=button.querySelector('[data-like-count]');
        if(cnt)cnt.textContent=String(res.like_count ?? 0);
      }finally{if(button.isConnected)button.disabled=false;}
      return true;
    }
    if(button.dataset.deleteReview){
      if(!state.user)return true;
      const reviewId=button.dataset.deleteReview;
      const tmdbId=Number(button.dataset.reviewTmdb || 0);
      button.disabled=true;
      try{
        await api('reviews/delete',{review_id:reviewId});
        toast(t('reviewDeleted'));
        const cardEl=document.querySelector(`[data-review-card="${CSS.escape(reviewId)}"]`);
        if(cardEl)cardEl.remove();
        const slot=reviewState.get(tmdbId);
        if(slot && slot.container?.isConnected){
          await mountMovieReviews(slot.container,tmdbId,{initialRating:slot.initialRating});
        }
      }finally{if(button.isConnected)button.disabled=false;}
      return true;
    }
    if(button.dataset.deleteReply){
      if(!state.user)return true;
      const replyId=button.dataset.deleteReply;
      button.disabled=true;
      try{
        const res=await api('reviews/reply-delete',{reply_id:replyId});
        toast(t('replyDeleted'));
        document.querySelector(`[data-reply-card="${CSS.escape(replyId)}"]`)?.remove();
        if(res?.review_id){
          const cnt=document.querySelector(`[data-review-card="${CSS.escape(res.review_id)}"] [data-reply-count]`);
          if(cnt)cnt.textContent=String(Math.max(0,Number(cnt.textContent || 1)-1));
        }
      }finally{if(button.isConnected)button.disabled=false;}
      return true;
    }
    if(button.dataset.reportType && button.dataset.reportId){
      if(!state.user){openAuth?.('signin');return true;}
      button.closest('details')?.removeAttribute('open');
      openReportDialog({targetType:button.dataset.reportType,targetId:button.dataset.reportId,username:button.dataset.reportUser || ''});
      return true;
    }
    if(button.dataset.blockUser){
      if(!state.user){openAuth?.('signin');return true;}
      const uname=button.dataset.blockUser;
      button.disabled=true;
      try{
        await api('blocks/set',{username:uname,blocked:true});
        button.closest('details')?.removeAttribute('open');
        document.querySelectorAll(`[data-review-author="${CSS.escape(uname)}"]`).forEach(el=>el.remove());
        document.querySelectorAll('.review-reply').forEach(el=>{
          if(el.querySelector(`a[href="/u/${CSS.escape(uname)}"]`))el.remove();
        });
        toast(t('userBlockedToast').replace('{user}','@'+uname));
      }finally{if(button.isConnected)button.disabled=false;}
      return true;
    }
    if(button.dataset.unblockUser){
      const uname=button.dataset.unblockUser;
      button.disabled=true;
      try{
        await api('blocks/set',{username:uname,blocked:false});
        document.querySelector(`[data-blocked-row="${CSS.escape(uname)}"]`)?.remove();
        toast(t('userUnblockedToast').replace('{user}','@'+uname));
      }finally{if(button.isConnected)button.disabled=false;}
      return true;
    }
    if(button.dataset.reviewsMore){
      const id=Number(button.dataset.reviewsMore);
      const slot=reviewState.get(id);
      if(!slot?.data?.next_cursor)return true;
      button.disabled=true;
      try{
        const more=await api(`reviews/movie?tmdb_id=${id}&cursor=${encodeURIComponent(b64urlJson(slot.data.next_cursor))}`);
        slot.data={...slot.data,reviews:[...(slot.data.reviews || []),...(more.reviews || [])],next_cursor:more.next_cursor};
        paintMovieReviews(id);
      }finally{if(button.isConnected)button.disabled=false;}
      return true;
    }
    return false;
  }

  async function handleSubmit(form){
    if(form.hasAttribute('data-feed-composer')){
      const errEl=form.querySelector('[data-review-error]');
      if(errEl)errEl.textContent='';
      const fd=new FormData(form);
      const tmdbId=Number(fd.get('tmdb_id') || 0);
      if(!Number.isSafeInteger(tmdbId) || tmdbId<1){
        if(errEl)errEl.textContent=t('feedPickRequired');
        form.querySelector('[data-feed-film-search]')?.focus();
        return true;
      }
      const bodyText=String(fd.get('body') || '');
      const verdict=checkReviewText(bodyText,{maxLength:1000});
      if(!verdict.ok){if(errEl)errEl.textContent=t(verdict.code);return true;}
      const ratingRaw=String(fd.get('rating') || '').trim();
      const rating=ratingRaw ? Number(ratingRaw) : null;
      const btn=form.querySelector('[type=submit]');
      if(btn)btn.disabled=true;
      try{
        await api('reviews/feed-post',{
          tmdb_id:tmdbId,
          body:verdict.cleaned,
          is_spoiler:fd.has('is_spoiler'),
          rating,
          accept_ugc:ugcAccepted || fd.has('accept_ugc'),
        });
        ugcAccepted=true;
        selectedFeedFilm=null;
        toast(t('feedPostedToast'));
        if(feedState.container?.isConnected){
          await renderReviewFeed(feedState.container,{query:feedState.query,cursor:null,view:state.view,catalogFn:feedState.catalogFn,basePath:feedState.basePath});
        }
      }catch(err){
        const msg=errorText(err);
        if(errEl)errEl.textContent=msg;
        toast(msg);
      }finally{if(btn?.isConnected)btn.disabled=false;}
      return true;
    }
    if(form.dataset.reviewForm){
      const tmdbId=Number(form.dataset.reviewForm);
      const errEl=form.querySelector('[data-review-error]');
      if(errEl)errEl.textContent='';
      const fd=new FormData(form);
      const bodyText=String(fd.get('body') || '');
      const verdict=checkReviewText(bodyText,{maxLength:1000});
      if(!verdict.ok){if(errEl)errEl.textContent=t(verdict.code);return true;}
      const ratingRaw=String(fd.get('rating') || '').trim();
      const rating=ratingRaw ? Number(ratingRaw) : null;
      const btn=form.querySelector('[type=submit]');
      if(btn)btn.disabled=true;
      try{
        await api('reviews/upsert',{
          tmdb_id:tmdbId,
          body:verdict.cleaned,
          is_spoiler:fd.has('is_spoiler'),
          rating,
          share_to_feed:fd.has('share_to_feed'),
          accept_ugc:ugcAccepted || fd.has('accept_ugc'),
        });
        ugcAccepted=true;
        toast(t('reviewPublished'));
        const slot=reviewState.get(tmdbId);
        if(slot && slot.container?.isConnected){
          await mountMovieReviews(slot.container,tmdbId,{initialRating:slot.initialRating});
        }
      }catch(err){
        if(errEl)errEl.textContent=errorText(err);
        else toast(errorText(err));
      }finally{if(btn?.isConnected)btn.disabled=false;}
      return true;
    }
    if(form.dataset.replyForm){
      const reviewId=form.dataset.replyForm;
      const origin=form.dataset.replyOrigin==='feed' ? 'feed' : 'detail';
      const fd=new FormData(form);
      const bodyText=String(fd.get('body') || '');
      const verdict=checkReviewText(bodyText,{maxLength:500});
      if(!verdict.ok){toast(t(verdict.code));return true;}
      const btn=form.querySelector('[type=submit]');
      if(btn)btn.disabled=true;
      try{
        const rp=await api('reviews/reply',{
          review_id:reviewId,
          body:verdict.cleaned,
          is_spoiler:fd.has('is_spoiler'),
          origin,
          accept_ugc:ugcAccepted || fd.has('accept_ugc'),
        });
        ugcAccepted=true;
        const list=document.querySelector(`[data-replies-list="${CSS.escape(reviewId)}"]`);
        if(list){
          form.insertAdjacentHTML('beforebegin',replyCard(rp,origin));
          form.reset();
          form.hidden=true;
        }
        const cnt=document.querySelector(`[data-review-card="${CSS.escape(reviewId)}"] [data-reply-count]`);
        if(cnt)cnt.textContent=String(Number(cnt.textContent || 0)+1);
        toast(t('replyPublished'));
      }catch(err){
        toast(errorText(err));
      }finally{if(btn?.isConnected)btn.disabled=false;}
      return true;
    }
    if(form.id==='report-form' && activeReport){
      const fd=new FormData(form);
      const reason=String(fd.get('reason') || 'other');
      const details=String(fd.get('details') || '').trim();
      const errEl=form.querySelector('#report-error');
      const btn=form.querySelector('[type=submit]');
      if(btn)btn.disabled=true;
      try{
        const res=await api('reviews/report',{
          target_type:activeReport.targetType,
          target_id:activeReport.targetId,
          reason,
          details,
        });
        document.querySelector('#report-dialog')?.close();
        if(activeReport.targetType==='review'){
          document.querySelector(`[data-review-card="${CSS.escape(activeReport.targetId)}"]`)?.remove();
        }else{
          document.querySelector(`[data-reply-card="${CSS.escape(activeReport.targetId)}"]`)?.remove();
        }
        toast(res?.auto_spoiler ? t('reportAutoSpoilerToast') : t('reportSubmittedToast'));
        activeReport=null;
      }catch(err){
        if(errEl)errEl.textContent=errorText(err);
      }finally{if(btn?.isConnected)btn.disabled=false;}
      return true;
    }
    return false;
  }

  function handleInput(target){
    if(target.matches?.('form[data-review-form] textarea[name="body"], form[data-feed-composer] textarea[name="body"]')){
      const counter=target.closest('form')?.querySelector('[data-review-chars]');
      if(counter)counter.textContent=`${target.value.length} / 1000`;
      return;
    }
    if(target.matches?.('[data-feed-film-search]')){
      const form=target.closest('form[data-feed-composer]');
      const box=form?.querySelector('[data-feed-picker-results]');
      if(!box)return;
      const q=target.value.trim();
      clearTimeout(feedSearchTimer);
      if(q.length<2){
        box.hidden=true;
        box.innerHTML='';
        return;
      }
      box.hidden=false;
      box.innerHTML=`<div class="feed-picker-state"><span class="spinner"></span> ${e(t('feedSearchingFilms'))}</div>`;
      const seq=++feedSearchSeq;
      feedSearchTimer=setTimeout(async()=>{
        try{
          const catLang=(state.lang==='tr' && state.titleMode==='localized') ? 'tr-TR' : 'en-US';
          const res=await api(`catalog/search/movie?query=${encodeURIComponent(q)}&language=${catLang}&include_adult=false&page=1`);
          if(seq!==feedSearchSeq || !box.isConnected)return;
          const items=(res?.results || []).filter(m=>m?.id && !m.adult).slice(0,6);
          if(!items.length){
            box.innerHTML=`<div class="feed-picker-state">${e(t('feedNoFilmResults'))}</div>`;
            return;
          }
          box.innerHTML=items.map(m=>{
            const id=Number(m.id);
            const title=displayMovieTitle(m,'TMDB #'+id,{mode:state.titleMode || 'original'});
            const year=m.release_date?.slice(0,4) || '';
            const rating=feedLibraryRatings.get(id) ?? null;
            feedPickCandidates.set(id,{id,title,year,poster_path:m.poster_path || '',rating});
            const poster=image(m.poster_path,'w92');
            return `<button type="button" class="feed-picker-option" role="option" data-feed-pick="${id}">`+
              (poster ? `<img src="${poster}" alt="" width="30" height="45" loading="lazy">` : `<span class="feed-movie-ph is-xs">🎬</span>`)+
              `<span class="feed-picker-opt-copy"><strong>${e(title)}</strong><small>${e(year)}${rating?` · ★ ${rating}/10`:''}</small></span>`+
            `</button>`;
          }).join('');
        }catch{
          if(seq===feedSearchSeq && box.isConnected)box.innerHTML=`<div class="feed-picker-state">${e(t('catalog_unavailable'))}</div>`;
        }
      },240);
    }
  }

  return {mountMovieReviews,renderReviewFeed,mountBlockedUsers,handleClick,handleSubmit,handleInput};
}
