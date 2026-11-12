// Conservative recovery from complete BetOnline wager lines, independent of exporter version.
const clean=s=>String(s??'').replace(/(\d*)½/g,(_,n)=>(n||'0')+'.5').replace(/(\d*)¼/g,(_,n)=>(n||'0')+'.25').replace(/(\d*)¾/g,(_,n)=>(n||'0')+'.75').replace(/[ \t]+/g,' ').trim();
const same=(a,b)=>clean(a).toLowerCase().replace(/[’]/g,"'")===clean(b).toLowerCase().replace(/[’]/g,"'");
const equalField=(key,a,b)=>['line','odds'].includes(key)?Number(a)===Number(b):same(a,b);
const statTypes={'passing yards':'passing_yards','passing yds':'passing_yards','rushing yards':'rushing_yards','rushing yds':'rushing_yards','receiving yards':'receiving_yards','receiving yds':'receiving_yards',receptions:'receptions',sacks:'sacks','passing interceptions':'passing_interceptions','pass interceptions':'passing_interceptions'};
function parseLine(value){
  const text=clean(value).replace(/^Description:\s*/i,'').replace(/^(?:Mobile|Desktop)\s*-\s*/i,'');
  let m=text.match(/^(?:(.+?)\s+at\s+(.+?)\s+-\s+)?Total\s+(Passing|Rushing|Receiving)\s+Yards\s+by\s+([\p{L}][\p{L}.'’ -]*?)\s+-\s+(Over|Under)\s+(\d+(?:\.\d+)?)(?:\s+([+-]\d{3,5}))?$/iu);
  let x;
  if(m)x={player:m[4],propType:m[3].toLowerCase()+'_yards',side:m[5].toLowerCase(),line:Number(m[6]),...(m[7]?{odds:Number(m[7])}:{}),...(m[1]?{gameText:m[1]+' at '+m[2]}:{})};
  else {
    m=text.match(/^([\p{L}][\p{L}.'’ -]*?)\s*\(([A-Z]{2,5})\)\s+(Over|Under)\s+(\d+(?:\.\d+)?)\s+(Passing Yards|Passing Yds|Rushing Yards|Rushing Yds|Receiving Yards|Receiving Yds|Receptions|Sacks|Passing Interceptions|Pass Interceptions)(?:\s+([+-]\d{3,5}))?$/iu);
    if(m)x={player:m[1],playerTeam:m[2].toUpperCase(),propType:statTypes[m[5].toLowerCase()],side:m[3].toLowerCase(),line:Number(m[4]),...(m[6]?{odds:Number(m[6])}:{})};
  }
  if(!x||x.player.trim().split(/\s+/).length<2||/\b(over|under)\b/i.test(x.player))return null;
  return {...x,player:x.player.trim(),market:'player_prop',period:'game',description:text,selection:x.player.trim()+' '+x.side[0].toUpperCase()+x.side.slice(1)+' '+x.line+' '+x.propType.replaceAll('_',' ')};
}
export function recoverPlayerProp(input={}){
  if(input.legs?.length||Number(input.leg_count||0)>0||/parlay|teaser/i.test(input.type||''))return null;
  let detail={};try{detail=JSON.parse(input.rawDetailJson||input.raw_detail_json||'{}')}catch{}
  const sources=[input.description,input.rawSelection,input.raw_selection,input.expandedText,input.expanded_text,input.rawRow,input.raw_row,detail?.description_raw,detail?.expanded_panel_raw,detail?.collapsed_row_raw];
  const candidates=sources.filter(x=>typeof x==='string').flatMap(s=>s.split(/\r?\n/)).map(parseLine).filter(Boolean);
  if(!candidates.length)return null;
  const result={...candidates[0]};
  for(const candidate of candidates)for(const key of ['player','playerTeam','propType','side','line','odds','gameText']){
    if(candidate[key]==null)continue;
    if(result[key]!=null&&!same(result[key],candidate[key]))throw Error('Conflicting raw player-prop descriptions; review the original wager');
    result[key]=candidate[key];
  }
  const structured={...input,propType:input.propType||input.prop_type,playerTeam:input.playerTeam||input.player_team};
  for(const key of ['player','playerTeam','propType','side','line','odds'])if(structured[key]!=null&&structured[key]!==''&&result[key]!=null&&!equalField(key,structured[key],result[key]))throw Error('Player-prop '+key+' conflicts with raw description; review the original wager');
  if(input.market&&!['player_prop','unknown','live','future/prop'].includes(input.market.toLowerCase()))throw Error('Player-prop market conflicts with raw description; review the original wager');
  // Existing verified detail wins over display wording; raw recovery fills missing fields.
  return {...result,...(input.description?{description:input.description}:{}),...(input.selection?{selection:input.selection}:{}),...(input.period?{period:input.period}:{})};
}
export function recoverPlayerPropRow(row){
  const fields=recoverPlayerProp(row);if(!fields)return null;
  const out={...row,...fields,prop_type:fields.propType,player_team:fields.playerTeam||row.player_team||'',game_text:row.game_text||fields.gameText||''};
  // Only these two warnings are resolved by a complete, conflict-checked description.
  out.extraction_error=String(row.extraction_error||'').split(';').map(s=>s.trim()).filter(s=>s&&!['Straight bet description missing','Straight bet selection/market not parsed'].includes(s)).join('; ');
  return out;
}
export function liveClassification(input={},previous={}){
  const type=String(input.betOnlineType||input.type||'').trim();
  const explicit=input.isLiveBet??input.is_live_bet;
  if(explicit!=null&&explicit!==''&&![true,false,'true','false'].includes(explicit))throw Error('Invalid live-bet classification');
  const known=typeof explicit==='boolean'?explicit:explicit==='true'?true:explicit==='false'?false:null;
  const typed=/^(?:live|in[- ]play)$/i.test(type)?true:/^pre[- ]?(?:game|match)$/i.test(type)?false:null;
  if(known!==null&&typed!==null&&known!==typed)throw Error('Live-bet classification conflicts with original wager type');
  const value=typed??known;
  if(value!==null&&typeof previous.isLiveBet==='boolean'&&value!==previous.isLiveBet)throw Error('Live-bet classification conflicts with saved wager');
  return value??(typeof previous.isLiveBet==='boolean'?previous.isLiveBet:null);
}

// A compact Future/Prop can contain two requirements despite its source type.
// Require the complete suffix and matching team identities; never discard it.
function compoundFromText(value, parseProp) {
  const text=String(value||'').trim().replace(/^Description:\s*/i,'');
  const m=text.match(/^(.+?)\s*,?\s+to win:\s*([A-Z]{2,5})\s*\(([A-Z]{2,5})\s*@\s*([A-Z]{2,5})\)\s*$/i);
  if(!m)return null;
  const prop=parseProp(m[1]);if(!prop)return null;
  const winner=m[2].toUpperCase(),away=m[3].toUpperCase(),home=m[4].toUpperCase();
  const playerTeam=prop.playerTeam||prop.player_team;
  if(away===home||![away,home].includes(winner)||![away,home].includes(playerTeam))return null;
  const gameText=away+' at '+home;
  return {structure:'same_game_parlay',market:'parlay',gameText,awayTeam:away,homeTeam:home,
    legs:[{...prop,gameText,awayTeam:away,homeTeam:home,legNumber:1},
      {market:'moneyline',selection:winner,period:'game',gameText,awayTeam:away,homeTeam:home,legNumber:2}]};
}

export function recoverCompoundRow(row) {
  if(!/^Future\/Prop$/i.test(row.type||''))return null;
  let detail={};try{detail=JSON.parse(row.raw_detail_json||'{}')}catch{}
  const sources=[row.description,row.raw_selection,row.expanded_text,row.raw_row,detail.description_raw,detail.expanded_panel_raw,detail.collapsed_row_raw];
  const lines=sources.filter(s=>typeof s==='string').flatMap(s=>s.split(/\r?\n/)).filter(s=>/to win:/i.test(s)&&!/^\s*to win:\s*$/i.test(s));
  if(!lines.length)return null;
  const candidates=lines.map(s=>compoundFromText(s,parseLine));
  if(candidates.some(x=>!x))throw Error('Incomplete compound prop/winner description; review both wager conditions');
  const first=candidates[0];
  const terms=x=>JSON.stringify([x.awayTeam,x.homeTeam,x.legs.map(l=>[l.market,l.player,l.playerTeam,l.propType,l.side,l.line,l.selection?.toLowerCase()])]);
  if(candidates.some(x=>terms(x)!==terms(first)))throw Error('Conflicting compound wager descriptions; review both conditions');
  if(row.market&&!['unknown','parlay'].includes(row.market))throw Error('Compound wager conflicts with structured market');
  let legs;try{legs=JSON.parse(row.legs_json||'[]')}catch{throw Error('Unreadable wager legs')}
  if(!Array.isArray(legs)||row.leg_count&&Number(row.leg_count)!==legs.length)throw Error('Leg count does not match');
  if(legs.length){
    const normalized=legs.map(l=>({...l,playerTeam:l.playerTeam||l.player_team,propType:l.propType||l.prop_type}));
    if(terms({...first,legs:normalized})!==terms(first))throw Error('Compound wager conflicts with structured legs');
  }
  const errors=String(row.extraction_error||'').split(';').map(s=>s.trim()).filter(s=>s&&!['Straight bet description missing','Straight bet selection/market not parsed'].includes(s));
  return {...row,...first,game_text:first.gameText,leg_count:2,legs_json:JSON.stringify(first.legs.map((l,i)=>({...legs[i],...l}))),extraction_error:errors.join('; ')};
}
