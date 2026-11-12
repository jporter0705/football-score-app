import assert from 'node:assert/strict';
import {makePlan} from './netlify/functions/_csv-plan.mjs';
import {normalizeBet,reconcileBets,canonicalFields} from './netlify/functions/_bet-normalize.mjs';
import {liveClassification} from './netlify/functions/_betonline-props.mjs';
const base={bet_id:'1013528189-1',accepted_date:'11/08/26 11:52 AM GMT-8',type:'Live',description:'BRONCOS at PANTHERS - Total Passing Yards by Bo Nix - UNDER 228.5',market:'live',risk:'25',to_win:'0',status:'LOST',leg_count:'0',legs_json:'[]',extraction_error:'Straight bet selection/market not parsed; '};
function csv(row){const keys=Object.keys(row);return keys.join(',')+'\n'+keys.map(k=>'"'+String(row[k]??'').replaceAll('"','""')+'"').join(',')}
const plan=(extra={},weeks=[])=>makePlan(csv({...base,...extra}),weeks,{[extra.bet_id||base.bet_id]:'2026-11-03'});
let p=plan();assert.equal(p.summary.review,0);let b=p.items[0].after;
assert.deepEqual([b.betId,b.player,b.propType,b.market,b.side,b.line,b.type,b.betOnlineType,b.isLiveBet,b.status,b.betOnlineStatus,b.risk,b.toWin],['1013528189-1','Bo Nix','passing_yards','player_prop','under',228.5,'Live','Live',true,'LOST','LOST',25,0]);
assert.deepEqual([b.awayTeam,b.homeTeam],['BRONCOS','PANTHERS']);
assert.equal(plan({},[{week:'2026-11-03',bets:[b],scores:{}}]).summary.unchanged,1);
for(const [player,team,line,status,profit,id] of [['Geno Smith','NYJ',6.5,'LOST',0,'1013277480-1'],['Dak Prescott','DAL',5.5,'WON',23,'1013277374-1']]){
 const text=`${player} (${team}) Under ${line} Rushing Yards`;
 const common={bet_id:id,type:'Future/Prop',description:'',market:'future/prop',status,to_win:String(profit),extraction_error:'Straight bet description missing; Straight bet selection/market not parsed; '};
 for(const source of [{description:text},{expanded_text:'Description: '+text+'\nType:\nFuture/Prop'},{raw_row:'11/07/26\n'+text+'\n Future/Prop $25.00 $0.00 LOST'},{raw_detail_json:JSON.stringify({description_raw:'Description: '+text})}]){
  const p=plan({...common,...source});assert.equal(p.summary.review,0);const b=p.items[0].after;
  assert.deepEqual([b.player,b.playerTeam,b.propType,b.side,b.line,b.status,b.betOnlineStatus,b.risk,b.toWin,b.isLiveBet],[player,team,'rushing_yards','under',line,status,status,25,profit,null]);
 }
 const structured=plan({...common,description:text,player,player_team:team,prop_type:'rushing_yards',market:'player_prop',side:'under',line,extraction_error:''}).items[0].after;
 assert.equal(structured.playerTeam,team);assert.equal(structured.propType,'rushing_yards');
}
assert.equal(plan({extraction_error:'Detail panel changed while reading; Straight bet selection/market not parsed;'}).summary.review,1,'unknown warnings not cleared');
assert.equal(plan({description:'BRONCOS at PANTHERS - Total Passing Yards by Bo Nix - UNDER'}).summary.review,1,'incomplete line not guessed');
assert.match(plan({line:'229.5'}).items[0].reason,/conflicts/);
assert.equal(plan({line:'228.50'}).summary.review,0,'equivalent numeric formatting is not a conflict');
assert.match(plan({raw_selection:'BRONCOS at PANTHERS - Total Passing Yards by Bo Nix - UNDER 229.5'}).items[0].reason,/Conflicting/);
assert.equal(plan({description:'Jane Smith (ABC) Under 1.5 Sacks +10000',type:'Future/Prop',market:'player_prop'}).items[0].after.odds,10000);
assert.equal(plan({description:'Jane Smith (ABC) Under 1.5 Passing Interceptions -110',type:'Future/Prop',market:'player_prop'}).items[0].after.propType,'passing_interceptions');
assert.equal(plan({description:'Jane Smith (ABC) Under 1½ Receptions',type:'Future/Prop',market:'player_prop'}).items[0].after.line,1.5);
for(const count of [2,9]){
 const p=plan({type:count===2?'Parlay':'Teaser',market:'parlay',description:'Compact leg data only',parlay_team_count:count,extraction_error:`Expected ${count} legs, parsed 0;`});assert.equal(p.summary.review,1);assert.match(p.items[0].reason,new RegExp('expected '+count));
}
assert.match(plan({type:'Parlay',market:'parlay',description:'Partial',parlay_team_count:9,leg_count:2,legs_json:JSON.stringify([{market:'spread',selection:'Team A',line:1},{market:'spread',selection:'Team B',line:2}]),extraction_error:''}).items[0].reason,/Expected 9 legs, received 2/);
for(const type of ['', 'Straight', 'Future/Prop','Parlay'])assert.equal(liveClassification({type}),null);
assert.equal(liveClassification({type:'Pregame'}),false);assert.equal(liveClassification({is_live_bet:'false'}),false);
assert.equal(liveClassification({type:'Live'}),true);assert.throws(()=>liveClassification({type:'Live',isLiveBet:false}),/conflicts/);
assert.throws(()=>liveClassification({isLiveBet:'maybe'}),/Invalid/);
const saved={...b,isLiveBet:true},incoming={betId:b.betId,type:'Straight',market:'player_prop',description:b.description};
assert.equal(reconcileBets([saved],[incoming])[0].isLiveBet,true);
assert.equal(reconcileBets([saved],[incoming])[0].betOnlineType,'Live');
assert.equal(liveClassification({type:'Prematch'}),false);
assert.equal(normalizeBet({...saved,isLiveBet:null},{},saved).isLiveBet,true);
assert.equal(normalizeBet({betId:'unknown',market:'spread'}).isLiveBet,null);
assert.equal(normalizeBet({betId:'bad-old-market',type:'Live',market:'live'}).market,'unknown');
assert.equal(canonicalFields({player_team:'NYJ',is_live_bet:true}).playerTeam,'NYJ');
const old={...b,betOnlineStatus:'WON',status:'WON',toWin:23};const older=plan({status:'PENDING',to_win:'30'},[{week:'2026-11-03',bets:[old],scores:{}}]).items[0].after;
assert.equal(older.betOnlineStatus,'WON');assert.equal(older.toWin,23);
const losing=plan({},[{week:'2026-11-03',bets:[{...b,toWin:22}],scores:{}}]).items[0].after;assert.equal(losing.toWin,22);
const other=plan({bet_id:'1013528189-2'},[{week:'2026-11-03',bets:[b],scores:{}}]);assert.equal(other.summary.new,1);
console.log('PASS BetOnline raw recovery, compact props, metadata, full IDs, settlement, warning safety, multi-leg counts, live/unknown classification and reimports');
