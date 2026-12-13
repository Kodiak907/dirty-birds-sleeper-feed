"""FFO 6.43 — safe, provenance-aware NFL availability reconciliation.

This code does NOT infer game-day clearance from a historical activation or
from absence of injury report entries. Sleeper injury_status, NFL transaction
status, official game-day inactive list, and Sleeper fantasy reserve slot are
four different signals. The caller must keep them separate.

Only explicitly curated dated official NFL-team transaction records are
accepted; arbitrary user URLs, stale season or future evidence are withheld.
"""
from __future__ import annotations
import datetime as dt
import re
from urllib.parse import urlparse

STATUS_HARD={"IR","PUP","NFI","OUT","SUS","SUSPENDED"}
RESERVE_CODES={"PLACED_ON_IR","PLACED_ON_PUP","PLACED_ON_NFI"}
RETURN_CODES={"ACTIVATED_FROM_IR","ACTIVATED_FROM_PUP","ACTIVATED_FROM_NFI",
              "RETURNED_TO_ACTIVE_ROSTER"}
SLUG=re.compile(r"^[A-Za-z0-9_-]{1,80}$")
UTC=dt.timezone.utc

def utc(value):
    if isinstance(value,dt.datetime):
        return value.astimezone(UTC) if value.tzinfo else None
    if not isinstance(value,str) or not value.strip():return None
    try:
        result=dt.datetime.fromisoformat(value.strip().replace("Z","+00:00"))
        return result.astimezone(UTC) if result.tzinfo else None
    except ValueError:return None

def vetted_actions(pid, player, action_ledger, now=None):
    """Filter to past official club actions matching BOTH Sleeper ID and NFL team."""
    now=utc(now) or dt.datetime.now(UTC)
    results=[]
    if action_ledger.get("schema")!="FFO_OFFICIAL_NFL_ROSTER_ACTIONS_V1":
        return results
    for action in action_ledger.get("actions") or []:
        if not isinstance(action,dict):continue
        if str(action.get("sleeper_player_id"))!=str(pid):continue
        if (str(action.get("player_name") or "").casefold() !=
            str(player.get("name") or "").casefold()):continue
        if str(action.get("team") or "").upper()!=str(player.get("team") or "").upper():continue
        timestamp=utc(action.get("published_at_utc"))
        if timestamp is None or timestamp>now:continue
        if action.get("action_code") not in RETURN_CODES|RESERVE_CODES:continue
        if action.get("source_kind")!="nfl_team_official_release":continue
        url=action.get("source_url")
        try:
            parsed=urlparse(str(url))
        except ValueError:continue
        # No unauthenticated Wikipedia/fan/URL match becomes an official source.
        if (parsed.scheme!="https" or not parsed.path.startswith("/news/") or
            parsed.hostname!="www.denverbroncos.com" or
            (str(action.get("team") or "").upper()!="DEN")):
            continue
        results.append((timestamp,action))
    results.sort(key=lambda row:row[0])
    return [r[1] for r in results]

def reconcile(pid,player,action_ledger,*,current_week=None,
              latest_snap_week=None,now=None,fantasy_reserve=False):
    """Returns conservative classification, never a starting-lineup instruction."""
    raw=str(player.get("injury_status") or "").upper()
    sleeper_status=str(player.get("status") or "").upper()
    actions=vetted_actions(pid,player,action_ledger,now=now)
    latest=actions[-1] if actions else None
    action_code=latest.get("action_code") if latest else None
    activated=action_code in RETURN_CODES
    reserved=action_code in RESERVE_CODES
    metadata_hard=raw in STATUS_HARD or sleeper_status=="INACTIVE"
    recent_play=(isinstance(current_week,int) and isinstance(latest_snap_week,int)
        and 0<=current_week-latest_snap_week<=2)
    # A historical activation or a previous game's snaps cannot negate a new
    # Out/suspension designation. Restrict conflicts to long-term reserve tags.
    reserve_tag=raw in {"IR","PUP","NFI"} or (not raw and sleeper_status=="INACTIVE")
    matching_return=activated and (raw in {"IR","PUP","NFI"} and
        action_code in {"ACTIVATED_FROM_"+raw,"RETURNED_TO_ACTIVE_ROSTER"} or
        not raw and sleeper_status=="INACTIVE")
    metadata_at=utc(player.get("injury_status_updated_at") or player.get("status_updated_at"))
    action_at=utc(latest.get("published_at_utc")) if latest else None
    newer_tag=bool(metadata_at and action_at and metadata_at>action_at)
    superseded=bool(matching_return and not newer_tag)
    metadata_conflict=bool(reserve_tag and (superseded or (recent_play and not newer_tag)))
    if reserved:
        state="verified_club_reserve_transaction"
    elif activated and (not metadata_hard or superseded):
        state="verified_club_activation_history"
    elif metadata_conflict:
        state="unresolved_historical_metadata_vs_recent_play"
    elif metadata_hard:
        state="unverified_sleeper_unavailable_tag"
    else:
        state="no_verified_current_game_status"
    # NO separate source for current game-day active is present in this model.
    return {
      "player_id":str(pid),
      "classification":state,
      "sleeper_injury_status_raw":player.get("injury_status"),
      "sleeper_status_raw":player.get("status"),
      "fantasy_reserve":bool(fantasy_reserve),
      "metadata_conflict":metadata_conflict,
      "recent_nfl_play_observed":recent_play,
      "verified_transaction_code":action_code,
      "verified_transaction_source_url":latest.get("source_url") if latest else None,
      "verified_transaction_at":latest.get("published_at_utc") if latest else None,
      "metadata_status_was_superseded_by_club_activation":superseded,
      "game_day_active_verified":False,
      "game_day_inactive_verified":False,
      # Only independently official same-week inactives may ultimately be
      # classed hard. Historical IR labels are RESEARCH WARNINGS only.
      "hard_unavailability_confirmed":False,
      "needs_manual_kickoff_verification":True,
      "warning":(
       "Verified official club activation supersedes the older Sleeper IR label; "
       "the player's CURRENT game-day active/inactive status is NOT verified."
       if superseded else
       "Recent on-field work conflicts with an unverified Sleeper unavailable tag; "
       "verify current NFL and fantasy designations before lineup decisions."
       if metadata_conflict else
       "Sleeper unavailable tag is NOT independently verified for this game week."
       if metadata_hard else
       "No official active/inactive certification from the current NFL game week."
      )
    }
