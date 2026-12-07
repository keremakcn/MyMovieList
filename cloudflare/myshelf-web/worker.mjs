import {validatePerson} from './public/people-model.mjs';
import {upstreamURL} from '../watchlist-api/worker.js';
import {validateRecord, versions} from './public/sync-model.mjs';
import {nameAllowed,normalizeUsername} from './public/name-policy.mjs';
import {checkReviewText,checkProfileBio} from './public/content-policy.mjs';
import {socialQuery,decodeSocialCursor,socialPage} from './public/social-model.mjs';
import {translatePostText} from './translate.mjs';
import {parseAcceptLanguage,tmdbLang,giphyLang,normalizeLang} from './public/locales-meta.mjs';

const RELEASES='https://github.com/keremakcn/MyMovieList/releases/latest';
const ASSET_LINKS=JSON.stringify([
  {
    relation:['delegate_permission/common.get_login_creds'],
    target:{
      namespace:'web',
      site:'https://myshelf.cloud',
    },
  },
  {
    relation:['delegate_permission/common.handle_all_urls','delegate_permission/common.get_login_creds'],
    target:{
      namespace:'android_app',
      package_name:'cloud.myshelf.mymovielist',
      sha256_cert_fingerprints:[
        '19:75:9D:1D:8B:3D:44:CF:3C:FB:18:A2:36:BC:87:07:88:12:4A:10:E3:7C:AF:12:B0:F3:5B:97:E9:6E:44:E9',
        'A6:40:53:DF:9B:3C:7E:4E:27:A3:DB:7D:8E:10:7C:D7:82:1C:09:11:EF:46:49:B4:89:51:67:B4:FA:92:D2:16',
      ],
    },
  },
],null,2);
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
const OG_MOVIE_DESC={
  en:'Discover and track this film in your private library on MyMovieList.',
  tr:'MyMovieList üzerinde filmi keşfet ve kişisel kütüphanene ekle.',
  es:'Descubre y guarda esta película en tu biblioteca personal de MyMovieList.',
  de:'Entdecke und speichere diesen Film in deiner privaten Bibliothek auf MyMovieList.',
  pt:'Descubra e acompanhe este filme na sua biblioteca pessoal do MyMovieList.',
  fr:'Découvrez et suivez ce film dans votre bibliothèque personnelle sur MyMovieList.',
  it:'Scopri e aggiungi questo film alla tua libreria personale su MyMovieList.',
  sv:'Upptäck och spara den här filmen i ditt personliga bibliotek på MyMovieList.',
};
const OG_PERSON_DESC={
  en:'Explore filmography and credits on MyMovieList.',
  tr:'MyMovieList üzerinde filmografisini keşfet.',
  es:'Explora su filmografía y créditos en MyMovieList.',
  de:'Entdecke Filmografie und Werke auf MyMovieList.',
  pt:'Explore filmografia e créditos no MyMovieList.',
  fr:'Explorez la filmographie et les crédits sur MyMovieList.',
  it:'Esplora filmografia e crediti su MyMovieList.',
  sv:'Utforska filmografi och medverkan på MyMovieList.',
};
const HANDOFF_COPY={
  en:{okT:'Sign-in ready',errT:'Sign-in cancelled',okS:'Returning you to MyMovieList. Tap the button below if the app does not open automatically.',errS:'Return to the app to try again.',cta:'Return to MyMovieList'},
  tr:{okT:'Giriş tamamlandı',errT:'Giriş tamamlanamadı',okS:'MyMovieList uygulamasına yönlendiriliyorsun. Otomatik açılmazsa aşağıdaki butona dokun.',errS:'Uygulamaya dönüp tekrar deneyebilirsin.',cta:'MyMovieList’e dön'},
  es:{okT:'Inicio de sesión listo',errT:'Inicio de sesión cancelado',okS:'Volviendo a MyMovieList. Toca el botón si la app no se abre automáticamente.',errS:'Vuelve a la app para intentarlo de nuevo.',cta:'Volver a MyMovieList'},
  de:{okT:'Anmeldung bereit',errT:'Anmeldung abgebrochen',okS:'Du wirst zu MyMovieList zurückgeleitet. Tippe unten, falls sich die App nicht automatisch öffnet.',errS:'Kehre zur App zurück und versuche es erneut.',cta:'Zurück zu MyMovieList'},
  pt:{okT:'Login pronto',errT:'Login cancelado',okS:'Voltando ao MyMovieList. Toque no botão abaixo se o app não abrir automaticamente.',errS:'Volte ao app para tentar novamente.',cta:'Voltar ao MyMovieList'},
  fr:{okT:'Connexion prête',errT:'Connexion annulée',okS:'Retour vers MyMovieList. Touchez le bouton ci-dessous si l’application ne s’ouvre pas automatiquement.',errS:'Revenez dans l’application pour réessayer.',cta:'Retourner sur MyMovieList'},
  it:{okT:'Accesso pronto',errT:'Accesso annullato',okS:'Ritorno a MyMovieList. Tocca il pulsante qui sotto se l’app non si apre automaticamente.',errS:'Torna all’app per riprovare.',cta:'Torna a MyMovieList'},
  sv:{okT:'Inloggning klar',errT:'Inloggning avbruten',okS:'Återvänder till MyMovieList. Tryck på knappen nedan om appen inte öppnas automatiskt.',errS:'Gå tillbaka till appen för att försöka igen.',cta:'Tillbaka till MyMovieList'},
};

