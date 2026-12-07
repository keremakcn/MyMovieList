// CSP-safe Interactive Personal Cinema Statistics Scrollytelling page for MyShelf Web v4.0.0.
import {buildWebStatsExtras,computeCinemaStats} from './stats-model.mjs';
import {computeAchievements} from './achievements-model.mjs';
import {renderAchievementsSection,toggleAchievementSound} from './achievements-ui.mjs';
import {foldTitle,libraryMetadataKeys} from './library-model.mjs';
import {formatDecadeLabel,openStatsCardDialog} from './stats-card.mjs';
import {NOIR_SILHOUETTE_SVG} from './cinema-ux.mjs';

function formatWatchTime(totalMinutes,t){
  if(!totalMinutes || totalMinutes<=0)return '—';
  const hours=Math.floor(totalMinutes/60),mins=totalMinutes%60;
  if(hours>=48){
    const days=(hours/24).toFixed(1).replace(/\.0$/,'');
    return `${hours.toLocaleString()} ${t('statsHours')} · ${days} ${t('statsDays')}`;
  }
  return mins ? `${hours} ${t('statsHours')} ${mins} ${t('statsMinutesShort')}` : `${hours} ${t('statsHours')}`;
}

function renderMonthlyWave(wave,monthlyItems,{e,t,year}){
  const hasData=wave && wave.hasData;
  const gridLines=(wave.gridLines || []).map(gy=>`<line class="wave-grid-line" x1="18" y1="${gy}" x2="542" y2="${gy}"></line>`).join('');
  const nodes=(wave.points || []).map((pt,idx)=>{
    const mName=monthlyItems[idx]?.label || String(pt.month);
    if(pt.count>0){
      return `<g class="wave-node-group is-drillable" tabindex="0" role="button" data-drill-group="by_month" data-drill-key="${pt.month}" data-drill-title="${e(mName+' '+year)}" aria-label="${e(mName+' '+year+' · '+pt.count+' '+t('filmCount'))}">`+
        `<title>${e(mName+' '+year+' · '+pt.count+' '+t('filmCount'))}</title>`+
        `<circle class="wave-node-hit" cx="${pt.x}" cy="${pt.y}" r="14"></circle>`+
        `<circle class="wave-node-halo ${pt.isPeak?'is-peak':''}" cx="${pt.x}" cy="${pt.y}" r="7.5"></circle>`+
        `<circle class="wave-node-core ${pt.isPeak?'is-peak':''}" cx="${pt.x}" cy="${pt.y}" r="4"></circle>`+
        `<text class="wave-node-count" x="${pt.x}" y="${pt.y-11}" text-anchor="middle">${pt.count}</text>`+
      `</g>`;
    }
    return `<circle class="wave-node-idle" cx="${pt.x}" cy="${pt.y}" r="2.2"></circle>`;
  }).join('');

  const monthButtons=monthlyItems.map(item=>{
    const mName=item.label || String(item.month);
    const active=item.count>0;
    const peak=active && item.share>=1;
    return `<button type="button" class="stats-wave-month-btn ${active?'has-films':''} ${peak?'is-peak':''}" ${active?`data-drill-group="by_month" data-drill-key="${item.month}" data-drill-title="${e(mName+' '+year)}"`:'disabled'}>`+
      `<span>${e(mName)}</span><small>${item.count}</small>`+
    `</button>`;
  }).join('');

  return `<div class="stats-wave-wrap">`+
    `<svg class="stats-wave-svg" viewBox="0 0 ${wave.width} ${wave.height}" role="img" aria-label="${e(year+' '+t('statsMonthlyTitle'))}">`+
      `<defs>`+
        `<linearGradient id="web-wave-area" x1="0%" y1="0%" x2="0%" y2="100%">`+
          `<stop offset="0%" stop-color="#e5c787" stop-opacity="0.46"></stop>`+
          `<stop offset="52%" stop-color="#c4b1ff" stop-opacity="0.20"></stop>`+
          `<stop offset="100%" stop-color="#c4b1ff" stop-opacity="0.01"></stop>`+
        `</linearGradient>`+
        `<linearGradient id="web-wave-line" x1="0%" y1="0%" x2="100%" y2="0%">`+
          `<stop offset="0%" stop-color="#c4b1ff"></stop>`+
          `<stop offset="50%" stop-color="#e5c787"></stop>`+
          `<stop offset="100%" stop-color="#c4b1ff"></stop>`+
        `</linearGradient>`+
      `</defs>`+
      gridLines+
      `<line class="wave-baseline" x1="18" y1="${wave.baseline}" x2="542" y2="${wave.baseline}"></line>`+
      (hasData ? `<path class="wave-area" d="${wave.areaPath}" fill="url(#web-wave-area)"></path><path class="wave-line" d="${wave.linePath}" fill="none" stroke="url(#web-wave-line)"></path>` : '')+
      nodes+
    `</svg>`+
    `<div class="stats-wave-months" role="list">${monthButtons}</div>`+
  `</div>`;
}

function renderWeekdayEqualizer(weekdayItems,{e,t}){
  return `<div class="stats-eq-grid" role="list" aria-label="${e(t('statsWeekdaysTitle'))}">`+
    weekdayItems.map(item=>{
      const weekend=item.day>=4;
      const active=item.count>0;
      const eqH=active ? Math.max(8,Math.round(item.share*108)) : 0;
      const eqY=112-eqH;
      const capY=eqH>=12 ? eqY+6 : eqY+eqH/2;
      return `<button type="button" class="stats-eq-col ${weekend?'is-weekend':''} ${active?'has-films is-drillable':''}" role="listitem" ${active?`data-drill-group="by_weekday" data-drill-key="${item.day}" data-drill-title="${e(item.label+' · '+t('statsWeekdaysTitle'))}"`:'disabled'}>`+
        `<span class="stats-eq-count">${item.count}</span>`+
        `<svg class="stats-eq-svg" viewBox="0 0 28 116" preserveAspectRatio="none" aria-hidden="true">`+
          `<defs>`+
            `<linearGradient id="weq-lav-${item.day}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#e4d8ff"></stop><stop offset="100%" stop-color="#7c68b8" stop-opacity="0.55"></stop></linearGradient>`+
            `<linearGradient id="weq-gold-${item.day}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#fae2a8"></stop><stop offset="100%" stop-color="#c49440" stop-opacity="0.62"></stop></linearGradient>`+
          `</defs>`+
          `<rect class="stats-eq-track" x="4" y="4" width="20" height="108" rx="10"></rect>`+
          (eqH>0 ? `<rect class="stats-eq-fill" x="4" y="${eqY}" width="20" height="${eqH}" rx="10" fill="url(#${weekend?'weq-gold-':'weq-lav-'}${item.day})"></rect><circle class="stats-eq-cap ${weekend?'is-gold':''}" cx="14" cy="${capY}" r="3"></circle>` : '')+
        `</svg>`+
        `<span class="stats-eq-label">${e(item.label)}</span>`+
      `</button>`;
    }).join('')+
  `</div>`;
}

