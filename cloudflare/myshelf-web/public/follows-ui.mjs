import {intlLocale} from './locales-meta.mjs';

export function createFollowsUI({state,api,t,e,navigate,toast,flagHtml}){
  const visibleLevel=lv=>(lv==='push' ? 'in_app' : (lv || 'in_app'));
  const hasNativePopover=typeof HTMLElement!=='undefined' && Object.hasOwn(HTMLElement.prototype,'popover');
  let unreadCount=0;
  let prefs={reply_push:true,reply_in_app:true,thread_reply_in_app:true,like_in_app:true,follow_in_app:true};
  let myFollowingMap=new Map();

  function iconSvg(kind,size=15){
    if(kind==='push')return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18h2"/></svg>`;
    if(kind==='off')return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><path d="m2 2 20 20"/></svg>`;
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`;
  }

  function relTime(iso){
    if(!iso)return '';
    const ms=Date.now()-Date.parse(iso);
    if(!Number.isFinite(ms)||ms<0)return '';
    const m=Math.floor(ms/60000);
    if(m<1)return t('justNow');
    if(m<60)return t('minAgo').replace('{n}',String(m));
    const h=Math.floor(m/60);
    if(h<24)return t('hourAgo').replace('{n}',String(h));
    const d=Math.floor(h/24);
    if(d<30)return t('dayAgo').replace('{n}',String(d));
    return new Date(iso).toLocaleDateString(intlLocale(state.lang),{day:'numeric',month:'short'});
  }

  function notifRoute(item){
    const actor=item.actor || {};
    if(item.kind==='follow' && actor.username)return `/u/${actor.username}`;
    if((item.kind==='dm' || item.kind==='dm_reaction') && actor.username)return `/messages/${actor.username}`;
    if((item.kind==='reply' || item.kind==='thread_reply' || item.kind==='like' || item.kind==='review') && item.target_tmdb_id)return `/movie/${item.target_tmdb_id}`;
    return '/feed';
  }

  function notifAction(item){
    if(item.kind==='reply')return t('notifReply');
    if(item.kind==='thread_reply')return t('notifThreadReply');
    if(item.kind==='like')return t('notifLike');
    if(item.kind==='dm_reaction')return t('notifDmReaction');
    if(item.kind==='review')return t('notifReview');
    if(item.kind==='follow')return t('notifFollow');
    return t('notifNewPost');
  }

  function paintBadge(){
    const b=document.querySelector('[data-web-notif-badge]');
    if(!b)return;
    b.textContent=unreadCount>99?'99+':String(unreadCount);
    b.hidden=unreadCount<=0;
    const markAll=document.querySelector('[data-web-notif-mark-all]');
    if(markAll)markAll.hidden=unreadCount<=0;
  }

  async function refreshUnread(){
    if(!state.user || state.owner==='guest'){unreadCount=0;paintBadge();return;}
    try{
      const data=await api('notifications/unread',undefined,state.owner);
      unreadCount=Number(data?.unread_count) || 0;
      paintBadge();
    }catch{}
  }

  function closePopover(el){
    if(!el)return;
    if(hasNativePopover && el.matches?.(':popover-open')){try{el.hidePopover();}catch{}}
    else el.classList.remove('is-popover-fallback-open');
  }

  function renderHeaderBellHtml(){
    if(!state.user)return '';
    return `<div class="web-notif-wrap" data-web-notif-wrap>`+
      `<button type="button" class="web-notif-btn" id="web-notif-trigger" popovertarget="web-notif-popover" data-web-notif-btn aria-label="${e(t('notifTitle'))}" title="${e(t('notifTitle'))}">${iconSvg('in_app',17)}<span class="web-notif-badge" data-web-notif-badge ${unreadCount>0?'':'hidden'}>${unreadCount>99?'99+':unreadCount}</span></button>`+
      `<section id="web-notif-popover" popover="auto" class="web-notif-popover" data-web-notif-popover aria-label="${e(t('notifTitle'))}">`+
        `<header class="web-notif-head"><strong>${e(t('notifTitle'))}</strong><button type="button" class="web-notif-mark-all" data-web-notif-mark-all ${unreadCount>0?'':'hidden'}>${e(t('notifMarkAllRead'))}</button></header>`+
        `<div class="web-notif-body" data-web-notif-list><p class="web-notif-empty">${e(t('loadingBlocked'))}</p></div>`+
        `<footer class="web-notif-foot"><span class="muted">${e(t('notifInAppLabel'))}</span><a href="/profile" data-route data-web-notif-profile>${e(t('notifFollowingLink'))} →</a></footer>`+
      `</section>`+
    `</div>`;
  }

  async function loadPopoverList(){
    const list=document.querySelector('[data-web-notif-list]');
    const pop=document.querySelector('[data-web-notif-popover]');
    if(!list || !state.user)return;
    try{
      const data=await api('notifications?limit=30',undefined,state.owner);
      unreadCount=Number(data?.unread_count) || 0;
      if(data?.prefs){
        prefs={...prefs,...data.prefs};
      }
      paintBadge();
      if(data?.setup_required){
        list.innerHTML=`<p class="web-notif-empty">${e(t('notifSetupPending'))}</p>`;
        return;
      }
      const items=Array.isArray(data?.items) ? data.items : [];
      if(!items.length){
        list.innerHTML=`<p class="web-notif-empty">${e(t('notifEmpty'))}</p>`;
        return;
      }
      list.replaceChildren(...items.map(item=>{
        const actor=item.actor || {};
        const route=notifRoute(item);
        const external=route.startsWith('/u/');
        const a=document.createElement('a');
        a.className='web-notif-item'+(item.read?'':' is-unread');
        a.href=route;
        if(external){a.target='_blank';a.rel='noopener';}
        else a.dataset.route='';
        a.innerHTML=
          `<img class="web-notif-avatar" src="/assets/avatars/${e(actor.avatar_id || 'cat-luna')}.svg" width="32" height="32" alt="">`+
          `<div class="web-notif-copy">`+
            `<p class="web-notif-line"><strong>${e(actor.display_name || (actor.username?'@'+actor.username:'MyMovieList'))}</strong> ${e(notifAction(item))}</p>`+
            (item.excerpt?`<p class="web-notif-excerpt">“${e(item.excerpt)}”</p>`:'')+
            `<div class="web-notif-meta"><span>${e(relTime(item.created_at))}</span></div>`+
          `</div>`+
          (item.read?'':'<span class="web-notif-dot" aria-hidden="true"></span>');
        a.addEventListener('click',ev=>{
          closePopover(pop);
          if(!item.read && item.id){
            item.read=true;a.classList.remove('is-unread');
            unreadCount=Math.max(0,unreadCount-1);paintBadge();
            api('notifications/read',{ids:[item.id]},state.owner).catch(()=>{});
          }
          if(!external){ev.preventDefault();navigate(route);}
        });
        return a;
      }));
    }catch{
      list.innerHTML=`<p class="web-notif-empty">${e(t('notifLoadFailed'))}</p>`;
    }
  }

  function bindHeaderBell(){
    const btn=document.querySelector('[data-web-notif-btn]');
    const pop=document.querySelector('[data-web-notif-popover]');
    if(!btn || !pop || btn.dataset.bound==='1')return;
    btn.dataset.bound='1';
    if(hasNativePopover){
      pop.addEventListener('toggle',ev=>{if(ev.newState==='open')loadPopoverList();});
    }else{
      btn.addEventListener('click',ev=>{
        ev.preventDefault();
        const open=!pop.classList.contains('is-popover-fallback-open');
        pop.classList.toggle('is-popover-fallback-open',open);
        if(open)loadPopoverList();
      });
    }
    pop.querySelector('[data-web-notif-mark-all]')?.addEventListener('click',async()=>{
      try{
        const res=await api('notifications/read',{},state.owner);
        unreadCount=Number(res?.unread_count) || 0;paintBadge();
        pop.querySelectorAll('.web-notif-item.is-unread').forEach(el=>{el.classList.remove('is-unread');el.querySelector('.web-notif-dot')?.remove();});
      }catch{}
    });
    pop.querySelector('[data-web-notif-profile]')?.addEventListener('click',()=>closePopover(pop));
  }

  async function mountProfileFollows(container){
    if(!container || !state.user)return;
    let activeTab='following';
    container.innerHTML=
      `<div class="follows-tablist" role="tablist" aria-label="${e(t('followListsAria'))}">`+
        `<button type="button" role="tab" id="web-ft-ing" class="follows-tab-btn" data-web-ft="following" aria-selected="true" tabindex="0"><span>${e(t('followTabFollowing'))}</span><span class="tab-count" data-web-fc-ing>0</span></button>`+
        `<button type="button" role="tab" id="web-ft-ers" class="follows-tab-btn" data-web-ft="followers" aria-selected="false" tabindex="-1"><span>${e(t('followTabFollowers'))}</span><span class="tab-count" data-web-fc-ers>0</span></button>`+
      `</div>`+
      `<div role="tabpanel" aria-labelledby="web-ft-ing" data-web-fp="following"><div class="follows-panel-inner" data-web-fl="following"><p class="form-hint">${e(t('loadingBlocked'))}</p></div></div>`+
      `<div role="tabpanel" aria-labelledby="web-ft-ers" data-web-fp="followers" hidden><div class="follows-panel-inner" data-web-fl="followers"><p class="form-hint">${e(t('loadingBlocked'))}</p></div></div>`+
      `<div class="web-notif-prefs-bar">`+
        `<label class="check-row"><input type="checkbox" data-web-pref="reply_in_app" ${prefs.reply_in_app?'checked':''}>${e(t('notifPrefReplies'))}</label>`+
        `<label class="check-row"><input type="checkbox" data-web-pref="thread_reply_in_app" ${prefs.thread_reply_in_app?'checked':''}>${e(t('notifPrefThreads'))}</label>`+
        `<label class="check-row"><input type="checkbox" data-web-pref="like_in_app" ${prefs.like_in_app?'checked':''}>${e(t('notifPrefLikes'))}</label>`+
        `<label class="check-row"><input type="checkbox" data-web-pref="follow_in_app" ${prefs.follow_in_app?'checked':''}>${e(t('notifPrefFollows'))}</label>`+
      `</div>`;

    const tabs=[...container.querySelectorAll('[data-web-ft]')];
    const panels=[...container.querySelectorAll('[data-web-fp]')];

    const fmtCount=n=>{
      const num=Math.max(0,Number(n)||0);
      try{return new Intl.NumberFormat(intlLocale(state.lang)).format(num);}
      catch{return String(num);}
    };
    const syncHeroCounts=(fCount,ingCount)=>{
      const fNum=Math.max(0,Number(fCount)||0), ingNum=Math.max(0,Number(ingCount)||0);
      const fc=document.querySelector('[data-web-hero-fc-ers]'), fl=document.querySelector('[data-web-hero-fl-ers]');
      const ic=document.querySelector('[data-web-hero-fc-ing]'), il=document.querySelector('[data-web-hero-fl-ing]');
      if(fc)fc.textContent=fmtCount(fNum);
      if(fl)fl.textContent=fNum===1?t('followCountFollowerOne'):t('followCountFollowers');
      if(ic)ic.textContent=fmtCount(ingNum);
      if(il)il.textContent=t('followCountFollowing');
    };

    async function loadTab(tab){
      try{
        const data=await api(`follows/mine?tab=${tab}&limit=60`,undefined,state.owner);
        const fCount=data.follower_count || 0, ingCount=data.following_count || 0;
        container.querySelector('[data-web-fc-ing]').textContent=fmtCount(ingCount);
        container.querySelector('[data-web-fc-ers]').textContent=fmtCount(fCount);
        syncHeroCounts(fCount,ingCount);
        if(tab==='following'){
          myFollowingMap=new Map((data.rows || []).map(r=>[r.username,r.notify_level || 'in_app']));
        }
        const host=container.querySelector(`[data-web-fl="${tab}"]`);
        if(data.setup_required){host.innerHTML=`<p class="form-hint">${e(t('followSetupPending'))}</p>`;return;}
        const rows=Array.isArray(data.rows) ? data.rows : [];
        if(!rows.length){
          host.innerHTML=`<p class="form-hint">${e(tab==='following'?t('followEmptyFollowing'):t('followEmptyFollowers'))}</p>`;
          return;
        }
        const list=document.createElement('div');list.className='follows-person-list';
        for(const person of rows){
          const row=document.createElement('article');row.className='follow-person-card';
          const main=document.createElement(person.is_public?'a':'div');
          main.className='follow-person-main';
          if(person.is_public){main.href='/u/'+person.username;main.target='_blank';main.rel='noopener';}
          main.innerHTML=`<img class="follow-person-avatar" src="/assets/avatars/${e(person.avatar_id || 'cat-luna')}.svg" width="40" height="40" alt=""><div class="follow-person-meta"><div class="follow-person-name-row"><strong>${e(person.display_name || person.username)}</strong>${flagHtml(person.country_code,'sm',state.lang)}</div><span class="follow-person-handle">@${e(person.username)}</span></div>`;
          const ctrl=document.createElement('div');ctrl.className='follow-person-controls';
          if(tab==='following'){
            const grp=document.createElement('div');grp.className='inline-bell-group';grp.setAttribute('role','group');
            let cur=visibleLevel(person.notify_level || 'in_app');
            const btns=['off','in_app'].map(lv=>{
              const b=document.createElement('button');b.type='button';
              b.className='inline-bell-btn'+(cur===lv?' is-active':'');
              b.dataset.level=lv;b.setAttribute('aria-pressed',String(cur===lv));
              b.innerHTML=`${iconSvg(lv,14)}<span>${e(lv==='off'?t('followBellOffShort'):t('followBellAppShort'))}</span>`;
              b.addEventListener('click',async()=>{
                cur=lv;btns.forEach(x=>{x.classList.toggle('is-active',x.dataset.level===cur);x.setAttribute('aria-pressed',String(x.dataset.level===cur));});
                try{await api('follows/set',{username:person.username,following:true,notify_level:cur},state.owner);myFollowingMap.set(person.username,cur);}catch{}
              });
              return b;
            });
            grp.append(...btns);
            const unf=document.createElement('button');unf.type='button';unf.className='follow-action-btn is-muted';unf.textContent=t('followUnfollowShort');
            unf.addEventListener('click',async()=>{
              unf.disabled=true;
              try{await api('follows/set',{username:person.username,following:false},state.owner);myFollowingMap.delete(person.username);row.remove();loadTab('following');}catch{unf.disabled=false;}
            });
            ctrl.append(grp,unf);
          }else{
            let iFollow=Boolean(person.i_follow);
            const fb=document.createElement('button');fb.type='button';
            const sync=()=>{fb.className='follow-action-btn'+(iFollow?' is-following':'');fb.textContent=iFollow?t('followStatusFollowing'):t('followBackBtn');};
            sync();
            fb.addEventListener('click',async()=>{
              fb.disabled=true;
              try{await api('follows/set',{username:person.username,following:!iFollow,notify_level:!iFollow?'in_app':undefined},state.owner);iFollow=!iFollow;sync();loadTab('followers');}catch{}finally{fb.disabled=false;}
            });
            ctrl.append(fb);
          }
          row.append(main,ctrl);list.append(row);
        }
        host.replaceChildren(list);
      }catch{}
    }

    function selectTab(next,{focus=false}={}){
      activeTab=next==='followers'?'followers':'following';
      tabs.forEach(tb=>{
        const on=tb.dataset.webFt===activeTab;
        tb.setAttribute('aria-selected',String(on));tb.tabIndex=on?0:-1;
        if(on){
          tb.scrollIntoView?.({block:'nearest',inline:'nearest',container:'nearest'});
          if(focus)tb.focus();
        }
      });
      panels.forEach(p=>{p.hidden=p.dataset.webFp!==activeTab;});
      loadTab(activeTab);
    }
    document.querySelectorAll('[data-web-hero-follow]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        selectTab(btn.dataset.webHeroFollow);
        container.closest('.settings-panel')?.scrollIntoView({behavior:'smooth',block:'start'});
      });
    });
    tabs.forEach((tb,idx)=>{
      tb.addEventListener('click',()=>selectTab(tb.dataset.webFt));
      tb.addEventListener('keydown',ev=>{
        if(!['ArrowLeft','ArrowRight','Home','End'].includes(ev.key))return;
        ev.preventDefault();
        const ni=ev.key==='Home'?0:ev.key==='End'?tabs.length-1:(idx+(ev.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
        selectTab(tabs[ni].dataset.webFt,{focus:true});
      });
    });

    api('notifications?limit=1',undefined,state.owner).then(d=>{
      if(d?.prefs){
        prefs={...prefs,...d.prefs};
        container.querySelectorAll('[data-web-pref]').forEach(inp=>{inp.checked=Boolean(prefs[inp.dataset.webPref]);});
      }
    }).catch(()=>{});
    container.querySelectorAll('[data-web-pref]').forEach(inp=>{
      inp.addEventListener('change',async()=>{
        const k=inp.dataset.webPref;prefs[k]=Boolean(inp.checked);
        try{await api('notifications/prefs',{[k]:prefs[k]},state.owner);toast(t('notifPrefSaved'));}
        catch{prefs[k]=!prefs[k];inp.checked=prefs[k];}
      });
    });
    loadTab(activeTab);
  }

  async function hydrateSocialFollows(root){
    if(!root || !state.user)return;
    const cards=[...root.querySelectorAll('[data-social-follow-slot]')];
    if(!cards.length)return;
    try{
      const data=await api('follows/mine?tab=following&limit=100',undefined,state.owner);
      if(data?.setup_required)return;
      myFollowingMap=new Map((data.rows || []).map(r=>[r.username,r.notify_level || 'in_app']));
    }catch{return;}
    for(const slot of cards){
      const uname=slot.dataset.socialFollowSlot;
      if(!uname || uname===state.user.username)continue;
      const renderSlot=()=>{
        const following=myFollowingMap.has(uname);
        const level=myFollowingMap.get(uname) || 'in_app';
        slot.replaceChildren();
        const btn=document.createElement('button');btn.type='button';
        btn.className='social-mini-follow'+(following?' is-following':'');
        btn.textContent=following?t('followStatusFollowing'):t('followBtn');
        btn.addEventListener('click',async ev=>{
          ev.preventDefault();ev.stopPropagation();
          btn.disabled=true;
          try{
            const next=!following;
            const res=await api('follows/set',{username:uname,following:next,notify_level:next?'in_app':undefined},state.owner);
            if(next)myFollowingMap.set(uname,res.notify_level || 'in_app');
            else myFollowingMap.delete(uname);
            renderSlot();
          }catch{btn.disabled=false;}
        });
        slot.append(btn);
        if(following){
          const uiLv=visibleLevel(level);
          const bell=document.createElement('button');bell.type='button';
          bell.className='social-mini-bell';bell.dataset.level=uiLv;
          bell.title=uiLv==='off'?t('followBellOffTitle'):t('followBellAppTitle');
          bell.innerHTML=iconSvg(uiLv,14);
          bell.addEventListener('click',async ev=>{
            ev.preventDefault();ev.stopPropagation();
            const nextLv=uiLv==='off'?'in_app':'off';
            try{
              await api('follows/set',{username:uname,following:true,notify_level:nextLv},state.owner);
              myFollowingMap.set(uname,nextLv);
              renderSlot();
              toast((nextLv==='off'?t('followBellOffToast'):t('followBellAppToast')).replace('{user}',uname));
            }catch{}
          });
          slot.append(bell);
        }
      };
      renderSlot();
    }
  }

  return {renderHeaderBellHtml,bindHeaderBell,refreshUnread,mountProfileFollows,hydrateSocialFollows};
}
