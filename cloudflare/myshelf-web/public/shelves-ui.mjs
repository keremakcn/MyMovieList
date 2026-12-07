import {
  MAX_SHELVES,
  normalizeShelves,
  ownerMapExcluding,
  setShelfKeysExclusive,
  genreShelfBuckets,
  createCategoryShelves,
} from './shelves-model.mjs';
import {displayMovieTitle,foldTitle} from './library-model.mjs';
import {normalizeLang} from './locales-meta.mjs';

export function createShelvesUI({state,store,t,e,image,resolveFilmForView,loadCustomShelves,saveCustomShelves,onShelvesChanged,toast}){
  let noticeTimer=0;

  const org={
    shelves:[],
    movies:[],
    entries:[],
    metaByKey:new Map(),
    categories:[],
    selectedIndex:null,
    draftKeys:[],
    pendingMoves:new Set(),
    selectedGenres:new Set(),
    createMode:'manual',
    onlyUnplaced:false,
    query:'',
    dirty:false,
    justPlacedKey:null,
  };

  function ensureDialog(){
    let dialog=document.getElementById('web-shelf-organizer');
    if(dialog)return dialog;
    dialog=document.createElement('dialog');
    dialog.id='web-shelf-organizer';
    dialog.className='shelf-organizer-dialog';
    dialog.setAttribute('closedby','any');
    dialog.setAttribute('aria-labelledby','web-shelf-organizer-title');
    dialog.innerHTML=
      `<div class="shelf-organizer-modal">`+
        `<header class="shelf-organizer-header">`+
          `<div><p class="eyebrow" data-sh-eyebrow></p><h2 id="web-shelf-organizer-title" data-sh-title></h2></div>`+
          `<div class="shelf-organizer-head-actions"><span class="shelf-capacity-pill" data-sh-capacity>0 / 15</span><button type="button" class="icon-close-btn" data-sh-close aria-label="Close">×</button></div>`+
        `</header>`+
        `<div class="shelf-organizer-body">`+
          `<aside class="shelf-organizer-sidebar">`+
            `<div class="shelf-mode-tabs" role="tablist">`+
              `<button type="button" role="tab" id="web-sh-tab-manual" class="shelf-mode-tab" aria-selected="true" tabindex="0" data-sh-tab="manual"></button>`+
              `<button type="button" role="tab" id="web-sh-tab-cat" class="shelf-mode-tab" aria-selected="false" tabindex="-1" data-sh-tab="category"></button>`+
            `</div>`+
            `<div class="shelf-mode-panel" role="tabpanel" aria-labelledby="web-sh-tab-manual" data-sh-panel="manual">`+
              `<form class="shelf-create-form" data-sh-create-form>`+
                `<input name="name" type="text" maxlength="40" autocomplete="off" required data-sh-new-input>`+
                `<button type="submit" class="button small" data-sh-create-btn></button>`+
              `</form>`+
            `</div>`+
            `<div class="shelf-mode-panel" role="tabpanel" aria-labelledby="web-sh-tab-cat" data-sh-panel="category" hidden>`+
              `<div class="shelf-category-box">`+
                `<p class="shelf-category-note" data-sh-cat-note></p>`+
                `<div class="shelf-category-toolbar">`+
                  `<button type="button" class="shelf-cat-util" data-sh-cat-all></button>`+
                  `<button type="button" class="shelf-cat-util" data-sh-cat-clear></button>`+
                `</div>`+
                `<div class="shelf-category-list" data-sh-cat-list></div>`+
                `<p class="shelf-organizer-hint" data-sh-cat-empty hidden></p>`+
                `<button type="button" class="button small shelf-auto-create-btn" data-sh-auto-create disabled></button>`+
              `</div>`+
            `</div>`+
            `<div class="shelf-sidebar-divider"><span data-sh-list-label></span></div>`+
            `<p class="shelf-organizer-hint" data-sh-list-empty hidden></p>`+
            `<ul class="shelf-organizer-list" data-sh-list></ul>`+
          `</aside>`+
          `<div class="shelf-organizer-detail">`+
            `<p class="shelf-organizer-hint" data-sh-detail-empty></p>`+
            `<div class="shelf-editor-pane" data-sh-editor hidden>`+
              `<form class="shelf-rename-form" data-sh-rename-form>`+
                `<input name="name" type="text" maxlength="40" autocomplete="off" required data-sh-rename-input>`+
                `<button type="submit" class="button secondary small" data-sh-rename-btn></button>`+
                `<button type="button" class="button secondary small shelf-delete-btn" data-sh-delete-btn></button>`+
              `</form>`+
              `<div class="bookshelf-stage">`+
                `<div class="shelf-subhead"><strong data-sh-rack-label></strong><span data-sh-sel-count>0</span></div>`+
                `<div class="bookshelf-rack">`+
                  `<div class="bookshelf-books" data-sh-sel-list></div>`+
                  `<div class="bookshelf-ledge" aria-hidden="true"><span class="bookshelf-plaque" data-sh-plaque></span></div>`+
                `</div>`+
              `</div>`+
              `<div class="shelf-picker-wrap">`+
                `<div class="shelf-subhead shelf-picker-head">`+
                  `<strong data-sh-tray-label></strong>`+
                  `<div class="shelf-picker-controls">`+
                    `<button type="button" class="shelf-unplaced-toggle" data-sh-only-unplaced aria-pressed="false"></button>`+
                    `<input type="search" class="shelf-picker-search" data-sh-search autocomplete="off">`+
                  `</div>`+
                `</div>`+
                `<p class="shelf-rule-note" data-sh-rule-note></p>`+
                `<div class="shelf-movie-picker" data-sh-picker></div>`+
              `</div>`+
              `<div class="shelf-editor-footer">`+
                `<p class="shelf-dialog-notice" data-sh-notice role="status" aria-live="polite" hidden></p>`+
                `<button type="button" class="button small" data-sh-save></button>`+
              `</div>`+
            `</div>`+
          `</div>`+
        `</div>`+
      `</div>`;
    document.body.appendChild(dialog);
    bindDialog(dialog);
    return dialog;
  }

  function showNotice(text,warn=false){
    const dialog=document.getElementById('web-shelf-organizer');
    const el=dialog?.querySelector('[data-sh-notice]');
    if(!el || !dialog?.open){toast(text);return;}
    el.textContent=text;
    el.classList.toggle('is-warn',Boolean(warn));
    el.hidden=false;
    clearTimeout(noticeTimer);
    noticeTimer=setTimeout(()=>{el.hidden=true;},4500);
  }

  function setCreateMode(mode){
    org.createMode=mode==='category' ? 'category' : 'manual';
    const dialog=document.getElementById('web-shelf-organizer');
    if(!dialog)return;
    dialog.querySelectorAll('[data-sh-tab]').forEach(tab=>{
      const on=tab.dataset.shTab===org.createMode;
      tab.setAttribute('aria-selected',String(on));
      tab.tabIndex=on?0:-1;
    });
    dialog.querySelectorAll('[data-sh-panel]').forEach(panel=>{
      panel.hidden=panel.dataset.shPanel!==org.createMode;
    });
  }

  function recomputeBuckets(){
    const info=genreShelfBuckets(org.entries,org.metaByKey,org.shelves,state.lang);
    org.categories=info.categories;
    const avail=new Set(org.categories.filter(c=>c.matching_unplaced>0).map(c=>c.key));
    for(const k of [...org.selectedGenres])if(!avail.has(k))org.selectedGenres.delete(k);
  }

  function placeBook(recordKey,{allowMove=false}={}){
    const owners=ownerMapExcluding(org.shelves,org.selectedIndex);
    const other=owners.get(recordKey);
    if(other && !allowMove && !org.pendingMoves.has(recordKey)){
      const film=org.movies.find(m=>m.key===recordKey);
      showNotice(
        t('shelfAlreadyOnOther').replace('{title}',film?.title || '').replace('{shelf}',other.shelfName),
        true
      );
      return;
    }
    if(other && allowMove)org.pendingMoves.add(recordKey);
    if(!org.draftKeys.includes(recordKey))org.draftKeys.push(recordKey);
    org.dirty=true;
    org.justPlacedKey=recordKey;
    renderDialog();
  }

  async function persistShelves(nextShelves){
    org.shelves=normalizeShelves(nextShelves);
    await saveCustomShelves(state.owner,org.shelves);
    recomputeBuckets();
    if(typeof onShelvesChanged==='function')await onShelvesChanged(org.shelves);
  }

  function renderDialog(){
    const dialog=ensureDialog();
    const closeBtn=dialog.querySelector('[data-sh-close]');
    if(closeBtn)closeBtn.setAttribute('aria-label',t('dmClose'));
    dialog.querySelector('[data-sh-eyebrow]').textContent=t('shelfOrgEyebrow');
    dialog.querySelector('[data-sh-title]').textContent=t('shelfOrgTitle');
    dialog.querySelector('[data-sh-capacity]').textContent=`${org.shelves.length} / ${MAX_SHELVES}`;
    dialog.querySelector('[data-sh-tab="manual"]').textContent=t('shelfTabManual');
    dialog.querySelector('[data-sh-tab="category"]').textContent=t('shelfTabCategory');
    dialog.querySelector('[data-sh-new-input]').placeholder=t('shelfNamePlaceholder');
    dialog.querySelector('[data-sh-create-btn]').textContent=t('shelfCreateBtn');
    dialog.querySelector('[data-sh-cat-note]').textContent=t('shelfCategoryNote');
    dialog.querySelector('[data-sh-cat-all]').textContent=t('shelfSelectAll');
    dialog.querySelector('[data-sh-cat-clear]').textContent=t('filterClear');
    dialog.querySelector('[data-sh-cat-empty]').textContent=t('shelfCategoryEmpty');
    dialog.querySelector('[data-sh-list-label]').textContent=t('shelfYourShelves');
    dialog.querySelector('[data-sh-list-empty]').textContent=t('shelfListEmpty');
    dialog.querySelector('[data-sh-detail-empty]').textContent=t('shelfDetailEmpty');
    dialog.querySelector('[data-sh-rename-btn]').textContent=t('shelfRenameBtn');
    dialog.querySelector('[data-sh-delete-btn]').textContent=t('shelfDeleteBtn');
    dialog.querySelector('[data-sh-rack-label]').textContent=t('shelfRackLabel');
    dialog.querySelector('[data-sh-tray-label]').textContent=t('shelfTrayLabel');
    dialog.querySelector('[data-sh-search]').placeholder=t('shelfSearchPlaceholder');
    dialog.querySelector('[data-sh-rule-note]').textContent=t('shelfRuleNoteDefault');
    dialog.querySelector('[data-sh-save]').textContent=t('shelfSaveBtn');

    const catListEl=dialog.querySelector('[data-sh-cat-list]');
    const catEmptyEl=dialog.querySelector('[data-sh-cat-empty]');
    const autoBtn=dialog.querySelector('[data-sh-auto-create]');
    const hasAssignable=org.categories.some(c=>c.matching_unplaced>0);
    catEmptyEl.hidden=hasAssignable;
    const singleSel=org.selectedGenres.size===1;
    catListEl.replaceChildren(...org.categories.map(cat=>{
      const picked=org.selectedGenres.has(cat.key);
      const disabled=cat.matching_unplaced<=0;
      const countShown=disabled?0:(singleSel && picked ? cat.matching_unplaced : (cat.primary_unplaced || cat.matching_unplaced));
      const btn=document.createElement('button');
      btn.type='button';
      btn.className='shelf-category-chip'+(picked?' is-selected':'')+(disabled?' is-empty':'');
      btn.disabled=disabled;
      btn.setAttribute('aria-pressed',String(picked));
      const s=document.createElement('span');s.textContent=cat.label;
      const sm=document.createElement('small');sm.textContent=disabled?t('shelfShelvedBadge'):String(countShown);
      btn.append(s,sm);
      btn.addEventListener('click',()=>{
        if(disabled)return;
        if(org.selectedGenres.has(cat.key))org.selectedGenres.delete(cat.key);
        else org.selectedGenres.add(cat.key);
        renderDialog();
      });
      return btn;
    }));
    const selN=org.selectedGenres.size;
    autoBtn.disabled=selN===0;
    autoBtn.textContent=selN===0
      ? t('shelfAutoCreateNone')
      : (selN===1 ? t('shelfAutoCreateOne') : t('shelfAutoCreateMany').replace('{n}',String(selN)));

    const listEmpty=dialog.querySelector('[data-sh-list-empty]');
    const listEl=dialog.querySelector('[data-sh-list]');
    listEmpty.hidden=org.shelves.length>0;
    listEl.replaceChildren(...org.shelves.map((sh,idx)=>{
      const li=document.createElement('li');
      li.className='shelf-org-item'+(idx===org.selectedIndex?' is-selected':'');
      const pickBtn=document.createElement('button');
      pickBtn.type='button';pickBtn.className='shelf-org-pick';
      const titleRow=document.createElement('span');titleRow.className='shelf-org-title-row';
      const st=document.createElement('strong');st.textContent=sh.name;
      titleRow.append(st);
      if(sh.kind==='genre'){
        const kb=document.createElement('span');kb.className='shelf-kind-badge';kb.textContent=t('shelfKindGenre');
        titleRow.append(kb);
      }
      const sm=document.createElement('small');sm.textContent=`${sh.record_keys.length} ${sh.record_keys.length===1?t('filmCountOne'):t('filmCount')}`;
      pickBtn.append(titleRow,sm);
      pickBtn.addEventListener('click',()=>{
        org.selectedIndex=idx;
        org.draftKeys=[...sh.record_keys];
        org.pendingMoves.clear();
        org.dirty=false;
        org.justPlacedKey=null;
        renderDialog();
      });
      const ord=document.createElement('div');ord.className='shelf-org-order';
      const up=document.createElement('button');up.type='button';up.textContent='↑';up.disabled=idx===0;
      up.addEventListener('click',async()=>{
        const next=[...org.shelves];[next[idx-1],next[idx]]=[next[idx],next[idx-1]];
        if(org.selectedIndex===idx)org.selectedIndex=idx-1;
        else if(org.selectedIndex===idx-1)org.selectedIndex=idx;
        await persistShelves(next);renderDialog();
      });
      const dn=document.createElement('button');dn.type='button';dn.textContent='↓';dn.disabled=idx===org.shelves.length-1;
      dn.addEventListener('click',async()=>{
        const next=[...org.shelves];[next[idx],next[idx+1]]=[next[idx+1],next[idx]];
        if(org.selectedIndex===idx)org.selectedIndex=idx+1;
        else if(org.selectedIndex===idx+1)org.selectedIndex=idx;
        await persistShelves(next);renderDialog();
      });
      ord.append(up,dn);
      li.append(pickBtn,ord);
      return li;
    }));

    const detailEmpty=dialog.querySelector('[data-sh-detail-empty]');
    const editor=dialog.querySelector('[data-sh-editor]');
    const active=org.selectedIndex!==null ? org.shelves[org.selectedIndex] : null;
    if(!active){
      detailEmpty.hidden=false;editor.hidden=true;return;
    }
    detailEmpty.hidden=true;editor.hidden=false;
    const renameInput=dialog.querySelector('[data-sh-rename-input]');
    if(document.activeElement!==renameInput)renameInput.value=active.name;

    const byKey=new Map(org.movies.map(m=>[m.key,m]));
    const selectedMovies=org.draftKeys.map(k=>byKey.get(k)).filter(Boolean);
    dialog.querySelector('[data-sh-sel-count]').textContent=`${selectedMovies.length} ${selectedMovies.length===1?t('filmCountOne'):t('filmCount')}`;
    dialog.querySelector('[data-sh-plaque]').textContent=`◈ ${active.name}`;

    const selListEl=dialog.querySelector('[data-sh-sel-list]');
    if(!selectedMovies.length){
      const slot=document.createElement('div');
      slot.className='bookshelf-empty-slot';
      slot.textContent=t('shelfEmptySlot');
      selListEl.replaceChildren(slot);
    }else{
      selListEl.replaceChildren(...selectedMovies.map((m,idx)=>{
        const book=document.createElement('div');
        book.className='bookshelf-book'+(org.justPlacedKey===m.key?' is-just-placed':'');
        if(m.poster){
          const img=document.createElement('img');img.className='bookshelf-book-art';img.src=m.poster;img.alt=m.title;book.append(img);
        }else{
          const ph=document.createElement('span');ph.className='bookshelf-book-ph';ph.textContent='◈';book.append(ph);
        }
        const edge=document.createElement('i');edge.className='bookshelf-book-edge';edge.setAttribute('aria-hidden','true');book.append(edge);
        const cap=document.createElement('span');cap.className='bookshelf-book-title';cap.textContent=m.title;book.append(cap);
        const ctrls=document.createElement('div');ctrls.className='bookshelf-book-actions';
        const lb=document.createElement('button');lb.type='button';lb.textContent='←';lb.disabled=idx===0;
        lb.addEventListener('click',ev=>{ev.stopPropagation();[org.draftKeys[idx-1],org.draftKeys[idx]]=[org.draftKeys[idx],org.draftKeys[idx-1]];org.dirty=true;org.justPlacedKey=m.key;renderDialog();});
        const rb=document.createElement('button');rb.type='button';rb.textContent='→';rb.disabled=idx===selectedMovies.length-1;
        rb.addEventListener('click',ev=>{ev.stopPropagation();[org.draftKeys[idx],org.draftKeys[idx+1]]=[org.draftKeys[idx+1],org.draftKeys[idx]];org.dirty=true;org.justPlacedKey=m.key;renderDialog();});
        const rm=document.createElement('button');rm.type='button';rm.className='is-remove';rm.textContent='×';
        rm.addEventListener('click',ev=>{ev.stopPropagation();org.draftKeys=org.draftKeys.filter(x=>x!==m.key);org.pendingMoves.delete(m.key);org.dirty=true;org.justPlacedKey=null;renderDialog();});
        ctrls.append(lb,rb,rm);book.append(ctrls);
        return book;
      }));
    }
    org.justPlacedKey=null;

    const isGenreShelf=active.kind==='genre';
    dialog.querySelector('[data-sh-rule-note]').textContent=isGenreShelf
      ? t('shelfRuleNoteGenre')
      : t('shelfRuleNoteCustom');
    const owners=ownerMapExcluding(org.shelves,org.selectedIndex);
    const selSet=new Set(org.draftKeys);
    const freeCount=org.movies.filter(m=>!owners.has(m.key) && !selSet.has(m.key)).length;
    const unplacedBtn=dialog.querySelector('[data-sh-only-unplaced]');
    unplacedBtn.hidden=!isGenreShelf;
    unplacedBtn.textContent=t('shelfUnplacedCount').replace('{n}',String(freeCount));
    unplacedBtn.setAttribute('aria-pressed',String(org.onlyUnplaced));
    unplacedBtn.classList.toggle('is-active',org.onlyUnplaced);

    const pickerEl=dialog.querySelector('[data-sh-picker]');
    const q=foldTitle(org.query.trim());
    const filtered=org.movies.filter(m=>{
      if(q && !foldTitle(m.searchTitle || m.title).includes(q))return false;
      if(org.onlyUnplaced && owners.has(m.key) && !selSet.has(m.key))return false;
      return true;
    });
    if(!filtered.length){
      const empty=document.createElement('p');empty.className='shelf-organizer-hint';empty.textContent=t('shelfNoUnplacedMatch');
      pickerEl.replaceChildren(empty);return;
    }
    pickerEl.replaceChildren(...filtered.slice(0,160).map(m=>{
      const picked=selSet.has(m.key);
      const owner=owners.get(m.key) || null;
      const lockedOther=Boolean(owner) && !picked;
      const willMove=Boolean(owner) && picked && org.pendingMoves.has(m.key);
      const card=document.createElement(lockedOther?'div':'button');
      if(!lockedOther)card.type='button';
      card.className='shelf-picker-card'+(picked?' is-picked':'')+(lockedOther?' is-in-other-shelf':'')+(willMove?' is-pending-move':'');
      if(m.poster){
        const img=document.createElement('img');img.src=m.poster;img.alt='';img.loading='lazy';card.append(img);
      }else{
        const ph=document.createElement('span');ph.className='shelf-picker-ph';ph.textContent='◈';card.append(ph);
      }
      const info=document.createElement('div');
      const st=document.createElement('strong');st.textContent=m.title;
      const sm=document.createElement('small');sm.textContent=m.year || '—';
      info.append(st,sm);
      if(lockedOther){
        const b=document.createElement('span');b.className='shelf-picker-owner-badge';b.textContent=`🔒 ${owner.shelfName}`;info.append(b);
      }else if(willMove){
        const b=document.createElement('span');b.className='shelf-picker-owner-badge is-moving';b.textContent=`⇄ ${t('shelfWillMove')}`;info.append(b);
      }
      card.append(info);
      if(lockedOther){
        const mv=document.createElement('button');mv.type='button';mv.className='shelf-picker-move-btn';mv.textContent=t('shelfMoveBtn');
        mv.addEventListener('click',ev=>{ev.stopPropagation();placeBook(m.key,{allowMove:true});});
        card.append(mv);
        card.addEventListener('click',()=>showNotice(t('shelfAlreadyOnOther').replace('{title}',m.title).replace('{shelf}',owner.shelfName),true));
      }else{
        const mk=document.createElement('i');mk.className='shelf-picker-mark';mk.textContent=picked?'✓':'+';card.append(mk);
        card.addEventListener('click',()=>{
          if(selSet.has(m.key)){
            org.draftKeys=org.draftKeys.filter(x=>x!==m.key);org.pendingMoves.delete(m.key);org.dirty=true;renderDialog();
          }else{
            placeBook(m.key);
          }
        });
      }
      return card;
    }));
  }

  function bindDialog(dialog){
    dialog.querySelector('[data-sh-close]')?.addEventListener('click',()=>dialog.close());
    if(!('closedBy' in HTMLDialogElement.prototype)){
      const outside=ev=>{const r=dialog.getBoundingClientRect();return ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom;};
      let downOut=false;
      dialog.addEventListener('pointerdown',ev=>{downOut=outside(ev);});
      dialog.addEventListener('pointerup',ev=>{if(downOut && outside(ev))dialog.close();});
    }
    const tabs=[...dialog.querySelectorAll('[data-sh-tab]')];
    tabs.forEach((tab,idx)=>{
      tab.addEventListener('click',()=>setCreateMode(tab.dataset.shTab));
      tab.addEventListener('keydown',ev=>{
        if(!['ArrowLeft','ArrowRight','Home','End'].includes(ev.key))return;
        ev.preventDefault();
        const nextIdx=ev.key==='Home'?0:ev.key==='End'?tabs.length-1:(idx+(ev.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
        setCreateMode(tabs[nextIdx].dataset.shTab);
        tabs[nextIdx].focus();
      });
    });
    dialog.querySelector('[data-sh-create-form]')?.addEventListener('submit',async ev=>{
      ev.preventDefault();
      const inp=dialog.querySelector('[data-sh-new-input]');
      const name=(inp?.value || '').replace(/\s+/g,' ').trim();
      if(!name)return;
      if(org.shelves.length>=MAX_SHELVES){
        showNotice(t('shelfMaxError').replace('{n}',String(MAX_SHELVES)),true);
        return;
      }
      const next=[...org.shelves,{name:name.slice(0,40),kind:'custom',record_keys:[]}];
      inp.value='';
      org.selectedIndex=next.length-1;
      org.draftKeys=[];
      org.pendingMoves.clear();
      await persistShelves(next);
      renderDialog();
      showNotice(t('shelfCreated'));
    });
    dialog.querySelector('[data-sh-cat-all]')?.addEventListener('click',()=>{
      const existing=new Set(org.shelves.map(s=>s.name.trim().toLowerCase()));
      let slots=Math.max(0,MAX_SHELVES-org.shelves.length);
      org.selectedGenres.clear();
      for(const cat of org.categories){
        if(cat.primary_unplaced<=0)continue;
        const has=existing.has(cat.label.trim().toLowerCase());
        if(has || slots>0){org.selectedGenres.add(cat.key);if(!has)slots--;}
      }
      if(!org.selectedGenres.size){
        for(const cat of org.categories){if(cat.matching_unplaced>0 && slots>0){org.selectedGenres.add(cat.key);break;}}
      }
      renderDialog();
    });
    dialog.querySelector('[data-sh-cat-clear]')?.addEventListener('click',()=>{org.selectedGenres.clear();renderDialog();});
    dialog.querySelector('[data-sh-auto-create]')?.addEventListener('click',async()=>{
      const genres=[...org.selectedGenres];
      if(!genres.length)return;
      const res=createCategoryShelves(org.shelves,org.entries,org.metaByKey,genres,state.lang);
      if(!res.ok){
        const errText=res.error==='max_shelves'
          ? t('shelfMaxError').replace('{n}',String(MAX_SHELVES))
          : res.error==='all_placed'
            ? t('shelfAllPlaced')
            : t('shelfChooseGenre');
        showNotice(errText,true);
        return;
      }
      org.selectedGenres.clear();
      org.selectedIndex=res.first_shelf_index;
      await persistShelves(res.shelves);
      org.draftKeys=[...(org.shelves[org.selectedIndex]?.record_keys || [])];
      org.pendingMoves.clear();
      renderDialog();
      showNotice(t('shelfAutoCreatedToast').replace('{shelves}',String(res.created_count || genres.length)).replace('{films}',String(res.assigned_count)));
    });
    dialog.querySelector('[data-sh-rename-form]')?.addEventListener('submit',async ev=>{
      ev.preventDefault();
      if(org.selectedIndex===null || !org.shelves[org.selectedIndex])return;
      const name=(dialog.querySelector('[data-sh-rename-input]')?.value || '').replace(/\s+/g,' ').trim().slice(0,40);
      if(!name)return;
      const next=[...org.shelves];next[org.selectedIndex]={...next[org.selectedIndex],name};
      await persistShelves(next);renderDialog();showNotice(t('shelfSaved'));
    });
    dialog.querySelector('[data-sh-delete-btn]')?.addEventListener('click',async()=>{
      if(org.selectedIndex===null)return;
      const next=org.shelves.filter((_,i)=>i!==org.selectedIndex);
      org.selectedIndex=next.length ? Math.min(org.selectedIndex,next.length-1) : null;
      await persistShelves(next);
      org.draftKeys=org.selectedIndex!==null ? [...org.shelves[org.selectedIndex].record_keys] : [];
      org.pendingMoves.clear();
      renderDialog();showNotice(t('shelfDeleted'));
    });
    dialog.querySelector('[data-sh-only-unplaced]')?.addEventListener('click',()=>{org.onlyUnplaced=!org.onlyUnplaced;renderDialog();});
    dialog.querySelector('[data-sh-search]')?.addEventListener('input',ev=>{org.query=ev.target.value || '';renderDialog();});
    dialog.querySelector('[data-sh-save]')?.addEventListener('click',async()=>{
      if(org.selectedIndex===null)return;
      const res=setShelfKeysExclusive(org.shelves,org.selectedIndex,org.draftKeys,{move:org.pendingMoves.size>0});
      if(!res.ok){
        showNotice(t('shelfConflictError'),true);
        return;
      }
      await persistShelves(res.shelves);
      org.draftKeys=[...(org.shelves[org.selectedIndex]?.record_keys || [])];
      org.pendingMoves.clear();
      org.dirty=false;
      renderDialog();showNotice(t('shelfSaved'));
    });
  }

  async function open({presetIndex=null,mode=null}={}){
    const dialog=ensureDialog();
    const work=await store.read(state.owner);
    const activeEntries=Object.values(work.entries || {}).filter(x=>x?.data && !x.data.deleted_at);
    const nLang=normalizeLang(state.lang);
    const metaKeys=activeEntries.flatMap(entry=>{
      if(!entry.key.startsWith('tmdb:'))return [];
      const id=entry.key.slice(5);
      return nLang==='en' ? ['en:'+id,'tr:'+id] : [nLang+':'+id,'en:'+id];
    });
    const metaMap=metaKeys.length ? await store.metadataBatch(metaKeys) : {};
    org.entries=activeEntries;
    org.metaByKey=new Map();
    org.movies=activeEntries.map(entry=>{
      if(entry.data.custom){
        const c=entry.data.custom;
        const mObj={title:c.title,year:c.year || '',genre:c.genre || ''};
        org.metaByKey.set(entry.key,mObj);
        return {key:entry.key,title:c.title,searchTitle:c.title,year:c.year ? String(c.year) : '',poster:''};
      }
      const id=Number(entry.key.slice(5));
      const film=resolveFilmForView(id,metaMap);
      org.metaByKey.set(entry.key,film);
      const title=displayMovieTitle(film,'TMDB #'+id,{mode:state.titleMode || 'original',lang:nLang});
      const locTitle=metaMap[nLang+':'+id]?.title || '';
      const enTitle=metaMap['en:'+id]?.title || '';
      return {
        key:entry.key,
        title,
        searchTitle:[title,locTitle,enTitle,film.original_title || ''].filter(Boolean).join(' '),
        year:(film.release_date || '').slice(0,4),
        poster:image(film.poster_path,'w185') || '',
      };
    });
    org.shelves=await loadCustomShelves(state.owner);
    recomputeBuckets();
    if(presetIndex!==null && presetIndex>=0 && presetIndex<org.shelves.length){
      org.selectedIndex=presetIndex;
    }else if(org.selectedIndex===null || org.selectedIndex>=org.shelves.length){
      org.selectedIndex=org.shelves.length ? 0 : null;
    }
    org.draftKeys=org.selectedIndex!==null ? [...org.shelves[org.selectedIndex].record_keys] : [];
    org.pendingMoves.clear();
    org.dirty=false;
    org.justPlacedKey=null;
    if(mode)setCreateMode(mode);
    else setCreateMode(org.createMode);
    renderDialog();
    if(!dialog.open)dialog.showModal();
  }

  return {open};
}
