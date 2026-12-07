import {checkReviewText} from './content-policy.mjs';
import {displayMovieTitle} from './library-model.mjs';
import {flagHtml} from './country-flags.mjs';
import {shouldOfferTranslate} from './language-detect.mjs';
import {giphyLang,intlLocale,normalizeLang,tmdbLang} from './locales-meta.mjs';

function b64urlJson(obj){
  const bytes=new TextEncoder().encode(JSON.stringify(obj));
  let bin='';for(const b of bytes)bin+=String.fromCharCode(b);
  return btoa(bin).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
}

const CINEMA_EMOJIS=[
  '🍿','🎬','🔥','❤️','😂','😭','🤯','👏','⭐','💯','👀','😍',
  '🤔','😱','💀','🙌','🎭','🎥','🎞️','🏆','✨','🫠','😤','🥲',
  '🤌','👑','⚡','🌙','💔','🎉','😴','🫡','🫶','🎯','💭','🥂',
];
const VERIFIED_GIF_URL_RE=/^https:\/\/(?:media[0-9]?\.giphy\.com\/media|static\.klipy\.com)\/[A-Za-z0-9_./-]+\.(?:gif|webp)(?:\?[A-Za-z0-9_=&%.+-]+)?$/;
function gifBadgeLabel(url){return String(url || '').includes('static.klipy.com') ? 'KLIPY' : 'GIPHY';}

