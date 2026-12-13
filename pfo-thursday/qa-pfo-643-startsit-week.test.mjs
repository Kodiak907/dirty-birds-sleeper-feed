import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script,createContext} from 'node:vm';

const file=readFileSync(new URL('./ffo-startsit-63.js',import.meta.url),'utf8');
const a=file.indexOf(' const weekNow=()=>');
const b=file.indexOf(' const pos=p=>',a);
assert.ok(a>=0&&b>a,'extract current Start/Sit week selection from real UI');
const actual=file.slice(a,b);
function select({explicit=null,manual=false,selected=8,canonical=9,provider=8}={}){
 const context=createContext({state:{week:explicit},
  pfo52ManualWeek:manual,pfo52Week:selected,
  pfo52Cur:()=>canonical,window:{dbNflWeek:provider}});
 new Script(actual+'\nthis.week=weekNow();').runInContext(context);
 return context.week;
}
test('Start/Sit uses canonical 2026 Pacific rollover not stale displayed week',()=>{
 assert.equal(select({selected:8,canonical:9,manual:false,provider:8}),9);
});
test('manual matchup week is honored when explicitly selected',()=>{
 assert.equal(select({selected:7,canonical:9,manual:true}),7);
});
test('explicit Start/Sit API week overrides both canonical and manually selected week',()=>{
 assert.equal(select({explicit:12,selected:7,canonical:9,manual:true}),12);
});
test('fallback to provider week only if no canonical or valid selector exists',()=>{
 const c=createContext({state:{week:null},window:{dbNflWeek:10}});
 new Script(actual+'\nthis.week=weekNow();').runInContext(c);
 assert.equal(c.week,10);
});
test('the core Pacific rollover rule and Start/Sit share the same canonical selector',()=>{
 const core=readFileSync(new URL('./ffo-pfo-core.js',import.meta.url),'utf8');
 assert.match(core,/function pfo66WeekAt\(/);
 assert.match(core,/function pfo52Cur\(\)\{return pfo66WeekAt/);
 assert.match(actual,/typeof pfo52Cur==='function'\?pfo52Cur\(\)/);
});

test('actual Start/Sit availability gate preserves conditional numbers but blocks advantage for conflicting evidence',()=>{
 const begin=file.indexOf(' function comparisonAvailability('),end=file.indexOf(' function card(',begin);
 assert.ok(begin>=0&&end>begin);
 const source=file.slice(begin,end);
 const availability=readFileSync(new URL('./ffo-availability-62.js',import.meta.url),'utf8');
 const ledger=JSON.parse(readFileSync(new URL('../data/VERIFIED_NFL_ROSTER_ACTIONS.json',import.meta.url),'utf8'));
 const vm=createContext({window:{dbNflWeek:14},pfo52Cur:()=>14,officialInactiveEvidence:null,reportMatchesCurrentWeek:()=>true,pfo49Injury:()=>({official:null})});
 new Script(availability+'\n'+source+'\nthis.check=comparisonAvailability;').runInContext(vm);
 vm.window.ffoAvailability62.setVerifiedLedger(ledger);
 const normal={id:'x',name:'Fixture RB',team:'GB',injury:'',availabilityRecord:{status:'Active'}};
 assert.equal(vm.check(normal,14).blocked,false);
 for(const injury of ['Out','Questionable','Doubtful','IR','PUP','NFI','Suspended'])assert.equal(vm.check({...normal,injury},14).blocked,true,injury);
 assert.equal(vm.check(normal,15).blocked,true);
 assert.equal(vm.check({...normal,reserved:true},14).blocked,true);
 for(const [id,name] of [['13345','Jonah Coleman'],['12492','Pat Bryant']]){
  const p={...normal,id,name,team:'DEN',injury:'IR',availabilityRecord:{status:'Inactive'}};
  assert.match(vm.check(p,14).label,/Historical reserve conflict/);
  assert.equal(vm.check(p,14).blocked,true);
 }
 vm.officialInactiveEvidence={confirmed_official_inactives:{x:{status:'inactive',verified_at_utc:'2026-12-13T17:00:00Z',source_url:'https://www.nfl.com/',verified_by:'official'}}};
 assert.match(vm.check(normal,14).label,/Official current-week inactive/);
 vm.officialInactiveEvidence=null;
 vm.pfo49Injury=()=>({official:{game_status:'Questionable'}});
 assert.equal(vm.check(normal,14).blocked,true);
 assert.match(file,/av\.availability\.blocked\|\|bv\.availability\.blocked\?/);
 assert.match(file,/Statistical advantage withheld; underlying projections remain conditional/);
});
