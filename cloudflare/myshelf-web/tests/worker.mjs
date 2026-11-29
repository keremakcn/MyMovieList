import assert from 'node:assert/strict';
import {test} from 'node:test';
import worker,{seal} from '../worker.mjs';

const A='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const env={SESSION_SECRET:'11'.repeat(32),SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',AUTH_LIMITER:{limit:async()=>({success:true})},API_LIMITER:{limit:async()=>({success:true})},ASSETS:{fetch:async()=>new Response('<html>public shell</html>',{headers:{'Content-Type':'text/html'}})}};
const auth={user:{id:A,email:'a@example.test',user_metadata:{mml_registration:'pending-v1'}},access_token:'PRIVATE-ACCESS',refresh_token:'PRIVATE-REFRESH',expires_in:3600};
const data={status:'Watchlist',rating:null,note:'PRIVATE NOTE',favorite:false,watched_date:null,added_at:'2026-10-09T10:00:00.000000+00:00',order_key:'00000000000000000001:'+A,deleted_at:null,custom:null};

test('Social uses only anonymous public RPCs, even for a signed-in visitor',async()=>{
  await mock(async calls=>{
    const response=await worker.fetch(new Request('https://myshelf.cloud/api/social?view=people&q=%40alice',{headers:{Cookie:await sessionCookie(),Authorization:'Bearer MUST-NOT-FORWARD'}}),env);
    assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');
    assert.equal(calls.length,1);assert(calls[0].url.endsWith('/rpc/mml_social_page'));
    assert(!calls[0].options.headers.Authorization);assert.deepEqual(JSON.parse(calls[0].options.body),{p_view:'people',p_query:'alice',p_cursor:null});
  },()=>ok({protocol:1,view:'people',rows:[{username:'alice',display_name:'Alice',avatar_id:'cat-luna'}],next_cursor:null,week_start:'2026-10-12',week_end:'2026-10-18'}));
});
test('Social rejects malformed requests and refuses unexpected private response fields',async()=>{
  await mock(async calls=>{
    for(const path of ['?view=private','?q='+encodeURIComponent('x'.repeat(61)),'?view=people&view=week','?cursor=invalid'])assert.equal((await worker.fetch(new Request('https://myshelf.cloud/api/social'+path),env)).status,400);
    assert.equal(calls.length,0);
    const response=await worker.fetch(new Request('https://myshelf.cloud/api/social'),env);
    assert.equal(response.status,502);assert(!(await response.text()).includes('PRIVATE NOTE'));
  },()=>ok({protocol:1,view:'people',rows:[{username:'alice',display_name:'Alice',avatar_id:'cat-luna',note:'PRIVATE NOTE'}],next_cursor:null,week_start:'2026-10-12',week_end:'2026-10-18'}));
});
test('For-you, Stats and Social direct links and refreshes resolve to the app shell',async()=>{
  for(const route of ['/stats','/recommendations','/social?view=week','/social?q=alice']){
    const response=await worker.fetch(new Request('https://myshelf.cloud'+route),env);
    assert.equal(response.status,200);assert((await response.text()).includes('public shell'));
  }
});
async function mock(run,handler){const original=globalThis.fetch,calls=[];globalThis.fetch=async(url,options={})=>{calls.push({url:String(url),options});return handler(String(url),options,calls);};try{return await run(calls);}finally{globalThis.fetch=original;}}
function request(path,body={},headers={}){return new Request('https://myshelf.cloud/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://myshelf.cloud','X-MyShelf-Client':'web-v1',...headers},body:JSON.stringify(body)});}
const ok=v=>new Response(JSON.stringify(v),{headers:{'Content-Type':'application/json'}});
function value(s={}){return {user_id:A,email:'a@example.test',access:'PRIVATE-ACCESS',refresh:'PRIVATE-REFRESH',expires:Date.now()+3600000,deadline:Date.now()+86400000,...s};}
async function sessionCookie(s={}){return '__Host-myshelf_session='+await seal(env,value(s),'session');}

