import assert from 'node:assert/strict';
import {test} from 'node:test';
import {checkReviewText,reviewTextAllowed} from '../public/content-policy.mjs';
import worker,{seal} from '../worker.mjs';

const SECRET='0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const USER='11111111-1111-4111-8111-111111111111';
const REV_ID='22222222-2222-4222-8222-222222222222';
const REP_ID='33333333-3333-4333-8333-333333333333';

function makeEnv(){
  return {
    SUPABASE_URL:'https://demo.supabase.co',
    SUPABASE_PUBLISHABLE_KEY:'sb_publishable_demo_key',
    SESSION_SECRET:SECRET,
    API_LIMITER:{limit:async()=>({success:true})},
    AUTH_LIMITER:{limit:async()=>({success:true})},
    ASSETS:{fetch:async()=>new Response('<html><head><title>MyMovieList</title></head><body></body></html>',{headers:{'Content-Type':'text/html'}})},
  };
}

test('content-policy allows cinema criticism and mild character slang while blocking red lines',()=>{
  assert.equal(reviewTextAllowed('O filmdeki kötü karakter tam bir pislikti ama oyunculuk efsaneydi.'),true);
  assert.equal(reviewTextAllowed('What a damn good thriller, the villain was a total jerk!'),true);
  assert.equal(reviewTextAllowed('Schindler’s List filmindeki Yahudiler’in hikayesi çok dokunaklıydı.'),true);
  assert.equal(reviewTextAllowed('Nazım Hikmet şiirleri ve klasik sinema atmosferi harika.'),true);
  assert.equal(reviewTextAllowed('Koca şehirde yapayalnız kalan bir dedektifin hikayesi.'),true);

  assert.equal(checkReviewText('https://spam.example.com tıkla kazan').code,'links_not_allowed');
  assert.equal(checkReviewText('Telegram grubuma gel t.me/bonus').code,'links_not_allowed');
  assert.equal(checkReviewText('aaaaaaaaaaaaaaaaaaaa').code,'spam_not_allowed');
  assert.equal(checkReviewText('Heil Hitler en iyisi').code,'moderation_blocked');
  assert.equal(checkReviewText('o.r.o.s.p.u cocugu seni').code,'moderation_blocked');
  assert.equal(checkReviewText('s1k3y1m boyle filmi').code,'moderation_blocked');
  assert.equal(checkReviewText('a m k ne sacma').code,'moderation_blocked');
  assert.equal(checkReviewText('x').code,'empty_review');
  assert.equal(checkReviewText('a'.repeat(1001)).code,'too_long');
});