function renderGenreRadar(radar,{e,t}){
  if(!radar || !radar.hasData)return '';
  return `<div class="genre-constellation-wrap"><svg class="genre-radar-svg" viewBox="-72 -18 404 256" role="img" aria-label="${e(t('statsConstellationTitle'))}">`+
    `<defs>`+
      `<radialGradient id="web-radar-nebula" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#c4b1ff" stop-opacity="0.24"></stop><stop offset="55%" stop-color="#e5c787" stop-opacity="0.08"></stop><stop offset="100%" stop-color="#0d0e1a" stop-opacity="0"></stop></radialGradient>`+
      `<linearGradient id="web-radar-fill" x1="15%" y1="5%" x2="85%" y2="95%"><stop offset="0%" stop-color="#f3d99c" stop-opacity="0.54"></stop><stop offset="52%" stop-color="#c4b1ff" stop-opacity="0.34"></stop><stop offset="100%" stop-color="#7fa8ff" stop-opacity="0.26"></stop></linearGradient>`+
      `<linearGradient id="web-radar-stroke" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#fae4ac"></stop><stop offset="55%" stop-color="#c4b1ff"></stop><stop offset="100%" stop-color="#e5c787"></stop></linearGradient>`+
    `</defs>`+
    `<circle cx="130" cy="110" r="82" fill="url(#web-radar-nebula)"></circle>`+
    radar.rings.map((pts,i)=>`<polygon class="radar-ring ${i===radar.rings.length-1?'is-outer':''}" points="${pts}" fill="none"></polygon>`).join('')+
    radar.axes.map(ax=>`<line class="radar-axis" x1="130" y1="110" x2="${ax.x2}" y2="${ax.y2}"></line>`).join('')+
    `<polygon class="radar-polygon" points="${radar.polygon}" fill="url(#web-radar-fill)" stroke="url(#web-radar-stroke)"></polygon>`+
    radar.axes.map(ax=>{
      const drill=ax.count>0 ? `tabindex="0" role="button" data-drill-group="by_genre" data-drill-key="${e(ax.name)}" data-drill-title="${e(ax.name)}"` : '';
      return `<g class="radar-vertex ${ax.count>0?'is-drillable':''}" ${drill}>`+
        `<title>${e(ax.name)}: ${ax.count}</title>`+
        `<circle class="radar-star-halo" cx="${ax.dotX}" cy="${ax.dotY}" r="8"></circle>`+
        `<circle class="radar-star-node" cx="${ax.dotX}" cy="${ax.dotY}" r="4"></circle>`+
        `<text class="radar-label" x="${ax.lx}" y="${ax.ly}" text-anchor="${ax.anchor}" dominant-baseline="middle">${e(ax.name)}</text>`+
      `</g>`;
    }).join('')+
  `</svg></div>`;
}

function renderGenreBars(genres,{e,t,emptyText}){
  if(!genres.length)return `<p class="stats-empty-note">${emptyText}</p>`;
  return `<div class="stats-hbar-list">${genres.map(g=>{
    const w=g.count>0 ? Math.max(4,Math.round((g.share || 0)*100)) : 0;
    return `<button type="button" class="stats-hbar-btn is-drillable" data-drill-group="by_genre" data-drill-key="${e(g.name)}" data-drill-title="${e(g.name)}">`+
      `<div class="stats-hbar-head"><strong>${e(g.name)}</strong><span class="stats-hbar-meta">${g.count} ${t('filmCount')}${g.avgRating!==null ? ` · <span class="gold-text">★ ${g.avgRating}</span>` : ''}</span></div>`+
      `<svg class="stats-hbar-svg" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><rect class="svg-track" x="0" y="0" width="100" height="8" rx="4"/>${w>0 ? `<rect class="svg-bar-accent" x="0" y="0" width="${w}" height="8" rx="4"/>` : ''}</svg>`+
    `</button>`;
  }).join('')}</div>`;
}

function renderRatingLadder(ladder,{e,t}){
  return `<div class="stats-rating-ladder" role="list" aria-label="${e(t('statsRatingsTitle'))}">`+
    ladder.map(item=>{
      const tier=item.rating>=8 ? 'is-gold-tier' : (item.rating>=5 ? 'is-mid-tier' : 'is-low-tier');
      const barCls=item.rating>=8 ? 'svg-bar-gold' : (item.rating<=4 ? 'svg-bar-rose' : 'svg-bar-accent');
      const active=item.count>0;
      return `<button type="button" class="rating-ladder-row ${tier} ${active?'has-films is-drillable':''}" role="listitem" ${active?`data-drill-group="by_rating" data-drill-key="${item.rating}" data-drill-title="★ ${item.rating}/10"`:'disabled'}>`+
        `<span class="rating-ladder-score">★ ${item.rating}</span>`+
        `<svg class="rating-ladder-svg" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true"><rect class="svg-track" x="0" y="1" width="100" height="10" rx="5"/>${item.barWidth>0 ? `<rect class="${barCls}" x="0" y="1" width="${item.barWidth}" height="10" rx="5"/>` : ''}</svg>`+
        `<span class="rating-ladder-count">${item.count}</span>`+
        `<span class="rating-ladder-pct">${item.sharePct}%</span>`+
      `</button>`;
    }).join('')+
  `</div>`;
}

function renderDecadeFilmstrip(decadeItems,decadePosters,{e,t,image,emptyText}){
  if(!decadeItems.length)return `<p class="stats-empty-note">${emptyText}</p>`;
  return `<div class="stats-hbar-list filmstrip-decade-list">${decadeItems.map(item=>{
    const w=item.count>0 ? Math.max(4,Math.round((item.share || 0)*100)) : 0;
    const posters=(decadePosters[item.decade] || []).map(p=>image(p.poster_path,'w185')).filter(Boolean);
    return `<button type="button" class="filmstrip-decade-btn is-drillable" data-drill-group="by_decade" data-drill-key="${e(item.decade)}" data-drill-title="${e(item.label)}">`+
      `<div class="filmstrip-decade-main">`+
        `<div class="stats-hbar-head"><strong>${e(item.label)}</strong><span class="stats-hbar-meta">${item.count} ${t('filmCount')}</span></div>`+
        `<svg class="stats-hbar-svg" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><rect class="svg-track" x="0" y="0" width="100" height="8" rx="4"/>${w>0 ? `<rect class="svg-bar-gold" x="0" y="0" width="${w}" height="8" rx="4"/>` : ''}</svg>`+
      `</div>`+
      (posters.length ? `<div class="filmstrip-posters" aria-hidden="true">${posters.map(src=>`<img src="${src}" alt="" loading="lazy">`).join('')}</div>` : '')+
    `</button>`;
  }).join('')}</div>`;
}