test('Google login binds the callback to the initiating browser and establishes a normal session',async()=>{
  await mock(async calls=>{
    const start=await worker.fetch(request('auth/google/start'),env);
    assert.equal(start.status,200);
    const authorize=new URL((await start.json()).url);
    assert.equal(authorize.origin,env.SUPABASE_URL);
    assert.equal(authorize.searchParams.get('provider'),'google');
    const callback=new URL(authorize.searchParams.get('redirect_to'));
    assert.equal(callback.href,'https://myshelf.cloud/api/auth/google/callback');
    callback.searchParams.set('code','example-code');
    const pending=start.headers.getSetCookie()[0];
    assert.match(pending,/HttpOnly; SameSite=Lax/);
    const unbound=await worker.fetch(new Request(callback),env);
    assert.equal(unbound.headers.get('Location'),'/?google=failed');
    assert.equal(calls.length,0);
    const options={headers:{Cookie:pending.split(';')[0]}};
    const cancelled=await worker.fetch(new Request(callback+'&error=access_denied',options),env);
    assert.equal(cancelled.headers.get('Location'),'/?google=failed');
    assert.equal(calls.length,0);
    const done=await worker.fetch(new Request(callback,options),env);
    assert.equal(done.status,303);
    assert.equal(done.headers.get('Location'),'/library');
    assert.equal(done.headers.get('Cache-Control'),'no-store');
    assert(done.headers.getSetCookie().some(c=>c.startsWith('__Host-myshelf_session=') && c.includes('SameSite=Strict')));
    const exchange=calls[0];
    assert.equal(exchange.url,env.SUPABASE_URL+'/auth/v1/token?grant_type=pkce');
    const body=JSON.parse(exchange.options.body);
    assert.equal(body.auth_code,'example-code');
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body.code_verifier));
    assert.equal(Buffer.from(digest).toString('base64url'),authorize.searchParams.get('code_challenge'));
  },()=>ok(auth));
});

test('Direct Google OIDC uses myshelf.cloud redirect_uri, SHA-256 hex nonce and Supabase id_token',async()=>{
  const directEnv={...env,GOOGLE_CLIENT_ID:'12345.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-google-secret'};
  await mock(async calls=>{
    const start=await worker.fetch(request('auth/google/start'),directEnv);
    assert.equal(start.status,200);
    const authorize=new URL((await start.json()).url);
    assert.equal(authorize.origin,'https://accounts.google.com');
    assert.equal(authorize.pathname,'/o/oauth2/v2/auth');
    assert.equal(authorize.searchParams.get('client_id'),'12345.apps.googleusercontent.com');
    assert.equal(authorize.searchParams.get('redirect_uri'),'https://myshelf.cloud/api/auth/google/callback');
    assert.equal(authorize.searchParams.get('code_challenge_method'),'S256');
    const state=authorize.searchParams.get('state');
    const nonceHash=authorize.searchParams.get('nonce');
    assert.match(nonceHash,/^[0-9a-f]{64}$/);
    const pending=start.headers.getSetCookie()[0].split(';')[0];

    // Wrong state is rejected before calling Google or Supabase
    const badState=await worker.fetch(new Request('https://myshelf.cloud/api/auth/google/callback?code=4/0Atestcode&state=wrong',{headers:{Cookie:pending}}),directEnv);
    assert.equal(badState.headers.get('Location'),'/?google=failed');
    assert.equal(calls.length,0);

    // Valid callback with Google slash auth code exchanges id_token + raw nonce with Supabase
    const cb='https://myshelf.cloud/api/auth/google/callback?code='+encodeURIComponent('4/0Atest_code-1.2')+'&state='+encodeURIComponent(state);
    const done=await worker.fetch(new Request(cb,{headers:{Cookie:pending}}),directEnv);
    assert.equal(done.status,303);
    assert.equal(done.headers.get('Location'),'/library');
    assert(done.headers.getSetCookie().some(c=>c.startsWith('__Host-myshelf_session=')));
    assert.equal(calls.length,2);
    assert.equal(calls[0].url,'https://oauth2.googleapis.com/token');
    const tokenParams=new URLSearchParams(calls[0].options.body);
    assert.equal(tokenParams.get('code'),'4/0Atest_code-1.2');
    assert.equal(tokenParams.get('client_secret'),'test-google-secret');
    assert.equal(calls[1].url,directEnv.SUPABASE_URL+'/auth/v1/token?grant_type=id_token');
    const supaBody=JSON.parse(calls[1].options.body);
    assert.equal(supaBody.provider,'google');
    assert.equal(supaBody.id_token,'header.'+'a'.repeat(40)+'.sig');
    const computedHex=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(supaBody.nonce))).toString('hex');
    assert.equal(computedHex,nonceHash);
  },url=>url==='https://oauth2.googleapis.com/token' ? ok({id_token:'header.'+'a'.repeat(40)+'.sig'}) : ok(auth));
});

