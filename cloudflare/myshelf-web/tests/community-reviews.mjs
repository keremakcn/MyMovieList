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

test('worker Twitter-style feed supports film-less posts, #tags, trends, and verified GIPHY proxy',async()=>{
  const env=makeEnv();
  const seen=[];
  const validGif='https://media1.giphy.com/media/xyz789/200w.webp';
  const origFetch=globalThis.fetch;
  globalThis.fetch=async(url,init)=>{
    const u=String(url);
    const body=init?.body ? JSON.parse(init.body) : null;
    seen.push({url:u,body});
    if(u.startsWith('https://api.giphy.com/v1/gifs/search')){
      return new Response(JSON.stringify({
        data:[
          {id:'g1',title:'Popcorn',images:{fixed_width:{webp:validGif,width:'200',height:'150'},fixed_width_small:{webp:validGif}}},
          {id:'bad',title:'Spoof',images:{fixed_width:{webp:'https://evil.example/x.webp'}}},
        ],
      }),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_create_feed_post')){
      return new Response(JSON.stringify({id:REV_ID,tmdb_id:body.p_tmdb_id,kind:'feed',body:body.p_body,gif_url:body.p_gif_url || null,share_to_feed:true}),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_review_feed')){
      return new Response(JSON.stringify({rows:[],ugc_accepted:true,has_username:true,next_cursor:null,active_tag:body.p_tag || null,active_tmdb_id:body.p_tmdb_id ?? null}),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_feed_trends')){
      return new Response(JSON.stringify({tags:[{tag:'öneri',post_count:5}],movies:[{tmdb_id:27205,post_count:3}],window_days:7}),{status:200});
    }
    return new Response(JSON.stringify({}),{status:200});
  };
  try{
    const tokenCookie='__Host-myshelf_session='+await seal(env,{user_id:USER,email:'u@example.com',access:'tok-1',refresh:'ref-1',expires:Date.now()+600000,deadline:Date.now()+86400000},'session');
    const postHeaders={'Content-Type':'application/json','Origin':'https://myshelf.cloud','X-MyShelf-Client':'web-v1','X-MyShelf-Owner':USER,'Cookie':tokenCookie};

    // Film-less feed post with emoji, #hashtag & verified GIPHY URL
    const freeRes=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/feed-post',{method:'POST',headers:postHeaders,body:JSON.stringify({tmdb_id:null,body:'Bugün ne izlesem? 🍿 #öneri',gif_url:validGif,rating:8,accept_ugc:true})}),env);
    assert.equal(freeRes.status,200);
    const freeSaved=await freeRes.json();
    assert.equal(freeSaved.tmdb_id,null);
    assert.equal(freeSaved.gif_url,validGif);
    assert.equal(seen.at(-1).body.p_rating,null);

    // Untrusted GIF URL rejected before reaching Supabase
    const before=seen.length;
    const badGifRes=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/feed-post',{method:'POST',headers:postHeaders,body:JSON.stringify({body:'Deneme #izledim',gif_url:'https://evil.example/a.gif',accept_ugc:true})}),env);
    assert.equal(badGifRes.status,422);
    assert.equal((await badGifRes.json()).error,'invalid_gif');
    assert.equal(seen.length,before);

    // Tag & film filtering forwarded cleanly to mml_review_feed
    const tagFeed=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/feed?tag=%C3%96neri&tmdb_id=27205'),env);
    assert.equal(tagFeed.status,200);
    assert.equal(seen.at(-1).body.p_tag,'öneri');
    assert.equal(seen.at(-1).body.p_tmdb_id,27205);

    // Trends endpoint returns tags & discussed films
    const trendsRes=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/trends'),env);
    assert.equal(trendsRes.status,200);
    const trends=await trendsRes.json();
    assert.equal(trends.tags[0].tag,'öneri');
    assert.equal(trends.movies[0].tmdb_id,27205);

    // GIF search without GIPHY_API_KEY returns configured:false cleanly
    const noKeyRes=await worker.fetch(new Request('https://myshelf.cloud/api/gif/search?q=popcorn&lang=tr'),env);
    assert.equal(noKeyRes.status,200);
    assert.deepEqual(await noKeyRes.json(),{configured:false,items:[]});

    // GIF search WITH GIPHY_API_KEY filters to verified GIPHY CDN items only
    const withKeyRes=await worker.fetch(new Request('https://myshelf.cloud/api/gif/search?q=popcorn&lang=tr'),{...env,GIPHY_API_KEY:'demo-key'});
    assert.equal(withKeyRes.status,200);
    const gifData=await withKeyRes.json();
    assert.equal(gifData.configured,true);
    assert.equal(gifData.provider,'giphy');
    assert.equal(gifData.items.length,1);
    assert.equal(gifData.items[0].url,validGif);
  }finally{
    globalThis.fetch=origFetch;
  }
});

test('worker cascading GIF proxy fails over from GIPHY 429 to KLIPY (medium filter), strips ads, blocks NSFW queries, and accepts KLIPY CDN URLs',async()=>{
  const env=makeEnv();
  const calls=[];
  const klipyFull='https://static.klipy.com/ii/aa587cf6550f7817f1dd39d7da53f3d5/49/b5/4MezVinucChM0.webp';
  const klipyPrev='https://static.klipy.com/ii/aa587cf6550f7817f1dd39d7da53f3d5/49/b5/4MezVinucChM0_sm.webp';
  const origFetch=globalThis.fetch;
  globalThis.fetch=async(url,init)=>{
    const u=String(url);
    calls.push(u);
    if(u.startsWith('https://api.giphy.com/v1/gifs/')){
      return new Response(JSON.stringify({meta:{status:429}}),{status:429});
    }
    if(u.startsWith('https://api.klipy.com/api/v1/klipy-demo/gifs/')){
      assert.ok(u.includes('content_filter=medium'),'KLIPY must enforce content_filter=medium');
      return new Response(JSON.stringify({
        result:true,
        data:{
          data:[
            {type:'ad',id:'ad-1',content:'<div>ad</div>'},
            {type:'gif',id:987,slug:'applause-cinema',title:'Cinema Applause',file:{md:{webp:{url:klipyFull,width:320,height:200}},sm:{webp:{url:klipyPrev,width:160,height:100}}}},
            {type:'gif',id:999,title:'Bad Host',file:{md:{webp:{url:'https://evil.example/a.webp'}}}},
          ],
        },
      }),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_create_feed_post')){
      const body=JSON.parse(init.body);
      return new Response(JSON.stringify({id:REV_ID,tmdb_id:null,kind:'feed',body:body.p_body,gif_url:body.p_gif_url || null,share_to_feed:true}),{status:200});
    }
    return new Response(JSON.stringify({}),{status:200});
  };
  try{
    // 1. GIPHY hits 429 -> automatically fails over to KLIPY, skipping ads & spoofed hosts
    const res=await worker.fetch(
      new Request('https://myshelf.cloud/api/gif/search?q=applause&lang=tr'),
      {...env,GIPHY_API_KEY:'giphy-exhausted',KLIPY_API_KEY:'klipy-demo'}
    );
    assert.equal(res.status,200);
    const data=await res.json();
    assert.equal(data.configured,true);
    assert.equal(data.provider,'klipy');
    assert.equal(data.items.length,1);
    assert.equal(data.items[0].url,klipyFull);
    assert.equal(data.items[0].preview_url,klipyPrev);
    assert.equal(data.items[0].provider,'klipy');
    assert.equal(calls.length,2);
    assert.ok(calls[0].startsWith('https://api.giphy.com/'));
    assert.ok(calls[1].startsWith('https://api.klipy.com/api/v1/klipy-demo/gifs/search'));

    // 2. GIF_PROVIDER_ORDER=klipy,giphy puts KLIPY first (0 GIPHY calls!)
    const beforeOrder=calls.length;
    const revRes=await worker.fetch(
      new Request('https://myshelf.cloud/api/gif/search?lang=en'),
      {...env,GIF_PROVIDER_ORDER:'klipy,giphy',GIPHY_API_KEY:'giphy-exhausted',KLIPY_API_KEY:'klipy-demo'}
    );
    assert.equal(revRes.status,200);
    const revData=await revRes.json();
    assert.equal(revData.provider,'klipy');
    assert.equal(calls.length,beforeOrder+1);
    assert.ok(calls.at(-1).startsWith('https://api.klipy.com/api/v1/klipy-demo/gifs/trending'));

    // 3. Explicit NSFW search queries are blocked before hitting any provider
    const beforeNsfw=calls.length;
    const nsfwRes=await worker.fetch(
      new Request('https://myshelf.cloud/api/gif/search?q=nsfw+porn&lang=en'),
      {...env,GIPHY_API_KEY:'g',KLIPY_API_KEY:'klipy-demo'}
    );
    assert.equal(nsfwRes.status,200);
    assert.deepEqual((await nsfwRes.json()).items,[]);
    assert.equal(calls.length,beforeNsfw);

    // 4. Verified KLIPY CDN URL is accepted in /api/reviews/feed-post
    const tokenCookie='__Host-myshelf_session='+await seal(env,{user_id:USER,email:'u@example.com',access:'tok-1',refresh:'ref-1',expires:Date.now()+600000,deadline:Date.now()+86400000},'session');
    const postHeaders={'Content-Type':'application/json','Origin':'https://myshelf.cloud','X-MyShelf-Client':'web-v1','X-MyShelf-Owner':USER,'Cookie':tokenCookie};
    const klipyPost=await worker.fetch(
      new Request('https://myshelf.cloud/api/reviews/feed-post',{method:'POST',headers:postHeaders,body:JSON.stringify({body:'Harika final!',gif_url:klipyFull,accept_ugc:true})}),
      env
    );
    assert.equal(klipyPost.status,200);
    assert.equal((await klipyPost.json()).gif_url,klipyFull);

    // 5. Spoofed KLIPY lookalike host is strictly rejected
    const spoofRes=await worker.fetch(
      new Request('https://myshelf.cloud/api/reviews/feed-post',{method:'POST',headers:postHeaders,body:JSON.stringify({body:'Test',gif_url:'https://static.klipy.com.evil.com/a.webp',accept_ugc:true})}),
      env
    );
    assert.equal(spoofRes.status,422);
  }finally{
    globalThis.fetch=origFetch;
  }
});

test('founder accounts bypass normal 600/1000/500 char caps while normal users stay capped',async()=>{
  const env=makeEnv();
  let founderMode=false;
  const origFetch=globalThis.fetch;
  globalThis.fetch=async(url,init)=>{
    const u=String(url);
    if(u.endsWith('/auth/v1/user')){
      return new Response(JSON.stringify({id:USER,email:'founder@example.com',user_metadata:{}}),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_username_status')){
      return new Response(JSON.stringify({username:'founder'}),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_account_deletion_status')){
      return new Response(JSON.stringify({scheduled:false,requested_at:null,scheduled_for:null,days_remaining:0}),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_my_community_limits')){
      return new Response(JSON.stringify(
        founderMode
          ? {is_founder:true,feed_max_length:20000,review_max_length:20000,reply_max_length:10000}
          : {is_founder:false,feed_max_length:600,review_max_length:1000,reply_max_length:500}
      ),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_create_feed_post')){
      const body=JSON.parse(init.body);
      return new Response(JSON.stringify({id:REV_ID,kind:'feed',body:body.p_body,share_to_feed:true}),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_upsert_movie_review')){
      const body=JSON.parse(init.body);
      return new Response(JSON.stringify({id:REV_ID,tmdb_id:body.p_tmdb_id,kind:'review',body:body.p_body}),{status:200});
    }
    if(u.endsWith('/rest/v1/rpc/mml_create_review_reply')){
      const body=JSON.parse(init.body);
      return new Response(JSON.stringify({id:REP_ID,review_id:body.p_review_id,body:body.p_body}),{status:200});
    }
    return new Response(JSON.stringify({}),{status:200});
  };
  try{
    const tokenCookie='__Host-myshelf_session='+await seal(env,{user_id:USER,email:'founder@example.com',access:'tok-f',refresh:'ref-f',expires:Date.now()+600000,deadline:Date.now()+86400000},'session');
    const postHeaders={'Content-Type':'application/json','Origin':'https://myshelf.cloud','X-MyShelf-Client':'web-v1','X-MyShelf-Owner':USER,'Cookie':tokenCookie};
    const longDevlog='Geliştirici Günlüğü: '.repeat(120); // ~2500 chars
    const longReply='Detaylı yanıt metni. '.repeat(60); // ~1260 chars

    // 1. Normal user gets standard limits & 422 too_long
    founderMode=false;
    const normSess=await (await worker.fetch(new Request('https://myshelf.cloud/api/session',{headers:{Cookie:tokenCookie}}),env)).json();
    assert.equal(normSess.user.community_limits.is_founder,false);
    assert.equal(normSess.user.community_limits.feed_max_length,600);

    const normFeed=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/feed-post',{method:'POST',headers:postHeaders,body:JSON.stringify({body:longDevlog,accept_ugc:true})}),env);
    assert.equal(normFeed.status,422);
    assert.equal((await normFeed.json()).error,'too_long');

    const normRev=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/upsert',{method:'POST',headers:postHeaders,body:JSON.stringify({tmdb_id:27205,body:longDevlog,accept_ugc:true})}),env);
    assert.equal(normRev.status,422);

    const normRep=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/reply',{method:'POST',headers:postHeaders,body:JSON.stringify({review_id:REV_ID,body:longReply,origin:'feed',accept_ugc:true})}),env);
    assert.equal(normRep.status,422);

    // 2. Founder gets 20,000 / 20,000 / 10,000 limits and succeeds on all 3 endpoints
    founderMode=true;
    const founderSess=await (await worker.fetch(new Request('https://myshelf.cloud/api/session',{headers:{Cookie:tokenCookie}}),env)).json();
    assert.equal(founderSess.user.community_limits.is_founder,true);
    assert.equal(founderSess.user.community_limits.feed_max_length,20000);

    const fFeed=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/feed-post',{method:'POST',headers:postHeaders,body:JSON.stringify({body:longDevlog,accept_ugc:true})}),env);
    assert.equal(fFeed.status,200);
    assert.equal((await fFeed.json()).body.length,longDevlog.trim().length);

    const fRev=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/upsert',{method:'POST',headers:postHeaders,body:JSON.stringify({tmdb_id:27205,body:longDevlog,accept_ugc:true})}),env);
    assert.equal(fRev.status,200);

    const fRep=await worker.fetch(new Request('https://myshelf.cloud/api/reviews/reply',{method:'POST',headers:postHeaders,body:JSON.stringify({review_id:REV_ID,body:longReply,origin:'feed',accept_ugc:true})}),env);
    assert.equal(fRep.status,200);
  }finally{
    globalThis.fetch=origFetch;
  }
});
