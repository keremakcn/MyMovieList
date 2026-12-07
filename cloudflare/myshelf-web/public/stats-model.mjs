// Pure local Cinema Statistics engine for MyShelf Web.
import {entryTitle,entryYear,foldTitle,tmdbIdOf} from './library-model.mjs';
import {GENRES} from './recommendation-model.mjs';
import {genreLabel,intlLocale,normalizeLang} from './locales-meta.mjs';

const round1=value=>Math.round(value*10)/10;
const validRating=r=>Number.isInteger(r) && r>=1 && r<=10;
const orderKey=x=>String(x?.data?.order_key || '');
const RING_CIRCUMFERENCE=251;
const MAX_RUNTIME=1000;
const DATE_RE=/^(\d{4})-(\d{2})(?:-(\d{2}))?(?:$|[T ])/;

function medianOf(values){
  if(!values.length)return null;
  const ordered=[...values].sort((a,b)=>a-b);
  const mid=Math.floor(ordered.length/2);
  return ordered.length%2===1 ? ordered[mid] : round1((ordered[mid-1]+ordered[mid])/2);
}

function longestStreakOf(dayEpochSet){
  if(!dayEpochSet.size)return 0;
  const ordered=[...dayEpochSet].sort((a,b)=>a-b);
  let best=1,current=1;
  for(let i=1;i<ordered.length;i++){
    if(ordered[i]-ordered[i-1]===1){
      current++;
      if(current>best)best=current;
    }else{
      current=1;
    }
  }
  return best;
}

function lookup(map,key){
  if(!map || typeof map!=='object' || !Object.hasOwn(map,key))return null;
  const v=map[key];
  return v && typeof v==='object' ? v : null;
}

// Merge localized + fallback metadata so localized titles pair with cached runtime/credits/genres from either key.
function resolvedMetadata(entry,metadataMap,lang='en',titleMode='original'){
  const id=tmdbIdOf(entry);
  if(id===null)return null;
  const nLang=normalizeLang(lang);
  const fallback=nLang==='en' ? 'tr' : 'en';
  const primary=lookup(metadataMap,nLang+':'+id);
  const secondary=lookup(metadataMap,fallback+':'+id);
  const generic=lookup(metadataMap,'tmdb:'+id) || lookup(metadataMap,String(id));
  const features=lookup(metadataMap,'recommendation-features:'+id);
  if(!primary && !secondary && !generic && !features)return null;
  const origLang=String(primary?.original_language || secondary?.original_language || generic?.original_language || '').toLowerCase();
  const preferOriginalArt=nLang!=='en' && titleMode==='original' && origLang!==nLang;
  return {...features,...generic,...secondary,...primary,
    runtime:primary?.runtime ?? secondary?.runtime ?? generic?.runtime ?? null,
    genres:primary?.genres?.length ? primary.genres : secondary?.genres?.length ? secondary.genres : generic?.genres || null,
    genre_ids:primary?.genre_ids?.length ? primary.genre_ids : secondary?.genre_ids?.length ? secondary.genre_ids : generic?.genre_ids ?? features?.genre_ids ?? null,
    credits:primary?.credits?.cast || primary?.credits?.crew ? primary.credits : secondary?.credits?.cast || secondary?.credits?.crew ? secondary.credits : generic?.credits || null,
    production_companies:primary?.production_companies?.length ? primary.production_companies : secondary?.production_companies?.length ? secondary.production_companies : generic?.production_companies || null,
    vote_average:primary?.vote_average ?? secondary?.vote_average ?? generic?.vote_average ?? features?.vote_average ?? null,
    poster_path:(preferOriginalArt ? (secondary?.poster_path ?? primary?.poster_path) : (primary?.poster_path ?? secondary?.poster_path)) ?? generic?.poster_path ?? null,
    backdrop_path:(preferOriginalArt ? (secondary?.backdrop_path ?? primary?.backdrop_path) : (primary?.backdrop_path ?? secondary?.backdrop_path)) ?? generic?.backdrop_path ?? null,
  };
}

function extractGenres(entry,meta,lang='en'){
  const custom=entry?.data?.custom;
  const raw=[];
  if(custom){
    if(typeof custom.genre==='string')raw.push(...custom.genre.split(','));
  }else if(meta){
    if(Array.isArray(meta.genres) && meta.genres.length){
      for(const g of meta.genres){
        if(typeof g==='string')raw.push(g);
        else if(g && typeof g==='object'){
          if(typeof g.name==='string' && g.name.trim())raw.push(g.name);
          else if(Number.isInteger(g.id) && GENRES[g.id])raw.push(genreLabel(g.id,lang));
        }
      }
    }else if(Array.isArray(meta.genre_ids) && meta.genre_ids.length){
      for(const id of meta.genre_ids)if(GENRES[id])raw.push(genreLabel(id,lang));
    }else if(typeof meta.genre==='string'){
      raw.push(...meta.genre.split(','));
    }
  }
  const seen=new Set(),out=[];
  for(const item of raw){
    const name=String(item || '').trim();
    const key=foldTitle(name);
    if(!name || !key || seen.has(key))continue;
    seen.add(key);
    out.push({key,name});
  }
  return out;
}

