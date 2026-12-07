import {intlLocale,tmdbLang} from './locales-meta.mjs';

const EMOJIS=['🎬','🍿','🎭','🎥','⭐','🔥','❤️','😂','😍','🤯','😭','👏','🙌','👍','👀','✨','💀','🎯','🫡','💯'];
const REACT_EMOJIS=['❤️','😂','😮','😢','🔥','👏','🎬'];
const POSTER_RE=/^\/[A-Za-z0-9_.-]{4,140}\.(?:jpg|jpeg|png|webp)$/;

export function createMessagesUI({state,store,api,t,e,image,navigate,toast,queueSync,openAuth}){
  let unreadCount=0;
  let dmPolicy='mutual';
  let pollTimer=0;
  let activePeer='';
  let lastIso='';
  let renderedIds=new Set();
  let attachedFilm=null;

  function iconSvg(kind,size=17){
    if(kind==='film')return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 3v18M17 3v18M3 8h4m-4 8h4m10-8h4m-4 8h4"/></svg>`;
    if(kind==='smile')return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4 4 0 0 0 7 0"/><circle cx="9.5" cy="9.5" r=".75" fill="currentColor"/><circle cx="14.5" cy="9.5" r=".75" fill="currentColor"/></svg>`;
    if(kind==='send')return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>`;
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>`;
  }

  function wireLightDismiss(dialog){
    if(!dialog || dialog.dataset.ldBound==='1')return;
    dialog.dataset.ldBound='1';
    dialog.querySelectorAll('[data-web-dm-close]').forEach(b=>b.addEventListener('click',()=>dialog.close()));
    if(!('closedBy' in HTMLDialogElement.prototype)){
      dialog.addEventListener('click',ev=>{
        if(ev.target!==dialog)return;
        const r=dialog.getBoundingClientRect();
        if(!(r.top<=ev.clientY && ev.clientY<=r.top+r.height && r.left<=ev.clientX && ev.clientX<=r.left+r.width))dialog.close();
      });
    }
  }

  function fmtTime(iso){
    if(!iso)return '';
    const d=new Date(iso);
    if(Number.isNaN(d.getTime()))return '';
    const m=Math.floor((Date.now()-d.getTime())/60000);
    if(m<1)return t('justNow');
    if(m<60)return t('minAgo').replace('{n}',String(m));
    const loc=intlLocale(state.lang);
    if(m<1440)return d.toLocaleTimeString(loc,{hour:'2-digit',minute:'2-digit'});
    return d.toLocaleDateString(loc,{day:'numeric',month:'short'});
  }

  function reasonText(code){
    const map={
      dm_mutual_required:'dmErrMutualRequired',
      dm_closed:'dmErrClosed',
      blocked_user:'dmErrBlocked',
      comment_banned:'dmErrCommentBanned',
      choose_username:'dmErrChooseUsername',
      temporarily_limited:'dmErrRateLimited',
      links_not_allowed:'dmErrLinksBlocked',
      spam_not_allowed:'dmErrSpamBlocked',
      moderation_blocked:'dmErrModBlocked',
      too_long:'dmErrTooLong',
      empty_message:'dmErrEmpty',
      not_found:'dmErrNotFound',
      cannot_dm_self:'dmErrSelf',
    };
    return t(map[code] || 'dmErrFallback');
  }

  function paintBadge(){
    document.querySelectorAll('[data-web-dm-badge]').forEach(b=>{
      b.textContent=unreadCount>99?'99+':String(unreadCount);
      b.hidden=unreadCount<=0;
    });
  }

  function renderHeaderDmHtml(){
    if(!state.user)return '';
    return `<a href="/messages" data-route class="web-notif-btn web-dm-btn" aria-label="${e(t('dmTitle'))}" title="${e(t('dmTitle'))}">${iconSvg('msg',17)}<span class="web-notif-badge" data-web-dm-badge ${unreadCount>0?'':'hidden'}>${unreadCount>99?'99+':unreadCount}</span></a>`;
  }

  async function refreshUnread(){
    if(!state.user || state.owner==='guest'){unreadCount=0;paintBadge();return;}
    try{
      const data=await api('dm/unread',undefined,state.owner);
      unreadCount=Number(data?.unread_count) || 0;
      if(data?.dm_policy)dmPolicy=data.dm_policy;
      paintBadge();
    }catch{}
  }

  function stopPolling(){
    if(pollTimer){clearInterval(pollTimer);pollTimer=0;}
  }

  function mountDmPolicyPicker(container){
    if(!container || !state.user)return;
    const renderPicker=()=>{
      container.innerHTML=
        `<div class="web-dm-policy-row">`+
          `<div class="web-dm-policy-copy"><strong>${e(t('dmPrivacyTitle'))}</strong><span>${e(t('dmPrivacyDesc'))}</span></div>`+
          `<div class="dm-policy-group" role="group">`+
            [['mutual',t('dmPolicyMutual')],['everyone',t('dmPolicyEveryone')],['off',t('dmPolicyOff')]].map(([id,lbl])=>
              `<button type="button" class="dm-policy-btn ${dmPolicy===id?'is-active':''}" data-web-dm-policy="${id}" aria-pressed="${dmPolicy===id}">${e(lbl)}</button>`
            ).join('')+
          `</div>`+
        `</div>`;
      container.querySelectorAll('[data-web-dm-policy]').forEach(btn=>{
        btn.addEventListener('click',async()=>{
          const next=btn.dataset.webDmPolicy;
          if(!next || next===dmPolicy)return;
          const prev=dmPolicy;dmPolicy=next;renderPicker();
          try{
            const res=await api('dm/settings',{dm_policy:next},state.owner);
            dmPolicy=res?.dm_policy || next;renderPicker();
            toast(t('dmPrivacySaved'));
          }catch{dmPolicy=prev;renderPicker();}
        });
      });
    };
    renderPicker();
    api('dm/unread',undefined,state.owner).then(d=>{if(d?.dm_policy){dmPolicy=d.dm_policy;renderPicker();}}).catch(()=>{});
  }

  async function renderMessagesPage(view,initialPeer=''){
    stopPolling();
    const main=document.querySelector('#main');
    if(!main)return;
    if(!state.user){
      main.innerHTML=
        `<div class="page-head"><div class="eyebrow"><span class="dot"></span>${e(t('dmEyebrow'))}</div><h1>${e(t('dmTitle'))}</h1><p>${e(t('dmSignedOutIntro'))}</p></div>`+
        `<div class="empty"><button type="button" class="button" data-web-dm-signin>${e(t('signin'))}</button></div><div class="section"></div>`;
      main.querySelector('[data-web-dm-signin]')?.addEventListener('click',()=>openAuth?.('signin'));
      return;
    }

    activePeer=String(initialPeer || '').trim().replace(/^@+/,'').toLowerCase();
    attachedFilm=null;lastIso='';renderedIds=new Set();

    main.innerHTML=
      `<div class="page-head web-dm-head"><div><div class="eyebrow"><span class="dot"></span>${e(t('dmEyebrow'))}</div><h1>${e(t('dmTitle'))}</h1><p>${e(t('dmIntro'))}</p></div><div class="actions"><a class="button secondary small" href="/profile" data-route>${e(t('dmPrivacyBtn'))}</a><button type="button" class="button small" data-wdm-new-btn>+ ${e(t('dmNewMessage'))}</button></div></div>`+
      `<section class="dm-shell ${activePeer?'has-active-peer':''}" data-wdm-shell>`+
        `<aside class="dm-sidebar">`+
          `<div class="dm-sidebar-head"><strong>${e(t('dmChatsHeading'))}</strong><span class="dm-policy-pill" data-wdm-policy-pill>${e(dmPolicy==='everyone'?t('dmPolicyEveryone'):dmPolicy==='off'?t('dmPolicyOff'):t('dmPolicyMutual'))}</span></div>`+
          `<div class="dm-new-box" data-wdm-new-box hidden>`+
            `<form class="dm-new-form" data-wdm-new-form><input type="text" name="username" maxlength="32" autocomplete="off" placeholder="${e(t('dmNewPlaceholder'))}"><button type="submit" class="button secondary small">${e(t('dmOpenChat'))}</button></form>`+
            `<div class="dm-quick-friends" data-wdm-quick></div>`+
          `</div>`+
          `<div class="dm-thread-list" data-wdm-threads><p class="dm-empty-note">${e(t('dmLoadingChats'))}</p></div>`+
        `</aside>`+
        `<div class="dm-stage">`+
          `<div class="dm-stage-empty" data-wdm-empty ${activePeer?'hidden':''}><span class="dm-empty-ico">${iconSvg('msg',28)}</span><h2>${e(t('dmEmptyStageTitle'))}</h2><p>${e(t('dmEmptyStageP'))}</p><a class="button secondary small" href="/social" data-route>${e(t('dmExploreSocial'))}</a></div>`+
          `<div class="dm-chat-view" data-wdm-chat ${activePeer?'':'hidden'}>`+
            `<header class="dm-chat-head"><div class="dm-chat-peer"><button type="button" class="dm-back-btn" data-wdm-back aria-label="${e(t('dmBack'))}">←</button><a class="dm-peer-link" href="/social" target="_blank" rel="noopener" data-wdm-peer-link><img class="dm-peer-avatar" data-wdm-peer-avatar src="/assets/avatars/cat-luna.svg" width="36" height="36" alt=""><div class="dm-peer-meta"><strong data-wdm-peer-name>—</strong><span data-wdm-peer-handle>@—</span></div></a></div><div class="dm-chat-actions"><button type="button" class="button secondary small" data-wdm-hide>${e(t('dmHide'))}</button><button type="button" class="quiet red" data-wdm-block>${e(t('dmBlock'))}</button></div></header>`+
            `<div class="dm-stream" data-wdm-stream role="log" aria-live="polite"><p class="dm-empty-note">${e(t('dmLoadingMessages'))}</p></div>`+
            `<div class="dm-policy-banner" data-wdm-banner hidden></div>`+
            `<form class="dm-composer" data-wdm-composer>`+
              `<div class="dm-attached-film" data-wdm-attached hidden><img class="dm-attached-poster" data-wdm-attached-poster src="" width="28" height="42" alt="" hidden><div class="dm-attached-copy"><span class="dm-attached-kicker">🎬 ${e(t('dmFilmRecKicker'))}</span><strong data-wdm-attached-title></strong></div><button type="button" class="dm-attached-remove" data-wdm-attached-rm aria-label="${e(t('feedRemove'))}">×</button></div>`+
              `<div class="dm-composer-row">`+
                `<button type="button" class="dm-tool-btn" data-wdm-open-film title="${e(t('dmRecommendFilmLabel'))}" aria-label="${e(t('dmRecommendFilmLabel'))}">${iconSvg('film',17)}</button>`+
                `<button type="button" class="dm-tool-btn" popovertarget="web-dm-emoji-pop" title="${e(t('dmInsertEmoji'))}" aria-label="${e(t('dmInsertEmoji'))}">${iconSvg('smile',17)}</button>`+
                `<div id="web-dm-emoji-pop" popover="auto" class="dm-emoji-popover">${EMOJIS.map(em=>`<button type="button" class="dm-emoji-btn" data-wdm-emoji="${em}">${em}</button>`).join('')}</div>`+
                `<label class="sr-only" for="web-dm-input">${e(t('dmWriteMessageLabel'))}</label>`+
                `<textarea id="web-dm-input" class="dm-textarea" data-wdm-input rows="1" maxlength="1000" placeholder="${e(t('dmInputPlaceholder'))}"></textarea>`+
                `<button type="submit" class="dm-send-btn" data-wdm-send aria-label="${e(t('dmSend'))}">${iconSvg('send',16)}</button>`+
              `</div>`+
              `<p class="dm-composer-error" data-wdm-err role="alert" hidden></p>`+
            `</form>`+
          `</div>`+
        `</div>`+
      `</section>`+
      `<dialog id="web-dm-film-dialog" class="dm-modal" closedby="any" aria-labelledby="wdm-film-title"><div class="dm-modal-inner"><header class="dm-modal-head"><h2 id="wdm-film-title">🎬 ${e(t('dmFilmModalTitle'))}</h2><button type="button" class="dm-modal-close" data-web-dm-close aria-label="${e(t('dmClose'))}">×</button></header><input type="search" id="web-dm-film-q" placeholder="${e(t('dmFilmSearchPh'))}" maxlength="80"><div class="dm-film-results" data-wdm-film-results></div></div></dialog>`+
      `<dialog id="web-dm-report-dialog" class="dm-modal" closedby="any" aria-labelledby="wdm-rep-title"><form class="dm-modal-inner" data-wdm-report-form><header class="dm-modal-head"><h2 id="wdm-rep-title">${e(t('dmReportModalTitle'))}</h2><button type="button" class="dm-modal-close" data-web-dm-close aria-label="${e(t('dmClose'))}">×</button></header><input type="hidden" name="message_id" data-wdm-rep-id><select name="reason"><option value="harassment">${e(t('dmReportHarassment'))}</option><option value="hate_speech">${e(t('dmReportHate'))}</option><option value="spam">${e(t('dmReportSpam'))}</option><option value="inappropriate">${e(t('dmReportInappropriate'))}</option><option value="other">${e(t('dmReportOther'))}</option></select><textarea name="details" rows="2" maxlength="300" placeholder="${e(t('dmReportDetailsPh'))}"></textarea><div class="dm-modal-actions"><button type="button" class="button secondary small" data-web-dm-close>${e(t('cancel'))}</button><button type="submit" class="button small">${e(t('dmReportSubmit'))}</button></div></form></dialog>`+
      `<div class="section"></div>`;

    const shell=main.querySelector('[data-wdm-shell]');
    const threadsEl=shell.querySelector('[data-wdm-threads]');
    const policyPill=shell.querySelector('[data-wdm-policy-pill]');
    const newBox=shell.querySelector('[data-wdm-new-box]');
    const newForm=shell.querySelector('[data-wdm-new-form]');
    const quickEl=shell.querySelector('[data-wdm-quick]');
    const emptyEl=shell.querySelector('[data-wdm-empty]');
    const chatEl=shell.querySelector('[data-wdm-chat]');
    const streamEl=shell.querySelector('[data-wdm-stream]');
    const bannerEl=shell.querySelector('[data-wdm-banner]');
    const composer=shell.querySelector('[data-wdm-composer]');
    const textarea=shell.querySelector('[data-wdm-input]');
    const sendBtn=shell.querySelector('[data-wdm-send]');
    const errEl=shell.querySelector('[data-wdm-err]');
    const attachedWrap=shell.querySelector('[data-wdm-attached]');
    const attachedPoster=shell.querySelector('[data-wdm-attached-poster]');
    const attachedTitle=shell.querySelector('[data-wdm-attached-title]');
    const filmDialog=main.querySelector('#web-dm-film-dialog');
    const filmQ=main.querySelector('#web-dm-film-q');
    const filmRes=main.querySelector('[data-wdm-film-results]');
    const repDialog=main.querySelector('#web-dm-report-dialog');
    const repForm=main.querySelector('[data-wdm-report-form]');
    const repId=main.querySelector('[data-wdm-rep-id]');
    const emojiPop=main.querySelector('#web-dm-emoji-pop');

    wireLightDismiss(filmDialog);
    wireLightDismiss(repDialog);

    const isAlive=()=>view===state.view && Boolean(document.querySelector('[data-wdm-shell]'));
    const showErr=txt=>{errEl.textContent=txt || '';errEl.hidden=!txt;};

    function setFilm(f){
      attachedFilm=f || null;
      if(!attachedFilm){attachedWrap.hidden=true;return;}
      attachedTitle.textContent=attachedFilm.year ? `${attachedFilm.title} (${attachedFilm.year})` : attachedFilm.title;
      const pUrl=attachedFilm.poster_path ? image(attachedFilm.poster_path,'w185') : '';
      if(pUrl){attachedPoster.src=pUrl;attachedPoster.hidden=false;}
      else attachedPoster.hidden=true;
      attachedWrap.hidden=false;
    }
    shell.querySelector('[data-wdm-attached-rm]')?.addEventListener('click',()=>setFilm(null));

    emojiPop?.addEventListener('click',ev=>{
      const b=ev.target.closest('[data-wdm-emoji]');
      if(!b)return;
      const em=b.dataset.wdmEmoji || '';
      const s=textarea.selectionStart ?? textarea.value.length,en=textarea.selectionEnd ?? textarea.value.length;
      textarea.value=textarea.value.slice(0,s)+em+textarea.value.slice(en);
      textarea.setSelectionRange?.(s+em.length,s+em.length);
      textarea.focus();
      try{emojiPop.hidePopover?.();}catch{}
    });

    // IME-safe Enter-to-submit (modern-web-guidance: ime-safe-enter-submit)
    textarea.addEventListener('keydown',ev=>{
      if(ev.key==='Enter' && !ev.shiftKey){
        ev.preventDefault();
        if(ev.isComposing || ev.keyCode===229)return;
        composer.requestSubmit();
      }
    });

    async function loadWorkKeys(){
      const w=await store.read(state.owner);
      const set=new Set();
      for(const [k,v] of Object.entries(w.entries || {})){
        if(k.startsWith('tmdb:') && v?.data && !v.data.deleted_at)set.add(Number(k.slice(5)));
      }
      return set;
    }

    let openTray=null;
    const closeTray=()=>{if(openTray){openTray.remove();openTray=null;}};
    shell.addEventListener('click',ev=>{if(openTray && !openTray.contains(ev.target) && !ev.target.closest('.dm-msg-react-btn'))closeTray();});

    function paintReactions(row,list){
      const arr=Array.isArray(list)?list:[];
      let host=row?.querySelector('.dm-reactions-row');
      if(!arr.length){host?.remove();return;}
      if(!host){host=document.createElement('div');host.className='dm-reactions-row';row.querySelector('.dm-bubble')?.append(host);}
      const mid=row.dataset.msgId;
      host.replaceChildren(...arr.map(r=>{
        const p=document.createElement('button');p.type='button';
        p.className='dm-reaction-pill'+(r.mine?' is-mine':'');
        p.textContent=r.count>1?`${r.emoji} ${r.count}`:r.emoji;
        p.addEventListener('click',ev=>{ev.stopPropagation();reactToMsg(mid,r.emoji,row);});
        return p;
      }));
    }

    async function reactToMsg(mid,emoji,row){
      if(!mid)return;
      closeTray();
      const bub=row?.querySelector('.dm-bubble');
      if(bub && emoji){
        const burst=document.createElement('span');burst.className='dm-heart-burst';burst.textContent=emoji;bub.append(burst);
        setTimeout(()=>burst.remove(),600);
      }
      try{
        const res=await api('dm/react',{message_id:mid,emoji},state.owner);
        if(res && Array.isArray(res.reactions))paintReactions(row,res.reactions);
      }catch{}
    }

    function openPicker(row,mid){
      closeTray();
      const bub=row?.querySelector('.dm-bubble');if(!bub)return;
      const tray=document.createElement('div');tray.className='dm-react-bar';tray.setAttribute('role','group');
      const mineSet=new Set([...row.querySelectorAll('.dm-reaction-pill.is-mine')].map(n=>n.textContent.trim().split(' ')[0]));
      for(const em of REACT_EMOJIS){
        const b=document.createElement('button');b.type='button';
        b.className='dm-react-opt'+(mineSet.has(em)?' is-selected':'');b.textContent=em;
        b.addEventListener('click',ev=>{ev.stopPropagation();reactToMsg(mid,em,row);});
        tray.append(b);
      }
      bub.append(tray);openTray=tray;
    }

    function buildMsgNode(item,libIds){
      const row=document.createElement('article');
      row.className='dm-msg '+(item.is_mine?'is-mine':'is-peer');
      if(item.id)row.dataset.msgId=item.id;
      const bub=document.createElement('div');bub.className='dm-bubble';
      if(item.movie_tmdb_id){
        const tid=Number(item.movie_tmdb_id);
        const inLib=libIds.has(tid);
        const pUrl=POSTER_RE.test(item.movie_poster_path || '') ? image(item.movie_poster_path,'w185') : '';
        const fc=document.createElement('div');fc.className='dm-film-card';
        fc.innerHTML=
          `<a class="dm-film-card-main" href="/movie/${tid}" data-route>`+
            (pUrl?`<img class="dm-film-card-poster" src="${e(pUrl)}" width="46" height="69" loading="lazy" alt="">`:`<span class="dm-film-card-ph">🎬</span>`)+
            `<div class="dm-film-card-info"><span class="dm-film-card-kicker">${e(t('dmFilmRecCardKicker'))}</span><strong>${e(item.movie_title || 'TMDB #'+tid)}</strong>${item.movie_year?`<small>${e(item.movie_year)}</small>`:''}</div>`+
          `</a>`;
        const addBtn=document.createElement('button');
        addBtn.type='button';
        addBtn.className='dm-film-card-add'+(inLib?' is-saved':'');
        addBtn.textContent=inLib?t('dmInLibrary'):t('dmWantToWatchAdd');
        addBtn.disabled=inLib;
        if(!inLib){
          addBtn.addEventListener('click',async()=>{
            addBtn.disabled=true;
            try{
              await store.edit(state.owner,'tmdb:'+tid,{status:'Watchlist'});
              if(item.movie_title)await store.cacheMetadata(state.lang+':'+tid,{id:tid,title:item.movie_title,release_date:item.movie_year?`${item.movie_year}-01-01`:'',poster_path:item.movie_poster_path || null});
              libIds.add(tid);
              queueSync?.();
              addBtn.classList.add('is-saved');
              addBtn.textContent=t('dmAddedToLibrary');
            }catch{addBtn.disabled=false;}
          });
        }
        fc.append(addBtn);
        bub.append(fc);
      }
      if(item.body){
        const p=document.createElement('p');p.className='dm-bubble-text';p.textContent=item.body;bub.append(p);
      }
      const foot=document.createElement('div');foot.className='dm-bubble-foot';
      const tm=document.createElement('time');tm.textContent=fmtTime(item.created_at);foot.append(tm);
      if(item.id){
        const rbtn=document.createElement('button');rbtn.type='button';rbtn.className='dm-msg-react-btn';rbtn.textContent='☺';rbtn.title=t('dmReactHint');
        rbtn.addEventListener('click',ev=>{ev.stopPropagation();if(openTray && bub.contains(openTray))closeTray();else openPicker(row,item.id);});
        foot.append(rbtn);
      }
      if(!item.is_mine && item.id){
        const rb=document.createElement('button');rb.type='button';rb.className='dm-msg-report-btn';rb.textContent='⚑';rb.title=t('reportContent');
        rb.addEventListener('click',()=>{repId.value=item.id;repDialog.showModal();});
        foot.append(rb);
      }
      bub.append(foot);
      if(item.id){
        bub.addEventListener('dblclick',ev=>{if(ev.target.closest('a,button'))return;ev.preventDefault();window.getSelection?.()?.removeAllRanges?.();reactToMsg(item.id,'❤️',row);});
        let hold=0,lastTap=0,sx=0,sy=0,held=false;
        bub.addEventListener('touchstart',ev=>{if(ev.target.closest('a,button')||ev.touches.length!==1)return;held=false;sx=ev.touches[0].clientX;sy=ev.touches[0].clientY;clearTimeout(hold);hold=setTimeout(()=>{held=true;openPicker(row,item.id);},420);},{passive:true});
        bub.addEventListener('touchmove',ev=>{if(hold&&ev.touches.length&&Math.hypot(ev.touches[0].clientX-sx,ev.touches[0].clientY-sy)>10){clearTimeout(hold);hold=0;}},{passive:true});
        bub.addEventListener('touchend',ev=>{clearTimeout(hold);hold=0;if(held||ev.target.closest('a,button'))return;const now=Date.now();if(now-lastTap<300){lastTap=0;reactToMsg(item.id,'❤️',row);}else lastTap=now;},{passive:true});
      }
      row.append(bub);
      if(Array.isArray(item.reactions) && item.reactions.length)paintReactions(row,item.reactions);
      return row;
    }

    async function loadThreads(){
      if(!isAlive())return;
      try{
        const data=await api('dm/threads?limit=40',undefined,state.owner);
        if(!isAlive())return;
        unreadCount=Number(data?.unread_count) || 0;paintBadge();
        if(data?.dm_policy){
          dmPolicy=data.dm_policy;
          policyPill.textContent=dmPolicy==='everyone'?t('dmPolicyEveryone'):dmPolicy==='off'?t('dmPolicyOff'):t('dmPolicyMutual');
        }
        if(data?.setup_required){threadsEl.innerHTML=`<p class="dm-empty-note">${e(t('dmSetupPending'))}</p>`;return;}
        const list=Array.isArray(data?.threads) ? data.threads : [];
        if(!list.length){threadsEl.innerHTML=`<p class="dm-empty-note">${e(t('dmNoChats'))}</p>`;return;}
        threadsEl.replaceChildren(...list.map(th=>{
          const p=th.peer || {},u=p.username || '';
          const b=document.createElement('button');b.type='button';
          b.className='dm-thread-item'+(u===activePeer?' is-active':'')+(th.unread?' is-unread':'');
          b.dataset.peer=u;
          b.innerHTML=`<img class="dm-thread-avatar" src="/assets/avatars/${e(p.avatar_id || 'cat-luna')}.svg" width="38" height="38" alt=""><div class="dm-thread-copy"><div class="dm-thread-top"><strong>${e(p.display_name || (u?'@'+u:'MyMovieList'))}</strong><span class="dm-thread-time">${e(fmtTime(th.last_message_at))}</span></div><p class="dm-thread-excerpt">${e((th.last_sender_is_me?t('dmYouPrefix'):'')+(th.last_excerpt || (th.last_movie_tmdb_id?'🎬':'')))}</p></div>${th.unread?'<span class="dm-unread-dot" aria-hidden="true"></span>':''}`;
          b.addEventListener('click',()=>openPeer(u,true));
          return b;
        }));
      }catch{threadsEl.innerHTML=`<p class="dm-empty-note">${e(t('dmChatsLoadFailed'))}</p>`;}
    }

    async function fetchMsgs(incremental=false){
      if(!activePeer || !isAlive())return;
      const qs=new URLSearchParams({username:activePeer,limit:'50'});
      if(incremental && lastIso)qs.set('after',lastIso);
      try{
        const [data,libIds]=await Promise.all([api(`dm/messages?${qs}`,undefined,state.owner),loadWorkKeys()]);
        if(!isAlive())return;
        unreadCount=Number(data?.unread_count) || 0;paintBadge();
        const peer=data.peer || {};
        shell.querySelector('[data-wdm-peer-name]').textContent=peer.display_name || '@'+activePeer;
        shell.querySelector('[data-wdm-peer-handle]').textContent='@'+(peer.username || activePeer);
        shell.querySelector('[data-wdm-peer-avatar]').src=`/assets/avatars/${peer.avatar_id || 'cat-luna'}.svg`;
        shell.querySelector('[data-wdm-peer-link]').href=`/u/${peer.username || activePeer}`;
        const canSend=Boolean(data.can_send);
        if(!canSend && data.reason){bannerEl.textContent=reasonText(data.reason);bannerEl.hidden=false;}
        else bannerEl.hidden=true;
        composer.hidden=!canSend;

        const msgs=Array.isArray(data.messages) ? data.messages : [];
        if(!incremental){
          renderedIds=new Set();lastIso='';
          if(!msgs.length){
            streamEl.innerHTML=`<p class="dm-empty-note">${e(canSend?t('dmNoMessagesStart'):t('dmNoMessages'))}</p>`;
          }else{
            const nodes=msgs.map(m=>{renderedIds.add(m.id);if(m.created_at)lastIso=m.created_at;return buildMsgNode(m,libIds);});
            streamEl.replaceChildren(...nodes);
            streamEl.scrollTop=streamEl.scrollHeight;
          }
        }else if(msgs.length){
          const nearBottom=(streamEl.scrollHeight-streamEl.scrollTop-streamEl.clientHeight)<120;
          streamEl.querySelector('.dm-empty-note')?.remove();
          let added=0;
          for(const m of msgs){
            if(renderedIds.has(m.id))continue;
            renderedIds.add(m.id);if(m.created_at)lastIso=m.created_at;
            streamEl.append(buildMsgNode(m,libIds));added++;
          }
          if(added>0){if(nearBottom)streamEl.scrollTop=streamEl.scrollHeight;loadThreads();}
        }
        if(data.reactions_map && typeof data.reactions_map==='object'){
          streamEl.querySelectorAll('.dm-msg[data-msg-id]').forEach(r=>{
            paintReactions(r,data.reactions_map[r.dataset.msgId] || []);
          });
        }
      }catch(err){
        if(!incremental){streamEl.innerHTML=`<p class="dm-empty-note">${e(reasonText(err?.code))}</p>`;composer.hidden=true;}
      }
    }

    function startPolling(){
      stopPolling();
      if(!activePeer)return;
      pollTimer=setInterval(()=>{
        if(!isAlive()){stopPolling();return;}
        if(document.visibilityState==='visible' && activePeer)fetchMsgs(true);
      },4000);
    }

    async function openPeer(u,pushUrl=false){
      const clean=String(u || '').trim().replace(/^@+/,'').toLowerCase();
      if(!clean)return;
      activePeer=clean;lastIso='';renderedIds=new Set();setFilm(null);showErr('');
      shell.classList.add('has-active-peer');emptyEl.hidden=true;chatEl.hidden=false;
      if(pushUrl && location.pathname!==`/messages/${clean}`)history.pushState({},'',`/messages/${clean}`);
      await fetchMsgs(false);
      loadThreads();
      startPolling();
    }

    shell.querySelector('[data-wdm-back]')?.addEventListener('click',()=>{
      stopPolling();activePeer='';shell.classList.remove('has-active-peer');
      chatEl.hidden=true;emptyEl.hidden=false;
      if(location.pathname!=='/messages')history.pushState({},'','/messages');
      loadThreads();
    });

    main.querySelector('[data-wdm-new-btn]')?.addEventListener('click',async()=>{
      newBox.hidden=!newBox.hidden;
      if(!newBox.hidden){
        newForm.querySelector('input')?.focus();
        try{
          const d=await api('follows/mine?tab=following&limit=30',undefined,state.owner);
          const mutuals=(d.rows || []).filter(r=>r.follows_me && r.username).slice(0,10);
          quickEl.innerHTML=mutuals.length
            ? `<p class="dm-quick-label">${e(t('dmMutualFriends'))}</p><div class="dm-quick-chips">${mutuals.map(m=>`<button type="button" class="dm-quick-chip" data-wdm-pick="${e(m.username)}">@${e(m.username)}</button>`).join('')}</div>`
            : '';
          quickEl.querySelectorAll('[data-wdm-pick]').forEach(b=>b.addEventListener('click',()=>{newBox.hidden=true;openPeer(b.dataset.wdmPick,true);}));
        }catch{}
      }
    });

    newForm.addEventListener('submit',ev=>{
      ev.preventDefault();
      const raw=(newForm.elements.username.value || '').trim().replace(/^@+/,'').toLowerCase();
      if(!/^[a-z][a-z0-9_]{2,23}$/.test(raw)){toast(t('dmEnterValidUsername'));return;}
      newForm.reset();newBox.hidden=true;openPeer(raw,true);
    });

    composer.addEventListener('submit',async ev=>{
      ev.preventDefault();
      if(!activePeer)return;
      const body=textarea.value.trim();
      if(!body && !attachedFilm){showErr(reasonText('empty_message'));return;}
      showErr('');sendBtn.disabled=true;
      try{
        const payload={username:activePeer,body};
        if(attachedFilm){
          payload.movie_tmdb_id=attachedFilm.tmdb_id;
          payload.movie_title=attachedFilm.title;
          payload.movie_year=attachedFilm.year;
          payload.movie_poster_path=attachedFilm.poster_path;
        }
        const [res,libIds]=await Promise.all([api('dm/send',payload,state.owner),loadWorkKeys()]);
        textarea.value='';setFilm(null);
        if(res?.message && !renderedIds.has(res.message.id)){
          streamEl.querySelector('.dm-empty-note')?.remove();
          renderedIds.add(res.message.id);if(res.message.created_at)lastIso=res.message.created_at;
          streamEl.append(buildMsgNode(res.message,libIds));
          streamEl.scrollTop=streamEl.scrollHeight;
        }
        loadThreads();
      }catch(err){showErr(reasonText(err?.code));}
      finally{sendBtn.disabled=false;textarea.focus();}
    });

    shell.querySelector('[data-wdm-hide]')?.addEventListener('click',async()=>{
      if(!activePeer)return;
      try{const r=await api('dm/hide',{username:activePeer},state.owner);unreadCount=Number(r?.unread_count)||0;paintBadge();shell.querySelector('[data-wdm-back]')?.click();}catch{}
    });
    shell.querySelector('[data-wdm-block]')?.addEventListener('click',async()=>{
      if(!activePeer)return;
      try{await api('blocks/set',{username:activePeer,blocked:true},state.owner);toast(t('dmUserBlocked'));shell.querySelector('[data-wdm-back]')?.click();}catch{}
    });

    // Film Picker (searches user's IndexedDB library first, then TMDB catalog)
    let fTimer=0;
    async function searchFilms(q){
      const work=await store.read(state.owner);
      const entries=Object.values(work.entries || {}).filter(x=>x.key?.startsWith('tmdb:') && x.data && !x.data.deleted_at);
      const metaKeys=entries.slice(0,80).flatMap(x=>[state.lang+':'+x.key.slice(5),'en:'+x.key.slice(5)]);
      const metaMap=metaKeys.length && store.metadataBatch ? await store.metadataBatch(metaKeys) : {};
      const items=[],seen=new Set(),lq=(q || '').toLowerCase();
      for(const ent of entries){
        const tid=Number(ent.key.slice(5));
        const m=metaMap[state.lang+':'+tid] || metaMap['en:'+tid];
        if(!m?.title)continue;
        if(lq && !m.title.toLowerCase().includes(lq))continue;
        if(seen.has(tid))continue;seen.add(tid);
        const yr=m.release_date?Number(String(m.release_date).slice(0,4))||null:null;
        items.push({tmdb_id:tid,title:m.title,year:yr,poster_path:m.poster_path || '',in_library:true});
        if(items.length>=8)break;
      }
      if(q && q.length>=2 && items.length<12){
        try{
          const remote=await api(`catalog/search/movie?query=${encodeURIComponent(q)}&language=${tmdbLang(state.lang)}&page=1`);
          for(const r of (remote?.results || []).slice(0,12)){
            if(!r?.id || seen.has(r.id))continue;seen.add(r.id);
            const yr=r.release_date?Number(String(r.release_date).slice(0,4))||null:null;
            items.push({tmdb_id:r.id,title:r.title || r.original_title || '',year:yr,poster_path:r.poster_path || '',in_library:false});
            if(items.length>=12)break;
          }
        }catch{}
      }
      if(!items.length){filmRes.innerHTML=`<p class="dm-empty-note">${e(t('feedNoFilmResults'))}</p>`;return;}
      filmRes.replaceChildren(...items.map(f=>{
        const b=document.createElement('button');b.type='button';b.className='dm-film-pick-row';
        const pUrl=POSTER_RE.test(f.poster_path || '') ? image(f.poster_path,'w185') : '';
        b.innerHTML=(pUrl?`<img src="${e(pUrl)}" width="34" height="51" alt="">`:`<span class="dm-film-card-ph is-sm">🎬</span>`)+`<div class="dm-film-pick-meta"><strong>${e(f.title)}</strong><small>${e([f.year||'',f.in_library?t('dmFromLibrary'):'TMDB'].filter(Boolean).join(' · '))}</small></div>`;
        b.addEventListener('click',()=>{setFilm(f);filmDialog.close();textarea.focus();});
        return b;
      }));
    }

    shell.querySelector('[data-wdm-open-film]')?.addEventListener('click',()=>{
      filmDialog.showModal();filmQ.value='';searchFilms('');setTimeout(()=>filmQ.focus(),40);
    });
    filmQ.addEventListener('input',()=>{clearTimeout(fTimer);fTimer=setTimeout(()=>searchFilms(filmQ.value.trim()),260);});

    repForm.addEventListener('submit',async ev=>{
      ev.preventDefault();
      if(!repId.value)return;
      try{
        await api('dm/report',{message_id:repId.value,reason:repForm.elements.reason.value,details:repForm.elements.details.value.trim()},state.owner);
        repForm.reset();repDialog.close();
        toast(t('dmReportSubmitted'));
      }catch{}
    });

    await loadThreads();
    if(activePeer)await openPeer(activePeer,false);
  }

  return {renderHeaderDmHtml,refreshUnread,stopPolling,renderMessagesPage,mountDmPolicyPicker};
}
