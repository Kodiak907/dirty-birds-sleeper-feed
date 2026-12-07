import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

const file=n=>readFileSync(new URL('./'+n,import.meta.url),'utf8');
const leagueId='1399157532559192064';
const week13=[[1,2],[3,4],[5,6],[7,8],[9,10],[11,12]];
const week14=[[1,3],[2,4],[5,6],[7,9],[8,10],[11,12]];
const fixtures=pairs=>pairs.flatMap(([a,b],i)=>[
 {roster_id:a,matchup_id:i+1,points:0},
 {roster_id:b,matchup_id:i+1,points:0}
]);
const records=[8,9,9,9,9,9,6,5,5,5,5,5];
const roster=records.map((w,i)=>({
 roster_id:i+1,owner_id:'owner_'+(i+1),
 settings:{wins:w,losses:12-w,ties:0,
  fpts:1250+i*10,fpts_decimal:0,
  fpts_against:1200+i*10,fpts_against_decimal:0}
}));
const league={league_id:leagueId,season:'2026',
 settings:{playoff_teams:6,playoff_week_start:15,
  last_scored_leg:12,leg:13,num_teams:12,
  league_average_match:0,playoff_seed_type:0,playoff_type:0}};
const users=roster.map(r=>({user_id:r.owner_id,display_name:'Coach '+r.roster_id,
 metadata:{team_name:'Team '+r.roster_id}}));
const html='<!doctype html><html lang="en"><head>'+
 '<meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<link rel="stylesheet" href="/ffo-championship-clinch-643.css">'+
 '</head><body style="max-width:100%;margin:0;background:#0d2032;color:white">'+
 '<nav><button data-page="championship" class="active">Championship</button></nav>'+
 '<section class="page active" id="championship"><div id="pfo59-champ-odds">Existing championship odds preserved</div></section>'+
 '<script>window.dbLeagueId="1399157532559192064";window.dbRosterId=1;window.dbNflSeason=2026;</script>'+
 '<script type="module" src="/ffo-championship-clinch-643.mjs"></script>'+
 '</body></html>';

async function runBrowser({brokenWeek=false,failRoster=false}={}){
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 const sourceCalls=[];
 await page.route('https://clinch-pfo.test/**',route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/')return route.fulfill({contentType:'text/html',body:html});
  if(path==='/ffo-championship-clinch-643.mjs'||path==='/ffo-playoff-clinch-643.mjs')
   return route.fulfill({contentType:'text/javascript',body:file(path.slice(1))});
  if(path==='/ffo-championship-clinch-643.css')
   return route.fulfill({contentType:'text/css',body:file(path.slice(1))});
  return route.fulfill({status:404});
 });
 await page.route('https://api.sleeper.app/**',route=>{
  const url=route.request().url(),path=new URL(url).pathname;
  sourceCalls.push({method:route.request().method(),url:path});
  if(route.request().method()!=='GET')return route.fulfill({status:405});
  const prefix='/v1/league/'+leagueId;
  let data=null,status=200;
  if(path===prefix)data=league;
  else if(path===prefix+'/rosters'){if(failRoster)status=503;else data=roster;}
  else if(path===prefix+'/users')data=users;
  else if(path===prefix+'/matchups/13')data=fixtures(week13);
  else if(path===prefix+'/matchups/14')data=brokenWeek?[]:fixtures(week14);
  else status=404;
  return route.fulfill({status,json:data??{error:'unavailable'}});
 });
 await page.goto('https://clinch-pfo.test/');
 return {page,browser,errors,sourceCalls};
}
test('mobile Championship displays real conditional clinch logic, all-manager selector, and preserves archived odds', {timeout:60000},async()=>{
 const {page,browser,errors,sourceCalls}=await runBrowser();
 try{
  await page.locator('#pfo643-clinch-result').getByText('WIN AND YOU’RE IN').waitFor();
  assert.equal(await page.locator('#pfo643-clinch-team option').count(),12);
  assert.match(await page.locator('#pfo643-clinch-result').innerText(),/Winning guarantees a playoff berth/);
  assert.match(await page.locator('#pfo643-clinch-result').innerText(),/Week 13/);
  assert.match(await page.locator('#pfo643-clinch-result').innerText(),/Team 2/);
  assert.match(await page.locator('#pfo643-clinch-result').innerText(),/8–4/);
  assert.equal(await page.locator('#pfo59-champ-odds').innerText(),'Existing championship odds preserved');
  await page.locator('#pfo643-clinch-team').selectOption('7');
  assert.doesNotMatch(await page.locator('#pfo643-clinch-result').innerText(),/WIN AND YOU’RE IN/);
  await page.locator('#pfo643-clinch-team').selectOption('1');
  assert.match(await page.locator('#pfo643-clinch-result').innerText(),/WIN AND YOU’RE IN/);
  await page.locator('#pfo643-clinch-refresh').click();
  await page.locator('#pfo643-clinch-result').getByText('WIN AND YOU’RE IN').waitFor();
  assert.ok(sourceCalls.length>=10);
  assert.ok(sourceCalls.every(x=>x.method==='GET'));
  assert.equal(errors.length,0,errors.join('; '));
  const dimensions=await page.evaluate(()=>({
   document:document.documentElement.scrollWidth,
   window:window.innerWidth,
   root:document.getElementById('pfo643-clinch').getBoundingClientRect().width
  }));
  assert.ok(dimensions.document<=dimensions.window+2,JSON.stringify(dimensions));
  for(const width of [375,390,430,600]){
   await page.setViewportSize({width,height:844});
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
   assert.ok(overflow<=2,'mobile horizontal overflow at '+width+': '+overflow);
  }
 }finally{await browser.close();}
});
test('missing week 14 never invents a playoff-clinching result', {timeout:60000},async()=>{
 const {page,browser,errors}=await runBrowser({brokenWeek:true});
 try{
  await page.locator('#pfo643-clinch-result').getByText('CLINCH STATUS NOT VERIFIED').waitFor();
  assert.match(await page.locator('#pfo643-clinch-result').innerText(),/missing_or_partial_remaining_sleeper_matchups_week_14/);
  assert.doesNotMatch(await page.locator('#pfo643-clinch-result').innerText(),/WIN AND YOU’RE IN/);
  assert.equal(errors.length,0,errors.join('; '));
 }finally{await browser.close();}
});
test('HTTP source failure displays unavailable, not stale cached verified clinch', {timeout:60000},async()=>{
 const {page,browser,errors}=await runBrowser({failRoster:true});
 try{
  await page.locator('#pfo643-clinch-result').getByText(/Playoff clinch analysis unavailable/).waitFor();
  assert.doesNotMatch(await page.locator('#pfo643-clinch-result').innerText(),/WIN AND YOU’RE IN/);
  assert.equal(errors.length,0,errors.join('; '));
 }finally{await browser.close();}
});
