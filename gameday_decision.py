#!/usr/bin/env python3
"""Phase VII read-only gameday decision board.

Hard excludes only explicit Sleeper Out/IR/PUP/Suspended and fantasy reserve.
This is *not* a verified official NFL inactive importer. All others unverified.
"""
import json,datetime as dt
from pathlib import Path
from lineup_impact import build_lineup
from availability_reconciliation import reconcile
D=Path(__file__).resolve().parent/"data"
def read(n):return json.loads((D/n).read_text(encoding="utf-8"))
def main():
 snap=read("latest.json");names=read("player_names.json")
 metadata=read("player_metadata.json")
 projections=read("ros_projections.json")["players"]
 availability=read("AVAILABILITY_INTELLIGENCE.json")
 official_actions=read("VERIFIED_NFL_ROSTER_ACTIONS.json") if (D/"VERIFIED_NFL_ROSTER_ACTIONS.json").exists() else {"actions":[]}
 evidence_path=D/"GAME_INACTIVES_EVIDENCE.json"
 evidence=json.loads(evidence_path.read_text()) if evidence_path.exists() else {"explicit_inactives":{},"status":"unavailable"}
 reported=(evidence.get("explicit_inactives") or {}) if int(evidence.get("week") or -1)==int(snap["nfl_state"]["week"]) else {}
 official_path=D/"OFFICIAL_INACTIVE_VERIFICATION.json"
 official=json.loads(official_path.read_text()) if official_path.exists() else {"confirmed_official_inactives":{},"status":"unavailable"}
 verified=(official.get("confirmed_official_inactives") or {}) if int(official.get("week") or -1)==int(snap["nfl_state"]["week"]) else {}
 team=next(r for r in snap["rosters"] if r["roster_id"]==1)
 week=int(snap["nfl_state"]["week"])
 roster=[str(x) for x in team.get("players") or []]
 reserve={str(x) for x in team.get("reserve") or []}
 hard={"out","ir","pup","suspended","sus"}
 watch={"doubtful","questionable","probable"}
 projected={}
 for pid in roster:
  person=names.get(pid,{})
  p=projections.get(person.get("name"),{})
  v=(p.get("weeks") or {}).get(str(week))
  if isinstance(v,(int,float)) and not isinstance(v,bool):projected[person.get("name")]={"ppg":v}
 pre=build_lineup(roster,names,projected,excluded=reserve)
 excluded=set(reserve);risk=[];detail=[]
 for pid in roster:
  p=metadata.get(pid,{})
  status=str(p.get("injury_status") or "").lower()
  person={**p,"name":names.get(pid,{}).get("name",pid)}
  observation=(availability.get("dirty_birds_watch") or [])
  matched=next((x for x in observation if str(x.get("id"))==pid),{})
  reconciliation=reconcile(pid,person,official_actions,current_week=week,
      latest_snap_week=matched.get("latest_snap_week"),fantasy_reserve=pid in reserve)
  item={"id":pid,"name":names.get(pid,{}).get("name",pid),
   "sleeper_injury_status":p.get("injury_status"),
   "fantasy_reserve":pid in reserve,
   "status_source":"Sleeper metadata, not official gameday inactive list",
   "nfl_roster_status_assessment":reconciliation["classification"],
   "verified_nfl_transaction":reconciliation["verified_transaction_code"],
   "nfl_transaction_source":reconciliation["verified_transaction_source_url"],
   "historical_metadata_conflict":reconciliation["metadata_conflict"],
   "availability_warning":reconciliation["warning"],
   "availability_verified":False}
  if pid in verified:
   excluded.add(pid);item["model_handling"]="exclude_manual_verified_official_inactive";item["official_inactive_evidence"]=verified[pid];item["availability_verified"]=True
  elif pid in reported:
   excluded.add(pid);item["model_handling"]="exclude_espn_reported_game_inactive";item["third_party_game_inactive"]=reported[pid]
  elif status in hard and not reconciliation["metadata_conflict"]:
   # Sleeper says Out/IR but this is NOT independently official; strict
   # provisional what-if, NOT a confirmed FFL penalty or game-day inactive.
   excluded.add(pid);item["model_handling"]="provisional_exclude_unverified_sleeper_tag"
  elif status in hard or status in watch:
   risk.append(item["name"])
   item["model_handling"]="review_conflicting_or_unverified_sleeper_tag"
  else:item["model_handling"]="unverified_no_hard_exclusion"
  detail.append(item)
 after=build_lineup(roster,names,projected,excluded=excluded)
 b={p["id"] for p in pre.get("starters",[])}
 a={p["id"] for p in after.get("starters",[])}
 result={"generated_at_utc":dt.datetime.now(dt.timezone.utc).isoformat(),
  "snapshot_utc":snap.get("fetched_at_utc"),"week":week,
  "official_game_day_inactives_integrated":bool(verified),
  "official_inactive_source_status":official.get("status"),
  "manual_verified_official_inactives_on_roster":[names.get(pid,{}).get("name",pid) for pid in roster if pid in verified],
  "third_party_reported_inactives_integrated":bool(reported),
  "third_party_inactive_source_status":evidence.get("status"),
  "reported_inactives_on_roster":[names.get(pid,{}).get("name",pid) for pid in roster if pid in reported],
  "sleeper_discrepancies":[{"player":names.get(pid,{}).get("name",pid),"sleeper_injury_tag":metadata.get(pid,{}).get("injury_status"),"espn_reported":"inactive"} for pid in roster if pid in reported and str(metadata.get(pid,{}).get("injury_status") or "").lower() not in hard],
  "official_actives_verified":False,
  "model_status":"provisional_unverified_sleeper_vs_official_transaction_evidence",
  "stale_metadata_conflicts":[{"player":x["name"],"id":x["id"],
    "raw_tag":x["sleeper_injury_status"],"source":x.get("nfl_transaction_source"),
    "handling":x["model_handling"]} for x in detail if x.get("historical_metadata_conflict")],
  "source_availability_generated_at_utc":availability.get("generated_at_utc"),
  "baseline_fantasy_reserve_excluded":pre,
  "hard_status_excluded":after,
  "difference_ppg":round(after["ppg"]-pre["ppg"],2) if pre.get("complete") and after.get("complete") else None,
  "added_starters":[p["name"] for p in after.get("starters",[]) if p["id"] not in b],
  "removed_starters":[p["name"] for p in pre.get("starters",[]) if p["id"] not in a],
  "explicit_excluded_ids":sorted(excluded),"players_needing_review":risk,"player_statuses":detail,
  "warnings":["This is a conditional simulation, not an official starting lineup or verified inactive list.",
  "ESPN game-status reports are third-party, not verified official NFL team submissions.",
  "Official submissions require human source review; automated link checks do not prove the source content.",
  "Older Sleeper unavailable tags contradicted by an official later activation or recent play cannot be interpreted as current IR or justify a definitive FFL penalty.",
  "A historical NFL activation is NOT a current game-day clearance; official inactive lists and Sleeper fantasy reserve must be checked near kickoff.",
  "Sleeper injury flags can be delayed; a blank tag is not confirmation that a player is active.",
  "NFL IR and fantasy reserve are distinct.",
  "Doubtful/questionable cases remain modeled but demand manual review.",
  "Missing weekly projections cause incomplete lineups, not imputed zero points.",
  "Official inactives must be checked near kickoff before any action.",
  "No roster or lineup change performed."]}
 (D/"GAMEDAY_DECISION.json").write_text(json.dumps(result,indent=2,ensure_ascii=False,sort_keys=True)+"\n")
 lines=["# Dirty Birds — Gameday Availability Decision Board","",
  f"Week {week} | Snapshot: {snap.get('fetched_at_utc')}","",
  "**PROVISIONAL: reconciled historical NFL activations and Sleeper injury tags; ESPN reports are not official submissions.**",
  "ESPN event status: "+str(evidence.get("status"))+". Confirm any report with the NFL/team inactive release.",
  "Manually verified official-release submissions: "+str(len(verified))+"; "+str(official.get("status"))+".",
  "This report is a read-only scenario showing the impact of explicit unavailable tags.","",
  f"Baseline projected lineup: {pre.get('ppg','incomplete')}.",
  f"Hard-tag exclusion projected lineup: {after.get('ppg','incomplete')}.",
  f"Conditional projected difference: {result['difference_ppg'] if result['difference_ppg'] is not None else 'unavailable'}.","",
  "## Hard-tag excluded from provisional lineup",""]
 for p in detail:
  if p["id"] in excluded:lines.append(f'- {p["name"]} — fantasy reserve: {p["fantasy_reserve"]}; Sleeper injury: {p["sleeper_injury_status"] or "not listed"}')
 if len(excluded)==0:lines.append("None.")
 lines+=["","## ESPN / Sleeper discrepancies",""]
 if result["sleeper_discrepancies"]:
  for x in result["sleeper_discrepancies"]:lines.append("- "+x["player"]+": ESPN reports inactive; Sleeper tag "+str(x["sleeper_injury_tag"]))
 else:lines.append("No reported discrepancy; NOT a confirmed active list.")
 lines+=["","## Other unresolved status flags",""]
 if risk:lines.extend("- "+n for n in risk)
 else:lines.append("None in Sleeper tags; absence of flags is NOT active confirmation.")
 lines+=["","## Proposed conditional substitutions",""]
 if result["added_starters"]:lines+=["Potentially added: "+", ".join(result["added_starters"])]
 if result["removed_starters"]:lines+=["Potentially removed: "+", ".join(result["removed_starters"])]
 if not result["added_starters"] and not result["removed_starters"]:lines.append("No modeled starter changes.")
 lines+=["","## Mandatory verification","",
  "Automatic official team/NFL inactive-list retrieval is **not available**. Human-verified submissions can be integrated when provided.",
  "Do not treat Sleeper Questionable, no tag, or dated nflverse practice participation as game-day active.",
  "Coach alone authorizes lineup changes."]
 (D/"GAMEDAY_DECISION.md").write_text("\n".join(lines)+"\n",encoding="utf-8")
 print("Gameday conditional board:",week,"excluded:",len(excluded),"complete:",after.get("complete"))
if __name__=="__main__":main()
