import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,Script} from 'node:vm';
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8');
const script=read('./ffo-availability-62.js');
const ctx=createContext({window:{},Date,Array,RegExp,Object,String,Number});
new Script(script).runInContext(ctx);
const classify=ctx.window.ffoAvailability62.classify;
const now=Date.parse('2026-11-04T21:00:00Z');
test('Dated Ravens and Eagles evidence keeps long-term absences off standard waiver boards',()=>{
 for(const p of [{id:'4881',name:'Lamar Jackson',injury_status:'Questionable',status:'Active'},
  {id:'6904',name:'Jalen Hurts',injury_status:'IR',status:'Inactive'}]){
  const x=classify(p,[],now);
  assert.equal(x.standardEligible,false);
  assert.equal(x.irTabEligible,true);
  assert.match(x.sourceUrl,/^https:\/\//);
  assert.ok(Date.parse(x.sourceDate)<now);
 }
});
test('Official club activation after a stale IR tag restores normal position research without asserting active on Sunday',()=>{
 const x=classify({id:'13345',name:'Jonah Coleman',team:'DEN',injury_status:'IR'},
 [{name:'Jonah Coleman',team:'DEN',date:'2026-10-24',action_code:'ACTIVATED_FROM_IR',
 source_url:'https://www.denverbroncos.com/news/example',source:'Denver Broncos'}],now);
 assert.equal(x.standardEligible,true);
 assert.equal(x.irTabEligible,false);
 assert.match(x.reason,/not game-day clearance/);
});
test('Official 21-day return window is time bounded and cannot be replaced by an unrelated old report',()=>{
 const profile={id:'601',name:'Reserve RB',position:'RB',injury_status:'IR'};
 const action={name:'Reserve RB',date:'2026-10-30',action_code:'PRACTICE_WINDOW_OPEN',
  source_url:'https://www.nfl.com/news/practice-window'};
 assert.equal(classify(profile,[action],now).standardEligible,true);
 const old=classify(profile,[{...action,date:'2026-09-01'}],now);
 assert.equal(old.irTabEligible,true);
 const bogus=classify({...profile,verified_practice_window:{verified:false,
  opened_at:'2026-11-03',source_url:action.source_url}},[],now);
 assert.equal(bogus.irTabEligible,true);
});
test('Overview removes duplicate tracker and news cards and retains standings, record, GameCast, News and Injury pages',()=>{
 const html=read('./index.html'),page=html.split('<section class="page active" id="overview">')[1].split('<section class="page" id="roster">')[0];
 assert.doesNotMatch(page,/pfo51-livecard|Game Tracker · Scores|pfo50-gameday|pfo51-changes-card/);
 assert.match(page,/id="league-standings"/);
 assert.match(html,/id="gamecast"/);
 assert.match(html,/id="availability"/);
 assert.doesNotMatch(read('./ffo-pfo-59.js'),/Club &amp; Role Updates|pfo51-changes-card|id="pfo50-gameday-watch"/);
 assert.match(read('./ffo-pfo-59.js'),/id="pfo59-team-news"/);
 assert.match(html,/ffo-availability-62\.js/);
 assert.match(html,/ffo-overview-62\.js/);
});
test('New brief has no hardcoded trade block or legacy third-party scoreboard',()=>{
 const text=read('./ffo-overview-62.js');
 assert.doesNotMatch(text,/Garrett Wilson|ESPN scoreboard|Coleman|Charbonnet/);
 assert.match(text,/Front Office/);
 assert.match(text,/Model coverage/);
 assert.match(text,/Data freshness & limitations/);
});

test('verified ledger matches exact identity and does not certify current game status or erase new injuries',()=>{
 const actions=JSON.parse(read('../data/VERIFIED_NFL_ROSTER_ACTIONS.json'));
 ctx.window.ffoAvailability62.setVerifiedLedger(actions);
 const proof=ctx.window.ffoAvailability62.verifiedReserveEvidence;
 const clock=Date.parse('2026-12-13T18:00:00Z');
 for(const [id,name] of [['13345','Jonah Coleman'],['12492','Pat Bryant']]){
  const p={id,name,team:'DEN',injury_status:'IR',status:'Inactive'};
  assert.equal(proof(p,clock).superseded,true);
  assert.equal(proof(p,clock).gameDayActiveVerified,false);
  assert.equal(classify(p,[],clock).standardEligible,true);
  assert.equal(proof({...p,team:'KC'},clock).superseded,false);
  assert.equal(proof({...p,injury_status:'Out'},clock).superseded,false);
  assert.equal(proof({...p,injury_status_updated_at:'2026-12-12T00:00:00Z'},clock).superseded,false);
  assert.equal(proof(p,Date.parse('2026-10-01T00:00:00Z')).superseded,false);
 }
});

test('return windows cannot erase a later reserve tag or a current hard game warning',()=>{
 const p={id:'601',name:'Reserve RB',position:'RB',team:'GB',injury_status:'IR'};
 const a={player_id:'601',name:p.name,team:'GB',date:'2026-10-30',action_code:'PRACTICE_WINDOW_OPEN',source_url:'https://www.nfl.com/news/practice-window'};
 assert.equal(classify(p,[a],now).practiceWindowOpen,true);
 assert.equal(classify({...p,injury_status_updated_at:'2026-11-03T00:00:00Z'},[a],now).standardEligible,false);
 for(const tag of ['Out','Doubtful','Suspended']){
  const r=classify({...p,injury_status:tag},[a],now);
  assert.equal(r.standardEligible,false);assert.equal(r.practiceWindowOpen,false);assert.equal(r.gameDayActiveVerified,false);
 }
 for(const wrong of [{...a,team:'CHI'},{...a,player_id:'602'},{...a,name:'Other RB'}])
  assert.equal(classify(p,[wrong],now).standardEligible,false);
});
test('verified ledger revision changes on new evidence, not reordering or stale replacement',()=>{
 const vm=createContext({window:{}});new Script(script).runInContext(vm);
 const api=vm.window.ffoAvailability62,ledger=JSON.parse(read('../data/VERIFIED_NFL_ROSTER_ACTIONS.json'));
 assert.equal(api.setVerifiedLedger(ledger),true);const rev=api.ledgerVersion();
 assert.equal(api.setVerifiedLedger({...ledger,actions:[...ledger.actions].reverse()}),true);
 assert.equal(api.ledgerVersion(),rev);
 assert.equal(api.setVerifiedLedger({...ledger,evidence_reviewed_at_utc:'2026-10-01T00:00:00Z'}),false);
 assert.equal(api.ledgerVersion(),rev);
 assert.equal(api.setVerifiedLedger({...ledger,actions:[...ledger.actions,{...ledger.actions[0],action_code:'PLACED_ON_IR',published_at_utc:'2026-12-12T00:00:00Z'}]}),true);
 assert.equal(api.ledgerVersion(),rev+1);
 const p={id:'13345',name:'Jonah Coleman',team:'DEN',injury_status:'IR',status:'Inactive'};
 assert.equal(api.classify(p,[],Date.parse('2026-12-13T18:00:00Z')).standardEligible,false);
});
test('actual market directory retains historical inactive records but eligibility depends on reconciled evidence',()=>{
 const source=read('./ffo-pfo-59.js');
 const part=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i);return source.slice(i,j)};
 const ledger=JSON.parse(read('../data/VERIFIED_NFL_ROSTER_ACTIONS.json'));
 const vm=createContext({window:{ffoWaiverMeta597:{}},state:{names:{},actions:null},posList:['ALL','RB','WR']});
 new Script(script).runInContext(vm);
 vm.window.ffoAvailability62.setVerifiedLedger(ledger);
 new Script(part(' function waiverDirectoryRecord(',' async function broadenWaiverDirectory(')+part(' function availabilityFor(',' function leaderBoardView(')+'\nthis.record=waiverDirectoryRecord;this.eligibility=availabilityFor;').runInContext(vm);
 for(const [id,name,position] of [['13345','Jonah Coleman','RB'],['12492','Pat Bryant','WR']]){
  const p={id,name,position,team:'DEN',injury_status:'IR',status:'Inactive',active:false};
  assert.ok(vm.record(p));
  assert.equal(vm.eligibility(id,p).standardEligible,true);
  assert.equal(vm.eligibility(id,{...p,injury_status_updated_at:'2026-12-12T00:00:00Z'}).standardEligible,false);
  assert.equal(vm.eligibility(id,{...p,injury_status:'Out'}).standardEligible,false);
 }
 assert.equal(vm.eligibility('x',{name:'Unknown RB',position:'RB',team:'GB',active:false,status:'Inactive'}).standardEligible,false);
 vm.window.ffoWaiverMeta597.x={injury_status:'IR',status:'Inactive'};
 vm.state.names.x={name:'New RB',team:'GB',position:'RB',injury_status:null,status:'Active',active:true};
 assert.equal(vm.eligibility('x').standardEligible,true);
});