function renderRuntimeCards(runtimeItems,{e,t}){
  return `<div class="runtime-cards-grid">${runtimeItems.map(b=>{
    const w=b.count>0 ? Math.max(6,Math.round((b.share || 0)*100)) : 0;
    const epic=b.key==='epic';
    const active=b.count>0;
    return `<button type="button" class="runtime-card ${epic?'is-epic':''} ${active?'has-films is-drillable':''}" ${active?`data-drill-group="by_runtime" data-drill-key="${b.key}" data-drill-title="${e(b.label)}"`:'disabled'}>`+
      `<span class="runtime-card-label">${e(b.label)}</span>`+
      `<strong class="runtime-card-count">${b.count}</strong>`+
      `<span class="runtime-card-sub">${b.count} ${e(t('filmCount'))}</span>`+
      `<svg class="stats-hbar-svg" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="svg-track" x="0" y="0" width="100" height="6" rx="3"/>${w>0 ? `<rect class="${epic?'svg-bar-gold':'svg-bar-accent'}" x="0" y="0" width="${w}" height="6" rx="3"/>` : ''}</svg>`+
    `</button>`;
  }).join('')}</div>`;
}

function renderWatchHeatmap(heatmap,heatmapTitles,months,weekdaysShort,{e,t,year,isSample=false,dismissedDates=new Set()}){
  if(!heatmap)return '';
  const visibleBulk=(!isSample && Array.isArray(heatmap.bulkDays))
    ? heatmap.bulkDays.filter(b=>!dismissedDates.has(b.date)).slice(0,3)
    : [];
  const undatedNote=(heatmap.undatedWatched>0)
    ? `<p class="heatmap-archive-note"><span aria-hidden="true">🗂</span> ${e(t('statsHeatmapUndatedNote').replace('{dated}',String(heatmap.datedWatched || 0)).replace('{undated}',String(heatmap.undatedWatched)))}</p>`
    : '';
  const bulkGuard=visibleBulk.length
    ? `<div class="heatmap-bulk-guard-list" role="region" aria-label="${e(t('bulkDayGuardTitle'))}">${visibleBulk.map(b=>{
        const hrs=b.minutes>0 ? Math.max(1,Math.round(b.minutes/60)) : 0;
        const desc=hrs>0
          ? t('bulkDayGuardDescHours').replace('{date}',b.date).replace('{count}',String(b.count)).replace('{hours}',String(hrs))
          : t('bulkDayGuardDesc').replace('{date}',b.date).replace('{count}',String(b.count));
        return `<div class="heatmap-bulk-guard">`+
          `<div class="heatmap-bulk-guard-copy"><strong>✦ ${e(t('bulkDayGuardTitle'))}</strong><p>${e(desc)}</p></div>`+
          `<div class="heatmap-bulk-guard-actions">`+
            `<button type="button" class="button small" data-bulk-clear-date="${e(b.date)}">${e(t('bulkDayClearBtn'))}</button>`+
            `<button type="button" class="quiet" data-bulk-dismiss-date="${e(b.date)}">${e(t('bulkDayDismissBtn'))}</button>`+
          `</div>`+
        `</div>`;
      }).join('')}</div>`
    : '';
  return `<section class="stats-panel stats-full-panel">`+
    `<div class="stats-panel-head"><div><h2>${year} · ${e(t('statsHeatmapTitle'))}</h2></div><span class="stats-privacy-pill">${heatmap.activeDays} ${e(t('statsHeatmapActive'))}</span></div>`+
    `<div class="heatmap-scroll"><svg class="watch-heatmap-svg" viewBox="0 0 ${heatmap.width} ${heatmap.height}" role="img" aria-label="${year} ${e(t('statsHeatmapTitle'))}">`+
      heatmap.monthMarkers.map(m=>`<text class="heatmap-month-label" x="${m.x}" y="12">${e(months[m.month-1] || '')}</text>`).join('')+
      `<text class="heatmap-day-label" x="2" y="26">${e(weekdaysShort[0] || 'Mon')}</text>`+
      `<text class="heatmap-day-label" x="2" y="52">${e(weekdaysShort[2] || 'Wed')}</text>`+
      `<text class="heatmap-day-label" x="2" y="78">${e(weekdaysShort[4] || 'Fri')}</text>`+
      heatmap.cells.map(c=>{
        const titles=heatmapTitles[c.date] || '';
        const drill=c.count>0 ? `tabindex="0" role="button" data-drill-group="by_date" data-drill-key="${c.date}" data-drill-title="${c.date}" data-heatmap-titles="${e(titles)}"` : '';
        return `<rect class="heatmap-cell heatmap-lvl-${c.level} ${c.count>0?'is-drillable':''} ${c.isBulk?'is-bulk-day':''}" x="${c.x}" y="${c.y}" width="10" height="10" rx="2.5" ${drill}><title>${c.date} · ${e(titles || `${c.count} ${t('filmCount')}`)}</title></rect>`;
      }).join('')+
    `</svg></div>`+
    `<div class="heatmap-footer">`+
      `<div id="heatmap-live-preview" class="heatmap-live-preview" aria-live="polite"><span class="heatmap-preview-dot" aria-hidden="true"></span><span class="heatmap-preview-text">${e(t('statsHeatmapHint'))}</span></div>`+
      `<div class="heatmap-legend" aria-hidden="true"><span>${e(t('statsQuiet'))}</span><i class="heatmap-swatch heatmap-lvl-0"></i><i class="heatmap-swatch heatmap-lvl-1"></i><i class="heatmap-swatch heatmap-lvl-2"></i><i class="heatmap-swatch heatmap-lvl-3"></i><i class="heatmap-swatch heatmap-lvl-4"></i><span>${e(t('statsMarathon'))}</span></div>`+
    `</div>`+
    undatedNote+
    bulkGuard+
  `</section>`;
}

