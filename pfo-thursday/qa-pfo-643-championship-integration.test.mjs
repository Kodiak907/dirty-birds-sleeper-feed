import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL('./'+n,import.meta.url),'utf8');
const html=read('index.html'),js=read('ffo-championship-clinch-643.mjs'),
 css=read('ffo-championship-clinch-643.css'),engine=read('ffo-playoff-clinch-643.mjs');
test('actual Championship page loads the 6.43 engine and styling without replacing 5.9 probability desk',()=>{
 assert.match(html,/<link rel="stylesheet" href="\/ffo-championship-clinch-643\.css\?v=643">/);
 assert.match(html,/<script type="module" src="\/ffo-championship-clinch-643\.mjs\?v=643"><\/script>/);
 assert.match(html,/<script src="\/ffo-championship-59\.js" defer><\/script>/);
 assert.match(js,/from '\.\/ffo-playoff-clinch-643\.mjs'/);
 assert.match(css,/#championship>#pfo643-clinch\.card/);
 assert.match(js,/page\.prepend\(root\)/);
 assert.match(js,/selectedId=String\(event\.target\.value/);
});
test('league reads are read-only and standings proof remains separate from independent MSF scoring',()=>{
 assert.match(js,/https:\/\/api\.sleeper\.app\/v1\/league\//);
 assert.doesNotMatch(js,/\bmethod\s*:\s*['"]POST['"]|\bmethod\s*:\s*['"]PUT['"]|commissioner_api|PFO_ACCURACY_DB/);
 assert.doesNotMatch(engine,/MSF_API_KEY|gamecast\.|fetch\s*\(|pfo_accuracy_|updateRoster|writeScore|commissoner/i);
 assert.match(engine,/probabilityUsed:false/);
 assert.match(engine,/conservativeTiebreaks:true/);
});
test('no unsupervised overclaim in the UI when partial league data are unavailable',()=>{
 assert.match(js,/No clinch result was invented/);
 assert.match(js,/No playoff guarantee is being asserted/);
 assert.match(js,/Playoff clinch analysis unavailable/);
 assert.match(js,/five minutes|Five-minute/);
});
