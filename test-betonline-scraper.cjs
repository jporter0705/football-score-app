const assert = require('node:assert/strict');
const fs = require('node:fs');
const scraper = require('./scripts/betonline-export.js');
const {parseStraightFromSources:parse, parseTraditionalParlay:detailed, parseCompactParlay:compact,
  multiLegErrors:errors, readTraditionalPanel:read, liveClassification:live} = scraper;
assert.equal(scraper.parserTestFailures.length,0,'all inherited parser regression fixtures pass');
for(const [player,team,line] of [['Geno Smith','NYJ',6.5],['Dak Prescott','DAL',5.5]]){
  const p=parse('',`11/07/26\n${player} (${team}) Under ${line} Rushing Yards\n Future/Prop $25.00 $0.00 LOST`,'','Future/Prop');
  assert.deepEqual([p.market,p.player,p.player_team,p.prop_type,p.side,p.line],['player_prop',player,team,'rushing_yards','under',line]);
}
const bo=parse('BRONCOS at PANTHERS - Total Passing Yards by Bo Nix - UNDER 228.5','','','Live');
assert.deepEqual([bo.market,bo.player,bo.prop_type,bo.side,bo.line],['player_prop','Bo Nix','passing_yards','under',228.5]);
assert.equal(parse('unrecognized','','','Live').market,'unknown');
assert.equal(live('Live'),true);assert.equal(live('Pregame'),false);
for(const type of ['', 'Straight', 'Future/Prop','Parlay',undefined])assert.equal(live(type),null);
const summary='Description: FOOTBALL - 344 Missouri +115 for GAME Desktop - FOOTBALL - 411 Kentucky +177 for GAME\nType:\nParlay';
const complete='Football - NCAA - Texas vs Missouri - Parlay | 344 Missouri +115 For Game | 11/07/2026 | 12:00:00 PM (EST) | Lost\nFootball - NCAA - Kentucky vs Tennessee - Parlay | 411 Kentucky +177 For Game | 11/07/2026 | 06:15:00 PM (EST) | Lost';
const partial=compact(summary);assert.equal(partial.length,2);assert.equal(partial[1].selection,'Kentucky');
assert.equal(partial[0].market,'moneyline');assert.equal(partial[0].odds,115);
for(const leg of partial){assert.equal(leg.incomplete_detail,true);assert.equal(leg.sport,undefined);assert.equal(leg.event_date,undefined);assert.equal(leg.status,undefined);assert.equal(leg.matchup,undefined)}
assert.match(errors('Parlay','Parlay (2 Teams)',partial),/matchup, event date\/time and individual settlement unavailable/);
assert.match(errors('Teaser','Teaser (9 Teams)',[]),/Expected 9 legs, parsed 0/);
assert.equal(errors('Parlay','Parlay (2 Teams)',detailed(complete)),'');
const teaser=Array.from({length:9},(_,i)=>`FOOTBALL - ${300+i} Team ${i} +8½ -107 for GAME`).join(' Desktop - ');
assert.equal(compact(teaser).length,9);assert.equal(compact(teaser)[8].line,8.5);
assert.match(errors('Teaser','Teaser (9 Teams)',compact(teaser)),/Incomplete/);
assert.equal(compact('unrelated text').length,0);
// Deterministic bounded polling. No browser, network, wagers or private storage.
(async()=>{
  let opened=0,current='1012928082-3',text=summary;
  let panel=await read({betId:current,expected:2,readId:()=>current,readText:()=>text,
    reopen:async()=>{opened++;text=complete;return true},wait:async f=>f()});
  assert.equal(opened,1);assert.equal(panel.legs.length,2);assert.equal(panel.legs[0].status,'LOST');
  assert.equal(errors('Parlay','Parlay (2 Teams)',panel.legs),'');
  opened=0;text=summary;
  panel=await read({betId:current,expected:2,readId:()=>current,readText:()=>text,
    reopen:async()=>{opened++;return true},wait:async f=>f()});
  assert.equal(opened,2,'at most three panel reads including initial read');
  assert.equal(panel.legs.length,2);assert.match(errors('Parlay','Parlay (2 Teams)',panel.legs),/Incomplete/);
  text=summary;opened=0;
  panel=await read({betId:current,expected:2,readId:()=>current,readText:()=>text,
    reopen:async()=>{current='different-id';text=complete;return true},wait:async f=>f()});
  assert.equal(panel.changed,true);assert.equal(panel.legs.length,0,'never collect other wager legs');
  current='target';text=summary;let polls=0;
  panel=await read({betId:current,expected:2,readId:()=>current,readText:()=>text,
    reopen:async()=>{throw Error('unnecessary reopen')},wait:async f=>{polls++;f();text=complete;return f()}});
  assert.equal(polls,1);assert.equal(panel.legs.length,2,'late legs accepted without reopening');
  let tries=0;assert.equal(await scraper.retryDetail(async()=>++tries===3,async()=>{}),true);assert.equal(tries,3);
  // The browser loop uses the tested helper, source-ID guard and explicit tri-state column.
  const source=fs.readFileSync('./scripts/betonline-export.js','utf8');
  assert.match(source,/reopen:openTargetDetail/);assert.match(source,/is_live_bet: liveClassification\(type\)/);
  assert.match(source,/if \(visibleBetId\(\) !== currentBetId\)/);
  console.log('BetOnline scraper regression tests passed (inherited 46 + compact/live/multi-leg/retry coverage).');
})().catch(e=>{console.error(e);process.exitCode=1});
