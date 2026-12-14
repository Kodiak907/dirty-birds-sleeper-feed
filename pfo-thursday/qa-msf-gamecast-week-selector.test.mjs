import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarWeek,currentCalendarWeek,gameWeek,scheduleForWeek,groupWeekGames,todayCoverage,preferredGame,mergeVerifiedWeekScore,backgroundPlayCandidates} from './ffo-gamecast-weeks.mjs';

const early=[
 ['BAL','BUF'],['TEN','CIN'],['ARI','DAL'],['MIN','DET'],
 ['IND','JAX'],['LV','NYJ'],['CLE','PIT'],['ATL','TB']
];
const late=[['LAC','LAR'],['KC','DEN'],['NE','MIA']];
const all=[...early,...late,['PHI','WSH']];
const entries=all.map(([away,home],i)=>({
 id:'w8-'+i,away,home,start:i<8?'2026-11-01T18:00:00Z':
 i<11?'2026-11-01T21:25:00Z':'2026-11-02T01:20:00Z',
 week:i%2?null:8,status:'SCHEDULED',homePoints:null,awayPoints:null
}));
const season=[{id:'w8-thu',week:8,away:'CAR',home:'GB',status:'FINAL',start:'2026-10-30T00:15:00Z'},
 ...entries,{id:'w8-mon',week:8,away:'CHI',home:'SEA',start:'2026-11-03T01:15:00Z'},
 {id:'w9',week:9,away:'JAX',home:'BAL',start:'2026-11-06T01:15:00Z'}];

test('2026 NFL week calendar derives Week 8 on November 1 and Week 9 Nov 5',()=>{
 assert.equal(calendarWeek('2026-11-01T17:00:00Z'),8);
 assert.equal(calendarWeek('2026-11-06T01:15:00Z'),9);
 assert.equal(currentCalendarWeek(new Date('2026-11-01T17:20:00Z')),8);
});
test('GameCast uses Tuesday 08:30 Pacific when provider week is absent; no UTC midnight split',()=>{
 assert.equal(calendarWeek('2026-11-03T16:29:00Z'),8);
 assert.equal(calendarWeek('2026-11-03T16:30:00Z'),9);
 assert.equal(calendarWeek('2026-11-04T23:30:00Z'),9);
 assert.equal(calendarWeek('2026-11-05T00:30:00Z'),9);
 assert.equal(gameWeek({week:8,start:'2026-11-05T00:30:00Z'}).week,8,'Explicit provider week remains authoritative');
});

test('Week 8 includes all twelve Sunday games plus Thursday and Monday',()=>{
 const g=scheduleForWeek(season,8);
 assert.equal(g.length,14);
 assert.equal(g.filter(x=>x.weekSource==='calendar_estimate').length,6);
 assert.ok(g.some(x=>x.away==='CHI'&&x.home==='SEA'));
 assert.equal(scheduleForWeek(season,9).length,1);
});
test('Verify twelve source-scheduled Sunday games with independent official slate',()=>{
 const c=todayCoverage(season,new Date('2026-11-01T17:00:00Z'));
 assert.equal(c.day,'2026-11-01');
 assert.equal(c.uniqueMatchups,12);
 assert.equal(c.expectedGames,12);
 assert.equal(c.slateVerified,true);
 assert.deepEqual(c.missing,[]);
 assert.equal(c.playByPlayVerifiedForAllGames,false);
});
test('One missing Sunday matchup explicitly triggers incomplete-slate warning',()=>{
 const without=season.filter(x=>x.away!=='KC');
 const r=todayCoverage(without,new Date('2026-11-01T17:00:00Z'));
 assert.equal(r.slateVerified,false);
 assert.ok(r.missing.includes('KC @ DEN'));
});
test('Do not silently deduplicate provider contradictions or invent scores',()=>{
 const duplicate={...entries[0],homePoints:100};
 const w=scheduleForWeek([...season,duplicate],8);
 assert.equal(w.length,14);
 assert.equal(w.find(x=>x.id===duplicate.id).homePoints,null);
});
test('Day groups are Pacific-local, including Sunday night game',()=>{
 const {earlier,today,upcoming}=groupWeekGames(scheduleForWeek(season,8),new Date('2026-11-01T19:00:00Z'));
 assert.equal(earlier.length,1);
 assert.equal(today.length,12);
 assert.equal(upcoming.length,1);
 assert.ok(today.some(x=>x.away==='PHI'&&x.home==='WSH'));
});
test('Live game preference never implies every game has source PBP',()=>{
 const g=scheduleForWeek(season,8);
 g.find(x=>x.away==='BAL').status='LIVE';
 assert.equal(preferredGame(g,new Date('2026-11-01T19:00:00Z')).away,'BAL');
});
test('Invalid provider week falls back to calendar and never certifies that week',()=>{
 const r=gameWeek({week:31,start:'2026-11-01T18:00:00Z'});
 assert.equal(r.week,8);
 assert.equal(r.source,'calendar_estimate');
 assert.equal(gameWeek({start:null}).week,null);
});

