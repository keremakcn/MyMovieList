// Mirrors name_policy.py & account_username.py; private movie notes are never filtered.
const roots=["hitler", "motherfucker", "orospu", "siktir", "sikeyim", "sikim", "yarrak", "yarak", "amcik", "gotveren", "nigger", "faggot"], tokens=new Set(["amk", "aq", "asshole", "bastard", "bitch", "bitchboy", "cunt", "dick", "dickhead", "fuck", "fucker", "fuckhead", "fucking", "fuckoff", "fuckyou", "nazi", "nazifan", "nazis", "nazism", "pussy", "shit", "shithead", "shitty", "sik"]);
const leet={'0':'o','1':'i','3':'e','4':'a','5':'s','7':'t','8':'b'};
export const USERNAME_RE=/^[a-z][a-z0-9_]{1,22}[a-z0-9]$/;
export const RESERVED_USERNAMES=new Set([
  'admin','administrator','api','auth','support','root','system','myshelf','mymovielist',
  'myserieslist','mygamelist','account','settings','login','logout','register','signup',
  'signin','profile','profiles','help','about','official','null','undefined',
  'feed','social','discover','explore','stats','library','movies','movie','film','films',
  'search','terms','privacy','mod','moderator','staff','team','owner','founder','verify',
  'verified','security','status','guest','anonymous','deleted','unknown','home','index',
  'app','web','mobile','android','ios','desktop','download','static','assets','public',
  'private','user','users','recommendations','people','taste','reviews','review','shelves','shelf'
]);
export function nameAllowed(value) {
  if(typeof value!=='string')return false;
  const normalized=value.normalize('NFKD').toLowerCase().replaceAll('ı','i').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'_');
  for(const candidate of [normalized,normalized.replace(/[0134578]/g,c=>leet[c])]){
    const compact=candidate.replaceAll('_','');
    if(roots.some(root=>compact.includes(root)) || tokens.has(compact) || candidate.replace(/[0-9]+/g,'_').split('_').some(token=>tokens.has(token)))return false;
  }
  return true;
}
export function normalizeUsername(value,{writing=false}={}){
  if(typeof value!=='string')return null;
  const clean=value.trim().toLowerCase();
  if(!USERNAME_RE.test(clean) || clean.includes('__') || RESERVED_USERNAMES.has(clean))return null;
  if(writing && !nameAllowed(clean))return null;
  return clean;
}
