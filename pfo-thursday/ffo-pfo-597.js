/* FFO PFO 5.9.7 · Coach's waiver, FFL valuation, verified-week forecast patch.
 * Independent NFL stats for forecasts; Sleeper only rosters/ownership and final league results.
 * Never invent a player score, medical clearance, free-agent status or opponent.
 */
(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fmt=(n,d=1)=>n!=null&&Number.isFinite(Number(n))?Number(n).toFixed(d):'Unverified';
 const signed=n=>n==null||!Number.isFinite(Number(n))?'Unverified':(n>0?'+':'')+Number(n).toFixed(2);
 const norm=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'').replace(/(?:jr|sr|ii|iii|iv)$/,'');
 const canonical=t=>typeof gm47CanonicalTeam==='function'?gm47CanonicalTeam(t):String(t||'').toUpperCase();
 // Official FFO scoring file is the model's authority; Sleeper remains roster/history only.
 let frozenFFLRules=null,rulesPending=null;
 const FFL_SUPPORTED_STATS=['pass_yd','pass_td','pass_int','pass_int_td','rush_yd','rush_td','rush_att','rush_40p','rush_td_40p','rush_td_50p','rec','rec_yd','rec_td','rec_td_40p','rec_td_50p','pass_td_40p','pass_td_50p','pass_cmp_40p','rec_30_39','rec_40p','fum_lost','fum','rush_2pt','rec_2pt','pass_2pt','pass_cmp','pass_att','fgm','fgm_0_19','fgm_20_29','fgm_30_39','fgm_40_49','fgm_50_59','fgm_60p','fgmiss','xpm','xpmiss','sack','int','def_td','ff','fum_rec','safe','blk_kick','def_st_ff','def_st_fum_rec','def_st_td','def_2pt','def_3_and_out','st_ff','st_fum_rec','st_td','pts_allow_0','pts_allow_1_6','pts_allow_7_13','pts_allow_14_20','pts_allow_21_27','pts_allow_28_34','pts_allow_35p'];
 const frozenScore=(stats)=>{
  if(!stats||!frozenFFLRules)return null;
  let points=0,observed=0;
  // The authoritative FFL recording awards NO generic made-FG base.
  // Only verified distance buckets score (3/3/3/4/5/6). We still retain
  // generic made-FG counts as audit evidence, never as an invented tier.
  // Missing distances leave the kicker projection explicitly partial.
  const fgTiers=['fgm_0_19','fgm_20_29','fgm_30_39','fgm_40_49','fgm_50_59','fgm_60p'];
  // Verified historical totals are integers, but their expected per-game
  // counts are often fractional. Never discard a valid modeled FG rate.
  // Validate exact integer counts in the MSF input normalizer instead.
  const buckets=fgTiers.map(k=>stats[k]).filter(x=>x!==null&&x!==undefined&&
    x!==''&&Number.isFinite(Number(x))&&Number(x)>=0);
  const hasFG=stats.fgm!==undefined&&stats.fgm!==null&&stats.fgm!==''&&
    Number.isFinite(Number(stats.fgm))&&Number(stats.fgm)>=0;
  const impliedFG=hasFG?Number(stats.fgm):buckets.length?
    buckets.reduce((sum,n)=>sum+Number(n),0):null;
  for(const stat of FFL_SUPPORTED_STATS){
   const multiplier=Number(frozenFFLRules[stat]||0);
   if(!Number.isFinite(multiplier)||multiplier===0)continue;
   const raw=stat==='fgm'?impliedFG:stats[stat];
   if(raw===null||raw===undefined||raw==='')continue;
   const count=Number(raw);
   if(!Number.isFinite(count))continue;
   points+=multiplier*count;observed++;
  }
  return observed?{points,partial:true,source:'FFL 2026-11-05 full-video restored scoring × independent MSF stats · missing FG distance or bonus evidence stays partial'}:null;
 };
 if(typeof pfo49ScoreFromStats==='function')pfo49ScoreFromStats=frozenScore;
 const loadFFLRules=()=>{
  if(frozenFFLRules)return Promise.resolve(frozenFFLRules);
  if(rulesPending)return rulesPending;
  if(typeof fetch!=='function')return Promise.resolve(null);
  rulesPending=(async()=>{
   try{
    const response=await fetch('/FFO_FFL_SCORING_V1.json?v=635',{cache:'no-store'});
    if(!response.ok)throw Error('FFO scoring file HTTP '+response.status);
    const payload=await response.json();
    if(payload?.schema!=='FFO_SCORING_RULES_V1'||payload?.version!=='2026-11-05-ffl-screen-recording-verified-v4'||!payload.scoring||Object.keys(payload.scoring).length<100)throw Error('FFL scoring schema missing or not the restored video version');
    frozenFFLRules=payload.scoring;
    estimateCache.clear();
    try{
     if(typeof tb45Data!=='undefined'&&tb45Data?.snap&&typeof pfo50TradeRos==='function')tb45Data.ros=pfo50TradeRos();
    }catch(err){console.warn('FFO trade model refresh pending',err)}
    redraw();
    // Stats may load ahead of the frozen FFL scoring rules. Earlier null
    // Trade/Market evaluations must not stay cached once rules become ready.
    window.ffoPfo59?.refreshCurrent?.(true);
    if(document.querySelector('#market.page.active [data-pfo59-market-panel="trade"]:not([hidden])')&&typeof renderTradeScouting==='function')renderTradeScouting();
    return frozenFFLRules;
   }catch(err){console.warn('FFO frozen-scoring file unavailable; independent point estimates withheld',err);return null;}
   finally{rulesPending=null;}
  })();
  return rulesPending;
 };
 let verifiedSchedule=null,loadPending=null,lastTrade=null;
 let estimateIndexRef=null;const estimateCache=new Map();
 const originalEstimate=typeof pfo50Estimate==='function'?pfo50Estimate:null;
 const weekRow=(team,week)=>{
  const rows=verifiedSchedule?.teams;
  const t=canonical(team),key=String(week);
  return rows?.[t]?.weeks?.[key]||rows?.[t]?.weeks?.[Number(week)]||null;
 };
 // PFO 6.36: scoring-evidence quality is separate from numeric forecast coverage.
 // This is a conservative read-only classification; unknown categories stay
 // UNKNOWN, never synthetic 0 or point estimates from another provider.
 const ffo636RulesVersion='2026-11-05-ffl-screen-recording-verified-v4';
 const ffo636AuditStatCoverage=(stats,position)=>{
  const p=String(position||'').toUpperCase().replace(/^D\/?ST$/,'DEF');
  const observed=stats&&typeof stats==='object'?stats:{};
  const has=k=>observed[k]!==null&&observed[k]!==undefined&&
    observed[k]!==''&&Number.isFinite(Number(observed[k]));
  const missing=[];
  const base={QB:['pass_yd','pass_td','pass_int','fum_lost'],
   RB:['rush_yd','rush_td','rec','rec_yd','fum_lost'],
   WR:['rec','rec_yd','rec_td','fum_lost'],
   TE:['rec','rec_yd','rec_td','fum_lost'],
   K:['xpm','xpmiss','fgmiss'],
   DEF:['sack','int','fum_rec','def_td']};
  for(const key of base[p]||[]){
   if(Number(frozenFFLRules?.[key]||0)!==0&&!has(key))missing.push(key);
  }
  const longTds={QB:['pass_td','pass_td_40p','pass_td_50p'],
   RB:['rush_td','rush_td_40p','rush_td_50p'],
   WR:['rec_td','rec_td_40p','rec_td_50p'],
   TE:['rec_td','rec_td_40p','rec_td_50p']};
  const td=longTds[p];
  if(td&&has(td[0])&&Number(observed[td[0]])>0&&(!has(td[1])||!has(td[2])))
   missing.push('long_touchdown_distance_evidence');
  if(p==='K'){
   const bands=['fgm_0_19','fgm_20_29','fgm_30_39','fgm_40_49','fgm_50_59','fgm_60p'];
   const represented=bands.reduce((n,key)=>n+(has(key)?Number(observed[key]):0),0);
   if(!has('fgm'))missing.push('made_field_goal_count_unverified');
   else if(Number(observed.fgm)>represented+1e-6)missing.push('field_goal_distance_buckets_incomplete');
   else if(represented>Number(observed.fgm)+1e-6)missing.push('field_goal_bucket_total_conflict');
   if(!bands.every(has))missing.push('full_field_goal_distance_distribution_unverified');
  }
  if(p==='DEF'){
   const bands=['pts_allow_0','pts_allow_1_6','pts_allow_7_13',
    'pts_allow_14_20','pts_allow_21_27','pts_allow_28_34','pts_allow_35p'];
   if(!bands.some(has))missing.push('defense_points_allowed_tier_unverified');
  }
  if(!Object.keys(observed).length)missing.push('independent_stat_forecast_missing');
  return {rulesVersion:ffo636RulesVersion,partial:true,certified:false,
   scoringEvidenceComplete:false,missingEvidence:[...new Set(missing)],
   sourceCategoriesObserved:Object.keys(observed).filter(has).length};
 };
 const ffo636AuditLineup=(entries,requiredSlots)=>{
  const rows=Array.isArray(entries)?entries:[];
  const required=Number.isInteger(requiredSlots)&&requiredSlots>=0?requiredSlots:rows.length;
  let covered=0,subtotal=0,partial=0;
  const seen=new Set(),issues=[];
  for(const entry of rows){
   const id=String(entry?.id??'');
   if(!id||id==='0')continue;
   if(seen.has(id)){issues.push('duplicate_starter_identity');continue}
   seen.add(id);
   const model=entry?.projection;
   if(model?.points===null||model?.points===undefined||
     !Number.isFinite(Number(model.points)))continue;
   covered++;subtotal+=Number(model.points);
   if(model.partial!==false||model.certified!==true)partial++;
  }
  if(rows.length!==required)issues.push('lineup_slot_count_disagrees');
  if(covered!==required)issues.push('some_starter_projections_missing');
  if(partial)issues.push('one_or_more_scoring_profiles_uncertified');
  return {rulesVersion:ffo636RulesVersion,covered,required,
   subtotal:covered?Math.round((subtotal+Number.EPSILON)*100)/100:null,
   missing:Math.max(0,required-covered),partial,certified:issues.length===0,issues};
 };
 const sourceForecast=id=>{
  const index=typeof pfo50Indexed==='undefined'?null:pfo50Indexed;
  if(index!==estimateIndexRef){estimateIndexRef=index;estimateCache.clear();}
  const identity=typeof pfo52Info==='function'?pfo52Info(id):null;
  if(!identity?.name||!identity?.team||!frozenFFLRules)return null;
  const key=JSON.stringify([String(id),identity.name,identity.team,identity.position||'']);
  if(estimateCache.has(key))return estimateCache.get(key);
  const evaluate=()=>{
  if(typeof pfo50Indexed==='undefined'||!pfo50Indexed?.size||typeof pfo50Score!=='function')return null;
  const p=typeof pfo52Info==='function'?pfo52Info(id):null;
  if(!p?.name||!p?.team)return null;
  // MSF-to-Sleeper matching is already indexed and duplicate identities excluded.
  // Do NOT scan every MSF player on each market card or tap on iPhone.
  const row=typeof pfo50StatsFor==='function'?pfo50StatsFor(id):pfo50Indexed.get(typeof pfo50Key==='function'?pfo50Key(p.name,p.team):norm(p.name)+'|'+canonical(p.team));
  if(!row)return null;
  const quality=(stats,points,source)=>({
   points,source,...ffo636AuditStatCoverage(stats,p?.position)
  });
  // The original estimate uses the same independently scored MSF forecast.
  // Preserve its numeric behavior while retaining explicit evidence gaps.
  if(originalEstimate){
   const a=originalEstimate(id);
   if(a!=null&&Number.isFinite(a))
    return quality(row.forecast||row.season_totals||null,a,
     'FFO independent NFL-stat forecast under restored FFL scoring · provisional');
  }
  if(row.forecast){
   const pts=pfo50Score(row.forecast);
   if(pts!=null&&Number.isFinite(pts))return quality(row.forecast,pts,'FFO NFL-stat model · verified same-team player mapping');
  }
  const games=(row.games||[]).filter(x=>Number.isFinite(Number(x.week))).sort((a,b)=>Number(a.week)-Number(b.week));
  const scores=games.map(g=>pfo50Score(g.stats||g)).filter(v=>v!=null&&Number.isFinite(v));
  const seasonTotal=row.season_totals?pfo50Score(row.season_totals):null;
  const played=Number(row.games_played||row.season_totals?.games_played||row.season_totals?.games||scores.length||0);
  const seasonMean=seasonTotal!=null&&Number.isFinite(played)&&played>0?seasonTotal/played:scores.length?scores.reduce((a,b)=>a+b,0)/scores.length:null;
  if(seasonMean==null)return null;
  if(scores.length>=2){
   const recent=scores.slice(-3),last=recent.reduce((a,b)=>a+b,0)/recent.length;
   return quality(row.forecast||row.season_totals||null,0.65*last+0.35*seasonMean,'FFO independently reconstructed FFL points · 65% last 3 / 35% season · no unsupported injury adjustment');
  }
  if(played>=2)return quality(row.forecast||row.season_totals||null,seasonMean,'FFO independent NFL-season stats / verified games played · low-confidence average');
  return null;
  };
  const computed=evaluate();if(computed!==null)estimateCache.set(key,computed);return computed;
 };
 // A single independently scored forecast feeds Team HQ, weekly matchup, trade
 // analysis and playoff calendar. It replaces a null-only native forecast, not NFL facts.
 if(originalEstimate)pfo50Estimate=function(id){return sourceForecast(id)?.points??null;};
 if(typeof pfo49ProjectedWeek==='function'){
  const originalProjectedWeek=pfo49ProjectedWeek;
  pfo49ProjectedWeek=function(id,w){
   const p=typeof pfo52Info==='function'?pfo52Info(id):null,row=weekRow(p?.team,w);
   if(row?.bye===true)return null;
   if(row?.opponent)return sourceForecast(id)?.points??null;
   if(verifiedSchedule&&p?.team)return null;
   return originalProjectedWeek(id,w);
  };
 }
 const basePoints=typeof pfo52Points==='function'?pfo52Points:null;
 if(basePoints){
  pfo52Points=function(id,week,past=false){
   if(past)return basePoints(id,week,past);
   const info=typeof pfo52Info==='function'?pfo52Info(id):null;
   const pos=String(info?.position||'').toUpperCase(),team=canonical(info?.team);
   const row=weekRow(team,week);
   if(row?.bye===true)return {points:null,bye:true,source:'VERIFIED NFL BYE · week '+week,adjustment:null};
   if(verifiedSchedule&&team&&Object.hasOwn(verifiedSchedule.teams||{},team)&&!row&&pos!=='DEF')return {points:null,schedulePending:true,source:'No verified Week '+week+' schedule row for '+team,adjustment:null};
   if(row?.opponent){
    // Earlier 5.9.6 withholding was correct before the schedule loaded; once
    // the sourced schedule verifies a playing week, it cannot continue to hide the model.
    const v=sourceForecast(id);
    if(v)return {...v,bye:false,adjustment:null,opponent:row.opponent,
      // Even after a kicker has a numeric FFL projection, absent distance
      // categories and incomplete historical kicks remain a source gap.
      partial:true,
      source:pos==='K'?'FFO partial MSF kicker estimate · verified FG distances only · missing categories unknown':v.source,
      modelStatus:'provisional',week,certified:false};
    return {points:null,bye:false,source:'FFO independent MSF player statistics or identity unavailable for Week '+week,
      modelPending:true,opponent:row.opponent,adjustment:null};
   }
   // Never silently substitute Sleeper's previously scored player results for
   // future independent FFL projections (including kicker or D/ST).
   return {points:null,source:'Verified NFL schedule or independent MSF model unavailable for Week '+week,
     modelPending:true,adjustment:null};
  };
 }
 function redraw(){
  try{if(document.querySelector('#matchup.page.active')&&typeof pfo52Render==='function')pfo52Render();}catch(e){console.warn('FFO matchup redraw',e)}
  try{if(document.querySelector('#championship.page.active')&&typeof pfo52Championship==='function')pfo52Championship();else if(document.querySelector('#championship.page.active')&&typeof pfo49RenderPlanner==='function')pfo49RenderPlanner();}catch(e){console.warn('FFO championship redraw',e)}
  try{if(document.querySelector('#roster.page.active')&&typeof pfo52RosterPoints==='function')pfo52RosterPoints();}catch(e){console.warn('FFO team player forecast redraw',e)}
  try{if(document.querySelector('#overview.page.active')&&typeof renderBriefing==='function')renderBriefing();}catch(e){console.warn('FFO overview forecast redraw',e)}
  try{if(document.querySelector('#playerhub.page.active')&&typeof pfo49RenderPlayer==='function')pfo49RenderPlayer();}catch(e){console.warn('FFO player intelligence redraw',e)}
  try{if(document.querySelector('#market.page.active [data-pfo59-market-panel="waiver"]:not([hidden])')&&window.ffoPfo59?.openMarket)window.ffoPfo59.openMarket('waiver');}catch(e){console.warn('FFO waiver leaderboard redraw',e)}
 }
 // Normalize only known provider/team aliases. Do not synthesize
 // opponent rows, game IDs or non-bye games from anything other than source.
 const ffo622NormalizeSchedule=d=>{
  const teams={...d.teams};
  if(teams.LA&&!teams.LAR)teams.LAR=teams.LA;
  if(teams.LAR&&!teams.LA)teams.LA=teams.LAR;
  return {...d,teams};
 };
 async function loadSchedule(){
  if(verifiedSchedule||loadPending)return loadPending;
  if(typeof fetchReport!=='function')return null;
  loadPending=(async()=>{try{
   const d=await fetchReport('nfl_schedule.json');
   if(!d?.teams||Object.keys(d.teams).length<30)throw Error('NFL schedule evidence incomplete');
   // 2026 nflverse uses LA for the Rams, whereas the roster and MSF models
   // use LAR. Preserve the immutable sourced record and expose its equivalent
   // canonical roster key; do not invent opponents, games or bye weeks.
   verifiedSchedule=ffo622NormalizeSchedule(d);redraw();return verifiedSchedule;
  }catch(e){console.warn('FFO schedule unavailable; forecasts withheld for unverified byes',e);return null;}
  finally{loadPending=null;}})();
  return loadPending;
 }
 // pfo50LoadIndependent already selectively updates the active screen.
 // Do not register a second app-wide repaint on every stat response (iPhone freeze).
 // Keep legacy full-PPR market screens archived in source, not visible as FFL valuations.
 // Preserve existing manual comparison inputs and event routing; only remove irrelevant
 // pricing sections from the mobile trade report.
 if(typeof renderTradeScouting==='function'&&typeof tb48Deal==='function'){
  // The compact Trade Command owns player selection. The expanded analysis is
  // exclusively FFO FFL points / team lineup impact — not external full-PPR pricing.
  renderTradeScouting=function(){
   const host=$('trade-intel'),fold=$('trade-fold');
   if(!host||!fold?.open||!document.querySelector('#market.page.active [data-pfo59-market-panel="trade"]:not([hidden])'))return;
   const chosen=typeof tb48State==='function'?tb48State():null;
   let z=null;try{z=tb48Deal();}catch(err){console.warn('FFO trade research incomplete',err)}
   if(z){
    host.innerHTML=tb48ReportHTML(z);
   }else{
    lastTrade=null;
    host.innerHTML='<section class="pfo597-trade-report"><h3>FFO FFL trade evaluation</h3>'+
     '<p>Choose a trade partner and players in the compact lists above. Model calculations require current ownership and matched MySportsFeeds season statistics.</p>'+
     '<p class="pfo597-trade-warning">No full-PPR market value or unsupported numeric trade verdict will be substituted.</p>'+
     (chosen?.give?.length&&chosen?.take?.length?'<p>Source coverage pending. This proposal remains unsent.</p>':'')+'</section>';
   }
  };
 }
 if(typeof tb48ReportHTML==='function'){
  tb48ReportHTML=function(z){
   lastTrade=z;
   const sides=[['Dirty Birds sends',z.give],['Dirty Birds receives',z.take]];
   const week=pfo52Cur(),projections=new Map();
   const projection=id=>{
    if(projections.has(id))return projections.get(id);
    const p=typeof tb45Player==='function'?tb45Player(id):null;
    const v=typeof pfo52Points==='function'?pfo52Points(id,week):null;
    const value={p,pts:v?.points??null,source:v?.source||'NFL-derived FFL forecast unavailable'};
    projections.set(id,value);return value;
   };
   const sum=ids=>{const vals=ids.map(projection);return vals.every(v=>v.pts!=null)?vals.reduce((a,b)=>a+b.pts,0):null;};
   const out=sum(z.give),incoming=sum(z.take),difference=out!=null&&incoming!=null?incoming-out:null;
   // The previous trade evaluator can calculate depth proxies from cached
   // Sleeper/market estimates. These are not FFO-verified projections.
   // Suppress them whenever the MSF-backed FFL package itself is incomplete.
   const impactKnown=false; // Legacy cuts and depth are not reconciled with the strict Trade Analyzer.
   const outcome=difference==null?'FFL model coverage incomplete':Math.abs(difference)<0.5?'Comparable FFL projected package output':difference>0?'Dirty Birds receives higher projected FFL production':'Dirty Birds sends higher projected FFL production';
   const row=(title,ids)=>'<section class="pfo597-trade-half"><h4>'+esc(title)+'</h4>'+
    ids.map(id=>{const x=projection(id);return '<div class="pfo597-trade-person">'+(/^[0-9]{2,9}$/.test(String(id))?'<img class="pfo598-eval-photo" width="24" height="29" alt="" loading="lazy" decoding="async" src="https://sleepercdn.com/content/nfl/players/thumb/'+esc(id)+'.jpg" onerror="this.hidden=true">':'<span class="pfo598-eval-team">DEF</span>')+'<button type="button" class="pfo597-player-link" data-pfo49-id="'+esc(id)+'">'+esc(x.p?.name||id)+'</button><span>'+fmt(x.pts,2)+' <small>FFL PPG*</small></span></div>';}).join('')+'</section>';
   let h='<section class="pfo597-trade-report" aria-live="polite"><div class="pfo597-trade-title"><h3>FFL-specific trade evaluation</h3><span>'+z.give.length+' FOR '+z.take.length+'</span></div>'+
    '<p class="pfo597-rank-note">FFO independently scores NFL performance using the league’s actual custom scoring rules. No full-PPR market-value scale or outside trade price is used to grade this package.</p>'+
    '<div class="pfo597-trade-result"><b>'+esc(outcome)+'</b><span>Outgoing '+fmt(out)+' / Incoming '+fmt(incoming)+' projected FFL points per game · Net '+signed(difference)+'*</span></div>'+
    '<div class="pfo597-trade-sides">'+sides.map(x=>row(...x)).join('')+'</div>'+
    '<div class="pfo597-trade-sides"><div><h4>Dirty Birds</h4>'+
    (impactKnown?'<b>'+signed(z.ourDelta)+' starter PPG impact</b><p>Depth proxy '+signed(z.ourBenchDelta)+' PPG · source-limited estimate</p>':'<p class="pfo597-trade-impact-pending">Legacy starter impact withheld. Use the current Trade Analyzer for conditional lineup reconciliation.</p>')+'</div>'+
    '<div><h4>'+esc(typeof tb45Manager==='function'?tb45Manager(z.x.opponent):'Opposing manager')+'</h4>'+
    (impactKnown?'<b>'+signed(z.theirDelta)+' starter PPG impact</b><p>Depth proxy '+signed(z.theirBenchDelta)+' PPG · source-limited estimate</p>':'<p class="pfo597-trade-impact-pending">Legacy starter impact withheld. Use the current Trade Analyzer for conditional lineup reconciliation.</p>')+'</div></div>';
   if(z.ourCut.length||z.theirCut.length)h+='<p class="pfo597-trade-warning">Hypothetical roster cuts only: Dirty Birds '+esc(z.ourCut.map(id=>tb45Player(id).name).join(', ')||'none')+' · Opponent '+esc(z.theirCut.map(id=>tb45Player(id).name).join(', ')||'none')+'. Nothing is submitted.</p>';
   if(z.injuryFlags?.length)h+='<p class="pfo597-trade-warning">Injury flags require official verification: '+esc(z.injuryFlags.join(', '))+'</p>';
   h+='<details><summary>FFL calculation and source limitations</summary><p>*Projected Week '+week+' FFL points use the shared provisional weekly model, not future game results, guaranteed trade prices or true manager willingness. The two sides’ package totals are not equivalent to lineup improvement. Missing data is shown as unverified rather than zero. Opponent, byes, snaps, injury decisions and each team’s roster structure matter.</p><p>Roster membership is read from Sleeper only; NFL performance comes from independent data. No full-PPR valuation influences the displayed recommendation.</p></details>';
   h+='<button class="pfo597-copy-trade" type="button" data-pfo597-copy-trade>Copy FFL evaluation</button><span class="pfo597-foot">Research only · never sends a trade</span></section>';
   return h;
  };
 }
 document.addEventListener('click',event=>{
  const btn=event.target.closest('[data-pfo597-copy-trade]');
  if(!btn||!lastTrade)return;
  const z=lastTrade;
  const idToName=id=>typeof tb45Player==='function'?tb45Player(id).name:id;
  const text=['FFO · UNSENT FFL TRADE RESEARCH',
   'Give: '+z.give.map(idToName).join(' + '),
   'Receive: '+z.take.map(idToName).join(' + '),
   'Starting-lineup impact: withheld in legacy evaluator; use current Trade Analyzer for conditional reconciliation.',
   'No full-PPR market valuation. Independent NFL-stat FFL scoring model; missing projections unverified. No trade submitted.'].join('\n');
  if(navigator.clipboard?.writeText)navigator.clipboard.writeText(text).then(()=>{btn.textContent='Copied';}).catch(()=>{btn.textContent='Copy unavailable';});
 });
 // Injury Watch runs separately from statistical scouting. Show a concise,
 // provenance-aware source-health banner rather than silently carrying stale tags.
 if(typeof updateInjuryView==='function'){
  const inheritedInjuryView=updateInjuryView;
  updateInjuryView=function(){
   inheritedInjuryView();
   const host=$('injuryhealth');
   if(!host)return;
   let line=host.querySelector('.pfo598-injury-coverage');
   if(!line){line=document.createElement('p');line.className='pfo598-injury-coverage';host.append(line)}
   const now=Date.now(),stamp=x=>{
    const v=typeof x==='number'?x:Date.parse(x||'');
    if(!Number.isFinite(v))return null;
    return Math.max(0,Math.round((now-v)/60000));
   };
   const official=typeof nflVerified==='undefined'?null:nflVerified;
   const officialAge=stamp(official?.checked_at),w=Number(window.dbNflWeek||8);
   const matches=!!official&&Number(official.report_week)===w&&Number(official.report_season)===Number(window.dbNflSeason||2026);
   const fresh=matches&&officialAge!==null&&officialAge<80;
   const espnAge=typeof espnFetchedAt!=='undefined'?stamp(espnFetchedAt):null;
   const findings=[
    fresh?'NFL report: Week '+w+' verified '+officialAge+'m ago':
     'NFL Week '+w+' official verification pending'+(officialAge!==null?' (available source '+officialAge+'m old)':''),
    espnAge!==null?'ESPN injury scan: '+espnAge+'m ago':'ESPN injury scan unavailable',
    typeof liveRosterError!=='undefined'&&liveRosterError?'Roster issue: '+String(liveRosterError).slice(0,100):null,
    typeof injuryError!=='undefined'&&injuryError?'Official source: '+String(injuryError).slice(0,100):null,
    typeof espnError!=='undefined'&&espnError?'ESPN source: '+String(espnError).slice(0,100):null
   ].filter(Boolean);
   line.textContent=findings.join(' · ')+' · No match does not mean ACTIVE.';
   line.style.cssText='font-size:11px;line-height:1.5;margin:7px 0 0;color:#c3d6e5';
  };
 }

 document.addEventListener('DOMContentLoaded',()=>{void loadFFLRules();void loadSchedule();},{once:true});
 if(document.readyState!=='loading'){void loadFFLRules();void loadSchedule();}
 const nav=$('nav');
 nav?.addEventListener('click',event=>{
  const page=event.target.closest('[data-page]')?.dataset.page;
  if(page==='matchup'||page==='championship'||page==='roster')void loadSchedule();
  if(page==='availability'){
   // Show existing source state immediately instead of an indefinitely empty panel.
   const root=$('injuries');
   if(root&&!root.children.length)root.innerHTML='<tr><td colspan="3">Checking roster-specific NFL injury reports. Previous data is not medical clearance.</td></tr>';
   if(typeof updateInjuryView==='function'&&(typeof liveRosterSnapshot!=='undefined'&&liveRosterSnapshot))updateInjuryView();
   if(typeof refreshInjuryOnly==='function'&&typeof injuryBusy!=='undefined'&&!injuryBusy)void refreshInjuryOnly();
  }
 });
 window.ffoPfo597={verifiedSchedule:()=>verifiedSchedule,forecast:sourceForecast,loadSchedule,loadFFLRules,scoreFrozen:frozenScore,auditStatCoverage:ffo636AuditStatCoverage,auditLineup:ffo636AuditLineup,hasFrozenRules:()=>!!frozenFFLRules,clearEvaluation:()=>{lastTrade=null;}};
})();