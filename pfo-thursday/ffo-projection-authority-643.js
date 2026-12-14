/* PFO 6.43 weekly projection authority. Install AFTER existing 597/616 model
 * providers; preserve frozen FFL arithmetic. No new provider calls, writes,
 * statistical calibration, or claims of certified accuracy. */
(()=>{'use strict';
 const version='PFO_643_WEEKLY_AUTHORITY_V1';
 const rulesVersion='2026-11-05-ffl-screen-recording-verified-v4';
 const producer=typeof pfo52Points==='function'?pfo52Points:null;
 const currentWeek=()=>typeof pfo52Cur==='function'?Number(pfo52Cur()):Number(window.dbNflWeek||0);
 const season=()=>Number(window.dbNflSeason||2026);
 const iso=v=>typeof v==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
 let revision=0,previous=null;
 function generation(){
  const refs=[typeof pfo50Indexed==='undefined'?null:pfo50Indexed,
   window.ffoPfo597?.verifiedSchedule?.()??null,window.ffoPfo597?.hasFrozenRules?.()===true,
   window.ffoPfo616?.revision?.()??null,currentWeek(),season(),
   typeof pfo50Independent==='undefined'?null:pfo50Independent,
   typeof pfo49Players==='undefined'?null:pfo49Players,
   typeof cachedPlayerNames==='undefined'?null:cachedPlayerNames,
   typeof liveRosterSnapshot==='undefined'?null:liveRosterSnapshot,
   typeof tb45Data==='undefined'?null:tb45Data?.names];
  if(!previous||refs.some((v,i)=>v!==previous[i])){revision++;previous=refs;}
  return revision;
 }
 function get(id,week=currentWeek(),past=false){
  if(past)return null;
  const pid=String(id??''),w=Number(week),s=season();
  if(!pid||pid==='0'||!Number.isInteger(w)||w<1||w>18||s!==2026)return null;
  const player=typeof pfo52Info==='function'?pfo52Info(pid):null;
  const pos=String(player?.position||'').toUpperCase().replace(/^D\/?ST$/,'DEF');
  const ready=window.ffoPfo597?.hasFrozenRules?.()===true;
  const result=producer&&ready?producer(pid,w,false):null;
  const numeric=typeof result?.points==='number'&&Number.isFinite(result.points)&&result.bye!==true&&result.modelPending!==true&&result.schedulePending!==true;
  const batch=typeof pfo50Independent==='undefined'?null:pfo50Independent;
  const row=pos==='DEF'?window.ffoPfo616?.status?.(player?.team||pid):
   typeof pfo50StatsFor==='function'?pfo50StatsFor(pid):null;
  // A response retrieval timestamp is not an upstream stat publication date.
  const providerAsOf=iso(row?.provider_updated_at??row?.source_updated_at??null);
  const retrieval=iso(row?.checked_at??(pos==='DEF'?null:batch?.checked_at)??null);
  const envelope={...result,points:numeric?result.points:null,playerId:pid,season:s,week:w,position:pos||null,
   rulesVersion,authorityVersion:version,modelVersion:result?.model||'PFO_636_MSF_BASELINE',
   projectionGeneration:generation(),providerAsOfUtc:providerAsOf,retrievalCheckedAtUtc:retrieval,
   sourceFreshnessVerified:false,partial:true,certified:false,liveParityVerified:false,
   modelPending:result?.bye===true?false:!numeric};
  if(!result)envelope.source=ready?'Independent weekly model unavailable':'Frozen FFL scoring pending';
  return envelope;
 }
 if(producer){
  pfo52Points=get;
  if(typeof pfo49ProjectedWeek==='function')pfo49ProjectedWeek=(id,w)=>get(id,w)?.points??null;
 }
 window.ffoProjection643=Object.freeze({version,rulesVersion,get,generation});
})();
