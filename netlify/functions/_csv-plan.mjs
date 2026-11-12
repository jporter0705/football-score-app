import TeamMatching from '../../team-matching.mjs';
import {recoverPlayerPropRow,recoverCompoundRow,liveClassification} from './_betonline-props.mjs';
import { csvRows, date, weekFor } from '../../csv-records.mjs';
import { canonicalFields, normalizeBet, validateRecords, repairSavedMetadata } from './_bet-normalize.mjs';
import { ownSport } from './_bet-sport.mjs';
import {applyMatches,targets,validateMatches} from './_manual-match.mjs';

const statuses = new Set(['PENDING','WON','LOST','PUSH','VOID','CANCELLED','CANCELED']);
const stable = value => JSON.stringify(sort(value));
function sort(v) {
  if (Array.isArray(v)) return v.map(sort);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, sort(v[k])]));
  return v;
}
export { stable };
function amount(v, name) {
  if (v == null || String(v).trim() === '') throw Error('Missing '+name);
  const n = Number(String(v).replace(/[$,]/g,''));
  if (!Number.isFinite(n) || n < 0) throw Error('Invalid '+name);
  return n;
}
function recoverTeamTotal(row) {
  if(!/^Straight bet selection\/market not parsed;?\s*$/.test(row.extraction_error||'')||!/^(Live|Straight)$/i.test(row.type||'')||Number(row.leg_count||0)!==0)return null;
  const m=String(row.description||'').match(/^(?:Mobile\s*-\s*)?(.+?) at (.+?) - (.+?) - Team Total - (OVER|UNDER) (\d+(?:\.\d+)?)$/i);
  if(!m||![m[1],m[2]].some(t=>t.trim().toLowerCase()===m[3].trim().toLowerCase()))return null;
  return {...row,market:'team_total',selection:m[3].trim(),side:m[4].toLowerCase(),line:m[5],game_text:m[1]+' at '+m[2],extraction_error:''};
}
function recoverSavedDescription(row,b,prior){
  if(!prior||!/^Straight bet description missing;\s*$/.test(row.extraction_error||'')||row.description||b.legs?.length)return false;
  const description=String(row.expanded_text||'').match(/^Description:\s*([^\r\n]+)(?:\r?\n|$)/)?.[1]?.trim();
  const pair=description&&TeamMatching.pair({description}),oldPair=TeamMatching.pair(prior),sp=TeamMatching.sport(prior.sport||prior.league);
  if(!pair||!oldPair||!sp||!prior.espnEventId||!prior.eventDate||b.acceptedDate!==prior.acceptedDate||b.risk!==prior.risk)return false;
  const same=(a,c)=>TeamMatching.key(a,sp)===TeamMatching.key(c,sp);
  if(!((same(pair[0],oldPair[0])&&same(pair[1],oldPair[1]))||(same(pair[0],oldPair[1])&&same(pair[1],oldPair[0]))))return false;
  // This recovery recognizes only complete spread descriptions. It is not a
  // general waiver for exporter warnings or conflicting source requirements.
  const terms=description.match(/ - (?:Side|Spread)(?: \[([^\]]+)\])? - (.+?) ([+-]?\d+(?:\.\d+)?)$/i);
  const periods={'1st quarter':'first_quarter','2nd quarter':'second_quarter','3rd quarter':'third_quarter','4th quarter':'fourth_quarter','1st half':'first_half','2nd half':'second_half'};
  const period=terms?.[1]?periods[terms[1].toLowerCase()]:'game';
  if(!terms||!period||b.market!=='spread'||b.market!==prior.market||!same(b.selection,prior.selection)||!same(terms[2],b.selection)||Number(terms[3])!==b.line||period!==b.period)return false;
  for(const k of ['line','side','period','odds'])if(b[k]!==undefined&&b[k]!==prior[k])return false;
  if(b.eventDate&&b.eventDate!==prior.eventDate||b.sport&&TeamMatching.sport(b.sport)!==sp)return false;
  b.description=description;b.gameText=pair.join(' vs ');return true;
}
function parse(row) {
  if (!/^[\w-]{1,80}$/.test(row.bet_id || '')) throw Error('Missing or invalid Bet ID');
  const status = String(row.status || '').toUpperCase();
  if (!statuses.has(status)) throw Error('Unknown settlement status');
  const acceptedDate = date(row.accepted_date);
  // BetOnline displays a dash instead of a payout on refunded tickets.
  const refunded = ['PUSH','VOID','CANCELLED','CANCELED'].includes(status);
  const payout = refunded && /^[-–—]$/.test(String(row.to_win ?? '').trim()) ? 0 : row.to_win;
  const b = {betId:row.bet_id, acceptedDate, risk:amount(row.risk,'risk'), toWin:amount(payout,'to win'), status, betOnlineStatus:status};
  for (const k of ['structure','type','description','market','selection','side','period','graded_date','raw_row','game_text','sport','league','player','player_team','prop_type','raw_selection','expanded_text','raw_detail_json']) if (row[k] && row[k] !== 'N/A') b[k] = row[k];
  for (const k of ['line','odds']) if (row[k] !== '' && row[k] != null) {
    b[k] = Number(row[k]); if (!Number.isFinite(b[k])) throw Error('Invalid '+k);
  }
  b.isLiveBet=liveClassification(row);
  if(row.type)b.betOnlineType=row.type;
  if(/^live$/i.test(b.market||'')&&!/parlay|teaser/i.test(b.type||''))throw Error('Live is a wager type, not a recognized market; review the description');
  let legs;
  try { legs = JSON.parse(row.legs_json || '[]'); } catch { throw Error('Unreadable wager legs'); }
  if (!Array.isArray(legs) || legs.some(l => !l || typeof l !== 'object' || Array.isArray(l))) throw Error('Invalid wager legs');
  if (row.leg_count && Number(row.leg_count) !== legs.length) throw Error('Leg count does not match');
  if (/parlay|teaser/i.test(row.type) && legs.length < 2) throw Error('Missing parlay or teaser legs'+(row.parlay_team_count?' (expected '+row.parlay_team_count+', received '+legs.length+')':''));
  if (/parlay|teaser/i.test(row.type) && row.parlay_team_count && Number(row.parlay_team_count)!==legs.length) throw Error('Expected '+row.parlay_team_count+' legs, received '+legs.length+'; review incomplete multi-leg details');
  if (legs.length) b.legs = legs.map((l,i) => canonicalFields(Object.fromEntries(Object.entries({...l,legNumber:i+1}).filter(([,v]) => v !== null && v !== ''))));
  const sport = ownSport({...b,rawRow:row.raw_row}); if (sport) b.sport = sport;
  // A multi-game ticket's expanded text may contain several different dates.
  const evidence=TeamMatching.eventDay({expandedText:legs.length?null:row.expanded_text,eventDate:row.event_date});
  if(evidence.provided){if(!evidence.day)throw Error('Invalid scheduled game date');b.eventDate=evidence.day;}
  b.source = 'betonline-csv';
  const out = canonicalFields(b); validateRecords([out]); return out;
}
function weekFromDay(day) {
  const scheduled=TeamMatching.day(day);return scheduled?weekFor(scheduled+'T12:00:00Z').start:null;
}
function chooseWeek(b, weeks, explicit) {
  if (explicit) return {week:explicit};
  const dates = [...new Set([b.eventDate,...(b.legs || []).map(l => l.eventDate)].filter(Boolean))];
  const eventWeeks = [...new Set(dates.map(weekFromDay).filter(Boolean))];
  if (eventWeeks.length === 1) return {week:eventWeeks[0]};
  const acceptedWeek = weekFor(b.acceptedDate).start;
  if(String(b.type).toLowerCase()==='live')return {week:acceptedWeek};
  // Consider this week and the following week: bets may be placed before Tuesday.
  const candidates = weeks.filter(w => w.week >= acceptedWeek && w.week <= new Date(Date.parse(acceptedWeek+'T12:00:00Z')+7*86400000).toISOString().slice(0,10))
    .filter(w => normalizeBet(b,w.scores).espnEventId);
  if (candidates.length === 1) return {week:candidates[0].week};
  return {week:null,suggestedWeek:acceptedWeek,reason:'Choose the game week. The placement date alone cannot establish it.'};
}
function mergedRecord(previous, incoming, scores) {
  const b = {...incoming};
  // Zero on a losing ticket is a settlement display, not the original potential payout.
  if (previous && b.betOnlineStatus === 'LOST' && b.toWin === 0 && previous.toWin > 0) b.toWin = previous.toWin;
  if (previous?.description) b.description = previous.description;
  if (!b.description) b.description = b.legs?.length ? b.legs.length+'-leg '+b.type : b.selection || b.rawRow;
  if (!b.description) throw Error('Missing wager description');
  // An older pending export must not undo an official settled record.
  if (previous && previous.betOnlineStatus !== 'PENDING' && statuses.has(previous.betOnlineStatus) && b.betOnlineStatus === 'PENDING') {
    for (const k of ['status','betOnlineStatus','risk','toWin','gradedDate']) if (previous[k] != null) b[k] = previous[k];
  }
  if (previous?.legs && b.legs) b.legs = b.legs.map((leg,i) => {
    const old = previous.legs.find((l,j) => (l.legNumber ?? j+1) === leg.legNumber);
    if (old && statuses.has(old.status) && old.status !== 'PENDING' && (!leg.status || leg.status === 'PENDING')) return {...leg,status:old.status};
    return leg;
  });
  return normalizeBet(b,scores,previous || {});
}
export function makePlan(csv, weeks, choices = {}, matches = {}) {
  matches=validateMatches(matches);
  const rows = csvRows(csv);
  if (!rows.length || rows.length > 500) throw Error('Choose a CSV containing 1–500 wagers');
  const existing = new Map(), counts = new Map();
  for (const w of weeks) for (const b of w.bets) {
    const id = String(b.betId); if (!existing.has(id)) existing.set(id,[]); existing.get(id).push({week:w.week,bet:b});
  }
  for (const row of rows) counts.set(row.bet_id,(counts.get(row.bet_id)||0)+1);
  const items = rows.map((row,index) => {
    const item = {row:index+2,betId:row.bet_id || '',description:row.description || row.raw_row || '',action:'review'};
    try {
      if (counts.get(row.bet_id) > 1) throw Error('Duplicate Bet ID in this CSV');
      const compound=recoverCompoundRow(row);
      const recoveredProp=compound?null:recoverPlayerPropRow(row);
      const recovered=compound||recoveredProp||recoverTeamTotal(row);
      const input=recovered||row;
      const b = parse(input), priorMatches = existing.get(b.betId) || [];
      if (priorMatches.length > 1) throw Error('This Bet ID is already saved in multiple weeks; resolve it before importing');
      const reusedDescription=recoverSavedDescription(input,b,priorMatches[0]?.bet);
      if (input.extraction_error&&!reusedDescription) throw Error('Exporter warning: '+input.extraction_error);
      if(reusedDescription)item.notice='Incomplete exporter description verified against the same saved Bet ID and wager terms; saved game details retained.';
      if(recovered)item.notice=compound?'Both same-game wager conditions verified against complete raw text.':recoveredProp?'Player-prop fields verified against complete raw wager text.':'Team total recovered from the complete wager description.';
      const prior = priorMatches[0], destination = prior ? {week:prior.week} : chooseWeek(b,weeks,Object.hasOwn(choices,b.betId)?choices[b.betId]:null);
      Object.assign(item,destination,{existing:!!prior,risk:b.risk,status:b.betOnlineStatus});
      if (!destination.week) return item;
      const w = weeks.find(w => w.week === destination.week), normalized=mergedRecord(prior?.bet,b,w?.scores || {});
      item.matchingTargets=targets(normalized,w?.scores||{});
      const next=applyMatches(normalized,matches);
      if((next.legs||[]).some(l=>!l.market||l.market==='unknown'))throw Error('Unrecognized wager leg; review its original description before importing');
      item.after = next; item.before = prior?.bet || null; item.description = next.description;
      item.matchingTargets=targets(next,w?.scores||{});
      item.action = !prior ? 'new' : stable(next) === stable(prior.bet) ? 'unchanged' : 'updated';
      item.changes = prior ? Object.keys(next).filter(k => stable(next[k]) !== stable(prior.bet[k])) : [];
      return item;
    } catch (e) { item.reason = e.message; return item; }
  });
  // Explicit related-game choices may include saved wagers absent from this CSV.
  for(const [id,saved] of existing){
    if(counts.has(id)||!saved.some(x=>targets(x.bet).some(t=>Object.hasOwn(matches,t.key))))continue;
    const item={betId:id,existing:true,description:saved[0].bet.description,action:'review',notice:'Saved wager included by your related-game confirmation.'};
    try{if(saved.length!==1)throw Error('This Bet ID is saved in multiple weeks; resolve it before matching');const prior=saved[0],w=weeks.find(w=>w.week===prior.week),after=applyMatches(repairSavedMetadata(prior.bet,w?.scores||{}),matches);Object.assign(item,{week:prior.week,before:prior.bet,after,action:stable(after)===stable(prior.bet)?'unchanged':'updated',matchingTargets:targets(after,w?.scores||{}),changes:['espnEventId','manualMatch','legs'].filter(k=>stable(after[k])!==stable(prior.bet[k]))});}catch(e){item.reason=e.message;}
    items.push(item);
  }
  const summary = {new:0,updated:0,unchanged:0,review:0}; items.forEach(i => summary[i.action]++);
  return {items,summary,count:rows.length};
}
