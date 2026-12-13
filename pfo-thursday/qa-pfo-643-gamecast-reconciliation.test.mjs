import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fflScore,selectedGamePlayer} from './ffo-gamecast-model.mjs';
const rules=JSON.parse(readFileSync(new URL('./FFO_FFL_SCORING_V1.json',import.meta.url),'utf8'));
const source=readFileSync(new URL('./ffo-gamecast.js',import.meta.url),'utf8');
test('frozen rules retain published QB interception-return and D/ST event weights',()=>{
 assert.equal(rules.version,'2026-11-05-ffl-screen-recording-verified-v4');
 assert.equal(rules.scoring.pass_td,4);
 assert.equal(rules.scoring.fgm_60p,6);
 const qb=fflScore({pass_yd:250,pass_td:2,pass_int:1,pass_int_td:1},rules.scoring,'QB');
 assert.equal(qb.points,13);
 assert.equal(qb.complete,false);
 const def=fflScore({ff:1,st_td:1,st_ff:1,st_fum_rec:1,sack:2},rules.scoring,'D/ST');
 assert.equal(def.points,11);
 assert.equal(def.complete,false);
 assert.equal(fflScore({rec:3},rules.scoring,'').points,null);
});
test('selected game player evidence requires matching fixture and team',()=>{
 const game={id:'G1',home:'GB',away:'CHI'};
 const player={name:'Test Player',team:'GB',position:'WR'};
 const row={player:{id:1,fullName:player.name,position:'WR'},team:{abbreviation:'GB'},stats:{rec:4}};
 const box={data:{gameBoxscore:{game:{id:'G1'},playerStats:[row]}}};
 assert.equal(selectedGamePlayer(box,game,player).stats.rec,4);
 assert.equal(selectedGamePlayer(box,{...game,id:'G2'},player),null);
 assert.equal(selectedGamePlayer(box,game,{...player,team:'DEN'}),null);
 assert.equal(selectedGamePlayer({data:{gameBoxscore:{playerStats:[row]}}},game,player),null);
});
test('actual GameCast uses only weekly PFO authority for forecast and frozen rule version',()=>{
 assert.match(source,/const forecastScore=weeklyModel\?\.points\?\?null/);
 assert.match(source,/x\.version!=='2026-11-05-ffl-screen-recording-verified-v4'/);
 assert.match(source,/model\.selectedGamePlayer\(s\.liveBox/);
 assert.match(source,/MSF game subtotal/);
});
