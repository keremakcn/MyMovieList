import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test,afterEach} from 'node:test';
import worker,{validateProfile} from '../worker.mjs';
const id='11111111-1111-4111-8111-111111111111';
const sample=()=>({found:true,share_id:id,display_name:'<script>safe text</script>',avatar_id:'cat-lilac',films:[{tmdb_id:603,rating:9}]});
const env={SUPABASE_URL:'https://qiztpurcgtlfvvvjmpma.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',PROFILE_LIMITER:{limit:async()=>({success:true})},ASSETS:{fetch:async()=>new Response('<html>shell</html>',{headers:{'Content-Type':'text/html'}})}};
const originalFetch=globalThis.fetch;
afterEach(()=>{globalThis.fetch=originalFetch;});
const response=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});
const request=(path='/api/profiles/'+id,options={})=>new Request('https://profiles.myshelf.cloud'+path,options);

test('strict public DTO rejects private fields, duplicates, unsafe avatars and wrong types',()=>{
 assert.deepEqual(validateProfile({found:false}),{found:false});
 for(const v of [{found:false,note:'private'}, {found:false,favorite_actors:[1]}, {...sample(),email:'private'}, {...sample(),avatar_id:'../secret'},
  {...sample(),films:[{tmdb_id:603,note:'private'}]}, {...sample(),films:[{tmdb_id:603},{tmdb_id:603}]},
  {...sample(),films:[{tmdb_id:true}]}, {...sample(),counts:{total:1,watched:2,favorites:0,watchlist:0}}]) assert.throws(()=>validateProfile(v));
});

test('optional favorite_actors, favorite_directors, and top_studios validate strictly',()=>{
 const valid={...sample(),favorite_actors:[287,6193],favorite_directors:[525],top_studios:[41077,923]};
 assert.deepEqual(validateProfile(valid),valid);
 assert.deepEqual(validateProfile({...sample(),favorite_actors:[],favorite_directors:[],top_studios:[]}),{...sample(),favorite_actors:[],favorite_directors:[],top_studios:[]});
 for(const key of ['favorite_actors','favorite_directors','top_studios']){
  for(const bad of [
   null, '123', 123, {}, [true], ['525'], [0], [-1], [1.5], [10000000000],
   [525,525], [1,2,3,4,5,6,7], [{id:525}], [null]
  ]){
   assert.throws(()=>validateProfile({...sample(),[key]:bad}),`${key} should reject ${JSON.stringify(bad)}`);
  }
 }
 // Unexpected private keys still fail closed even when optional arrays are valid
 assert.throws(()=>validateProfile({...valid,note:'private'}));
 assert.throws(()=>validateProfile({...valid,show_people:true}));
 assert.throws(()=>validateProfile({...valid,studio_ids:[41077]}));
});

test('optional shared shelves validate strictly and hydrate deduplicated TMDB metadata',async()=>{
 const withShelves={...sample(),shelves:[{name:'En Sevdiğim',films:[{tmdb_id:603,rating:9},{tmdb_id:1538,rating:8}]}]};
 assert.deepEqual(validateProfile(withShelves),withShelves);
 for(const bad of [
  null, 'bad', {}, [{name:'',films:[]}], [{name:'ok\n',films:[]}], [{name:'x'.repeat(41),films:[]}],
  [{name:'Dup',films:[{tmdb_id:603},{tmdb_id:603}]}],
  [{name:'Private',films:[{tmdb_id:603,note:'secret'}]}],
  [{name:'TooMany',films:Array.from({length:25},(_,i)=>({tmdb_id:i+1}))}],
  Array.from({length:6},(_,i)=>({name:'S'+i,films:[{tmdb_id:i+1}]}))
 ]){
  assert.throws(()=>validateProfile({...sample(),shelves:bad}),`shelves should reject ${JSON.stringify(bad)}`);
 }
 const calls=[];
 globalThis.fetch=async url=>{
  calls.push(url);
  if(url.includes('supabase.co'))return response(withShelves);
  if(url.includes('/3/movie/603'))return response({id:603,title:'The Matrix',release_date:'1999-03-31',poster_path:'/m.jpg',backdrop_path:'/mb.jpg'});
  if(url.includes('/3/movie/1538'))return response({id:1538,title:'Collateral',release_date:'2004-08-04',poster_path:'/c.jpg',backdrop_path:'/cb.jpg'});
  return response({error:'not_found'},404);
 };
 const res=await worker.fetch(request('/api/profiles/'+id+'?language=tr'),env);
 assert.equal(res.status,200);
 const body=await res.json();
 assert.equal(body.shelves.length,1);
 assert.equal(body.shelves[0].name,'En Sevdiğim');
 assert.deepEqual(body.shelves[0].films.map(f=>f.title),['The Matrix','Collateral']);
 assert.equal(body.shelves[0].films[1].backdrop_path,'/cb.jpg');
 // Movie 603 appears in both films and shelves[0].films, deduplicated to 1 TMDB fetch
 const movieCalls=calls.filter(u=>u.includes('/3/movie/'));
 assert.equal(movieCalls.length,2);
});

