import datetime as dt
import unittest

from availability_reconciliation import reconcile,vetted_actions,utc

NOW=dt.datetime(2026,12,13,4,40,tzinfo=dt.timezone.utc)
COLEMAN={"name":"Jonah Coleman","team":"DEN","injury_status":"IR","status":"Inactive"}
BRYANT={"name":"Pat Bryant","team":"DEN","injury_status":"IR","status":"Inactive"}
def action(pid,name,date,code="ACTIVATED_FROM_IR",**extra):
    return {
      "sleeper_player_id":pid,"player_name":name,"team":"DEN",
      "action_code":code,"source_kind":"nfl_team_official_release",
      "source_url":"https://www.denverbroncos.com/news/verified-broncos-transaction",
      "published_at_utc":date,**extra
    }
ACTIONS={"schema":"FFO_OFFICIAL_NFL_ROSTER_ACTIONS_V1","actions":[
 action("13345","Jonah Coleman","2026-10-24T14:32:00-06:00"),
 action("12492","Pat Bryant","2026-11-07T14:17:00-07:00")
]}

class AvailabilityReconciliationTests(unittest.TestCase):
 def test_jones_and_bryant_are_not_current_ir_certified(self):
    for pid,p in [("13345",COLEMAN),("12492",BRYANT)]:
      result=reconcile(pid,p,ACTIONS,current_week=14,latest_snap_week=13,now=NOW)
      self.assertEqual(result["classification"],"verified_club_activation_history")
      self.assertEqual(result["verified_transaction_code"],"ACTIVATED_FROM_IR")
      self.assertTrue(result["metadata_conflict"])
      self.assertTrue(result["metadata_status_was_superseded_by_club_activation"])
      self.assertFalse(result["hard_unavailability_confirmed"])
      self.assertFalse(result["game_day_active_verified"])
      self.assertFalse(result["game_day_inactive_verified"])
      self.assertTrue(result["needs_manual_kickoff_verification"])
 def test_recent_play_without_official_action_is_conflict_not_proof(self):
    r=reconcile("13345",COLEMAN,{"schema":ACTIONS["schema"],"actions":[]},
      current_week=14,latest_snap_week=13,now=NOW)
    self.assertEqual(r["classification"],"unresolved_historical_metadata_vs_recent_play")
    self.assertTrue(r["metadata_conflict"])
    self.assertFalse(r["hard_unavailability_confirmed"])
    self.assertFalse(r["metadata_status_was_superseded_by_club_activation"])
 def test_official_reserve_action_after_activation_is_not_overwritten_by_older_return(self):
    s={**ACTIONS,"actions":[*ACTIONS["actions"],
      action("13345","Jonah Coleman","2026-12-11T20:00:00Z","PLACED_ON_IR")]}
    r=reconcile("13345",COLEMAN,s,current_week=14,latest_snap_week=13,now=NOW)
    self.assertEqual(r["classification"],"verified_club_reserve_transaction")
    self.assertEqual(r["verified_transaction_code"],"PLACED_ON_IR")
    self.assertFalse(r["metadata_status_was_superseded_by_club_activation"])
 def test_future_dated_action_rejected(self):
    s={**ACTIONS,"actions":[action("13345","Jonah Coleman","2026-12-16T12:00:00Z")]}
    self.assertEqual(vetted_actions("13345",COLEMAN,s,now=NOW),[])
 def test_wrong_id_name_team_or_untrusted_domain_rejected(self):
    for edit in [
      {"sleeper_player_id":"12492"},{"player_name":"Different Player"},
      {"team":"KC"},{"source_kind":"fan_blog"},
      {"source_url":"https://www.denverbroncos.com.evil.test/news/claim"},
      {"source_url":"http://www.denverbroncos.com/news/claim"}
    ]:
      candidate=action("13345","Jonah Coleman","2026-10-24T20:32:00Z")
      candidate.update(edit)
      s={"schema":ACTIONS["schema"],"actions":[candidate]}
      self.assertFalse(vetted_actions("13345",COLEMAN,s,now=NOW),str(edit))
 def test_fantasy_reserve_is_separate_from_nfl_roster_status(self):
    r=reconcile("13345",COLEMAN,ACTIONS,current_week=14,
      latest_snap_week=13,now=NOW,fantasy_reserve=True)
    self.assertTrue(r["fantasy_reserve"])
    self.assertFalse(r["hard_unavailability_confirmed"])
 def test_missing_action_does_not_claim_active(self):
    r=reconcile("a",{"name":"Player","team":"NYJ",
       "injury_status":None,"status":"Active"},
       ACTIONS,current_week=14,latest_snap_week=None,now=NOW)
    self.assertEqual(r["classification"],"no_verified_current_game_status")
    self.assertFalse(r["game_day_active_verified"])
 def test_no_recent_game_witness_metadata_is_unverified(self):
    r=reconcile("13345",COLEMAN,{"schema":ACTIONS["schema"],"actions":[]},
      current_week=14,latest_snap_week=7,now=NOW)
    self.assertEqual(r["classification"],"unverified_sleeper_unavailable_tag")
    self.assertFalse(r["hard_unavailability_confirmed"])
 def test_old_activation_does_not_erase_new_out_or_suspension(self):
    for tag in ("Out","SUS","Suspended","PUP"):
      r=reconcile("13345",{**COLEMAN,"injury_status":tag},ACTIONS,
        current_week=14,latest_snap_week=13,now=NOW)
      self.assertFalse(r["metadata_status_was_superseded_by_club_activation"])
      if tag!="PUP":self.assertFalse(r["metadata_conflict"])
 def test_newer_reserve_metadata_is_not_erased_by_old_activation(self):
    r=reconcile("13345",{**COLEMAN,"injury_status_updated_at":"2026-12-12T18:00:00Z"},
      ACTIONS,current_week=14,latest_snap_week=13,now=NOW)
    self.assertFalse(r["metadata_status_was_superseded_by_club_activation"])
    self.assertFalse(r["metadata_conflict"])
 def test_timestamp_timezone(self):
    self.assertEqual(utc("2026-11-07T14:17:00-07:00"),
      dt.datetime(2026,11,7,21,17,tzinfo=dt.timezone.utc))
    self.assertIsNone(utc("2026-12-13"))
    self.assertIsNone(utc("garbage"))
if __name__=="__main__":unittest.main()
