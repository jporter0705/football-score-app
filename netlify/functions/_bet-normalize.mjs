import TeamMatching from '../../team-matching.mjs';
import {recoverPlayerProp,liveClassification} from './_betonline-props.mjs';
import { canonicalSport, ownSport, normalizeParentSport } from './_bet-sport.mjs';

const aliases={bet_id:'betId',accepted_date:'acceptedDate',graded_date:'gradedDate',to_win:'toWin',bet_online_status:'betOnlineStatus',raw_wager:'rawWager',raw_row:'rawRow',game_text:'gameText',leg_number:'legNumber',prop_type:'propType',player_team:'playerTeam',is_live_bet:'isLiveBet',bet_online_type:'betOnlineType',expanded_text:'expandedText',raw_detail_json:'rawDetailJson',raw_selection:'rawSelection',espn_event_id:'espnEventId',away_team:'awayTeam',home_team:'homeTeam',event_date:'eventDate',event_time:'eventTime',event_start:'eventStart',leg_count:'legCount'};
const metadata=['sport','league','espnEventId','awayTeam','homeTeam','player','playerTeam','propType','market','selection','description','eventDate','eventStart'];
const clean=s=>String(s??'').replace(/½/g,'.5').replace(/¼/g,'.25').replace(/¾/g,'.75').replace(/\s+/g,' ').trim();
const name=s=>clean(s).toLowerCase().replace(/[.'’]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
export function canonicalFields(input={}){
  const x={...input};for(const [from,to] of Object.entries(aliases)){if(x[to]==null||x[to]==='')if(x[from]!=null)x[to]=x[from];delete x[from];}
  for(const key of ['risk','toWin','line','odds','legNumber'])if(x[key]!=null&&x[key]!==''){const n=Number(clean(x[key]).replace(/[$,]/g,''));if(Number.isFinite(n))x[key]=n;}
  if(x.betId!=null)x.betId=String(x.betId).trim();
  for(const k of ['awayTeam','homeTeam','gameText','playerTeam','teamName'])if(typeof x[k]==='string')x[k]=TeamMatching.teamName(x[k]);
  if(['spread','moneyline','ml','team_total'].includes(x.market)&&x.selection)x.selection=TeamMatching.teamName(x.selection);
  if(Array.isArray(x.legs))x.legs=x.legs.map(l=>l&&typeof l==='object'&&!Array.isArray(l)?canonicalFields(l):l);
  return x;
}
export function validateRecords(bets){
  for(const b of bets){
    if(b.legs!=null&&(!Array.isArray(b.legs)||b.legs.length>100||b.legs.some(l=>!l||typeof l!=='object'||Array.isArray(l))))throw Error('Invalid bet legs');
    for(const item of [b,...(b.legs||[])])for(const k of ['risk','toWin','line','odds'])if(item[k]!=null&&item[k]!==''){
      if(typeof item[k]!=='number'||!Number.isFinite(item[k])||(['risk','toWin'].includes(k)&&item[k]<0))throw Error('Invalid '+k);
    }
  }
}
function blend(old={},incoming={}){
  const x={...old,...incoming};if(old.manualMatch){x.manualMatch=old.manualMatch;x.espnEventId=old.manualMatch.eventId;}else delete x.manualMatch;for(const key of metadata)if(incoming[key]==null||incoming[key]==='')if(old[key]!=null)x[key]=old[key];
  return x;
}
function teamsFrom(text){
  const p=TeamMatching.pair({gameText:clean(text)});
  return p?{awayTeam:p[0],homeTeam:p[1]}:{};
}
export function resolveMatch(item,scores={}){
  const sport=canonicalSport(item.sport||item.league),matches=[];
  for(const [sp,pool] of [['NFL',scores.nfl||[]],['College',scores.college||[]]]){
    if(sport&&sport!==sp)continue;
    const e=TeamMatching.resolve(pool,{...item,sport:sp});if(!e)continue;
    const cs=e.competitions?.[0]?.competitors||[],away=cs.find(c=>c.homeAway==='away')?.team,home=cs.find(c=>c.homeAway==='home')?.team;
    if(away&&home)matches.push({espnEventId:String(e.id),sport:sp,league:sp==='NFL'?'NFL':'NCAA',awayTeam:away.displayName||away.shortDisplayName,homeTeam:home.displayName||home.shortDisplayName,...(TeamMatching.day(e.date)?{eventDate:TeamMatching.day(e.date)}:{})});
  }
  return matches.length===1?matches[0]:null;
}
function normalizeItem(input,parent={},previous={}){
  // Fresh league evidence must not inherit an old match from another league.
  const incomingSport=ownSport(input),oldSport=ownSport(previous);
  if(previous.manualMatch&&incomingSport&&incomingSport!==previous.manualMatch.sport){
    if(previous.manualMatch.leagueCorrectionFrom!==incomingSport)throw Error('A manually matched wager has conflicting league evidence. Review its game match.');
    const suppliedPair=TeamMatching.pair(input),suppliedDate=TeamMatching.eventDay(input),event=previous.manualMatch.event;
    if(suppliedPair&&!TeamMatching.resolve([event],{sport:previous.manualMatch.sport,awayTeam:suppliedPair[0],homeTeam:suppliedPair[1]})||suppliedDate.provided&&suppliedDate.day!==TeamMatching.day(event?.date))throw Error('Reimport differs from the confirmed league correction. Review its game match.');
    // A confirmed league correction outranks the original misclassification on reimport.
    input={...input,sport:previous.manualMatch.sport,league:previous.manualMatch.sport==='NFL'?'NFL':'NCAA',awayTeam:previous.awayTeam,homeTeam:previous.homeTeam,eventDate:previous.eventDate};
  }
  if(!previous.manualMatch&&incomingSport&&oldSport&&incomingSport!==oldSport){
    previous={...previous};
    for(const key of ['sport','league','espnEventId','awayTeam','homeTeam','eventDate','eventStart'])delete previous[key];
  }
  const x=canonicalFields(blend(previous,canonicalFields(input))),raw=clean(x.raw||x.description||x.selection),text=clean([x.description,x.raw,x.rawRow,x.gameText].filter(Boolean).join(' '));
  const teamPoints=raw.match(/^Team (?:points|total)\s*-\s*(.+?)\s+(Over|Under)\s+(\d+(?:\.\d+)?)(?:\s*\(Game\))?$/i);
  if(teamPoints){x.market='team_total';x.selection=teamPoints[1].trim();x.side=teamPoints[2].toLowerCase();x.line=Number(teamPoints[3]);}
  if(!x.market||x.market==='unknown'){
    const spread=raw.match(/^Spread\s*-\s*(.+?)\s+([+-]\d+(?:\.\d+)?)$/i);
    const total=raw.match(/^Total points\s*-\s*(Over|Under)\s+(\d+(?:\.\d+)?)$/i);
    const combined=raw.match(/^Player\s+(receiving yards\s*\+\s*rushing yards|rushing yards\s*\+\s*receiving yards|thrown touchdowns\s*\+\s*rushing touchdowns)\s*-\s*(.+?)\s+(\d+(?:\.\d+)?)\+$/i);
    if(spread){x.market='spread';x.selection=spread[1].trim();x.line=Number(spread[2]);}
    if(total){x.market='total';x.selection=total[1].toLowerCase();x.side=x.selection;x.line=Number(total[2]);}
    if(combined){x.market='player_prop';x.player=combined[2].trim();x.propType=/yards/i.test(combined[1])?'rushing_receiving_yards':'passing_rushing_tds_gte';x.line=Number(combined[3]);x.side='gte';x.selection=x.player;}
  }
  x.sport=ownSport(x)||parent.sport||canonicalSport(previous.sport)||(/\b(NCAA|NCAAF|college)\b/i.test(text)?'College':/\bNFL\b/i.test(text)?'NFL':undefined);
  // Keep a previously expanded player name when a later export abbreviates it.
  if(previous.player&&x.player){const a=name(x.player).split(' '),p=name(previous.player).split(' ');if(a[0]?.length===1&&a[0]===p[0]?.[0]&&a.slice(1).join(' ')===p.slice(1).join(' '))x.player=previous.player;}
  if(x.sport)x.league=x.sport==='NFL'?'NFL':'NCAA';
  const pair=teamsFrom(x.gameText||x.description||raw);x.awayTeam=x.awayTeam||pair.awayTeam||parent.awayTeam;x.homeTeam=x.homeTeam||pair.homeTeam||parent.homeTeam;
  if(parent.structure==='same_game_parlay'&&!x.espnEventId)x.espnEventId=parent.espnEventId;
  if(!x.market&&/spread/i.test(x.type||''))x.market='spread';if(!x.market&&/moneyline/i.test(x.type||''))x.market='moneyline';if(!x.market&&/total/i.test(x.type||''))x.market='total';
  const ml=raw.match(/money\s*line\s*-\s*(.+?)(?:\s*\(|$)/i);
  if(ml){x.market='moneyline';x.selection=ml[1];}
  const td=raw.match(/(?:Player TDs\s*-\s*)?([^|]+?)\s+(?:Score anytime|Score a Touchdown|anytime TD)/i);
  if(td||x.propType==='anytime_td'){x.market='player_prop';x.propType='anytime_td';x.player=x.player||td?.[1];x.line=.5;}
  const stat=raw.match(/(?:Player stats\s*-\s*)?(.+?)\s+(\d+(?:\.\d+)?)\+\s+(Rushing yds|Receiving yds|Passing yds|Passing TDs(?: thrown)?|Rushing TDs|Receiving TDs|Total TDs|Pass interceptions?|Receptions?)/i);
  if(stat){x.market='player_prop';x.player=x.player||stat[1];x.propType=x.propType||({'rushing yds':'rushing_yards','receiving yds':'receiving_yards','passing yds':'passing_yards'}[stat[3].toLowerCase()]||(/td/i.test(stat[3])?stat[3].toLowerCase().split(' ')[0]+'_tds_gte':/interception/i.test(stat[3])?'passing_interceptions':'receptions'));if(!x.side||x.side==='gte'){x.line=Number(stat[2]);x.side='gte';}}
  if(x.market==='player_prop'&&x.side==='gte'&&!String(x.propType).endsWith('_gte')&&Number.isFinite(x.line)){x.line-=.5;x.side='over';}
  if(x.market==='total'&&!x.awayTeam){const m=raw.match(/^(?:FOOTBALL\s*-\s*)?\d*\s*(.+?)\/(.+?)\s+(over|under)\s+/i);if(m){x.awayTeam=m[1];x.homeTeam=m[2];x.side=x.side||m[3].toLowerCase();}}
  if(!x.market){const total=raw.match(/Total points\s*-\s*(Over|Under)\s+([\d.]+)/i);if(total){x.market='total';x.selection=total[1].toLowerCase();x.side=x.selection;x.line=Number(total[2]);}}
  if(x.selection)x.selection=['spread','moneyline','ml','team_total'].includes(x.market)?TeamMatching.teamName(clean(x.selection)):clean(x.selection);return x;
}
export function normalizeBet(input,scores={},previous={}){
  let incoming=canonicalFields(input);
  const recovered=recoverPlayerProp(incoming);if(recovered)incoming={...incoming,...recovered};
  if(/^live$/i.test(incoming.market||''))incoming.market='unknown';
  let x=normalizeItem(incoming,{},previous);
  x.isLiveBet=liveClassification(incoming,previous);
  const priorType=previous.betOnlineType||previous.type;
  const originalType=liveClassification(incoming)===null&&typeof previous.isLiveBet==='boolean'&&priorType?priorType:incoming.betOnlineType||incoming.type||priorType;
  if(originalType)x.betOnlineType=originalType;
  const type=String(x.type||x.structure||'').toLowerCase();
  x.structure=/same.?game/.test(type)?'same_game_parlay':/teaser/.test(type)?'teaser':/parlay/.test(type)?'parlay':x.structure||(x.legs?.length>1?'parlay':'straight');
  const resolved=resolveMatch(x,scores);if(resolved&&!x.manualMatch)Object.assign(x,resolved);
  const legs=Array.isArray(incoming.legs)&&incoming.legs.length?incoming.legs:previous.legs||x.legs;
  if(Array.isArray(legs)){x.legs=legs.map((l,i)=>{const num=l.legNumber??i+1,old=(previous.legs||[]).find((p,j)=>(p.legNumber??j+1)===num)||{};const leg=normalizeItem({...l,legNumber:num},x,old);const match=resolveMatch(leg,scores);if(match&&!leg.manualMatch)Object.assign(leg,match);return leg;});}
  if(x.structure==='same_game_parlay'&&x.espnEventId)(x.legs||[]).forEach(l=>{if(l.espnEventId&&l.espnEventId!==x.espnEventId)l.matchIssue='Leg points to a different game';else delete l.matchIssue;});
  if(!resolved)x=normalizeParentSport(x);delete x.replaceLegs;
  return Object.fromEntries(Object.entries(x).filter(([,v])=>v!==undefined));
}
export function reconcileBets(old=[],incoming=[],scores={}){const existing=new Map(old.map(b=>[String(b.betId),b]));return incoming.map(b=>normalizeBet(b,scores,existing.get(String(b.betId))||{}));}

// Project only proven identity/date repairs. Never migrate financial or grading fields.
export function repairSavedMetadata(b,scores={}){
  const keys=['sport','league','espnEventId','awayTeam','homeTeam','selection','gameText','eventDate','playerTeam','teamName'];
  function needed(item,parent={}){const c=canonicalFields(item);return keys.some(k=>c[k]!==item[k])||!!TeamMatching.correctedEventDay((item.sport||parent.sport)==='NFL'?scores.nfl:scores.college,{...item,sport:item.sport||parent.sport});}
  const own=needed(b),legNeeds=(b.legs||[]).map(l=>needed(l,b));if(!own&&!legNeeds.some(Boolean))return b;
  const normalized=normalizeBet(b,scores,b),out={...b};
  function copy(to,from){for(const k of keys)if(from[k]!==undefined)to[k]=from[k];}
  if(own)copy(out,normalized);
  if(legNeeds.some(Boolean))out.legs=b.legs.map((l,i)=>{if(!legNeeds[i])return l;const x={...l};copy(x,normalized.legs[i]);return x;});
  return out;
}