test('anonymous read sends only public key to fixed RPC; metadata comes from shared gateway',async()=>{
 const calls=[]; globalThis.fetch=async(url,options)=>{calls.push([url,options]);return url.includes('supabase.co')?response(sample()):response({id:603,title:'The Matrix',release_date:'1999-03-31',poster_path:'/poster.jpg'});};
 const r=await worker.fetch(request('/api/profiles/'+id+'?invalid'),env);assert.equal(r.status,404);assert.equal(calls.length,0);
 const result=await worker.fetch(request('/api/profiles/'+id+'?language=tr',{headers:{Authorization:'Bearer ATTACKER',Cookie:'private'}}),env);
 assert.equal(result.status,200);const v=await result.json();assert.equal(v.films[0].title,'The Matrix');
 assert.equal(Object.hasOwn(v,'favorite_actors'),false);
 assert.equal(Object.hasOwn(v,'favorite_directors'),false);
 assert.equal(Object.hasOwn(v,'top_studios'),false);
 assert.equal(calls.length,2);assert.equal(calls[0][0],env.SUPABASE_URL+'/rest/v1/rpc/mml_public_profile');
 assert.deepEqual(calls[0][1].headers,{apikey:'sb_publishable_test','Content-Type':'application/json'});
 assert.deepEqual(JSON.parse(calls[0][1].body),{p_share_id:id});
 assert.equal(calls[0][1].redirect,'manual');assert.equal(result.headers.get('Cache-Control'),'no-store');
 assert.equal(result.headers.get('X-Robots-Tag'),'noindex, nofollow');
});

test('movie title presentation keeps Latin original titles for foreign films and Turkish titles for Turkish films',async()=>{
 const movies={
  155:{id:155,original_language:'en',original_title:'The Dark Knight',title:'Kara Şövalye',release_date:'2008-07-16',poster_path:'/dk.jpg'},
  406:{id:406,original_language:'fr',original_title:'La Haine',title:'Protesto',release_date:'1995-05-31',poster_path:'/lh.jpg'},
  32055:{id:32055,original_language:'tr',original_title:'Hababam Sınıfı',title:'The Chaos Class',release_date:'1975-04-01',poster_path:'/hs.jpg'},
  496243:{id:496243,original_language:'ko',original_title:'기생충',title:'Parasite',release_date:'2019-05-30',poster_path:'/pa.jpg'}
 };
 globalThis.fetch=async url=>{
  if(url.includes('supabase.co'))return response({...sample(),films:[{tmdb_id:155},{tmdb_id:406},{tmdb_id:32055},{tmdb_id:496243}]});
  const m=url.match(/\/movie\/(\d+)/);
  return response(movies[Number(m[1])]);
 };
 const res=await worker.fetch(request('/api/profiles/'+id+'?language=tr'),env);
 assert.equal(res.status,200);
 const body=await res.json();
 assert.deepEqual(body.films.map(f=>f.title),['The Dark Knight','La Haine','Hababam Sınıfı','Parasite']);
});

