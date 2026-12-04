/* Approved Midnight presentation. Matching and sportsbook grades stay in the shared modules. */
function displayTeamName(name){return String(name||'').replace(/\bState\b/g,'St.').replace(/\bUniversity\b/g,'Univ.').replace(/\bWestern\b/g,'W.').replace(/\bEastern\b/g,'E.').replace(/\bNorthern\b/g,'N.').replace(/\bSouthern\b/g,'S.')}
var midnightTeamHtml=betTeamHtml;
betTeamHtml=function(c,name,sp){return midnightTeamHtml(c,displayTeamName(name||c&&c.team&&(c.team.displayName||c.team.shortDisplayName)),sp)};
function midnightMatchup(g,sp){var t=teams(g);return '<span class="bet-matchup">'+betTeamHtml(t.away,null,sp)+'<span class="matchup-at">at</span>'+betTeamHtml(t.home,null,sp)+'</span>'}
function midnightGameDetails(g,sp){
  if(!g)return '<div class="sub unmatched">Game details unavailable · no ESPN match</div>';
  if(gs(g)==='pre')return '<div class="kickoff">'+esc(enhancedGameDetail(g))+'</div>';
  var t=teams(g),sit=comp(g).situation||{},poss=String(possessionCompetitorId(g)),live=gs(g)==='in';
  function side(c){var tm=c&&c.team||{},ball=live&&poss&&(poss===String(c&&c.id)||poss===String(tm.id));return (ball?'<span class="poss" role="img" aria-label="Possession">🏈</span> ':'')+esc(tm.abbreviation||displayTeamName(tm.shortDisplayName)||'Team')}
  var score='<div class="score-inset"><span>'+side(t.away)+'</span><b>'+esc(t.away&&t.away.score!=null?t.away.score:'—')+' – '+esc(t.home&&t.home.score!=null?t.home.score:'—')+'</b><span>'+side(t.home)+'</span></div>';
  var dd=sit.shortDownDistanceText||sit.downDistanceText||'',field=sit.possessionText||'',last=sit.lastPlay&&sit.lastPlay.text;
  if(live&&(dd||field||last))score+='<div class="live-detail-row"><span class="down-distance">'+esc(dd)+(field&&dd.indexOf(field)<0?' · '+esc(field):'')+'</span>'+(last?'<span class="lastplay">Last: '+esc(last)+'</span>':'')+'</div>';
  return score+'<div class="game-footer"><span class="game-clock">'+esc(gameClock(g))+'</span><span class="watch-links"><span>'+esc(gameNetwork(g))+'</span>'+gamecastLink(sp,g.id)+'</span></div>';
}
gameCard=function(g,sp){var key=sp+':'+g.id,linked=betsFor(g,sp).length;return '<div class="game '+(gs(g)==='in'?'live':'')+'" data-scoregame="'+esc(g.id)+'"><div class="gh"><div><div class="sub">'+(sp==='nfl'?'NFL':'College')+'</div><b>'+midnightMatchup(g,sp)+'</b></div><div class="game-actions"><button class="star '+(favs.has(key)?'on':'')+'" aria-label="'+(favs.has(key)?'Unstar game':'Star game')+'" data-key="'+esc(key)+'">'+(favs.has(key)?'★':'☆')+'</button><span class="pill '+(gs(g)==='in'?'livepill':'')+'">'+(gs(g)==='in'?'Live':gs(g)==='post'?'Final':'Upcoming')+'</span></div></div>'+midnightGameDetails(g,sp)+(linked?'<button class="bet-linked" onclick="goToBetsForGame(\''+esc(g.id)+'\')">'+linked+' bet'+(linked===1?'':'s')+' · view wagers</button>':'')+'</div>'};
function midnightLegTeam(item,g){
  if(!g)return null;var t=teams(g),candidates=[t.away,t.home].filter(Boolean),sp=TeamMatching.sport(item.sport||item.league)||(/~l:28~/.test(g.uid||'')?'NFL':'College');
  if(isPlayerProp(item)){
    var evidence=playerGameEvidence(item,g);
    // A supplied team is useful before kickoff, but cannot contradict verified identity.
    if(evidence.verified){var verified=candidates.filter(c=>String(c.team&&c.team.id||c.id)===evidence.teamId);return verified.length===1?verified[0]:null}
    if(!evidence.pending)return null;
  }
  var named=item.playerTeam||item.player_team||item.teamName||item.team||(!isPlayerProp(item)?item.selection:'');
  var matched=candidates.filter(c=>named&&TeamMatching.teamMatches(c,named,sp));return matched.length===1?matched[0]:null;
}
function midnightScopeLabel(item){
  if(fullGameScope(item))return '';
  var scope=trackedPeriod(item);return ' · '+(scope?scope.label:'Period: '+String(item.scope||item.period||item.segment||'unverified'));
}
function midnightPropLogo(item,g){
  var team=midnightLegTeam(item,g);return team&&team.team&&team.team.logo?'<img class="logo" alt="'+esc(team.team.displayName||'Team')+'" src="'+esc(team.team.logo)+'">':'';
}
function midnightFlowMatchup(g,sp){var t=teams(g);return '<span class="ticket-matchup">'+betTeamHtml(t.away,null,sp)+' <span class="matchup-at">at</span> '+betTeamHtml(t.home,null,sp)+'</span>'}
function midnightTicketTitle(b){
  var names=[],seen=new Set(),allProps=b.legs.length&&b.legs.every(isPlayerProp);
  function add(c,fallback,sp){var t=c&&c.team||{},full=t.displayName||fallback;if(!full)return;var key=sp+':'+TeamMatching.key(full,sp);if(seen.has(key))return;seen.add(key);names.push(displayTeamName(sp==='NFL'?(t.name||t.shortDisplayName||full):(t.shortDisplayName||t.location||full)));}
  b.legs.forEach(function(l){var item=Object.assign({sport:b.sport},l),g=legGame(l,b),picked=midnightLegTeam(item,g);if(picked)add(picked,null,item.sport);else if(!isPlayerProp(item)&&['spread','moneyline','ml','team_total'].includes(item.market)&&item.selection)add(null,item.selection,item.sport);else if(g){var t=teams(g);add(t.away,null,item.sport);add(t.home,null,item.sport);}else{var pair=TeamMatching.pair(item);if(pair)pair.forEach(function(n){add(null,n,item.sport)});}});
  var shown=names.slice(0,3);while(shown.length>1&&shown.join(', ').length>50)shown.pop();var more=names.length-shown.length,kind=/teaser/i.test(b.structure||b.type||'')?'Teaser':'Parlay';
  return '<span class="ticket-title">'+kind+(shown.length?' · '+shown.map(esc).join(', ')+(allProps?' props':''):'')+(more?' <span class="ticket-more" aria-label="'+more+' more teams">+'+more+' more</span>':'')+'</span>';
}
function midnightLegMatchup(item,g){
  if(!g||isPlayerProp(item))return '';var t=teams(g),picked=midnightLegTeam(item,g),sp=item.sport;
  if(picked){var away=picked===t.away,other=away?t.home:t.away,tm=picked.team||{},full=tm.displayName||tm.shortDisplayName||item.selection,suffix='';
    if(item.market==='spread'&&item.line!=null)suffix=Number(item.line)===0?' PK':' '+(Number(item.line)>0?'+':'')+item.line;
    else if(item.market==='moneyline'||item.market==='ml')suffix=' ML';
    else if(item.market==='team_total')suffix=' — Team total '+(item.side||'')+' '+item.line;
    return '<span class="ticket-matchup">'+betTeamHtml(picked,full+suffix,sp)+' <span class="matchup-at">'+(away?'at':'vs')+'</span> '+betTeamHtml(other,null,sp)+'</span>';
  }
  if(item.market==='total')return midnightFlowMatchup(g,sp)+' <span class="ticket-total">· '+esc(item.side||item.selection||'Total')+' '+esc(item.line)+'</span>';
  return '';
}
function midnightLegProgress(item,g){
  if(item.matchIssue)return item.matchIssue;
  if(!g)return 'Game not matched';
  if(gs(g)==='pre')return isPlayerProp(item)?'Player stats available after kickoff':'Not started';
  var prefix=finalGame(g)?'Final: ':'Current: ';
  if(isPlayerProp(item)){
    var verification=playerGameEvidence(item,g);if(!verification.verified)return verification.issue;
    if(!fullGameScope(item))return 'Period-specific player stats unavailable';
    var e=propEval(item,g);if(e.value==null)return 'Player stat unavailable';
    var units={rushing_receiving_yards:'rush + receiving yds',passing_rushing_tds_gte:'passing + rushing TDs',rushing_yards:'rushing yds',receiving_yards:'receiving yds',passing_yards:'passing yds',receptions:'receptions',passing_tds:'passing TDs',passing_tds_gte:'passing TDs',rushing_tds:'rushing TDs',rushing_tds_gte:'rushing TDs',receiving_tds:'receiving TDs',receiving_tds_gte:'receiving TDs',total_tds:'TDs',total_tds_gte:'TDs',anytime_td:'TDs',passing_interceptions:'pass interceptions'};
    return prefix+e.value+' '+(units[item.propType]||'');
  }
  var t=teams(g),a=t.away&&t.away.score,h=t.home&&t.home.score;
  if(!fullGameScope(item)){var period=periodEvidence(item,g);if(!period||period.upcoming)return 'Period score unavailable';a=period.away;h=period.home;prefix=period.complete?'Final: ':'Current: ';}
  if(a==null||h==null||a===''||h===''||!Number.isFinite(Number(a))||!Number.isFinite(Number(h)))return 'Score unavailable';
  if(item.market==='total')return prefix+(Number(a)+Number(h))+' total points';
  var away=canonicalTeamMatch(t.away,item.selection),home=canonicalTeamMatch(t.home,item.selection);if(away===home)return 'Selected team not matched';
  var points=Number(away?a:h),opponent=Number(away?h:a);
  if(item.market==='team_total')return prefix+points+' team points';
  if(item.market==='moneyline'||item.market==='ml'){var margin=points-opponent;return margin===0?'Tied':(margin>0?'Ahead by ':'Behind by ')+Math.abs(margin);}
  if(item.market==='spread'&&item.line!=null){var cushion=points-opponent+Number(item.line);return cushion===0?'At the spread':(cushion>0?'Covering by ':'Below spread by ')+Math.abs(cushion);}
  return 'Progress unavailable';
}
legHtml=function(l,b){var item=teamPointsItem(Object.assign({sport:b.sport},l)),g=legGame(l,b),st=legDisplayStatus(l,b),closed=['won','lost','push'].includes(st),team=midnightLegTeam(item,g),label={won:'Won',lost:'Lost',push:'Push',live:'Live',pending:'Upcoming',unavailable:'Review'}[st]||'Upcoming';
  var requirement=isPlayerProp(item)?propRequirement(item):item.market==='team_total'?item.selection+' — Team total '+item.side+' '+item.line:legRequirement(item);
  var scopeLabel=midnightScopeLabel(item);requirement+=scopeLabel;
  var logo=team&&team.team&&team.team.logo?'<img class="logo" alt="'+esc(team.team.displayName||'Team')+'" src="'+esc(team.team.logo)+'">':'';
  var matchup=midnightLegMatchup(item,g),primary=matchup?'<span>'+matchup+esc(scopeLabel)+'</span>':logo+'<span>'+esc(requirement)+'</span>';
  return '<div class="leg"><div><div class="legmain">'+primary+'</div><div class="grading-evidence leg-progress">'+esc(midnightLegProgress(item,g))+'</div></div><div class="status-pack"><span class="legstatus '+st+'">'+label+'</span>'+(!closed?wagerBars(item,g):'')+'</div></div>';
};
betCard=function(b){var g=findGame(b),hasLegs=(b.legs||[]).length,closed=authoritativeResult(b)||parlayAutoResult(b)||result(b,g),id='m'+String(b.betId).replace(/[^a-zA-Z0-9]/g,''),legsId='l'+String(b.betId).replace(/[^a-zA-Z0-9]/g,'');
  var linked=hasLegs?sortedLegs(b).map(function(l){return l.matchIssue?null:legGame(l,b)}).filter(Boolean):[],common=linked.length===hasLegs&&linked.length&&linked.every(function(x){return String(x.id)===String(linked[0].id)})?linked[0]:null;
  if(hasLegs)g=common;
  var title=hasLegs?midnightTicketTitle(b):compactBetLine(b,g,b.sport),prop=isPlayerProp(b)&&!hasLegs;
  var pick=prop?'<div class="pick legmain">'+midnightPropLogo(b,g)+'<span>'+esc(propRequirement(b)+midnightScopeLabel(b))+'</span></div>':'';
  var evidence=!hasLegs&&(closed||finalGame(g)||prop||!fullGameScope(b))?'<div class="grading-evidence">'+esc(gradingEvidence(b,g))+'</div>':'';
  var html='<div class="card '+(betState(b,g)==='live'?'live':'')+'" data-gameid="'+esc(g&&g.id||betGameId(b))+'"><div class="top"><div><b>'+title+'</b></div><div class="status-pack"><button class="status-button" aria-label="Change wager status" onclick="toggleM(\''+id+'\')">'+pill(b,g)+'</button>'+(!closed?wagerBars(b,g):'')+'</div></div>'+pick+'<div class="wager-meta-row"><span class="sub">'+esc(b.sport||'Other')+' · '+esc(displayBetType(b))+'</span><span class="money">'+resultsMoney(Number(b.risk||0))+' risk → '+resultsMoney(Number(b.toWin||0))+' to win</span></div>'+(hasLegs&&!g?'':midnightGameDetails(g,b.sport))+evidence+(hasLegs?'<button class="expand" aria-controls="'+legsId+'" onclick="toggleLegs(\''+legsId+'\')">'+hasLegs+' legs</button><div class="legs" id="'+legsId+'">'+(g?'<div class="ticket-shared-matchup">'+midnightFlowMatchup(g,b.sport)+'</div>':'')+sortedLegs(b).map(function(l){return legHtml(l,b)}).join('')+'</div>':'')+'<div class="manual" id="'+id+'">'+['won','lost','push','auto'].map(function(s){return '<button onclick="setOv(\''+esc(b.betId)+'\',\''+s+'\')">'+s.charAt(0).toUpperCase()+s.slice(1)+'</button>'}).join('')+'</div></div>';
  if(!canManualGrade(b,g))html=html.replace(/<button class="status-button"[^>]*>([\s\S]*?)<\/button>/,'<span>$1</span>').replace(/<div class="manual"[\s\S]*?<\/div>/,'');
  return html;
};
var midnightPill=pill; pill=function(b,g){return midnightPill(b,g).replace(/>WON/i,'><span aria-hidden="true">✓</span> Won').replace(/>LOST/i,'><span aria-hidden="true">✕</span> Lost')};
var midnightRenderBets=renderBets;
renderBets=function(){midnightRenderBets();var root=document.querySelector('#bets .summary');if(!root)return;var rows=S.bets.filter(function(b){return betSportMatches(b,betSport)}),a={w:0,l:0,p:0,net:0,open:0,risk:0,win:0};rows.forEach(function(b){var r=authoritativeResult(b)||parlayAutoResult(b)||result(b,findGame(b));if(r==='won'){a.w++;a.net+=profit(b)}else if(r==='lost'){a.l++;a.net-=Number(b.risk||0)}else if(r==='push')a.p++;else{a.open++;a.risk+=Number(b.risk||0);a.win+=Number(b.toWin||0)}});root.innerHTML='<div class="metric"><span>Total bets</span><b>'+rows.length+'</b><small>'+a.w+'–'+a.l+'–'+a.p+'</small></div><div class="metric"><span>Open bets</span><b>'+a.open+'</b><small>still in play</small></div><div class="metric '+(a.net>=0?'positive':'negative')+'"><span>Settled P/L</span><b>'+resultsMoney(a.net,true)+'</b></div><div class="metric exposure"><span>Open exposure</span><div><strong>'+resultsMoney(a.risk)+'</strong> at risk</div><div>to win <strong>'+resultsMoney(a.win)+'</strong></div></div>'};
var midnightTabs=renderTabs;renderTabs=function(){midnightTabs();['betImport','betLogout'].forEach(function(id){var e=document.getElementById(id);if(e)e.style.display=tab==='bets'?'':'none'});if(tab==='results')document.getElementById('toolbar').style.display='none';var view=document.getElementById(tab);if(view){view.classList.toggle('midnight-enter',true);setTimeout(function(){view.classList.toggle('midnight-enter',false)},1200)}};
renderAll();renderTabs();
