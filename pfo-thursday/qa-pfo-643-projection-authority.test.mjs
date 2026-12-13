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
