import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fflScore,selectedGamePlayer} from './ffo-gamecast-model.mjs';
const rules=JSON.parse(readFileSync(new URL('./FFO_FFL_SCORING_V1.json',import.meta.url),'utf8'));
const source=readFileSync(new URL('./ffo-gamecast.js',import.meta.url),'utf8');
test('frozen rules retain published QB interception-return and D/ST event weights',()=>{
 assert.equal(rules.version,'2026-11-05-ffl-screen-recording-verified-v4');
 assert.equal(rules.scoring.pass_td,4);
 assert.equal(rules.scoring.fgm_60p,6);
 const qb=fflScore({pass_yd:250,pass_td:2,pass_int:1,pass_int_td:1},rules.scoring,'QB');
 assert.equal(qb.points,13);
 assert.equal(qb.complete,false);
 const def=fflScore({ff:1,st_td:1,st_ff:1,st_fum_rec:1,sack:2},rules.scoring,'D/ST');
 assert.equal(def.points,11);
 assert.equal(def.complete,false);
 assert.equal(fflScore({rec:3},rules.scoring,'').points,null);
});
test('selected game player evidence requires matching fixture and team',()=>{
 const game={id:'G1',home:'GB',away:'CHI'};
 const player={name:'Test Player',team:'GB',position:'WR'};
 const row={player:{id:1,fullName:player.name,position:'WR'},team:{abbreviation:'GB'},stats:{rec:4}};
 const box={data:{gameBoxscore:{game:{id:'G1'},playerStats:[row]}}};
 assert.equal(selectedGamePlayer(box,game,player).stats.rec,4);
 assert.equal(selectedGamePlayer(box,{...game,id:'G2'},player),null);
 assert.equal(selectedGamePlayer(box,game,{...player,team:'DEN'}),null);
 assert.equal(selectedGamePlayer({data:{gameBoxscore:{playerStats:[row]}}},game,player),null);
});
test('actual GameCast uses only weekly PFO authority for forecast and frozen rule version',()=>{
 assert.match(source,/const forecastScore=weeklyModel\?\.points\?\?null/);
 assert.match(source,/x\.version!=='2026-11-05-ffl-screen-recording-verified-v4'/);
 assert.match(source,/model\.selectedGamePlayer\(s\.liveBox/);
 assert.match(source,/MSF game subtotal/);
});

test('boxscore rejects missing or contradictory fixture IDs and teams without inventing a score pair',async()=>{
 const {boxGameIdentity,gameScoreUpdate}=await import('./ffo-gamecast-model.mjs');
 const game={id:'G1',home:'GB',away:'CHI',homePoints:21,awayPoints:10,status:'LIVE'};
 const box=(info,scoring={homeScoreTotal:14,awayScoreTotal:10},extra={})=>({data:{gameboxscore:{game:info,scoring}},...extra});
 const good={id:'G1',homeTeam:{abbreviation:'GBP'},awayTeam:{abbreviation:'CHI'},playedStatus:'LIVE'};
 assert.equal(boxGameIdentity(box(good),game).teamPairVerified,true);
 assert.equal(boxGameIdentity(box({id:'G1'}),game).teamPairVerified,false);
 assert.equal(gameScoreUpdate(game,box(good)).homePoints,14);
 for(const response of [box({}),box({...good,id:'G2'}),box({...good,awayTeam:{abbreviation:'DET'}}),box(good,undefined,{game_id:'G2'})]){
  assert.equal(boxGameIdentity(response,game).accepted,false);
  const result=gameScoreUpdate(game,response);
  assert.equal(result.homePoints,null);assert.equal(result.awayPoints,null);
 }
 for(const invalid of [true,false,' ',{},[],14.5,-1,301,'14.5']){
  const result=gameScoreUpdate(game,box(good,{homeScoreTotal:invalid,awayScoreTotal:10}));
  assert.equal(result.homePoints,null);assert.equal(result.scoreSource,null);
 }
 const partial=gameScoreUpdate(game,box(good,{homeScoreTotal:14}));
 assert.equal(partial.homePoints,14);assert.equal(partial.awayPoints,null);assert.equal(partial.scoreSource,null);
 assert.equal(gameScoreUpdate(game,box(good,{homeScoreTotal:'0',awayScoreTotal:0})).homePoints,0);
});
test('weekly reconciliation rejects invalid score values and clocks while retaining legitimate downward corrections',async()=>{
 const {mergeVerifiedWeekScore}=await import('./ffo-gamecast-weeks.mjs');
 const old={id:'G1',home:'GB',away:'CHI',homePoints:21,awayPoints:10,status:'Q3',scoreProviderUpdatedAt:'2026-12-13T20:00:00Z'};
 const opts={providerUpdatedAt:'2026-12-13T20:00:10Z'};
 for(const invalid of [true,false,' ',[],{},-1,1.5,301]){
  const r=mergeVerifiedWeekScore(old,{...old,homePoints:invalid},opts);
  assert.equal(r.accepted,false);assert.equal(r.game.homePoints,21);
 }
 assert.equal(mergeVerifiedWeekScore(old,{...old,status:'SCHEDULED'},opts).accepted,false);
 assert.equal(mergeVerifiedWeekScore(old,{...old,away:'?'},opts).accepted,false);
 assert.equal(mergeVerifiedWeekScore(old,old,{providerUpdatedAt:'bad'}).accepted,false);
 assert.equal(mergeVerifiedWeekScore(old,{...old,homePoints:14},opts).game.homePoints,14);
});
test('actual browser restores individual score evidence without replacing its original clock with the batch clock',async()=>{
 const {createContext,Script}=await import('node:vm');
 const weekNav=await import('./ffo-gamecast-weeks.mjs');
 const old={id:'G1',home:'GB',away:'CHI',homePoints:21,awayPoints:10,status:'LIVE',scoreProviderUpdatedAt:'2026-12-13T20:00:00Z',scoreSource:'MySportsFeeds game boxscore'};
 const stale={...old,homePoints:14,scoreProviderUpdatedAt:'2026-12-13T19:59:00Z'};
 const current={...old,id:'G2',home:'DEN',away:'KC',homePoints:7,awayPoints:0};
 const start=source.indexOf(' function restoreWeekboard('),end=source.indexOf(' async function refreshWeekboard(',start);
 assert.ok(start>=0&&end>start);
 const s={games:[old,current]},verifiedGameScores=new Map(),weekboardHistory=new Map([[14,{at:123,games:[stale,{...current,homePoints:10,scoreProviderUpdatedAt:'2026-12-13T20:01:00Z'}],providerUpdatedAt:'2026-12-13T20:05:00Z'}]]);
 const vm=createContext({s,weekNav,verifiedGameScores,weekboardHistory,lastWeekboardSuccess:0,weekboardGameCount:0,drawGames:()=>{}});
 new Script(source.slice(start,end)+'\nthis.restored=restoreWeekboard(14);').runInContext(vm);
 assert.equal(vm.restored,true);
 assert.equal(s.games[0].homePoints,21);
 assert.equal(s.games[1].homePoints,10);
 assert.equal(s.games[1].scoreProviderUpdatedAt,'2026-12-13T20:01:00Z');
 assert.equal(verifiedGameScores.get('G2').homePoints,10);
 assert.match(source,/verifiedGameScores\.get\(g\.id\)/);
 assert.match(source,/const retained=s\.games\.map/);
});
