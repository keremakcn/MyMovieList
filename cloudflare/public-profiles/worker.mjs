// Read-only public showcase site. No Auth sessions, personal writes or open proxy.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USERNAME = /^[a-z][a-z0-9_]{2,23}$/;
const AVATARS = new Set(['luna','cocoa','sunshine','sage','coral','cloud','midnight','peach','sky','mocha','lilac','mint','cherry','gold','ocean','silver'].map(x=>'cat-'+x));
const SAFE_IMAGE = /^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/i;
const LATIN_TITLE = /^[\u0000-\u024F\u1E00-\u1EFF\u2000-\u206F\s\d!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~°®™©]+$/;
const OPTIONAL_ID_LISTS = ['favorite_actors','favorite_directors','top_studios'];
const security = {
  'Cache-Control': 'no-store', 'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer', 'X-Frame-Options':'DENY', 'X-Robots-Tag':'noindex, nofollow',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' https://image.tmdb.org; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
};
const json = (value,status=200) => new Response(JSON.stringify(value),{status,headers:{...security,'Content-Type':'application/json; charset=utf-8'}});
const exact = (value,keys) => value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).sort().join(',') === [...keys].sort().join(',');
const integer = (n,min=0,max=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n>=min && n<=max;
function validateIdList(list,label) {
  if (!Array.isArray(list) || list.length>6) throw Error('Invalid '+label);
  const seen=new Set();
  for (const id of list) {
    if (!integer(id,1,9999999999) || seen.has(id)) throw Error('Invalid '+label);
    seen.add(id);
  }
}
function validateShelves(list) {
  if (!Array.isArray(list) || list.length>5) throw Error('Invalid shelves');
  for (const sh of list) {
    if (!exact(sh,['name','films']) || typeof sh.name!=='string' || /[\u0000-\u001f\u007f]/.test(sh.name)) throw Error('Invalid shelf');
    const name=sh.name.trim();
    if (!name || [...name].length>40) throw Error('Invalid shelf name');
    if (!Array.isArray(sh.films) || sh.films.length>24) throw Error('Invalid shelf films');
    const seen=new Set();
    for (const film of sh.films) {
      if ((!exact(film,['tmdb_id']) && !exact(film,['tmdb_id','rating'])) ||
          !integer(film.tmdb_id,1,9999999999) || seen.has(film.tmdb_id) ||
          ('rating' in film && !integer(film.rating,1,10))) throw Error('Invalid shelf film');
      seen.add(film.tmdb_id);
    }
  }
}
export function validateProfile(v) {
  if (exact(v,['found']) && v.found===false) return v;
  if (!v || typeof v!=='object' || Array.isArray(v)) throw Error('Invalid projection');
  const fields=['found','share_id','display_name','avatar_id','films'];
  if (Object.hasOwn(v,'username')) {
    if (typeof v.username!=='string' || !USERNAME.test(v.username)) throw Error('Invalid username');
    fields.push('username');
  }
  if (Object.hasOwn(v,'country_code')) {
    if (typeof v.country_code!=='string' || !/^[A-Z]{2}$/.test(v.country_code)) throw Error('Invalid country_code');
    fields.push('country_code');
  }
  if (Object.hasOwn(v,'bio')) {
    if (typeof v.bio!=='string' || /[\u0000-\u001f\u007f]/.test(v.bio)) throw Error('Invalid bio');
    const cleanBio=v.bio.trim();
    if (!cleanBio || [...cleanBio].length>160) throw Error('Invalid bio');
    fields.push('bio');
  }
  if (Object.hasOwn(v,'counts')) fields.push('counts');
  for (const key of OPTIONAL_ID_LISTS) {
    if (Object.hasOwn(v,key)) {
      validateIdList(v[key],key);
      fields.push(key);
    }
  }
  if (Object.hasOwn(v,'shelves')) {
    validateShelves(v.shelves);
    fields.push('shelves');
  }
  if (!exact(v,fields) || v.found!==true || !UUID.test(v.share_id) ||
      typeof v.display_name!=='string' || [...v.display_name].length>40 || /[\u0000-\u001f\u007f]/.test(v.display_name) ||
      !AVATARS.has(v.avatar_id) || !Array.isArray(v.films) || v.films.length>6) throw Error('Invalid projection');
  const seen=new Set();
  for (const film of v.films) {
    if ((!exact(film,['tmdb_id']) && !exact(film,['tmdb_id','rating'])) ||
        !integer(film.tmdb_id,1,9999999999) || seen.has(film.tmdb_id) ||
        ('rating' in film && !integer(film.rating,1,10))) throw Error('Invalid film');
    seen.add(film.tmdb_id);
  }
  if (Object.hasOwn(v,'counts') && (!exact(v.counts,['total','watched','favorites','watchlist']) ||
    !Object.values(v.counts).every(n=>integer(n)) || v.counts.watched+v.counts.watchlist!==v.counts.total ||
    v.counts.favorites>v.counts.total)) throw Error('Invalid counts');
  return v;
}
function displayMovieTitle(raw,fallback) {
  const origLang=typeof raw.original_language==='string' ? raw.original_language.trim().toLowerCase() : '';
  const orig=typeof raw.original_title==='string' ? raw.original_title.trim() : '';
  const localized=typeof raw.title==='string' ? raw.title.trim() : '';
  if (!origLang) return (localized || orig || fallback).slice(0,300);
  if (origLang==='tr') return (orig || localized || fallback).slice(0,300);
  if (orig && LATIN_TITLE.test(orig)) return orig.slice(0,300);
  return (localized || orig || fallback).slice(0,300);
}
async function bounded(response,limit) {
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw Error('Upstream unavailable');
  const reader=response.body.getReader(); let length=0; const chunks=[];
  try {
    for (;;) { const {value,done}=await reader.read(); if(done)break; length+=value.length;
      if(length>limit)throw Error('Response too large'); chunks.push(value); }
  } finally { await reader.cancel().catch(()=>{}); }
  const bytes=new Uint8Array(length); let offset=0;
  for (const part of chunks) { bytes.set(part,offset); offset+=part.length; }
  return JSON.parse(new TextDecoder().decode(bytes));
}
async function batchMap(items,size,fn) {
  const out=[];
  for (let i=0;i<items.length;i+=size) {
    out.push(...await Promise.all(items.slice(i,i+size).map(fn)));
  }
  return out;
}
async function metadata(id,locale) {
  const url=`https://api.myshelf.cloud/3/movie/${id}?language=${locale==='tr'?'tr-TR':'en-US'}`;
  const key=new Request(url), cache=globalThis.caches?.default;
  try {
    let response=await cache?.match(key);
    if(!response) {
      response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(8000)});
      const raw=await bounded(response,256*1024);
      if(raw.id!==id)throw Error('Wrong film');
      let posterPath=SAFE_IMAGE.test(raw.poster_path||'')?raw.poster_path:null;
      const origLang=typeof raw.original_language==='string'?raw.original_language.trim().toLowerCase():'';
      if(origLang==='tr' && locale!=='tr') {
        try {
          const trRes=await fetch(`https://api.myshelf.cloud/3/movie/${id}?language=tr-TR`,{redirect:'manual',signal:AbortSignal.timeout(8000)});
          const trRaw=await bounded(trRes,256*1024);
          if(trRaw.id===id && SAFE_IMAGE.test(trRaw.poster_path||'')) posterPath=trRaw.poster_path;
        } catch (_) {}
      }
      const value={title:displayMovieTitle(raw,'#'+id),
        year:/^\d{4}-/.test(raw.release_date||'')?Number(raw.release_date.slice(0,4)):null,
        poster_path:posterPath,
        backdrop_path:SAFE_IMAGE.test(raw.backdrop_path||'')?raw.backdrop_path:null};
      if(cache)await cache.put(key,new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=3600'}}));
      return value;
    }
    return await response.json();
  } catch (_) { return {title:'#'+id,year:null,poster_path:null,backdrop_path:null}; }
}
async function personMetadata(id,locale) {
  const url=`https://api.myshelf.cloud/3/person/${id}?language=${locale==='tr'?'tr-TR':'en-US'}`;
  const key=new Request(url), cache=globalThis.caches?.default;
  try {
    let response=await cache?.match(key);
    if(!response) {
      response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(8000)});
      const raw=await bounded(response,256*1024);
      if(raw.id!==id)throw Error('Wrong person');
      const name=typeof raw.name==='string' && raw.name.trim() ? raw.name.trim().slice(0,200) : null;
      const profile_path=SAFE_IMAGE.test(raw.profile_path||'') ? raw.profile_path : null;
      const value={id,name,profile_path};
      if(cache)await cache.put(key,new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=3600'}}));
      return value;
    }
    return await response.json();
  } catch (_) { return {id,name:null,profile_path:null}; }
}
async function companyMetadata(id) {
  const url=`https://api.myshelf.cloud/3/company/${id}`;
  const key=new Request(url), cache=globalThis.caches?.default;
  try {
    let response=await cache?.match(key);
    if(!response) {
      response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(8000)});
      const raw=await bounded(response,256*1024);
      if(raw.id!==id)throw Error('Wrong company');
      const name=typeof raw.name==='string' && raw.name.trim() ? raw.name.trim().slice(0,200) : null;
      const logo_path=SAFE_IMAGE.test(raw.logo_path||'') ? raw.logo_path : null;
      const value={id,name,logo_path};
      if(cache)await cache.put(key,new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=3600'}}));
      return value;
    }
    return await response.json();
  } catch (_) { return {id,name:null,logo_path:null}; }
}
async function followCounts(env,username) {
  if(!username || !USERNAME.test(username)) return null;
  try {
    const res=await fetch(env.SUPABASE_URL+'/rest/v1/rpc/mml_follow_status',{
      method:'POST',redirect:'manual',signal:AbortSignal.timeout(4500),
      headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({p_username:username})
    });
    const raw=await bounded(res,8192);
    if(raw && integer(raw.follower_count) && integer(raw.following_count)) {
      return {followers:raw.follower_count,following:raw.following_count};
    }
  } catch (_) {}
  return null;
}
export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if(!['GET','HEAD'].includes(request.method))return json({error:'method_not_allowed'},405);
    let response;
    const match=url.pathname.match(/^\/(?:api\/profiles|u\/_api)\/([^/]+)$/);
    if(match) {
      const key=match[1].toLowerCase(), legacy=UUID.test(key);
      if((!legacy && !USERNAME.test(key)) || url.searchParams.size>1 || [...url.searchParams.keys()].some(k=>k!=='language'))return json({found:false},404);
      const locale=url.searchParams.get('language')||'en';
      if(!['en','tr'].includes(locale))return json({error:'invalid_language'},400);
      if(!env.PROFILE_LIMITER)return json({error:'service_unavailable'},503);
      let limited;
      try { limited=await env.PROFILE_LIMITER.limit({key:request.headers.get('CF-Connecting-IP')||'unknown'}); }
      catch (_) { return json({error:'service_unavailable'},503); }
      if(!limited.success)return json({error:'try_later'},429);
      try {
        // Fixed provider and RPC. Client-supplied URLs, keys and auth never forwarded.
        if(env.SUPABASE_URL!=='https://qiztpurcgtlfvvvjmpma.supabase.co' || !env.SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_'))throw Error('Configuration');
        const upstream=await fetch(env.SUPABASE_URL+'/rest/v1/rpc/'+(legacy?'mml_public_profile':'mml_public_profile_by_username'),{
          method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),
          headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},
          body:JSON.stringify(legacy?{p_share_id:key}:{p_username:key})
        });
        const value=validateProfile(await bounded(upstream,32768));
        if(!value.found)return json({found:false},404);
        if(legacy?value.share_id.toLowerCase()!==key:value.username!==key)throw Error('Wrong profile');
        // Read visibility on every visit, then hydrate anonymous catalog metadata in small batches.
        const uniqueMovieIds=[...new Set([
          ...value.films.map(f=>f.tmdb_id),
          ...((value.shelves||[]).flatMap(sh=>sh.films.map(f=>f.tmdb_id)))
        ])];
        const [movieMetaEntries,followData]=await Promise.all([
          batchMap(uniqueMovieIds,6,async id=>[id,await metadata(id,locale)]),
          value.username ? followCounts(env,value.username) : Promise.resolve(null)
        ]);
        const movieMeta=new Map(movieMetaEntries);
        const films=value.films.map(film=>({...film,...movieMeta.get(film.tmdb_id)}));
        const hydrated={...value,films};
        if(followData) hydrated.follow_counts=followData;
        if(Object.hasOwn(value,'shelves')) {
          hydrated.shelves=value.shelves.map(sh=>({
            name:sh.name,
            films:sh.films.map(film=>({...film,...movieMeta.get(film.tmdb_id)}))
          }));
        }
        const uniquePeople=[...new Set([...(value.favorite_actors||[]),...(value.favorite_directors||[])])];
        if(uniquePeople.length) {
          const people=new Map((await batchMap(uniquePeople,3,id=>personMetadata(id,locale))).map(p=>[p.id,p]));
          if(Object.hasOwn(value,'favorite_actors')) hydrated.favorite_actors=value.favorite_actors.map(id=>people.get(id));
          if(Object.hasOwn(value,'favorite_directors')) hydrated.favorite_directors=value.favorite_directors.map(id=>people.get(id));
        }
        if(Object.hasOwn(value,'top_studios') && value.top_studios.length) {
          hydrated.top_studios=await batchMap(value.top_studios,3,id=>companyMetadata(id));
        }
        response=json(hydrated);
      } catch (_) { response=json({error:'service_unavailable'},503); }
    } else {
      const path=url.pathname.replace(/^\/u\/_assets\//,'/');
      const name=url.pathname.match(/^\/u\/([^/]+)$/)?.[1];
      const shell=url.pathname==='/' || url.pathname==='/u/' || (name && (UUID.test(name) || USERNAME.test(name.toLowerCase())));
      const avatar=path.match(/^\/avatars\/(cat-[a-z]+)\.svg$/);
      if(!shell && !['/app.js','/style.css','/logo.png'].includes(path) && !(avatar && AVATARS.has(avatar[1])))return json({found:false},404);
      if(!env.ASSETS)return json({error:'service_unavailable'},503);
      const asset=new URL(url); asset.pathname=shell?'/index.html':path; asset.search='';
      const result=await env.ASSETS.fetch(new Request(asset,{method:request.method}));
      response=new Response(result.body,result);
      for(const [key,value] of Object.entries(security))response.headers.set(key,value);
    }
    return request.method==='HEAD'?new Response(null,response):response;
  }
};
