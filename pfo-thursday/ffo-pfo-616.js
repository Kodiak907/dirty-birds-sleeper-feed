/* PFO 6.16: licensed MSF team-defense companion to the existing FFO projection
 * pipeline. Does NOT alter Trade Lab, private auth, Commissioner or Sleeper.
 * Missing independent defensive components remain partial/uncertified.
 */
(()=>{'use strict';
 const auditTitle='PFO 6.27 · kicker scoring-play and data-quality audit';
 const defense=new Map(),pending=new Map(),failures=new Map(),seen=new Map();
 let defenseRevision=0;
 const playerPending=new Map(),playerFailures=new Map(),playerSeen=new Map(),playerRecovered=new Set();
 const recoveryStatus=new Map();
 const canonical=x=>typeof gm47CanonicalTeam==='function'?gm47CanonicalTeam(x):String(x||'').toUpperCase();
 const pos=p=>typeof pfo52Pos==='function'?pfo52Pos(p):String(p?.position||'').toUpperCase().replace(/^D\/?ST$/,'DEF');
 const info=id=>typeof pfo52Info==='function'?pfo52Info(id):null;
 const roster=()=>typeof liveRosterSnapshot!=='undefined'?liveRosterSnapshot:null;
 const relevantStarters=()=>{
  const own=(roster()?.starters||[]).map(String).filter(id=>id&&id!=='0');
  let opponent=[];
  if(typeof pfo52Match==='function'&&typeof pfo52Cur==='function'&&typeof gm47Snapshot!=='undefined'){
   const m=pfo52Match(pfo52Cur()),rid=m?.theirs?.roster_id;
   const row=gm47Snapshot?.rosters?.find(x=>String(x.roster_id)===String(rid));
   if(row?.starters)opponent=row.starters.map(String).filter(id=>id&&id!=='0');
  }
  return {own,opponent,all:[...new Set([...own,...opponent])]};
 };
 const defenseIds=()=>{
  const r=roster(),ids=new Set((r?.players||[]).filter(p=>pos(p)==='DEF').map(p=>String(p.player_id)));
  for(const id of relevantStarters().all)if(pos(info(id))==='DEF')ids.add(String(id));
  if(typeof gm47Snapshot!=='undefined'){
   const my=gm47Snapshot?.rosters?.find(x=>String(x.roster_id)===String(window.dbRosterId||1));
   for(const id of my?.players||[])if(pos(info(id))==='DEF')ids.add(String(id));
  }
  return [...ids];
 };
 const status=(team)=>defense.get(team)||null;
 const score=(row)=>{
  if(!row?.forecast||row?.games_observed<2)return null;
  const pointsAllowed=Number(row?.coverage?.points_allowed_games||0);
  const defenseEvidence=Number(row?.coverage?.defensive_stat_games||0);
  // One data bucket alone is not a credible full D/ST baseline.
  if(!pointsAllowed&&!defenseEvidence)return null;
  const result=window.ffoPfo597?.scoreFrozen?.(row.forecast);
  if(typeof result?.points!=='number'||!Number.isFinite(result.points))return null;
  return {points:Math.round(result.points*100)/100,source:
   'MySportsFeeds '+(row.schema==='FFO_MSF_DEFENSE_SEASON_V1'?'team season totals':'verified team gamelogs')+
   ' · '+row.games_observed+' observed games · '+(pointsAllowed?'PA scoring bands included':'PA tiers unavailable')+
   ' · FFO frozen D/ST scoring · partial model',
   partial:true,certified:false,coverage:row.coverage,model:'PFO_616_MSF_TEAM_DEFENSE_V1'};
 };
 function renderDiagnostics(){
  const host=document.getElementById('pfo612-data-health');
  if(!host)return;
  let panel=document.getElementById('pfo617-recovery-health');
  if(!panel){
   panel=document.createElement('div');panel.id='pfo617-recovery-health';
   panel.style.cssText='font-size:12px;line-height:1.6;margin-top:12px;overflow-wrap:anywhere;white-space:pre-line';
   const button=host.querySelector('#ffo69-retry-stats');
   if(button)button.before(panel);else host.append(panel);
  }
  const {own,opponent}=relevantStarters();
  const ids=[...own,...opponent.filter(id=>!own.includes(id))];
  const lines=['PFO 6.36 · restored-video FFL scoring · projection evidence audit',auditTitle];
  if(!ids.length){panel.textContent=lines.concat('Waiting for submitted lineup...').join('\n');return}
  const wk=typeof pfo52Cur==='function'?pfo52Cur():Number(window.dbNflWeek||0);
  const ownModels=own.map(id=>({id,projection:typeof pfo52Points==='function'?pfo52Points(id,wk):null}));
  const audit=window.ffoPfo597?.auditLineup?.(ownModels,own.length);
  if(audit)lines.push('Our submitted starters: '+audit.covered+'/'+audit.required+
   ' numeric projections · '+(audit.subtotal==null?'subtotal unavailable':audit.subtotal.toFixed(2)+' FFL points')+
   ' · '+audit.partial+' provisional scoring profiles · '+audit.rulesVersion+
   ' · NOT certified final scoring');
  for(const id of ids){
   const p=info(id),team=canonical(p?.team||id),name=p?.name||id,position=pos(p);
   const projected=typeof pfo52Points==='function'?pfo52Points(id,typeof pfo52Cur==='function'?pfo52Cur():Number(window.dbNflWeek||0)):null;
   const side=own.includes(id)?'Our team':'Opponent';
   if(projected?.points!=null){
   lines.push(side+' · '+name+': '+Number(projected.points).toFixed(2)+' FFL points'+(projected.partial?' · partial MSF evidence':''));
   if(position==='DEF'){
    const c=defense.get(team)?.coverage||null;
    if(c){
     const observed=Array.isArray(c.scoring_categories)?c.scoring_categories:[];
     const unresolved=Array.isArray(c.unresolved_scoring_categories)?c.unresolved_scoring_categories:[];
     lines.push('  D/ST observed fields: '+(observed.length?observed.join(', '):'none')+' · known gaps: '+(unresolved.length?unresolved.join(', '):'none'));
     lines.push('  D/ST scoring evidence: '+Number(c.points_allowed_games||0)+' points-allowed games · PA tier otherwise unknown · partial/uncertified (three-and-outs award 0 FFL points)');
    }
   }
   continue;
  }
   let reason=position==='DEF'?(pending.has(team)?'fetching_team_defense':failures.get(team)||(!defense.has(team)?'awaiting_team_defense':'no_verified_scoring_categories_or_week_schedule')):
    (playerPending.has(id)?(position==='K'?'checking_kicker_boxscores':'fetching_player_logs'):playerFailures.get(id)||recoveryStatus.get(id)||projected?.source||'awaiting_verified_stats');
   lines.push(side+' · '+name+': unavailable · '+reason);
  }
  panel.textContent=lines.join('\n');
  // Explicit user-triggered evidence check. Do not spend provider requests on
  // every refresh, and do not treat published plays as certified D/ST scoring.
  let tools=document.getElementById('pfo629-dst-source-audit');
  if(!tools){
   tools=document.createElement('div');
   tools.id='pfo629-dst-source-audit';
   tools.style.cssText='font-size:12px;line-height:1.5;margin:8px 0 12px;overflow-wrap:anywhere';
   host.appendChild(tools);
  }
  const teams=[...new Set(defenseIds().map(id=>canonical(info(id)?.team||id))
   .filter(t=>/^[A-Z]{2,3}$/.test(t)))].slice(0,4);
  const before=tools.dataset.teams||'';
  if(before!==teams.join(',')||!tools.querySelector('button')){
   tools.replaceChildren();
   tools.dataset.teams=teams.join(',');
   if(teams.length){
    const label=document.createElement('div');
    label.textContent='PFO 6.34 · D/ST candidate attribution review (read-only; no score changes)';
    tools.appendChild(label);
   }
   for(const team of teams){
    const button=document.createElement('button');
    button.type='button';button.textContent='Check '+team+' D/ST evidence';
    button.style.cssText='font-size:12px;padding:7px 10px;margin:5px 6px 3px 0;cursor:pointer';
    const result=document.createElement('div');
    result.style.cssText='margin:2px 0 8px;white-space:pre-line';
    button.addEventListener('click',async()=>{
     button.disabled=true;result.textContent='Checking protected MSF source for '+team+'...';
     const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),14000);
     try{
      const response=await fetch('/api/ffo/stats/defense-source-audit?team='+encodeURIComponent(team),
       {cache:'no-store',signal:controller.signal});
      if(!response.ok)throw Error('Protected source audit HTTP '+response.status);
      const data=await response.json();
      if(!data.available){
       result.textContent=team+' · '+String(data.error||'source unavailable').slice(0,90)+
        ' · scoring remains partial';
      }else{
       const c=data.observed_fields||{},missing=Array.isArray(data.missing_evidence)?data.missing_evidence:[];
       const diag=data.sequence_diagnostics||{};
       const rawDrives=data.drive_value_diagnostics||{};
       const three=data.three_and_out_evidence||{};
       const observedThree=three.observed_fields||{};
       const attribution=data.defense_candidate_attribution||{};
       const byDefense=attribution.defense_review_by_team||{};
       const teamCandidateLines=Object.entries(byDefense).filter(([id])=>/^[A-Z]{2,3}$/.test(id))
        .map(([id,row])=>id+' defense '+Number(row?.review_candidates||0)+' candidates (unverified)');
       const valueSummary=(name)=>{
        const v=rawDrives[name]||{};
        return name+' present '+Number(v.present||0)+'/'+Number(v.records||0)+
         ', null '+Number(v.null||0)+', zero '+Number(v.zero||0)+
         ', positive '+Number(v.positive_integer||0)+
         ', blank '+Number(v.blank||0)+', invalid '+
         (Number(v.non_numeric||0)+Number(v.object||0)+Number(v.boolean||0)+
          Number(v.fractional||0)+Number(v.negative_integer||0)+Number(v.above_supported_range||0));
       };
       const asCount=n=>Number.isFinite(Number(n))&&n!==null?String(Number(n)):'unverified';
       result.textContent=team+' · completed game '+String(data.game_id||'unverified')+'\n'+
        'MSF plays '+asCount(c.plays)+' · possession '+asCount(c.possession_team)+
        ' · downs '+asCount(c.down)+' · drive-labeled plays '+asCount(c.drive_id)+'\n'+
        'Play order '+String(diag.time_order||'unverified')+
        ' · timestamped '+asCount(diag.timestamped_plays)+' · possession switches '+
        asCount(diag.observed_possession_transitions)+'\n'+
        'Native overall drive nums '+asCount(c.overall_drive_num)+
        ' · team drive nums '+asCount(c.team_drive_num)+'\n'+
        'Drive values: '+valueSummary('overallDriveNum')+'\n'+
        '             '+valueSummary('teamDriveNum')+'\n'+ 
        'Numbered drive groups '+asCount(diag.native_numbered_drive_groups)+
        ' · coherent '+asCount(diag.native_numbered_drive_groups_coherent)+
        ' · conflicts '+asCount(diag.native_drive_group_conflicts)+'\n'+
        'Native punt-drive review candidates '+asCount(diag.native_punt_drive_review_candidates)+
        ' (NOT verified three-and-outs)\n'+
        'Potential short punt sequences '+asCount(diag.short_punt_sequence_candidates)+
        ' (review only; NOT verified three-and-outs)\n'+
        'Three-snap + punt REVIEW candidates '+asCount(three.strict_three_snap_punt_review_candidates)+
        ' · punt segments '+asCount(three.punt_ending_segments_for_review)+'\n'+
        'MSF classified offensive snaps '+asCount(observedThree.classified_offensive_snap)+
        ' · punts '+asCount(observedThree.classified_punt)+
        ' · down-and-distance '+asCount(observedThree.with_yards_remaining)+'\n'+
        'Provisional defensive attribution: '+(teamCandidateLines.join('; ')||'unavailable')+'\n'+
        'D/ST points NOT certified · no score changes';
       const detail=document.createElement('details');
       detail.style.cssText='margin-top:7px;padding:6px 0;border-top:1px solid currentColor';
       const summary=document.createElement('summary');
       summary.textContent='Source fields and unresolved evidence';
       detail.appendChild(summary);
       const fields=Array.isArray(diag.play_status_fields)?diag.play_status_fields:[];
       const top=Array.isArray(diag.play_fields)?diag.play_fields:[];
       const info=document.createElement('div');
       info.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;padding:5px 0';
       info.textContent='Play fields: '+(top.length?top.join(', '):'none verified')+
        '\nPlay-status fields: '+(fields.length?fields.join(', '):'none verified')+
        '\nMissing evidence: '+(missing.length?missing.join(', '):'none reported')+
        '\nDistinct numbered drives: '+asCount(c.distinct_drive_ids)+
        '\nDrive value classifications: '+valueSummary('overallDriveNum')+
        '\n'+valueSummary('teamDriveNum')+
        '\nDistinct supported counter values: overall '+asCount(rawDrives.overallDriveNum?.distinct_supported_values)+
        ', team '+asCount(rawDrives.teamDriveNum?.distinct_supported_values)+
        '\nZero counter values are NOT certified as drive identifiers.'+
        '\nNative drive coverage: overallDriveNum '+asCount(c.overall_drive_num)+
        ', teamDriveNum '+asCount(c.team_drive_num)+
        '\nNative play IDs: '+asCount(c.provider_id)+
        ' · per-play score snapshots: '+asCount(c.score_snapshots)+
        '\nThree-and-out review exclusions: '+Object.entries(three.excluded_punt_segment_reasons||{}).map(([key,n])=>key+' '+asCount(n)).join('; ')+
        '\nObserved play-type fields: pass '+asCount(observedThree.with_structured_pass)+
        ', rush '+asCount(observedThree.with_structured_rush)+
        ', sack '+asCount(observedThree.with_structured_sack)+
        ', punt '+asCount(observedThree.with_structured_punt)+
        ', penalty '+asCount(observedThree.with_structured_penalty)+
        '\nCandidate attribution exclusions: '+Object.entries(attribution.breakdown||{}).map(([key,n])=>key+' '+asCount(n)).join('; ')+
        '\nTeam attribution remains uncertified; no fantasy points were awarded.'+
        '\nVerified three-and-outs: unavailable (NOT zero)'+
        '\nSequence candidates are read-only, never credited as fantasy scoring.';
       detail.appendChild(info);
       result.appendChild(detail);
      }
     }catch{result.textContent=team+' · protected MSF source check unavailable; D/ST remains partial'}
     finally{clearTimeout(timer);button.disabled=false}
    });
    tools.appendChild(button);tools.appendChild(result);
   }
  }
 }
 function redraw(){
  try{renderDiagnostics()}catch{}
  try{window.ffoPfo611?.coverage?.()}catch{}
  try{if(document.querySelector('#roster.page.active'))pfo52RosterPoints?.()}catch{}
  try{if(document.querySelector('#matchup.page.active'))pfo52Render?.()}catch{}
  try{if(document.querySelector('#overview.page.active')){renderBriefing?.();pfo50RenderHomeKPIs?.()}}catch{}
  try{if(document.querySelector('#market.page.active'))window.ffoPfo59?.refreshCurrent?.()}catch{}
  try{if(document.querySelector('#championship.page.active'))pfo49RenderPlanner?.()}catch{}
  window.ffoStartSit63?.refresh?.();
 }
 async function load(team,force=false){
  team=canonical(team);
  if(!team||!/^[A-Z]{2,3}$/.test(team))return null;
  if(pending.has(team))return pending.get(team);
  if(!force&&defense.has(team)&&Date.now()-(seen.get(team)||0)<10*60*1000)return defense.get(team);
  if(!force&&failures.has(team)&&Date.now()-(seen.get(team)||0)<90*1000)return null;
  const job=(async()=>{
   try{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),14000);
    let response;
    try{response=await fetch('/api/ffo/stats/defense?team='+encodeURIComponent(team),
     {cache:'no-store',signal:controller.signal});}finally{clearTimeout(timer)}
    if(!response.ok)throw Error('Protected team defense HTTP '+response.status);
    const data=await response.json();
    if(data.source!=='MySportsFeeds'||data.team!==team||data.available===false||!data.forecast){
     const shape=String(data.schema_audit||'').replace(/[^A-Za-z0-9_,()]/g,'').slice(0,230);
     throw Error(String(data.error||'independent_team_defense_unavailable')+
      (shape?' · supported_team_feed_shape: '+shape:''));
    }
    if(!Number.isInteger(data.games_observed)||data.games_observed<2)
     throw Error('insufficient_finished_team_games');
    defense.set(team,data);defenseRevision++;failures.delete(team);seen.set(team,Date.now());redraw();return data;
   }catch(error){defenseRevision++;failures.set(team,String(error?.message||error));seen.set(team,Date.now());redraw();return null}
   finally{pending.delete(team)}
  })();
  pending.set(team,job);return job;
 }
 // For a starter with missing scoring categories, query only that player's
 // licensed game logs. Never substitute Sleeper scoring history/forecasts.
 const samePlayer=(a,b)=>String(a||'').toLowerCase().normalize('NFKD')
  .replace(/[\u0300-\u036f]/g,'').replace(/\b(jr|sr|ii|iii|iv)\b\.?/gi,'').replace(/[^a-z]/g,'')===
  String(b||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
  .replace(/\b(jr|sr|ii|iii|iv)\b\.?/gi,'').replace(/[^a-z]/g,'');
 // Bind a recovery response to the requested identity, not merely the name.
 function recoveryIdentity(p){
  if(!p?.name||!p?.team||!pos(p))return null;
  return JSON.stringify([p.name,canonical(p.team),pos(p)]);
 }
 function recoveryBlocked(p){
  if(!p||typeof pfo50Key!=='function')return true;
  const key=pfo50Key(p.name,p.team);
  const stem=typeof pfo50IdentityStem==='function'?pfo50IdentityStem(p.name,p.team,p.position):null;
  return (typeof pfo50AmbiguousKeys!=='undefined'&&pfo50AmbiguousKeys.has(key))||
   (typeof pfo50AmbiguousStems!=='undefined'&&pfo50AmbiguousStems.has(stem));
 }
 const recoveryProviderId=v=>v!=null&&/^[0-9]{1,12}$/.test(String(v))?String(v):null;
 function verifiedRecoveryResponse(data,p,requestedMsfId){
  const actualId=recoveryProviderId(data?.msf_id);
  return data?.source==='MySportsFeeds'&&data.available!==false&&
   canonical(data.team)===canonical(p.team)&&samePlayer(p.name,data.name)&&
   pos(p)===pos(data)&&!!actualId&&(!requestedMsfId||actualId===requestedMsfId)&&
   !!data.forecast&&Number.isInteger(data.games_observed)&&data.games_observed>=2;
 }
 async function recoverPlayer(id){
  id=String(id);
  if(playerPending.has(id))return playerPending.get(id);
  // A missing season feed must not prevent separately verified player-log recovery.
  if(window.ffoPfo597?.hasFrozenRules?.()!==true)return null;
  if(playerRecovered.has(id))return null;
  if(Date.now()-(playerSeen.get(id)||0)<90000)return null;
  const p=info(id),team=canonical(p?.team);
  if(!p?.name||!team||pos(p)==='DEF'||!/^[A-Za-z .'-]{3,70}$/.test(p.name))return null;
  const requestedIdentity=recoveryIdentity(p);
  if(!requestedIdentity||recoveryBlocked(p)){recoveryStatus.set(id,'ambiguous_player_identity');return null;}
  const row=typeof pfo50StatsFor==='function'?pfo50StatsFor(id):null;
  const scored=window.ffoPfo597?.scoreFrozen?.(row?.forecast);
  if(scored?.points!=null&&Number.isFinite(Number(scored.points)))return null;
  playerSeen.set(id,Date.now());recoveryStatus.set(id,pos(p)==='K'?'checking_verified_kicker_boxscores':'checking_licensed_player_gamelogs');
  const job=(async()=>{
   try{
    const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),32000);
    let response;
    const msfId=recoveryProviderId(row?.msf_id)||'';
    try{response=await fetch('/api/ffo/stats/player-coverage?team='+encodeURIComponent(team)+
     '&name='+encodeURIComponent(p.name)+(msfId?'&msf_id='+encodeURIComponent(msfId):'')+
     '&position='+encodeURIComponent(pos(p))+
     '&week='+encodeURIComponent(typeof pfo52Cur==='function'?pfo52Cur():Number(window.dbNflWeek||0)),
     {cache:'no-store',signal:ctl.signal});}
    finally{clearTimeout(timer)}
    if(!response.ok)throw Error('MSF player game coverage HTTP '+response.status);
    const data=await response.json();
    if(!verifiedRecoveryResponse(data,p,msfId))
     throw Error(String(data.error||'verified_player_gamelogs_unavailable')+
      (pos(p)==='K'&&data.schema_audit?
       ' · verified_kicker_field_paths: '+String(data.schema_audit).replace(/[^A-Za-z0-9_,.]/g,'').slice(0,240):''));
    const current=info(id);
    if(recoveryIdentity(current)!==requestedIdentity||recoveryBlocked(current))throw Error('player_identity_changed_during_recovery');
    const currentRow=typeof pfo50StatsFor==='function'?pfo50StatsFor(id):null;
    const currentMsfId=recoveryProviderId(currentRow?.msf_id);
    if(currentMsfId&&currentMsfId!==recoveryProviderId(data.msf_id))throw Error('provider_player_id_conflict');
    if(currentRow!==row&&window.ffoPfo597?.scoreFrozen?.(currentRow?.forecast)?.points!=null){
     recoveryStatus.set(id,'newer_source_forecast_preserved');return currentRow;
    }
    // Guard against partial game logs that contain no scorable FFL fields.
    const score=window.ffoPfo597?.scoreFrozen?.(data.forecast);
    if(score?.points==null||!Number.isFinite(Number(score.points)))
     throw Error('player_game_logs_do_not_cover_FFL_scoring_fields');
    if(typeof pfo50Indexed==='undefined'||typeof pfo50Key!=='function')throw Error('model_index_unavailable');
    const copy=new Map(pfo50Indexed),key=pfo50Key(p.name,team);
    copy.set(key,{...data,name:p.name,team,source_type:'licensed_primary',
     coverage:'verified_player_game_logs_partial'});
    pfo50Indexed=copy; // bust 5.9.7 forecast cache by reference
    playerRecovered.add(id);playerFailures.delete(id);recoveryStatus.set(id,'recovered_from_verified_game_logs');redraw();return data;
   }catch(error){
    const reason=String(error?.message||error);
    playerFailures.set(id,reason);recoveryStatus.set(id,reason);redraw();return null;
   }
   finally{playerPending.delete(id)}
  })();
  playerPending.set(id,job);return job;
 }
 function recoverUnmodeled(){
  const ids=relevantStarters().all.filter(id=>pos(info(id))!=='DEF');
  if(!ids.length||window.ffoPfo597?.hasFrozenRules?.()!==true)return;
  // Bound requests: only both submitted matchup lineups, prioritizing our side.
  // Up to four new targeted lookups per refresh; no league-wide scraping.
  let requested=0;
  for(const id of ids){
   if(requested>=4)break;
   const row=typeof pfo50StatsFor==='function'?pfo50StatsFor(id):null;
   if(playerRecovered.has(id)&&row?.coverage!=='verified_player_game_logs_partial')playerRecovered.delete(id);
   if(row?.forecast&&window.ffoPfo597?.scoreFrozen?.(row.forecast)?.points!=null)continue;
   if(playerPending.has(id)||playerRecovered.has(id)||recoveryBlocked(info(id))||Date.now()-(playerSeen.get(id)||0)<90000)continue;
   requested++;void recoverPlayer(id);
  }
 }

 let boot=false,refreshTimer=null;
 function refresh(){
  for(const id of defenseIds()){const p=info(id),team=canonical(p?.team||id);
   if(team)void load(team);
  }
  recoverUnmodeled();renderDiagnostics();
 }
 const base=typeof pfo52Points==='function'?pfo52Points:null;
 if(base){
  pfo52Points=function(id,week,past=false){
   if(past)return base(id,week,past);
   const player=info(id),position=pos(player);
   if(position!=='DEF')return base(id,week,past);
   const prior=base(id,week,past);
   if(prior?.bye)return prior;
   const team=canonical(player?.team||id),row=status(team);
   // A documented BYE must always override projections.
   const schedule=window.ffoPfo597?.verifiedSchedule?.();
   const weekRow=schedule?.teams?.[team]?.weeks?.[String(week)];
   if(weekRow?.bye===true)return prior;
   if(schedule?.teams?.[team]&&weekRow?.opponent){
    const projected=score(row);
    if(projected)return {...projected,bye:false,week:Number(week),opponent:weekRow.opponent};
   }
   // Never fall back to the old Sleeper-history-based D/ST estimate.
   if(!row&&team&&!pending.has(team))void load(team);
   return {points:null,source:failures.get(team)||
     (row?'MSF D/ST gamelogs insufficient for safe FFL model':
     'Loading independent MSF team defense game logs'),
     modelPending:true,adjustment:null};
  };
 }
 function init(){
  if(boot)return;boot=true;
  const badge=document.querySelector('.buildtag');
  if(badge)badge.textContent=auditTitle.split(' · ')[0]+' · PRIVATE PREVIEW';
  refresh();
  if(typeof pfo50LoadIndependent==='function'){
   const previous=pfo50LoadIndependent;
   pfo50LoadIndependent=function(){
    const output=previous.apply(this,arguments);
    Promise.resolve(output).then(()=>setTimeout(refresh,120)).catch(()=>{});
    return output;
   };
  }
  void window.ffoPfo597?.loadFFLRules?.().then(()=>setTimeout(refresh,100)).catch(()=>{});
  // Roster often arrives after DOMContentLoaded; retry only a few times.
  let retries=0;refreshTimer=setInterval(()=>{
   retries++;refresh();
   if(retries>=20){clearInterval(refreshTimer);refreshTimer=null}
  },1600);
  document.querySelectorAll('nav button[data-page]').forEach(btn=>btn.addEventListener('click',()=>{
   if(['roster','matchup','overview','market','championship'].includes(btn.dataset.page))
    setTimeout(refresh,80);
  }));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
  document.getElementById('ffo69-retry-stats')?.addEventListener('click',()=>setTimeout(refresh,200));
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
 window.ffoPfo616={refresh,load,revision:()=>defenseRevision,status:team=>defense.get(canonical(team))||null,
  diagnostics:()=>({teams:[...defense.keys()],pending:[...pending.keys()],failures:[...failures],recovery_status:[...recoveryStatus],
   players_recovered:[...playerRecovered],players_pending:[...playerPending.keys()],player_failures:[...playerFailures],
   source:'licensed MSF, never Sleeper projections'})};
})();