test('Native Google relay shows myshelf.cloud, rejects open redirects and binds ticket to PKCE verifier',async()=>{
  const directEnv={...env,GOOGLE_CLIENT_ID:'12345.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-google-secret'};
  const nativeVerifier='V'.repeat(43);
  const nativeChallenge=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(nativeVerifier))).toString('base64url');
  await mock(async calls=>{
    // Reject non-loopback redirect_to (no open redirect)
    const evil=await worker.fetch(new Request(`https://myshelf.cloud/api/auth/google/native/start?redirect_to=${encodeURIComponent('https://evil.test/cb')}&code_challenge=${nativeChallenge}`),directEnv);
    assert.equal(evil.status,400);

    const localCb='http://127.0.0.1:54321/account/google/callback/abcdef0123456789_key';
    const start=await worker.fetch(new Request(`https://myshelf.cloud/api/auth/google/native/start?redirect_to=${encodeURIComponent(localCb)}&code_challenge=${nativeChallenge}`),directEnv);
    assert.equal(start.status,302);
    const authorize=new URL(start.headers.get('Location'));
    assert.equal(authorize.origin,'https://accounts.google.com');
    assert.equal(authorize.searchParams.get('redirect_uri'),'https://myshelf.cloud/api/auth/google/callback');
    const pending=start.headers.getSetCookie()[0].split(';')[0];

    const cbUrl=`https://myshelf.cloud/api/auth/google/callback?code=${encodeURIComponent('4/0AnativeCode')}&state=${encodeURIComponent(authorize.searchParams.get('state'))}`;
    const returned=await worker.fetch(new Request(cbUrl,{headers:{Cookie:pending}}),directEnv);
    assert.equal(returned.status,303);
    const back=new URL(returned.headers.get('Location'));
    assert.equal(back.origin+back.pathname,localCb);
    const ticket=back.searchParams.get('code');
    assert(ticket && ticket.includes('.') && !ticket.includes('header.'));

    // Wrong verifier cannot redeem ticket
    const wrong=await worker.fetch(new Request('https://myshelf.cloud/api/auth/google/native/exchange',{
      method:'POST',headers:{'Content-Type':'application/json','X-MyShelf-Client':'native-v1'},
      body:JSON.stringify({ticket,code_verifier:'W'.repeat(43)}),
    }),directEnv);
    assert.equal(wrong.status,422);

    // Correct verifier redeems ticket for Supabase session
    const redeemed=await worker.fetch(new Request('https://myshelf.cloud/api/auth/google/native/exchange',{
      method:'POST',headers:{'Content-Type':'application/json','X-MyShelf-Client':'native-v1'},
      body:JSON.stringify({ticket,code_verifier:nativeVerifier}),
    }),directEnv);
    assert.equal(redeemed.status,200);
    const sess=await redeemed.json();
    assert.equal(sess.user.id,A);
  },url=>url==='https://oauth2.googleapis.com/token' ? ok({id_token:'header.'+'b'.repeat(40)+'.sig'}) : ok(auth));
});