test('Five-second weekly scoreboard requires the exact game ID and both team identities',()=>{
 const previous={id:'123',home:'GB',away:'CHI',homePoints:3,awayPoints:7,status:'LIVE',
  scoreSource:'MySportsFeeds game boxscore',scoreProviderUpdatedAt:'2026-11-01T18:00:00Z'};
 const good={...previous,homePoints:10,awayPoints:7,scoreSource:null};
 const args={providerUpdatedAt:'2026-11-01T18:00:05Z',checkedAt:'2026-11-01T18:00:06Z'};
 const ok=mergeVerifiedWeekScore(previous,good,args);
 assert.equal(ok.accepted,true);
 assert.equal(ok.game.homePoints,10);
 assert.equal(ok.game.scoreProviderUpdatedAt,args.providerUpdatedAt);
 assert.equal(ok.game.scoreSource,'MySportsFeeds weekly games');
 for(const wrong of [{...good,id:'999'}, {...good,home:'DET'}, {...good,away:'GB'}])
  assert.equal(mergeVerifiedWeekScore(previous,wrong,args).accepted,false);
});
test('Preserve latest provider source, allow genuine score corrections including lower totals',()=>{
 const old={id:'123',home:'GB',away:'CHI',homePoints:14,awayPoints:9,status:'LIVE',
  scoreProviderUpdatedAt:'2026-11-01T18:00:20Z'};
 const incoming={...old,homePoints:7,awayPoints:9};
 assert.equal(mergeVerifiedWeekScore(old,incoming,{providerUpdatedAt:'2026-11-01T18:00:10Z'}).reason,'older_provider_update');
 const corrected=mergeVerifiedWeekScore(old,incoming,{providerUpdatedAt:'2026-11-01T18:00:25Z'});
 assert.equal(corrected.accepted,true);
 assert.equal(corrected.game.homePoints,7);
 const missing=mergeVerifiedWeekScore(old,{...incoming,awayPoints:null},{providerUpdatedAt:'2026-11-01T18:00:30Z'});
 assert.equal(missing.accepted,false);
 assert.equal(missing.game.awayPoints,9);
 assert.equal(mergeVerifiedWeekScore({...old,status:'COMPLETED'},incoming,{providerUpdatedAt:'2026-11-01T18:01:00Z'}).reason,'final_status_downgrade');
});
test('Other live games rotate at least 60s apart, with selected and final games excluded',()=>{
 const games=[{id:'a',status:'LIVE'},{id:'b',status:'LIVE'}, {id:'c',status:'FINAL'},
  {id:'d',status:'UNPLAYED'},{id:'e',status:'HALFTIME'}];
 const now=100000;
 const choices=backgroundPlayCandidates(games,'a',{b:now-59000,e:now-61000},now,60000);
 assert.deepEqual(choices.map(g=>g.id),['e']);
 assert.deepEqual(backgroundPlayCandidates(games,'a',{b:now-61000,e:now-61000},now,60000).map(g=>g.id),['b','e']);
});

test('overtime final and active game cannot regress to an older status',()=>{
 const prior={id:'a',home:'GB',away:'CHI',homePoints:21,awayPoints:20,status:'FINAL_OT'};
 const update={...prior,status:'LIVE'};
 assert.equal(mergeVerifiedWeekScore(prior,update).reason,'final_status_downgrade');
 assert.equal(mergeVerifiedWeekScore({...prior,status:'LIVE'},{...update,status:'UNPLAYED'}).reason,'live_status_downgrade');
});
test('boxscore and weekboard use the same timestamp arbitration',()=>{
 const prior={id:'a',home:'GB',away:'CHI',homePoints:21,awayPoints:20,status:'LIVE',scoreSource:'MySportsFeeds weekly games',scoreProviderUpdatedAt:'2026-11-01T18:01:00Z'};
 const older={...prior,homePoints:14};const source='MySportsFeeds game boxscore';
 assert.equal(mergeVerifiedWeekScore(prior,older,{source,providerUpdatedAt:'2026-11-01T18:00:00Z'}).reason,'older_provider_update');
 assert.equal(mergeVerifiedWeekScore(prior,older,{source,providerUpdatedAt:prior.scoreProviderUpdatedAt}).reason,'conflicting_score_same_provider_timestamp');
 assert.equal(mergeVerifiedWeekScore(prior,older,{source}).accepted,false);
 const correction=mergeVerifiedWeekScore(prior,older,{source,providerUpdatedAt:'2026-11-01T18:02:00Z'});
 assert.equal(correction.accepted,true);assert.equal(correction.game.homePoints,14);assert.equal(correction.game.scoreSource,source);
});

test('only complete finalized historical weeks qualify for reduced polling',async()=>{
 const {canReuseFinalWeek}=await import('./ffo-gamecast-weeks.mjs');
 const now=1000000,games=[{id:'g',status:'FINAL_OT'}],cache={at:now-1000,complete:true,games:[{}]};
 assert.equal(canReuseFinalWeek(cache,games,now),true);
 assert.equal(canReuseFinalWeek({...cache,complete:false},games,now),false);
 assert.equal(canReuseFinalWeek(cache,[{id:'g',status:'LIVE'}],now),false);
 assert.equal(canReuseFinalWeek(cache,[],now),false);
 assert.equal(canReuseFinalWeek({...cache,at:now-600001},games,now),false);
});
test('empty or contradictory schedule cannot replace last known evidence',async()=>{
 const {validScheduleSnapshot}=await import('./ffo-gamecast-weeks.mjs');
 const g={id:'g',home:'GB',away:'CHI',start:'2026-11-08T18:00:00Z'};
 assert.equal(validScheduleSnapshot([g]),true);
 for(const rows of [[],[g,g],[{...g,away:'GB'}],[{...g,start:null}],[{...g,home:'?'}]])
  assert.equal(validScheduleSnapshot(rows),false);
});
