// Narrow red-line moderation policy shared by Web UI and Cloudflare Worker.
// Personal library notes are NEVER filtered here. Ordinary cinema criticism and
// mild character-directed slang stay allowed; only hate speech, threats/abuse,
// extreme sexual/family profanity red lines, external spam links, and repetition
// spam are rejected.

const RED_LINE_ROOTS=[
  'nigger','faggot','hitler','heilhitler','siegheil','whitepower',
  'yahudilereolum','ermenilereolum','kurtlereolum','turklereolum',
  'killyourself','kendinioldur','intiharet','tecavuz','pedofil','pedophile',
  'orospucocug','orospucocu','ananisik','baciniisik','bacinisik','gotveren',
  'motherfucker','cocksucker',
];

const RED_LINE_TOKENS=new Set([
  'nazi','nazis','nazism','nigga','niggas','kike','chink','spic','wetback',
  'kys','rape','rapist','cunt','cunts','pkk','isid','daesh','isis',
  'orospu','oc','amcik','yarrak','yarak','sikeyim','sikerim','sikim','amk','aq',
]);

const LINK_RE=/(?:https?:\/\/|www\.|t\.me\/|discord\.gg\/|wa\.me\/|bit\.ly\/|tinyurl\.com\/|\b[a-z0-9-]{2,}\.(?:com|net|org|xyz|ru|click|shop|vip|gg|io|me|tv|co)(?:\/|\b))/i;
const REPEAT_SPAM_RE=/(.)\1{11,}/;
const CONTROL_RE=/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;
const LEET={'0':'o','1':'i','3':'e','4':'a','5':'s','7':'t','8':'b','@':'a','$':'s'};

function normalizeTrAscii(value){
  return String(value)
    .replaceAll('İ','i').replaceAll('I','i').replaceAll('ı','i')
    .replaceAll('Ş','s').replaceAll('ş','s')
    .replaceAll('Ğ','g').replaceAll('ğ','g')
    .replaceAll('Ç','c').replaceAll('ç','c')
    .replaceAll('Ö','o').replaceAll('ö','o')
    .replaceAll('Ü','u').replaceAll('ü','u')
    .normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'');
}
const collapseRepeats=text=>text.replace(/(.)\1+/g,'$1');

export function checkReviewText(value,{maxLength=1000}={}){
  if(typeof value!=='string')return {ok:false,code:'empty_review',cleaned:''};
  const cleaned=value.replace(CONTROL_RE,'').replace(/\r\n?/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  if(cleaned.length<2)return {ok:false,code:'empty_review',cleaned};
  if(cleaned.length>maxLength)return {ok:false,code:'too_long',cleaned};
  if(LINK_RE.test(cleaned))return {ok:false,code:'links_not_allowed',cleaned};
  if(REPEAT_SPAM_RE.test(cleaned))return {ok:false,code:'spam_not_allowed',cleaned};

  const base=normalizeTrAscii(cleaned);
  const leet=base.replace(/[0134578@$]/g,c=>LEET[c] || c);
  for(const variant of [base,leet]){
    const tokenStr=variant.replace(/[^a-z0-9]+/g,' ').trim();
    const tokens=tokenStr ? tokenStr.split(' ') : [];
    for(const tok of tokens){
      if(RED_LINE_TOKENS.has(tok) || RED_LINE_TOKENS.has(collapseRepeats(tok))){
        return {ok:false,code:'moderation_blocked',cleaned};
      }
    }
    const compact=variant.replace(/[^a-z]+/g,'');
    const collapsed=collapseRepeats(compact);
    for(const root of RED_LINE_ROOTS){
      const cRoot=collapseRepeats(root);
      if(compact.includes(root) || (cRoot.length>=6 && collapsed.includes(cRoot))){
        return {ok:false,code:'moderation_blocked',cleaned};
      }
    }
    const spaced=tokenStr.replace(/\b([a-z])\s+(?=[a-z]\b)/g,'$1');
    for(const tok of spaced ? spaced.split(' ') : []){
      if(RED_LINE_TOKENS.has(tok) || RED_LINE_TOKENS.has(collapseRepeats(tok))){
        return {ok:false,code:'moderation_blocked',cleaned};
      }
    }
  }
  return {ok:true,code:'',cleaned};
}

export function reviewTextAllowed(value,opts){
  return checkReviewText(value,opts).ok;
}

export function checkProfileBio(value,{maxLength=160}={}){
  if(value===null || value===undefined)return {ok:true,code:'',cleaned:''};
  if(typeof value!=='string')return {ok:false,code:'invalid_fields',cleaned:''};
  const cleaned=value.replace(/[\x00-\x1f\x7f]+/g,' ').replace(/\s+/g,' ').trim().normalize('NFC');
  if(!cleaned)return {ok:true,code:'',cleaned:''};
  if([...cleaned].length>maxLength)return {ok:false,code:'too_long',cleaned};
  if(LINK_RE.test(cleaned))return {ok:false,code:'links_not_allowed',cleaned};
  if(REPEAT_SPAM_RE.test(cleaned))return {ok:false,code:'spam_not_allowed',cleaned};
  const base=normalizeTrAscii(cleaned);
  const leet=base.replace(/[0134578@$]/g,c=>LEET[c] || c);
  for(const variant of [base,leet]){
    const tokenStr=variant.replace(/[^a-z0-9]+/g,' ').trim();
    const tokens=tokenStr ? tokenStr.split(' ') : [];
    for(const tok of tokens){
      if(RED_LINE_TOKENS.has(tok) || RED_LINE_TOKENS.has(collapseRepeats(tok))){
        return {ok:false,code:'moderation_blocked',cleaned};
      }
    }
    const compact=variant.replace(/[^a-z]+/g,'');
    const collapsed=collapseRepeats(compact);
    for(const root of RED_LINE_ROOTS){
      const cRoot=collapseRepeats(root);
      if(compact.includes(root) || (cRoot.length>=6 && collapsed.includes(cRoot))){
        return {ok:false,code:'moderation_blocked',cleaned};
      }
    }
    const spaced=tokenStr.replace(/\b([a-z])\s+(?=[a-z]\b)/g,'$1');
    for(const tok of spaced ? spaced.split(' ') : []){
      if(RED_LINE_TOKENS.has(tok) || RED_LINE_TOKENS.has(collapseRepeats(tok))){
        return {ok:false,code:'moderation_blocked',cleaned};
      }
    }
  }
  return {ok:true,code:'',cleaned};
}