test('cross-origin mutations and GET writes are denied before contacting Supabase',async()=>{
  await mock(async calls=>{
    const cross=await worker.fetch(request('auth/signin',{email:'a@example.test',password:'secret-password'},{Origin:'https://evil.test'}),env);assert.equal(cross.status,403);
    assert.equal((await worker.fetch(new Request('https://myshelf.cloud/api/auth/signout'),env)).status,405);assert.equal(calls.length,0);
  },()=>{throw Error('must not reach upstream');});
});
test('sessions are encrypted HttpOnly host-only cookies, never browser JSON tokens',async()=>{
  await mock(async()=>{
    const response=await worker.fetch(request('auth/signin',{email:'a@example.test',password:'secret-password'}),env);
    assert.equal(response.status,200);const raw=await response.text();assert(!raw.includes('PRIVATE-ACCESS') && !raw.includes('PRIVATE-REFRESH'));
    const c=response.headers.getSetCookie().find(c=>c.startsWith('__Host-myshelf_session='));
    for(const flag of ['HttpOnly','Secure','SameSite=Strict','Path=/'])assert(c.includes(flag));assert(!c.includes('PRIVATE-ACCESS'));assert(!c.includes('Domain='));
  },()=>ok(auth));
});
test('password creation and recovery require a verified matching flow',async()=>{
  await mock(async calls=>{
    assert.equal((await worker.fetch(request('auth/reset-password',{password:'new-password'}),env)).status,401);
    assert.equal((await worker.fetch(request('auth/complete-signup',{password:'new-password',profile:{display_name:'User',avatar_id:'cat-luna'}}),env)).status,401);
    assert.equal(calls.length,0);
  },()=>{throw Error('unverified password update');});
});
test('email-code verification for an existing account cannot change its password',async()=>{
  await mock(async()=>{
    const response=await worker.fetch(request('auth/verify',{email:'a@example.test',flow:'signup',code:'123456'}),env);
    assert.deepEqual(await response.json(),{existing:true});assert(response.headers.get('Set-Cookie').includes('Max-Age=0'));
  },()=>ok({...auth,user:{...auth.user,user_metadata:{mml_registration:'complete-v1'}}}));
});
test('signup flow is restricted to verified username and then password',async()=>{
  await mock(async calls=>{
    const response=await worker.fetch(request('auth/verify',{email:'a@example.test',flow:'signup',code:'123456'}),env);
    assert.equal((await response.clone().json()).user_id,A);
    const c=response.headers.getSetCookie()[0].split(';')[0];
    const attempt=await worker.fetch(request('auth/reset-password',{password:'new-password'},{Cookie:c}),env);
    assert.equal(attempt.status,401);assert.equal(calls.length,1);
    const claim=await worker.fetch(request('auth/claim-username',{username:'alice'},{Cookie:c}),env);
    assert.deepEqual(await claim.json(),{status:'claimed',username:'alice'});
    assert.equal(calls.at(-1).options.headers.Authorization,'Bearer PRIVATE-ACCESS');
  },url=>url.endsWith('mml_claim_username')?ok({status:'claimed',username:'alice'}):ok(auth));
});
test('stale account tabs cannot upload one owner’s library into another owner’s account',async()=>{
  await mock(async calls=>{
    const c=await sessionCookie();const response=await worker.fetch(request('sync/pull',{cursor:0,timed:true},{Cookie:c,'X-MyShelf-Owner':B}),env);
    assert.equal(response.status,409);assert.equal(calls.length,0);
  },()=>{throw Error('wrong owner upstream');});
});
test('public-facing profile fields reject prohibited names before Auth is updated',async()=>{
  await mock(async calls=>{const c=await sessionCookie();const response=await worker.fetch(request('profile/update',{profile:{display_name:'h1tl3r',avatar_id:'cat-luna'}},{Cookie:c,'X-MyShelf-Owner':A}),env);assert.equal(response.status,422);assert.equal(calls.length,0);},()=>{throw Error('invalid name must not reach Auth');});
});
test('tampered cookie is rejected and private notes cannot select upstream routes',async()=>{
  await mock(async calls=>{
    const response=await worker.fetch(request('sync/pull',{cursor:0},{Cookie:'__Host-myshelf_session=invalid','X-MyShelf-Owner':A}),env);
    assert.equal(response.status,401);assert.equal(calls.length,0);
    const proxy=await worker.fetch(new Request('https://myshelf.cloud/api/catalog/movie/603?api_key=attacker'),env);assert.equal(proxy.status,400);assert.equal(calls.length,0);
  },()=>{throw Error('invalid request upstream');});
});
test('timed sync matches desktop record contract and retains operation IDs',async()=>{
  await mock(async calls=>{
    const cookie=await sessionCookie();const operation={operation_id:A,record_key:'tmdb:603',expected_revision:4,data,field_versions:{note:'2026-10-09T11:00:00.000000+00:00'}};
    const response=await worker.fetch(request('sync/push',{operation,timed:true},{Cookie:cookie,'X-MyShelf-Owner':A}),env);
    assert.equal(response.status,200);const call=calls.at(-1);assert(call.url.endsWith('/mml_push_change_timed'));
    const body=JSON.parse(call.options.body);assert.equal(body.p_operation_id,A);assert.deepEqual(body.p_data,data);assert.deepEqual(body.p_field_versions,operation.field_versions);
    assert.equal(call.options.headers.Authorization,'Bearer PRIVATE-ACCESS');
    assert.equal(response.headers.get('Cache-Control'),'no-store');
  },()=>ok({status:'applied',record_key:'tmdb:603',revision:5}));
});
test('public catalog requests never forward account credentials',async()=>{
  await mock(async calls=>{
    const response=await worker.fetch(new Request('https://myshelf.cloud/api/catalog/movie/603?language=tr-TR',{headers:{Cookie:await sessionCookie(),Authorization:'Bearer MUST-NOT-FORWARD'}}),env);
    assert.equal(response.status,200);assert.equal(calls[0].url,'https://api.myshelf.cloud/3/movie/603?language=tr-TR');assert(!calls[0].options.headers.Authorization);
  },()=>ok({id:603}));
});
test('upstream errors redact submitted data and retain refreshed sessions',async()=>{
  await mock(async()=>{
    const cookie=await sessionCookie({expires:Date.now()-1000});
    const response=await worker.fetch(request('sync/pull',{cursor:0},{Cookie:cookie,'X-MyShelf-Owner':A}),env);
    assert.equal(response.status,503);assert.equal((await response.json()).error,'cloud_unavailable');assert(response.headers.get('Set-Cookie')?.includes('myshelf_session='));
  },url=>url.includes('grant_type=refresh_token')?ok(auth):new Response('{"message":"PRIVATE NOTE A PRIVATE-ACCESS"}',{status:500}));
});
test('limits fail closed and assets have strict script/frame policy',async()=>{
  const broken={...env,API_LIMITER:null};assert.equal((await worker.fetch(new Request('https://myshelf.cloud/api/status'),broken)).status,503);
  const response=await worker.fetch(new Request('https://myshelf.cloud/library'),env);assert.equal(response.status,200);assert(response.headers.get('Content-Security-Policy').includes("frame-ancestors 'none'"));assert(!response.headers.get('Content-Security-Policy').includes('unsafe-inline'));
});

