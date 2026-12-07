// Obsidian Screening Room UX Engine for MyShelf Web PWA (100% CSP-safe, zero inline HTML style attributes).
import {displayMovieTitle,entryTitle,entryYear,foldTitle,tmdbIdOf} from './library-model.mjs';
import {LOCALE_META,SUPPORTED_LANGS,normalizeLang,tmdbLang} from './locales-meta.mjs';

export const NOIR_SILHOUETTE_SVG=
  `<svg class="noir-silhouette-svg" viewBox="0 0 64 80" fill="none" aria-hidden="true">`+
    `<polygon points="0,0 44,0 64,80 14,80" fill="currentColor" opacity="0.07"/>`+
    `<path d="M12 29c5-2.5 14-4 25-3.2 8.8.6 15.2 2.4 18 4.4-5.2.9-14.6 1.5-24.5 1.2C21.4 31.1 15 30.3 12 29Z" fill="currentColor" opacity="0.36"/>`+
    `<path d="M21 27.5c1.4-7.2 5.2-11.5 11.4-11.5 5.8 0 9.4 4.1 10.6 11.5" fill="currentColor" opacity="0.26" stroke="currentColor" stroke-width="1.3"/>`+
    `<path d="M24 31c.6 6.8 4.2 11.2 8.8 11.2 4.5 0 8-4.4 8.6-11.2" fill="currentColor" opacity="0.22"/>`+
    `<path d="M8 78c2.2-15.6 9.8-24.8 24.4-25.8 14.4 1 22.2 10.2 24.6 25.8" fill="currentColor" opacity="0.2" stroke="currentColor" stroke-width="1.35"/>`+
    `<path d="M24 53l8.4 13.5L40.8 53" stroke="currentColor" stroke-width="1.3" opacity="0.5"/>`+
  `</svg>`;

export function withTransition(fn){
  if(typeof document!=='undefined' && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches){
    // Invoke synchronously without returning an async Promise so startViewTransition
    // cross-fades straight to the 0ms skeleton instead of freezing the old page during fetch.
    document.startViewTransition(()=>{fn();});
  }else{
    fn();
  }
}

