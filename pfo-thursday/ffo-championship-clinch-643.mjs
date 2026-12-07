/**
 * PFO 6.43 — live, read-only Playoff Clinch Tracker inside Championship.
 * NEVER uses precomputed 100K odds as truth, Sleeper fantasy scoring as
 * independent MSF player actuals, or any write endpoint.
 */
import {evaluateSleeperClinch643,CLINCH_SCHEMA_643}
 from './ffo-playoff-clinch-643.mjs';

const $=id=>document.getElementById(id);
const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({
 '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));
const API='https://api.sleeper.app/v1/league/';
const VERIFIED_2026_FFL_ID='1399157532559192064';
const validLeague=id=>/^\d{12,25}$/.test(String(id||''));
const formatTime=stamp=>{
 const d=Date.parse(stamp||'');return Number.isFinite(d)?
  new Date(d).toLocaleString('en-US',{timeZone:'America/Los_Angeles',
   month:'short',day:'numeric',hour:'numeric',minute:'2-digit',
   timeZoneName:'short'}):'not verified';
};
const scopedLeagueId=()=>{
 // This source-verified 6.43 clinch implementation belongs to FFL 2026.
 // Never silently display a prior season after an automatic league rollover.
 const season=Number(window.dbNflSeason||2026);
 if(season!==2026)return null;
 const current=String(window.dbLeagueId??'').trim();
 if(validLeague(current))return current;
 return VERIFIED_2026_FFL_ID;
};
const freshError=x=>String(x?.message||x||'unavailable').replace(/[^a-zA-Z0-9 ._-]/g,' ').slice(0,130);
let inflight=null,source=null,loadedAt=0,selectedId=null;
function mount(){
 const page=$('championship');if(!page)return null;
 let root=$('pfo643-clinch');
 if(root)return root;
 root=document.createElement('section');
 root.id='pfo643-clinch';root.className='card pfo643-clinch';
 root.innerHTML='<div class="pfo643-clinch-heading"><div><div class="eyebrow">'+
  'FFO · CHAMPIONSHIP INTELLIGENCE</div><h2>Playoff Clinch Tracker</h2>'+
  '<p>What must happen to secure a playoff berth? Real standings and remaining league matchups, not simulated odds.</p></div>'+
  '<button type="button" id="pfo643-clinch-refresh" class="button">Refresh standings</button></div>'+
  '<div class="pfo643-clinch-tools"><label for="pfo643-clinch-team">Manager</label>'+
  '<select id="pfo643-clinch-team" aria-label="Select manager for playoff clinch analysis">'+
  '<option value="">Loading current league…</option></select></div>'+
  '<div id="pfo643-clinch-result" aria-live="polite">'+
  '<p class="muted">Open Championship to verify the playoff clinching picture.</p></div>';
 page.prepend(root);
 $('pfo643-clinch-refresh')?.addEventListener('click',()=>void load(true));
 $('pfo643-clinch-team')?.addEventListener('change',event=>{
  selectedId=String(event.target.value||'');draw();
 });
 return root;
}
async function fetchSleeper(url,signal){
 const response=await fetch(url,{cache:'no-store',credentials:'omit',
  redirect:'error',signal,headers:{accept:'application/json'}});
 if(!response.ok)throw Error('Sleeper HTTP '+response.status);
 return response.json();
}
const latestAsOf=(league,rosters,users,matchupsByWeek,id)=>({
 league,rosters,users,matchupsByWeek,leagueId:id,
 refreshedAtUtc:new Date().toISOString()
});
function namesFrom(data){
 const users=new Map((data?.users||[]).map(u=>[String(u.user_id),u]));
 return new Map((data?.rosters||[]).map(r=>{
  const u=users.get(String(r.owner_id))||{};
  const name=u.metadata?.team_name||u.display_name||u.username||
   'Roster '+r.roster_id;
  return [String(r.roster_id),String(name)];
 }));
}
function selectors(){
 const input=$('pfo643-clinch-team');if(!input||!source)return;
 const names=namesFrom(source),old=selectedId;
 const rosterId=String(window.dbRosterId||'1');
 const valid=new Set((source.rosters||[]).map(x=>String(x.roster_id)));
 selectedId=valid.has(old)?old:valid.has(rosterId)?rosterId:
  String(source.rosters?.[0]?.roster_id||'');
 input.innerHTML=(source.rosters||[]).slice().sort((a,b)=>
  Number(b.settings?.wins||0)-Number(a.settings?.wins||0)||
  Number(a.roster_id)-Number(b.roster_id)).map(r=>
   '<option value="'+safe(r.roster_id)+'">'+safe(names.get(String(r.roster_id)))+
   ' · '+safe(r.settings?.wins)+'–'+safe(r.settings?.losses)+'</option>'
  ).join('');
 input.value=selectedId;
}
const titleFor=r=>{
 switch(r.status){
  case 'clinched':return ['PLAYOFF BERTH CLINCHED','clinched'];
  case 'win_and_in':return ['WIN AND YOU’RE IN','win-in'];
  case 'wins_required':return [r.requiredAdditionalWins+' MORE WINS GUARANTEE A BERTH','needs-wins'];
  case 'conditional':return ['CLINCH PATH: CONSERVATIVE GUARANTEE','needs-wins'];
  case 'help_required':return ['OTHER RESULTS MAY BE NEEDED','needs-help'];
  case 'eliminated':return ['MATHEMATICALLY ELIMINATED','eliminated'];
  default:return ['CLINCH STATUS NOT VERIFIED','unverified'];
 }
};
function explanation(r){
 if(r.status==='clinched')return 'Even the worst feasible remaining matchup results cannot push this team below the playoff cut.';
 if(r.status==='win_and_in')return r.nextWinGuarantees?
  'Win the next FFL matchup and a playoff berth is guaranteed—even if every remaining tiebreaker goes against us.':
  'One more victory guarantees a playoff berth, regardless of which remaining week it comes in.';
 if(r.status==='wins_required')return 'This many additional wins guarantees a berth for every feasible schedule outcome. Fewer wins could still qualify with help.';
 if(r.status==='conditional')return r.requiredAdditionalWins===null?
  'The available data do not establish a guaranteed win threshold yet. Qualification can still be possible.':
  r.requiredAdditionalWins+' more wins is a sufficient conservative path to a berth; it may not be the minimum required.';
 if(r.status==='help_required')return 'Even winning out is not an unconditional guarantee under worst-case standings and tiebreakers. Other managers’ results could decide the cutoff.';
 if(r.status==='eliminated')return 'Too many opponents already have more wins than this team could finish with, or the completed regular-season standings place it outside the field.';
 return 'The current Sleeper settings, official scored record, remaining matchups or tiebreaker inputs could not be fully verified.';
}
function draw(){
 const root=mount(),out=$('pfo643-clinch-result');if(!root||!out)return;
 if(!source){out.innerHTML='<p class="note">Live Sleeper standings not verified yet. Refresh to check the qualification picture.</p>';return;}
 const r=evaluateSleeperClinch643({league:source.league,rosters:source.rosters,
  matchupsByWeek:source.matchupsByWeek,teamId:selectedId,
  asOfUtc:source.refreshedAtUtc});
 const name=namesFrom(source),[headline,kind]=titleFor(r);
 if(r.schema!==CLINCH_SCHEMA_643)return;
 const verified=r.status!=='unverified';
 const main='<div class="pfo643-clinch-verdict '+kind+'"><span class="pfo643-clinch-eyebrow">'+
  safe(name.get(selectedId)||'Selected FFL manager')+'</span>'+
  '<strong>'+safe(headline)+'</strong><p>'+safe(explanation(r))+'</p></div>';
 const meta=verified?'<div class="pfo643-clinch-grid">'+
  '<div><span>Official record</span><b>'+safe(r.currentWins)+'–'+safe(r.currentLosses)+'</b></div>'+
  '<div><span>Remaining games</span><b>'+safe(r.remainingGames)+'</b></div>'+
  '<div><span>Playoff berths</span><b>'+safe(r.playoffTeams)+' / '+safe(r.leagueTeams)+'</b></div>'+
  '<div><span>Last scored week</span><b>Week '+safe(r.lastScoredWeek)+'</b></div>'+
  '</div>':'';
 let path='';
 if(verified&&r.remainingGames>0){
  const next=name.get(String(r.nextOpponent||''))||'Unconfirmed opponent';
  path='<div class="pfo643-clinch-next"><b>Next matchup · Week '+safe(r.nextWeek)+
   '</b><p>Against '+safe(next)+': '+(r.status==='clinched'?
    'Berth already secured regardless of this matchup.':
    r.status==='eliminated'?'A playoff berth is no longer mathematically reachable.':
    r.nextWinGuarantees?'<strong>Winning guarantees a playoff berth.</strong>':
    'Winning improves our record, but alone is not verified to guarantee a berth.')+
   '</p></div>';
  if(r.individualWins?.length){
   path+='<details class="pfo643-clinch-scenarios"><summary>Week-by-week clinching scenarios</summary><div>'+
    r.individualWins.map(x=>'<p><b>Week '+safe(x.week)+' · '+
    safe(name.get(String(x.opponent))||'Roster '+x.opponent)+'</b>: '+
    (x.winOnlyThatGameGuarantees?'One win here alone guarantees qualification.':
    'One win here alone does not guarantee qualification; other results can matter.')+
    '</p>').join('')+'</div></details>';
  }
  if(Array.isArray(r.possibleThreats)&&r.possibleThreats.length&&
   !['clinched','win_and_in'].includes(r.status)){
   path+='<details class="pfo643-clinch-scenarios"><summary>Possible teams competing for the cutoff</summary><p>'+
    r.possibleThreats.map(id=>safe(name.get(String(id))||'Roster '+id)).join(' · ')+
    '</p><p>This is one mathematically feasible adverse scenario, not a forecast or a confirmed elimination.</p></details>';
  }
 }
 const sourceLabel='<p class="pfo643-clinch-source">Sleeper standings and matchup schedule fetched '+
  safe(formatTime(source.refreshedAtUtc))+
  ' · Official scoring through Week '+safe(r.lastScoredWeek??'unverified')+
  ' · FFL regular season through Week '+safe(r.regularSeasonEndWeek??'unverified')+
  '. Default tiebreakers: record, Points For, then higher Points Against. Commissioner custom seeding may change placement. Guaranteed results conservatively treat equal records as adverse; archived simulations and player projections are not used.</p>';
 out.innerHTML=main+meta+path+(r.status==='unverified'?
  '<p class="pfo643-clinch-warning">Unable to certify: '+safe(r.reason)+
  '. No playoff guarantee is being asserted.</p>':'')+sourceLabel;
}
async function load(force=false){
 const root=mount();if(!root)return;
 if(inflight)return inflight;
 if(source&&!force&&Date.now()-loadedAt<90_000){draw();return;}
 const id=scopedLeagueId();
 if(!id){
  $('pfo643-clinch-result').innerHTML='<p class="note">Current league ID is not verified. Wait for roster sync and refresh.</p>';
  return;
 }
 const out=$('pfo643-clinch-result');
 if(out)out.innerHTML='<p class="muted">Checking current Sleeper standings, playoff rules and every remaining matchup…</p>';
 inflight=(async()=>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20_000);
  try{
   const prefix=API+id;
   const [league,rosters,users]=await Promise.all([
    fetchSleeper(prefix,controller.signal),
    fetchSleeper(prefix+'/rosters',controller.signal),
    fetchSleeper(prefix+'/users',controller.signal)
   ]);
   if(String(league?.league_id)!==id||
    String(league?.season)!=='2026'||!Array.isArray(rosters)||
    !Array.isArray(users)||!Number.isInteger(league?.settings?.last_scored_leg))
    throw Error('League identity, season or completed standings are not verified');
   const completed=Number(league.settings.last_scored_leg);
   const end=Number(league.settings.playoff_week_start);
   if(!Number.isInteger(end)||end<2||end>19||completed>end-1)
    throw Error('Verified playoff cutoff settings unavailable');
   const weeks=Array.from({length:end-1-completed},(_,i)=>completed+i+1);
   const entries=await Promise.all(weeks.map(async w=>
    [w,await fetchSleeper(prefix+'/matchups/'+w,controller.signal)]));
   const matchupsByWeek=Object.fromEntries(entries);
   const next=latestAsOf(league,rosters,users,matchupsByWeek,id);
   // A mismatch / incomplete fixture is NOT turned into a positive outcome.
   source=next;loadedAt=Date.now();selectors();draw();
  }catch(e){
   source=null;
   $('pfo643-clinch-result').innerHTML='<p class="note">Playoff clinch analysis unavailable: '+
    safe(freshError(e))+'. No clinch result was invented; use Refresh standings to retry.</p>';
  }finally{clearTimeout(timer);inflight=null;}
 })();
 return inflight;
}
function init(){
 mount();
 const championshipVisible=()=>document.visibilityState!=='hidden'&&
  !!document.querySelector('nav button[data-page="championship"].active');
 document.querySelector('nav button[data-page="championship"]')?.addEventListener('click',()=>{
  void load();
 });
 // Five-minute source verification only while Championship is open and
 // visible. No perpetual background Sleeper polling or paid sessions.
 window.setInterval(()=>{
  if(championshipVisible()&&!inflight)void load(true);
 },5*60_000);
 document.addEventListener('visibilitychange',()=>{
  if(championshipVisible()&&Date.now()-loadedAt>=90_000)void load(true);
 });
 if(championshipVisible())void load();
}
if(document.readyState==='loading'){
 document.addEventListener('DOMContentLoaded',init,{once:true});
}else init();