test('hydrates favorite_actors, favorite_directors, and top_studios anonymously without forwarding credentials',async()=>{
 const calls=[];
 globalThis.fetch=async(url,options)=>{
  calls.push([url,options]);
  if(url.includes('supabase.co')){
   return response({...sample(),favorite_actors:[287,138],favorite_directors:[525,138],top_studios:[41077,2]});
  }
  if(url.includes('/3/movie/603'))return response({id:603,title:'The Matrix',release_date:'1999-03-31',poster_path:'/poster.jpg'});
  if(url.includes('/3/person/287'))return response({id:287,name:'Brad Pitt',profile_path:'/brad.jpg'});
  if(url.includes('/3/person/525'))return response({id:525,name:'Christopher Nolan',profile_path:'/nolan.jpg'});
  if(url.includes('/3/person/138'))return response({id:138,name:'Quentin Tarantino',profile_path:'/qt.jpg'});
  if(url.includes('/3/company/41077'))return response({id:41077,name:'A24',logo_path:'/a24.png'});
  if(url.includes('/3/company/2'))return response({id:2,name:'Walt Disney Pictures',logo_path:'/bad/../path.svg'});
  return response({error:'not_found'},404);
 };
 const res=await worker.fetch(request('/api/profiles/'+id+'?language=tr',{headers:{Authorization:'Bearer SECRET',Cookie:'sid=1'}}),env);
 assert.equal(res.status,200);
 const v=await res.json();
 assert.deepEqual(v.favorite_actors,[
  {id:287,name:'Brad Pitt',profile_path:'/brad.jpg'},
  {id:138,name:'Quentin Tarantino',profile_path:'/qt.jpg'}
 ]);
 assert.deepEqual(v.favorite_directors,[
  {id:525,name:'Christopher Nolan',profile_path:'/nolan.jpg'},
  {id:138,name:'Quentin Tarantino',profile_path:'/qt.jpg'}
 ]);
 assert.deepEqual(v.top_studios,[
  {id:41077,name:'A24',logo_path:'/a24.png'},
  {id:2,name:'Walt Disney Pictures',logo_path:null}
 ]);
 // Person 138 appears in both actors and directors; deduplicated to 1 upstream person call
 const personCalls=calls.filter(([u])=>u.includes('/3/person/'));
 assert.equal(personCalls.length,3);
 assert.ok(personCalls.every(([u,o])=>u.endsWith('?language=tr-TR') && o.redirect==='manual' && !o.headers));
 const companyCalls=calls.filter(([u])=>u.includes('/3/company/'));
 assert.equal(companyCalls.length,2);
 assert.ok(companyCalls.every(([,o])=>o.redirect==='manual' && !o.headers));
});

test('people and studio hydration fails open cleanly when catalog is unavailable or returns wrong ID',async()=>{
 globalThis.fetch=async url=>{
  if(url.includes('supabase.co')){
   return response({...sample(),favorite_actors:[287],favorite_directors:[525],top_studios:[41077]});
  }
  if(url.includes('/3/person/287'))return response({id:999,name:'Wrong Person',profile_path:'/x.jpg'});
  if(url.includes('/3/person/525'))return response({error:'quota'},429);
  if(url.includes('/3/company/41077'))return new Response('redirect',{status:302});
  return response({id:603,title:'The Matrix'});
 };
 const res=await worker.fetch(request('/api/profiles/'+id),env);
 assert.equal(res.status,200);
 const v=await res.json();
 assert.deepEqual(v.favorite_actors,[{id:287,name:null,profile_path:null}]);
 assert.deepEqual(v.favorite_directors,[{id:525,name:null,profile_path:null}]);
 assert.deepEqual(v.top_studios,[{id:41077,name:null,logo_path:null}]);
});

test('private and missing profiles return the same anonymous response and never load films',async()=>{
 let calls=0;globalThis.fetch=async()=>{calls++;return response({found:false});};
 const r=await worker.fetch(request(),env);assert.equal(r.status,404);assert.deepEqual(await r.json(),{found:false});assert.equal(calls,1);
});

test('revocation is re-read on every request, including after public success',async()=>{
 let visible=true,calls=0;globalThis.fetch=async url=>{if(url.includes('supabase.co')){calls++;return response(visible?sample():{found:false});}return response({id:603,title:'Movie'});};
 assert.equal((await worker.fetch(request(),env)).status,200);visible=false;
 assert.equal((await worker.fetch(request(),env)).status,404);assert.equal(calls,2);
});

test('no arbitrary target, authenticated RPC, method or static file can be proxied',async()=>{
 globalThis.fetch=async()=>{throw Error('Must not fetch');};
 for(const path of ['/api/profiles/'+id+'?url=https://attacker.test','/api/profiles/not-uuid','/rest/v1/mml_library','/worker.mjs','/avatars/secret.svg'])assert.equal((await worker.fetch(request(path),env)).status,404);
 assert.equal((await worker.fetch(request('/api/profiles/'+id,{method:'POST'}),env)).status,405);
 assert.equal((await worker.fetch(request('/api/profiles/'+id+'?language=xx'),env)).status,400);
});

test('limiter is required, rate exhaustion blocks provider calls',async()=>{
 globalThis.fetch=async()=>{throw Error('Must not fetch');};
 assert.equal((await worker.fetch(request(),{...env,PROFILE_LIMITER:null})).status,503);
 assert.equal((await worker.fetch(request(),{...env,PROFILE_LIMITER:{limit:async()=>({success:false})}})).status,429);
});

test('provider errors, redirects, large or untrusted JSON fail closed without leaked diagnostics',async()=>{
 for(const data of [response({error:'SECRET-UPSTREAM'},500),response({...sample(),note:'SECRET-NOTE'}),response({...sample(),favorite_actors:['bad']}),response({found:true,display_name:'x'.repeat(20000)}),new Response('redirect',{status:302})]){
  globalThis.fetch=async()=>data;const r=await worker.fetch(request(),env);assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'service_unavailable'});
 }
});

