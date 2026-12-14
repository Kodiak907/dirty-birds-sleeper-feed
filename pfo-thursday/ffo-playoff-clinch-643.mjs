/**
 * PFO 6.43 — mathematically conservative Sleeper playoff clinch engine.
 * Read-only standings / league settings / regular-season fixture PAIRS.
 * NEVER uses Sleeper fantasy player projections, score forecasts or finals as
 * MSF FFL scoring truth. No Commissioner writes and no FFOI integration.
 *
 * Guarantee = our playoff spot is safe even if ALL equal-record standings
 * tiebreakers go against us, over EVERY feasible future matchup outcome.
 * Exact search (up to five unscored weeks) uses half-win units and
 * bipartite game allocation to include future tied matchups. Earlier
 * seasons use a weaker safe-only bound.
 */
export const CLINCH_SCHEMA_643='PFO_FFL_PLAYOFF_CLINCH_V1';
const int=x=>Number.isInteger(x)&&x>=0;
const ident=x=>String(x??'').trim();
const failure=(reason)=>({schema:CLINCH_SCHEMA_643,status:'unverified',
  reason,certified:false,proofType:null,requiredAdditionalWins:null,
  nextWinGuarantees:false,remainingGames:null,source:'Sleeper_read_only_standings_and_fixtures',
  probabilityUsed:false,ffoiIntegrated:false,commissionerChanges:false});
const choose=(items,k,visit)=>{
 const chosen=[];
 function walk(start){if(chosen.length===k)return visit(chosen.slice())===true;
  const need=k-chosen.length;
  for(let i=start;i<=items.length-need;i++){
   chosen.push(items[i]);
   if(walk(i+1))return true;
   chosen.pop();
  }return false;
 }
 return walk(0);
};
const popcount=x=>{let n=0;for(;x;x&=x-1)n++;return n;};
const correctNum=x=>typeof x==='number'&&Number.isFinite(x)?x:null;
/** Can P competitors ALL finish with >= the target wins if each remaining
 * non-target matchup distributes two half-win units (win or tie)?
 * Selected-vs-outsider can give the selected team both units;
 * selected-vs-selected can split 2-0, 1-1 or 0-2. This integral
 * bipartite matching over TWO slots per game includes tied outcomes.
 */
function feasibleThreatSubset(ids,fixedWins,freeGames,threshold){
 const selected=new Set(ids),requirements=[],internal=[];
 const available=new Map(ids.map(id=>[id,fixedWins.get(id)]));
 for(const g of freeGames){
  const a=selected.has(g.a),b=selected.has(g.b);
  if(a&&b)internal.push(g);
  else if(a)available.set(g.a,available.get(g.a)+2);
  else if(b)available.set(g.b,available.get(g.b)+2);
 }
 for(const id of ids){
  const need=Math.max(0,threshold-available.get(id));
  if(need>internal.filter(g=>g.a===id||g.b===id).length)return false;
  for(let i=0;i<need;i++)requirements.push(id);
 }
 const slots=internal.flatMap(g=>[g,g]);
 if(requirements.length>slots.length)return false;
 // Each remaining game contributes TWO half-win units: a 1-1 split
 // is a tie, and a 2-0 split is a win. This permits simultaneous
 // threats that a binary-only winner solver would miss.
 const assigned=new Int32Array(slots.length).fill(-1);
 function augment(slot,seen){
  const id=requirements[slot];
  for(let j=0;j<slots.length;j++){
   if(seen[j]||(slots[j].a!==id&&slots[j].b!==id))continue;
   seen[j]=1;
   if(assigned[j]===-1||augment(assigned[j],seen)){
    assigned[j]=slot;return true;
   }
  }return false;
 }
 for(let slot=0;slot<requirements.length;slot++){
  if(!augment(slot,new Uint8Array(slots.length)))return false;
 }
 return true;
}
function potentialMiss(rows,games,playoffTeams,targetId,winMask,targetGames){
 const current=new Map(rows.map(x=>[x.id,x.wins*2+x.ties]));
 const targetSet=new Map(targetGames.map((g,i)=>[g.week,(winMask>>i)&1]));
 const other=[];
 for(const g of games){
  const targetGame=g.a===targetId||g.b===targetId;
  if(targetGame){
   const won=targetSet.get(g.week)===1;
   const enemy=g.a===targetId?g.b:g.a;
   current.set(won?targetId:enemy,current.get(won?targetId:enemy)+2);
  }else other.push(g);
 }
 const mark=current.get(targetId);
 const rivals=rows.map(x=>x.id).filter(x=>x!==targetId);
 // Equal record is deliberately considered an adverse PF/PA result.
 const candidates=rivals.filter(id=>{
  const count=other.filter(g=>g.a===id||g.b===id).length;
  return current.get(id)+count*2>=mark;
 });
 if(candidates.length<playoffTeams)return null;
 let witness=null;
 choose(candidates,playoffTeams,ids=>{
  if(!feasibleThreatSubset(ids,current,other,mark))return false;
  witness=ids;return true;
 });
 return witness;
}
function pessimisticBound(rows,games,playoffTeams,target,k){
 const mark=target.wins*2+target.ties+k*2;
 return rows.filter(x=>x.id!==target.id)
  .filter(x=>x.wins*2+x.ties+2*games.filter(g=>g.a===x.id||g.b===x.id).length>=mark).length<playoffTeams;
}
function finishedRank(rows,target,slots){
 if(rows.some(r=>correctNum(r.pf)===null||correctNum(r.pa)===null))
  return {status:'unverified',reason:'final_record_tiebreak_totals_unverified'};
 const sorted=[...rows].sort((a,b)=>(2*b.wins+b.ties)-(2*a.wins+a.ties)||b.pf-a.pf||b.pa-a.pa);
 const cutoff=sorted[slots-1],neighbor=sorted[slots];
 if(neighbor&&2*cutoff.wins+cutoff.ties===2*neighbor.wins+neighbor.ties&&
  cutoff.pf===neighbor.pf&&cutoff.pa===neighbor.pa)
  return {status:'unverified',reason:'unresolved_final_coin_toss_or_manual_seeding'};
 return {status:sorted.slice(0,slots).some(t=>t.id===target.id)?'clinched':'eliminated',
  reason:'regular_season_complete_official_default_record_pf_pa'};
}
/** input: current fresh Sleeper league object, exact /rosters and
 * all week matchups AFTER settings.last_scored_leg through playoff_week_start-1.
 */