export function initCinemaUX({state,store,api,t,e,image,navigate,render,queueSync,toast,openMovie,switchLanguage,openLanguageMenu,switchTitleMode,setLibraryView,openImport,onReorderShelf,onRefresh}){
  const mq=window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduceMotion=mq.matches;
  mq.addEventListener?.('change',ev=>{reduceMotion=ev.matches;});

  // 1. Real-Time Ambient Backdrop Bleed Projector (<canvas>)
  const ambientCanvas=document.getElementById('ambient-canvas');
  const amb={r1:196,g1:177,b1:255,r2:229,g2:199,b2:135,tr1:196,tg1:177,tb1:255,tr2:229,tg2:199,tb2:135,raf:0};
  const palettes=[
    [[196,177,255],[229,199,135]],
    [[118,184,248],[214,166,255]],
    [[241,135,153],[235,204,142]],
    [[122,214,180],[196,177,255]],
    [[236,176,120],[176,142,248]],
  ];
  function seedPalette(seed){
    let h=2166136261;
    const s=String(seed || 'MyShelf');
    for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}
    return palettes[Math.abs(h)%palettes.length];
  }
  function drawAmbient(){
    amb.raf=0;
    const k=0.08;
    amb.r1+=(amb.tr1-amb.r1)*k;amb.g1+=(amb.tg1-amb.g1)*k;amb.b1+=(amb.tb1-amb.b1)*k;
    amb.r2+=(amb.tr2-amb.r2)*k;amb.g2+=(amb.tg2-amb.g2)*k;amb.b2+=(amb.tb2-amb.b2)*k;
    if(ambientCanvas){
      const ctx=ambientCanvas.getContext('2d');
      if(ctx){
        const w=Math.min(window.innerWidth,960);
        const h=Math.min(window.innerHeight,640);
        if(ambientCanvas.width!==w)ambientCanvas.width=w;
        if(ambientCanvas.height!==h)ambientCanvas.height=h;
        ctx.clearRect(0,0,w,h);
        const g1=ctx.createRadialGradient(w*0.52,h*0.14,12,w*0.52,h*0.14,w*0.58);
        g1.addColorStop(0,`rgba(${Math.round(amb.r1)},${Math.round(amb.g1)},${Math.round(amb.b1)},0.19)`);
        g1.addColorStop(1,'rgba(0,0,0,0)');
        ctx.fillStyle=g1;ctx.fillRect(0,0,w,h);
        const g2=ctx.createRadialGradient(w*0.86,h*0.42,12,w*0.86,h*0.42,w*0.46);
        g2.addColorStop(0,`rgba(${Math.round(amb.r2)},${Math.round(amb.g2)},${Math.round(amb.b2)},0.12)`);
        g2.addColorStop(1,'rgba(0,0,0,0)');
        ctx.fillStyle=g2;ctx.fillRect(0,0,w,h);
      }
    }
    const diff=Math.abs(amb.tr1-amb.r1)+Math.abs(amb.tg1-amb.g1)+Math.abs(amb.tb1-amb.b1);
    if(diff>0.8 && !reduceMotion)amb.raf=requestAnimationFrame(drawAmbient);
  }
  function setAmbientSeed(seed){
    const [p1,p2]=seedPalette(seed);
    amb.tr1=p1[0];amb.tg1=p1[1];amb.tb1=p1[2];
    amb.tr2=p2[0];amb.tg2=p2[1];amb.tb2=p2[2];
    if(!amb.raf)amb.raf=requestAnimationFrame(drawAmbient);
  }
  drawAmbient();

  // 1b. Ambient Projector sync on 3D Shelf hover + anti-flicker row chunking (reserves full expansion headroom per row)
  document.addEventListener('pointerenter',ev=>{
    const card=ev.target instanceof Element ? ev.target.closest('.view-shelf .movie-card') : null;
    if(!card)return;
    const label=card.querySelector('.shelf-spine-title')?.textContent || card.querySelector('.poster-open')?.getAttribute('aria-label') || '';
    if(label)setAmbientSeed(label);
  },true);

  let shelfObserver=null,observedGrid=null,shelfLayoutRaf=0,lastShelfOpts=null;
  function unwrapShelfRows(grid){
    if(!grid)return;
    const wrappers=[...grid.querySelectorAll(':scope > .shelf-row, :scope > .shelf-tier')];
    if(!wrappers.length)return;
    const frag=document.createDocumentFragment();
    for(const wrap of wrappers){
      for(const card of wrap.querySelectorAll('.movie-card')){
        if(card.dataset.shelfClone==='1')continue;
        frag.appendChild(card);
      }
      wrap.remove();
    }
    grid.appendChild(frag);
  }
  function buildRowsFrag(cards,perRow){
    const frag=document.createDocumentFragment();
    for(let i=0;i<cards.length;i+=perRow){
      const row=document.createElement('div');
      row.className='shelf-row';
      const end=Math.min(i+perRow,cards.length);
      if(end-i===perRow && end-i>=4)row.classList.add('is-full-row');
      for(let j=i;j<end;j++)row.appendChild(cards[j]);
      frag.appendChild(row);
    }
    return frag;
  }
  function layoutShelfRows(grid=document.getElementById('library-grid'),opts={}){
    if(!grid || !grid.isConnected)return;
    if(!grid.classList.contains('view-shelf')){
      unwrapShelfRows(grid);
      return;
    }
    if(opts && ('shelves' in opts || 'activeShelf' in opts)){
      lastShelfOpts=opts;
    }
    const merged=lastShelfOpts && !('shelves' in opts) ? {...lastShelfOpts,...opts} : opts;
    const {force=false,shelves=[],activeShelf=null,otherLabel='Other films',editLabel='Edit shelves',filmWord='films',filmWordOne='film'}=merged || {};
    const cards=[...grid.querySelectorAll('.movie-card')].filter(c=>c.dataset.shelfClone!=='1');
    if(!cards.length)return;
    const styles=getComputedStyle(grid);
    const padX=(parseFloat(styles.paddingLeft) || 0)+(parseFloat(styles.paddingRight) || 0);
    const available=Math.max(280,(grid.clientWidth || window.innerWidth)-padX-4);
    const narrow=window.innerWidth<=720;
    const collapsed=narrow ? 52 : 64;
    const gap=8;
    const perRow=Math.max(1,Math.floor((available+gap)/(collapsed+gap)));

    const useTiers=activeShelf===null && Array.isArray(shelves) && shelves.length>0;
    let tiers=[];
    if(useTiers){
      const byKey=new Map(cards.map(c=>[c.dataset.key,c]));
      const assigned=new Set();
      shelves.forEach((sh,idx)=>{
        const tierCards=[];
        for(const rk of sh.record_keys || []){
          const card=byKey.get(rk);
          if(!card)continue;
          if(assigned.has(rk)){
            const clone=card.cloneNode(true);
            clone.dataset.shelfClone='1';
            tierCards.push(clone);
          }else{
            assigned.add(rk);
            tierCards.push(card);
          }
        }
        if(tierCards.length)tiers.push({shelf:sh,index:idx,cards:tierCards});
      });
      if(tiers.length){
        const rest=cards.filter(c=>!assigned.has(c.dataset.key));
        if(rest.length)tiers.push({shelf:null,index:-1,cards:rest});
      }
    }

    const sig=`${perRow}|${cards.length}|${tiers.map(x=>`${x.index}:${x.cards.length}`).join(',')}`;
    if(!force && grid.dataset.shelfSig===sig && grid.querySelector(':scope > .shelf-row, :scope > .shelf-tier')){
      return;
    }
    grid.dataset.shelfSig=sig;

    const frag=document.createDocumentFragment();
    if(tiers.length){
      for(const tier of tiers){
        const sec=document.createElement('section');
        sec.className='shelf-tier';
        sec.dataset.tierShelfIndex=tier.shelf ? String(tier.index) : '';
        const head=document.createElement('header');
        head.className='shelf-tier-header';
        const titleWrap=document.createElement('div');
        titleWrap.className='shelf-tier-title-wrap';
        const plaque=document.createElement('span');
        plaque.className='shelf-tier-plaque';
        plaque.setAttribute('aria-hidden','true');
        plaque.textContent='◈';
        const h3=document.createElement('h3');
        h3.textContent=tier.shelf ? tier.shelf.name : otherLabel;
        const countBadge=document.createElement('span');
        countBadge.className='shelf-tier-count';
        countBadge.textContent=`${tier.cards.length} ${tier.cards.length===1?filmWordOne:filmWord}`;
        titleWrap.append(plaque,h3,countBadge);
        head.append(titleWrap);
        if(tier.shelf){
          const editBtn=document.createElement('button');
          editBtn.type='button';
          editBtn.className='shelf-tier-edit';
          editBtn.dataset.openWebShelf=String(tier.index);
          editBtn.textContent=editLabel;
          head.append(editBtn);
        }
        sec.append(head,buildRowsFrag(tier.cards,perRow));
        frag.appendChild(sec);
      }
    }else{
      frag.appendChild(buildRowsFrag(cards,perRow));
    }
    grid.replaceChildren(frag);
    if(typeof ResizeObserver!=='undefined' && observedGrid!==grid){
      shelfObserver?.disconnect();
      observedGrid=grid;
      shelfObserver=new ResizeObserver(()=>{
        if(shelfLayoutRaf)cancelAnimationFrame(shelfLayoutRaf);
        shelfLayoutRaf=requestAnimationFrame(()=>{
          shelfLayoutRaf=0;
          if(observedGrid?.isConnected && observedGrid.classList.contains('view-shelf'))layoutShelfRows(observedGrid);
        });
      });
      shelfObserver.observe(grid);
    }
  }
  function primeShelfPalettes(){
    layoutShelfRows(document.getElementById('library-grid'));
  }

  // 2. 3D Perspective Tilt + Specular Glare
  let tiltEl=null;
  document.addEventListener('pointermove',ev=>{
    if(reduceMotion || ev.pointerType==='touch')return;
    const card=ev.target.closest('.poster-button, .member-card, .showcase-pick');
    if(!card || card.closest('.view-shelf')){
      if(tiltEl){tiltEl.classList.remove('is-tilting');tiltEl.style.setProperty('--glare-opacity','0');tiltEl=null;}
      return;
    }
    if(tiltEl && tiltEl!==card){tiltEl.classList.remove('is-tilting');tiltEl.style.setProperty('--glare-opacity','0');}
    if(tiltEl!==card){
      tiltEl=card;
      const label=card.querySelector('img')?.alt || card.textContent || '';
      setAmbientSeed(label);
    }
    const rect=card.getBoundingClientRect();
    if(!rect.width || !rect.height)return;
    const px=(ev.clientX-rect.left)/rect.width;
    const py=(ev.clientY-rect.top)/rect.height;
    card.classList.add('is-tilting');
    card.style.setProperty('--rx',((0.5-py)*9).toFixed(2)+'deg');
    card.style.setProperty('--ry',((px-0.5)*9).toFixed(2)+'deg');
    card.style.setProperty('--gx',Math.round(px*100)+'%');
    card.style.setProperty('--gy',Math.round(py*100)+'%');
    card.style.setProperty('--glare-opacity','1');
  },{passive:true});

  // 3D Spatial Shelf interaction:
  // - Desktop (hover): hover opens & auto-closes cleanly; click opens details
  // - Touch / mobile: 1st tap opens the book, 2nd tap on open book opens movie details, tap outside closes
  const canHover=()=>window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const openCardMovie=card=>{
    const openBtn=card?.querySelector('.poster-open');
    if(openBtn?.dataset.movie)openMovie(Number(openBtn.dataset.movie));
    else if(openBtn?.dataset.custom)openMovie(null,openBtn.dataset.custom);
  };
  document.addEventListener('click',ev=>{
    const card=ev.target.closest('.view-shelf .movie-card');
    if(card){
      const grid=card.closest('.view-shelf');
      if(!grid)return;
      if(canHover()){
        if(ev.target.closest('.shelf-spine-face')){
          grid.querySelectorAll('.movie-card.is-shelf-open').forEach(c=>c.classList.remove('is-shelf-open'));
          openCardMovie(card);
          if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
          return;
        }
      }else{
        const isAction=Boolean(ev.target.closest('button:not(.poster-open):not(.plain-title), input, select, textarea, form'));
        const open=card.classList.contains('is-shelf-open');
        if(!open){
          ev.preventDefault();
          ev.stopPropagation();
          grid.querySelectorAll('.movie-card.is-shelf-open').forEach(c=>c.classList.remove('is-shelf-open'));
          card.classList.add('is-shelf-open');
          return;
        }
        if(isAction)return;
        ev.preventDefault();
        ev.stopPropagation();
        card.classList.remove('is-shelf-open');
        openCardMovie(card);
        return;
      }
    }
    const openCards=document.querySelectorAll('.view-shelf .movie-card.is-shelf-open');
    if(openCards.length && !ev.target.closest('.view-shelf .movie-card')){
      openCards.forEach(c=>c.classList.remove('is-shelf-open'));
    }
    const shelfPoster=ev.target.closest('.view-shelf .poster-open');
    if(shelfPoster){
      document.querySelectorAll('.view-shelf .movie-card.is-shelf-open').forEach(c=>c.classList.remove('is-shelf-open'));
      setTimeout(()=>{if(document.activeElement===shelfPoster)shelfPoster.blur();},0);
      return;
    }
    const shelfCopy=ev.target.closest('.view-shelf .card-copy-wrap');
    if(shelfCopy && !ev.target.closest('button,a')){
      const c=shelfCopy.closest('.movie-card');
      document.querySelectorAll('.view-shelf .movie-card.is-shelf-open').forEach(x=>x.classList.remove('is-shelf-open'));
      openCardMovie(c);
    }
  },true);

  // 2b. Universal Press-and-Hold 3D Shelf Drag-to-Reorder (Fluid 60fps FLIP + Touch-Safe)
  if(typeof onReorderShelf==='function'){
    let holdTimer=0,pendingHold=null,dragState=null,suppressClickUntil=0,autoScrollRaf=0,lastFrameTime=0,liveRegionEl=null;
    const HOLD_MS=200,MOVE_CANCEL=10,HYSTERESIS=10;
    const SPRING_EASE='cubic-bezier(0.22, 1.12, 0.36, 1)';
    const SLIDE_EASE='cubic-bezier(0.22, 1, 0.36, 1)';

    const announce=msg=>{
      if(!msg)return;
      if(!liveRegionEl || !liveRegionEl.isConnected){
        liveRegionEl=document.createElement('p');
        liveRegionEl.className='sr-only';
        liveRegionEl.setAttribute('role','status');
        liveRegionEl.setAttribute('aria-live','polite');
        document.body.append(liveRegionEl);
      }
      liveRegionEl.textContent='';
      setTimeout(()=>{if(liveRegionEl)liveRegionEl.textContent=msg;},60);
    };
    const moveNode=(parent,item,ref)=>{
      if('moveBefore' in Element.prototype){
        try{parent.moveBefore(item,ref);return;}catch{}
      }
      if(ref)ref.before(item);
      else parent.append(item);
    };
    const getScopeCards=scope=>[...scope.querySelectorAll('.movie-card')];
    const renumberScope=(scope,shelfIdx)=>{
      if(shelfIdx!==null)return;
      getScopeCards(scope).forEach((c,i)=>{
        const num=c.querySelector('.shelf-spine-num');
        if(num)num.textContent='#'+String(i+1).padStart(3,'0');
      });
    };
    const applyOrderToRows=(scope,ordered,perRow)=>{
      const rows=[...scope.querySelectorAll(':scope > .shelf-row')];
      if(!rows.length){ordered.forEach(c=>moveNode(scope,c,null));return;}
      const step=Math.max(1,perRow);
      rows.forEach((row,rIdx)=>{
        const slice=ordered.slice(rIdx*step,(rIdx+1)*step);
        row.classList.toggle('is-full-row',slice.length===step && slice.length>=4);
        slice.forEach((card,pos)=>{
          const cur=row.children[pos] || null;
          if(cur!==card)moveNode(row,card,cur);
        });
      });
    };
    const flipScope=(scope,ordered,perRow,skipCard)=>{
      const all=getScopeCards(scope);
      const before=new Map(all.map(c=>[c,c.getBoundingClientRect()]));
      applyOrderToRows(scope,ordered,perRow);
      if(reduceMotion)return;
      for(const c of all){
        if(c===skipCard)continue;
        const prev=before.get(c),next=c.getBoundingClientRect();
        const dx=prev.left-next.left,dy=prev.top-next.top;
        if(Math.abs(dx)>0.5 || Math.abs(dy)>0.5){
          c.getAnimations?.().forEach(a=>a.cancel());
          c.animate([{transform:`translate3d(${dx}px, ${dy}px, 0)`},{transform:'none'}],{duration:240,easing:SLIDE_EASE});
        }
      }
    };
    const stopScroll=()=>{if(autoScrollRaf){cancelAnimationFrame(autoScrollRaf);autoScrollRaf=0;}lastFrameTime=0;};
    const renderGhost=()=>{
      if(!dragState?.ghost)return;
      dragState.ghostRaf=0;
      const gx=dragState.px-dragState.ox,gy=dragState.py-dragState.oy;
      dragState.ghost.style.transform=`translate3d(${gx.toFixed(1)}px, ${gy.toFixed(1)}px, 0) rotate(${dragState.tilt.toFixed(2)}deg) scale(1.06)`;
    };
    const findTargetIdx=(scope,card,x,y)=>{
      const cards=getScopeCards(scope);
      const curIdx=cards.indexOf(card);
      if(curIdx<0 || cards.length<2)return curIdx;
      const rows=[...scope.querySelectorAll(':scope > .shelf-row')];
      let targetRow=null;
      if(rows.length>1){
        let bestDist=Infinity;
        for(const row of rows){
          const rr=row.getBoundingClientRect();
          if(rr.height<=0)continue;
          if(y>=rr.top && y<=rr.bottom){targetRow=row;break;}
          const d=y<rr.top ? (rr.top-y) : (y-rr.bottom);
          if(d<bestDist){bestDist=d;targetRow=row;}
        }
      }
      const candidates=targetRow ? [...targetRow.querySelectorAll('.movie-card')] : cards;
      if(!candidates.length)return curIdx;
      const rowIndices=candidates.map(c=>cards.indexOf(c));
      const curInRow=candidates.indexOf(card);
      for(let i=0;i<candidates.length;i++){
        const c=candidates[i];
        if(c===card)continue;
        const r=c.getBoundingClientRect();
        if(r.width<=0)continue;
        const mid=r.left+r.width/2,gIdx=rowIndices[i];
        if(curInRow>=0){
          if(i<curInRow && x<mid-HYSTERESIS)return gIdx;
          if(i>curInRow && x>mid+HYSTERESIS){
            let rightmost=gIdx;
            for(let k=i+1;k<candidates.length;k++){
              const rk=candidates[k].getBoundingClientRect();
              if(x>rk.left+rk.width/2+HYSTERESIS)rightmost=rowIndices[k];
            }
            return rightmost;
          }
        }else if(x<mid){
          return gIdx>curIdx ? Math.max(0,gIdx-1) : gIdx;
        }
      }
      return curInRow<0 ? rowIndices[rowIndices.length-1] : curIdx;
    };
    const updateSlot=(x,y)=>{
      if(!dragState)return;
      const {scope,card,perRow,shelfIdx,pid}=dragState;
      const cards=getScopeCards(scope);
      const curIdx=cards.indexOf(card);
      const nextIdx=findTargetIdx(scope,card,x,y);
      if(nextIdx===curIdx || nextIdx<0 || nextIdx>=cards.length)return;
      const nextOrder=cards.filter(c=>c!==card);
      nextOrder.splice(nextIdx,0,card);
      flipScope(scope,nextOrder,perRow,card);
      if(pid!=null && !card.hasPointerCapture?.(pid)){try{card.setPointerCapture(pid);}catch{}}
      renumberScope(scope,shelfIdx);
      dragState.moved=true;
      try{navigator.vibrate?.(6);}catch{}
    };
    const tickScroll=now=>{
      if(!dragState){autoScrollRaf=0;lastFrameTime=0;return;}
      const dt=lastFrameTime ? Math.min(40,now-lastFrameTime) : 16;
      lastFrameTime=now;
      const edge=88,vh=window.innerHeight,py=dragState.py;
      let speed=0;
      if(py<edge)speed=-((edge-py)/edge)*0.85;
      else if(py>vh-edge)speed=((py-(vh-edge))/edge)*0.85;
      if(speed){window.scrollBy(0,Math.round(speed*dt));updateSlot(dragState.px,dragState.py);}
      autoScrollRaf=requestAnimationFrame(tickScroll);
    };
    const persistWebOrder=(scope,shelfIdx,ordered,movedCard)=>{
      renumberScope(scope,shelfIdx);
      const keys=ordered.map(c=>c.dataset.entryKey).filter(Boolean);
      if(shelfIdx!==null && lastShelfOpts?.shelves?.[shelfIdx]){
        const sh=lastShelfOpts.shelves[shelfIdx];
        const existing=Array.isArray(sh.record_keys) ? sh.record_keys : [];
        const kSet=new Set(keys);
        let j=0;
        sh.record_keys=existing.map(k=>kSet.has(k) ? keys[j++] : k);
      }
      const pos=ordered.indexOf(movedCard)+1;
      const title=movedCard.dataset.displayTitle || '';
      announce(t('shelfMovedPos').replace('{title}',title).replace('{pos}',String(pos)));
      onReorderShelf(keys,{shelfIndex:shelfIdx});
    };
    const activate=(card,grid,pid,ptype,x,y)=>{
      card.classList.remove('is-hold-arming');
      const tier=card.closest('.shelf-tier');
      const scope=tier || grid;
      const rawTierIdx=tier ? tier.dataset.tierShelfIndex : '';
      const shelfIdx=rawTierIdx!=='' && Number.isInteger(Number(rawTierIdx)) ? Number(rawTierIdx) : (Number.isInteger(state.activeShelf) ? state.activeShelf : null);
      const origCards=getScopeCards(scope);
      const firstRow=scope.querySelector(':scope > .shelf-row');
      const perRow=firstRow ? Math.max(1,firstRow.querySelectorAll('.movie-card').length) : Math.max(1,origCards.length);

      grid.querySelectorAll('.movie-card.is-shelf-open').forEach(c=>c.classList.remove('is-shelf-open'));
      if(document.activeElement instanceof HTMLElement && grid.contains(document.activeElement))document.activeElement.blur();

      grid.classList.add('is-reordering-shelf');
      document.body.classList.add('is-shelf-dragging');

      const spine=card.querySelector('.shelf-spine-face') || card;
      const r=spine.getBoundingClientRect();
      const gw=Math.max(48,Math.round(r.width || (window.innerWidth<=720?52:64)));
      const gh=Math.max(180,Math.round(r.height || 288));
      const ghost=document.createElement('div');
      ghost.className='shelf-drag-ghost';
      ghost.setAttribute('aria-hidden','true');
      ghost.append(spine.cloneNode(true));
      ghost.style.setProperty('--drag-w',gw+'px');
      ghost.style.setProperty('--drag-h',gh+'px');
      document.body.append(ghost);

      const ox=Math.round(gw/2);
      const rawOy=y-r.top;
      const oy=(rawOy>=16 && rawOy<=gh-16) ? Math.round(rawOy) : Math.round(gh/2);
      dragState={pid,ptype,card,grid,scope,shelfIdx,perRow,origCards,ghost,ox,oy,px:x,py:y,lastX:x,tilt:0,moved:false,ghostRaf:0};
      try{window.getSelection?.()?.removeAllRanges?.();}catch{}
      card.classList.add('is-shelf-drag-source');
      if(pid!=null){try{card.setPointerCapture(pid);}catch{}}
      renderGhost();
      if(!reduceMotion){
        ghost.animate(
          [{transform:`translate3d(${r.left.toFixed(1)}px, ${r.top.toFixed(1)}px, 0) scale(1)`},{transform:`translate3d(${(x-ox).toFixed(1)}px, ${(y-oy).toFixed(1)}px, 0) scale(1.06)`}],
          {duration:160,easing:SPRING_EASE}
        );
      }
      try{navigator.vibrate?.(18);}catch{}
      suppressClickUntil=Date.now()+800;
      stopScroll();autoScrollRaf=requestAnimationFrame(tickScroll);
    };
    const finishDrag=commit=>{
      clearTimeout(holdTimer);holdTimer=0;stopScroll();
      if(!dragState)return;
      const st=dragState;dragState=null;
      if(st.ghostRaf)cancelAnimationFrame(st.ghostRaf);
      const releaseRect=st.ghost?.getBoundingClientRect();
      const tiltAtRelease=st.tilt || 0;
      if(!commit && st.moved){
        flipScope(st.scope,st.origCards,st.perRow,st.card);
        renumberScope(st.scope,st.shelfIdx);
      }
      st.card.classList.remove('is-shelf-drag-source');
      st.grid.classList.remove('is-reordering-shelf');
      document.body.classList.remove('is-shelf-dragging');
      st.ghost?.remove();
      if(st.pid!=null){try{if(st.card.hasPointerCapture?.(st.pid))st.card.releasePointerCapture(st.pid);}catch{}}
      suppressClickUntil=Date.now()+420;
      const finalRect=st.card.getBoundingClientRect();
      if(!reduceMotion && releaseRect && finalRect.width>0){
        const dx=releaseRect.left-finalRect.left,dy=releaseRect.top-finalRect.top;
        if(Math.abs(dx)>0.5 || Math.abs(dy)>0.5){
          st.card.getAnimations?.().forEach(a=>a.cancel());
          st.card.animate(
            [{transform:`translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) rotate(${tiltAtRelease.toFixed(1)}deg) scale(1.06)`},{transform:'none'}],
            {duration:340,easing:SPRING_EASE}
          );
        }
      }
      if(!commit){announce(t('shelfReorderCancelled'));return;}
      if(!st.moved)return;
      st.card.classList.add('is-just-dropped');
      setTimeout(()=>st.card.classList.remove('is-just-dropped'),500);
      const finalOrder=getScopeCards(st.scope);
      if(!finalOrder.every((c,i)=>c===st.origCards[i])){
        persistWebOrder(st.scope,st.shelfIdx,finalOrder,st.card);
      }
    };
    const cancelHold=()=>{
      if(!pendingHold)return;
      clearTimeout(holdTimer);holdTimer=0;
      pendingHold.card?.classList.remove('is-hold-arming');
      pendingHold=null;
    };
    const moveActive=(x,y)=>{
      if(!dragState)return;
      const vx=x-dragState.lastX;
      dragState.lastX=x;dragState.px=x;dragState.py=y;
      dragState.tilt=dragState.tilt*0.75+Math.max(-6.5,Math.min(6.5,vx*0.38))*0.25;
      if(!dragState.ghostRaf)dragState.ghostRaf=requestAnimationFrame(renderGhost);
      updateSlot(x,y);
    };
    document.addEventListener('pointerdown',ev=>{
      if(ev.pointerType==='mouse' && ev.button!==0)return;
      if(dragState)return;
      const card=ev.target.closest('#library-grid.view-shelf .movie-card');
      if(!card)return;
      const grid=card.closest('#library-grid.view-shelf');
      if(!grid || !card.dataset.entryKey)return;
      if(ev.target.closest('button:not(.poster-open):not(.plain-title),input,select,textarea,form'))return;
      if(card.classList.contains('is-shelf-open') && !ev.target.closest('.shelf-spine-face'))return;
      cancelHold();
      const sx=ev.clientX,sy=ev.clientY,pid=ev.pointerId,ptype=ev.pointerType;
      card.classList.add('is-hold-arming');
      pendingHold={card,grid,pid,ptype,sx,sy,lx:sx,ly:sy};
      holdTimer=setTimeout(()=>{
        if(!pendingHold || pendingHold.pid!==pid || !card.isConnected)return;
        const cur=pendingHold;pendingHold=null;
        activate(cur.card,cur.grid,cur.pid,cur.ptype,cur.lx,cur.ly);
      },HOLD_MS);
    },{passive:true});
    document.addEventListener('pointermove',ev=>{
      if(pendingHold && ev.pointerId===pendingHold.pid){
        pendingHold.lx=ev.clientX;pendingHold.ly=ev.clientY;
        if(Math.hypot(ev.clientX-pendingHold.sx,ev.clientY-pendingHold.sy)>MOVE_CANCEL)cancelHold();
        return;
      }
      if(!dragState || ev.pointerId!==dragState.pid)return;
      moveActive(ev.clientX,ev.clientY);
    },{passive:true});
    document.addEventListener('touchmove',ev=>{
      if(!dragState)return;
      if(ev.cancelable)ev.preventDefault();
      const t=ev.touches?.[0];
      if(t)moveActive(t.clientX,t.clientY);
    },{passive:false});
    document.addEventListener('touchend',ev=>{
      if(pendingHold && pendingHold.ptype==='touch')cancelHold();
      if(dragState && dragState.ptype==='touch' && (!ev.touches || ev.touches.length===0))finishDrag(true);
    });
    document.addEventListener('touchcancel',()=>{
      if(pendingHold && pendingHold.ptype==='touch')cancelHold();
      if(dragState && dragState.ptype==='touch')finishDrag(false);
    });
    document.addEventListener('pointerup',ev=>{
      if(pendingHold && ev.pointerId===pendingHold.pid)cancelHold();
      if(dragState && ev.pointerId===dragState.pid)finishDrag(true);
    });
    document.addEventListener('pointercancel',ev=>{
      if(pendingHold && ev.pointerId===pendingHold.pid)cancelHold();
      if(dragState && ev.pointerId===dragState.pid && dragState.ptype!=='touch')finishDrag(false);
    });
    document.addEventListener('keydown',ev=>{
      if(ev.key==='Escape' && dragState){ev.preventDefault();ev.stopPropagation();finishDrag(false);return;}
      if(!ev.altKey || (ev.key!=='ArrowLeft' && ev.key!=='ArrowRight'))return;
      const card=document.activeElement?.closest?.('#library-grid.view-shelf .movie-card');
      if(!card)return;
      const grid=card.closest('#library-grid.view-shelf');
      if(!grid)return;
      const tier=card.closest('.shelf-tier');
      const scope=tier || grid;
      const cards=getScopeCards(scope);
      const idx=cards.indexOf(card);
      const nextIdx=idx+(ev.key==='ArrowLeft'?-1:1);
      if(idx<0 || nextIdx<0 || nextIdx>=cards.length)return;
      ev.preventDefault();
      const firstRow=scope.querySelector(':scope > .shelf-row');
      const perRow=firstRow ? Math.max(1,firstRow.querySelectorAll('.movie-card').length) : cards.length;
      const rawTierIdx=tier ? tier.dataset.tierShelfIndex : '';
      const shelfIdx=rawTierIdx!=='' && Number.isInteger(Number(rawTierIdx)) ? Number(rawTierIdx) : (Number.isInteger(state.activeShelf) ? state.activeShelf : null);
      const nextOrder=cards.filter(c=>c!==card);
      nextOrder.splice(nextIdx,0,card);
      const focusedEl=document.activeElement;
      flipScope(scope,nextOrder,perRow,null);
      card.scrollIntoView({block:'nearest',inline:'nearest'});
      if(focusedEl instanceof HTMLElement)focusedEl.focus({preventScroll:true});
      persistWebOrder(scope,shelfIdx,nextOrder,card);
    },true);
    document.addEventListener('dragstart',ev=>{if(dragState || pendingHold || ev.target?.closest?.('#library-grid.view-shelf'))ev.preventDefault();},true);
    document.addEventListener('contextmenu',ev=>{if(dragState || pendingHold)ev.preventDefault();});
    document.addEventListener('click',ev=>{
      if(Date.now()<suppressClickUntil){ev.preventDefault();ev.stopPropagation();}
    },true);
  }

  // 3. Micro-Particle Heart Burst (<canvas>)
  const pCanvas=document.getElementById('particle-canvas');
  const particles=[];
  let pRaf=0;
  function tickParticles(){
    if(!pCanvas){pRaf=0;return;}
    const ctx=pCanvas.getContext('2d');
    pCanvas.width=window.innerWidth;pCanvas.height=window.innerHeight;
    ctx.clearRect(0,0,pCanvas.width,pCanvas.height);
    for(let i=particles.length-1;i>=0;i--){
      const p=particles[i];
      p.x+=p.vx;p.y+=p.vy;p.vy+=0.14;p.life-=0.028;
      if(p.life<=0){particles.splice(i,1);continue;}
      ctx.globalAlpha=Math.max(0,p.life);
      ctx.fillStyle=p.color;
      ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,Math.PI*2);ctx.fill();
    }
    pRaf=particles.length ? requestAnimationFrame(tickParticles) : 0;
  }
  function burstHeart(origin){
    if(reduceMotion || !pCanvas || !origin)return;
    const r=origin.getBoundingClientRect();
    const cx=r.left+r.width/2,cy=r.top+r.height/2;
    const cols=['#f18799','#e5c787','#c4b1ff','#ff9eb5'];
    for(let i=0;i<14;i++){
      const a=(Math.PI*2*i)/14+(Math.random()-0.5)*0.3;
      const sp=1.8+Math.random()*3;
      particles.push({x:cx,y:cy,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp-1.2,size:2+Math.random()*2.4,color:cols[i%cols.length],life:1});
    }
    if(!pRaf)pRaf=requestAnimationFrame(tickParticles);
  }
  document.addEventListener('click',ev=>{
    const hb=ev.target.closest('[data-person-favorite]');
    if(hb && hb.getAttribute('aria-pressed')!=='true')burstHeart(hb);
  });

  // 4. Universal Ctrl+K / ⌘K Spotlight Command Center
  const dialog=document.getElementById('command-dialog');
  const input=document.getElementById('command-input');
  const body=document.getElementById('command-body');
  let cmdRows=[],cmdIdx=0,cmdTimer=0,lastRemote={q:'',items:[]};

  function setActiveCmd(idx){
    if(!cmdRows.length)return;
    cmdIdx=(idx+cmdRows.length)%cmdRows.length;
    cmdRows.forEach((r,i)=>{
      r.el.setAttribute('aria-selected',String(i===cmdIdx));
      if(i===cmdIdx)r.el.scrollIntoView({block:'nearest'});
    });
  }

  async function renderPalette(){
    if(!body)return;
    const q=(input?.value || '').trim();
    const qFold=foldTitle(q);
    const work=await store.read(state.owner);
    const active=Object.values(work.entries || {}).filter(x=>x?.data && !x.data.deleted_at);
    body.replaceChildren();
    cmdRows=[];

    const addGroup=(label,items)=>{
      if(!items.length)return;
      const h=document.createElement('div');
      h.className='cmd-group-title';h.textContent=label;
      const ul=document.createElement('ul');
      ul.className='cmd-list';ul.setAttribute('role','listbox');
      for(const item of items){
        const li=document.createElement('li');
        li.className='cmd-row';li.setAttribute('role','option');li.setAttribute('aria-selected','false');
        const main=document.createElement('div');main.className='cmd-row-main';
        if(item.thumb){
          const im=document.createElement('img');im.className='cmd-thumb';im.src=item.thumb;im.alt='';main.append(im);
        }else{
          const ic=document.createElement('span');ic.className='cmd-chip';ic.textContent=item.symbol || '✦';main.append(ic);
        }
        const tx=document.createElement('div');tx.className='cmd-text';
        const st=document.createElement('strong');st.textContent=item.title;
        const sm=document.createElement('small');sm.textContent=item.sub || '';
        tx.append(st,sm);main.append(tx);li.append(main);

        const acts=document.createElement('div');acts.className='cmd-actions';
        if(item.catalogMovieId){
          const key='tmdb:'+item.catalogMovieId;
          const existing=work.entries[key];
          if(existing && !existing.data.deleted_at){
            const b=document.createElement('span');b.className='cmd-mini is-saved';
            b.textContent='✓ '+(existing.data.status==='Watched'?t('watched'):t('saved'));
            acts.append(b);
          }else{
            const bWant=document.createElement('button');bWant.type='button';bWant.className='cmd-mini';
            bWant.textContent='+ '+t('watchlist');
            bWant.addEventListener('click',async ev=>{
              ev.stopPropagation();bWant.disabled=true;
              await store.add(state.owner,item.catalogMovieId);
              queueSync();toast(t('added'));await renderPalette();render();
            });
            const bWatched=document.createElement('button');bWatched.type='button';bWatched.className='cmd-mini';
            bWatched.textContent='✓ '+t('cmdMarkWatched');
            bWatched.addEventListener('click',async ev=>{
              ev.stopPropagation();bWatched.disabled=true;
              await store.add(state.owner,item.catalogMovieId);
              await store.edit(state.owner,'tmdb:'+item.catalogMovieId,{status:'Watched'});
              queueSync();toast(t('added'));await renderPalette();render();
            });
            acts.append(bWant,bWatched);
          }
        }else if(item.kbd){
          const kb=document.createElement('kbd');kb.textContent=item.kbd;acts.append(kb);
        }
        li.append(acts);
        const idx=cmdRows.length;
        li.addEventListener('pointermove',()=>setActiveCmd(idx));
        li.addEventListener('click',()=>{dialog.close();item.run();});
        cmdRows.push({el:li,run:item.run});
        ul.append(li);
      }
      body.append(h,ul);
    };

    if(q.length>=2){
      const metaKeys=active.slice(0,120).flatMap(x=>{const id=tmdbIdOf(x);return id?[state.lang+':'+id]:[];});
      const meta=metaKeys.length ? await store.metadataBatch(metaKeys) : {};
      const libMatches=[];
      for(const entry of active){
        const title=entryTitle(entry,meta,state.lang,{mode:state.titleMode || 'original'});
        if(title && foldTitle(title).includes(qFold)){
          const id=tmdbIdOf(entry);
          const m=id ? meta[state.lang+':'+id] : null;
          libMatches.push({
            thumb:m ? image(m.poster_path,'w185') : '',
            symbol:'◈',
            title,
            sub:[entryYear(entry,meta,state.lang),entry.data.status==='Watched'?t('watched'):t('watchlist'),entry.data.rating?'★ '+entry.data.rating:''].filter(Boolean).join(' · '),
            kbd:'↵',
            run:()=>openMovie(id,entry.key),
          });
          if(libMatches.length>=6)break;
        }
      }
      addGroup(t('cmdLibrary'),libMatches);

      if(lastRemote.q===q && lastRemote.items.length){
        addGroup(t('cmdCatalog'),lastRemote.items.map(r=>r.media_type==='person' ? ({
          thumb:image(r.profile_path,'w185'),
          symbol:'◎',
          title:r.name,
          sub:r.known_for_department || '',
          kbd:'→',
          run:()=>navigate('/person/'+r.id),
        }) : ({
          thumb:image(r.poster_path,'w185'),
          symbol:'◈',
          title:displayMovieTitle(r,'TMDB #'+r.id,{mode:state.titleMode || 'original',lang:state.lang}),
          sub:[r.release_date?.slice(0,4),r.vote_average?'★ '+Number(r.vote_average).toFixed(1):''].filter(Boolean).join(' · '),
          catalogMovieId:r.id,
          run:()=>openMovie(r.id),
        })));
      }
    }

    const curLang=normalizeLang(state.lang);
    const curMeta=LOCALE_META[curLang] || LOCALE_META.en;
    const staticCmds=[
      {group:'quick',title:t('cmdEditorialView'),sub:t('viewEditorial'),kbd:'1',run:()=>{setLibraryView('editorial');if(location.pathname!=='/library')navigate('/library');else render();}},
      {group:'quick',title:t('cmdShelfView'),sub:t('viewShelf'),kbd:'2',run:()=>{setLibraryView('shelf');if(location.pathname!=='/library')navigate('/library');else render();}},
      {group:'quick',title:t('cmdPosterView'),sub:t('viewPosters'),kbd:'3',run:()=>{setLibraryView('posters');if(location.pathname!=='/library')navigate('/library');else render();}},
      ...(curLang!=='en' && switchTitleMode ? [{group:'quick',title:t('cmdSwitchTitleMode')+' → '+(state.titleMode==='original'?curMeta.godfather:'The Godfather'),sub:`The Godfather / ${curMeta.godfather}`,kbd:'Aa',run:()=>switchTitleMode()}] : []),
      {group:'quick',title:`${t('cmdSwitchLang')} · ${curMeta.native}`,sub:SUPPORTED_LANGS.map(c=>LOCALE_META[c].short).join(' · '),kbd:curMeta.short,run:()=>openLanguageMenu ? openLanguageMenu({focusFirst:true}) : switchLanguage()},
      {group:'quick',title:t('importExternal'),sub:'.zip / .csv',kbd:'↗',run:()=>openImport()},
      {group:'nav',title:t('library'),sub:'/library',kbd:'G L',run:()=>navigate('/library')},
      {group:'nav',title:t('discover'),sub:'/discover',kbd:'G E',run:()=>navigate('/discover')},
      {group:'nav',title:t('forYou'),sub:'/recommendations',kbd:'G R',run:()=>navigate('/recommendations')},
      {group:'nav',title:t('stats'),sub:'/stats',kbd:'G S',run:()=>navigate('/stats')},
      {group:'nav',title:t('social'),sub:'/social',kbd:'G C',run:()=>navigate('/social')},
      {group:'nav',title:t('socialFeed'),sub:'/feed',kbd:'G A',run:()=>navigate('/feed')},
      {group:'nav',title:t('favoritePeople'),sub:'/people',kbd:'G P',run:()=>navigate('/people')},
    ].filter(c=>!qFold || foldTitle(c.title).includes(qFold) || foldTitle(c.sub).includes(qFold));

    addGroup(t('cmdQuick'),staticCmds.filter(c=>c.group==='quick'));
    addGroup(t('cmdNav'),staticCmds.filter(c=>c.group==='nav'));
    if(cmdRows.length)setActiveCmd(0);
  }

  function openSpotlight(){
    if(!dialog)return;
    renderPalette();
    if(!dialog.open)dialog.showModal();
    input?.focus();input?.select();
  }

  document.getElementById('open-command')?.addEventListener('click',()=>openSpotlight());
  input?.addEventListener('input',()=>{
    clearTimeout(cmdTimer);
    const q=(input.value || '').trim();
    renderPalette();
    if(q.length<2 || !navigator.onLine)return;
    cmdTimer=setTimeout(async()=>{
      try{
        const res=await api(`catalog/search/multi?query=${encodeURIComponent(q)}&language=${tmdbLang(state.lang)}&page=1`);
        const items=(res.results || []).filter(x=>(x.media_type==='movie' || x.media_type==='person') && !x.adult && Number.isSafeInteger(x.id)).slice(0,7);
        lastRemote={q,items};
        if(dialog?.open)renderPalette();
      }catch{}
    },220);
  });

  input?.addEventListener('keydown',ev=>{
    if(ev.key==='ArrowDown'){ev.preventDefault();setActiveCmd(cmdIdx+1);}
    else if(ev.key==='ArrowUp'){ev.preventDefault();setActiveCmd(cmdIdx-1);}
    else if(ev.key==='Enter' && cmdRows[cmdIdx]){ev.preventDefault();const fn=cmdRows[cmdIdx].run;dialog.close();fn();}
  });

  document.addEventListener('keydown',ev=>{
    if((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase()==='k'){
      ev.preventDefault();
      if(dialog?.open)dialog.close();
      else openSpotlight();
    }
  },true);

  // 6. Mobile Pull-to-Refresh + Accessible Single-Tap Refresh
  const ptr=document.getElementById('ptr-indicator');
  const ptrLabel=ptr?.querySelector('[data-ptr-label]');
  if(ptr){
    const THRESHOLD=66, MAX_PULL=96;
    let refreshing=false, tracking=false, pulling=false, armed=false, sx=0, sy=0;
    const copy=()=>({pull:t('ptrPull'),release:t('ptrRelease'),loading:t('ptrLoading'),done:t('ptrDone')});
    const hasScrolledParent=target=>{
      let el=target instanceof Element ? target : null;
      while(el && el!==document.body && el!==document.documentElement){
        if(el.scrollTop>0){
          const oy=getComputedStyle(el).overflowY;
          if(oy==='auto' || oy==='scroll')return true;
        }
        el=el.parentElement;
      }
      return false;
    };
    const setPtr=(pullPx,mode)=>{
      const c=Math.max(0,Math.min(MAX_PULL,pullPx));
      ptr.style.setProperty('--ptr-y',Math.round(-68+c*1.18)+'px');
      ptr.style.setProperty('--ptr-rot',Math.round((c/THRESHOLD)*210)+'deg');
      ptr.classList.toggle('is-pulling',mode==='pulling');
      ptr.classList.toggle('is-armed',mode==='armed');
      ptr.classList.toggle('is-refreshing',mode==='refreshing');
      ptr.classList.toggle('is-done',mode==='done');
    };
    const resetPtr=()=>{
      ptr.classList.remove('is-pulling','is-armed','is-refreshing','is-done');
      ptr.style.removeProperty('--ptr-y');
      ptr.style.removeProperty('--ptr-rot');
      if(ptrLabel)ptrLabel.textContent='';
    };
    const runRefresh=async()=>{
      if(refreshing)return;
      refreshing=true;
      const btns=[...document.querySelectorAll('[data-ptr-trigger]')];
      btns.forEach(b=>{b.classList.add('is-spinning');b.disabled=true;});
      const txt=copy();
      setPtr(62,'refreshing');
      if(ptrLabel)ptrLabel.textContent=txt.loading;
      try{
        if(typeof onRefresh==='function')await onRefresh();
        else{queueSync?.();await render?.();}
        setPtr(56,'done');
        if(ptrLabel)ptrLabel.textContent=txt.done;
        await new Promise(r=>setTimeout(r,420));
      }finally{
        resetPtr();
        btns.forEach(b=>{b.classList.remove('is-spinning');b.disabled=false;});
        refreshing=false;
      }
    };
    document.addEventListener('click',ev=>{
      const btn=ev.target.closest('[data-ptr-trigger]');
      if(!btn)return;
      ev.preventDefault();
      runRefresh();
    });
    document.addEventListener('touchstart',ev=>{
      if(refreshing || ev.touches.length!==1 || window.scrollY>1)return;
      if(document.querySelector('dialog[open]') || document.body.classList.contains('is-shelf-dragging'))return;
      if(ev.target.closest('input,textarea,select,[contenteditable="true"]'))return;
      if(hasScrolledParent(ev.target))return;
      tracking=true;pulling=false;armed=false;
      sx=ev.touches[0].clientX;sy=ev.touches[0].clientY;
    },{passive:true});
    document.addEventListener('touchmove',ev=>{
      if(!tracking || refreshing || ev.touches.length!==1)return;
      if(document.body.classList.contains('is-shelf-dragging') || document.querySelector('dialog[open]')){
        tracking=false;pulling=false;resetPtr();return;
      }
      const dx=ev.touches[0].clientX-sx, dy=ev.touches[0].clientY-sy;
      if(!pulling){
        if(dy<10){if(dy<-6 || Math.abs(dx)>14)tracking=false;return;}
        if(dy<=Math.abs(dx)*1.35 || window.scrollY>1){tracking=false;return;}
        pulling=true;
      }
      if(dy<=0){resetPtr();return;}
      ev.preventDefault();
      const pull=Math.min(MAX_PULL,dy*0.48);
      const nowArmed=pull>=THRESHOLD;
      if(nowArmed && !armed){try{navigator.vibrate?.(12);}catch{}}
      armed=nowArmed;
      const txt=copy();
      setPtr(pull,armed?'armed':'pulling');
      if(ptrLabel)ptrLabel.textContent=armed?txt.release:txt.pull;
    },{passive:false});
    const endPtr=()=>{
      if(!tracking)return;
      const go=pulling && armed;
      tracking=false;pulling=false;armed=false;
      if(go)runRefresh();
      else resetPtr();
    };
    document.addEventListener('touchend',endPtr,{passive:true});
    document.addEventListener('touchcancel',()=>{tracking=false;pulling=false;armed=false;if(!refreshing)resetPtr();},{passive:true});
  }

  // Native-feeling touch polish: prevent link/poster ghost dragging & mobile long-press callouts
  document.addEventListener('dragstart',ev=>{
    const el=ev.target instanceof Element ? ev.target : ev.target?.parentElement;
    if(!el)return;
    const explicit=el.closest('[draggable="true"]');
    if(explicit && !explicit.matches('a,img'))return;
    if(el.closest('a,img,.movie-card,.poster-button,.poster-open,.shelf-spine-face,.hero-poster'))ev.preventDefault();
  },true);
  document.addEventListener('contextmenu',ev=>{
    const el=ev.target instanceof Element ? ev.target : ev.target?.parentElement;
    if(!el || el.closest('input,textarea,[contenteditable="true"]'))return;
    if(window.matchMedia?.('(pointer: coarse)')?.matches && el.closest('a,img,button,summary,.movie-card,.poster-button,.poster-open,.shelf-spine-face,.hero-poster')){
      ev.preventDefault();
    }
  });

  return {openSpotlight,setAmbientSeed,primeShelfPalettes,layoutShelfRows,unwrapShelfRows};
}
