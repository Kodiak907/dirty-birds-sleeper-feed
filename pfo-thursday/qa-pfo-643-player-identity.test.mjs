import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,Script} from 'node:vm';
const core=readFileSync(new URL('./ffo-pfo-core.js',import.meta.url),'utf8');
const start=core.indexOf('function pfo50Key(name,team)');
const end=core.indexOf('function pfo50Score(stats)',start);
assert.ok(start>=0&&end>start);
function fixture(){
 const players={a:{name:'Test Runner',team:'GB',position:'RB'},b:{name:'Example Junior Jr.',team:'GB',position:'WR'}};
 const rowA={name:'Test Runner',team:'GB',position:'RB'},rowB={name:'Example Junior',team:'GB',position:'WR'};
 const index=new Map([['testrunner|GB',rowA],['examplejunior|GB',rowB]]);
 let scans=0;
 const original=index.values.bind(index);index.values=()=>{scans++;return original()};
 const ctx=createContext({pfo50Indexed:index,pfo49Info:id=>players[id],gm47CanonicalTeam:t=>String(t||'').toUpperCase(),normPlayer:n=>String(n||'').toLowerCase().replace(/[^a-z]/g,'')});
 new Script(core.slice(start,end)+'\nthis.get=pfo50StatsFor;this.block=(k,stem)=>{pfo50AmbiguousKeys.add(k);pfo50AmbiguousStems.add(stem)};').runInContext(ctx);
 return {ctx,players,rowA,rowB,index,scans:()=>scans};
}
test('exact name and team cannot bypass position identity',()=>{
 const {ctx,players,rowA}=fixture();
 assert.equal(ctx.get('a'),rowA);
 players.a.position='WR';assert.equal(ctx.get('a'),null);
 players.a.position='';assert.equal(ctx.get('a'),null);
});
test('fallback index is reused across lookups, rebuilt on source replacement',()=>{
 const {ctx,rowB,scans}=fixture();
 for(let i=0;i<100;i++)assert.equal(ctx.get('b'),rowB);
 assert.equal(scans(),1);
 ctx.pfo50Indexed=new Map([['examplejunior|GB',{...rowB,marker:2}]]);
 assert.equal(ctx.get('b').marker,2);
});
test('duplicate exact identities and ambiguous fallback variants are withheld',()=>{
 const {ctx,rowB,index}=fixture();
 ctx.block('testrunner|GB','testrunner|GB|RB');
 assert.equal(ctx.get('a'),null);
 ctx.pfo50Indexed=new Map([...index,['examplejuniorsr|GB',{...rowB,name:'Example Junior Sr.'}]]);
 assert.equal(ctx.get('b'),null);
 ctx.pfo50Indexed=new Map([['examplejunior|GB',rowB]]);
 ctx.block('examplejunior|GB','examplejunior|GB|WR');
 assert.equal(ctx.get('b'),null);
});