export function evaluateSleeperClinch643({league,rosters,matchupsByWeek,
 teamId,asOfUtc=null}={}){
 const settings=league?.settings||{};
 const slots=settings.playoff_teams,end=settings.playoff_week_start;
 const completed=settings.last_scored_leg??null;
 const count=settings.num_teams;
 if(!int(slots)||slots<2||!int(count)||count<4||slots>=count||
  !int(end)||end<2||end>19||!int(completed)||completed>end-1)
  return failure('league_playoff_settings_or_scored_week_unverified');
 if(settings.league_average_match!==0||
  settings.playoff_seed_type!==0||settings.playoff_type!==0||
  Number(settings.divisions||0)>0||
  Array.isArray(league?.metadata?.divisions)&&league.metadata.divisions.length>0)
  return failure('custom_seeding_divisions_or_league_median_requires_separate_rules');
 if(!Array.isArray(rosters)||rosters.length!==count||!matchupsByWeek||
  typeof matchupsByWeek!=='object'||!ident(teamId))
  return failure('complete_current_roster_and_fixture_inputs_required');
 if(asOfUtc!==null&&(!Number.isFinite(Date.parse(asOfUtc))||
  Date.parse(asOfUtc)>Date.now()+5*60_000))
  return failure('standings_source_timestamp_invalid');
 const rows=[],ids=new Set();
 for(const r of rosters){
  const id=ident(r?.roster_id),s=r?.settings||{};
  if(!id||ids.has(id)||!int(s.wins)||!int(s.losses)||!int(s.ties)||
   s.wins+s.losses+s.ties!==completed||
   (r?.division!==undefined&&r.division!==null&&r.division!==0))
   return failure('official_wins_losses_ties_or_division_not_consistent_with_scored_week');
  ids.add(id);rows.push({id,wins:s.wins,losses:s.losses,ties:s.ties,pf:
   correctNum(s.fpts)!==null?Number(s.fpts)+(Number(s.fpts_decimal)||0)/100:null,
   pa:correctNum(s.fpts_against)!==null?
    Number(s.fpts_against)+(Number(s.fpts_against_decimal)||0)/100:null});
 }
 const targetId=ident(teamId),team=rows.find(r=>r.id===targetId);
 if(!team)return failure('requested_team_not_in_authorized_league');
 const games=[],remaining=end-1-completed;
 for(let week=completed+1;week<end;week++){
  const source=matchupsByWeek[String(week)]??matchupsByWeek[week];
  if(!Array.isArray(source)||source.length!==count)
   return failure('missing_or_partial_remaining_sleeper_matchups_week_'+week);
  const map=new Map(),seen=new Set();
  for(const entry of source){
   const id=ident(entry?.roster_id),mid=ident(entry?.matchup_id);
   if(!ids.has(id)||seen.has(id)||!mid||!entry)
    return failure('ambiguous_or_duplicate_fixture_week_'+week);
   seen.add(id);
   const set=map.get(mid)||[];set.push(id);map.set(mid,set);
  }
  if(seen.size!==count||map.size!==count/2)
   return failure('incomplete_schedule_round_week_'+week);
  for(const pair of map.values()){
   if(pair.length!==2||pair[0]===pair[1])
    return failure('non_head_to_head_fixture_week_'+week);
   games.push({week,a:pair[0],b:pair[1]});
  }
 }
 const targetGames=games.filter(g=>g.a===targetId||g.b===targetId)
  .sort((a,b)=>a.week-b.week);
 if(targetGames.length!==remaining)
  return failure('target_remaining_matchup_count_not_reconciled');
 const common={schema:CLINCH_SCHEMA_643,asOfUtc,teamId:targetId,
  currentWins:team.wins,currentLosses:team.losses,currentTies:team.ties,
  playoffTeams:slots,leagueTeams:count,regularSeasonEndWeek:end-1,
  lastScoredWeek:completed,remainingGames:remaining,
  source:'Sleeper_read_only_standings_and_fixtures',probabilityUsed:false,
  fantasyProjectionUsed:false,conservativeTiebreaks:true,
  commissionerChanges:false,ffoiIntegrated:false,
  nextOpponent:targetGames[0]?(targetGames[0].a===targetId?
   targetGames[0].b:targetGames[0].a):null,
  nextWeek:targetGames[0]?.week??null};
 // A team is eliminated without any tiebreak ambiguity if six or more
 // OTHER managers have ALREADY won more games than we could possibly win out.
 // Their past wins cannot be undone by any remaining schedule outcome.
 const absoluteMax=team.wins*2+team.ties+2*remaining;
 const lockedAbove=rows.filter(x=>x.id!==targetId&&2*x.wins+x.ties>absoluteMax);
 if(remaining&&lockedAbove.length>=slots)return {...common,
  status:'eliminated',certified:true,
  proofType:'opponent_current_wins_exceed_target_win_out_ceiling',
  requiredAdditionalWins:null,nextWinGuarantees:false,
  reason:'more_than_playoff_slots_have_unreachable_existing_records',
  mathematicallyAhead:lockedAbove.map(x=>x.id)};
 if(!remaining){
  const outcome=finishedRank(rows,team,slots);
  return {...common,...outcome,certified:outcome.status!=='unverified',
   proofType:'final_default_standings_wins_pf_pa',
   requiredAdditionalWins:outcome.status==='clinched'?0:null,
   nextWinGuarantees:false};
 }
 if(remaining>5){
  let sufficient=null;
  for(let k=0;k<=remaining;k++)if(pessimisticBound(rows,games,slots,team,k)){
   sufficient=k;break;
  }
  return {...common,status:sufficient===0?'clinched':
    sufficient===1?'win_and_in':'conditional',
   certified:sufficient===0||sufficient===1,
   proofType:'individual_maximum_wins_conservative_bound',
   requiredAdditionalWins:sufficient,
   nextWinGuarantees:sufficient===1,
   reason:sufficient===null?'early_season_scenarios_unresolved':
    'conservative_upper_bound_guarantee_only'};
 }
 const cache=new Map();
 const miss=mask=>{
  if(!cache.has(mask))cache.set(mask,potentialMiss(rows,games,slots,targetId,mask,targetGames));
  return cache.get(mask);
 };
 const all=(1<<remaining)-1;
 let minWins=null,exampleThreats=null;
 for(let k=0;k<=remaining;k++){
  let safe=true;
  for(let mask=0;mask<=all;mask++){
   if(popcount(mask)!==k)continue;
   const threat=miss(mask);
   if(threat){safe=false;exampleThreats=threat;break;}
  }
  if(safe){minWins=k;break;}
 }
 const nextWinGuarantees=remaining>0&&!miss(1);
 const individualWins=targetGames.map((g,i)=>({
  week:g.week,opponent:g.a===targetId?g.b:g.a,
  winOnlyThatGameGuarantees:!miss(1<<i)
 }));
 const status=minWins===0?'clinched':minWins===1?'win_and_in':
  minWins!==null?'wins_required':'help_required';
 return {...common,status,certified:status==='clinched'||status==='win_and_in',
  proofType:'exact_head_to_head_possible_outcomes_adverse_record_tiebreak',
  requiredAdditionalWins:minWins,nextWinGuarantees,
  individualWins,possibleThreats:exampleThreats??[],
  reason:minWins===null?'winning_out_not_a_worst_case_mathematical_guarantee':
   'worst_case_mathematically_proven_for_all_remaining_matchups'};
}