test('person preference writes are authenticated, owner-bound and validated',async()=>{
  await mock(async calls=>{
    const cookie=await sessionCookie(),headers={Cookie:cookie,'X-MyShelf-Owner':A};
    const operation={operation_id:A,person_id:6384,role:'actor',favorite:true,edited_at:'2026-10-11T12:00:00Z'};
    const response=await worker.fetch(request('people/push',{operation},headers),env);
    assert.equal(response.status,200);const call=calls.at(-1);assert(call.url.endsWith('/mml_write_person_favorite'));
    const body=JSON.parse(call.options.body);assert.equal(body.p_person_id,6384);assert.equal(body.p_role,'actor');assert(!('p_user_id' in body));
    assert.equal(call.options.headers.Authorization,'Bearer PRIVATE-ACCESS');
    assert.equal((await worker.fetch(request('people/push',{operation},{...headers,'X-MyShelf-Owner':B}),env)).status,409);
    assert.equal((await worker.fetch(request('people/push',{operation:{...operation,photo:'PRIVATE'}},headers),env)).status,422);
    assert.equal((await worker.fetch(request('people/pull',{cursor:-1},headers),env)).status,400);
  },()=>ok({status:'applied'}));
});
test('internal person pages use public catalog calls without private credentials',async()=>{
  await mock(async calls=>{
    const response=await worker.fetch(new Request('https://myshelf.cloud/api/catalog/person/6384?language=tr-TR&append_to_response=movie_credits',{headers:{Cookie:await sessionCookie()}}),env);
    assert.equal(response.status,200);assert(calls[0].url.includes('/3/person/6384?'));assert(!calls[0].options.headers.Authorization);
    for(const path of ['/people','/person/6384'])assert.equal((await worker.fetch(new Request('https://myshelf.cloud'+path),env)).status,200);
  },()=>ok({id:6384}));
});