async function enrichEntityHtml(request,url,result){
  if(request.method!=='GET')return result;
  const match=url.pathname.match(/^\/(movie|person)\/([1-9]\d{0,9})\/?$/);
  if(!match)return result;
  const [,kind,id]=match;
  const uiLang=parseAcceptLanguage(request.headers.get('Accept-Language'));
  const lang=tmdbLang(uiLang);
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
        description:clip(item.overview) || OG_MOVIE_DESC[uiLang] || OG_MOVIE_DESC.en,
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
        description:clip(item.biography) || OG_PERSON_DESC[uiLang] || OG_PERSON_DESC.en,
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
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https://image.tmdb.org https://*.giphy.com https://static.klipy.com data:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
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
  const local=/^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})\/account\/google\/callback\/([A-Za-z0-9_-]{16,128})$/.exec(raw);
  if(local)return Number(local[1])<=65535;
  return /^https:\/\/myshelf\.cloud\/auth\/app-callback\/([A-Za-z0-9_-]{16,128})$/.test(raw);
}
function renderAppCallbackHandoff(request,url) {
  const m=/^\/auth\/app-callback\/([A-Za-z0-9_-]{16,128})$/.exec(url.pathname);
  if(!m)return new Response('Not found',{status:404,headers:{...security,'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
  const key=m[1];
  const rawCode=url.searchParams.get('code') || '';
  const hasCode=!url.searchParams.has('error') && /^[A-Za-z0-9_.-]{1,4096}$/.test(rawCode);
  const deepLink=`cloud.myshelf.mymovielist://auth/google/callback/${key}`+(hasCode ? `?code=${encodeURIComponent(rawCode)}` : '?error=access_denied');
  const uiLang=parseAcceptLanguage(request.headers.get('Accept-Language'));
  const hc=HANDOFF_COPY[uiLang] || HANDOFF_COPY.en;
  const title=hasCode ? hc.okT : hc.errT;
  const sub=hasCode ? hc.okS : hc.errS;
  const cta=hc.cta;
  const html=`<!doctype html><html lang="${uiLang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=${escHtml(deepLink)}"><title>${escHtml(title)} · MyMovieList</title><link rel="stylesheet" href="/style.css"></head><body class="app-handoff-body"><main class="app-handoff-card"><img src="/assets/logo.png" width="52" height="52" alt=""><h1>${escHtml(title)}</h1><p>${escHtml(sub)}</p><a class="button app-handoff-btn" href="${escHtml(deepLink)}">${escHtml(cta)}</a></main></body></html>`;
  return new Response(request.method==='HEAD' ? null : html,{
    status:200,
    headers:{...security,'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer'},
  });
}
function configured(env) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(env.SUPABASE_URL || '') || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.SUPABASE_PUBLISHABLE_KEY || '')) throw new Failure('setup_required',503);
}
const COMMUNITY_CODES=new Set([
  'empty_review','empty_message','too_long','links_not_allowed','spam_not_allowed','moderation_blocked',
  'ugc_consent_required','choose_username','comment_banned','review_removed',
  'daily_review_limit','daily_feed_limit','daily_same_film_feed','daily_reply_limit','temporarily_limited',
  'blocked_user','cannot_report_own','cannot_block_self','cannot_follow_self','cannot_dm_self',
  'dm_mutual_required','dm_closed','invalid_gif','forbidden','not_found',
]);
const COMMUNITY_LIMIT_CODES=new Set(['temporarily_limited','daily_review_limit','daily_feed_limit','daily_same_film_feed','daily_reply_limit']);
const DEFAULT_COMMUNITY_LIMITS={is_founder:false,feed_max_length:600,review_max_length:1000,reply_max_length:500};
async function getCommunityLimits(env,access){
  if(!access)return DEFAULT_COMMUNITY_LIMITS;
  try{
    const raw=await upstream(env,'/rest/v1/rpc/mml_my_community_limits',{},access);
    if(!raw || typeof raw!=='object')return DEFAULT_COMMUNITY_LIMITS;
    const isFounder=Boolean(raw.is_founder);
    return {
      is_founder:isFounder,
      feed_max_length:isFounder ? Math.min(20000,Math.max(600,Number(raw.feed_max_length) || 20000)) : 600,
      review_max_length:isFounder ? Math.min(20000,Math.max(1000,Number(raw.review_max_length) || 20000)) : 1000,
      reply_max_length:isFounder ? Math.min(10000,Math.max(500,Number(raw.reply_max_length) || 10000)) : 500,
    };
  }catch{
    return DEFAULT_COMMUNITY_LIMITS;
  }
}
async function checkReviewTextForSession(env,access,text,kind){
  const baseMax=kind==='feed' ? 600 : kind==='reply' ? 500 : 1000;
  let verdict=checkReviewText(text,{maxLength:baseMax});
  if(!verdict.ok && verdict.code==='too_long'){
    const limits=await getCommunityLimits(env,access);
    const maxLen=kind==='feed' ? limits.feed_max_length : kind==='reply' ? limits.reply_max_length : limits.review_max_length;
    if(maxLen>baseMax){
      verdict=checkReviewText(text,{maxLength:maxLen});
    }
  }
  return verdict;
}
const COMMUNITY_FORBIDDEN_CODES=new Set(['comment_banned','forbidden','blocked_user','review_removed','dm_mutual_required','dm_closed']);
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
      if(!url.searchParams.has('error') && state===pending.state && /^[A-Za-z0-9_\/.+-]{1,512}$/.test(code) && hasGoogleDirect(env)){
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
      if(!url.searchParams.has('error') && state===pending.state && /^[A-Za-z0-9_\/.+-]{1,512}$/.test(code) && hasGoogleDirect(env)){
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
  const out={display_name:value.display_name.trim(),avatar_id:value.avatar_id};
  if(value.country_code!==undefined && value.country_code!==null) {
    if(typeof value.country_code!=='string') throw new Failure('invalid_fields',422);
    const code=value.country_code.trim().toUpperCase();
    if(code && !/^[A-Z]{2}$/.test(code)) throw new Failure('invalid_fields',422);
    out.country_code=code;
  }
  if(value.bio!==undefined && value.bio!==null) {
    const verdict=checkProfileBio(value.bio,{maxLength:160});
    if(!verdict.ok) throw new Failure(verdict.code,422);
    out.bio=verdict.cleaned;
  }
  return out;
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
const VERIFIED_GIF_URL_RE=/^https:\/\/(?:media[0-9]?\.giphy\.com\/media|static\.klipy\.com)\/[A-Za-z0-9_./-]+\.(?:gif|webp)(?:\?[A-Za-z0-9_=&%.+-]+)?$/;
const NSFW_GIF_QUERY_RE=/(?:^|[\s,._-])(?:porn\w*|porno\w*|xxx+|nsfw|hentai|nudes?|naked|boobs?|tits|pussy|dick|cock|penis|vagina|blowjob|handjob|milf|bdsm|fetish|orgasm|erotic\w*|stripper|onlyfans|sex\s*tape|seks\w*|siki\w*|yarrak|amc[ıi]k|göt\s*porno|çıplak|ciplak|müstehcen|mustehcen)(?:$|[\s,._-])/i;
const FEED_TAG_RE=/^[\p{L}][\p{L}\p{N}_]{1,29}$/u;
function normalizeFeedTag(raw){
  if(typeof raw!=='string')return '';
  const cleaned=raw.trim().replace(/^#+/,'');
  return /[çğıöşüÇĞİÖŞÜ]/.test(cleaned)
    ? cleaned.replaceAll('İ','i').replaceAll('I','ı').replaceAll('Ş','ş').replaceAll('Ğ','ğ').replaceAll('Ç','ç').replaceAll('Ö','ö').replaceAll('Ü','ü').toLowerCase()
    : cleaned.toLowerCase();
}
function validateGifUrl(raw){
  if(raw===null || raw===undefined || raw==='')return null;
  if(typeof raw!=='string')throw new Failure('invalid_gif',422);
  const cleaned=raw.trim();
  if(!cleaned)return null;
  if(cleaned.length>360 || !VERIFIED_GIF_URL_RE.test(cleaned))throw new Failure('invalid_gif',422);
  return cleaned;
}
function buildGifProviderTiers(env){
  const rawOrder=String(env.GIF_PROVIDER_ORDER || 'giphy,klipy')
    .split(',')
    .map(s=>s.trim().toLowerCase())
    .filter(s=>s==='giphy' || s==='klipy');
  const order=rawOrder.length ? [...new Set(rawOrder)] : ['giphy','klipy'];
  for(const fallback of ['giphy','klipy']){
    if(!order.includes(fallback))order.push(fallback);
  }
  const tiers=[];
  for(const provider of order){
    const keys=provider==='giphy'
      ? [env.GIPHY_API_KEY,env.GIPHY_API_KEY_2,env.GIPHY_API_KEY_3]
      : [env.KLIPY_API_KEY,env.KLIPY_API_KEY_2,env.KLIPY_API_KEY_3];
    for(const rawKey of keys){
      const key=String(rawKey || '').trim();
      if(key)tiers.push({provider,key});
    }
  }
  return tiers;
}
function parseGiphyItems(rawList){
  const items=[];
  for(const g of (Array.isArray(rawList) ? rawList : [])){
    const imgs=g?.images || {};
    const full=imgs.fixed_width?.webp || imgs.downsized_medium?.url || imgs.fixed_width?.url || '';
    const preview=imgs.fixed_width_small?.webp || imgs.fixed_width?.webp || imgs.fixed_width_small?.url || full;
    if(!full || full.length>360 || preview.length>360 || !VERIFIED_GIF_URL_RE.test(full) || !VERIFIED_GIF_URL_RE.test(preview))continue;
    items.push({
      id:'g:'+String(g.id || '').slice(0,44),
      title:String(g.title || '').slice(0,120),
      preview_url:preview,
      url:full,
      width:Number(imgs.fixed_width?.width) || 200,
      height:Number(imgs.fixed_width?.height) || 140,
      provider:'giphy',
    });
    if(items.length>=16)break;
  }
  return items;
}
function parseKlipyItems(rawPayload){
  const list=Array.isArray(rawPayload?.data?.data)
    ? rawPayload.data.data
    : (Array.isArray(rawPayload?.data) ? rawPayload.data : []);
  const items=[];
  for(const g of list){
    if(!g || typeof g!=='object')continue;
    if(g.type && String(g.type).toLowerCase()!=='gif')continue;
    const f=g.file || {};
    const fs=g.files || {};
    const fullObj=f.md?.webp || f.md?.gif || f.hd?.webp || f.hd?.gif || f.sm?.webp || fs.webp || fs.gif || {};
    const prevObj=f.sm?.webp || f.xs?.webp || f.sm?.gif || fs.preview || fullObj;
    const full=String(fullObj?.url || '');
    const preview=String(prevObj?.url || full);
    if(!full || full.length>360 || preview.length>360 || !VERIFIED_GIF_URL_RE.test(full) || !VERIFIED_GIF_URL_RE.test(preview))continue;
    items.push({
      id:'k:'+String(g.id ?? g.slug ?? items.length).slice(0,44),
      title:String(g.title || g.slug || '').slice(0,120),
      preview_url:preview,
      url:full,
      width:Number(fullObj?.width) || 200,
      height:Number(fullObj?.height) || 140,
      provider:'klipy',
    });
    if(items.length>=16)break;
  }
  return items;
}
async function fetchGiphyTier(key,rawQ,lang){
  const endpoint=rawQ ? 'https://api.giphy.com/v1/gifs/search' : 'https://api.giphy.com/v1/gifs/trending';
  const params=new URLSearchParams({api_key:key,limit:'18',rating:'pg-13'});
  if(rawQ){params.set('q',rawQ);params.set('lang',lang);}
  try{
    const res=await fetch(`${endpoint}?${params}`,{redirect:'manual',signal:AbortSignal.timeout(7000),headers:{Accept:'application/json'}});
    if(!res.ok)return {ok:false,status:res.status,items:[]};
    const data=await res.json().catch(()=>({data:[]}));
    return {ok:true,status:200,items:parseGiphyItems(data?.data)};
  }catch{
    return {ok:false,status:503,items:[]};
  }
}
async function fetchKlipyTier(key,rawQ,lang){
  const endpoint=`https://api.klipy.com/api/v1/${encodeURIComponent(key)}/gifs/${rawQ ? 'search' : 'trending'}`;
  const params=new URLSearchParams({per_page:'18',content_filter:'medium',locale:lang,customer_id:'myshelf-community'});
  if(rawQ)params.set('q',rawQ);
  try{
    const res=await fetch(`${endpoint}?${params}`,{redirect:'manual',signal:AbortSignal.timeout(7000),headers:{Accept:'application/json'}});
    if(!res.ok)return {ok:false,status:res.status,items:[]};
    const data=await res.json().catch(()=>({}));
    return {ok:true,status:200,items:parseKlipyItems(data)};
  }catch{
    return {ok:false,status:503,items:[]};
  }
}
async function searchGifs(env,url,ctx){
  const tiers=buildGifProviderTiers(env);
  if(!tiers.length)return json({configured:false,items:[]},200);
  const rawQ=(url.searchParams.get('q') || '').replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,60);
  const lang=giphyLang(url.searchParams.get('lang') || 'en');
  if(rawQ && NSFW_GIF_QUERY_RE.test(rawQ)){
    return json({configured:true,provider:tiers[0].provider,cached:false,items:[]},200);
  }
  // Layer 0: Shared Cloudflare Edge Cache (never contains API keys)
  const normQ=rawQ.toLowerCase();
  const orderKey=tiers.map(t=>t.provider).join(',');
  const edgeCache=typeof caches!=='undefined' ? caches.default : null;
  const cacheReq=edgeCache
    ? new Request(`https://gif-cache.myshelf.internal/v1?lang=${encodeURIComponent(lang)}&order=${encodeURIComponent(orderKey)}&q=${encodeURIComponent(normQ)}`,{method:'GET'})
    : null;
  if(edgeCache && cacheReq){
    try{
      const hit=await edgeCache.match(cacheReq);
      if(hit){
        const cachedData=await hit.json().catch(()=>null);
        if(cachedData && Array.isArray(cachedData.items) && cachedData.items.length){
          return json({...cachedData,cached:true},200);
        }
      }
    }catch{}
  }
  // Layers 1..N: Cascade across configured providers (default: GIPHY -> KLIPY)
  let sawOkEmpty=false;
  let lastOkProvider=tiers[0].provider;
  let sawRateLimit=false;
  for(const tier of tiers){
    const res=tier.provider==='giphy'
      ? await fetchGiphyTier(tier.key,rawQ,lang)
      : await fetchKlipyTier(tier.key,rawQ,lang);
    if(res.ok && res.items.length){
      const payload={configured:true,provider:tier.provider,cached:false,items:res.items};
      if(edgeCache && cacheReq){
        const ttl=rawQ ? 1800 : 900;
        const putP=edgeCache.put(cacheReq,new Response(JSON.stringify(payload),{
          status:200,
          headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':`public, max-age=${ttl}`},
        })).catch(()=>{});
        if(ctx && typeof ctx.waitUntil==='function')ctx.waitUntil(putP);
        else await putP;
      }
      return json(payload,200);
    }
    if(res.ok){
      sawOkEmpty=true;
      lastOkProvider=tier.provider;
    }else if(res.status===429){
      sawRateLimit=true;
    }
  }
  if(sawOkEmpty){
    return json({configured:true,provider:lastOkProvider,cached:false,items:[]},200);
  }
  return json({configured:true,items:[]},sawRateLimit ? 429 : 503);
}

// Zero-dependency FCM HTTP v1 Push Dispatcher (called by Supabase Database Webhook)
const b64url=bytes=>{
  let s='';for(let i=0;i<bytes.length;i++)s+=String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
};
function timingSafeEqualStr(a,b){
  if(typeof a!=='string' || typeof b!=='string' || a.length!==b.length || !a.length)return false;
  let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
let fcmTokenCache={token:'',expires:0,projectId:''};
async function getFcmAccessToken(env){
  const raw=env.FCM_SERVICE_ACCOUNT_JSON;
  if(!raw)return null;
  let sa;try{sa=typeof raw==='string' ? JSON.parse(raw) : raw;}catch{return null;}
  if(!sa?.client_email || !sa?.private_key || !sa?.project_id)return null;
  if(fcmTokenCache.token && fcmTokenCache.projectId===sa.project_id && fcmTokenCache.expires>Date.now()+60000){
    return {accessToken:fcmTokenCache.token,projectId:sa.project_id};
  }
  const pem=sa.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s+/g,'');
  const der=Uint8Array.from(atob(pem),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey('pkcs8',der,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const now=Math.floor(Date.now()/1000);
  const header=b64url(encoder.encode(JSON.stringify({alg:'RS256',typ:'JWT'})));
  const claim=b64url(encoder.encode(JSON.stringify({
    iss:sa.client_email,
    scope:'https://www.googleapis.com/auth/firebase.messaging',
    aud:'https://oauth2.googleapis.com/token',
    iat:now,
    exp:now+3500,
  })));
  const unsigned=`${header}.${claim}`;
  const sig=new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(unsigned)));
  const jwt=`${unsigned}.${b64url(sig)}`;
  const res=await fetch('https://oauth2.googleapis.com/token',{
    method:'POST',
    signal:AbortSignal.timeout(8000),
    headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:jwt}),
  });
  if(!res.ok)return null;
  const tok=await res.json().catch(()=>null);
  if(!tok?.access_token)return null;
  fcmTokenCache={token:tok.access_token,projectId:sa.project_id,expires:Date.now()+Math.min(3000,(Number(tok.expires_in)||3600)-120)*1000};
  return {accessToken:tok.access_token,projectId:sa.project_id};
}
async function serviceRpc(env,rpcName,payload){
  const key=String(env.SUPABASE_SERVICE_ROLE_KEY || '');
  const isOpaqueSecret=key.startsWith('sb_secret_');
  const res=await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${rpcName}`,{
    method:'POST',
    signal:AbortSignal.timeout(10000),
    headers:{
      apikey:key,
      ...(isOpaqueSecret ? {} : {Authorization:`Bearer ${key}`}),
      'Content-Type':'application/json',
      Accept:'application/json',
    },
    body:JSON.stringify(payload || {}),
  });
  if(!res.ok)throw new Failure('upstream_error',502);
  return res.json().catch(()=>null);
}
async function handlePushDispatch(request,env){
  const expected=env.PUSH_WEBHOOK_SECRET || '';
  const got=request.headers.get('X-Push-Secret') || '';
  if(!expected || !timingSafeEqualStr(got,expected))throw new Failure('forbidden',403);
  if(!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY)return json({sent:0,skipped:'supabase_unconfigured'},200);
  const input=await body(request);
  const notifId=String(input?.record?.id || input?.notification_id || '').trim();
  if(!uuid.test(notifId))return json({sent:0,skipped:'invalid_id'},200);
  const claimed=await serviceRpc(env,'mml_claim_push_notification',{p_notification_id:notifId});
  if(!claimed?.send || !Array.isArray(claimed.tokens) || !claimed.tokens.length){
    return json({sent:0,skipped:'no_targets'},200);
  }
  const fcm=await getFcmAccessToken(env);
  if(!fcm)return json({sent:0,skipped:'fcm_unconfigured'},200);
  const stale=[];
  let sent=0;
  for(const dev of claimed.tokens.slice(0,12)){
    if(!dev?.token)continue;
    const isTrDev=dev.locale==='tr';
    const title=isTrDev ? claimed.title_tr : claimed.title_en;
    const msgBody=isTrDev ? claimed.body_tr : claimed.body_en;
    const fcmPayload={
      message:{
        token:dev.token,
        notification:{title,body:msgBody},
        data:{
          route:String(claimed.route || '/feed'),
          kind:String(claimed.kind || 'post'),
          notification_id:String(claimed.notification_id || notifId),
        },
        android:{
          priority:'high',
          notification:{
            channel_id:String(claimed.channel || 'mml_following'),
            sound:'default',
          },
        },
      },
    };
    try{
      const r=await fetch(`https://fcm.googleapis.com/v1/projects/${fcm.projectId}/messages:send`,{
        method:'POST',
        signal:AbortSignal.timeout(8000),
        headers:{Authorization:`Bearer ${fcm.accessToken}`,'Content-Type':'application/json'},
        body:JSON.stringify(fcmPayload),
      });
      if(r.ok){
        sent++;
      }else if(r.status===404 || r.status===400){
        const errText=await r.text().catch(()=>'');
        if(errText.includes('UNREGISTERED') || errText.includes('INVALID_ARGUMENT'))stale.push(dev.token);
      }
    }catch{}
  }
  if(stale.length){
    await serviceRpc(env,'mml_delete_stale_push_tokens',{p_tokens:stale}).catch(()=>{});
  }
  return json({sent,cleaned:stale.length},200);
}