function rankPeople(entries,metaByKey,extractor,lang){
  const byPerson=new Map();
  const collator=new Intl.Collator(intlLocale(lang),{sensitivity:'base'});
  for(const entry of entries){
    const meta=metaByKey.get(entry.key);
    const list=extractor(meta);
    if(!list.length)continue;
    const rating=validRating(entry.data.rating) ? entry.data.rating : null;
    const seenInFilm=new Set();
    for(const person of list){
      const name=String(person?.name || '').trim();
      if(!name)continue;
      const id=Number.isSafeInteger(person?.id) && person.id>0 ? person.id : null;
      const pKey=id!==null ? 'id:'+id : 'name:'+foldTitle(name);
      if(seenInFilm.has(pKey))continue;
      seenInFilm.add(pKey);
      let bucket=byPerson.get(pKey);
      if(!bucket){
        bucket={id,name,profile_path:person?.profile_path || null,count:0,ratingSum:0,ratingCount:0};
        byPerson.set(pKey,bucket);
      }else if(!bucket.profile_path && person?.profile_path){
        bucket.profile_path=person.profile_path;
      }
      bucket.count++;
      if(rating!==null){bucket.ratingSum+=rating;bucket.ratingCount++;}
    }
  }
  return [...byPerson.values()]
    .map(b=>({
      id:b.id,
      name:b.name,
      profile_path:b.profile_path,
      count:b.count,
      avgRating:b.ratingCount ? round1(b.ratingSum/b.ratingCount) : null,
    }))
    .sort((a,b)=>b.count-a.count || (b.avgRating ?? -1)-(a.avgRating ?? -1) || collator.compare(a.name,b.name))
    .slice(0,6);
}

function rankStudios(entries,metaByKey,lang){
  const byStudio=new Map();
  const collator=new Intl.Collator(intlLocale(lang),{sensitivity:'base'});
  for(const entry of entries){
    const meta=metaByKey.get(entry.key);
    const list=Array.isArray(meta?.production_companies) ? meta.production_companies : Array.isArray(meta?.entities?.companies) ? meta.entities.companies : [];
    if(!list.length)continue;
    const rating=validRating(entry.data.rating) ? entry.data.rating : null;
    const seenInFilm=new Set();
    for(const company of list){
      const name=String(company?.name || '').trim();
      if(!name)continue;
      const id=Number.isSafeInteger(company?.id) && company.id>0 ? company.id : null;
      const sKey=id!==null ? 'id:'+id : 'name:'+foldTitle(name);
      if(seenInFilm.has(sKey))continue;
      seenInFilm.add(sKey);
      let bucket=byStudio.get(sKey);
      if(!bucket){
        bucket={id,name,logo_path:company?.logo_path || null,count:0,ratingSum:0,ratingCount:0};
        byStudio.set(sKey,bucket);
      }else if(!bucket.logo_path && company?.logo_path){
        bucket.logo_path=company.logo_path;
      }
      bucket.count++;
      if(rating!==null){bucket.ratingSum+=rating;bucket.ratingCount++;}
    }
  }
  return [...byStudio.values()]
    .map(b=>({
      id:b.id,
      name:b.name,
      logo_path:b.logo_path,
      count:b.count,
      avgRating:b.ratingCount ? round1(b.ratingSum/b.ratingCount) : null,
    }))
    .sort((a,b)=>b.count-a.count || (b.avgRating ?? -1)-(a.avgRating ?? -1) || collator.compare(a.name,b.name))
    .slice(0,6);
}

function makeRecordRef(entry,metadataMap,meta,lang,runtimeOverride=null,titleMode='original'){
  const tmdbId=tmdbIdOf(entry);
  const rawRt=runtimeOverride!==null ? runtimeOverride : Number(meta?.runtime);
  const runtime=Number.isFinite(rawRt) && rawRt>0 && rawRt<=MAX_RUNTIME ? Math.round(rawRt) : null;
  const y=entryYear(entry,metadataMap,lang);
  return {
    key:entry.key,
    tmdbId,
    title:entryTitle(entry,metadataMap,lang,{mode:titleMode}) || (tmdbId ? 'TMDB #'+tmdbId : ''),
    year:Number.isInteger(y) && y>=1800 && y<=2200 ? y : null,
    runtime,
    rating:validRating(entry.data?.rating) ? entry.data.rating : null,
    poster_path:meta?.poster_path || null,
    backdrop_path:meta?.backdrop_path || null,
  };
}

