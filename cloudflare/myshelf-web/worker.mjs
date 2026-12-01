import {validatePerson} from './public/people-model.mjs';
import {upstreamURL} from '../watchlist-api/worker.js';
import {validateRecord, versions} from './public/sync-model.mjs';
import {nameAllowed} from './public/name-policy.mjs';
import {checkReviewText} from './public/content-policy.mjs';
import {socialQuery,decodeSocialCursor,socialPage} from './public/social-model.mjs';

const RELEASES='https://github.com/keremakcn/MyMovieList/releases/latest';
const encoder=new TextEncoder(), decoder=new TextDecoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const imagePath=/^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/;
const avatars=new Set(['luna','cocoa','sunshine','sage','coral','cloud','midnight','peach','sky','mocha','lilac','mint','cherry','gold','ocean','silver'].map(s=>'cat-'+s));
const escHtml=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function clip(text,max=190){const clean=String(text||'').replace(/\s+/g,' ').trim();return clean.length>max ? clean.slice(0,max-1).trimEnd()+'…' : clean;}
export function injectMeta(html,meta){
  if(!html.includes('</head>'))return html;
  let out=html.replace(/<title>[\s\S]*?<\/title>/i,`<title>${escHtml(meta.title)}</title>`);
  out=out.replace(/<meta\s+(?:property="og:(?:type|title|description|image|url)"|name="twitter:(?:card|title|description|image)")[^>]*>\s*/gi,'');
  const tags=[
    `<meta property="og:type" content="${escHtml(meta.type || 'website')}">`,
    `<meta property="og:url" content="${escHtml(meta.url)}">`,
    `<meta property="og:title" content="${escHtml(meta.title)}">`,
    `<meta property="og:description" content="${escHtml(meta.description)}">`,
    `<meta property="og:image" content="${escHtml(meta.image)}">`,
    `<meta name="twitter:card" content="${escHtml(meta.card || 'summary')}">`,
    `<meta name="twitter:title" content="${escHtml(meta.title)}">`,
    `<meta name="twitter:description" content="${escHtml(meta.description)}">`,
    `<meta name="twitter:image" content="${escHtml(meta.image)}">`,
  ].join('\n  ');
  return out.replace('</head>',`  ${tags}\n</head>`);
}
async function enrichEntityHtml(request,url,result){
  if(request.method!=='GET')return result;
  const match=url.pathname.match(/^\/(movie|person)\/([1-9]\d{0,9})\/?$/);
  if(!match)return result;
  const [,kind,id]=match;
  const acceptLang=(request.headers.get('Accept-Language') || '').toLowerCase();
  const lang=acceptLang.startsWith('tr') ? 'tr-TR' : 'en-US';
  try{
    const upstreamRes=await fetch(`https://api.myshelf.cloud/3/${kind}/${id}?language=${lang}`,{
      redirect:'manual',signal:AbortSignal.timeout(2500),
      headers:{Accept:'application/json'},cf:{cacheTtl:3600,cacheEverything:true},
    });
    if(!upstreamRes.ok)return result;
    const item=await upstreamRes.json();
    if(Number(item?.id)!==Number(id))return result;
    const html=await result.text();
    const canonical=`https://myshelf.cloud/${kind}/${id}`;
    let meta;
    if(kind==='movie'){
      const name=clip(item.title || item.original_title || '',120);
      if(!name)return new Response(html,result);
      const year=/^\d{4}-/.test(item.release_date || '') ? item.release_date.slice(0,4) : '';
      const hasPoster=imagePath.test(item.poster_path || '');
      meta={
        type:'video.movie',url:canonical,
        title:`${name}${year ? ` (${year})` : ''} · MyMovieList`,
        description:clip(item.overview) || (lang==='tr-TR' ? 'MyMovieList üzerinde filmi keşfet ve kişisel kütüphanene ekle.' : 'Discover and track this film in your private library on MyMovieList.'),
        image:hasPoster ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : 'https://myshelf.cloud/assets/logo.png',
        card:hasPoster ? 'summary_large_image' : 'summary',
      };
    } else {
      const name=clip(item.name || '',120);
      if(!name)return new Response(html,result);
      const hasProfile=imagePath.test(item.profile_path || '');
      meta={
        type:'profile',url:canonical,
        title:`${name} · MyMovieList`,
        description:clip(item.biography) || (lang==='tr-TR' ? 'MyMovieList üzerinde filmografisini keşfet.' : 'Explore filmography and credits on MyMovieList.'),
        image:hasProfile ? `https://image.tmdb.org/t/p/w500${item.profile_path}` : 'https://myshelf.cloud/assets/logo.png',
        card:hasProfile ? 'summary_large_image' : 'summary',
      };
    }
    const headers=new Headers(result.headers);
    headers.delete('Content-Length');
    return new Response(injectMeta(html,meta),{status:result.status,statusText:result.statusText,headers});
  }catch{return result;}
}
class Failure extends Error {constructor(code,status=400){super(code);this.code=code;this.status=status;}}
const security={
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https://image.tmdb.org data:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
};
function json(value,status=200,cookies=[]) {
  const headers=new Headers({...security,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  for (const c of cookies) headers.append('Set-Cookie',c);
  return new Response(JSON.stringify(value),{status,headers});
}
function cookieName(env,type) {return (env.DEVELOPMENT==='true' ? '' : '__Host-')+'myshelf_'+type;}
function cookie(env,type,value,age) {
  const sameSite=type==='google' ? 'Lax' : 'Strict';
  return `${cookieName(env,type)}=${value}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${age}${env.DEVELOPMENT==='true' ? '' : '; Secure'}`;
}
function readCookie(request,env,type) {
  return request.headers.get('Cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName(env,type)+'='))?.split('=').slice(1).join('=');
}
function b64(bytes) {return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');}
function hex(bytes) {return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
function unb64(value) {return Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));}
function hasGoogleDirect(env) {
  return Boolean((env.GOOGLE_CLIENT_ID || '').trim() && (env.GOOGLE_CLIENT_SECRET || '').trim());
}
async function sha256Bytes(text) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(text)));
}
async function key(env) {
  if (!/^[0-9a-f]{64}$/.test(env.SESSION_SECRET || '')) throw new Failure('setup_required',503);
  return crypto.subtle.importKey('raw',Uint8Array.from(env.SESSION_SECRET.match(/../g),h=>parseInt(h,16)),{name:'AES-GCM'},false,['encrypt','decrypt']);
}
export async function seal(env,payload,type) {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode('myshelf-v1:'+type)},await key(env),encoder.encode(JSON.stringify(payload)));
  return b64(iv)+'.'+b64(new Uint8Array(data));
}
async function openSealed(value,env,type,maxLen=7000) {
  if (!value || value.length>maxLen) return null;
  try {
    const [iv,data,...extra]=value.split('.'); if(extra.length || !iv || !data) return null;
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:encoder.encode('myshelf-v1:'+type)},await key(env),unb64(data));
    const result=JSON.parse(decoder.decode(plain));
    if(!(result.deadline>Date.now()))return null;
    return result;
  } catch {return null;}
}
async function open(request,env,type) {
  const result=await openSealed(readCookie(request,env,type),env,type);
  if (!result) return null;
  if(type==='google'){
    if(!/^[A-Za-z0-9_-]{43}$/.test(result.verifier || ''))return null;
    if(result.mode==='oidc' || result.mode==='native'){
      if(!/^[A-Za-z0-9_-]{43}$/.test(result.state || '') || !/^[A-Za-z0-9_-]{43}$/.test(result.nonce || ''))return null;
      if(result.mode==='native' && (!validNativeCallback(result.redirect_to) || !/^[A-Za-z0-9_-]{43}$/.test(result.code_challenge || '')))return null;
    }
    return result;
  }
  return uuid.test(result.user_id) ? result : null;
}
function validNativeCallback(raw) {
  if(typeof raw!=='string' || raw.length>256)return false;
  const m=/^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})\/account\/google\/callback\/([A-Za-z0-9_-]{16,128})$/.exec(raw);
  return Boolean(m && Number(m[1])<=65535);
}
function configured(env) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(env.SUPABASE_URL || '') || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.SUPABASE_PUBLISHABLE_KEY || '')) throw new Failure('setup_required',503);
}
const COMMUNITY_CODES=new Set([
  'empty_review','too_long','links_not_allowed','spam_not_allowed','moderation_blocked',
  'ugc_consent_required','choose_username','comment_banned','review_removed',
  'daily_review_limit','daily_feed_limit','daily_same_film_feed','daily_reply_limit','temporarily_limited',
  'blocked_user','cannot_report_own','cannot_block_self','forbidden','not_found',
]);
const COMMUNITY_LIMIT_CODES=new Set(['temporarily_limited','daily_review_limit','daily_feed_limit','daily_same_film_feed','daily_reply_limit']);
const COMMUNITY_FORBIDDEN_CODES=new Set(['comment_banned','forbidden','blocked_user','review_removed']);
async function upstream(env,path,body,token,method='POST') {
  configured(env);
  let response;
  try {
    response=await fetch(env.SUPABASE_URL+path,{method,redirect:'manual',signal:AbortSignal.timeout(12000),headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json',Accept:'application/json',...(token ? {Authorization:'Bearer '+token} : {})},body:body===undefined ? undefined : JSON.stringify(body)});
  } catch {throw new Failure('cloud_unavailable',503);}
  const raw=await response.text();
  if(raw.length>5*1024*1024) throw new Failure('invalid_response',502);
  let value; try{value=raw ? JSON.parse(raw) : {};}catch{throw new Failure('invalid_response',502);}
  if(!response.ok) {
    if(response.status===429 || response.status===402) throw new Failure('temporarily_limited',429);
    if(typeof value.message==='string' && COMMUNITY_CODES.has(value.message)) {
      const code=value.message;
      const st=COMMUNITY_LIMIT_CODES.has(code) ? 429 : COMMUNITY_FORBIDDEN_CODES.has(code) ? 403 : code==='not_found' ? 404 : 422;
      throw new Failure(code,st);
    }
    if(value.code==='22023') throw new Failure('invalid_fields',422);
    if(value.code==='PGRST202' || response.status===404) throw new Failure('setup_required',503);
    if(value.code==='otp_expired' || value.error_code==='otp_expired') throw new Failure('invalid_code',422);
    if(response.status===401) throw new Failure('sign_in_required',401);
    if(response.status===400 && path.startsWith('/auth/')) throw new Failure('check_credentials',422);
    throw new Failure('cloud_unavailable',503);
  }
  return value;
}
function session(value,deadline=Date.now()+30*86400000) {
  const user=value.user;
  if (!user || !uuid.test(user.id) || typeof user.email!=='string' || !value.access_token || !value.refresh_token || !Number.isInteger(value.expires_in) || value.expires_in<1 || value.expires_in>86400) throw new Failure('invalid_response',502);
  return {user_id:user.id,email:user.email,access:value.access_token,refresh:value.refresh_token,expires:Date.now()+value.expires_in*1000,deadline};
}
async function buildGoogleAuthorizeUrl(env,redirectUri,challenge,state,nonceHash) {
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search=new URLSearchParams({
    client_id:env.GOOGLE_CLIENT_ID.trim(),
    redirect_uri:redirectUri,
    response_type:'code',
    scope:'openid email profile',
    code_challenge:challenge,
    code_challenge_method:'S256',
    state,
    nonce:nonceHash,
    prompt:'select_account',
  });
  return url;
}
async function exchangeGoogleCodeForIdToken(env,code,verifier,redirectUri) {
  const params=new URLSearchParams({
    code,
    client_id:env.GOOGLE_CLIENT_ID.trim(),
    client_secret:env.GOOGLE_CLIENT_SECRET.trim(),
    redirect_uri:redirectUri,
    grant_type:'authorization_code',
    code_verifier:verifier,
  });
  let response;
  try {
    response=await fetch('https://oauth2.googleapis.com/token',{
      method:'POST',
      redirect:'manual',
      signal:AbortSignal.timeout(12000),
      headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},
      body:params.toString(),
    });
  } catch {throw new Failure('cloud_unavailable',503);}
  if(!response.ok)throw new Failure('check_credentials',422);
  let data;
  try {data=await response.json();} catch {throw new Failure('invalid_response',502);}
  if(!data || typeof data.id_token!=='string' || data.id_token.length<40 || data.id_token.length>16384) {
    throw new Failure('invalid_response',502);
  }
  return data.id_token;
}
async function beginGoogle(env,origin) {
  configured(env);
  const verifier=b64(crypto.getRandomValues(new Uint8Array(32)));
  const challenge=b64(await sha256Bytes(verifier));
  if(hasGoogleDirect(env)) {
    const state=b64(crypto.getRandomValues(new Uint8Array(32)));
    const nonce=b64(crypto.getRandomValues(new Uint8Array(32)));
    const nonceHash=hex(await sha256Bytes(nonce));
    const url=await buildGoogleAuthorizeUrl(env,origin+'/api/auth/google/callback',challenge,state,nonceHash);
    const pending=await seal(env,{mode:'oidc',verifier,state,nonce,deadline:Date.now()+600000},'google');
    return json({url:url.href},200,[cookie(env,'google',pending,600)]);
  }
  const url=new URL('/auth/v1/authorize',env.SUPABASE_URL);
  url.search=new URLSearchParams({provider:'google',redirect_to:origin+'/api/auth/google/callback',
    code_challenge:challenge,code_challenge_method:'s256'});
  const pending=await seal(env,{verifier,deadline:Date.now()+600000},'google');
  return json({url:url.href},200,[cookie(env,'google',pending,600)]);
}
async function beginNativeGoogle(request,env,url) {
  configured(env);
  await limit(request,env,true);
  const redirectTo=url.searchParams.get('redirect_to') || '';
  const codeChallenge=url.searchParams.get('code_challenge') || '';
  if(!validNativeCallback(redirectTo) || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) {
    throw new Failure('invalid_request',400);
  }
  if(!hasGoogleDirect(env)) {
    const fallback=new URL('/auth/v1/authorize',env.SUPABASE_URL);
    fallback.search=new URLSearchParams({provider:'google',redirect_to:redirectTo,code_challenge:codeChallenge,code_challenge_method:'s256'});
    return new Response(null,{status:302,headers:{...security,'Cache-Control':'no-store','Referrer-Policy':'no-referrer',Location:fallback.href}});
  }
  const verifier=b64(crypto.getRandomValues(new Uint8Array(32)));
  const challenge=b64(await sha256Bytes(verifier));
  const state=b64(crypto.getRandomValues(new Uint8Array(32)));
  const nonce=b64(crypto.getRandomValues(new Uint8Array(32)));
  const nonceHash=hex(await sha256Bytes(nonce));
  const authUrl=await buildGoogleAuthorizeUrl(env,url.origin+'/api/auth/google/callback',challenge,state,nonceHash);
  const pending=await seal(env,{mode:'native',verifier,state,nonce,redirect_to:redirectTo,code_challenge:codeChallenge,deadline:Date.now()+600000},'google');
  const headers=new Headers({...security,'Cache-Control':'no-store','Referrer-Policy':'no-referrer',Location:authUrl.href});
  headers.append('Set-Cookie',cookie(env,'google',pending,600));
  return new Response(null,{status:302,headers});
}
async function finishNativeGoogle(request,env) {
  configured(env);
  if(request.headers.get('X-MyShelf-Client')!=='native-v1') throw new Failure('invalid_origin',403);
  await limit(request,env,true);
  const input=await body(request);
  const ticket=typeof input.ticket==='string' ? input.ticket : '';
  const codeVerifier=typeof input.code_verifier==='string' ? input.code_verifier : '';
  if(!ticket || !/^[A-Za-z0-9_-]{43}$/.test(codeVerifier)) throw new Failure('check_credentials',422);
  const payload=await openSealed(ticket,env,'native-ticket',24000);
  if(!payload || typeof payload.id_token!=='string' || typeof payload.nonce!=='string' || typeof payload.code_challenge!=='string') {
    throw new Failure('check_credentials',422);
  }
  const actualChallenge=b64(await sha256Bytes(codeVerifier));
  if(actualChallenge!==payload.code_challenge) throw new Failure('check_credentials',422);
  const value=await upstream(env,'/auth/v1/token?grant_type=id_token',{provider:'google',id_token:payload.id_token,nonce:payload.nonce});
  session(value);
  return json(value,200);
}
async function finishGoogle(request,env,url) {
  const headers=new Headers({...security,'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
    Location:'/?google=failed'});
  const pending=await open(request,env,'google');
  const code=url.searchParams.get('code') || '';
  if(pending){
    headers.append('Set-Cookie',cookie(env,'google','',0));
    if(pending.mode==='native'){
      headers.set('Location',pending.redirect_to+'?error=access_denied');
      const state=url.searchParams.get('state') || '';
      if(!url.searchParams.has('error') && state===pending.state && /^[A-Za-z0-9_\/.-]{1,512}$/.test(code) && hasGoogleDirect(env)){
        try{
          await limit(request,env,true);
          const idToken=await exchangeGoogleCodeForIdToken(env,code,pending.verifier,url.origin+'/api/auth/google/callback');
          const ticket=await seal(env,{id_token:idToken,nonce:pending.nonce,code_challenge:pending.code_challenge,deadline:Date.now()+180000},'native-ticket');
          headers.set('Location',pending.redirect_to+'?code='+encodeURIComponent(ticket));
        }catch{
          // Return an opaque failure to the native callback without exposing provider details.
        }
      }
      return new Response(null,{status:303,headers});
    }
    if(pending.mode==='oidc'){
      const state=url.searchParams.get('state') || '';
      if(!url.searchParams.has('error') && state===pending.state && /^[A-Za-z0-9_\/.-]{1,512}$/.test(code) && hasGoogleDirect(env)){
        try{
          await limit(request,env,true);
          const idToken=await exchangeGoogleCodeForIdToken(env,code,pending.verifier,url.origin+'/api/auth/google/callback');
          const value=await upstream(env,'/auth/v1/token?grant_type=id_token',{provider:'google',id_token:idToken,nonce:pending.nonce});
          const signed=await seal(env,session(value),'session');
          headers.append('Set-Cookie',cookie(env,'session',signed,30*86400));
          headers.append('Set-Cookie',cookie(env,'flow','',0));
          headers.set('Location','/library');
        }catch{
          // Return to the login dialog without exposing codes or provider errors.
        }
      }
      return new Response(null,{status:303,headers});
    }
    if(!url.searchParams.has('error') && /^[a-zA-Z0-9_-]{1,256}$/.test(code)){
      try{
        await limit(request,env,true);
        const value=await upstream(env,'/auth/v1/token?grant_type=pkce',{auth_code:code,code_verifier:pending.verifier});
        const signed=await seal(env,session(value),'session');
        headers.append('Set-Cookie',cookie(env,'session',signed,30*86400));
        headers.append('Set-Cookie',cookie(env,'flow','',0));
        headers.set('Location','/library');
      }catch{
        // Return to the login dialog without exposing codes or provider errors.
      }
    }
  }
  return new Response(null,{status:303,headers});
}
async function active(request,env,cookies,scoped=true) {
  let value=await open(request,env,'session');
  if (!value) throw new Failure('sign_in_required',401);
  if (scoped && request.headers.get('X-MyShelf-Owner')!==value.user_id) throw new Failure('account_changed',409);
  if(value.expires<Date.now()+30000) {
    const refreshed=await upstream(env,'/auth/v1/token?grant_type=refresh_token',{refresh_token:value.refresh});
    const next=session(refreshed,value.deadline);
    if(next.user_id!==value.user_id) throw new Failure('invalid_response',502);
    value=next; cookies.push(cookie(env,'session',await seal(env,value,'session'),Math.max(1,Math.floor((value.deadline-Date.now())/1000))));
  }
  return value;
}
function email(value) {if(typeof value!=='string' || value.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Failure('invalid_email',422);return value.trim();}
function password(value) {if(typeof value!=='string' || value.length<8 || value.length>512) throw new Failure('invalid_password',422);return value;}
function profile(value) {
  if(!value || typeof value.display_name!=='string' || value.display_name.length>40 || !nameAllowed(value.display_name) || /[\x00-\x1f]/.test(value.display_name) || !avatars.has(value.avatar_id)) throw new Failure('invalid_fields',422);
  return {display_name:value.display_name.trim(),avatar_id:value.avatar_id};
}
function sanitizeProfile(value) {
  try {return profile(value?.mml_profile);} catch {return {display_name:'',avatar_id:'cat-luna'};}
}
async function body(request) {
  if(!request.headers.get('Content-Type')?.startsWith('application/json')) throw new Failure('invalid_request',415);
  if(Number(request.headers.get('Content-Length') || 0)>180000) throw new Failure('invalid_request',413);
  const raw=await request.text();if(encoder.encode(raw).length>180000) throw new Failure('invalid_request',413);
  try {const value=JSON.parse(raw);if(!value || typeof value!=='object' || Array.isArray(value))throw Error();return value;}catch{throw new Failure('invalid_request',400);}
}
async function limit(request,env,auth) {
  const binding=auth ? env.AUTH_LIMITER : env.API_LIMITER;
  if(!binding && env.DEVELOPMENT!=='true') throw new Failure('setup_required',503);
  if(binding && !(await binding.limit({key:request.headers.get('CF-Connecting-IP') || 'unknown'})).success) throw new Failure('temporarily_limited',429);
}
function parseCommunityCursor(raw,field) {
  if(!raw)return null;
  if(typeof raw!=='string' || raw.length>240)throw new Failure('invalid_request',400);
  let parsed;
  try{parsed=JSON.parse(decoder.decode(unb64(raw)));}catch{throw new Failure('invalid_request',400);}
  if(!parsed || typeof parsed!=='object' || typeof parsed[field]!=='string' || !uuid.test(parsed.id || ''))throw new Failure('invalid_request',400);
  return {[field]:parsed[field],id:parsed.id};
}
async function optionalAccessToken(request,env,cookies) {
  try {
    const s=await open(request,env,'session');
    if(!s)return undefined;
    const live=await active(request,env,cookies,false);
    return live.access;
  } catch {return undefined;}
}
async function api(request,env,url,cookies) {
  const path=url.pathname.slice(5);
  if(!['GET','POST'].includes(request.method)) throw new Failure('method_not_allowed',405);
  const readPath=path==='session' || path==='status' || path==='releases' || path==='social' || path==='reviews/movie' || path==='reviews/feed' || path==='blocks' || path.startsWith('catalog/');
  if(request.method!==(readPath ? 'GET' : 'POST'))throw new Failure('method_not_allowed',405);
  if(request.method==='POST' && (request.headers.get('Origin')!==url.origin || request.headers.get('X-MyShelf-Client')!=='web-v1')) throw new Failure('invalid_origin',403);
  await limit(request,env,path.startsWith('auth/'));
  if(path==='reviews/movie'){
    const rawId=url.searchParams.get('tmdb_id') || '';
    if(!/^[1-9]\d{0,9}$/.test(rawId))throw new Failure('invalid_request',400);
    const cursor=parseCommunityCursor(url.searchParams.get('cursor'),'created_at');
    const token=await optionalAccessToken(request,env,cookies);
    const data=await upstream(env,'/rest/v1/rpc/mml_movie_reviews',{p_tmdb_id:Number(rawId),p_cursor:cursor},token);
    return json(data,200,cookies);
  }
  if(path==='reviews/feed'){
    let query;
    try{query=socialQuery(url.searchParams.get('q') || '');}catch{throw new Failure('invalid_request',400);}
    const cursor=parseCommunityCursor(url.searchParams.get('cursor'),'shared_at');
    const token=await optionalAccessToken(request,env,cookies);
    const data=await upstream(env,'/rest/v1/rpc/mml_review_feed',{p_query:query,p_cursor:cursor},token);
    return json(data,200,cookies);
  }
  if(path==='blocks'){
    const s=await active(request,env,cookies,false);
    const data=await upstream(env,'/rest/v1/rpc/mml_list_blocked_users',{},s.access);
    return json(data,200,cookies);
  }
  if(path==='social'){
    let view,query,cursor;
    try{
      for(const key of url.searchParams.keys())if(!['view','q','cursor'].includes(key)||url.searchParams.getAll(key).length!==1)throw Error();
      view=url.searchParams.get('view') || 'people';if(!['people','week'].includes(view))throw Error();
      query=socialQuery(url.searchParams.get('q') || '');cursor=decodeSocialCursor(url.searchParams.get('cursor'),view,query);
    }catch{throw new Failure('invalid_request',400);}
    // Public opt-in projection only. Never forward a visitor's JWT, even while signed in.
    const raw=await upstream(env,'/rest/v1/rpc/mml_social_page',{p_view:view,p_query:query,p_cursor:cursor});
    try{return json(socialPage(raw,view));}catch{throw new Failure('invalid_response',502);}
  }
  if(path==='status' && request.method==='GET') {
    let timing=null;
    try{timing=await upstream(env,'/rest/v1/rpc/mml_time_sync_status',{});}catch(e){if(e.code!=='setup_required')throw e;}
    return json({field_sync:timing?.service==='mymovielist-field-sync',server_time:timing?.server_time || new Date().toISOString()},200);
  }
  if(path==='session' && request.method==='GET') {
    if(!await open(request,env,'session')) return json({user:null},200,[cookie(env,'session','',0)]);
    const s=await active(request,env,cookies,false);
    const user=await upstream(env,'/auth/v1/user',undefined,s.access,'GET');
    if(user.id!==s.user_id)throw new Failure('invalid_response',502);
    const handle=await upstream(env,'/rest/v1/rpc/mml_username_status',{},s.access);
    return json({user:{id:s.user_id,email:user.email,username:handle.username,profile:sanitizeProfile(user.user_metadata)}},200,cookies);
  }
  if(path.startsWith('catalog/') && request.method==='GET') {
    const candidate=new URL('https://api.myshelf.cloud/3/'+path.slice(8));candidate.search=url.search;
    const validated=upstreamURL(candidate);
    if(!validated || !/^(search\/movie|trending\/movie\/(day|week)|discover\/movie|(?:movie|person|company)\/[1-9]\d{0,9})$/.test(candidate.pathname.slice(3))) throw new Failure('invalid_request',400);
    let response;try{response=await fetch(candidate,{redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Accept:'application/json'}});}catch{throw new Failure('catalog_unavailable',503);}
    if(!response.ok)throw new Failure('catalog_unavailable',response.status===429 ? 429 : 503);
    const value=await response.json();return json(value);
  }
  if(path==='releases' && request.method==='GET') {
    const fallback={url:RELEASES,tag:null,assets:[]};
    try {
      const response=await fetch('https://api.github.com/repos/keremakcn/MyMovieList/releases/latest',{headers:{Accept:'application/vnd.github+json','User-Agent':'MyShelf-web'},redirect:'manual',signal:AbortSignal.timeout(7000),cf:{cacheTtl:300,cacheEverything:true}});
      if(!response.ok)return json(fallback);
      const value=await response.json();
      return json({url:RELEASES,tag:typeof value.tag_name==='string' ? value.tag_name.slice(0,40) : null,assets:(value.assets || []).filter(a=>/^https:\/\/github\.com\/keremakcn\/MyMovieList\/releases\/download\//.test(a.browser_download_url) && /\.(zip|exe|apk|dmg)$/.test(a.name)).slice(0,12).map(a=>({name:a.name.slice(0,140),url:a.browser_download_url}))});
    }catch{return json(fallback);}
  }
  const input=request.method==='POST' ? await body(request) : {};
  if(path==='auth/google/start')return beginGoogle(env,url.origin);
  if(path==='auth/signin') {
    const response=await upstream(env,'/auth/v1/token?grant_type=password',{email:email(input.email),password:password(input.password)});
    const s=session(response);return json({user:{id:s.user_id}},200,[cookie(env,'session',await seal(env,s,'session'),30*86400),cookie(env,'flow','',0),cookie(env,'google','',0)]);
  }
  if(path==='auth/begin-signup' || path==='auth/begin-recovery') {
    const address=email(input.email);
    await upstream(env,path.endsWith('signup') ? '/auth/v1/otp' : '/auth/v1/recover',path.endsWith('signup') ? {email:address,create_user:true,data:{mml_registration:'pending-v1'}} : {email:address});
    return json({sent:true},200,[cookie(env,'flow','',0)]);
  }
  if(path==='auth/verify') {
    if(!['signup','recovery'].includes(input.flow) || typeof input.code!=='string' || !/^\d{6,10}$/.test(input.code))throw new Failure('invalid_code',422);
    const result=await upstream(env,'/auth/v1/verify',{email:email(input.email),token:input.code,type:input.flow==='signup' ? 'email' : 'recovery'});
    const s=session(result,Date.now()+600000);
    if(input.flow==='signup' && result.user.user_metadata?.mml_registration!=='pending-v1')return json({existing:true},200,[cookie(env,'flow','',0)]);
    s.flow=input.flow;return json({verified:true,user_id:s.user_id},200,[cookie(env,'flow',await seal(env,s,'flow'),600)]);
  }
  if(path==='auth/claim-username' || path==='auth/complete-signup' || path==='auth/reset-password') {
    const flow=await open(request,env,'flow');
    if(!flow || flow.flow!==(path==='auth/reset-password' ? 'recovery' : 'signup'))throw new Failure('verify_first',401);
    if(path==='auth/claim-username') {
      if(typeof input.username!=='string' || !/^[a-z][a-z0-9_]{2,23}$/.test(input.username))throw new Failure('invalid_username',422);
      return json(await upstream(env,'/rest/v1/rpc/mml_claim_username',{p_username:input.username},flow.access));
    }
    if(path==='auth/reset-password') {
      await upstream(env,'/auth/v1/user',{password:password(input.password)},flow.access,'PUT');
      return json({updated:true},200,[cookie(env,'flow','',0)]);
    }
    const handle=await upstream(env,'/rest/v1/rpc/mml_username_status',{},flow.access);
    if(!handle.username)throw new Failure('choose_username',422);
    await upstream(env,'/auth/v1/user',{password:password(input.password),data:{mml_registration:'complete-v1',mml_profile:profile(input.profile)}},flow.access,'PUT');
    const response=await upstream(env,'/auth/v1/token?grant_type=refresh_token',{refresh_token:flow.refresh});
    const s=session(response);return json({user:{id:s.user_id}},200,[cookie(env,'session',await seal(env,s,'session'),30*86400),cookie(env,'flow','',0)]);
  }
  if(path==='auth/signout') {
    const s=await open(request,env,'session');
    if(s && request.headers.get('X-MyShelf-Owner')!==s.user_id)throw new Failure('account_changed',409);
    if(s)try{await upstream(env,'/auth/v1/logout?scope=local',{},s.access);}catch{}
    return json({signed_out:true},200,[cookie(env,'session','',0),cookie(env,'flow','',0),cookie(env,'google','',0)]);
  }
  const s=await active(request,env,cookies);
  let value;
  if(path==='people/push') {
    const op=input.operation;
    if(!op || !uuid.test(op.operation_id))throw new Failure('invalid_request');
    let record;try{const {operation_id,...fields}=op;record=validatePerson(fields);}catch{throw new Failure('invalid_fields',422);}
    value=await upstream(env,'/rest/v1/rpc/mml_write_person_favorite',{
      p_operation_id:op.operation_id,p_role:record.role,p_person_id:record.person_id,
      p_favorite:record.favorite,p_edited_at:record.edited_at},s.access);
  } else if(path==='people/pull') {
    if(!Number.isSafeInteger(input.cursor) || input.cursor<0)throw new Failure('invalid_request');
    value=await upstream(env,'/rest/v1/rpc/mml_pull_person_favorites',{p_cursor:input.cursor,p_limit:100},s.access);
  } else if(path==='sync/pull') {
    if(!Number.isSafeInteger(input.cursor) || input.cursor<0)throw new Failure('invalid_request');
    value=await upstream(env,input.timed===true ? '/rest/v1/rpc/mml_pull_changes_timed' : '/rest/v1/rpc/mml_pull_changes',{p_cursor:input.cursor,p_limit:100},s.access);
  } else if(path==='sync/push') {
    const op=input.operation;
    if(!op || !uuid.test(op.operation_id) || !Number.isSafeInteger(op.expected_revision) || op.expected_revision<0)throw new Failure('invalid_request');
    let data,clocks;try{data=validateRecord(op.record_key,op.data);clocks=versions(op.field_versions || {});}catch{throw new Failure('invalid_fields',422);}
    const payload={p_operation_id:op.operation_id,p_record_key:op.record_key,p_expected_revision:op.expected_revision,p_data:data};
    if(input.timed===true)payload.p_field_versions=clocks;
    value=await upstream(env,input.timed===true ? '/rest/v1/rpc/mml_push_change_timed' : '/rest/v1/rpc/mml_push_change',payload,s.access);
  } else if(path==='profile/update') {
    await upstream(env,'/auth/v1/user',{data:{mml_profile:profile(input.profile)}},s.access,'PUT');value={updated:true};
  } else if(path==='profile/setup') {
    const nextProfile=profile(input.profile);
    if(!nextProfile.display_name)throw new Failure('display_name_required',422);
    const currentHandle=await upstream(env,'/rest/v1/rpc/mml_username_status',{},s.access);
    let finalUsername=currentHandle?.username || null;
    if(!finalUsername){
      const raw=typeof input.username==='string' ? input.username.trim().toLowerCase() : '';
      if(!/^[a-z][a-z0-9_]{2,23}$/.test(raw))throw new Failure('invalid_username',422);
      const claimed=await upstream(env,'/rest/v1/rpc/mml_claim_username',{p_username:raw},s.access);
      if(claimed?.status==='taken')throw new Failure('username_taken',409);
      finalUsername=claimed?.username || raw;
    }
    await upstream(env,'/auth/v1/user',{data:{mml_registration:'complete-v1',mml_profile:nextProfile}},s.access,'PUT');
    value={updated:true,username:finalUsername,profile:nextProfile};
  } else if(path==='profile/sharing-status') {
    try{value=await upstream(env,'/rest/v1/rpc/mml_showcase_owner_status',{},s.access);}
    catch(error){if(error.code!=='setup_required')throw error;value=await upstream(env,'/rest/v1/rpc/mml_sharing_status',{},s.access);}
  }
  else if(path==='profile/share') {
    if(!uuid.test(input.operation_id) || !Number.isSafeInteger(input.expected_revision) || input.expected_revision<0 || !['publish','update','unpublish'].includes(input.action))throw new Failure('invalid_request');
    value=await upstream(env,'/rest/v1/rpc/mml_write_showcase',{p_operation_id:input.operation_id,p_expected_revision:input.expected_revision,p_action:input.action,p_payload:input.payload},s.access);
  } else if(path==='reviews/upsert') {
    const tmdbId=Number(input.tmdb_id);
    if(!Number.isSafeInteger(tmdbId) || tmdbId<1 || tmdbId>9999999999)throw new Failure('invalid_request');
    const rating=input.rating===null || input.rating===undefined || input.rating==='' ? null : Number(input.rating);
    if(rating!==null && (!Number.isInteger(rating) || rating<1 || rating>10))throw new Failure('invalid_fields',422);
    const verdict=checkReviewText(input.body,{maxLength:1000});
    if(!verdict.ok)throw new Failure(verdict.code,422);
    value=await upstream(env,'/rest/v1/rpc/mml_upsert_movie_review',{
      p_tmdb_id:tmdbId,p_body:verdict.cleaned,p_is_spoiler:Boolean(input.is_spoiler),
      p_rating:rating,p_share_to_feed:Boolean(input.share_to_feed),p_accept_ugc:Boolean(input.accept_ugc),
    },s.access);
  } else if(path==='reviews/feed-post') {
    const tmdbId=Number(input.tmdb_id);
    if(!Number.isSafeInteger(tmdbId) || tmdbId<1 || tmdbId>9999999999)throw new Failure('invalid_request');
    const rating=input.rating===null || input.rating===undefined || input.rating==='' ? null : Number(input.rating);
    if(rating!==null && (!Number.isInteger(rating) || rating<1 || rating>10))throw new Failure('invalid_fields',422);
    const verdict=checkReviewText(input.body,{maxLength:1000});
    if(!verdict.ok)throw new Failure(verdict.code,422);
    value=await upstream(env,'/rest/v1/rpc/mml_create_feed_post',{
      p_tmdb_id:tmdbId,p_body:verdict.cleaned,p_is_spoiler:Boolean(input.is_spoiler),
      p_rating:rating,p_accept_ugc:Boolean(input.accept_ugc),
    },s.access);
  } else if(path==='reviews/delete') {
    if(!uuid.test(input.review_id || ''))throw new Failure('invalid_request');
    value=await upstream(env,'/rest/v1/rpc/mml_delete_movie_review',{p_review_id:input.review_id},s.access);
  } else if(path==='reviews/reply') {
    if(!uuid.test(input.review_id || ''))throw new Failure('invalid_request');
    const origin=input.origin==='feed' ? 'feed' : 'detail';
    const verdict=checkReviewText(input.body,{maxLength:500});
    if(!verdict.ok)throw new Failure(verdict.code,422);
    value=await upstream(env,'/rest/v1/rpc/mml_create_review_reply',{
      p_review_id:input.review_id,p_body:verdict.cleaned,p_is_spoiler:Boolean(input.is_spoiler),
      p_origin:origin,p_accept_ugc:Boolean(input.accept_ugc),
    },s.access);
  } else if(path==='reviews/reply-delete') {
    if(!uuid.test(input.reply_id || ''))throw new Failure('invalid_request');
    value=await upstream(env,'/rest/v1/rpc/mml_delete_review_reply',{p_reply_id:input.reply_id},s.access);
  } else if(path==='reviews/like') {
    if(!uuid.test(input.review_id || ''))throw new Failure('invalid_request');
    value=await upstream(env,'/rest/v1/rpc/mml_toggle_review_like',{p_review_id:input.review_id},s.access);
  } else if(path==='reviews/report') {
    if(!['review','reply'].includes(input.target_type) || !uuid.test(input.target_id || '') || !['unmarked_spoiler','hate_speech','profanity','spam','other'].includes(input.reason))throw new Failure('invalid_request');
    const details=typeof input.details==='string' ? input.details.replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,300) : '';
    value=await upstream(env,'/rest/v1/rpc/mml_report_community_content',{
      p_target_type:input.target_type,p_target_id:input.target_id,p_reason:input.reason,p_details:details,
    },s.access);
  } else if(path==='blocks/set') {
    const uname=typeof input.username==='string' ? input.username.trim().toLowerCase() : '';
    if(!/^[a-z][a-z0-9_]{2,23}$/.test(uname))throw new Failure('invalid_username',422);
    value=await upstream(env,'/rest/v1/rpc/mml_set_user_block',{p_username:uname,p_blocked:input.blocked!==false},s.access);
  } else throw new Failure('not_found',404);
  return json(value,200,cookies);
}
export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    const cookies=[];
    try {
      if(request.method==='GET' && url.pathname==='/api/auth/google/callback')return await finishGoogle(request,env,url);
      if(request.method==='GET' && url.pathname==='/api/auth/google/native/start')return await beginNativeGoogle(request,env,url);
      if(request.method==='POST' && url.pathname==='/api/auth/google/native/exchange')return await finishNativeGoogle(request,env);
      if(url.pathname.startsWith('/api/'))return await api(request,env,url,cookies);
      if(request.method!=='GET' && request.method!=='HEAD')throw new Failure('method_not_allowed',405);
      if(url.pathname.startsWith('/u/'))return fetch(new Request('https://profiles.myshelf.cloud'+url.pathname+url.search,{method:request.method}));
      const appRoute=/^\/(?:discover|library|stats|account|feed|profile|people|recommendations|social|(?:movie|person)\/[1-9]\d{0,9})?\/?$/.test(url.pathname);
      const target=new URL(request.url);if(appRoute)target.pathname='/index.html';if(url.pathname==='/credits')target.pathname='/credits.html';if(url.pathname==='/terms')target.pathname='/terms.html';if(url.pathname==='/privacy')target.pathname='/privacy.html';
      const result=await env.ASSETS.fetch(new Request(target,{method:request.method}));
      const enriched=appRoute ? await enrichEntityHtml(request,url,result) : result;
      const response=new Response(enriched.body,enriched);
      for(const [k,v] of Object.entries(security))response.headers.set(k,v);
      response.headers.set('Cache-Control',/\.(html|mjs|js|css)$/.test(target.pathname) ? 'no-cache' : 'public, max-age=3600');
      return response;
    } catch(error) {
      return json({error:error instanceof Failure ? error.code : 'service_unavailable'},error instanceof Failure ? error.status : 503,cookies);
    }
  },
};