async function purgeDueAccountDeletions(env){
  if(!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY)return {checked:0,deleted:0,failed:0};
  let due;
  try{due=await serviceRpc(env,'mml_due_account_deletions',{p_limit:50});}catch{return {checked:0,deleted:0,failed:0};}
  const rows=Array.isArray(due) ? due : [];
  let deleted=0,failed=0;
  for(const row of rows){
    const uid=String(row?.user_id || '').trim();
    if(!uuid.test(uid))continue;
    try{
      const res=await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${encodeURIComponent(uid)}`,{
        method:'DELETE',
        redirect:'manual',
        signal:AbortSignal.timeout(12000),
        headers:{
          apikey:env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        },
      });
      if(res.ok || res.status===404)deleted++;
      else failed++;
    }catch{failed++;}
  }
  return {checked:rows.length,deleted,failed};
}

async function api(request,env,url,cookies,ctx) {
  const path=url.pathname.slice(5);
  if(!['GET','POST'].includes(request.method)) throw new Failure('method_not_allowed',405);
  const readPath=path==='session' || path==='status' || path==='releases' || path==='social' || path==='reviews/movie' || path==='reviews/feed' || path==='reviews/trends' || path==='gif/search' || path==='blocks' || path==='follows/status' || path==='follows/mine' || path==='notifications/unread' || path==='notifications' || path==='dm/unread' || path==='dm/threads' || path==='dm/can-message' || path==='dm/messages' || path==='account/deletion-status' || path.startsWith('catalog/');
  if(request.method!==(readPath ? 'GET' : 'POST'))throw new Failure('method_not_allowed',405);
  const isNativeTranslate=path==='translate' && !request.headers.get('Origin') && request.headers.get('X-MyShelf-Client')==='native-v1';
  if(request.method==='POST' && !isNativeTranslate && (request.headers.get('Origin')!==url.origin || request.headers.get('X-MyShelf-Client')!=='web-v1')) throw new Failure('invalid_origin',403);
  await limit(request,env,path.startsWith('auth/'));
  if(path==='gif/search')return searchGifs(env,url,ctx);
  if(path==='translate'){
    const payload=await body(request);
    const edgeCache=typeof caches!=='undefined' ? caches.default : null;
    const out=await translatePostText({
      text:payload?.text,
      target:payload?.target,
      source:payload?.source,
      env,
      cache:edgeCache,
      waitUntil:ctx && typeof ctx.waitUntil==='function' ? (p)=>ctx.waitUntil(p) : null,
    });
    if(!out.ok)throw new Failure(out.error || 'translation_unavailable',out.status || 503);
    const {ok:_ok,status:_status,...rest}=out;
    return json(rest,200,cookies);
  }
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
    const rawTag=url.searchParams.get('tag') || '';
    const tag=rawTag ? normalizeFeedTag(rawTag) : '';
    if(tag && !FEED_TAG_RE.test(tag))throw new Failure('invalid_request',400);
    const rawMovie=url.searchParams.get('tmdb_id') || '';
    let tmdbId=null;
    if(rawMovie){
      if(!/^[1-9]\d{0,9}$/.test(rawMovie))throw new Failure('invalid_request',400);
      tmdbId=Number(rawMovie);
    }
    const cursor=parseCommunityCursor(url.searchParams.get('cursor'),'shared_at');
    const token=await optionalAccessToken(request,env,cookies);
    const payload={p_query:query,p_cursor:cursor};
    if(tag)payload.p_tag=tag;
    if(tmdbId!==null)payload.p_tmdb_id=tmdbId;
    const data=await upstream(env,'/rest/v1/rpc/mml_review_feed',payload,token);
    return json(data,200,cookies);
  }
  if(path==='reviews/trends'){
    const token=await optionalAccessToken(request,env,cookies);
    try{
      const data=await upstream(env,'/rest/v1/rpc/mml_feed_trends',{},token);
      return json(data,200,cookies);
    }catch(error){
      if(error instanceof Failure && error.code==='setup_required'){
        return json({tags:[],movies:[],window_days:7},200,cookies);
      }
      throw error;
    }
  }
  if(path==='account/deletion-status'){
    const s=await active(request,env,cookies,false);
    try{
      const data=await upstream(env,'/rest/v1/rpc/mml_account_deletion_status',{},s.access);
      return json(data,200,cookies);
    }catch(error){
      if(error instanceof Failure && error.code==='setup_required'){
        return json({scheduled:false,requested_at:null,scheduled_for:null,days_remaining:0,setup_required:true},200,cookies);
      }
      throw error;
    }
  }
  if(path==='blocks'){
    const s=await active(request,env,cookies,false);
    const data=await upstream(env,'/rest/v1/rpc/mml_list_blocked_users',{},s.access);
    return json(data,200,cookies);
  }
  if(path==='follows/status'){
    const uname=(url.searchParams.get('username') || '').trim().toLowerCase();
    if(!/^[a-z][a-z0-9_]{2,23}$/.test(uname))throw new Failure('invalid_username',422);
    const token=await optionalAccessToken(request,env,cookies);
    try{
      const data=await upstream(env,'/rest/v1/rpc/mml_follow_status',{p_username:uname},token);
      return json(data,200,cookies);
    }catch(error){
      if(error instanceof Failure && error.code==='setup_required'){
        return json({username:uname,following:false,notify_level:'in_app',follower_count:0,following_count:0,can_follow:false,blocked:false,setup_required:true},200,cookies);
      }
      throw error;
    }
  }
  if(path==='follows/mine'){
    const s=await active(request,env,cookies,false);
    const tab=url.searchParams.get('tab')==='followers' ? 'followers' : 'following';
    const limit=Math.max(1,Math.min(Number(url.searchParams.get('limit')) || 60,100));
    const offset=Math.max(0,Number(url.searchParams.get('offset')) || 0);
    try{
      const data=await upstream(env,'/rest/v1/rpc/mml_my_follow_lists',{p_tab:tab,p_limit:limit,p_offset:offset},s.access);
      return json(data,200,cookies);
    }catch(error){
      if(error instanceof Failure && error.code==='setup_required'){
        return json({tab,follower_count:0,following_count:0,rows:[],setup_required:true},200,cookies);
      }
      throw error;
    }
  }
  if(path==='notifications/unread'){
    const token=await optionalAccessToken(request,env,cookies);
    if(!token)return json({unread_count:0},200,cookies);
    try{
      const data=await upstream(env,'/rest/v1/rpc/mml_unread_notification_count',{},token);
      return json({unread_count:Number(data?.unread_count) || 0},200,cookies);
    }catch(error){
      if(error instanceof Failure && error.code==='setup_required')return json({unread_count:0,setup_required:true},200,cookies);
      return json({unread_count:0},200,cookies);
    }
  }
  if(path==='notifications'){
    const s=await active(request,env,cookies,false);
    const limit=Math.max(1,Math.min(Number(url.searchParams.get('limit')) || 30,60));
    const unreadOnly=url.searchParams.get('unread_only')==='1';
    try{
      const data=await upstream(env,'/rest/v1/rpc/mml_list_notifications',{p_limit:limit,p_unread_only:unreadOnly},s.access);
      return json(data,200,cookies);
    }catch(error){
      if(error instanceof Failure && error.code==='setup_required'){
        return json({unread_count:0,prefs:{reply_push:true,reply_in_app:true,follow_in_app:true,dm_policy:'mutual',dm_push:true},items:[],setup_required:true},200,cookies);
      }
      throw error;
    }
  }
  if(path==='dm/unread'){
    const token=await optionalAccessToken(request,env,cookies);
    if(!token)return json({unread_count:0,dm_policy:'mutual',dm_push:true},200,cookies);
    try{
      const data=await upstream(env,'/rest/v1/rpc/mml_dm_unread_count',{},token);
      return json({unread_count:Number(data?.unread_count) || 0,dm_policy:data?.dm_policy || 'mutual',dm_push:data?.dm_push!==false},200,cookies);
    }catch(error){
      if(error instanceof Failure && error.code==='setup_required')return json({unread_count:0,dm_policy:'mutual',dm_push:true,setup_required:true},200,cookies);
      return json({unread_count:0,dm_policy:'mutual',dm_push:true},200,cookies);
    }
  }
  if(path==='dm/can-message'){
    const uname=(url.searchParams.get('username') || '').trim().toLowerCase();
    if(!/^[a-z][a-z0-9_]{2,23}$/.test(uname))throw new Failure('invalid_username',422);
    const s=await active(request,env,cookies,false);
    try{
      const data=await upstream(env,'/rest/v1/rpc/mml_dm_can_message',{p_username:uname},s.access);
      return json(data,200,cookies);
    }catch(error){
      if(error instanceof Failure && error.code==='setup_required')return json({allowed:false,reason:'setup_required',setup_required:true},200,cookies);
      throw error;
    }
  }
  if(path==='dm/threads'){
    const s=await active(request,env,cookies,false);
    const limit=Math.max(1,Math.min(Number(url.searchParams.get('limit')) || 40,60));
    try{
      const data=await upstream(env,'/rest/v1/rpc/mml_dm_list_threads',{p_limit:limit},s.access);
      return json(data,200,cookies);
    }catch(error){
      if(error instanceof Failure && error.code==='setup_required'){
        return json({unread_count:0,dm_policy:'mutual',dm_push:true,threads:[],setup_required:true},200,cookies);
      }
      throw error;
    }
  }
  if(path==='dm/messages'){
    const uname=(url.searchParams.get('username') || '').trim().toLowerCase();
    if(!/^[a-z][a-z0-9_]{2,23}$/.test(uname))throw new Failure('invalid_username',422);
    const s=await active(request,env,cookies,false);
    const after=(url.searchParams.get('after') || '').trim();
    if(after && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(after))throw new Failure('invalid_request',400);
    const limit=Math.max(1,Math.min(Number(url.searchParams.get('limit')) || 50,80));
    const rpc={p_username:uname,p_limit:limit};
    if(after)rpc.p_after=after;
    const data=await upstream(env,'/rest/v1/rpc/mml_dm_get_messages',rpc,s.access);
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
    let deletion={scheduled:false,requested_at:null,scheduled_for:null,days_remaining:0};
    try{
      const d=await upstream(env,'/rest/v1/rpc/mml_account_deletion_status',{},s.access);
      if(d && typeof d.scheduled==='boolean')deletion=d;
    }catch{}
    const community_limits=await getCommunityLimits(env,s.access);
    return json({user:{id:s.user_id,email:user.email,username:handle.username,profile:sanitizeProfile(user.user_metadata),deletion,community_limits}},200,cookies);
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
      const clean=normalizeUsername(input.username,{writing:true});
      if(!clean)throw new Failure('invalid_username',422);
      return json(await upstream(env,'/rest/v1/rpc/mml_claim_username',{p_username:clean},flow.access));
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
      const raw=normalizeUsername(input.username,{writing:true});
      if(!raw)throw new Failure('invalid_username',422);
      const claimed=await upstream(env,'/rest/v1/rpc/mml_claim_username',{p_username:raw},s.access);
      if(claimed?.status==='taken')throw new Failure('username_taken',409);
      finalUsername=claimed?.username || raw;
    }
    await upstream(env,'/auth/v1/user',{data:{mml_registration:'complete-v1',mml_profile:nextProfile}},s.access,'PUT');
    value={updated:true,username:finalUsername,profile:nextProfile};
  } else if(path==='profile/sharing-status') {
    try{value=await upstream(env,'/rest/v1/rpc/mml_showcase_owner_status',{},s.access);}
    catch(error){if(error.code!=='setup_required')throw error;value=await upstream(env,'/rest/v1/rpc/mml_sharing_status',{},s.access);}
  } else if(path==='achievements/social-stats') {
    try{
      const raw=await upstream(env,'/rest/v1/rpc/mml_get_social_badge_stats',{},s.access);
      value={available:true,stats:raw && typeof raw==='object' ? raw : {}};
    }catch(error){
      if(error.code==='setup_required')value={available:false,stats:null};
      else throw error;
    }
  }
  else if(path==='profile/share') {
    if(!uuid.test(input.operation_id) || !Number.isSafeInteger(input.expected_revision) || input.expected_revision<0 || !['publish','update','unpublish'].includes(input.action))throw new Failure('invalid_request');
    value=await upstream(env,'/rest/v1/rpc/mml_write_showcase',{p_operation_id:input.operation_id,p_expected_revision:input.expected_revision,p_action:input.action,p_payload:input.payload},s.access);
  } else if(path==='reviews/upsert') {
    const tmdbId=Number(input.tmdb_id);
    if(!Number.isSafeInteger(tmdbId) || tmdbId<1 || tmdbId>9999999999)throw new Failure('invalid_request');
    const rating=input.rating===null || input.rating===undefined || input.rating==='' ? null : Number(input.rating);
    if(rating!==null && (!Number.isInteger(rating) || rating<1 || rating>10))throw new Failure('invalid_fields',422);
    const verdict=await checkReviewTextForSession(env,s.access,input.body,'review');
    if(!verdict.ok)throw new Failure(verdict.code,422);
    value=await upstream(env,'/rest/v1/rpc/mml_upsert_movie_review',{
      p_tmdb_id:tmdbId,p_body:verdict.cleaned,p_is_spoiler:Boolean(input.is_spoiler),
      p_rating:rating,p_share_to_feed:Boolean(input.share_to_feed),p_accept_ugc:Boolean(input.accept_ugc),
    },s.access);
  } else if(path==='reviews/feed-post') {
    let tmdbId=null;
    if(input.tmdb_id!==null && input.tmdb_id!==undefined && input.tmdb_id!==''){
      const parsedId=Number(input.tmdb_id);
      if(!Number.isSafeInteger(parsedId) || parsedId<1 || parsedId>9999999999)throw new Failure('invalid_request');
      tmdbId=parsedId;
    }
    const rawRating=input.rating===null || input.rating===undefined || input.rating==='' ? null : Number(input.rating);
    if(rawRating!==null && (!Number.isInteger(rawRating) || rawRating<1 || rawRating>10))throw new Failure('invalid_fields',422);
    const rating=tmdbId!==null ? rawRating : null;
    const gifUrl=validateGifUrl(input.gif_url);
    const verdict=await checkReviewTextForSession(env,s.access,input.body,'feed');
    if(!verdict.ok)throw new Failure(verdict.code,422);
    const rpcBody={
      p_tmdb_id:tmdbId,p_body:verdict.cleaned,p_is_spoiler:Boolean(input.is_spoiler),
      p_rating:rating,p_accept_ugc:Boolean(input.accept_ugc),
    };
    if(gifUrl)rpcBody.p_gif_url=gifUrl;
    value=await upstream(env,'/rest/v1/rpc/mml_create_feed_post',rpcBody,s.access);
  } else if(path==='reviews/delete') {
    if(!uuid.test(input.review_id || ''))throw new Failure('invalid_request');
    value=await upstream(env,'/rest/v1/rpc/mml_delete_movie_review',{p_review_id:input.review_id},s.access);
  } else if(path==='reviews/reply') {
    if(!uuid.test(input.review_id || ''))throw new Failure('invalid_request');
    const origin=input.origin==='feed' ? 'feed' : 'detail';
    const verdict=await checkReviewTextForSession(env,s.access,input.body,'reply');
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
  } else if(path==='shelves/pull') {
    value=await upstream(env,'/rest/v1/rpc/mml_pull_private_shelves',{},s.access);
  } else if(path==='shelves/write') {
    const rawShelves=Array.isArray(input.shelves) ? input.shelves : null;
    const rawOrder=Array.isArray(input.shelf_order) ? input.shelf_order : [];
    const editedAt=typeof input.edited_at==='string' ? input.edited_at.trim() : '';
    const keyRe=/^(?:tmdb:[1-9]\d{0,9}|custom:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
    if(!rawShelves || rawShelves.length>15 || rawOrder.length>500 || !editedAt || Number.isNaN(Date.parse(editedAt)))throw new Failure('invalid_request');
    const cleanShelves=[];
    for(const item of rawShelves){
      if(!item || typeof item!=='object' || typeof item.name!=='string' || !Array.isArray(item.record_keys) || item.record_keys.length>500)throw new Failure('invalid_request');
      const name=item.name.replace(/[\x00-\x1f\x7f]/g,'').replace(/\s+/g,' ').trim();
      if(name.length<1 || name.length>40)throw new Failure('invalid_fields',422);
      const keys=[];const seen=new Set();
      for(const rk of item.record_keys){
        if(typeof rk!=='string' || !keyRe.test(rk))throw new Failure('invalid_request');
        if(!seen.has(rk)){seen.add(rk);keys.push(rk);}
      }
      cleanShelves.push({name,record_keys:keys});
    }
    const cleanOrder=[];const seenOrder=new Set();
    for(const rk of rawOrder){
      if(typeof rk!=='string' || !keyRe.test(rk))throw new Failure('invalid_request');
      if(!seenOrder.has(rk)){seenOrder.add(rk);cleanOrder.push(rk);}
    }
    value=await upstream(env,'/rest/v1/rpc/mml_write_private_shelves',{
      p_shelves:cleanShelves,p_shelf_order:cleanOrder,p_edited_at:editedAt,
    },s.access);
  } else if(path==='blocks/set') {
    const uname=typeof input.username==='string' ? input.username.trim().toLowerCase() : '';
    if(!/^[a-z][a-z0-9_]{2,23}$/.test(uname))throw new Failure('invalid_username',422);
    value=await upstream(env,'/rest/v1/rpc/mml_set_user_block',{p_username:uname,p_blocked:input.blocked!==false},s.access);
  } else if(path==='follows/set') {
    const uname=typeof input.username==='string' ? input.username.trim().toLowerCase() : '';
    if(!/^[a-z][a-z0-9_]{2,23}$/.test(uname))throw new Failure('invalid_username',422);
    const payload={p_username:uname,p_following:input.following!==false};
    if(input.notify_level!==undefined && input.notify_level!==null && input.notify_level!==''){
      const lv=String(input.notify_level).trim().toLowerCase();
      if(!['off','in_app','push'].includes(lv))throw new Failure('invalid_notify_level',422);
      payload.p_notify_level=lv;
    }
    value=await upstream(env,'/rest/v1/rpc/mml_set_follow',payload,s.access);
  } else if(path==='notifications/read') {
    let ids=null;
    if(Array.isArray(input.ids) && input.ids.length){
      ids=[];
      for(const x of input.ids.slice(0,60)){
        if(typeof x!=='string' || !uuid.test(x))throw new Failure('invalid_request');
        ids.push(x);
      }
    }
    value=await upstream(env,'/rest/v1/rpc/mml_mark_notifications_read',{p_ids:ids},s.access);
  } else if(path==='notifications/prefs') {
    const rpc={};
    for(const [k,p] of [
      ['reply_push','p_reply_push'],['reply_in_app','p_reply_in_app'],
      ['follow_in_app','p_follow_in_app'],['follow_push','p_follow_push'],
      ['like_in_app','p_like_in_app'],['like_push','p_like_push'],
      ['thread_reply_in_app','p_thread_reply_in_app'],['thread_reply_push','p_thread_reply_push'],
      ['dm_push','p_dm_push'],['dm_reaction_push','p_dm_reaction_push'],
    ]){
      if(input[k]!==undefined && input[k]!==null)rpc[p]=Boolean(input[k]);
    }
    if(!Object.keys(rpc).length)throw new Failure('invalid_fields',422);
    value=await upstream(env,'/rest/v1/rpc/mml_update_notification_prefs',rpc,s.access);
  } else if(path==='push/register') {
    const tok=typeof input.token==='string' ? input.token.trim() : '';
    if(tok.length<20 || tok.length>512 || /[\x00-\x1f\x7f\s]/.test(tok))throw new Failure('invalid_token',422);
    value=await upstream(env,'/rest/v1/rpc/mml_register_push_token',{
      p_token:tok,
      p_platform:input.platform==='web' ? 'web' : 'android',
      p_locale:normalizeLang(input.locale || 'tr'),
    },s.access);
  } else if(path==='push/unregister') {
    const tok=typeof input.token==='string' ? input.token.trim() : '';
    value=tok ? await upstream(env,'/rest/v1/rpc/mml_unregister_push_token',{p_token:tok},s.access) : {unregistered:true};
  } else if(path==='dm/send') {
    const uname=typeof input.username==='string' ? input.username.trim().toLowerCase() : '';
    if(!/^[a-z][a-z0-9_]{2,23}$/.test(uname))throw new Failure('invalid_username',422);
    const verdict=checkProfileBio(typeof input.body==='string' ? input.body : '',{maxLength:1000});
    if(!verdict.ok)throw new Failure(verdict.code,422);
    let tmdbId=null,movieTitle='',movieYear=null,moviePoster='';
    if(input.movie_tmdb_id!==null && input.movie_tmdb_id!==undefined && input.movie_tmdb_id!==''){
      const pid=Number(input.movie_tmdb_id);
      if(!Number.isSafeInteger(pid) || pid<1 || pid>9999999999)throw new Failure('invalid_fields',422);
      tmdbId=pid;
      movieTitle=typeof input.movie_title==='string' ? input.movie_title.replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,180) : '';
      const rawY=input.movie_year===null || input.movie_year===undefined || input.movie_year==='' ? null : Number(input.movie_year);
      if(rawY!==null && Number.isInteger(rawY) && rawY>=1870 && rawY<=2100)movieYear=rawY;
      const rawP=typeof input.movie_poster_path==='string' ? input.movie_poster_path.trim() : '';
      if(/^\/[A-Za-z0-9_.-]{4,140}\.(?:jpg|jpeg|png|webp)$/.test(rawP))moviePoster=rawP;
    }
    if(!verdict.cleaned && tmdbId===null)throw new Failure('empty_message',422);
    value=await upstream(env,'/rest/v1/rpc/mml_dm_send_message',{
      p_username:uname,
      p_body:verdict.cleaned,
      p_movie_tmdb_id:tmdbId,
      p_movie_title:movieTitle,
      p_movie_year:movieYear,
      p_movie_poster_path:moviePoster,
    },s.access);
  } else if(path==='dm/read') {
    const uname=typeof input.username==='string' ? input.username.trim().toLowerCase() : '';
    if(!/^[a-z][a-z0-9_]{2,23}$/.test(uname))throw new Failure('invalid_username',422);
    value=await upstream(env,'/rest/v1/rpc/mml_dm_mark_read',{p_username:uname},s.access);
  } else if(path==='dm/hide') {
    const uname=typeof input.username==='string' ? input.username.trim().toLowerCase() : '';
    if(!/^[a-z][a-z0-9_]{2,23}$/.test(uname))throw new Failure('invalid_username',422);
    value=await upstream(env,'/rest/v1/rpc/mml_dm_hide_thread',{p_username:uname},s.access);
  } else if(path==='dm/report') {
    if(!uuid.test(input.message_id || '') || !['harassment','hate_speech','spam','inappropriate','other'].includes(input.reason))throw new Failure('invalid_fields',422);
    const details=typeof input.details==='string' ? input.details.replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,300) : '';
    value=await upstream(env,'/rest/v1/rpc/mml_dm_report_message',{p_message_id:input.message_id,p_reason:input.reason,p_details:details},s.access);
  } else if(path==='dm/settings') {
    const payload={};
    if(input.dm_policy!==undefined && input.dm_policy!==null){
      const pol=String(input.dm_policy).trim().toLowerCase();
      if(!['everyone','mutual','off'].includes(pol))throw new Failure('invalid_fields',422);
      payload.p_dm_policy=pol;
    }
    if(input.dm_push!==undefined && input.dm_push!==null)payload.p_dm_push=Boolean(input.dm_push);
    if(!Object.keys(payload).length)throw new Failure('invalid_fields',422);
    value=await upstream(env,'/rest/v1/rpc/mml_dm_update_settings',payload,s.access);
  } else if(path==='account/request-deletion') {
    if(input.confirm!==true)throw new Failure('confirmation_required',422);
    const reason=String(input.reason || '').replace(/[\x00-\x1f\x7f]+/g,' ').trim().slice(0,200);
    const del=await upstream(env,'/rest/v1/rpc/mml_request_account_deletion',{p_reason:reason},s.access);
    try{await upstream(env,'/auth/v1/logout?scope=global',{},s.access);}catch{}
    return json({ok:true,signed_out:true,...del},200,[cookie(env,'session','',0),cookie(env,'flow','',0),cookie(env,'google','',0)]);
  } else if(path==='account/cancel-deletion') {
    const res=await upstream(env,'/rest/v1/rpc/mml_cancel_account_deletion',{},s.access);
    return json({ok:true,...res},200,cookies);
  } else if(path==='dm/react') {
    if(!uuid.test(input.message_id || ''))throw new Failure('invalid_request');
    const em=input.emoji===undefined || input.emoji===null ? '❤️' : String(input.emoji).trim();
    if(em!=='' && !['❤️','😂','😮','😢','🔥','👏','🎬'].includes(em))throw new Failure('invalid_fields',422);
    value=await upstream(env,'/rest/v1/rpc/mml_dm_toggle_reaction',{p_message_id:input.message_id,p_emoji:em},s.access);
  } else throw new Failure('not_found',404);
  return json(value,200,cookies);
}
export default {
  async fetch(request,env,ctx) {
    const url=new URL(request.url);
    const cookies=[];
    try {
      if(request.method==='POST' && url.pathname==='/api/push/dispatch')return await handlePushDispatch(request,env);
      if(request.method==='GET' && url.pathname==='/api/auth/google/callback')return await finishGoogle(request,env,url);
      if(request.method==='GET' && url.pathname==='/api/auth/google/native/start')return await beginNativeGoogle(request,env,url);
      if(request.method==='POST' && url.pathname==='/api/auth/google/native/exchange')return await finishNativeGoogle(request,env);
      if(url.pathname.startsWith('/api/'))return await api(request,env,url,cookies,ctx);
      if(request.method!=='GET' && request.method!=='HEAD')throw new Failure('method_not_allowed',405);
      if(url.pathname==='/.well-known/assetlinks.json'){
        return new Response(request.method==='HEAD' ? null : ASSET_LINKS,{
          status:200,
          headers:{...security,'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=3600'},
        });
      }
      if(url.pathname.startsWith('/auth/app-callback/'))return renderAppCallbackHandoff(request,url);
      if(url.pathname.startsWith('/u/'))return fetch(new Request('https://profiles.myshelf.cloud'+url.pathname+url.search,{method:request.method}));
      const appRoute=/^\/(?:starter|discover|library|stats|account|delete-account|feed|profile|people|recommendations|social|messages(?:\/[A-Za-z][A-Za-z0-9_]{2,23})?|(?:movie|person)\/[1-9]\d{0,9})?\/?$/.test(url.pathname);
      const target=new URL(request.url);if(appRoute)target.pathname='/index.html';if(url.pathname==='/credits')target.pathname='/credits.html';if(url.pathname==='/terms')target.pathname='/terms.html';if(url.pathname==='/privacy')target.pathname='/privacy.html';
      const result=await env.ASSETS.fetch(new Request(target,{method:request.method}));
      let enriched=appRoute ? await enrichEntityHtml(request,url,result) : result;
      if(appRoute && request.method==='GET' && /\b(iPhone|iPad|iPod)\b/i.test(request.headers.get('User-Agent') || '')){
        const rawHtml=await enriched.text();
        const withManifest=rawHtml.includes('rel="manifest"') ? rawHtml : rawHtml.replace('</head>','  <link rel="manifest" href="/manifest.webmanifest">\n</head>');
        enriched=new Response(withManifest,{status:enriched.status,statusText:enriched.statusText,headers:enriched.headers});
      }
      const response=new Response(enriched.body,enriched);
      for(const [k,v] of Object.entries(security))response.headers.set(k,v);
      if(appRoute)response.headers.append('Vary','User-Agent');
      response.headers.set('Cache-Control',/\.(html|mjs|js|css)$/.test(target.pathname) ? 'no-cache' : 'public, max-age=3600');
      return response;
    } catch(error) {
      return json({error:error instanceof Failure ? error.code : 'service_unavailable'},error instanceof Failure ? error.status : 503,cookies);
    }
  },
  async scheduled(event,env,ctx) {
    const p=purgeDueAccountDeletions(env);
    if(ctx && typeof ctx.waitUntil==='function')ctx.waitUntil(p);
    else await p;
  },
};
export {purgeDueAccountDeletions};
