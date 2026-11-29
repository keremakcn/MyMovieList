import test from 'node:test';
import assert from 'node:assert/strict';
import {SAMPLE_LIBRARY_SEEDS,buildSampleWorkspace,sampleFallbackMeta,mergeSampleMeta} from '../public/sample-library.mjs';
import {displayMovieTitle,sliceLibrary} from '../public/library-model.mjs';
import {computeCinemaStats} from '../public/stats-model.mjs';

test('displayMovieTitle keeps Turkish titles for Turkish films and original/international titles for foreign films',()=>{
  // Turkish film keeps Turkish title
  assert.equal(displayMovieTitle({original_language:'tr',original_title:'Dağ II',title:'The Mountain II'}),'Dağ II');
  assert.equal(displayMovieTitle({original_language:'tr',original_title:'Kış Uykusu',title:'Winter Sleep'}),'Kış Uykusu');
  // Foreign Latin-script films keep original title (never Baba / Yıldızlararası / Kara Şövalye)
  assert.equal(displayMovieTitle({original_language:'en',original_title:'The Godfather',title:'Baba'}),'The Godfather');
  assert.equal(displayMovieTitle({original_language:'en',original_title:'Interstellar',title:'Yıldızlararası'}),'Interstellar');
  assert.equal(displayMovieTitle({original_language:'en',original_title:'The Dark Knight',title:'Kara Şövalye'}),'The Dark Knight');
  assert.equal(displayMovieTitle({original_language:'en',original_title:'Inception',title:'Başlangıç'}),'Inception');
  // Non-Latin foreign films prefer international English title when present, else localized
  assert.equal(displayMovieTitle({original_language:'ko',original_title:'기생충',title:'Parazit',international_title:'Parasite'}),'Parasite');
  assert.equal(displayMovieTitle({original_language:'ja',original_title:'千と千尋の神隠し',title:'Ruhların Kaçışı',international_title:'Spirited Away'}),'Spirited Away');
  // Legacy mock without original_language remains backward compatible
  assert.equal(displayMovieTitle({title:'Winter Sleep',original_title:'Kış Uykusu'}),'Winter Sleep');
});

test('Sample Library and Sample Stats build a read-only curated workspace with Dağ II and iconic classics',()=>{
  assert.equal(SAMPLE_LIBRARY_SEEDS.length,12);
  const workTr=buildSampleWorkspace('tr');
  assert.equal(workTr.isSample,true);
  assert.equal(Object.keys(workTr.entries).length,12);

  const metaTr=mergeSampleMeta({
    'tr:238':{id:238,original_language:'en',original_title:'The Godfather',title:'Baba',release_date:'1972-03-14',poster_path:'/g.jpg'},
    'tr:427008':{id:427008,original_language:'tr',original_title:'Dağ II',title:'Dağ II',release_date:'2016-11-04',poster_path:'/d.jpg'},
    'tr:496243':{id:496243,original_language:'ko',original_title:'기생충',title:'Parazit',release_date:'2019-05-30',poster_path:'/p.jpg'},
  },'tr');

  assert.equal(displayMovieTitle(metaTr['tr:238']),'The Godfather');
  assert.equal(displayMovieTitle(metaTr['tr:427008']),'Dağ II');
  assert.equal(displayMovieTitle(metaTr['tr:496243']),'Parasite');

  const allSlice=sliceLibrary(workTr.entries,{filter:'all',meta:metaTr,lang:'tr'});
  assert.equal(allSlice.total,12);

  const watchedSlice=sliceLibrary(workTr.entries,{filter:'watched',meta:metaTr,lang:'tr'});
  assert.equal(watchedSlice.total,10);

  const watchlistSlice=sliceLibrary(workTr.entries,{filter:'watchlist',meta:metaTr,lang:'tr'});
  assert.equal(watchlistSlice.total,2);

  const favSlice=sliceLibrary(workTr.entries,{filter:'favorites',meta:metaTr,lang:'tr'});
  assert.equal(favSlice.total,7);

  // Search works with Turkish Dağ II and original English titles
  const searchDag=sliceLibrary(workTr.entries,{query:'dag',meta:metaTr,lang:'tr'});
  assert.equal(searchDag.total,1);
  assert.equal(searchDag.items[0].key,'tmdb:427008');

  const searchGodfather=sliceLibrary(workTr.entries,{query:'godfather',meta:metaTr,lang:'tr'});
  assert.equal(searchGodfather.total,1);
  assert.equal(searchGodfather.items[0].key,'tmdb:238');

  // Sample Stats computes rich metrics including a 2-day streak and 1970s-2020s decades
  const active=Object.values(workTr.entries);
  const stats=computeCinemaStats(active,metaTr,{lang:'tr',year:2026});
  assert.equal(stats.totals.total,12);
  assert.equal(stats.totals.watched,10);
  assert.equal(stats.totals.favorites,7);
  assert.equal(stats.overview.longestStreak,2);
  assert.equal(stats.records.oldest.title,'The Godfather');

  const fallbackEn=sampleFallbackMeta('en');
  assert.equal(fallbackEn['en:427008'].title,'Dağ II');

  // Localized mode ('Baba') vs Original mode ('The Godfather') while Dağ II stays Turkish
  assert.equal(displayMovieTitle({original_language:'en',original_title:'The Godfather',title:'Baba'},'',{mode:'localized'}),'Baba');
  assert.equal(displayMovieTitle({original_language:'tr',original_title:'Dağ II',title:'Dağ II'},'',{mode:'localized'}),'Dağ II');
  assert.equal(displayMovieTitle({original_language:'en',original_title:'The Godfather',title:'Baba'},'',{mode:'original'}),'The Godfather');
  const locStats=computeCinemaStats(active,metaTr,{lang:'tr',year:2026,titleMode:'localized'});
  assert.equal(locStats.records.oldest.title,'Baba');
});