export function computeCinemaStats(entries,metadataMap={},{lang='en',year=new Date().getFullYear(),titleMode='original',scope=null}={}){
  const currentYear=new Date().getFullYear();
  const normScope=scope==='all' || scope==='year' ? scope : null;
  const rawList=Array.isArray(entries) ? entries : Object.values(entries || {});
  const allActive=rawList.filter(x=>x && x.data && !x.data.deleted_at);
  const seenYears=new Set([currentYear]);
  const datedYears=new Set();
  for(const entry of allActive){
    const d=entry.data;
    if(d.status==='Watched' && typeof d.watched_date==='string'){
      const m=DATE_RE.exec(d.watched_date);
      if(m){
        const wy=Number(m[1]);
        if(wy>=1800 && wy<=2200){seenYears.add(wy);datedYears.add(wy);}
      }
    }
  }
  const latestActiveYear=datedYears.size ? Math.max(...datedYears) : currentYear;
  const targetYear=normScope==='all'
    ? (Number.isInteger(year) && year>=1800 && year<=2200 && datedYears.has(year) ? year : latestActiveYear)
    : (Number.isInteger(year) && year>=1800 && year<=2200 ? year : currentYear);
  seenYears.add(targetYear);
  const active=normScope==='year'
    ? allActive.filter(entry=>{
        const d=entry.data;
        if(d.status!=='Watched' || typeof d.watched_date!=='string')return false;
        const m=DATE_RE.exec(d.watched_date);
        return Boolean(m && Number(m[1])===targetYear);
      })
    : allActive;
  const metaByKey=new Map(active.map(e=>[e.key,resolvedMetadata(e,metadataMap,lang,titleMode)]));

  let watched=0,watchlist=0,favorites=0,rated=0,ratingSum=0,withNotes=0,watchedThisYear=0,totalMinutes=0,runtimeCount=0,datedWatched=0;
  const ratingCounts=new Array(11).fill(0);
  const ratingValues=[];
  const monthCounts=new Array(12).fill(0);
  const weekdayCounts=new Array(7).fill(0);
  const runtimeBucketCounts={short:0,feature:0,extended:0,epic:0};
  const exactDayEpochs=new Set();
  const dailyCounts=new Map();
  const dailyMinutes=new Map();
  const dailyKeys=new Map();
  const tmdbPairs=[];
  const watchedEntries=[];
  let longestRecord=null,shortestRecord=null,oldestRecord=null,newestRecord=null;

  for(const entry of active){
    const d=entry.data;
    const meta=metaByKey.get(entry.key);
    const isWatched=d.status==='Watched';
    if(isWatched){
      watched++;
      watchedEntries.push(entry);
    }else if(d.status==='Watchlist'){
      watchlist++;
    }
    if(d.favorite)favorites++;
    if(typeof d.note==='string' && d.note.trim())withNotes++;
    if(validRating(d.rating)){
      rated++;
      ratingSum+=d.rating;
      ratingCounts[d.rating]++;
      ratingValues.push(d.rating);
      const voteAvg=Number(meta?.vote_average);
      const scorePct=Number(meta?.score_percent);
      const tmdbScore=Number.isFinite(voteAvg) && voteAvg>0 && voteAvg<=10
        ? voteAvg
        : (Number.isFinite(scorePct) && scorePct>0 && scorePct<=100 ? scorePct/10 : null);
      if(tmdbScore!==null)tmdbPairs.push([d.rating,tmdbScore]);
    }
    const rawRuntime=isWatched ? Number(meta?.runtime) : NaN;
    const validRt=(isWatched && Number.isFinite(rawRuntime) && rawRuntime>0 && rawRuntime<=MAX_RUNTIME) ? Math.round(rawRuntime) : 0;
    if(isWatched && typeof d.watched_date==='string'){
      const match=DATE_RE.exec(d.watched_date);
      if(match){
        datedWatched++;
        const wYear=Number(match[1]),wMonth=Number(match[2]);
        if(wYear>=1800 && wYear<=2200)seenYears.add(wYear);
        if(wYear===targetYear && wMonth>=1 && wMonth<=12){
          watchedThisYear++;
          if(normScope!=='all')monthCounts[wMonth-1]++;
        }
        if(normScope==='all' && wMonth>=1 && wMonth<=12){
          monthCounts[wMonth-1]++;
        }
        if(match[3] && wYear>=1800 && wYear<=2200 && wMonth>=1 && wMonth<=12){
          const wDay=Number(match[3]);
          const dt=new Date(Date.UTC(wYear,wMonth-1,wDay));
          if(dt.getUTCFullYear()===wYear && dt.getUTCMonth()===wMonth-1 && dt.getUTCDate()===wDay){
            exactDayEpochs.add(Math.floor(dt.getTime()/86400000));
            weekdayCounts[(dt.getUTCDay()+6)%7]++;
            if(wYear===targetYear){
              const isoDay=`${String(wYear).padStart(4,'0')}-${String(wMonth).padStart(2,'0')}-${String(wDay).padStart(2,'0')}`;
              dailyCounts.set(isoDay,(dailyCounts.get(isoDay) || 0)+1);
              if(validRt>0)dailyMinutes.set(isoDay,(dailyMinutes.get(isoDay) || 0)+validRt);
              if(!dailyKeys.has(isoDay))dailyKeys.set(isoDay,[]);
              dailyKeys.get(isoDay).push(entry.key);
            }
          }
        }
      }
    }
    if(isWatched){
      if(validRt>0){
        const rt=validRt;
        totalMinutes+=rt;
        runtimeCount++;
        if(rt<90)runtimeBucketCounts.short++;
        else if(rt<120)runtimeBucketCounts.feature++;
        else if(rt<150)runtimeBucketCounts.extended++;
        else runtimeBucketCounts.epic++;
        if(!longestRecord || rt>longestRecord.runtime)longestRecord=makeRecordRef(entry,metadataMap,meta,lang,rt,titleMode);
        if(!shortestRecord || rt<shortestRecord.runtime)shortestRecord=makeRecordRef(entry,metadataMap,meta,lang,rt,titleMode);
      }
    }
    const relYear=entryYear(entry,metadataMap,lang);
    if(Number.isInteger(relYear) && relYear>=1800 && relYear<=2200){
      if(!oldestRecord || relYear<oldestRecord.year)oldestRecord=makeRecordRef(entry,metadataMap,meta,lang,null,titleMode);
      if(!newestRecord || relYear>newestRecord.year)newestRecord=makeRecordRef(entry,metadataMap,meta,lang,null,titleMode);
    }
  }

  const maxRatingCount=Math.max(0,...ratingCounts.slice(1));
  const ratingDistribution=[];
  for(let r=1;r<=10;r++){
    const count=ratingCounts[r];
    ratingDistribution.push({rating:r,count,share:maxRatingCount>0 ? count/maxRatingCount : 0});
  }

  const maxMonthCount=Math.max(0,...monthCounts);
  const monthlyActivity=monthCounts.map((count,idx)=>({
    month:idx+1,
    count,
    share:maxMonthCount>0 ? count/maxMonthCount : 0,
  }));

  const maxWeekdayCount=Math.max(0,...weekdayCounts);
  const weekdays=weekdayCounts.map((count,day)=>({
    day,
    count,
    share:maxWeekdayCount>0 ? count/maxWeekdayCount : 0,
  }));

  const maxRuntimeBucket=Math.max(0,...Object.values(runtimeBucketCounts));
  const runtimeBuckets=['short','feature','extended','epic'].map(key=>({
    key,
    count:runtimeBucketCounts[key],
    share:maxRuntimeBucket>0 ? runtimeBucketCounts[key]/maxRuntimeBucket : 0,
  }));

  // Top genres from watched films, falling back to all active films if watched films have no genres.
  const collator=new Intl.Collator(intlLocale(lang),{sensitivity:'base'});
  const collectGenres=source=>{
    const map=new Map();
    for(const entry of source){
      const genres=extractGenres(entry,metaByKey.get(entry.key),lang);
      if(!genres.length)continue;
      const r=validRating(entry.data.rating) ? entry.data.rating : null;
      for(const g of genres){
        let b=map.get(g.key);
        if(!b){b={name:g.name,count:0,ratingSum:0,ratingCount:0};map.set(g.key,b);}
        b.count++;
        if(r!==null){b.ratingSum+=r;b.ratingCount++;}
      }
    }
    return map;
  };
  let genreMap=collectGenres(watchedEntries);
  if(!genreMap.size && active.length>watchedEntries.length)genreMap=collectGenres(active);
  const sortedGenres=[...genreMap.values()]
    .map(g=>({name:g.name,count:g.count,avgRating:g.ratingCount ? round1(g.ratingSum/g.ratingCount) : null}))
    .sort((a,b)=>b.count-a.count || (b.avgRating ?? -1)-(a.avgRating ?? -1) || collator.compare(a.name,b.name))
    .slice(0,8);
  const maxGenreCount=Math.max(0,...sortedGenres.map(g=>g.count));
  const topGenres=sortedGenres.map(g=>({...g,share:maxGenreCount>0 ? g.count/maxGenreCount : 0}));

  // Chronological decade breakdown from release years (or custom year).
  const decadeMap=new Map();
  for(const entry of active){
    const y=entryYear(entry,metadataMap,lang);
    if(!Number.isInteger(y) || y<1800 || y>2200)continue;
    const startYear=Math.floor(y/10)*10;
    decadeMap.set(startYear,(decadeMap.get(startYear) || 0)+1);
  }
  const maxDecadeCount=Math.max(0,...decadeMap.values());
  const decades=[...decadeMap.entries()]
    .sort((a,b)=>a[0]-b[0])
    .map(([startYear,count])=>({
      decade:`${startYear}s`,
      startYear,
      count,
      share:maxDecadeCount>0 ? count/maxDecadeCount : 0,
    }));

  const topDirectors=rankPeople(watchedEntries,metaByKey,meta=>{
    if(Array.isArray(meta?.credits?.crew))return meta.credits.crew.filter(p=>p && p.job==='Director');
    if(Array.isArray(meta?.entities?.directors))return meta.entities.directors;
    return [];
  },lang);

  const topActors=rankPeople(watchedEntries,metaByKey,meta=>{
    if(Array.isArray(meta?.credits?.cast))return meta.credits.cast.slice(0,6);
    if(Array.isArray(meta?.entities?.cast))return meta.entities.cast.slice(0,6);
    return [];
  },lang);

  const topStudios=rankStudios(watchedEntries,metaByKey,lang);

  const highestRated=watchedEntries
    .filter(e=>validRating(e.data.rating))
    .sort((a,b)=>{
      if(b.data.rating!==a.data.rating)return b.data.rating-a.data.rating;
      if(Boolean(b.data.favorite)!==Boolean(a.data.favorite))return b.data.favorite ? 1 : -1;
      const x=orderKey(a),y=orderKey(b);
      return x<y ? 1 : x>y ? -1 : 0;
    })
    .slice(0,6)
    .map(entry=>{
      const tmdbId=tmdbIdOf(entry);
      const meta=metaByKey.get(entry.key);
      return {
        key:entry.key,
        tmdbId,
        title:entryTitle(entry,metadataMap,lang,{mode:titleMode}) || (tmdbId ? 'TMDB #'+tmdbId : ''),
        year:entryYear(entry,metadataMap,lang),
        poster_path:meta?.poster_path || null,
        rating:entry.data.rating,
        favorite:Boolean(entry.data.favorite),
      };
    });

  const completionPct=active.length>0 ? Math.round((watched*100)/active.length) : 0;
  const completionRingDash=Math.round((RING_CIRCUMFERENCE*completionPct)/100);
  const favoriteRate=watched>0 ? Math.round((favorites*100)/watched) : 0;
  const avgRuntime=runtimeCount>0 ? Math.round(totalMinutes/runtimeCount) : null;
  const totalDays=totalMinutes>0 ? round1(totalMinutes/1440) : 0;
  const peakMonth=maxMonthCount>0 ? monthCounts.indexOf(maxMonthCount)+1 : null;
  let tmdbAvg=null,criticDelta=null;
  if(tmdbPairs.length>0){
    const userPairedAvg=tmdbPairs.reduce((s,p)=>s+p[0],0)/tmdbPairs.length;
    const tmdbPairedAvg=tmdbPairs.reduce((s,p)=>s+p[1],0)/tmdbPairs.length;
    tmdbAvg=round1(tmdbPairedAvg);
    criticDelta=round1(userPairedAvg-tmdbPairedAvg);
  }
  const topDecadeEntry=decades.length
    ? [...decades].sort((a,b)=>b.count-a.count || b.startYear-a.startYear)[0]
    : null;

  // Precompute 6-axis hexagonal SVG genre radar coordinates
  const radarCX=130,radarCY=110,radarR=72;
  const radarSlots=topGenres.slice(0,6);
  while(radarSlots.length<6)radarSlots.push({name:'—',count:0,avgRating:null});
  const radarPeak=Math.max(0,...radarSlots.map(s=>s.count));
  const radarRings=[0.33,0.66,1].map(scale=>{
    const pts=[];
    for(let i=0;i<6;i++){
      const a=-Math.PI/2+i*(Math.PI*2/6);
      pts.push(`${round1(radarCX+Math.cos(a)*radarR*scale)},${round1(radarCY+Math.sin(a)*radarR*scale)}`);
    }
    return pts.join(' ');
  });
  const radarPoly=[];
  const radarAxes=radarSlots.map((item,i)=>{
    const a=-Math.PI/2+i*(Math.PI*2/6);
    const ca=Math.cos(a),sa=Math.sin(a);
    const ratio=item.count>0 && radarPeak>0 ? Math.max(0.14,item.count/radarPeak) : 0.06;
    const dx=round1(radarCX+ca*radarR*ratio),dy=round1(radarCY+sa*radarR*ratio);
    radarPoly.push(`${dx},${dy}`);
    const anchor=Math.abs(ca)<0.25 ? 'middle' : (ca>0 ? 'start' : 'end');
    return {
      name:item.name,count:item.count,
      x2:round1(radarCX+ca*radarR),y2:round1(radarCY+sa*radarR),
      lx:round1(radarCX+ca*(radarR+22)),ly:round1(radarCY+sa*(radarR+16)),
      anchor,dotX:dx,dotY:dy,
    };
  });
  const genreRadar={rings:radarRings,axes:radarAxes,polygon:radarPoly.join(' '),hasData:radarPeak>0};

  // Precompute 53-week x 7-day SVG watch heatmap coordinates using fixed cinema scale
  // (1 -> lvl 1, 2 -> lvl 2, 3 -> lvl 3, 4+ -> lvl 4) so bulk-import outlier days never wash out normal days.
  const BULK_DAY_MIN_FILMS=6;
  const BULK_DAY_MIN_MINUTES=720;
  const jan1=new Date(Date.UTC(targetYear,0,1));
  const dec31=new Date(Date.UTC(targetYear,11,31));
  const jan1Dow=(jan1.getUTCDay()+6)%7;
  let cursorMs=jan1.getTime()-jan1Dow*86400000;
  const heatCells=[],monthMarkers=[],seenHeatMonths=new Set(),bulkDays=[];
  let col=0;
  while(cursorMs<=dec31.getTime() && col<54){
    for(let dow=0;dow<7;dow++){
      const cur=new Date(cursorMs+dow*86400000);
      if(cur.getUTCFullYear()===targetYear){
        const m=cur.getUTCMonth()+1,d=cur.getUTCDate();
        const iso=`${String(targetYear).padStart(4,'0')}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        const cnt=dailyCounts.get(iso) || 0;
        const mins=dailyMinutes.get(iso) || 0;
        const lvl=cnt<=0 ? 0 : Math.min(4,cnt);
        const isBulk=cnt>=BULK_DAY_MIN_FILMS || mins>=BULK_DAY_MIN_MINUTES;
        if(isBulk)bulkDays.push({date:iso,count:cnt,minutes:mins,keys:dailyKeys.get(iso) || []});
        if(d<=7 && !seenHeatMonths.has(m)){seenHeatMonths.add(m);monthMarkers.push({month:m,x:28+col*13});}
        heatCells.push({date:iso,count:cnt,level:lvl,isBulk,x:28+col*13,y:18+dow*13});
      }
    }
    cursorMs+=7*86400000;
    col++;
  }
  bulkDays.sort((a,b)=>b.date.localeCompare(a.date));
  const undatedWatched=Math.max(0,watched-datedWatched);
  const watchHeatmap={width:28+col*13+8,height:18+7*13+6,cells:heatCells,monthMarkers,activeDays:dailyCounts.size,bulkDays,datedWatched,undatedWatched};

  return {
    scope:normScope,
    year:targetYear,
    libraryTotal:allActive.length,
    availableYears:[...seenYears].sort((a,b)=>b-a),
    totals:{
      total:active.length,
      watched,
      datedWatched,
      undatedWatched,
      watchlist,
      favorites,
      rated,
      withNotes,
      watchedThisYear,
      avgRating:rated ? round1(ratingSum/rated) : null,
      totalMinutes,
      runtimeCount,
    },
    overview:{
      completionPct,
      completionRingDash,
      ringCircumference:RING_CIRCUMFERENCE,
      favoriteRate,
      avgRuntime,
      totalDays,
      medianRating:medianOf(ratingValues),
      tenCount:ratingCounts[10],
      peakMonth,
      peakMonthCount:maxMonthCount,
      longestStreak:longestStreakOf(exactDayEpochs),
      tmdbAvg,
      criticDelta,
      topGenreName:topGenres.length ? topGenres[0].name : null,
      topDecade:topDecadeEntry ? topDecadeEntry.decade : null,
    },
    records:{
      longest:longestRecord,
      shortest:shortestRecord,
      oldest:oldestRecord,
      newest:newestRecord,
    },
    ratingDistribution,
    topGenres,
    genreRadar,
    decades,
    monthlyActivity,
    watchHeatmap,
    weekdays,
    runtimeBuckets,
    topDirectors,
    topActors,
    topStudios,
    highestRated,
  };
}

export function studioMonogram(name){
  const cleaned=String(name || '').trim();
  if(!cleaned)return '◈';
  const parts=cleaned.split(/[\s\-/&·]+/).filter(Boolean);
  if(parts.length===1){
    const tok=parts[0].replace(/[^\p{L}\p{N}]/gu,'');
    return (tok.length<=3 ? tok : tok.slice(0,2)).toUpperCase() || '◈';
  }
  const skip=new Set(['the','of','and','pictures','productions','films','film','studios','studio','entertainment','company','inc','llc']);
  const kept=parts.filter(p=>!skip.has(p.toLowerCase().replace(/\.$/,'')));
  const src=kept.length ? kept : parts;
  const letters=src.slice(0,2).map(p=>p.replace(/[^\p{L}\p{N}]/gu,'').slice(0,1)).join('');
  return letters.toUpperCase() || cleaned.slice(0,2).toUpperCase();
}

function buildMonthlyWave(monthlyActivity){
  const width=560,padL=26,padR=26,topY=28,baseline=144;
  const spanX=width-padL-padR,spanY=baseline-topY;
  const peak=Math.max(0,...monthlyActivity.map(m=>m.count));
  const points=monthlyActivity.map((item,idx)=>{
    const x=round1(padL+(idx/11)*spanX);
    const ratio=peak>0 ? item.count/peak : 0;
    const y=round1(baseline-ratio*spanY);
    return {month:item.month,count:item.count,x,y,isPeak:peak>0 && item.count===peak};
  });
  if(!points.length){
    return {width,height:172,baseline,gridLines:[36,72,108],points:[],linePath:'',areaPath:'',hasData:false};
  }
  const cmds=[`M ${points[0].x},${points[0].y}`];
  for(let i=0;i<points.length-1;i++){
    const p0=points[i],p1=points[i+1],dx=(p1.x-p0.x)*0.42;
    cmds.push(`C ${round1(p0.x+dx)},${p0.y} ${round1(p1.x-dx)},${p1.y} ${p1.x},${p1.y}`);
  }
  const linePath=cmds.join(' ');
  const areaPath=`${linePath} L ${points[points.length-1].x},${baseline} L ${points[0].x},${baseline} Z`;
  return {width,height:172,baseline,gridLines:[36,72,108],points,linePath,areaPath,hasData:peak>0};
}

// Privacy-safe view extras for Web /stats: NEVER reads or includes personal notes.
export function buildWebStatsExtras(entries,metadataMap,stats,{lang='en',titleMode='original'}={}){
  const targetYear=stats.year;
  const isAllScope=stats.scope==='all';
  const rawList=Array.isArray(entries) ? entries : Object.values(entries || {});
  const allActive=rawList.filter(x=>x && x.data && !x.data.deleted_at);
  const active=stats.scope==='year'
    ? allActive.filter(entry=>{
        const d=entry.data;
        if(d.status!=='Watched' || typeof d.watched_date!=='string')return false;
        const m=DATE_RE.exec(d.watched_date);
        return Boolean(m && Number(m[1])===targetYear);
      })
    : allActive;
  const metaByKey=new Map(active.map(e=>[e.key,resolvedMetadata(e,metadataMap,lang,titleMode)]));

  const byDate=Object.create(null);
  const byMonth=Object.create(null);
  for(let m=1;m<=12;m++)byMonth[String(m)]=[];
  const byWeekday=Object.create(null);
  for(let d=0;d<7;d++)byWeekday[String(d)]=[];
  const byRating=Object.create(null);
  for(let r=1;r<=10;r++)byRating[String(r)]=[];
  const byGenre=Object.create(null);
  const byDecade=Object.create(null);
  const byRuntime={short:[],feature:[],extended:[],epic:[]};
  const studioFilmMap=new Map();

  const genreCanonical=new Map((stats.topGenres || []).map(g=>[foldTitle(g.name),g.name]));
  const watchedEntries=active.filter(e=>e.data.status==='Watched');
  const genreUsesWatched=watchedEntries.some(e=>extractGenres(e,metaByKey.get(e.key),lang).length>0);

  const pushTo=(obj,k,item)=>{if(!obj[k])obj[k]=[];obj[k].push(item);};

  for(const entry of active){
    const d=entry.data,meta=metaByKey.get(entry.key);
    const isWatched=d.status==='Watched';
    const tmdbId=tmdbIdOf(entry);
    const y=entryYear(entry,metadataMap,lang);
    const rawRt=Number(meta?.runtime);
    const rt=Number.isFinite(rawRt) && rawRt>0 && rawRt<=MAX_RUNTIME ? Math.round(rawRt) : null;
    const film={
      key:entry.key,
      tmdbId,
      title:entryTitle(entry,metadataMap,lang,{mode:titleMode}) || (tmdbId ? 'TMDB #'+tmdbId : ''),
      year:Number.isInteger(y) && y>=1800 && y<=2200 ? y : null,
      runtime:rt,
      rating:validRating(d.rating) ? d.rating : null,
      favorite:Boolean(d.favorite),
      poster_path:meta?.poster_path || null,
      backdrop_path:meta?.backdrop_path || null,
      watched_date:typeof d.watched_date==='string' && d.watched_date.trim() ? d.watched_date.trim() : null,
      status:d.status || 'Watchlist',
    };

    if(film.rating!==null)byRating[String(film.rating)].push(film);

    if(isWatched && typeof d.watched_date==='string'){
      const match=DATE_RE.exec(d.watched_date);
      if(match){
        const wYear=Number(match[1]),wMonth=Number(match[2]);
        if((isAllScope || wYear===targetYear) && wMonth>=1 && wMonth<=12)byMonth[String(wMonth)].push(film);
        if(match[3] && wYear>=1800 && wYear<=2200 && wMonth>=1 && wMonth<=12){
          const wDay=Number(match[3]);
          const dt=new Date(Date.UTC(wYear,wMonth-1,wDay));
          if(dt.getUTCFullYear()===wYear && dt.getUTCMonth()===wMonth-1 && dt.getUTCDate()===wDay){
            byWeekday[String((dt.getUTCDay()+6)%7)].push(film);
            if(wYear===targetYear){
              const isoDay=`${String(wYear).padStart(4,'0')}-${String(wMonth).padStart(2,'0')}-${String(wDay).padStart(2,'0')}`;
              pushTo(byDate,isoDay,film);
            }
          }
        }
      }
    }

    if(isWatched && rt!==null){
      if(rt<90)byRuntime.short.push(film);
      else if(rt<120)byRuntime.feature.push(film);
      else if(rt<150)byRuntime.extended.push(film);
      else byRuntime.epic.push(film);
    }

    if(!genreUsesWatched || isWatched){
      for(const g of extractGenres(entry,meta,lang)){
        const canonical=genreCanonical.get(g.key) || g.name;
        pushTo(byGenre,canonical,film);
      }
    }

    if(film.year!==null){
      pushTo(byDecade,`${Math.floor(film.year/10)*10}s`,film);
    }

    if(isWatched){
      const companies=Array.isArray(meta?.production_companies) ? meta.production_companies : Array.isArray(meta?.entities?.companies) ? meta.entities.companies : [];
      for(const comp of companies){
        const cid=Number.isSafeInteger(comp?.id) && comp.id>0 ? 'id:'+comp.id : null;
        const cname=String(comp?.name || '').trim();
        const sKey=cid || (cname ? 'name:'+foldTitle(cname) : null);
        if(!sKey)continue;
        if(!studioFilmMap.has(sKey))studioFilmMap.set(sKey,[]);
        studioFilmMap.get(sKey).push(film);
      }
    }
  }

  const sortFilms=arr=>arr.sort((a,b)=>(b.rating ?? 0)-(a.rating ?? 0) || (b.favorite?1:0)-(a.favorite?1:0) || (b.year ?? 0)-(a.year ?? 0) || a.title.localeCompare(b.title));
  for(const bucket of [byDate,byMonth,byWeekday,byRating,byGenre,byDecade,byRuntime]){
    for(const items of Object.values(bucket))sortFilms(items);
  }

  const heatmapTitles=Object.create(null);
  for(const [dKey,items] of Object.entries(byDate)){
    const names=items.slice(0,3).map(f=>f.title);
    heatmapTitles[dKey]=names.join(', ')+(items.length>3 ? ` +${items.length-3}` : '');
  }

  const decadePosters=Object.create(null);
  for(const [decKey,items] of Object.entries(byDecade)){
    decadePosters[decKey]=items.filter(f=>f.poster_path).slice(0,3).map(f=>({poster_path:f.poster_path,title:f.title}));
  }

  const studioVisuals=Object.create(null);
  for(const s of (stats.topStudios || [])){
    const sKey=s.id ? 'id:'+s.id : 'name:'+foldTitle(s.name);
    const unique=new Map((studioFilmMap.get(sKey) || []).map(f=>[f.key,f]));
    const films=sortFilms([...unique.values()]);
    studioVisuals[sKey]={
      logo_path:s.logo_path || null,
      monogram:studioMonogram(s.name),
      posters:films.filter(f=>f.poster_path).slice(0,3).map(f=>({poster_path:f.poster_path,title:f.title})),
    };
  }

  const ratedTotal=stats.totals?.rated || 0;
  const ratingPeak=Math.max(0,...(stats.ratingDistribution || []).map(r=>r.count));
  const ratingLadder=[...(stats.ratingDistribution || [])].reverse().map(r=>({
    rating:r.rating,
    count:r.count,
    barWidth:r.count>0 && ratingPeak>0 ? Math.max(6,Math.round(r.count*100/ratingPeak)) : 0,
    sharePct:ratedTotal>0 ? Math.round(r.count*100/ratedTotal) : 0,
  }));

  return {
    drilldown:{by_date:byDate,by_month:byMonth,by_weekday:byWeekday,by_rating:byRating,by_genre:byGenre,by_decade:byDecade,by_runtime:byRuntime},
    heatmapTitles,
    decadePosters,
    studioVisuals,
    monthlyWave:buildMonthlyWave(stats.monthlyActivity || []),
    ratingLadder,
  };
}