function normalizeFeedTag(raw){
  return String(raw || '').trim().replace(/^#+/,'').replaceAll('İ','i').toLowerCase();
}

function extractInlineTags(text){
  const found=[];
  const rx=/(?:^|[\s(>.,!?;:—–\-])#([\p{L}][\p{L}\p{N}_]{1,29})/gu;
  let m;
  while((m=rx.exec(String(text || '')))!==null){
    const norm=normalizeFeedTag(m[1]);
    if(norm && !found.includes(norm))found.push(norm);
    if(found.length>=4)break;
  }
  return found;
}

export function createReviewsUI({state,store,api,t,e,image,navigate,errorText,toast,openAuth,openProfileSetup,ensureSharingStatus,publishProfileForFeed}){
  const hasNativePopover=typeof HTMLElement!=='undefined' && Object.hasOwn(HTMLElement.prototype,'popover');
  let ugcAccepted=false;
  let profilePublic=true;
  let activeReport=null;
  function communityLimits(){
    const lim=state.user?.community_limits;
    const isFounder=Boolean(lim?.is_founder);
    return {
      isFounder,
      feedMax:isFounder ? (Number(lim?.feed_max_length) || 20000) : 600,
      reviewMax:isFounder ? (Number(lim?.review_max_length) || 20000) : 1000,
      replyMax:isFounder ? (Number(lim?.reply_max_length) || 10000) : 500,
    };
  }
  function formatCharCounter(len,max,isFounder){
    return isFounder ? `${len} · ∞` : `${len} / ${max}`;
  }
  const reviewState=new Map(); // tmdbId -> {data, container, initialRating, editing}
  const feedState={container:null,query:'',tag:'',tmdbId:null,cursor:null,data:null,view:0,catalogFn:null,basePath:'/feed',recentPicks:[]};
  const feedPickCandidates=new Map(); // tmdbId -> {id,title,year,poster_path,rating}
  const feedGifCandidates=new Map();
  const feedLibraryRatings=new Map(); // tmdbId -> rating
  let selectedFeedFilm=null;
  let selectedFeedGif=null;
  let feedFilmDrawerOpen=false;
  let activeEmojiTextarea=null;
  let feedSearchTimer=null;
  let feedSearchSeq=0;
  let gifSearchTimer=null;
  let gifSearchSeq=0;
  let gifLoadedOnce=false;

  const reducedMotionMq=typeof matchMedia==='function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const motionOk=()=>!(reducedMotionMq && reducedMotionMq.matches);
  const SHARE_HANDLE_RE=/^[a-z][a-z0-9_]{2,23}$/;
  const postShareCache=new Map();
  let activeSharePost=null;
  let activeShareTrigger=null;
  let shareFriendsCache=[];
  let shareSelectedHandles=new Set();
  let shareSentHandles=new Set();
  let shareSending=false;

  // ── Inline First-Post Welcome Composer on /feed ──
  const fpPendingKey=o=>`mml-first-post-pending:${o || 'guest'}`;
  const fpStateKey=o=>`mml-first-post-state:${o || 'guest'}`;
  const fpDismissKey=o=>`mml-first-post-invite-dismissed:${o || 'guest'}`;
  function lsGet(k){try{return localStorage.getItem(k) || '';}catch{return '';}}
  function lsSet(k,v){try{localStorage.setItem(k,v);}catch{}}
  function lsDel(k){try{localStorage.removeItem(k);}catch{}}
  function markFirstPostPending(owner){
    const o=owner || state.owner;
    if(!o || o==='guest')return;
    if(lsGet(fpStateKey(o))==='posted')return;
    lsSet(fpPendingKey(o),'1');
  }
  function markFirstPostState(owner,val){
    const o=owner || state.owner;
    if(!o || o==='guest')return;
    lsDel(fpPendingKey(o));
    if(lsGet(fpStateKey(o))==='posted' && val!=='posted')return;
    lsSet(fpStateKey(o),val);
  }
  function dismissFirstPostWelcome(owner){
    const o=owner || state.owner;
    if(!o || o==='guest')return;
    lsSet(fpDismissKey(o),'1');
    lsDel(fpPendingKey(o));
  }
  function isFirstPostPending(owner){
    const o=owner || state.owner;
    if(!o || o==='guest')return false;
    return lsGet(fpPendingKey(o))==='1' && lsGet(fpStateKey(o))!=='posted' && lsGet(fpDismissKey(o))!=='1';
  }
  function shouldShowFirstPostWelcome(rows){
    if(!state.user || !state.owner || state.owner==='guest' || !state.user.username)return false;
    if(!isFirstPostPending(state.owner))return false;
    const me=String(state.user.username || '').toLowerCase();
    if(Array.isArray(rows) && rows.some(r=>String(r?.username || '').toLowerCase()===me)){
      markFirstPostState(state.owner,'posted');
      return false;
    }
    return true;
  }

  const HEART_SVG='<svg class="like-heart-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.9c0 5.6-7.5 10.2-7.5 10.2Z"/></svg>';
  const PLANE_SVG='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M17.5 2.5 9 11M17.5 2.5l-5 15-3.5-6.5L2.5 7.5l15-5Z"/></svg>';
  const SEARCH_SVG='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.8"/><path d="m13.5 13.5 4 4"/></svg>';
  const CHECK_SVG='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>';
  const SHARE_NODES_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51 15.42 17.49M15.41 6.51 8.59 10.49"/></svg>';
  const LINK_SVG='<svg class="share-copy-clip" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg><svg class="share-copy-check" viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>';
  const WHATSAPP_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="none" d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2m.01 1.67c2.2 0 4.26.86 5.82 2.42a8.225 8.225 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.24 8.23-1.48 0-2.93-.39-4.19-1.15l-.3-.18-3.12.82.83-3.04-.19-.31a8.18 8.18 0 0 1-1.26-4.38c.01-4.54 3.7-8.24 8.24-8.24M8.53 7.33c-.16 0-.43.06-.66.31-.22.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.56.13.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.46-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.22-.16-.47-.29-.25-.12-1.46-.72-1.69-.8-.22-.08-.39-.12-.55.12-.17.25-.64.8-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.55-1.34-.76-1.84-.2-.48-.4-.42-.55-.43h-.47Z"/></svg>';
  const TELEGRAM_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 4.5 3.6 11.2c-1.2.5-1.2 1.2-.2 1.5l4.4 1.4 1.7 5.2c.2.6.1.8.8.8.5 0 .8-.2 1.1-.5l2.1-2.1 4.4 3.3c.8.5 1.4.2 1.6-.8L22.4 6c.3-1.2-.5-1.8-1.4-1.5ZM9.6 13.7l8.5-5.3c.4-.2.8-.1.5.2l-7 6.3-.3 3.1-1.4-4.3Z" fill="currentColor" stroke="none"/></svg>';

  function rollLikeCount(countEl,nextVal,up){
    if(!countEl)return;
    const nextText=String(Math.max(0,Number(nextVal) || 0));
    const prevSpan=countEl.firstElementChild;
    if(!prevSpan || prevSpan.textContent===nextText){
      countEl.innerHTML=`<span>${e(nextText)}</span>`;
      return;
    }
    const fresh=document.createElement('span');
    fresh.textContent=nextText;
    countEl.replaceChildren(fresh);
    if(!motionOk() || typeof fresh.animate!=='function')return;
    const timing={duration:360,easing:'cubic-bezier(.2,.9,.3,1.12)'};
    fresh.animate([{transform:`translateY(${up?100:-100}%)`,opacity:.2},{transform:'none',opacity:1}],timing);
    countEl.append(prevSpan);
    prevSpan.animate([{transform:'none',opacity:1},{transform:`translateY(${up?-100:100}%)`,opacity:.2}],timing).onfinish=()=>prevSpan.remove();
  }

  function playLikeBurst(btn,liked){
    if(!btn || !motionOk())return;
    const heart=btn.querySelector('.like-heart-svg');
    if(heart && typeof heart.animate==='function'){
      heart.animate(
        liked ? [{scale:'1'},{scale:'.7'},{scale:'1.28'},{scale:'.95'},{scale:'1'}] : [{scale:'1'},{scale:'.82'},{scale:'1'}],
        {duration:liked?520:240,easing:'ease-out'}
      );
    }
    if(!liked)return;
    const ring=btn.querySelector('.like-ring');
    if(ring && typeof ring.animate==='function'){
      ring.animate([{scale:'.4',opacity:.9},{scale:'1.75',opacity:0}],{duration:520,easing:'cubic-bezier(.2,.7,.3,1)'});
    }
    btn.querySelectorAll('.like-sparks i').forEach((spark,idx,all)=>{
      if(typeof spark.animate!=='function')return;
      const angle=(idx/all.length)*Math.PI*2+.2;
      const dist=idx%2 ? 19 : 25;
      spark.animate([
        {transform:'translate(0, 0) scale(1)',opacity:1},
        {transform:`translate(${Math.cos(angle)*dist}px, ${Math.sin(angle)*dist}px) scale(.2)`,opacity:0}
      ],{duration:560,delay:55,easing:'cubic-bezier(.15,.75,.3,1)'});
    });
  }

  function flyPaperPlane(planeEl){
    if(!planeEl || !motionOk() || typeof planeEl.animate!=='function')return;
    planeEl.animate([
      {transform:'none',opacity:1},
      {transform:'translate(-4px, 3px) rotate(8deg)',opacity:1,offset:.2},
      {transform:'translate(70px, -46px) rotate(-14deg) scale(.5)',opacity:0}
    ],{duration:560,easing:'cubic-bezier(.5,0,.75,0)',fill:'forwards'});
  }

  function returnPaperPlane(planeEl){
    if(!planeEl || !motionOk() || typeof planeEl.animate!=='function')return;
    planeEl.animate([
      {transform:'translate(-48px, 14px) rotate(10deg) scale(.6)',opacity:0},
      {transform:'none',opacity:1}
    ],{duration:440,easing:'cubic-bezier(.2,.8,.3,1.15)',fill:'forwards'});
  }

  function shareDmErr(code){
    if(code==='dm_mutual_required')return t('shareDmMutualRequired');
    if(code==='dm_closed')return t('shareDmClosed');
    if(code==='blocked_user')return t('shareDmBlocked');
    if(code==='not_found' || code==='invalid_username')return t('shareDmNotFound');
    if(code==='setup_required')return t('shareDmSetupPending');
    return errorText({code});
  }

  function buildShareDmBody(post,note){
    const cleanNote=String(note || '').replace(/\s+/g,' ').trim().slice(0,240);
    let head;
    if(post.is_spoiler){
      head=t('shareDmSpoilerHead').replace('{user}',post.username);
    }else{
      const snip=String(post.body || '').replace(/https?:\/\/\S+|www\.\S+/gi,'').replace(/\s+/g,' ').trim().slice(0,240);
      head=snip ? `📌 @${post.username}: “${snip}”` : t('shareDmSharedFilm').replace('{user}',post.username);
    }
    return (cleanNote ? `${head}\n\n${cleanNote}` : head).slice(0,980);
  }

  function buildExternalShare(post){
    const url=post.movie && post.movie.tmdb_id
      ? `https://myshelf.cloud/movie/${post.movie.tmdb_id}`
      : (post.username ? `https://myshelf.cloud/u/${post.username}` : 'https://myshelf.cloud/feed');
    const ex=post.is_spoiler
      ? t('shareExtSpoiler').replace('{user}',post.username)
      : String(post.body || '').replace(/\s+/g,' ').trim().slice(0,180);
    const text=post.is_spoiler ? ex : (ex ? `@${post.username}: “${ex}” — MyMovieList` : `MyMovieList · @${post.username}`);
    return {url,text};
  }

  async function copyTextSafe(text){
    try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);return true;}}catch{}
    try{const ta=document.createElement('textarea');ta.value=text;ta.className='sr-only';document.body.append(ta);ta.select();document.execCommand('copy');ta.remove();return true;}catch{return false;}
  }

  function syncShareFooter(dlg){
    const count=shareSelectedHandles.size;
    const qb=dlg.querySelector('[data-wshare-quickbar]');
    const sb=dlg.querySelector('[data-wshare-sendbar]');
    const btn=dlg.querySelector('[data-wshare-submit]');
    const lbl=dlg.querySelector('[data-wshare-submit-label]');
    if(qb)qb.hidden=count>0;
    if(sb)sb.hidden=count===0;
    if(lbl)lbl.textContent=count>1 ? t('shareSendToCount').replace('{n}',String(count)) : t('reviewSendLabel');
    if(btn && !shareSending){
      delete btn.dataset.done;
      btn.disabled=count===0;
      btn.querySelector('.send-plane')?.getAnimations?.().forEach(a=>a.cancel());
    }
  }

  function renderShareFriends(dlg){
    const listEl=dlg.querySelector('[data-wshare-list]');
    if(!listEl)return;
    const rawQ=String(dlg.querySelector('[data-wshare-search]')?.value || '').trim().toLowerCase();
    const clean=rawQ.replace(/^@+/,'');
    const rows=shareFriendsCache.filter(p=>!clean || p.username.includes(clean) || (p.display_name || '').toLowerCase().includes(clean));
    if(clean && SHARE_HANDLE_RE.test(clean) && !rows.some(p=>p.username===clean)){
      rows.unshift({username:clean,display_name:'@'+clean,avatar_id:'cat-luna',subtitle:t('shareSendViaDm')});
    }
    if(!rows.length){
      listEl.innerHTML=`<p class="share-dm-state">${e(t('shareFriendsEmpty'))}</p>`;
      return;
    }
    listEl.innerHTML=rows.map(p=>{
      const sel=shareSelectedHandles.has(p.username);
      const sent=shareSentHandles.has(p.username);
      const sub=p.subtitle || ('@'+p.username);
      return `<button type="button" class="share-dm-row${sel?' is-selected':''}${sent?' is-sent':''}" role="checkbox" aria-checked="${sel}" data-wshare-toggle="${e(p.username)}">`+
        `<div class="share-dm-person"><img class="share-dm-avatar" src="/assets/avatars/${e(p.avatar_id || 'cat-luna')}.svg" width="42" height="42" alt=""><div class="share-dm-person-copy"><strong>${e(p.display_name || p.username)}</strong><small>${e(sub)}</small></div></div>`+
        (sent && !sel
          ? `<span class="share-row-sent-pill">✓ ${e(t('shareSentPill'))}</span>`
          : `<span class="share-check-ring${sel?' is-checked':''}" aria-hidden="true">${CHECK_SVG}</span>`)+
      `</button>`;
    }).join('');
  }

  function ensureShareDialog(){
    let dlg=document.getElementById('web-share-post-dialog');
    if(dlg)return dlg;
    dlg=document.createElement('dialog');
    dlg.id='web-share-post-dialog';
    dlg.className='share-dm-dialog';
    dlg.setAttribute('closedby','any');
    dlg.setAttribute('aria-labelledby','wshare-dm-title');
    dlg.innerHTML=
      `<div class="share-dm-shell">`+
        `<div class="share-dm-grab" aria-hidden="true"><span></span></div>`+
        `<h1 id="wshare-dm-title" class="sr-only"></h1>`+
        `<div class="share-dm-search-row">`+
          `<div class="share-dm-search-pill"><span class="share-dm-search-ico" aria-hidden="true">${SEARCH_SVG}</span><input type="search" class="share-dm-search-input" data-wshare-search maxlength="32" autocomplete="off" autofocus></div>`+
          `<button type="button" class="share-dm-close" data-wshare-close aria-label="Close">×</button>`+
        `</div>`+
        `<div class="share-dm-context" data-wshare-preview hidden></div>`+
        `<p class="share-dm-error" data-wshare-error role="alert" hidden></p>`+
        `<div class="share-dm-list" data-wshare-list></div>`+
        `<footer class="share-dm-footer">`+
          `<div class="share-dm-quickbar" data-wshare-quickbar>`+
            `<button type="button" class="share-quick-item" data-wshare-ext="native"><span class="share-quick-circle is-light" aria-hidden="true">${SHARE_NODES_SVG}</span><span data-wshare-l-native></span></button>`+
            `<button type="button" class="share-quick-item" data-wshare-ext="copy"><span class="share-quick-circle is-light share-copy-circle" aria-hidden="true">${LINK_SVG}</span><span data-wshare-l-copy></span></button>`+
            `<button type="button" class="share-quick-item" data-wshare-ext="whatsapp"><span class="share-quick-circle is-wa" aria-hidden="true">${WHATSAPP_SVG}</span><span>WhatsApp</span></button>`+
            `<button type="button" class="share-quick-item" data-wshare-ext="telegram"><span class="share-quick-circle is-tg" aria-hidden="true">${TELEGRAM_SVG}</span><span>Telegram</span></button>`+
          `</div>`+
          `<div class="share-dm-sendbar" data-wshare-sendbar hidden>`+
            `<input type="text" class="share-dm-note-input" data-wshare-note maxlength="240" autocomplete="off">`+
            `<button type="button" class="share-dm-send-btn" data-wshare-submit>`+
              `<span class="send-plane" aria-hidden="true">${PLANE_SVG}</span>`+
              `<span class="send-swap"><span class="send-label-idle" data-wshare-submit-label></span><span class="send-label-done" data-wshare-done-label aria-hidden="true"></span></span>`+
            `</button>`+
          `</div>`+
        `</footer>`+
      `</div>`;
    document.body.append(dlg);
    if(!('closedBy' in HTMLDialogElement.prototype)){
      const out=ev=>{const r=dlg.getBoundingClientRect();return ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom;};
      let downOut=false;
      dlg.addEventListener('pointerdown',ev=>{downOut=out(ev);});
      dlg.addEventListener('pointerup',ev=>{if(downOut && out(ev))dlg.close();});
    }
    dlg.addEventListener('close',()=>{dlg.returnValue='';activeSharePost=null;activeShareTrigger=null;shareSelectedHandles.clear();shareSending=false;});
    dlg.querySelector('[data-wshare-close]')?.addEventListener('click',()=>dlg.close());
    dlg.querySelector('[data-wshare-search]')?.addEventListener('input',()=>renderShareFriends(dlg));
    dlg.addEventListener('click',async ev=>{
      if(!activeSharePost)return;
      const tog=ev.target.closest?.('[data-wshare-toggle]');
      if(tog && !shareSending){
        const u=tog.dataset.wshareToggle;
        if(shareSelectedHandles.has(u))shareSelectedHandles.delete(u);
        else shareSelectedHandles.add(u);
        const errEl=dlg.querySelector('[data-wshare-error]');
        if(errEl){errEl.hidden=true;errEl.textContent='';}
        renderShareFriends(dlg);syncShareFooter(dlg);
        return;
      }
      const ext=ev.target.closest?.('[data-wshare-ext]');
      if(ext){
        const k=ext.dataset.wshareExt,{url,text}=buildExternalShare(activeSharePost);
        if(k==='copy'){
          await copyTextSafe(url);
          ext.dataset.done='';
          const cl=ext.querySelector('[data-wshare-l-copy]');
          if(cl)cl.textContent=t('shareCopied');
          toast(t('shareLinkCopied'));
          setTimeout(()=>{if(!ext.isConnected)return;delete ext.dataset.done;if(cl)cl.textContent=t('shareCopyLink');},1600);
        }else if(k==='native'){
          if(typeof navigator.share==='function'){try{await navigator.share({title:'MyMovieList',text,url});dlg.close();}catch{}}
          else{await copyTextSafe(`${text}\n${url}`);toast(t('shareLinkCopied'));}
        }else if(k==='whatsapp'){
          window.open(`https://wa.me/?text=${encodeURIComponent(text+' '+url)}`,'_blank','noopener,noreferrer');
        }else if(k==='telegram'){
          window.open(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`,'_blank','noopener,noreferrer');
        }
        return;
      }
      const btn=ev.target.closest?.('[data-wshare-submit]');
      if(!btn || shareSending || shareSelectedHandles.size===0)return;
      const targets=[...shareSelectedHandles];
      const errEl=dlg.querySelector('[data-wshare-error]');
      if(errEl){errEl.hidden=true;errEl.textContent='';}
      const note=dlg.querySelector('[data-wshare-note]')?.value || '';
      const plane=btn.querySelector('.send-plane');
      shareSending=true;btn.disabled=true;
      flyPaperPlane(plane);
      const body=buildShareDmBody(activeSharePost,note);
      const mFields=(activeSharePost.movie && activeSharePost.movie.tmdb_id)
        ? {movie_tmdb_id:activeSharePost.movie.tmdb_id,movie_title:activeSharePost.movie.title || '',movie_year:activeSharePost.movie.year || null,movie_poster_path:activeSharePost.movie.poster_path || ''}
        : {};
      const ok=[],bad=[];
      for(const u of targets){
        try{await api('dm/send',{username:u,body,...mFields},state.owner);ok.push(u);shareSentHandles.add(u);shareSelectedHandles.delete(u);}
        catch(err){bad.push({u,code:err?.code});}
      }
      if(ok.length){
        btn.dataset.done='';
        toast(ok.length===1 ? t('shareSentOneToast').replace('{user}',ok[0]) : t('shareSentManyToast').replace('{n}',String(ok.length)));
        if(activeShareTrigger && activeShareTrigger.isConnected){
          const cp=activeShareTrigger.querySelector('.send-plane');
          flyPaperPlane(cp);setTimeout(()=>returnPaperPlane(cp),640);
        }
      }
      if(bad.length){
        shareSending=false;
        if(!ok.length)returnPaperPlane(plane);
        if(errEl){errEl.textContent=`@${bad[0].u}: ${shareDmErr(bad[0].code)}`;errEl.hidden=false;}
        renderShareFriends(dlg);syncShareFooter(dlg);
        return;
      }
      const nEl=dlg.querySelector('[data-wshare-note]');
      if(nEl)nEl.value='';
      renderShareFriends(dlg);
      setTimeout(()=>{shareSending=false;if(dlg.open)syncShareFooter(dlg);},1250);
    });
    return dlg;
  }

  async function openSharePostDialog(postId,triggerBtn){
    if(!state.user){openAuth?.('signin');return;}
    const post=postShareCache.get(String(postId));
    if(!post)return;
    const dlg=ensureShareDialog();
    activeSharePost=post;
    activeShareTrigger=triggerBtn || null;
    shareSelectedHandles=new Set();
    shareSentHandles=new Set();
    shareSending=false;
    dlg.querySelector('#wshare-dm-title').textContent=t('shareDialogTitle');
    const closeBtn=dlg.querySelector('[data-wshare-close]');
    if(closeBtn)closeBtn.setAttribute('aria-label',t('dmClose'));
    const sIn=dlg.querySelector('[data-wshare-search]');
    const nIn=dlg.querySelector('[data-wshare-note]');
    if(sIn){sIn.value='';sIn.placeholder=t('shareSearchPlaceholder');}
    if(nIn){nIn.value='';nIn.placeholder=t('shareNotePlaceholder');}
    const ln=dlg.querySelector('[data-wshare-l-native]');if(ln)ln.textContent=t('shareNativeLabel');
    const lc=dlg.querySelector('[data-wshare-l-copy]');if(lc)lc.textContent=t('shareCopyLink');
    const ld=dlg.querySelector('[data-wshare-done-label]');if(ld)ld.textContent=t('shareSentPill');
    const copyExt=dlg.querySelector('[data-wshare-ext="copy"]');if(copyExt)delete copyExt.dataset.done;
    const errEl=dlg.querySelector('[data-wshare-error]');
    if(errEl){errEl.hidden=true;errEl.textContent='';}
    const prev=dlg.querySelector('[data-wshare-preview]');
    if(prev){
      const ex=post.is_spoiler ? t('shareSpoilerPreview') : String(post.body || '').replace(/\s+/g,' ').trim().slice(0,90);
      const fc=post.movie && post.movie.tmdb_id ? `<span class="share-dm-film-tag">🎬 ${e(post.movie.title || 'TMDB #'+post.movie.tmdb_id)}${post.movie.year?' ('+e(post.movie.year)+')':''}</span>` : '';
      prev.innerHTML=`<span class="share-dm-context-copy"><strong>@${e(post.username)}</strong>${ex?' · '+e(ex):''}</span>${fc}`;
      prev.hidden=false;
    }
    syncShareFooter(dlg);
    const listEl=dlg.querySelector('[data-wshare-list]');
    if(listEl)listEl.innerHTML=`<p class="share-dm-state">${e(t('shareLoadingFriends'))}</p>`;
    if(!dlg.open)dlg.showModal();
    const [thRes,flRes]=await Promise.all([
      api('dm/threads?limit=20',undefined,state.owner).catch(()=>({})),
      api('follows/mine?tab=following&limit=40',undefined,state.owner).catch(()=>({}))
    ]);
    const seen=new Set(), list=[];
    for(const th of (Array.isArray(thRes?.threads)?thRes.threads:[])){
      const u=String(th?.peer?.username || '').toLowerCase();
      if(!u || seen.has(u))continue;
      seen.add(u);
      list.push({username:u,display_name:th.peer.display_name || u,avatar_id:th.peer.avatar_id || 'cat-luna',subtitle:t('shareRecentChat')});
    }
    const fRows=Array.isArray(flRes?.rows)?flRes.rows:[];
    fRows.sort((a,b)=>Number(Boolean(b?.follows_me))-Number(Boolean(a?.follows_me)));
    for(const f of fRows){
      const u=String(f?.username || '').toLowerCase();
      if(!u || seen.has(u))continue;
      seen.add(u);
      list.push({username:u,display_name:f.display_name || u,avatar_id:f.avatar_id || 'cat-luna',subtitle:f.follows_me?t('shareMutualFollow'):'@'+u});
    }
    shareFriendsCache=list;
    if(dlg.open)renderShareFriends(dlg);
  }

  const starterTags=()=>String(t('feedStarterTags') || '').split(',').map(s=>s.trim()).filter(Boolean);

  const fmtDate=isoStr=>{
    if(!isoStr)return '';
    try{
      return new Intl.DateTimeFormat(intlLocale(state.lang),{day:'numeric',month:'short',year:'numeric'}).format(new Date(isoStr));
    }catch{return String(isoStr).slice(0,10);}
  };

  const fmtRelative=isoStr=>{
    if(!isoStr)return '';
    const ts=Date.parse(isoStr);
    if(!Number.isFinite(ts))return fmtDate(isoStr);
    const diffSec=Math.max(0,Math.floor((Date.now()-ts)/1000));
    if(diffSec<60)return t('justNow');
    if(diffSec<3600)return t('minAgo').replace('{n}',String(Math.floor(diffSec/60)));
    if(diffSec<86400)return t('hourAgo').replace('{n}',String(Math.floor(diffSec/3600)));
    if(diffSec<7*86400)return t('dayAgo').replace('{n}',String(Math.floor(diffSec/86400)));
    return fmtDate(isoStr);
  };

  function feedFilterHref(basePath,{q='',tag='',tmdbId=null}={}){
    const params=new URLSearchParams();
    if(basePath==='/social')params.set('view','feed');
    if(q)params.set('q',q);
    if(tag)params.set('tag',tag);
    if(tmdbId)params.set('tmdb_id',String(tmdbId));
    const qs=params.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  }

  function detectTopicMood(r){
    if(r.tmdb_id)return null;
    const tags=Array.isArray(r.tags) && r.tags.length ? r.tags : extractInlineTags(r.body);
    if(!tags.length)return null;
    const set=new Set(tags.map(normalizeFeedTag));
    if(['öneri','oneri','tavsiye','bugünneizlesem','neizlesem','recs','recommend','recomendaciones','empfehlung','empfehlungen','recomendações','recomendacoes','recommandations','consigli','tips'].some(k=>set.has(k))){
      return {cls:'is-topic-rec',label:t('topicRec')};
    }
    if(['izledim','watched','sinema','vizyon','visto','gesehen','vu','sett'].some(k=>set.has(k))){
      return {cls:'is-topic-watch',label:t('topicWatch')};
    }
    if(['favoriler','favori','liste','top10','favorites','klasikler','classics','favoritos','favoriten','favoris','preferiti','favoriter','clásicos','klassiker','classiques','classici','klassiker'].some(k=>set.has(k))){
      return {cls:'is-topic-fav',label:t('topicFav')};
    }
    if(['tartışma','tartisma','spoilersohbet','teori','discussion','debate','diskussion','discussão','discussao','débat','debat','discussione'].some(k=>set.has(k))){
      return {cls:'is-topic-debate',label:t('topicDebate')};
    }
    return null;
  }

  function formatBodyHtml(text,{linkTags=false,basePath='/feed'}={}){
    const escaped=e(text);
    const withTags=linkTags
      ? escaped.replace(/(^|[\s(>.,!?;:—–\-])#([\p{L}][\p{L}\p{N}_]{1,29})/gu,(_,lead,rawTag)=>{
          const norm=normalizeFeedTag(rawTag);
          const href=feedFilterHref(basePath,{tag:norm});
          return `${lead}<a class="feed-tag-pill" href="${e(href)}" data-route>#${rawTag}</a>`;
        })
      : escaped;
    return withTags.replace(/\n/g,'<br>');
  }

  function insertAtCursor(textarea,snippet){
    if(!textarea)return;
    const start=typeof textarea.selectionStart==='number' ? textarea.selectionStart : textarea.value.length;
    const end=typeof textarea.selectionEnd==='number' ? textarea.selectionEnd : textarea.value.length;
    const max=Number(textarea.dataset.maxChars || (textarea.maxLength>0 ? textarea.maxLength : 0)) || (communityLimits().isFounder ? 20000 : 600);
    const next=textarea.value.slice(0,start)+snippet+textarea.value.slice(end);
    if(next.length>max)return;
    textarea.value=next;
    const pos=start+snippet.length;
    textarea.focus();
    try{textarea.setSelectionRange(pos,pos);}catch{}
    textarea.dispatchEvent(new Event('input',{bubbles:true}));
  }

  function hidePopoverEl(el){
    if(!el)return;
    if(hasNativePopover){
      try{if(el.matches(':popover-open'))el.hidePopover();}catch{}
    }else{
      el.classList.remove('is-open');
    }
  }

  function togglePopoverFallback(el){
    if(!el || hasNativePopover)return;
    const willOpen=!el.classList.contains('is-open');
    document.querySelectorAll('.feed-picker-popover.is-open').forEach(p=>p.classList.remove('is-open'));
    if(willOpen)el.classList.add('is-open');
  }

  function ensureEmojiPopover(){
    if(typeof document==='undefined' || !document.body)return null;
    let pop=document.getElementById('feed-emoji-pop');
    if(pop)return pop;
    pop=document.createElement('div');
    pop.id='feed-emoji-pop';
    pop.setAttribute('popover','auto');
    pop.className='feed-picker-popover is-emoji-pop';
    pop.innerHTML=`<div class="feed-emoji-grid">${CINEMA_EMOJIS.map(em=>`<button type="button" class="feed-emoji-btn" data-insert-emoji="${em}">${em}</button>`).join('')}</div>`;
    document.body.appendChild(pop);
    if(!hasNativePopover && !document.body.dataset.popoverFallbackBound){
      document.body.dataset.popoverFallbackBound='1';
      document.addEventListener('keydown',ev=>{
        if(ev.key==='Escape')document.querySelectorAll('.feed-picker-popover.is-open').forEach(p=>p.classList.remove('is-open'));
      });
      document.addEventListener('click',ev=>{
        if(!ev.target.closest?.('.feed-picker-popover, [popovertarget]')){
          document.querySelectorAll('.feed-picker-popover.is-open').forEach(p=>p.classList.remove('is-open'));
        }
      });
    }
    return pop;
  }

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

  const SPOILER_SVG='<svg class="composer-toggle-ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
  const FEED_SVG='<svg class="composer-toggle-ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/></svg>';
  const LOCK_SVG='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';

  const TRANSLATE_UI={
    tr:{cta:'Türkçeye çevir',loading:'Çevriliyor…',hide:'Çeviriyi gizle',badge:'Çevrildi',badgeFrom:'{lang} çevrildi',same:'Zaten Türkçe görünüyor',err:'Şu an çevrilemedi. Biraz sonra tekrar dene.',names:{en:'İngilizceden',tr:'Türkçeden',es:'İspanyolcadan',de:'Almancadan',pt:'Portekizceden',fr:'Fransızcadan',it:'İtalyancadan',sv:'İsveççeden',ru:'Rusçadan',ja:'Japoncadan',ko:'Koreceden',zh:'Çinceden',ar:'Arapçadan',el:'Yunancadan',hi:'Hintçeden'}},
    en:{cta:'Translate to English',loading:'Translating…',hide:'Hide translation',badge:'Translated',badgeFrom:'Translated from {lang}',same:'Already in English',err:'Could not translate right now. Try again shortly.',names:{en:'English',tr:'Turkish',es:'Spanish',de:'German',pt:'Portuguese',fr:'French',it:'Italian',sv:'Swedish',ru:'Russian',ja:'Japanese',ko:'Korean',zh:'Chinese',ar:'Arabic',el:'Greek',hi:'Hindi'}},
    es:{cta:'Traducir al español',loading:'Traduciendo…',hide:'Ocultar traducción',badge:'Traducido',badgeFrom:'Traducido del {lang}',same:'Ya está en español',err:'No se pudo traducir ahora.',names:{en:'inglés',tr:'turco',es:'español',de:'alemán',pt:'portugués',fr:'francés',it:'italiano',sv:'sueco',ru:'ruso',ja:'japonés',ko:'coreano',zh:'chino',ar:'árabe'}},
    de:{cta:'Auf Deutsch übersetzen',loading:'Übersetze…',hide:'Übersetzung ausblenden',badge:'Übersetzt',badgeFrom:'Aus dem {lang} übersetzt',same:'Bereits auf Deutsch',err:'Übersetzung gerade nicht möglich.',names:{en:'Englischen',tr:'Türkischen',es:'Spanischen',de:'Deutschen',pt:'Portugiesischen',fr:'Französischen',it:'Italienischen',sv:'Schwedischen',ru:'Russischen',ja:'Japanischen',ko:'Koreanischen',zh:'Chinesischen',ar:'Arabischen'}},
    pt:{cta:'Traduzir para português',loading:'Traduzindo…',hide:'Ocultar tradução',badge:'Traduzido',badgeFrom:'Traduzido do {lang}',same:'Já está em português',err:'Não foi possível traduzir agora.',names:{en:'inglês',tr:'turco',es:'espanhol',de:'alemão',pt:'português',fr:'francês',it:'italiano',sv:'sueco',ru:'ruso',ja:'japonês',ko:'coreano',zh:'chinês',ar:'árabe'}},
    fr:{cta:'Traduire en français',loading:'Traduction…',hide:'Masquer la traduction',badge:'Traduit',badgeFrom:'Traduit de : {lang}',same:'Déjà en français',err:'Impossible de traduire pour le moment.',names:{en:'anglais',tr:'turc',es:'espagnol',de:'allemand',pt:'portugais',fr:'français',it:'italien',sv:'suédois',ru:'russe',ja:'japonais',ko:'coréen',zh:'chinois',ar:'arabe'}},
    it:{cta:'Traduci in italiano',loading:'Traduzione…',hide:'Nascondi traduzione',badge:'Tradotto',badgeFrom:'Tradotto da: {lang}',same:'Già in italiano',err:'Impossibile tradurre ora.',names:{en:'inglese',tr:'turco',es:'spagnolo',de:'tedesco',pt:'portoghese',fr:'francese',it:'italiano',sv:'svedese',ru:'russo',ja:'giapponese',ko:'coreano',zh:'cinese',ar:'arabo'}},
    sv:{cta:'Översätt till svenska',loading:'Översätter…',hide:'Dölj översättning',badge:'Översatt',badgeFrom:'Översatt från {lang}',same:'Redan på svenska',err:'Kunde inte översätta just nu.',names:{en:'engelska',tr:'turkiska',es:'spanska',de:'tyska',pt:'portugisiska',fr:'franska',it:'italienska',sv:'svenska',ru:'ryska',ja:'japanska',ko:'koreanska',zh:'kinesiska',ar:'arabiska'}},
  };
  const translateSourceCache=new Map();
  const translateResultCache=new Map();
  const activeUiLang=()=>String(state.lang || 'en').toLowerCase().slice(0,2);
  const trUi=()=>TRANSLATE_UI[activeUiLang()] || TRANSLATE_UI.en;
  function translateBadgeText(ui,detectedLang,target){
    const code=String(detectedLang || '').toLowerCase().slice(0,2);
    if(code && code!==target && ui.names?.[code])return ui.badgeFrom.replace('{lang}',ui.names[code]);
    return ui.badge;
  }

  function renderBody(text,isSpoiler,targetKey,{linkTags=false,shortThought=false,basePath='/feed'}={}){
    const html=formatBodyHtml(text,{linkTags,basePath});
    const cls='review-body-text'+(shortThought ? ' is-short-thought' : '');
    const lang=activeUiLang();
    const offer=shouldOfferTranslate(text,lang);
    if(offer){
      if(translateSourceCache.size>400)translateSourceCache.clear();
      translateSourceCache.set(targetKey,{text:String(text || ''),linkTags,basePath});
    }
    const ui=trUi();
    const translateBlock=offer
      ? `<div class="review-translate-wrap" data-translate-wrap="${e(targetKey)}"${isSpoiler?' data-spoiler-translate hidden':''}>`+
          `<button type="button" class="review-translate-btn" data-translate-post="${e(targetKey)}" aria-expanded="false">`+
            `<span class="review-translate-ico" aria-hidden="true">🌐</span>`+
            `<span data-translate-label>${e(ui.cta)}</span>`+
          `</button>`+
          `<div class="review-translated-box" data-translated-box hidden></div>`+
        `</div>`
      : '';
    if(!isSpoiler)return `<p class="${cls}">${html}</p>${translateBlock}`;
    return `<div class="spoiler-box" data-spoiler-box="${e(targetKey)}" data-revealed="false">`+
      `<p class="${cls} is-spoiler-blur" aria-hidden="true">${html}</p>`+
      `<button type="button" class="spoiler-reveal-btn" data-toggle-spoiler="${e(targetKey)}">⚠ ${e(t('spoilerCurtain'))}</button>`+
      translateBlock+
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
        `<a class="review-author" href="/u/${e(rp.username)}"><img class="medallion-avatar is-xs" src="${avatar}" alt="" width="24" height="24"><span class="review-author-text"><span class="review-author-name"><strong>${e(rp.display_name || rp.username)}</strong>${flagHtml(rp.country_code,'xs',state.lang)}</span><small>@${e(rp.username)}</small></span></a>`+
        `<div class="review-meta-right"><time>${e(origin==='feed' ? fmtRelative(rp.created_at) : fmtDate(rp.created_at))}</time>${menu}</div>`+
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
    const {isFounder,replyMax}=communityLimits();
    return `<form class="review-reply-form" data-reply-form="${e(reviewId)}" data-reply-origin="${e(origin)}" hidden>`+
      `<textarea name="body" rows="2"${isFounder ? ` data-founder-unlimited="1" data-max-chars="${replyMax}"` : ` maxlength="${replyMax}"`} required placeholder="${e(t('replyPlaceholder'))}"></textarea>`+
      `<div class="review-reply-controls">`+
        `<div class="review-reply-tools">`+
          `<button type="button" class="feed-tool-btn is-compact" popovertarget="feed-emoji-pop" data-emoji-trigger aria-label="${e(t('feedEmojiLabel'))}" title="${e(t('feedEmojiLabel'))}">😊</button>`+
          `<label class="composer-toggle is-spoiler is-compact"><span class="composer-toggle-main">${SPOILER_SVG}<span>${e(t('markSpoiler'))}</span></span><input class="composer-switch is-sm" type="checkbox" role="switch" name="is_spoiler"></label>`+
          (!ugcAccepted ? `<label class="check-row is-compact is-ugc-consent"><input class="composer-checkbox" type="checkbox" name="accept_ugc" required><span>${e(t('acceptUgcShort'))}</span></label>` : '')+
        `</div>`+
        `<button type="submit" class="button small">${e(t('postReply'))}</button>`+
      `</div>`+
    `</form>`;
  }

  function feedFilmEmbedInner(m,tmdbId,rating){
    const title=displayMovieTitle(m,'TMDB #'+tmdbId,{mode:state.titleMode || 'original',lang:state.lang});
    const poster=image(m?.poster_path,'w185');
    const bg=image(m?.backdrop_path,'w780') || poster;
    const year=m?.release_date?.slice(0,4) || '';
    return (bg ? `<div class="feed-film-embed-bg" aria-hidden="true"><img src="${bg}" alt="" loading="lazy" decoding="async"></div>` : '')+
      `<div class="feed-film-embed-poster">`+
        (poster ? `<img src="${poster}" alt="" width="68" height="102" loading="lazy" decoding="async">` : `<span class="feed-movie-ph is-embed">🎬</span>`)+
      `</div>`+
      `<div class="feed-film-embed-meta">`+
        `<span class="feed-film-embed-eyebrow">${e(t('feedFilmLabel'))}</span>`+
        `<strong>${e(title)}</strong>`+
        `<div class="feed-film-embed-sub">`+
          (year ? `<span>${e(year)}</span>` : '')+
          (rating ? `<span class="feed-film-embed-rating">★ ${Number(rating)}/10</span>` : '')+
        `</div>`+
        `<span class="feed-film-embed-cta">${e(t('feedInspectFilm'))} →</span>`+
      `</div>`;
  }

  function feedGifEmbedMarkup(gifUrl){
    if(!gifUrl || !VERIFIED_GIF_URL_RE.test(gifUrl))return '';
    return `<div class="feed-gif-embed">`+
      `<img src="${e(gifUrl)}" alt="GIF" loading="lazy" decoding="async">`+
      `<span class="feed-gif-badge">${gifBadgeLabel(gifUrl)}</span>`+
    `</div>`;
  }

  function reviewCard(r,{origin='detail',movieHtml='',movie=null,basePath='/feed'}={}){
    const avatar=`/assets/avatars/${e(r.avatar_id || 'cat-luna')}.svg`;
    const replies=Array.isArray(r.replies) ? r.replies : [];
    const isFeed=origin==='feed';
    const hasFilm=isFeed && Boolean(movieHtml);
    const hasGif=isFeed && Boolean(r.gif_url && VERIFIED_GIF_URL_RE.test(r.gif_url));
    const mood=isFeed ? detectTopicMood(r) : null;
    const shortThought=isFeed && !hasFilm && !hasGif && String(r.body || '').trim().length<=120;
    const menuItems=[];
    if(r.is_mine && origin==='detail'){
      menuItems.push(`<button type="button" class="review-menu-item" data-edit-my-review="${r.tmdb_id}">${e(t('edit'))}</button>`);
    }
    if(r.is_mine){
      menuItems.push(`<button type="button" class="review-menu-item is-danger" data-delete-review="${e(r.id)}" data-review-tmdb="${r.tmdb_id ?? ''}">${e(t('deleteReview'))}</button>`);
    }
    if(state.user && !r.is_mine){
      menuItems.push(`<button type="button" class="review-menu-item" data-report-type="review" data-report-id="${e(r.id)}" data-report-user="${e(r.username)}">${e(t('reportContent'))}</button>`);
      menuItems.push(`<button type="button" class="review-menu-item is-danger" data-block-user="${e(r.username)}">${e(t('blockUser').replace('{user}','@'+r.username))}</button>`);
    }
    const menu=menuItems.length
      ? `<details class="review-more-menu"><summary aria-label="${e(t('moreActions'))}">⋯</summary><div class="review-more-pop">${menuItems.join('')}</div></details>`
      : '';
    const stamp=isFeed ? fmtRelative(r.shared_at || r.created_at) : fmtDate(r.created_at);
    const cardClasses=[
      'review-card',
      isFeed ? 'is-feed-card' : '',
      mood ? mood.cls : '',
      hasFilm ? 'has-film-embed' : '',
    ].filter(Boolean).join(' ');
    const cacheMovie=(r.tmdb_id && movie)
      ? {tmdb_id:Number(r.tmdb_id),title:displayMovieTitle(movie,'TMDB #'+r.tmdb_id,{mode:state.titleMode || 'original',lang:state.lang}),year:movie.release_date?Number(movie.release_date.slice(0,4)):null,poster_path:movie.poster_path || ''}
      : (r.tmdb_id ? {tmdb_id:Number(r.tmdb_id),title:'',year:null,poster_path:''} : null);
    postShareCache.set(String(r.id),{
      id:String(r.id),
      username:String(r.username || ''),
      display_name:String(r.display_name || r.username || ''),
      body:String(r.body || ''),
      is_spoiler:Boolean(r.is_spoiler),
      movie:cacheMovie
    });
    return `<article class="${cardClasses}" data-review-card="${e(r.id)}" data-review-author="${e(r.username)}">`+
      `<div class="review-card-head">`+
        `<a class="review-author" href="/u/${e(r.username)}"><img class="medallion-avatar is-sm" src="${avatar}" alt="" width="34" height="34"><span class="review-author-text"><span class="review-author-name"><strong>${e(r.display_name || r.username)}</strong>${flagHtml(r.country_code,'xs',state.lang)}</span><small>@${e(r.username)} · ${e(stamp)}</small></span></a>`+
        `<div class="review-meta-right">`+
          (mood ? `<span class="feed-topic-badge ${mood.cls}">${e(mood.label)}</span>` : '')+
          (!isFeed && r.rating ? `<span class="review-rating-pill">★ ${Number(r.rating)}/10</span>` : '')+
          (r.share_to_feed && origin==='detail' ? `<span class="review-shared-pill">${e(t('sharedToFeedBadge'))}</span>` : '')+
          menu+
        `</div>`+
      `</div>`+
      renderBody(r.body,r.is_spoiler,'review:'+r.id,{linkTags:isFeed,shortThought,basePath})+
      movieHtml+
      (hasGif ? feedGifEmbedMarkup(r.gif_url) : '')+
      `<div class="review-card-actions">`+
        `<button type="button" class="review-action-btn review-like-btn ${r.liked_by_me?'is-liked':''}" data-review-like="${e(r.id)}" aria-pressed="${Boolean(r.liked_by_me)}" aria-label="${e(t('reviewLikeLabel'))}">`+
          `<span class="like-heart-stage" aria-hidden="true"><span class="like-ring"></span><span class="like-sparks"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>${HEART_SVG}</span>`+
          `<span class="like-count-roll" data-like-count><span>${Number(r.like_count || 0)}</span></span>`+
        `</button>`+
        `<button type="button" class="review-action-btn" data-toggle-reply-form="${e(r.id)}">💬 ${e(t('replyAction'))} <span data-reply-count>${Number(r.reply_count ?? replies.length)}</span></button>`+
        `<button type="button" class="review-action-btn review-share-btn" data-share-post="${e(r.id)}" aria-label="${e(t('reviewSendLabel'))}" title="${e(t('reviewSendLabel'))}"><span class="send-plane" aria-hidden="true">${PLANE_SVG}</span><span>${e(t('reviewSendLabel'))}</span></button>`+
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
    const {isFounder,reviewMax}=communityLimits();
    return `<form class="review-composer" data-review-form="${tmdbId}">`+
      `<div class="review-composer-head"><strong>${e(myReview ? t('editMyReview') : t('writeReviewTitle'))}</strong><small>${e(t('publicReviewNotice'))}</small></div>`+
      `<div class="review-rate-row"><span class="field-label">${e(t('reviewRatingOptional'))}</span><div class="rating-strip" role="group">${ratingButtons}<button type="button" class="rate-pill rate-clear" data-review-rate="" aria-label="${e(t('clearRating'))}">×</button></div><input type="hidden" name="rating" value="${e(chosenRating)}"></div>`+
      `<label class="field"><textarea name="body" rows="3"${isFounder ? ` data-founder-unlimited="1" data-max-chars="${reviewMax}"` : ` maxlength="${reviewMax}"`} required placeholder="${e(t('reviewPlaceholder'))}">${e(myReview?.body || '')}</textarea><span class="review-char-hint" data-review-chars>${formatCharCounter((myReview?.body || '').length,reviewMax,isFounder)}</span></label>`+
      `<div class="review-composer-flags">`+
        `<label class="composer-toggle is-spoiler">`+
          `<span class="composer-toggle-main"><span class="composer-toggle-badge" aria-hidden="true">${SPOILER_SVG}</span><span class="composer-toggle-copy"><strong>${e(t('markSpoiler'))}</strong><small>${e(t('spoilerSub'))}</small></span></span>`+
          `<input class="composer-switch" type="checkbox" role="switch" name="is_spoiler" ${myReview?.is_spoiler?'checked':''}>`+
        `</label>`+
        `<label class="composer-toggle is-feed">`+
          `<span class="composer-toggle-main"><span class="composer-toggle-badge" aria-hidden="true">${FEED_SVG}</span><span class="composer-toggle-copy"><strong>${e(t('shareToFeedLabel'))}</strong><small>${e(t('shareToFeedSub'))}</small></span></span>`+
          `<input class="composer-switch" type="checkbox" role="switch" name="share_to_feed" ${myReview?.share_to_feed?'checked':''}>`+
        `</label>`+
      `</div>`+
      `<div class="review-private-gate" data-review-private-gate ${(!profilePublic && myReview?.share_to_feed) ? '' : 'hidden'}>`+
        `<span>${e(t('needPublicReview'))}</span>`+
        `<button type="button" class="button secondary small" data-publish-profile-for-feed>${e(t('makePublicBtn'))}</button>`+
      `</div>`+
      (!ugcAccepted ? `<label class="check-row is-ugc-consent"><input class="composer-checkbox" type="checkbox" name="accept_ugc" required><span>${e(t('acceptUgcLong'))} <a href="/terms" target="_blank" rel="noopener">${e(t('termsLink'))}</a></span></label>` : '')+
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
    ensureEmojiPopover();
    const id=Number(tmdbId);
    container.innerHTML=`<section class="community-reviews-section"><div class="status-line"><span class="spinner"></span> ${e(t('loadingReviews'))}</div></section>`;
    try{
      const [data,share]=await Promise.all([
        api(`reviews/movie?tmdb_id=${id}`),
        state.user && ensureSharingStatus ? ensureSharingStatus().catch(()=>null) : Promise.resolve(null),
      ]);
      if(view!==undefined && view!==state.view)return;
      if(!container.isConnected)return;
      ugcAccepted=Boolean(data.ugc_accepted);
      if(share && typeof share.is_public==='boolean')profilePublic=share.is_public;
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
      const nLang=normalizeLang(state.lang);
      const catLang=(nLang!=='en' && state.titleMode==='localized') ? nLang : 'en';
      const ids=top.map(en=>Number(en.key.slice(5)));
      const meta=store.metadataBatch ? await store.metadataBatch(ids.flatMap(id=>[catLang+':'+id,'en:'+id,nLang+':'+id])) : {};
      const picks=[];
      for(const en of top){
        const id=Number(en.key.slice(5));
        const m=meta[catLang+':'+id] || meta['en:'+id] || meta[nLang+':'+id];
        if(!m)continue;
        const item={
          id,
          title:displayMovieTitle(m,'TMDB #'+id,{mode:state.titleMode || 'original',lang:nLang}),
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
    const chosenRating=film.rating ?? feedLibraryRatings.get(film.id) ?? '';
    const ratingButtons=Array.from({length:10},(_,i)=>{
      const val=i+1;
      const active=Number(chosenRating)===val;
      return `<button type="button" class="rate-pill ${active?'selected':''}" data-review-rate="${val}" aria-pressed="${active}">${val}</button>`;
    }).join('');
    return `<div class="feed-selected-film-wrap">`+
      `<div class="feed-selected-film">`+
        (poster ? `<img src="${poster}" alt="" width="40" height="60">` : `<span class="feed-movie-ph">🎬</span>`)+
        `<div class="feed-selected-info"><strong>${e(film.title)}</strong>${film.year?`<small>${e(film.year)}</small>`:''}</div>`+
        `<button type="button" class="button secondary small" data-feed-clear-film>${e(t('feedRemove'))} ×</button>`+
      `</div>`+
      `<div class="review-rate-row is-compact"><span class="field-label">${e(t('reviewRatingOptional'))}</span><div class="rating-strip" role="group">${ratingButtons}<button type="button" class="rate-pill rate-clear" data-review-rate="" aria-label="${e(t('clearRating'))}">×</button></div></div>`+
    `</div>`;
  }

  function selectedFeedGifMarkup(gif){
    if(!gif || !VERIFIED_GIF_URL_RE.test(gif.url || ''))return '';
    return `<div class="feed-selected-gif">`+
      `<img src="${e(gif.preview_url || gif.url)}" alt="GIF" loading="lazy">`+
      `<span class="feed-gif-badge">${gifBadgeLabel(gif.url)}</span>`+
      `<button type="button" class="feed-gif-remove" data-feed-clear-gif aria-label="${e(t('feedRemove'))}">×</button>`+
    `</div>`;
  }

  function filmDrawerMarkup(recentPicks=[]){
    const recentHtml=recentPicks.length
      ? `<div class="feed-recent-picks"><span class="feed-recent-label">${e(t('feedRecentPicks'))}:</span>${recentPicks.map(p=>`<button type="button" class="feed-recent-chip" data-feed-pick="${p.id}">🎬 ${e(p.title)}${p.rating?` <b>★${p.rating}</b>`:''}</button>`).join('')}</div>`
      : '';
    return `<div class="feed-film-drawer" data-feed-film-drawer ${feedFilmDrawerOpen ? '' : 'hidden'}>`+
      `<div class="feed-film-search-wrap">`+
        `<input type="search" class="feed-film-search-input" data-feed-film-search autocomplete="off" maxlength="80" placeholder="${e(t('feedPickFilmPlaceholder'))}" aria-label="${e(t('feedPickFilmPlaceholder'))}">`+
        `<div class="feed-picker-results" data-feed-picker-results hidden role="listbox"></div>`+
      `</div>${recentHtml}</div>`;
  }

  function feedComposerMarkup(hasUsername,recentPicks=[],welcomeFirstPost=false){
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
    if(!profilePublic && !welcomeFirstPost){
      return `<section class="feed-composer-card is-private-gate" data-feed-private-gate aria-label="${e(t('needPublicTitle'))}">`+
        `<div class="private-gate-head">`+
          `<span class="private-gate-icon" aria-hidden="true">${LOCK_SVG}</span>`+
          `<div class="private-gate-copy"><strong>${e(t('needPublicTitle'))}</strong><p>${e(t('needPublicFeed'))}</p></div>`+
        `</div>`+
        `<div class="private-gate-actions">`+
          `<button type="button" class="button small" data-publish-profile-for-feed>${e(t('makePublicBtn'))}</button>`+
          `<a class="button secondary small" href="/profile" data-route>${e(t('profileSettingsBtn'))}</a>`+
        `</div>`+
        `<div class="form-error" data-review-error role="alert"></div>`+
      `</section>`;
    }
    const avatar=`/assets/avatars/${e(state.user.profile?.avatar_id || 'cat-luna')}.svg`;
    const chosenRating=selectedFeedFilm ? (selectedFeedFilm.rating ?? feedLibraryRatings.get(selectedFeedFilm.id) ?? '') : '';
    const starterHtml=welcomeFirstPost ? '' : starterTags().map(tag=>
      `<button type="button" class="feed-starter-chip" data-feed-starter-tag="${e(tag)}">+ #${e(tag)}</button>`
    ).join('');
    const headHtml=welcomeFirstPost
      ? `<div class="fp-welcome-head">`+
          `<div class="fp-welcome-copy">`+
            `<span class="fp-welcome-eyebrow">✦ ${e(t('firstPostEyebrow'))}</span>`+
            `<h2>${e(t('firstPostTitle'))}</h2>`+
            `<p>${e(t('firstPostSub'))}</p>`+
          `</div>`+
          `<button type="button" class="fp-welcome-dismiss" data-dismiss-first-post-welcome aria-label="${e(t('close'))}" title="${e(t('close'))}">×</button>`+
        `</div>`
      : `<div class="feed-composer-top">`+
          `<img class="medallion-avatar is-sm" src="${avatar}" alt="" width="38" height="38">`+
          `<div><strong>${e(t('feedComposeTitle'))}</strong><small>${e(t('feedComposeNotice'))}</small></div>`+
        `</div>`;
    const needsConsent=welcomeFirstPost ? (!profilePublic || !ugcAccepted) : !ugcAccepted;
    const consentLabel=(welcomeFirstPost && !profilePublic) ? t('firstPostConsentPublic') : t('acceptUgcShort');
    const {isFounder,feedMax}=communityLimits();
    return `<section class="feed-composer-card${welcomeFirstPost?' is-first-post-welcome':''}"${welcomeFirstPost?' data-first-post-welcome':''} aria-label="${e(t(welcomeFirstPost ? 'firstPostTitle' : 'feedComposeTitle'))}">`+
      `<form class="feed-composer-form" data-feed-composer${welcomeFirstPost?' data-first-post-mode="1"':''}>`+
        headHtml+
        `<input type="hidden" name="tmdb_id" value="${selectedFeedFilm?selectedFeedFilm.id:''}">`+
        `<input type="hidden" name="rating" value="${e(chosenRating)}">`+
        `<input type="hidden" name="gif_url" value="${selectedFeedGif?e(selectedFeedGif.url):''}">`+
        `<div class="field">`+
          `<textarea name="body" rows="3"${isFounder ? ` data-founder-unlimited="1" data-max-chars="${feedMax}"` : ` maxlength="${feedMax}"`} required placeholder="${e(t(welcomeFirstPost ? 'firstPostPlaceholder' : 'feedPostPlaceholder'))}"></textarea>`+
          `<div class="feed-composer-subbar"><div class="feed-starter-tags">${starterHtml}</div><span class="review-char-hint" data-review-chars>${formatCharCounter(0,feedMax,isFounder)}</span></div>`+
        `</div>`+
        `<div class="feed-picker-slot" data-feed-picker-slot>`+
          (selectedFeedFilm ? selectedFeedFilmMarkup(selectedFeedFilm) : filmDrawerMarkup(recentPicks))+
        `</div>`+
        `<div class="feed-gif-slot" data-feed-gif-slot>${selectedFeedGif ? selectedFeedGifMarkup(selectedFeedGif) : ''}</div>`+
        (needsConsent ? `<label class="check-row is-ugc-consent"><input class="composer-checkbox" type="checkbox" name="accept_ugc" required><span>${e(consentLabel)} <a href="/terms" target="_blank" rel="noopener">${e(t('termsLink'))}</a></span></label>` : '')+
        `<div class="feed-composer-foot">`+
          `<div class="feed-composer-tools">`+
            `<button type="button" class="feed-tool-btn ${selectedFeedFilm?'is-active':''}" data-feed-toggle-film-drawer>🎬 <span>${e(selectedFeedFilm ? t('feedFilmAttached') : t('feedAddFilmBtn'))}</span></button>`+
            `<button type="button" class="feed-tool-btn" popovertarget="feed-emoji-pop" data-emoji-trigger aria-label="${e(t('feedEmojiLabel'))}" title="${e(t('feedEmojiLabel'))}">😊</button>`+
            `<button type="button" class="feed-tool-btn ${selectedFeedGif?'is-active':''}" popovertarget="feed-gif-pop" data-feed-gif-trigger>${e(t('feedGifBtn'))}</button>`+
            `<div id="feed-gif-pop" popover="auto" class="feed-picker-popover is-gif-pop">`+
              `<div class="feed-gif-pop-head"><input type="search" class="feed-gif-search-input" data-feed-gif-search autocomplete="off" maxlength="60" placeholder="${e(t('feedGifPh'))}" aria-label="${e(t('feedGifPh'))}"><span class="feed-gif-credit">${e(t('feedGifHint'))}</span></div>`+
              `<div class="feed-gif-grid" data-feed-gif-results><p class="feed-picker-state">${e(t('feedGifLoading'))}</p></div>`+
            `</div>`+
            `<label class="composer-toggle is-spoiler is-compact"><span class="composer-toggle-main">${SPOILER_SVG}<span>${e(t('markSpoiler'))}</span></span><input class="composer-switch is-sm" type="checkbox" role="switch" name="is_spoiler"></label>`+
          `</div>`+
          `<button type="submit" class="button small${welcomeFirstPost?' fp-welcome-submit':''}">${e(t(welcomeFirstPost ? 'firstPostSubmit' : 'feedPostAction'))}</button>`+
        `</div>`+
        `<div class="form-error" data-review-error role="alert"></div>`+
      `</form>`+
    `</section>`;
  }

  function applyFeedFilmSelection(form,film){
    if(!form)return;
    selectedFeedFilm=film;
    feedFilmDrawerOpen=false;
    const idInput=form.querySelector('input[name="tmdb_id"]');
    if(idInput)idInput.value=film ? String(film.id) : '';
    const libRating=film ? (film.rating ?? feedLibraryRatings.get(film.id) ?? '') : '';
    const rateInput=form.querySelector('input[name="rating"]');
    if(rateInput)rateInput.value=libRating==='' || libRating===null ? '' : String(libRating);
    const slot=form.querySelector('[data-feed-picker-slot]');
    if(slot){
      slot.innerHTML=film ? selectedFeedFilmMarkup(film) : filmDrawerMarkup(feedState.recentPicks || []);
    }
    const toggleBtn=form.querySelector('[data-feed-toggle-film-drawer]');
    if(toggleBtn){
      toggleBtn.classList.toggle('is-active',Boolean(film));
      const lbl=toggleBtn.querySelector('span');
      if(lbl)lbl.textContent=film ? t('feedFilmAttached') : t('feedAddFilmBtn');
    }
    const errEl=form.querySelector('[data-review-error]');
    if(errEl)errEl.textContent='';
    if(film)form.querySelector('textarea[name="body"]')?.focus();
  }

  function applyFeedGifSelection(form,gif){
    if(!form)return;
    selectedFeedGif=gif;
    const input=form.querySelector('input[name="gif_url"]');
    if(input)input.value=gif ? gif.url : '';
    const slot=form.querySelector('[data-feed-gif-slot]');
    if(slot)slot.innerHTML=gif ? selectedFeedGifMarkup(gif) : '';
    const btn=form.querySelector('[data-feed-gif-trigger]');
    if(btn)btn.classList.toggle('is-active',Boolean(gif));
  }

  async function loadGifResults(query){
    const box=document.querySelector('[data-feed-gif-results]');
    if(!box)return;
    box.innerHTML=`<p class="feed-picker-state">${e(t('feedGifLoading'))}</p>`;
    const seq=++gifSearchSeq;
    try{
      const qs=new URLSearchParams({lang:giphyLang(state.lang)});
      if(query)qs.set('q',query);
      const data=await api('gif/search?'+qs.toString());
      if(seq!==gifSearchSeq || !box.isConnected)return;
      if(!data?.configured){
        box.innerHTML=`<p class="feed-picker-state">${e(t('feedGifUnconfigured'))}</p>`;
        return;
      }
      const credit=document.querySelector('#feed-gif-pop .feed-gif-credit');
      if(credit && data.provider){
        credit.textContent=`${String(data.provider).toUpperCase()} · PG-13`;
      }
      const items=Array.isArray(data.items) ? data.items : [];
      if(!items.length){
        box.innerHTML=`<p class="feed-picker-state">${e(t('feedGifEmpty'))}</p>`;
        return;
      }
      items.forEach(item=>feedGifCandidates.set(item.id,item));
      box.innerHTML=items.map(item=>
        `<button type="button" class="feed-gif-option" data-feed-pick-gif="${e(item.id)}" aria-label="${e(item.title || 'GIF')}">`+
          `<img src="${e(item.preview_url || item.url)}" alt="${e(item.title || 'GIF')}" loading="lazy" decoding="async">`+
        `</button>`
      ).join('');
    }catch{
      if(seq===gifSearchSeq && box.isConnected){
        box.innerHTML=`<p class="feed-picker-state">${e(t('cloud_unavailable'))}</p>`;
      }
    }
  }

  function activeFilterBannerMarkup(activeTag,activeMovieId,movieObj,basePath){
    const clearHref=feedFilterHref(basePath,{q:feedState.query});
    if(activeTag){
      return `<div class="feed-active-filter">`+
        `<span><strong>#${e(activeTag)}</strong> · ${e(t('filterTagBanner').replace('#{tag}','#'+activeTag))}</span>`+
        `<a class="button secondary small" href="${e(clearHref)}" data-route>${e(t('filterClear'))} ×</a>`+
      `</div>`;
    }
    if(activeMovieId){
      const title=displayMovieTitle(movieObj,'TMDB #'+activeMovieId,{mode:state.titleMode || 'original',lang:state.lang});
      const poster=image(movieObj?.poster_path,'w92');
      return `<div class="feed-active-filter is-movie-filter" data-active-filter-movie="${activeMovieId}">`+
        `<div class="feed-active-filter-movie">`+
          (poster ? `<img src="${poster}" alt="" width="28" height="42">` : `<span class="feed-movie-ph is-xs">🎬</span>`)+
          `<span><strong>${e(title)}</strong><small>${e(t('filterMovieBanner').replace('{title}',title))}</small></span>`+
        `</div>`+
        `<div class="feed-active-filter-actions">`+
          `<a class="button secondary small" href="/movie/${activeMovieId}" data-route>${e(t('filterOpenMovie'))}</a>`+
          `<a class="button secondary small" href="${e(clearHref)}" data-route>${e(t('filterClear'))} ×</a>`+
        `</div>`+
      `</div>`;
    }
    return '';
  }

  function trendMovieInner(m,tmdbId,postCount){
    const title=displayMovieTitle(m,'TMDB #'+tmdbId,{mode:state.titleMode || 'original',lang:state.lang});
    const poster=image(m?.poster_path,'w92');
    const year=m?.release_date?.slice(0,4) || '';
    return (poster ? `<img src="${poster}" alt="" width="34" height="51" loading="lazy">` : `<span class="feed-movie-ph is-xs">🎬</span>`)+
      `<div class="feed-trend-movie-info"><strong>${e(title)}</strong><small>${e(year)}${postCount?` · ${e(t('trendsPostCount').replace('{n}',String(postCount)))}`:''}</small></div>`;
  }

  function trendsRailMarkup(trends,cachedMeta,catLang,activeTag,activeMovieId,basePath){
    const tagList=(Array.isArray(trends?.tags) ? trends.tags : [])
      .map(x=>({tag:String(x?.tag || ''),count:Number(x?.count ?? x?.post_count ?? 0)}))
      .filter(x=>x.tag && x.count>0)
      .slice(0,5);
    const topicsHtml=tagList.length
      ? tagList.map(item=>{
          const norm=normalizeFeedTag(item.tag);
          const active=Boolean(activeTag && norm===normalizeFeedTag(activeTag));
          const href=active ? feedFilterHref(basePath,{q:feedState.query}) : feedFilterHref(basePath,{tag:norm});
          const meta=t('trendsPostCount').replace('{n}',String(item.count));
          return `<a class="feed-trend-topic ${active?'is-active':''}" href="${e(href)}" data-route>`+
            `<strong>#${e(item.tag)}</strong><small>${e(meta)}</small>`+
          `</a>`;
        }).join('')
      : `<p class="feed-trends-empty">${e(t('trendsTopicsEmpty'))}</p>`;
    const movies=(Array.isArray(trends?.movies) ? trends.movies : []).filter(m=>Number(m?.post_count ?? m?.count ?? 0)>0).slice(0,5);
    const moviesHtml=movies.length
      ? movies.map(item=>{
          const tid=Number(item.tmdb_id);
          const m=cachedMeta[catLang+':'+tid] || cachedMeta['en:'+tid] || cachedMeta['tr:'+tid] || {id:tid};
          const active=Boolean(activeMovieId && Number(activeMovieId)===tid);
          const href=active ? feedFilterHref(basePath,{q:feedState.query}) : feedFilterHref(basePath,{tmdbId:tid});
          const cnt=Number(item.post_count ?? item.count ?? 0);
          return `<a class="feed-trend-movie ${active?'is-active':''}" href="${e(href)}" data-route data-trend-movie="${tid}" data-trend-count="${cnt}">${trendMovieInner(m,tid,cnt)}</a>`;
        }).join('')
      : `<p class="feed-trends-empty">${e(t('trendsMoviesEmpty'))}</p>`;
    return `<aside class="feed-trends-rail" aria-label="${e(t('trendsTopics'))}">`+
      `<section class="feed-trends-card"><h3>${e(t('trendsTopics'))}</h3><div class="feed-trends-topics">${topicsHtml}</div></section>`+
      `<section class="feed-trends-card"><h3>${e(t('trendsMovies'))}</h3><div class="feed-trends-movies">${moviesHtml}</div></section>`+
    `</aside>`;
  }

  function mobileTrendsStripMarkup(trends,cachedMeta,catLang,activeTag,activeMovieId,basePath){
    const tagChips=(Array.isArray(trends?.tags) ? trends.tags : [])
      .map(x=>({tag:String(x?.tag || ''),count:Number(x?.count ?? x?.post_count ?? 0)}))
      .filter(x=>x.tag && x.count>0)
      .slice(0,5)
      .map(item=>{
        const norm=normalizeFeedTag(item.tag);
        const active=Boolean(activeTag && norm===normalizeFeedTag(activeTag));
        const href=active ? feedFilterHref(basePath,{q:feedState.query}) : feedFilterHref(basePath,{tag:norm});
        return `<a class="feed-mobile-chip ${active?'is-active':''}" href="${e(href)}" data-route>#${e(item.tag)} <small>${item.count}</small></a>`;
      });
    const movieChips=(Array.isArray(trends?.movies) ? trends.movies : [])
      .filter(m=>Number(m?.post_count ?? m?.count ?? 0)>0)
      .slice(0,4)
      .map(item=>{
        const tid=Number(item.tmdb_id);
        const m=cachedMeta[catLang+':'+tid] || cachedMeta['en:'+tid] || cachedMeta['tr:'+tid] || {id:tid};
        const title=displayMovieTitle(m,'TMDB #'+tid,{mode:state.titleMode || 'original'});
        const active=Boolean(activeMovieId && Number(activeMovieId)===tid);
        const href=active ? feedFilterHref(basePath,{q:feedState.query}) : feedFilterHref(basePath,{tmdbId:tid});
        return `<a class="feed-mobile-chip is-film ${active?'is-active':''}" href="${e(href)}" data-route data-mobile-trend-movie="${tid}">🎬 ${e(title)}</a>`;
      });
    const all=[...tagChips,...movieChips];
    return all.length ? `<div class="feed-mobile-trends" aria-label="${e(t('trendsTopics'))}">${all.join('')}</div>` : '';
  }

  async function renderReviewFeed(container,{query='',tag='',tmdbId=null,cursor=null,view,catalogFn,basePath='/feed'}){
    ensureEmojiPopover();
    gifLoadedOnce=false;
    const activeTag=normalizeFeedTag(tag);
    const activeMovieId=tmdbId && Number.isSafeInteger(Number(tmdbId)) ? Number(tmdbId) : null;
    feedState.container=container;feedState.query=query;feedState.tag=activeTag;feedState.tmdbId=activeMovieId;feedState.cursor=cursor;feedState.view=view;feedState.catalogFn=catalogFn;feedState.basePath=basePath;
    try{
      const params=new URLSearchParams();
      if(query)params.set('q',query);
      if(activeTag)params.set('tag',activeTag);
      if(activeMovieId)params.set('tmdb_id',String(activeMovieId));
      if(cursor)params.set('cursor',cursor);
      const [data,trendsData,recentPicks,share]=await Promise.all([
        api('reviews/feed'+(params.toString() ? '?'+params : '')),
        api('reviews/trends').catch(()=>({tags:[],movies:[],window_days:7})),
        loadRecentLibraryPicks(),
        state.user && ensureSharingStatus ? ensureSharingStatus().catch(()=>null) : Promise.resolve(null),
      ]);
      if(view!==state.view || !container.isConnected)return;
      ugcAccepted=Boolean(data.ugc_accepted);
      if(share && typeof share.is_public==='boolean')profilePublic=share.is_public;
      feedState.data=data;
      feedState.recentPicks=recentPicks;
      const rows=Array.isArray(data.rows) ? data.rows : [];
      const trendMovies=Array.isArray(trendsData?.movies) ? trendsData.movies : [];
      const nLang=normalizeLang(state.lang);
      const catLang=(nLang!=='en' && state.titleMode==='localized') ? nLang : 'en';
      const ids=[...new Set([
        ...rows.map(r=>Number(r.tmdb_id)).filter(n=>n>0),
        ...trendMovies.map(m=>Number(m.tmdb_id)).filter(n=>n>0),
        ...(activeMovieId ? [activeMovieId] : []),
      ])];
      const cachedMeta=ids.length && store.metadataBatch ? await store.metadataBatch(ids.flatMap(id=>[catLang+':'+id,'en:'+id,nLang+':'+id])) : {};
      const movieFor=r=>r.tmdb_id ? (cachedMeta[catLang+':'+r.tmdb_id] || cachedMeta['en:'+r.tmdb_id] || cachedMeta[nLang+':'+r.tmdb_id] || null) : null;
      const movieBox=r=>{
        if(!r.tmdb_id)return '';
        const m=movieFor(r) || {id:r.tmdb_id};
        const bg=image(m?.backdrop_path,'w780') || image(m?.poster_path,'w185');
        return `<a class="feed-film-embed${bg?' has-film-bg':''}" href="/movie/${r.tmdb_id}" data-route data-feed-film-embed="${r.tmdb_id}" data-embed-rating="${r.rating ?? ''}">${feedFilmEmbedInner(m,r.tmdb_id,r.rating)}</a>`;
      };
      const welcomeFirstPost=!cursor && (Boolean(data.has_username) || Boolean(state.user?.username)) && shouldShowFirstPostWelcome(rows);
      const composer=!cursor ? feedComposerMarkup(Boolean(data.has_username),recentPicks,welcomeFirstPost) : '';
      const activeMovieObj=activeMovieId ? (cachedMeta[catLang+':'+activeMovieId] || cachedMeta['en:'+activeMovieId] || cachedMeta[nLang+':'+activeMovieId] || {id:activeMovieId}) : null;
      const filterBanner=activeFilterBannerMarkup(activeTag,activeMovieId,activeMovieObj,basePath);
      const mobileTrends=mobileTrendsStripMarkup(trendsData,cachedMeta,catLang,activeTag,activeMovieId,basePath);
      const rightRail=trendsRailMarkup(trendsData,cachedMeta,catLang,activeTag,activeMovieId,basePath);
      const isFiltered=Boolean(query || activeTag || activeMovieId);
      const clearHref=feedFilterHref(basePath,{});
      const empty=`<div class="empty"><h2>${e(t(isFiltered?'feedNoMatches':'feedEmptyTitle'))}</h2><p>${e(t('feedEmptyP'))}</p>${isFiltered ? `<a class="button secondary small" href="${e(clearHref)}" data-route>${e(t('filterClear'))}</a>` : `<a class="button secondary small" href="/discover" data-route>${e(t('browse'))} →</a>`}</div>`;
      const nextParams=new URLSearchParams();
      if(basePath==='/social')nextParams.set('view','feed');
      if(query)nextParams.set('q',query);
      if(activeTag)nextParams.set('tag',activeTag);
      if(activeMovieId)nextParams.set('tmdb_id',String(activeMovieId));
      if(data.next_cursor)nextParams.set('cursor',b64urlJson(data.next_cursor));
      const nextBtn=data.next_cursor
        ? `<div class="social-pagination"><a class="button secondary small" href="${e(basePath+'?'+nextParams.toString())}" data-route>${e(t('nextPage'))} →</a></div>`
        : '';
      const listHtml=(rows.length ? `<div class="feed-list">${rows.map(r=>reviewCard(r,{origin:'feed',movieHtml:movieBox(r),movie:movieFor(r),basePath})).join('')}</div>` : empty)+nextBtn;
      container.innerHTML=`${mobileTrends}<div class="feed-twitter-layout"><div class="feed-main-col">${composer}${filterBanner}${listHtml}</div>${rightRail}</div>`;
      container.setAttribute('aria-busy','false');
      if(welcomeFirstPost && !container.dataset.fpScrolled){
        container.dataset.fpScrolled='1';
        const card=container.querySelector('[data-first-post-welcome]');
        if(card)requestAnimationFrame(()=>card.scrollIntoView({behavior:motionOk() ? 'smooth' : 'auto',block:'start'}));
      }
      // Lazily hydrate any uncached film poster/backdrop/title in feed embeds & trends rail
      const missing=ids.filter(id=>!cachedMeta[catLang+':'+id] && !cachedMeta['en:'+id]);
      for(let n=0;n<missing.length;n+=4){
        if(view!==state.view || !container.isConnected)return;
        const batch=await Promise.allSettled(missing.slice(n,n+4).map(id=>catalogFn ? catalogFn(id) : api(`catalog/movie/${id}?language=${tmdbLang(catLang)}`)));
        if(view!==state.view || !container.isConnected)return;
        for(const res of batch){
          if(res.status!=='fulfilled' || !res.value?.id)continue;
          const m=res.value;
          const title=displayMovieTitle(m,'TMDB #'+m.id,{mode:state.titleMode || 'original',lang:nLang});
          const yr=m.release_date ? Number(m.release_date.slice(0,4)) : null;
          for(const cached of postShareCache.values()){
            if(cached.movie && cached.movie.tmdb_id===Number(m.id)){
              cached.movie={tmdb_id:Number(m.id),title,year:yr,poster_path:m.poster_path || ''};
            }
          }
          const bg=image(m.backdrop_path,'w780') || image(m.poster_path,'w185');
          container.querySelectorAll(`[data-feed-film-embed="${m.id}"]`).forEach(el=>{
            el.classList.toggle('has-film-bg',Boolean(bg));
            el.innerHTML=feedFilmEmbedInner(m,m.id,el.dataset.embedRating ? Number(el.dataset.embedRating) : null);
          });
          container.querySelectorAll(`[data-trend-movie="${m.id}"]`).forEach(el=>{
            el.innerHTML=trendMovieInner(m,m.id,Number(el.dataset.trendCount || 0));
          });
          container.querySelectorAll(`[data-mobile-trend-movie="${m.id}"]`).forEach(el=>{
            el.textContent='🎬 '+title;
          });
          const filterBox=container.querySelector(`[data-active-filter-movie="${m.id}"]`);
          if(filterBox){
            filterBox.outerHTML=activeFilterBannerMarkup('',m.id,m,basePath);
          }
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
    if(button.hasAttribute('data-emoji-trigger')){
      ensureEmojiPopover();
      activeEmojiTextarea=button.closest('form')?.querySelector('textarea[name="body"]') || null;
      if(!hasNativePopover)togglePopoverFallback(document.getElementById('feed-emoji-pop'));
      return true;
    }
    if(button.dataset.insertEmoji){
      if(activeEmojiTextarea && activeEmojiTextarea.isConnected){
        insertAtCursor(activeEmojiTextarea,button.dataset.insertEmoji);
      }
      hidePopoverEl(document.getElementById('feed-emoji-pop'));
      return true;
    }
    if(button.dataset.feedStarterTag){
      const form=button.closest('form[data-feed-composer]');
      const ta=form?.querySelector('textarea[name="body"]');
      if(ta){
        const tag='#'+button.dataset.feedStarterTag;
        if(!ta.value.toLowerCase().includes(tag.toLowerCase())){
          const prefix=ta.value && !/\s$/.test(ta.value) ? ' ' : '';
          insertAtCursor(ta,prefix+tag+' ');
        }else{ta.focus();}
      }
      return true;
    }
    if(button.hasAttribute('data-feed-toggle-film-drawer')){
      const form=button.closest('form[data-feed-composer]');
      if(!form)return true;
      if(selectedFeedFilm){
        applyFeedFilmSelection(form,null);
        feedFilmDrawerOpen=true;
        const drawer=form.querySelector('[data-feed-film-drawer]');
        if(drawer){drawer.hidden=false;drawer.querySelector('[data-feed-film-search]')?.focus();}
        return true;
      }
      feedFilmDrawerOpen=!feedFilmDrawerOpen;
      const drawer=form.querySelector('[data-feed-film-drawer]');
      if(drawer){
        drawer.hidden=!feedFilmDrawerOpen;
        if(feedFilmDrawerOpen)drawer.querySelector('[data-feed-film-search]')?.focus();
      }
      return true;
    }
    if(button.hasAttribute('data-feed-gif-trigger')){
      const pop=document.getElementById('feed-gif-pop');
      if(!hasNativePopover)togglePopoverFallback(pop);
      if(!gifLoadedOnce){gifLoadedOnce=true;loadGifResults('');}
      setTimeout(()=>pop?.querySelector('[data-feed-gif-search]')?.focus(),30);
      return true;
    }
    if(button.dataset.feedPickGif){
      const gif=feedGifCandidates.get(button.dataset.feedPickGif);
      const form=button.closest('form[data-feed-composer]') || document.querySelector('form[data-feed-composer]');
      if(gif && form)applyFeedGifSelection(form,gif);
      hidePopoverEl(document.getElementById('feed-gif-pop'));
      return true;
    }
    if(button.hasAttribute('data-feed-clear-gif')){
      applyFeedGifSelection(button.closest('form[data-feed-composer]'),null);
      return true;
    }
    if(button.dataset.toggleSpoiler){
      const box=document.querySelector(`[data-spoiler-box="${CSS.escape(button.dataset.toggleSpoiler)}"]`);
      if(!box)return true;
      const revealed=box.dataset.revealed==='true';
      box.dataset.revealed=String(!revealed);
      const p=box.querySelector('.review-body-text');
      if(p){p.classList.toggle('is-spoiler-blur',revealed);p.setAttribute('aria-hidden',String(revealed));}
      const tw=box.querySelector('[data-spoiler-translate]');
      if(tw){
        tw.hidden=revealed;
        if(revealed){
          const tb=tw.querySelector('[data-translated-box]');
          const tbtn=tw.querySelector('[data-translate-post]');
          if(tb)tb.hidden=true;
          if(tbtn){
            tbtn.setAttribute('aria-expanded','false');
            const lbl=tbtn.querySelector('[data-translate-label]');
            if(lbl)lbl.textContent=trUi().cta;
          }
        }
      }
      button.textContent=revealed ? ('⚠ '+t('spoilerCurtain')) : t('hideSpoiler');
      return true;
    }
    if(button.dataset.translatePost){
      const key=button.dataset.translatePost;
      const wrap=button.closest('[data-translate-wrap]');
      const box=wrap?.querySelector('[data-translated-box]');
      const lbl=button.querySelector('[data-translate-label]');
      const src=translateSourceCache.get(key);
      if(!wrap || !box || !src)return true;
      const ui=trUi();
      const target=activeUiLang();
      if(button.getAttribute('aria-expanded')==='true'){
        box.hidden=true;
        button.setAttribute('aria-expanded','false');
        if(lbl)lbl.textContent=ui.cta;
        return true;
      }
      const cacheKey=`${target}\n${src.text}`;
      const cached=translateResultCache.get(cacheKey);
      if(cached){
        if(cached.same){
          wrap.hidden=true;
          return true;
        }
        const badge=translateBadgeText(ui,cached.detected_lang,target);
        box.innerHTML=`<p class="review-translated-meta">🌐 ${e(badge)}</p><p class="review-translated-text">${formatBodyHtml(cached.translated,{linkTags:src.linkTags,basePath:src.basePath})}</p>`;
        box.hidden=false;
        button.setAttribute('aria-expanded','true');
        if(lbl)lbl.textContent=ui.hide;
        return true;
      }
      if(button.disabled)return true;
      button.disabled=true;
      if(lbl)lbl.textContent=ui.loading;
      try{
        const res=await api('translate',{text:src.text,target});
        const entry={translated:String(res?.translated || ''),same:Boolean(res?.same),detected_lang:String(res?.detected_lang || '')};
        if(entry.translated){
          if(translateResultCache.size>300)translateResultCache.clear();
          translateResultCache.set(cacheKey,entry);
          if(entry.same){
            wrap.hidden=true;
            toast(ui.same);
          }else{
            const badge=translateBadgeText(ui,entry.detected_lang,target);
            box.innerHTML=`<p class="review-translated-meta">🌐 ${e(badge)}</p><p class="review-translated-text">${formatBodyHtml(entry.translated,{linkTags:src.linkTags,basePath:src.basePath})}</p>`;
            box.hidden=false;
            button.setAttribute('aria-expanded','true');
            if(lbl)lbl.textContent=ui.hide;
          }
        }else{
          if(lbl)lbl.textContent=ui.cta;
          toast(ui.err);
        }
      }catch{
        if(lbl)lbl.textContent=ui.cta;
        toast(ui.err);
      }finally{
        if(button.isConnected)button.disabled=false;
      }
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
    if(button.hasAttribute('data-publish-profile-for-feed')){
      if(!state.user){openAuth?.('signin');return true;}
      if(!publishProfileForFeed)return true;
      const origText=button.textContent;
      button.disabled=true;
      button.textContent=t('makePublicBusy');
      const gateCard=button.closest('[data-feed-private-gate], form[data-review-form]');
      const errEl=gateCard?.querySelector('[data-review-error]');
      if(errEl)errEl.textContent='';
      try{
        const ok=await publishProfileForFeed();
        if(ok){
          profilePublic=true;
          document.querySelectorAll('[data-review-private-gate]').forEach(el=>{el.hidden=true;});
          toast(t('profilePublishedToast'));
          if(feedState.container?.isConnected){
            await renderReviewFeed(feedState.container,{query:feedState.query,tag:feedState.tag,tmdbId:feedState.tmdbId,cursor:null,view:state.view,catalogFn:feedState.catalogFn,basePath:feedState.basePath});
          }
        }
      }catch(err){
        const msg=errorText(err);
        if(errEl)errEl.textContent=msg;
        toast(msg);
      }finally{
        if(button.isConnected){button.disabled=false;button.textContent=origText;}
      }
      return true;
    }
    if(button.hasAttribute('data-dismiss-first-post-welcome')){
      dismissFirstPostWelcome(state.owner);
      if(feedState.container?.isConnected){
        renderReviewFeed(feedState.container,{query:feedState.query,tag:feedState.tag,tmdbId:feedState.tmdbId,cursor:feedState.cursor,view:state.view,catalogFn:feedState.catalogFn,basePath:feedState.basePath});
      }
      return true;
    }
    if(button.dataset.sharePost){
      openSharePostDialog(button.dataset.sharePost,button);
      return true;
    }
    if(button.dataset.reviewLike){
      if(!state.user){openAuth?.('signin');return true;}
      if(button.dataset.likeBusy==='1')return true;
      const id=button.dataset.reviewLike;
      button.dataset.likeBusy='1';
      const prevLiked=button.getAttribute('aria-pressed')==='true';
      const nextLiked=!prevLiked;
      const cntEl=button.querySelector('[data-like-count]');
      const prevCount=Number(cntEl?.textContent || 0);
      const optCount=Math.max(0,prevCount+(nextLiked?1:-1));
      button.classList.toggle('is-liked',nextLiked);
      button.setAttribute('aria-pressed',String(nextLiked));
      rollLikeCount(cntEl,optCount,nextLiked);
      playLikeBurst(button,nextLiked);
      try{
        const res=await api('reviews/like',{review_id:id});
        const finalLiked=Boolean(res.liked);
        const finalCount=Number(res.like_count ?? optCount);
        button.classList.toggle('is-liked',finalLiked);
        button.setAttribute('aria-pressed',String(finalLiked));
        if(finalCount!==optCount)rollLikeCount(cntEl,finalCount,finalCount>optCount);
      }catch(err){
        button.classList.toggle('is-liked',prevLiked);
        button.setAttribute('aria-pressed',String(prevLiked));
        rollLikeCount(cntEl,prevCount,!nextLiked);
        toast(errorText(err));
      }finally{delete button.dataset.likeBusy;}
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
      const isWelcome=form.dataset.firstPostMode==='1';
      const errEl=form.querySelector('[data-review-error]');
      if(errEl)errEl.textContent='';
      const fd=new FormData(form);
      const rawId=String(fd.get('tmdb_id') || '').trim();
      const tmdbId=rawId ? Number(rawId) : null;
      const bodyText=String(fd.get('body') || '');
      const verdict=checkReviewText(bodyText,{maxLength:communityLimits().feedMax});
      if(!verdict.ok){if(errEl)errEl.textContent=t(verdict.code);return true;}
      const ratingRaw=String(fd.get('rating') || '').trim();
      const rating=tmdbId && ratingRaw ? Number(ratingRaw) : null;
      const gifRaw=String(fd.get('gif_url') || '').trim();
      const btn=form.querySelector('[type=submit]');
      const origTxt=btn?.textContent || '';
      if(btn){
        btn.disabled=true;
        if(isWelcome)btn.textContent=t('firstPostPublishing');
      }
      try{
        if(isWelcome && !profilePublic && publishProfileForFeed){
          const ok=await publishProfileForFeed();
          if(!ok)throw Error('public_profile_required');
          profilePublic=true;
        }
        await api('reviews/feed-post',{
          tmdb_id:tmdbId && Number.isSafeInteger(tmdbId) ? tmdbId : null,
          body:verdict.cleaned,
          is_spoiler:fd.has('is_spoiler'),
          rating,
          gif_url:gifRaw || null,
          accept_ugc:ugcAccepted || fd.has('accept_ugc'),
        });
        ugcAccepted=true;
        markFirstPostState(state.owner,'posted');
        selectedFeedFilm=null;
        selectedFeedGif=null;
        feedFilmDrawerOpen=false;
        toast(t(isWelcome ? 'firstPostPublishedToast' : 'feedPostedToast'));
        if(feedState.container?.isConnected){
          await renderReviewFeed(feedState.container,{query:feedState.query,tag:feedState.tag,tmdbId:feedState.tmdbId,cursor:null,view:state.view,catalogFn:feedState.catalogFn,basePath:feedState.basePath});
        }
      }catch(err){
        const msg=errorText(err);
        if(errEl)errEl.textContent=msg;
        toast(msg);
      }finally{
        if(btn?.isConnected){
          btn.disabled=false;
          btn.textContent=origTxt;
        }
      }
      return true;
    }
    if(form.dataset.reviewForm){
      const tmdbId=Number(form.dataset.reviewForm);
      const errEl=form.querySelector('[data-review-error]');
      if(errEl)errEl.textContent='';
      const fd=new FormData(form);
      if(fd.has('share_to_feed') && !profilePublic){
        const gate=form.querySelector('[data-review-private-gate]');
        if(gate)gate.hidden=false;
        if(errEl)errEl.textContent=t('publicProfileRequired');
        toast(t('publicProfileRequired'));
        return true;
      }
      const bodyText=String(fd.get('body') || '');
      const verdict=checkReviewText(bodyText,{maxLength:communityLimits().reviewMax});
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
      const verdict=checkReviewText(bodyText,{maxLength:communityLimits().replyMax});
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
    if(target.matches?.('form[data-review-form] input[name="share_to_feed"]')){
      const form=target.closest('form[data-review-form]');
      const gate=form?.querySelector('[data-review-private-gate]');
      if(gate)gate.hidden=!(target.checked && !profilePublic);
      if(!target.checked){
        const errEl=form?.querySelector('[data-review-error]');
        if(errEl && errEl.textContent===t('publicProfileRequired'))errEl.textContent='';
      }
      return;
    }
    if(target.matches?.('form[data-review-form] textarea[name="body"], form[data-feed-composer] textarea[name="body"]')){
      const isFounder=target.dataset.founderUnlimited==='1';
      const max=Number(target.dataset.maxChars || (target.maxLength>0 ? target.maxLength : 0)) || 1000;
      const counter=target.closest('form')?.querySelector('[data-review-chars]');
      if(counter)counter.textContent=formatCharCounter(target.value.length,max,isFounder);
      return;
    }
    if(target.matches?.('[data-feed-gif-search]')){
      clearTimeout(gifSearchTimer);
      const q=target.value.trim();
      gifSearchTimer=setTimeout(()=>loadGifResults(q),260);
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
          const nLang=normalizeLang(state.lang);
          const catLang=(nLang!=='en' && state.titleMode==='localized') ? nLang : 'en';
          const res=await api(`catalog/search/movie?query=${encodeURIComponent(q)}&language=${tmdbLang(catLang)}&include_adult=false&page=1`);
          if(seq!==feedSearchSeq || !box.isConnected)return;
          const items=(res?.results || []).filter(m=>m?.id && !m.adult).slice(0,6);
          if(!items.length){
            box.innerHTML=`<div class="feed-picker-state">${e(t('feedNoFilmResults'))}</div>`;
            return;
          }
          box.innerHTML=items.map(m=>{
            const id=Number(m.id);
            const title=displayMovieTitle(m,'TMDB #'+id,{mode:state.titleMode || 'original',lang:nLang});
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

  return {mountMovieReviews,renderReviewFeed,mountBlockedUsers,handleClick,handleSubmit,handleInput,markFirstPostPending,isFirstPostPending};
}