test('movie and person routes inject escaped Open Graph metadata and fail open on catalog outage',async()=>{
  const htmlEnv={...env,ASSETS:{fetch:async()=>new Response('<!doctype html><html><head><title>MyMovieList</title><meta property="og:title" content="Default"></head><body></body></html>',{headers:{'Content-Type':'text/html'}})}};
  await mock(async calls=>{
    const res=await worker.fetch(new Request('https://myshelf.cloud/movie/603',{headers:{Cookie:await sessionCookie(),'Accept-Language':'en-US'}}),htmlEnv);
    assert.equal(res.status,200);
    const body=await res.text();
    assert(body.includes('<title>The Matrix &amp; &quot;Reloaded&quot; (1999) · MyMovieList</title>'));
    assert(body.includes('https://image.tmdb.org/t/p/w500/matrix.jpg'));
    assert(body.includes('content="summary_large_image"'));
    assert(!body.includes('<script>'));
    assert(!calls[0].options.headers.Authorization);
    assert(!calls[0].options.headers.Cookie);
  },()=>ok({id:603,title:'The Matrix & "Reloaded"',release_date:'1999-03-31',overview:'<script>alert(1)</script> A hacker learns the truth.',poster_path:'/matrix.jpg'}));

  await mock(async()=>{
    const res=await worker.fetch(new Request('https://myshelf.cloud/movie/603'),htmlEnv);
    assert.equal(res.status,200);
    assert((await res.text()).includes('<title>MyMovieList</title>'));
  },()=>{throw new Error('network down');});
});

test('Google onboarding profile/setup validates display name, claims username once, and updates profile',async()=>{
  await mock(async calls=>{
    const cookie=await sessionCookie(),headers={Cookie:cookie,'X-MyShelf-Owner':A};
    // Empty display name rejected
    const emptyName=await worker.fetch(request('profile/setup',{username:'kerem_cine',profile:{display_name:'   ',avatar_id:'cat-luna'}},headers),env);
    assert.equal(emptyName.status,422);
    assert.equal((await emptyName.json()).error,'display_name_required');

    // Invalid username rejected when handle is missing
    const badUser=await worker.fetch(request('profile/setup',{username:'1bad',profile:{display_name:'Kerem',avatar_id:'cat-luna'}},headers),env);
    assert.equal(badUser.status,422);
    assert.equal((await badUser.json()).error,'invalid_username');

    // Fresh Google user claims username and updates display_name + avatar
    const done=await worker.fetch(request('profile/setup',{username:'kerem_cine',profile:{display_name:'Kerem',avatar_id:'cat-sunshine'}},headers),env);
    assert.equal(done.status,200);
    const body=await done.json();
    assert.equal(body.updated,true);
    assert.equal(body.username,'kerem_cine');
    assert.deepEqual(body.profile,{display_name:'Kerem',avatar_id:'cat-sunshine'});
    assert(calls.some(c=>c.url.endsWith('/mml_claim_username') && JSON.parse(c.options.body).p_username==='kerem_cine'));
    assert(calls.some(c=>c.url.endsWith('/auth/v1/user') && c.options.method==='PUT' && JSON.parse(c.options.body).data.mml_profile.display_name==='Kerem'));
  },url=>{
    if(url.endsWith('/mml_username_status'))return ok({username:null});
    if(url.endsWith('/mml_claim_username'))return ok({status:'claimed',username:'kerem_cine'});
    return ok({id:A});
  });

  // Separate check for taken status
  await mock(async()=>{
    const cookie=await sessionCookie(),headers={Cookie:cookie,'X-MyShelf-Owner':A};
    const taken=await worker.fetch(request('profile/setup',{username:'taken_name',profile:{display_name:'Kerem',avatar_id:'cat-sunshine'}},headers),env);
    assert.equal(taken.status,409);
    assert.equal((await taken.json()).error,'username_taken');
  },url=>{
    if(url.endsWith('/mml_username_status'))return ok({username:null});
    if(url.endsWith('/mml_claim_username'))return ok({status:'taken'});
    return ok({});
  });
});