function renderPeopleList(people,{e,t,image,emptyText}){
  if(!people.length)return `<p class="stats-empty-note">${emptyText}</p>`;
  return `<div class="stats-people-grid">${people.map((p,idx)=>{
    const photo=image(p.profile_path,'w185');
    const pip=idx<3 ? `<i class="podium-rank-pip">#${idx+1}</i>` : '';
    const avatar=`<div class="stats-person-avatar ${photo?'has-photo':''}">${photo ? `<img src="${photo}" alt="${e(p.name)}" loading="lazy">` : `<span class="noir-thumb">${NOIR_SILHOUETTE_SVG}</span>`}${pip}</div>`;
    const meta=`${p.count} ${t('filmCount')}${p.avgRating!==null ? ` · ★ ${p.avgRating}` : ''}`;
    const rankCls=idx<3 ? `podium-rank-${idx+1}` : '';
    const inner=`${avatar}<div class="stats-person-info"><strong>${e(p.name)}</strong><span>${e(meta)}</span></div>${p.id?'<span class="stats-person-arrow" aria-hidden="true">→</span>':''}`;
    return p.id ? `<a class="stats-person-card ${rankCls}" href="/person/${p.id}" data-route>${inner}</a>` : `<div class="stats-person-card ${rankCls}">${inner}</div>`;
  }).join('')}</div>`;
}

function renderStudiosList(studios,studioVisuals,{e,t,image,emptyText}){
  if(!studios.length)return `<p class="stats-empty-note">${emptyText}</p>`;
  return `<div class="stats-people-grid stats-studios-grid">${studios.map(s=>{
    const sKey=s.id ? 'id:'+s.id : 'name:'+foldTitle(s.name);
    const vis=studioVisuals[sKey] || {};
    const logo=image(vis.logo_path || s.logo_path,'w185');
    const posters=(vis.posters || []).map(p=>image(p.poster_path,'w185')).filter(Boolean);
    const emblem=`<div class="stats-studio-emblem ${logo?'has-logo':''}">${logo ? `<img src="${logo}" alt="${e(s.name)}" loading="lazy">` : `<span>${e(vis.monogram || s.name?.[0] || '◈')}</span>`}</div>`;
    const meta=`${s.count} ${t('filmCount')}${s.avgRating!==null ? ` · ★ ${s.avgRating}` : ''}`;
    return `<div class="stats-person-card stats-studio-card">${emblem}<div class="stats-person-info"><strong>${e(s.name)}</strong><span>${e(meta)}</span></div>${posters.length?`<div class="stats-studio-posters" aria-hidden="true">${posters.map(src=>`<img src="${src}" alt="" loading="lazy">`).join('')}</div>`:''}</div>`;
  }).join('')}</div>`;
}

export function createStatsPage({state,store,t,e,image,toast,queueSync,openMovie,setPageBackdrop,pickLivingBackdrop,resolveLibraryWorkspace,mergeSampleMeta,catalog,loadCustomShelves,loadShowcaseBadges,toggleShowcaseBadge,loadSocialBadgeStats}){
  let selectedYear='all';
  let activeAchFilter='all';
  let lastStats=null;
  let lastExtras=null;
  let lastAchievements=null;
  let lastPinnedIds=[];
  let lastIsSample=false;

  function loadDismissedBulkDates(owner){
    try{
      const raw=localStorage.getItem('mml_bulk_dismissed_'+owner);
      const arr=raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.filter(x=>typeof x==='string') : []);
    }catch{return new Set();}
  }
  function saveDismissedBulkDate(owner,dateStr){
    try{
      const set=loadDismissedBulkDates(owner);
      set.add(dateStr);
      localStorage.setItem('mml_bulk_dismissed_'+owner,JSON.stringify([...set].slice(-40)));
    }catch{}
  }
  async function clearDateFromHeatmap(dateStr){
    if(!dateStr || lastIsSample)return 0;
    const owner=state.owner;
    const work=await store.read(owner);
    const matching=Object.values(work.entries || {}).filter(x=>x?.data && !x.data.deleted_at && x.data.status==='Watched' && x.data.watched_date===dateStr);
    if(!matching.length)return 0;
    for(const item of matching){
      await store.edit(owner,item.key,{watched_date:null});
    }
    queueSync?.();
    toast(t('bulkDayClearedToast').replace('{count}',String(matching.length)));
    await statsPage(state.view);
    return matching.length;
  }

  async function computeCurrentStats(){
    const owner=state.owner;
    const realWork=await store.read(owner);
    const resolved=resolveLibraryWorkspace ? resolveLibraryWorkspace(realWork) : {work:realWork,isSample:false};
    const {work,isSample}=resolved;
    const active=Object.values(work.entries || {}).filter(x=>x?.data && !x.data.deleted_at);
    const keys=libraryMetadataKeys(active,state.lang);
    const rawMeta=keys.length ? await store.metadataBatch(keys) : {};
    const meta=isSample && mergeSampleMeta ? mergeSampleMeta(rawMeta,state.lang) : rawMeta;
    const stats=computeCinemaStats(active,meta,{
      lang:state.lang,
      year:selectedYear==='all' ? undefined : selectedYear,
      scope:selectedYear==='all' ? 'all' : 'year',
      titleMode:state.titleMode || 'original',
    });
    const extras=buildWebStatsExtras(active,meta,stats,{lang:state.lang,titleMode:state.titleMode || 'original'});
    let customShelvesCount=0;
    if(!isSample && loadCustomShelves){
      try{
        const sh=await loadCustomShelves(owner);
        customShelvesCount=Array.isArray(sh) ? sh.length : 0;
      }catch{}
    }
    let socialStats=null;
    if(!isSample && loadSocialBadgeStats){
      try{
        socialStats=await loadSocialBadgeStats(owner);
      }catch{}
    }
    const achievements=computeAchievements(active,meta,selectedYear==='all' ? stats : null,{
      lang:state.lang,
      customShelvesCount,
      socialStats,
    });
    let pinnedIds=[];
    if(!isSample && loadShowcaseBadges){
      try{
        pinnedIds=await loadShowcaseBadges(owner);
      }catch{}
    }
    return {owner,isSample,active,meta,stats,extras,achievements,pinnedIds};
  }

  async function hydrateStatsSample(active,view){
    if(!catalog || !navigator.onLine)return;
    const targets=active.filter(x=>x.key.startsWith('tmdb:')).slice(0,16);
    if(!targets.length)return;
    const cached=await store.metadataBatch(targets.map(entry=>state.lang+':'+Number(entry.key.split(':')[1])));
    const missing=targets.filter(entry=>!cached[state.lang+':'+Number(entry.key.split(':')[1])]?.credits);
    if(!missing.length)return;
    let updated=false;
    for(let i=0;i<missing.length;i+=4){
      if(!navigator.onLine || view!==state.view || location.pathname!=='/stats')return;
      const chunk=missing.slice(i,i+4);
      const results=await Promise.allSettled(chunk.map(entry=>catalog(Number(entry.key.split(':')[1]))));
      if(results.some(r=>r.status==='fulfilled'))updated=true;
      if(results.every(r=>r.status==='rejected'))break;
    }
    if(updated && view===state.view && location.pathname==='/stats'){
      await statsPage(view,{skipHydrate:true});
    }
  }

  function openDrilldown(group,key,heading){
    const dlg=document.getElementById('stats-drilldown-dialog');
    const titleEl=document.getElementById('stats-drilldown-title');
    const subEl=document.getElementById('stats-drilldown-subtitle');
    const eyEl=document.getElementById('stats-drilldown-eyebrow');
    const gridEl=document.getElementById('stats-drilldown-grid');
    if(!dlg || !gridEl || !lastExtras?.drilldown)return;
    const bucket=lastExtras.drilldown[group];
    const films=(bucket && Array.isArray(bucket[key])) ? bucket[key] : [];
    if(eyEl)eyEl.textContent=t('statsInspectorEyebrow');
    if(titleEl)titleEl.textContent=heading || String(key || '');
    if(subEl)subEl.textContent=`${films.length} ${t('filmCount')}`;
    const headerBox=dlg.querySelector('.stats-drilldown-header > div');
    dlg.querySelector('.drilldown-clear-date-btn')?.remove();
    if(headerBox && group==='by_date' && !lastIsSample && films.length>=2){
      const clearBtn=document.createElement('button');
      clearBtn.type='button';
      clearBtn.className='quiet drilldown-clear-date-btn';
      clearBtn.textContent='🗂 '+t('bulkDayClearBtn');
      clearBtn.addEventListener('click',async()=>{
        clearBtn.disabled=true;
        dlg.close();
        await clearDateFromHeatmap(String(key || ''));
      });
      headerBox.append(clearBtn);
    }
    gridEl.replaceChildren();
    if(!films.length){
      const p=document.createElement('p');
      p.className='stats-empty-note';
      p.textContent=t('statsNoSelection');
      gridEl.append(p);
    }else{
      const frag=document.createDocumentFragment();
      for(const f of films){
        const btn=document.createElement('button');
        btn.type='button';
        btn.className='drilldown-film-card';
        btn.addEventListener('click',()=>{
          dlg.close();
          openMovie(f.tmdbId,f.key);
        });
        const posterWrap=document.createElement('div');
        posterWrap.className='drilldown-film-poster';
        const src=image(f.poster_path,'w342');
        if(src){
          const img=document.createElement('img');
          img.src=src;img.alt=f.title || '';img.loading='lazy';
          posterWrap.append(img);
        }else{
          const ph=document.createElement('span');
          ph.className='poster-fallback';ph.textContent=f.title || '◈';
          posterWrap.append(ph);
        }
        if(f.favorite){
          const h=document.createElement('span');
          h.className='favorite-pill';h.setAttribute('aria-hidden','true');h.textContent='♥';
          posterWrap.append(h);
        }
        if(f.rating!==null && f.rating!==undefined){
          const r=document.createElement('span');
          r.className='drilldown-rating-pill';r.textContent=`★ ${f.rating}/10`;
          posterWrap.append(r);
        }
        const h3=document.createElement('h3');h3.textContent=f.title || '';
        const metaP=document.createElement('p');
        const parts=[];
        if(f.year)parts.push(String(f.year));
        if(f.runtime)parts.push(`${f.runtime} ${t('minutes')}`);
        if((group==='by_date' || group==='by_month' || group==='by_weekday') && f.watched_date)parts.push(f.watched_date);
        metaP.textContent=parts.join(' · ');
        btn.append(posterWrap,h3,metaP);
        frag.append(btn);
      }
      gridEl.append(frag);
    }
    if(!dlg.open)dlg.showModal();
  }

  function wireHeatmapPreview(){
    const preview=document.getElementById('heatmap-live-preview');
    if(!preview)return;
    const textEl=preview.querySelector('.heatmap-preview-text');
    const fallbackText=textEl ? textEl.textContent : '';
    const show=cell=>{
      if(!textEl)return;
      const d=cell.getAttribute('data-drill-key') || '';
      const titles=cell.getAttribute('data-heatmap-titles') || '';
      textEl.textContent=titles ? `${d} · ${titles}` : d;
      preview.classList.add('is-active');
    };
    const reset=()=>{
      if(!textEl)return;
      textEl.textContent=fallbackText;
      preview.classList.remove('is-active');
    };
    document.querySelectorAll('.heatmap-cell[data-drill-key]').forEach(cell=>{
      cell.addEventListener('mouseenter',()=>show(cell));
      cell.addEventListener('focus',()=>show(cell));
      cell.addEventListener('mouseleave',reset);
      cell.addEventListener('blur',reset);
    });
  }

  async function statsPage(view,{skipHydrate=false}={}){
    const {owner,isSample,active,meta,stats,extras,achievements,pinnedIds}=await computeCurrentStats();
    if(view!==state.view || owner!==state.owner)return;
    lastStats=stats;
    lastExtras=extras;
    lastAchievements=achievements;
    lastPinnedIds=pinnedIds;
    lastIsSample=isSample;
    const dismissedBulk=loadDismissedBulkDates(owner);
    const isAllScope=selectedYear==='all';
    if(!isAllScope)selectedYear=stats.year;

    const living=pickLivingBackdrop ? pickLivingBackdrop(active,meta,state.lang) : null;
    if(setPageBackdrop)setPageBackdrop(living?.url || null,{ambient:true});

    const {totals,overview,records}=stats;
    const libraryTotal=stats.libraryTotal ?? totals.total;
    const main=document.querySelector('#main');

    if(libraryTotal===0){
      main.innerHTML=`<div class="page-head"><div class="eyebrow"><span class="dot"></span>${t('statsEyebrow')}</div><h1>${t('statsTitle')}</h1><p>${t('statsIntro')}</p></div>`+
        `<div class="empty"><h2>${t('statsEmptyTitle')}</h2><p>${t('statsEmptyP')}</p><div class="actions center-actions"><a class="button" href="/discover" data-route>${t('browse')} →</a><button class="button secondary" data-action="external-import">${t('importExternal')}</button>${state.owner==='guest'?`<button type="button" class="quiet accent-link" data-action="preview-sample">✦ ${t('previewSampleStatsLink')}</button>`:''}</div></div><div class="section"></div>`;
      return;
    }

    const yearSwitcher=
      `<nav class="stats-year-switcher" aria-label="${e(t('statsSelectYear'))}">`+
        `<button type="button" class="stats-year-pill ${isAllScope?'is-active':''}" data-stats-year="all" aria-pressed="${isAllScope}">${e(t('statsAllTime'))}</button>`+
        stats.availableYears.slice(0,6).map(y=>`<button type="button" class="stats-year-pill ${!isAllScope && y===stats.year?'is-active':''}" data-stats-year="${y}" aria-pressed="${!isAllScope && y===stats.year}">${y}</button>`).join('')+
      `</nav>`;

    if(!isAllScope && totals.total===0){
      main.innerHTML=
        `<div class="page-head ${isSample?'library-hero-glass is-sample-hero':''}"><div class="eyebrow">${isSample ? `<span class="sample-pill-badge">✦ ${e(t('sampleStatsBadge'))}</span>` : `<span class="dot"></span>${t('statsEyebrow')}`}</div><div class="stats-title-row"><div><h1>${isSample ? t('sampleStatsTitle') : t('statsTitle')}</h1><p>${isSample ? t('sampleStatsP') : t('statsIntro')}</p></div>${yearSwitcher}</div><div class="stats-head-actions"><a class="text-link" href="/library" data-route>← ${isSample ? t('sampleLibraryBadge') : t('library')}</a></div></div>`+
        `<div class="empty"><h2>${e(t('statsEmptyYearTitle').replace('{year}',String(stats.year)))}</h2><p>${e(t('statsEmptyYearP').replace('{year}',String(stats.year)))}</p><div class="actions center-actions"><button type="button" class="button" data-stats-year="all">← ${e(t('statsBackToAll'))}</button></div></div><div class="section"></div>`;
      return;
    }

    const months=String(t('monthsShort')).split(',');
    const monthlyItems=stats.monthlyActivity.map((m,i)=>({...m,label:months[i] || String(m.month)}));
    const weekdaysLabels=String(t('weekdaysShort')).split(',');
    const weekdayItems=stats.weekdays.map((w,i)=>({...w,label:weekdaysLabels[i] || String(w.day)}));
    const runtimeItems=stats.runtimeBuckets.map(b=>({...b,label:t('statsRuntime_'+b.key)}));
    const decadeItems=stats.decades.map(d=>({...d,label:formatDecadeLabel(d.decade,state.lang)}));

    const insightChips=[];
    if(overview.topDecade)insightChips.push(`<span class="stats-insight-chip">${e(t('statsPeakEra').replace('{era}',formatDecadeLabel(overview.topDecade,state.lang)))}</span>`);
    if(overview.criticDelta!==null){
      const deltaLabel=overview.criticDelta>0
        ? t('statsCriticAbove').replace('{delta}',`+${overview.criticDelta}`)
        : overview.criticDelta<0
          ? t('statsCriticBelow').replace('{delta}',String(overview.criticDelta))
          : t('statsCriticMatch').replace('{avg}',String(overview.tmdbAvg));
      insightChips.push(`<span class="stats-insight-chip stats-chip-gold">${e(deltaLabel)}</span>`);
    }
    if(overview.longestStreak>1)insightChips.push(`<span class="stats-insight-chip">${e(t('statsBestStreak').replace('{days}',String(overview.longestStreak)))}</span>`);
    if(overview.tenCount>0)insightChips.push(`<span class="stats-insight-chip stats-chip-gold">${e(t('statsMasterpieces').replace('{count}',String(overview.tenCount)))}</span>`);
    if(overview.avgRuntime)insightChips.push(`<span class="stats-insight-chip">${e(t('statsAvgRuntimeChip').replace('{min}',String(overview.avgRuntime)))}</span>`);

    const heroHeadline=overview.topGenreName
      ? t('statsDrawnTo').replace('{genre}',overview.topGenreName)
      : t('statsArchiveShaping');

    const heroBanner=
      `<section class="stats-hero-banner" aria-label="${e(t('statsHeroEyebrow'))}">`+
        `<div class="stats-ring-wrap">`+
          `<svg class="stats-ring-svg" viewBox="0 0 100 100" role="img" aria-label="${e(overview.completionPct+'% '+t('statsWatched'))}">`+
            `<circle class="stats-ring-track" cx="50" cy="50" r="40" fill="none" stroke-width="8"></circle>`+
            `<circle class="stats-ring-fill" cx="50" cy="50" r="40" fill="none" stroke-width="8" stroke-linecap="round" stroke-dasharray="${overview.completionRingDash} ${overview.ringCircumference}" transform="rotate(-90 50 50)"></circle>`+
          `</svg>`+
          `<div class="stats-ring-center"><strong>${overview.completionPct}%</strong><span>${e(t('statsWatched'))}</span></div>`+
        `</div>`+
        `<div class="stats-hero-copy">`+
          `<div class="eyebrow"><span class="dot"></span>${e(t('statsHeroEyebrow'))}</div>`+
          `<h2>${e(heroHeadline)}</h2>`+
          (insightChips.length ? `<div class="stats-insight-chips">${insightChips.join('')}</div>` : '')+
        `</div>`+
      `</section>`;

    const kpis=[
      {value:totals.watched.toLocaleString(),label:t('statsWatched'),sub:`${totals.total} ${t('filmCount')}`},
      {value:totals.avgRating!==null ? `★ ${totals.avgRating}` : '—',label:t('statsAvgRating'),sub:overview.medianRating!==null ? `${totals.rated} ${t('statsRatedCount')} · ${t('statsMedianShort')} ${overview.medianRating}` : `${totals.rated} ${t('statsRatedCount')}`,gold:true},
      {value:totals.favorites.toLocaleString(),label:t('statsFavorites'),sub:`${overview.favoriteRate}% · ${totals.withNotes} ${t('statsNotesCount')}`,rose:true},
      isAllScope
        ? {value:(totals.datedWatched ?? 0).toLocaleString(),label:t('statsDatedLogs'),sub:totals.undatedWatched>0 ? `${totals.undatedWatched} ${t('statsUndatedShort')} · ${totals.watchlist} ${t('statsWatchlist')}` : `${totals.watchlist} ${t('statsWatchlist')}`}
        : {value:totals.watchedThisYear.toLocaleString(),label:`${stats.year} · ${t('statsThisYear')}`,sub:`${totals.rated} ${t('statsRatedCount')}`},
      {value:formatWatchTime(totals.totalMinutes,t),label:t('statsWatchTime'),sub:totals.runtimeCount ? `${totals.runtimeCount} ${t('filmCount')}` : t('statsRuntimePending'),wide:true},
    ];

    const milestoneDefs=[
      {label:t('statsRecordLongest'),rec:records.longest,detail:records.longest ? `${records.longest.runtime} ${t('minutes')}` : ''},
      {label:t('statsRecordShortest'),rec:records.shortest,detail:records.shortest ? `${records.shortest.runtime} ${t('minutes')}` : ''},
      {label:t('statsRecordOldest'),rec:records.oldest,detail:records.oldest ? String(records.oldest.year || '') : ''},
      {label:t('statsRecordNewest'),rec:records.newest,detail:records.newest ? String(records.newest.year || '') : ''},
    ].filter(m=>Boolean(m.rec));

    const recordsMarkup=milestoneDefs.length
      ? `<section class="stats-records-grid" aria-label="${e(t('statsMilestonesTitle'))}">${milestoneDefs.map(m=>{
          const openAttr=m.rec.tmdbId ? `data-movie="${m.rec.tmdbId}"` : `data-custom="${e(m.rec.key)}"`;
          const metaText=[m.detail,m.rec.rating ? `★ ${m.rec.rating}/10` : ''].filter(Boolean).join(' · ');
          const bg=image(m.rec.backdrop_path,'w780') || image(m.rec.poster_path,'w342');
          const poster=image(m.rec.poster_path,'w185');
          return `<button type="button" class="stats-record-card ${bg?'has-record-art':''}" ${openAttr}>`+
            (bg ? `<div class="stats-record-art" aria-hidden="true"><img class="${m.rec.backdrop_path?'':'is-poster-fallback'}" src="${bg}" alt="" loading="lazy"></div>` : '')+
            `<div class="stats-record-row">`+
              (poster ? `<div class="stats-record-poster"><img src="${poster}" alt="" loading="lazy"></div>` : '')+
              `<div class="stats-record-copy"><span class="stats-record-label">${e(m.label)}</span><strong>${e(m.rec.title)}</strong><span class="stats-record-meta">${e(metaText)}</span></div>`+
            `</div>`+
          `</button>`;
        }).join('')}</section>`
      : '';

    const highestMarkup=stats.highestRated.length ? `<section class="stats-panel stats-full-panel"><div class="stats-panel-head"><div><h2>${t('statsHighestRatedTitle')}</h2></div><a class="text-link" href="/library" data-route>${t('openLibrary')} →</a></div><div class="movie-grid">${stats.highestRated.map(f=>{
      const poster=image(f.poster_path);
      const openAttr=f.tmdbId ? `data-movie="${f.tmdbId}"` : `data-custom="${e(f.key)}"`;
      return `<article class="movie-card"><div class="poster-button"><button class="poster-open" ${openAttr} aria-label="${e(f.title)}">${poster ? `<img src="${poster}" alt="${e(f.title)}" loading="lazy">` : `<span class="poster-fallback">${e(f.title)}</span>`}</button><span class="poster-label gold-pill">★ ${f.rating}/10</span>${f.favorite ? `<span class="favorite-pill" aria-hidden="true">♥</span>` : ''}</div><h3 class="card-title"><button class="plain-title" ${openAttr}>${e(f.title)}</button></h3><div class="card-meta"><span>${e(f.year || '')}</span><span class="card-rating">★ ${f.rating}</span></div></article>`;
    }).join('')}</div></section>` : '';

    const peakMonthSub=overview.peakMonth
      ? `${t('statsMonthlyP')} · ${t('statsPeakMonthLabel')}: ${months[overview.peakMonth-1] || overview.peakMonth} (${overview.peakMonthCount})`
      : t('statsMonthlyP');

    const chapter=(num,ey,title)=>`<div class="stats-story-chapter"><span class="chapter-num">${num}</span><div><div class="eyebrow"><span class="dot"></span>${e(ey)}</div><h2>${e(title)}</h2></div></div>`;

    const sampleBanner=isSample
      ? `<section class="sample-library-banner" aria-label="${e(t('sampleStatsBadge'))}">`+
          `<div class="sample-banner-copy"><strong>✦ ${e(t('sampleStatsBannerTitle'))}</strong><p>${e(t('sampleStatsBannerP'))}</p></div>`+
          `<div class="actions sample-banner-actions">`+
            `<button type="button" class="button small" data-auth="signin">${t('signin')}</button>`+
            `<button type="button" class="button secondary small" data-auth="signup">${t('signup')}</button>`+
            `<button type="button" class="button sample-guest-btn small" data-action="start-guest">${t('startGuestBtn')}</button>`+
          `</div>`+
        `</section>`
      : '';

    main.innerHTML=
      `<div class="page-head ${isSample?'library-hero-glass is-sample-hero':''}"><div class="eyebrow">${isSample ? `<span class="sample-pill-badge">✦ ${e(t('sampleStatsBadge'))}</span>` : `<span class="dot"></span>${t('statsEyebrow')}`}</div><div class="stats-title-row"><div><h1>${isSample ? t('sampleStatsTitle') : t('statsTitle')}</h1><p>${isSample ? t('sampleStatsP') : t('statsIntro')}</p></div>${yearSwitcher}</div><div class="stats-head-actions"><button type="button" class="button small" data-action="stats-card">✦ ${t('statsShareCard')}</button><span class="stats-privacy-pill">${t('statsPrivateNote')}</span><a class="text-link" href="/library" data-route>← ${isSample ? t('sampleLibraryBadge') : t('library')}</a></div></div>`+
      sampleBanner+
      heroBanner+
      `<section class="stats-kpis" aria-label="${t('stats')}">${kpis.map(k=>`<div class="stat stats-kpi ${k.wide?'stats-kpi-wide':''} ${k.gold?'stats-kpi-gold':''} ${k.rose?'stats-kpi-rose':''}"><strong class="${k.gold?'gold-text':''}">${e(k.value)}</strong><span>${e(k.label)}</span><small>${e(k.sub)}</small></div>`).join('')}</section>`+
      recordsMarkup+
      chapter('01',t('statsChapter1Eyebrow'),t('statsChapter1Title'))+
      renderWatchHeatmap(stats.watchHeatmap,extras.heatmapTitles,months,weekdaysLabels,{e,t,year:stats.year,isSample,dismissedDates:dismissedBulk})+
      `<section class="stats-grid">`+
        `<article class="stats-panel"><div class="stats-panel-head"><div><h2>${isAllScope ? e(t('statsAllTime')) : stats.year} · ${t('statsMonthlyTitle')}</h2><p>${e(peakMonthSub)}</p></div></div>${renderMonthlyWave(extras.monthlyWave,monthlyItems,{e,t,year:isAllScope ? t('statsAllTime') : stats.year})}</article>`+
        `<article class="stats-panel"><div class="stats-panel-head"><div><h2>${t('statsWeekdaysTitle')}</h2><p>${t('statsWeekdaysP')}</p></div></div>${renderWeekdayEqualizer(weekdayItems,{e,t})}</article>`+
      `</section>`+
      chapter('02',t('statsChapter2Eyebrow'),t('statsChapter2Title'))+
      `<section class="stats-grid">`+
        `<article class="stats-panel"><div class="stats-panel-head"><div><h2>${t('statsGenresTitle')}</h2><p>${t('statsGenresP')}</p></div></div>${renderGenreRadar(stats.genreRadar,{e,t})}${renderGenreBars(stats.topGenres,{e,t,emptyText:e(t('statsNoGenres'))})}</article>`+
        `<article class="stats-panel"><div class="stats-panel-head"><div><h2>${t('statsRatingsTitle')}</h2><p>${t('statsRatingsP')}</p></div></div>${renderRatingLadder(extras.ratingLadder,{e,t})}</article>`+
        `<article class="stats-panel"><div class="stats-panel-head"><div><h2>${t('statsDecadesTitle')}</h2><p>35MM · ${t('statsDecadesP')}</p></div></div>${renderDecadeFilmstrip(decadeItems,extras.decadePosters,{e,t,image,emptyText:e(t('statsNoDecades'))})}</article>`+
        `<article class="stats-panel"><div class="stats-panel-head"><div><h2>${t('statsRuntimeTitle')}</h2><p>${overview.avgRuntime ? e(t('statsAvgRuntimeChip').replace('{min}',String(overview.avgRuntime))) : t('statsRuntimeP')}</p></div></div>${totals.runtimeCount ? renderRuntimeCards(runtimeItems,{e,t}) : `<p class="stats-empty-note">${e(t('statsRuntimePending'))}</p>`}</article>`+
      `</section>`+
      chapter('03',t('statsChapter3Eyebrow'),t('statsChapter3Title'))+
      `<section class="stats-grid">`+
        `<article class="stats-panel"><div class="stats-panel-head"><div><h2>${t('statsDirectorsTitle')}</h2></div></div>${renderPeopleList(stats.topDirectors,{e,t,image,emptyText:e(t('statsNoPeople'))})}</article>`+
        `<article class="stats-panel"><div class="stats-panel-head"><div><h2>${t('statsActorsTitle')}</h2></div></div>${renderPeopleList(stats.topActors,{e,t,image,emptyText:e(t('statsNoPeople'))})}</article>`+
      `</section>`+
      (stats.topStudios.length ? `<section class="stats-panel stats-full-panel"><div class="stats-panel-head"><div><h2>${t('statsStudiosTitle')}</h2><p>${t('statsStudiosP')}</p></div></div>${renderStudiosList(stats.topStudios,extras.studioVisuals,{e,t,image,emptyText:e(t('statsNoStudios'))})}</section>` : '')+
      highestMarkup+
      chapter('04',t('statsChapter4Eyebrow'),t('statsChapter4Title'))+
      renderAchievementsSection(achievements,{e,t,pinnedIds,activeFilter:activeAchFilter,isSample,signedIn:Boolean(state.user)})+
      `<div class="section"></div>`;

    wireHeatmapPreview();
    if(location.hash==='#achievements'){
      requestAnimationFrame(()=>document.getElementById('achievements')?.scrollIntoView({behavior:'smooth',block:'start'}));
    }
    if(isSample && !skipHydrate)hydrateStatsSample(active,view);
  }

  function refreshAchievementsSection(){
    const el=document.getElementById('achievements');
    if(!el || !lastAchievements)return;
    el.outerHTML=renderAchievementsSection(lastAchievements,{e,t,pinnedIds:lastPinnedIds,activeFilter:activeAchFilter,isSample:lastIsSample,signedIn:Boolean(state.user)});
  }

  statsPage.handleClick=async function(target){
    const soundBtn=target.closest?.('[data-ach-sound-toggle]');
    if(soundBtn){
      toggleAchievementSound();
      refreshAchievementsSection();
      return true;
    }
    const achFilterBtn=target.closest?.('[data-ach-filter]');
    if(achFilterBtn){
      activeAchFilter=achFilterBtn.getAttribute('data-ach-filter') || 'all';
      refreshAchievementsSection();
      return true;
    }
    const achPinBtn=target.closest?.('[data-ach-pin]');
    if(achPinBtn && !lastIsSample && toggleShowcaseBadge){
      const id=achPinBtn.getAttribute('data-ach-pin');
      if(id){
        lastPinnedIds=await toggleShowcaseBadge(state.owner,id,lastAchievements);
        refreshAchievementsSection();
      }
      return true;
    }
    const clearBulkBtn=target.closest?.('[data-bulk-clear-date]');
    if(clearBulkBtn){
      const d=clearBulkBtn.getAttribute('data-bulk-clear-date');
      clearBulkBtn.disabled=true;
      await clearDateFromHeatmap(d);
      return true;
    }
    const dismissBulkBtn=target.closest?.('[data-bulk-dismiss-date]');
    if(dismissBulkBtn){
      const d=dismissBulkBtn.getAttribute('data-bulk-dismiss-date');
      if(d)saveDismissedBulkDate(state.owner,d);
      await statsPage(state.view);
      return true;
    }
    const drill=target.closest?.('[data-drill-group][data-drill-key]');
    if(drill){
      const group=drill.getAttribute('data-drill-group');
      const key=drill.getAttribute('data-drill-key');
      const heading=drill.getAttribute('data-drill-title') || key;
      openDrilldown(group,key,heading);
      drill.blur?.();
      return true;
    }
    const yearBtn=target.closest?.('[data-stats-year]');
    if(yearBtn){
      const raw=yearBtn.dataset.statsYear;
      if(raw==='all'){
        selectedYear='all';
        await statsPage(state.view);
        return true;
      }
      const y=Number(raw);
      if(Number.isInteger(y) && y>=1800 && y<=2200){
        selectedYear=y;
        await statsPage(state.view);
      }
      return true;
    }
    if(target.dataset?.action==='stats-card'){
      const wantScope=selectedYear==='all' ? 'all' : 'year';
      const current=lastStats && lastStats.scope===wantScope && (wantScope==='all' || lastStats.year===selectedYear)
        ? lastStats
        : (await computeCurrentStats()).stats;
      lastStats=current;
      openStatsCardDialog(current,{t,lang:state.lang,user:state.user,toast});
      return true;
    }
    return false;
  };

  statsPage.handleKeydown=function(event){
    if(event.key!=='Enter' && event.key!==' ')return false;
    const drill=event.target?.closest?.('[data-drill-group][data-drill-key]');
    if(!drill || drill.tagName==='BUTTON' || drill.tagName==='A')return false;
    event.preventDefault();
    openDrilldown(drill.getAttribute('data-drill-group'),drill.getAttribute('data-drill-key'),drill.getAttribute('data-drill-title'));
    return true;
  };

  return statsPage;
}