test('missing catalog metadata preserves profile and only public film ID',async()=>{
 globalThis.fetch=async url=>url.includes('supabase.co')?response(sample()):response({error:'quota'},429);
 const r=await worker.fetch(request(),env);assert.equal(r.status,200);const film=(await r.json()).films[0];assert.equal(film.title,'#603');assert.equal(film.poster_path,null);
});

test('shell and bundled avatars carry privacy headers; HEAD has no body',async()=>{
 for(const path of ['/u/'+id,'/app.js','/avatars/cat-lilac.svg']){
  const r=await worker.fetch(request(path),env);assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'no-store');assert.ok(r.headers.get('Content-Security-Policy').includes("frame-ancestors 'none'"));
 }
 const head=await worker.fetch(request('/u/'+id,{method:'HEAD'}),env);assert.equal(await head.text(),'');
});

test('named profile uses the anonymous username RPC and rejects a mismatched projection',async()=>{
 const calls=[];
 globalThis.fetch=async(url,options)=>{calls.push([url,options]);return url.includes('supabase.co')?response({...sample(),username:'deniz'}):response({id:603,title:'Film'});};
 const r=await worker.fetch(request('/u/_api/DeNiZ'),env);assert.equal(r.status,200);
 assert.equal((await r.json()).username,'deniz');
 assert.equal(calls[0][0],env.SUPABASE_URL+'/rest/v1/rpc/mml_public_profile_by_username');
 assert.deepEqual(JSON.parse(calls[0][1].body),{p_username:'deniz'});
 assert.deepEqual(calls[0][1].headers,{apikey:'sb_publishable_test','Content-Type':'application/json'});
 globalThis.fetch=async()=>response({...sample(),username:'another_name'});
 assert.equal((await worker.fetch(request('/u/_api/deniz'),env)).status,503);
});

test('root-domain profile assets stay within /u and never expose source files',async()=>{
 const paths=[];const rootEnv={...env,ASSETS:{fetch:async r=>{paths.push(new URL(r.url).pathname);return new Response('asset');}}};
 for(const [path,asset] of [['/u/deniz','/index.html'],['/u/','/index.html'],['/u/_assets/app.js','/app.js'],['/u/_assets/avatars/cat-luna.svg','/avatars/cat-luna.svg']]){
  const r=await worker.fetch(new Request('https://myshelf.cloud'+path),rootEnv);
  assert.equal(r.status,200);assert.equal(paths.at(-1),asset);
 }
 for(const path of ['/u/_assets/worker.mjs','/u/_assets/avatars/private.svg','/u/_api/a','/u/_assets/private.sql'])assert.equal((await worker.fetch(request(path),rootEnv)).status,404);
});

test('named private profile still hides identity and never fetches movie metadata',async()=>{
 let calls=0;globalThis.fetch=async()=>{calls++;return response({found:false});};
 const r=await worker.fetch(request('/u/_api/deniz'),env);
 assert.equal(r.status,404);assert.deepEqual(await r.json(),{found:false});assert.equal(calls,1);
});

test('public profile UI files contain zero inline style attributes for strict CSP',async()=>{
 for(const file of ['../public/index.html','../public/app.js']){
  const content=await readFile(new URL(file,import.meta.url),'utf8');
  assert.equal(/\bstyle\s*=|\.style\./i.test(content),false,`${file} must not use inline styles`);
 }
});

test('named profile hydrates anonymous follow_counts and fails open when RPC is unavailable',async()=>{
 globalThis.fetch=async url=>{
  if(url.includes('mml_public_profile_by_username'))return response({...sample(),username:'deniz'});
  if(url.includes('mml_follow_status'))return response({username:'deniz',follower_count:254,following_count:1223});
  return response({id:603,title:'The Matrix',release_date:'1999-03-31',poster_path:'/m.jpg'});
 };
 const okRes=await worker.fetch(request('/u/_api/deniz?language=tr'),env);
 assert.equal(okRes.status,200);
 const okBody=await okRes.json();
 assert.deepEqual(okBody.follow_counts,{followers:254,following:1223});

 globalThis.fetch=async url=>{
  if(url.includes('mml_public_profile_by_username'))return response({...sample(),username:'deniz'});
  if(url.includes('mml_follow_status'))return response({error:'setup_required'},503);
  return response({id:603,title:'The Matrix',release_date:'1999-03-31',poster_path:'/m.jpg'});
 };
 const failOpen=await worker.fetch(request('/u/_api/deniz?language=tr'),env);
 assert.equal(failOpen.status,200);
 const foBody=await failOpen.json();
 assert.equal(Object.hasOwn(foBody,'follow_counts'),false);
});