test('worker review, reply, like, report and block endpoints enforce auth, origin, moderation and RPC contracts',async()=>{
  const env=makeEnv();
  const seen=[];
  const origFetch=globalThis.fetch;
  globalThis.fetch=async(url,init)=>{
    const u=String(url);
    const body=init?.body ? JSON.parse(init.body) : null;
    seen.push({url:u,headers:init?.headers || {},body});
    if(u.endsWith('/rest/v1/rpc/mml_movie_reviews')){
      return new Response(JSON.stringify({reviews:[],my_review:null,ugc_accepted:false,has_username:true,next_cursor:null}),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_review_feed')){
      return new Response(JSON.stringify({rows:[],ugc_accepted:true,has_username:true,next_cursor:null}),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_upsert_movie_review')){
      return new Response(JSON.stringify({id:REV_ID,tmdb_id:body.p_tmdb_id,kind:'review',body:body.p_body,is_spoiler:body.p_is_spoiler,rating:body.p_rating,share_to_feed:body.p_share_to_feed,is_mine:true}),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_create_feed_post')){
      return new Response(JSON.stringify({id:REV_ID,tmdb_id:body.p_tmdb_id,kind:'feed',body:body.p_body,is_spoiler:body.p_is_spoiler,rating:body.p_rating,share_to_feed:true,is_mine:true}),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_create_review_reply')){
      return new Response(JSON.stringify({id:REP_ID,review_id:body.p_review_id,origin:body.p_origin,body:body.p_body,is_spoiler:body.p_is_spoiler,can_delete:true}),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_delete_review_reply')){
      return new Response(JSON.stringify({code:'42501',message:'forbidden'}),{status:403});
    }
    if(u.endsWith('/rest/v1/rpc/mml_toggle_review_like')){
      return new Response(JSON.stringify({liked:true,like_count:4}),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_report_community_content')){
      return new Response(JSON.stringify({reported:true,auto_spoiler:true,auto_hidden:false}),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_set_user_block')){
      return new Response(JSON.stringify({username:body.p_username,blocked:body.p_blocked}),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_list_blocked_users')){
      return new Response(JSON.stringify({blocked:[{username:'troll_user',display_name:'Troll',avatar_id:'cat-luna'}]}),{status:200});
    }
    return new Response(JSON.stringify({}),{status:200});
  };
  try{
    // Anonymous read works without session cookie
    const anonRes=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/movie?tmdb_id=27205'),env);
    assert.equal(anonRes.status,200);
    assert.equal(seen.at(-1).headers.Authorization,undefined);

    const tokenCookie='__Host-myshelf_session='+await seal(env,{user_id:USER,email:'u@example.com',access:'tok-1',refresh:'ref-1',expires:Date.now()+600000,deadline:Date.now()+86400000},'session');
    const postHeaders={'Content-Type':'application/json','Origin':'https://myshelf.cloud','X-MyShelf-Client':'web-v1','X-MyShelf-Owner':USER,'Cookie':tokenCookie};

    // Upsert blocked by moderation BEFORE reaching Supabase
    const beforeCalls=seen.length;
    const badRes=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/upsert',{method:'POST',headers:postHeaders,body:JSON.stringify({tmdb_id:27205,body:'Check https://scam.com now',is_spoiler:false,share_to_feed:false,accept_ugc:true})}),env);
    assert.equal(badRes.status,422);
    assert.equal((await badRes.json()).error,'links_not_allowed');
    assert.equal(seen.length,beforeCalls);

    // Valid upsert with optional rating & default share_to_feed=false
    const okRes=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/upsert',{method:'POST',headers:postHeaders,body:JSON.stringify({tmdb_id:27205,body:'Harika bir bilim kurgu, son sahnesi aklımdan çıkmadı.',is_spoiler:true,rating:9,share_to_feed:false,accept_ugc:true})}),env);
    assert.equal(okRes.status,200);
    const saved=await okRes.json();
    assert.equal(saved.rating,9);
    assert.equal(saved.is_spoiler,true);
    assert.equal(saved.share_to_feed,false);

    // Feed-only post hits mml_create_feed_post (separate from movie detail reviews)
    const feedPostRes=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/feed-post',{method:'POST',headers:postHeaders,body:JSON.stringify({tmdb_id:27205,body:'Bu akşam tekrar izledim, müzikleri hâlâ büyüleyici.',is_spoiler:false,rating:10,accept_ugc:true})}),env);
    assert.equal(feedPostRes.status,200);
    const feedSaved=await feedPostRes.json();
    assert.equal(feedSaved.kind,'feed');
    assert.equal(feedSaved.share_to_feed,true);

    // Reply preserves origin ('feed' vs 'detail')
    const repRes=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/reply',{method:'POST',headers:postHeaders,body:JSON.stringify({review_id:REV_ID,body:'Kesinlikle katılıyorum!',is_spoiler:false,origin:'feed',accept_ugc:true})}),env);
    assert.equal(repRes.status,200);
    assert.equal((await repRes.json()).origin,'feed');

    // Forbidden reply delete on detail page forwards 403 'forbidden' cleanly
    const delRepRes=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/reply-delete',{method:'POST',headers:postHeaders,body:JSON.stringify({reply_id:REP_ID})}),env);
    assert.equal(delRepRes.status,403);
    assert.equal((await delRepRes.json()).error,'forbidden');

    // Like, report (auto-spoiler), block & list blocks
    const likeRes=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/like',{method:'POST',headers:postHeaders,body:JSON.stringify({review_id:REV_ID})}),env);
    assert.deepEqual(await likeRes.json(),{liked:true,like_count:4});

    const reportRes=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/report',{method:'POST',headers:postHeaders,body:JSON.stringify({target_type:'review',target_id:REV_ID,reason:'unmarked_spoiler',details:'Sonunu söylüyor'})}),env);
    assert.deepEqual(await reportRes.json(),{reported:true,auto_spoiler:true,auto_hidden:false});

    const blockRes=await worker.fetch(new Request('https://myshelf.cloud/api/blocks/set',{method:'POST',headers:postHeaders,body:JSON.stringify({username:'troll_user',blocked:true})}),env);
    assert.deepEqual(await blockRes.json(),{username:'troll_user',blocked:true});

    const listRes=await worker.fetch(new Request('https://myshelf.cloud/api/blocks',{headers:{Cookie:tokenCookie,'X-MyShelf-Owner':USER}}),env);
    assert.equal((await listRes.json()).blocked[0].username,'troll_user');

    // /feed is a top-level SPA route serving /index.html
    let fetchedAssetPath=null;
    const assetEnv={...env,ASSETS:{fetch:async req=>{fetchedAssetPath=new URL(req.url).pathname;return new Response('<html><head></head><body>ok</body></html>',{headers:{'Content-Type':'text/html'}});}}};
    const feedPageRes=await worker.fetch(new Request('https://myshelf.cloud/feed'),assetEnv);
    assert.equal(feedPageRes.status,200);
    assert.equal(fetchedAssetPath,'/index.html');
  }finally{
    globalThis.fetch=origFetch;
  }
});
