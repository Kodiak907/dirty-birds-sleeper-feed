import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateSleeperClinch643,CLINCH_SCHEMA_643} from './ffo-playoff-clinch-643.mjs';

const PAIRS_13=[[1,2],[3,4],[5,6],[7,8],[9,10],[11,12]];
const PAIRS_14=[[1,3],[2,4],[5,6],[7,9],[8,10],[11,12]];
const makeWeek=(pairs,week)=>pairs.flatMap(([a,b],i)=>[
 {roster_id:a,matchup_id:i+1,points:0,week},
 {roster_id:b,matchup_id:i+1,points:0,week}
]);
function leagueScenario({
 wins=[8,9,9,9,9,9,6,5,5,5,5,5],
 completed=12,slots=6,playoffWeekStart=15,
 games={'13':makeWeek(PAIRS_13,13),'14':makeWeek(PAIRS_14,14)},
 edits={},id=1
}={}){
 const league={league_id:'league_fixture',
  settings:{playoff_teams:slots,playoff_week_start:playoffWeekStart,
   last_scored_leg:completed,leg:completed+1,num_teams:12,
   league_average_match:0,playoff_seed_type:0,playoff_type:0,...(edits.settings||{})},
  metadata:edits.metadata||{}};
 const rosters=wins.map((w,i)=>({
  roster_id:i+1,owner_id:'u'+(i+1),
  settings:{wins:w,losses:completed-w,ties:0,
   fpts:1000+(i*10),fpts_decimal:11,fpts_against:800+i*10,
   fpts_against_decimal:9}
 }));
 return {league,rosters,matchupsByWeek:games,teamId:id,
  asOfUtc:'2026-12-06T19:00:00Z'};
}
const run=options=>evaluateSleeperClinch643(leagueScenario(options));

test('one more win clinches six-team FFL berth independently of other remaining matchups',()=>{
 const r=run();
 assert.equal(r.schema,CLINCH_SCHEMA_643);
 assert.equal(r.status,'win_and_in');
 assert.equal(r.certified,true);
 assert.equal(r.currentWins,8);
 assert.equal(r.remainingGames,2);
 assert.equal(r.requiredAdditionalWins,1);
 assert.equal(r.nextWinGuarantees,true);
 assert.deepEqual(r.individualWins.map(x=>x.week),[13,14]);
 assert.ok(r.individualWins.every(x=>x.winOnlyThatGameGuarantees===true));
 assert.equal(r.playoffTeams,6);
 assert.equal(r.probabilityUsed,false);
 assert.equal(r.fantasyProjectionUsed,false);
});
test('already clinched manager can lose out without surrendering berth',()=>{
 const r=run({wins:[9,9,9,9,9,9,6,5,5,5,5,5]});
 assert.equal(r.status,'clinched');
 assert.equal(r.requiredAdditionalWins,0);
});
test('both wins mathematically required for worst-case guarantee, not a claim of probability',()=>{
 const r=run({wins:[7,9,9,9,9,9,6,5,5,5,5,5]});
 assert.equal(r.status,'wins_required');
 assert.equal(r.requiredAdditionalWins,2);
 assert.equal(r.nextWinGuarantees,false);
 assert.equal(r.certified,false);
 assert.ok(r.possibleThreats.length>0);
});
test('six opponents already above our absolute win-out ceiling proves elimination',()=>{
 const r=run({wins:[3,8,8,8,8,8,8,7,5,5,5,5]});
 assert.equal(r.status,'eliminated');
 assert.equal(r.certified,true);
 assert.equal(r.requiredAdditionalWins,null);
 assert.equal(r.mathematicallyAhead.length,6);
});
test('missing week 14 cannot certify anything, even apparently overwhelming record',()=>{
 const games={'13':makeWeek(PAIRS_13,13)};
 const r=run({wins:[11,9,9,9,9,9,6,5,5,5,5,5],games});
 assert.equal(r.status,'unverified');
 assert.match(r.reason,/missing_or_partial_remaining_sleeper_matchups_week_14/);
 assert.equal(r.nextWinGuarantees,false);
});
test('bad matchup duplication or an unpaired fantasy roster is withheld',()=>{
 const games={'13':makeWeek(PAIRS_13,13),
  '14':makeWeek(PAIRS_14,14).map((x,i)=>i===11?{...x,matchup_id:1}:x)};
 const r=run({games});
 assert.equal(r.status,'unverified');
});
test('commissioner-adjusted league divisions, median wins or unknown seeding settings are not assumed',()=>{
 for(const key of ['playoff_seed_type','playoff_type','league_average_match','divisions']){
  const x=run({edits:{settings:{[key]:1}}});
  assert.equal(x.status,'unverified',key);
  assert.equal(x.certified,false);
 }
 const d=leagueScenario();
 d.rosters[0].division=1;
 assert.equal(evaluateSleeperClinch643(d).status,'unverified');
});
test('incorrect official records and recorded matchup ties invalidate win-only proof',()=>{
 const d=leagueScenario();
 d.rosters[0].settings.ties=1;
 assert.equal(evaluateSleeperClinch643(d).status,'unverified');
 const b=leagueScenario();
 b.rosters[1].settings.losses=99;
 assert.equal(evaluateSleeperClinch643(b).status,'unverified');
});
test('after final regular season week, record/PF/PA determine final default qualification',()=>{
 const completed=14;
 const rosters=[9,9,9,9,9,9,8,7,7,7,6,5];
 const r=run({wins:rosters,completed,games:{}});
 assert.equal(r.status,'clinched');
 assert.equal(r.remainingGames,0);
 assert.equal(r.requiredAdditionalWins,0);
 const missed=run({wins:rosters,completed,games:{},id:12});
 assert.equal(missed.status,'eliminated');
});
test('early season upper-bound guarantee does not claim an unproven minimum',()=>{
 const completed=8;
 const remaining={};
 const pairs=[PAIRS_13,PAIRS_14];
 for(let w=9;w<=14;w++)remaining[w]=makeWeek(pairs[(w-9)%2],w);
 const r=run({wins:[7,7,7,7,7,7,4,4,4,4,4,4],
  completed,games:remaining});
 assert.ok(['clinched','conditional','win_and_in'].includes(r.status));
 assert.equal(r.proofType,'individual_maximum_wins_conservative_bound');
 assert.equal(r.probabilityUsed,false);
});
test('unverified regular season tiebreak data blocks final record certainty',()=>{
 const d=leagueScenario({wins:[9,9,9,9,9,9,8,7,7,7,6,5],
  completed:14,games:{}});
 delete d.rosters[0].settings.fpts;
 assert.equal(evaluateSleeperClinch643(d).status,'unverified');
});
