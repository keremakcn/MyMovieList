import test from 'node:test';
import assert from 'node:assert/strict';
import {createBulkArchiveTracker} from '../public/archive-mode.mjs';
import {computeCinemaStats} from '../public/stats-model.mjs';

test('bulk archive rhythm tracker stays silent for 1-3 films and triggers on 4th or 2nd dateless switch',()=>{
  const tracker=createBulkArchiveTracker({windowMs:15*60*1000,filmThreshold:4,datelessThreshold:2});
  const t0=1_700_000_000_000;
  assert.equal(tracker.isActive(),false);
  assert.equal(tracker.recordWatchedToday('tmdb:1','Film 1',t0).shouldPrompt,false);
  assert.equal(tracker.recordWatchedToday('tmdb:2','Film 2',t0+10_000).shouldPrompt,false);
  assert.equal(tracker.recordWatchedToday('tmdb:3','Film 3',t0+20_000).shouldPrompt,false);
  assert.equal(tracker.isPromptActive(),false);

  const fourth=tracker.recordWatchedToday('tmdb:4','Film 4',t0+30_000);
  assert.equal(fourth.shouldPrompt,true);
  assert.equal(fourth.count,4);
  assert.equal(tracker.isPromptActive(),true);

  const retro=tracker.activateArchiveMode(t0+35_000);
  assert.equal(retro.length,4);
  assert.deepEqual(retro.map(x=>x.key),['tmdb:1','tmdb:2','tmdb:3','tmdb:4']);
  assert.equal(tracker.isActive(),true);
  assert.equal(tracker.isPromptActive(),false);
  assert.equal(tracker.pendingCount(t0+40_000),0);

  tracker.exitArchiveMode();
  assert.equal(tracker.isActive(),false);

  // Clicking "Make dateless" twice triggers the archive suggestion even with < 4 films
  const t2=createBulkArchiveTracker();
  t2.recordWatchedToday('tmdb:10','A',t0);
  assert.equal(t2.recordDatelessSwitch('tmdb:10',t0+1000).shouldPrompt,false);
  t2.recordWatchedToday('tmdb:11','B',t0+2000);
  assert.equal(t2.recordDatelessSwitch('tmdb:11',t0+3000).shouldPrompt,true);
  t2.dismissPrompt();
  assert.equal(t2.isPromptActive(),false);
  assert.equal(t2.recordWatchedToday('tmdb:12','C',t0+4000).shouldPrompt,false);
});

test('fixed cinema heatmap scale resists 30-film spikes, flags bulk days, and separates undated archive films',()=>{
  const entries=[];
  const meta={};
  const pushFilm=(id,watchedDate,runtime=110)=>{
    const key='tmdb:'+id;
    entries.push({key,data:{status:'Watched',rating:8,note:null,favorite:false,watched_date:watchedDate,added_at:'2026-01-01T00:00:00Z',order_key:'00001',deleted_at:null,custom:null}});
    meta['en:'+id]={id,title:'Film '+id,release_date:'2020-01-01',runtime,genres:[{id:18,name:'Drama'}]};
  };
  // 1 huge bulk day with 12 films
  for(let i=1;i<=12;i++)pushFilm(i,'2026-06-01',120);
  // Normal realistic days: 1, 2, 3, and 4 films
  pushFilm(101,'2026-06-05',100);
  pushFilm(102,'2026-06-06',100); pushFilm(103,'2026-06-06',100);
  pushFilm(104,'2026-06-07',100); pushFilm(105,'2026-06-07',100); pushFilm(106,'2026-06-07',100);
  pushFilm(107,'2026-06-08',100); pushFilm(108,'2026-06-08',100); pushFilm(109,'2026-06-08',100); pushFilm(110,'2026-06-08',100);
  // 5 undated past-archive films
  for(let i=201;i<=205;i++)pushFilm(i,null,130);

  const stats=computeCinemaStats(entries,meta,{lang:'en',year:2026});
  const byDate=new Map(stats.watchHeatmap.cells.map(c=>[c.date,c]));

  // Fixed cinema scale: 1->1, 2->2, 3->3, 4->4, 12->4 (normal days are NOT washed out!)
  assert.equal(byDate.get('2026-06-05').level,1);
  assert.equal(byDate.get('2026-06-06').level,2);
  assert.equal(byDate.get('2026-06-07').level,3);
  assert.equal(byDate.get('2026-06-08').level,4);
  assert.equal(byDate.get('2026-06-01').level,4);
  assert.equal(byDate.get('2026-06-01').isBulk,true);
  assert.equal(byDate.get('2026-06-08').isBulk,false);

  assert.equal(stats.watchHeatmap.bulkDays.length,1);
  assert.equal(stats.watchHeatmap.bulkDays[0].date,'2026-06-01');
  assert.equal(stats.watchHeatmap.bulkDays[0].count,12);
  assert.equal(stats.watchHeatmap.bulkDays[0].minutes,1440);

  // Undated archive films count in totals & runtime, excluded from heatmap active days
  assert.equal(stats.totals.watched,27);
  assert.equal(stats.totals.datedWatched,22);
  assert.equal(stats.totals.undatedWatched,5);
  assert.equal(stats.watchHeatmap.activeDays,5);
});


test('computeCinemaStats supports All-time default scope vs strict per-year scope',()=>{
  const entries=[
    {key:'tmdb:1',data:{status:'Watched',rating:9,note:null,favorite:true,watched_date:'2025-03-10',added_at:'2025-03-10T00:00:00Z',order_key:'00001',deleted_at:null,custom:null}},
    {key:'tmdb:2',data:{status:'Watched',rating:8,note:null,favorite:false,watched_date:'2026-03-15',added_at:'2026-03-15T00:00:00Z',order_key:'00002',deleted_at:null,custom:null}},
    {key:'tmdb:3',data:{status:'Watched',rating:10,note:null,favorite:true,watched_date:null,added_at:'2026-03-16T00:00:00Z',order_key:'00003',deleted_at:null,custom:null}},
  ];
  const meta={
    'en:1':{id:1,title:'Film 2025',release_date:'2020-01-01',runtime:100,genres:[{id:18,name:'Drama'}]},
    'en:2':{id:2,title:'Film 2026',release_date:'2024-01-01',runtime:120,genres:[{id:878,name:'Science Fiction'}]},
    'en:3':{id:3,title:'Undated Classic',release_date:'1994-01-01',runtime:140,genres:[{id:18,name:'Drama'}]},
  };
  const allStats=computeCinemaStats(entries,meta,{lang:'en',scope:'all'});
  assert.equal(allStats.scope,'all');
  assert.equal(allStats.libraryTotal,3);
  assert.equal(allStats.totals.watched,3);
  assert.equal(allStats.totals.datedWatched,2);
  assert.equal(allStats.totals.undatedWatched,1);
  // All-time monthly cadence aggregates March watches across 2025 + 2026!
  assert.equal(allStats.monthlyActivity[2].count,2);
  assert.ok(allStats.availableYears.includes(2025) && allStats.availableYears.includes(2026));

  const year2026=computeCinemaStats(entries,meta,{lang:'en',year:2026,scope:'year'});
  assert.equal(year2026.scope,'year');
  assert.equal(year2026.libraryTotal,3);
  assert.equal(year2026.totals.watched,1);
  assert.equal(year2026.totals.totalMinutes,120);
  assert.equal(year2026.monthlyActivity[2].count,1);
  assert.ok(year2026.availableYears.includes(2025) && year2026.availableYears.includes(2026));
});
