import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,Script} from 'node:vm';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const src=read('./ffo-projection-authority-643.js');
function fixture(){
 const schedule={teams:{}};
 const state={week:14,defRev:0,ready:true,rows:{a:{points:0},d:{points:-2.5},b:{points:null,bye:true},x:{points:12,modelPending:true}}};
 const window={dbNflSeason:2026,ffoPfo597:{verifiedSchedule:()=>schedule,hasFrozenRules:()=>state.ready},
  ffoPfo616:{revision:()=>state.defRev,status:()=>({checked_at:'2026-12-13T18:00:00Z'})}};
 const ctx=createContext({window,pfo52Cur:()=>state.week,pfo52Info:id=>({team:'DEN',position:id==='d'?'D/ST':'RB'}),pfo52Points:id=>state.rows[id]||null,
  pfo49ProjectedWeek:()=>999,pfo50Indexed:new Map(),pfo50StatsFor:()=>({}),pfo50Independent:{checked_at:'2026-12-13T17:00:00Z'}});
 new Script(src).runInContext(ctx);
 return {ctx,state,api:window.ffoProjection643};
}
test('actual browser adapter shares weekly projection including negative D/ST and true zero',()=>{
 const {ctx,api}=fixture();
 for(const id of ['a','d'])assert.equal(ctx.pfo49ProjectedWeek(id,14),api.get(id,14).points);
 assert.equal(api.get('a',14).points,0);
 assert.equal(api.get('d',14).points,-2.5);
 assert.equal(api.get('d',14).certified,false);
 assert.equal(api.get('d',14).providerAsOfUtc,null);
 assert.equal(api.get('d',14).retrievalCheckedAtUtc,'2026-12-13T18:00:00.000Z');
});
test('bye, pending, missing, unfrozen and unsupported input cannot become numeric projection',()=>{
 const {api,state}=fixture();
 for(const id of ['b','x','unknown'])assert.equal(api.get(id,14).points,null);
 assert.equal(api.get('b',14).bye,true);
 assert.equal(api.get('a',14,true),null);
 assert.equal(api.get('a',0),null);
 state.ready=false;assert.equal(api.get('a',14).points,null);
});
test('market cache generation advances on week, source-index, defense and scoring changes',()=>{
 const {ctx,state,api}=fixture();
 let g=api.generation();assert.equal(api.generation(),g);
 state.week++;assert.ok(api.generation()>g);g=api.generation();
 state.defRev++;assert.ok(api.generation()>g);g=api.generation();
 ctx.pfo50Indexed=new Map();assert.ok(api.generation()>g);g=api.generation();
 state.ready=false;assert.ok(api.generation()>g);
});
test('actual asset order and market cache consumers are connected',()=>{
 const html=read('./index.html'),market=read('./ffo-pfo-59.js');
 assert.ok(html.indexOf('ffo-projection-authority-643.js')>html.indexOf('ffo-pfo-616.js'));
 assert.match(market,/scoredGeneration===generation/);
 assert.match(market,/tradeGeneration!==generation/);
 assert.match(market,/pfo52Points\(id,week\)/);
});

test('offset timestamps and separate defense provenance are preserved',()=>{
 const {ctx,api}=fixture();ctx.pfo50StatsFor=()=>({provider_updated_at:'2026-12-13T09:00:00-08:00'});
 assert.equal(api.get('a',14).providerAsOfUtc,'2026-12-13T17:00:00.000Z');
 ctx.window.ffoPfo616.status=()=>({});assert.equal(api.get('d',14).retrievalCheckedAtUtc,null);
});

test('market generation also invalidates on roster identity and independent batch replacement',()=>{
 const {ctx,api}=fixture();
 let g=api.generation();
 for(const [name,value] of [['pfo50Independent',{}],['pfo49Players',[]],['cachedPlayerNames',{}],['liveRosterSnapshot',{}],['tb45Data',{names:{}}]]){
  ctx[name]=value;assert.ok(api.generation()>g,name);g=api.generation();
  assert.equal(api.generation(),g);
 }
});

test('actual weekly consumers share the installed authority for positive, negative, zero and missing values',()=>{
 const core=read('./ffo-pfo-core.js'),market=read('./ffo-pfo-59.js'),gamecast=read('./ffo-gamecast.js'),startSit=read('./ffo-startsit-63.js');
 const fragment=(source,a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)};
 const players={a:{id:'a',name:'Runner',position:'RB',team:'GB'},d:{id:'d',name:'Defense',position:'DEF',team:'GB'},z:{id:'z',name:'Kicker',position:'K',team:'GB'},x:{id:'x',name:'Missing',position:'WR',team:'GB'}};
 const values={a:17.45,d:-2.5,z:0,x:null},state={week:15,id:'a'};
 const window={dbNflWeek:15,dbNflSeason:2026,ffoPfo597:{hasFrozenRules:()=>true}};
 const vm=createContext({players,values,state,window,pfo52Cur:()=>state.week,pfo52Info:id=>players[id],pfo50StatsFor:()=>null,reportStats:()=>null,pfo49PublishedNews:()=>[],pfoPlayerId:()=>state.id,pfo52Points:(id,w)=>({points:w===15?values[id]:null}),pfo49ProjectedWeek:()=>999});
 new Script(src).runInContext(vm);
 new Script([
 fragment(core,'function tb45PPG(pid){','function tb45Val('),
 fragment(core,'function pfo52Value(team,id,w,past){','function pfo52LineupScore('),
 fragment(market,' function scoreInfo(p){',' function playerRow('),
 fragment(startSit,' function metrics(p,w){',' function compatible('),
 'this.readers={trade:tb45PPG,matchup:id=>pfo52Value(null,id,state.week,false),market:id=>scoreInfo({id}).project,startSit:id=>metrics(players[id],state.week).points,championship:id=>pfo49ProjectedWeek(id,state.week)};',
 'this.gamecast=()=>{'+fragment(gamecast,'  const week=typeof pfo52Cur','  const livePoints=')+'return forecastScore;};'
 ].join('\n')).runInContext(vm,{timeout:2000});
 for(const id of Object.keys(values)){
  state.id=id;
  for(const [name,fn] of Object.entries(vm.readers))assert.equal(fn(id),values[id],name+' '+id);
  assert.equal(vm.gamecast(),values[id],'gamecast '+id);
 }
 state.week=16;state.id='a';
 for(const [name,fn] of Object.entries(vm.readers))assert.equal(fn('a'),null,name+' rollover');
 assert.equal(vm.gamecast(),null);
});
test('legacy profile and opponent preview route through weekly authority and strict lineup reconciliation',()=>{
 const core=read('./ffo-pfo-core.js'),legacy=read('./ffo-pfo-597.js');
 assert.match(core,/forecast:pfo52Points\(id,pfo52Cur\(\)\)\?\.points\?\?null/);
 const start=core.indexOf('function pfo51OpponentPreview(opp){'),end=core.indexOf('function pfo51BriefSection(',start);
 assert.ok(start>=0&&end>start);
 const preview=core.slice(start,end);
 assert.match(preview,/pfo52LineupScore\(null,assignments,w,false\)/);
 assert.doesNotMatch(preview,/pfo50Estimate/);
 assert.match(legacy,/const impactKnown=false/);
 assert.match(legacy,/Starting-lineup impact: withheld in legacy evaluator/);
});
