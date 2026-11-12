(async () => {
  // Porterhaus BetOnline exporter v2026.11.12.2 — verified detail retries and independent live classification
  // Based on BetOnline-export-fixed-2026-11-12.txt emailed November 12, 2026.
  // Hardened row expansion, complete player-prop requirements, raw-data
  // preservation, duplicate-looking wager handling, and parser regressions.
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const clean = s =>
    (s || "")
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\n\s*\n+/g, "\n")
      .trim();

  const csvEscape = v => {
    v = v == null ? "" : String(v);
    return `"${v.replace(/"/g, '""')}"`;
  };

  const isVisible = el => {
    if (!el) return false;

    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);

    return (
      r.width > 0 &&
      r.height > 0 &&
      cs.display !== "none" &&
      cs.visibility !== "hidden"
    );
  };

  const detailSelector = name =>
    `[data-testid="table-bet-history-row-detail-${name}-value"]`;

  function visibleElement(selector) {
    return [...document.querySelectorAll(selector)].find(isVisible) || null;
  }

  function detailValue(name) {
    return clean(
      visibleElement(detailSelector(name))?.innerText || ""
    );
  }

  function visibleBetId() {
    return detailValue("bet-id");
  }

  function getExpandButtons() {
    return [
      ...document.querySelectorAll(
        'button[aria-label="expand row"]'
      )
    ].filter(isVisible);
  }

  function getVisibleCollapseButton() {
    return [
      ...document.querySelectorAll(
        'button[aria-label="collapse row"]'
      )
    ].find(isVisible) || null;
  }

  function getCollapsedRowText(btn) {
    let el = btn;

    for (let i = 0; i < 12 && el; i++) {
      const txt = clean(el.innerText);

      if (
        /\$\d/.test(txt) &&
        /\b(WON|LOST|PENDING|PUSH|VOID|CANCELLED|OPEN)\b/i.test(txt)
      ) {
        return txt;
      }

      el = el.parentElement;
    }

    return "";
  }

  async function waitFor(test, timeout = 5000) {
    const start = Date.now();

    while (Date.now() - start < timeout) {
      try {
        if (test()) return true;
      } catch {}

      await sleep(75);
    }

    return false;
  }

  function getDetailRoot() {
    const idEl = visibleElement(detailSelector("bet-id"));

    if (!idEl) return null;

    let el = idEl;

    for (let i = 0; i < 16 && el; i++, el = el.parentElement) {
      const txt = clean(el.innerText);

      if (
        txt.includes(visibleBetId()) &&
        /Accepted Date:/i.test(txt) &&
        txt.length > 40
      ) {
        return el;
      }
    }

    return idEl.parentElement;
  }

  function collectExpandedText() {
    const root = getDetailRoot();
    return root ? clean(root.innerText) : "";
  }

  function collectAllVisibleTextNearDetail() {
    const root = getDetailRoot();
    if (!root) return "";
    let el = root, best = clean(root.innerText);
    // Stop at the nearest complete detail panel. Never collect the whole
    // page or another expanded bet's legs.
    for (let i = 0; i < 10 && el; i++, el = el.parentElement) {
      if (/^(BODY|HTML)$/.test(el.tagName || '')) break;
      const visibleIds = [...el.querySelectorAll(detailSelector("bet-id"))].filter(isVisible);
      if (visibleIds.length > 1) break;
      // Do not ascend into the history table and collect other wager rows.
      const rowControls = [...el.querySelectorAll('button[aria-label="expand row"],button[aria-label="collapse row"]')].filter(isVisible);
      if (rowControls.length > 1) break;
      const txt = clean(el.innerText);
      if (/Description:/i.test(txt) && /Accepted Date:/i.test(txt)) best = txt;
    }
    return best;
  }

  function normalizeHalfChars(s) {
    return String(s || "")
      .replace(/½/g, ".5")
      .replace(/¼/g, ".25")
      .replace(/¾/g, ".75")
      .replace(/([+-])\.(\d+)/g, (_, sign, digits) => sign + "0." + digits);
  }

  function numberFromText(s) {
    const m = normalizeHalfChars(s)
      .match(/([+-]?\d+(?:\.\d+)?)/);

    return m ? Number(m[1]) : null;
  }

  function parseOdds(text) {
    const matches = [
      ...String(text || "").matchAll(/([+-]\d{3,5})\b/g)
    ];

    if (!matches.length) return null;

    return Number(
      matches[matches.length - 1][1]
    );
  }

  /*
   * Removes text that BetOnline appends to the final SGP leg.
   */
  function stripBetSummary(text) {
    return clean(
      String(text || "")
        .replace(
          /\n?\s*Same Game Parlay\s+\$[\d,.]+\s+\$[\d,.]+\s+(?:WON|LOST|PENDING|PUSH|VOID|CANCELLED).*$/i,
          ""
        )
        .replace(
          /\n?\s*Parlay\s+\$[\d,.]+\s+\$[\d,.]+\s+(?:WON|LOST|PENDING|PUSH|VOID|CANCELLED).*$/i,
          ""
        )
    );
  }

  function stripGameSuffix(s) {
    return clean(
      stripBetSummary(s)
        .replace(/\(Game\)\s*$/i, "")
    );
  }

  function classifyStat(stat) {
    const s = clean(stat).toLowerCase();

    if (/^sacks?$/i.test(s)) return "sacks";
    if (/rushing yds|rushing yards/.test(s)) {
      return "rushing_yards";
    }

    if (/receiving yds|receiving yards/.test(s)) {
      return "receiving_yards";
    }

    if (/passing yds|passing yards/.test(s)) {
      return "passing_yards";
    }

    if (/receptions/.test(s)) {
      return "receptions";
    }

    if (/pass interceptions|passing interceptions/.test(s)) {
      return "passing_interceptions";
    }

    if (/passing tds|passing touchdowns/.test(s)) {
      return "passing_tds";
    }

    return "player_stat";
  }

  function parseSgpLeg(raw) {
    const text = stripGameSuffix(raw);

    const leg = {
      raw: text,
      market: "unknown",
      selection: "",
      player: "",
      prop_type: "",
      side: "",
      line: null,
      odds: parseOdds(text)
    };

    /*
     * Moneyline
     */
    let m = text.match(
      /Money\s*line\s*-\s*(.+)$/i
    );

    if (m) {
      leg.market = "moneyline";
      leg.selection = clean(m[1]);

      return leg;
    }

    /*
     * Anytime TD
     */
    m = text.match(
      /Player TDs\s*-\s*(.+?)\s+Score anytime$/i
    );

    if (m) {
      leg.market = "player_prop";
      leg.player = clean(m[1]);
      leg.prop_type = "anytime_td";
      leg.selection = `${leg.player} score TD`;

      return leg;
    }

    /*
     * 2+ Passing TDs
     */
    m = text.match(
      /Player stats\s*-\s*(.+?)\s+(\d+)\+\s+Passing TDs thrown$/i
    );

    if (m) {
      leg.market = "player_prop";
      leg.player = clean(m[1]);
      leg.prop_type = "passing_tds_gte";
      leg.line = Number(m[2]);
      leg.selection =
        `${leg.player} ${m[2]}+ passing TDs`;

      return leg;
    }

    /*
     * Generic threshold:
     *
     * Jadarian Price 50+ Rushing yds
     * Drake Maye 1+ Pass interceptions
     */
    m = text.match(
      /Player stats\s*-\s*(.+?)\s+(\d+(?:\.\d+)?)\+\s+(.+)$/i
    );

    if (m) {
      leg.market = "player_prop";
      leg.player = clean(m[1]);
      leg.line = Number(m[2]);
      leg.prop_type = classifyStat(m[3]) === "sacks" ? "sacks_gte" : classifyStat(m[3]);
      leg.side = "gte";
      leg.selection =
        `${leg.player} ${m[2]}+ ${clean(m[3])}`;

      return leg;
    }

    /*
     * Generic Over/Under player stat.
     */
    m = text.match(
      /Player stats\s*-\s*(.+?)\s+(over|under)\s+([\d¼½¾.]+)\s+(.+)$/i
    );

    if (m) {
      leg.market = "player_prop";
      leg.player = clean(m[1]);
      leg.side = m[2].toLowerCase();
      leg.line = numberFromText(m[3]);
      leg.prop_type = classifyStat(m[4]);

      leg.selection =
        `${leg.player} ${leg.side} ${normalizeHalfChars(m[3])} ${clean(m[4])}`;

      return leg;
    }

    /*
     * Fallback player prop.
     */
    m = text.match(
      /Player stats\s*-\s*(.+)$/i
    );

    if (m) {
      leg.market = "player_prop";
      leg.selection = clean(m[1]);

      return leg;
    }

    leg.selection = text;

    return leg;
  }

  function parseSgp(rawRow) {
    const parts =
      String(rawRow || "")
        .split("|")
        .map(clean)
        .filter(Boolean);

    if (parts.length < 2) {
      return {
        game_text: "",
        legs: []
      };
    }

    const first = parts[0];

    const gameMatch =
      first.match(
        /FOOTBALL\s*-\s*(?:NCAA|NFL)\s*-\s*(.+)$/i
      );

    const gameText =
      gameMatch
        ? clean(gameMatch[1])
        : first;

    const legs =
      parts
        .slice(1)
        .map(stripBetSummary)
        .filter(Boolean)
        .map(parseSgpLeg);

    return {
      game_text: gameText,
      legs
    };
  }

  /*
   * Parse away/home from:
   * Oklahoma vs Michigan
   */
  function parseVsMatchup(text) {
    const m =
      clean(text).match(
        /^(.+?)\s+vs\s+(.+)$/i
      );

    if (!m) {
      return {
        away_team: "",
        home_team: ""
      };
    }

    return {
      away_team: clean(m[1]),
      home_team: clean(m[2])
    };
  }

  function humanizePropSelection(player, side, line, stat) {
    const p = clean(player);
    const s = clean(stat);
    if (!p) return "";
    if (side === "anytime_td") return `${p} score TD`;
    if (side === "gte") return `${p} ${line}+ ${s}`;
    if ((side === "over" || side === "under") && line != null) {
      return `${p} ${side === "over" ? "Over" : "Under"} ${line} ${s}`;
    }
    return clean(`${p} ${s}`);
  }

  function parseGamePropDescription(value) {
    const text=String(value||'').normalize('NFC').replace(/[\u2010-\u2015\u2212]/g,'-').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/^Description:\s*/i,'');
    const stat='(Rushing (?:Yards|Yds)|Receiving (?:Yards|Yds)|Passing (?:Yards|Yds)|Receptions?|(?:Pass|Passing) Interceptions?|Sacks?)';
    const number='(\\d+(?:\\.\\d+)?|\\d*\\s*[¼½¾])';
    const type=s=>/^sack/i.test(s)?'sacks':/interception/i.test(s)?'passing_interceptions':/^rush/i.test(s)?'rushing_yards':/^receiv/i.test(s)?'receiving_yards':/^pass/i.test(s)?'passing_yards':'receptions';
    const labels={sacks:'Sacks',rushing_yards:'Rushing Yards',receiving_yards:'Receiving Yards',passing_yards:'Passing Yards',receptions:'Receptions',passing_interceptions:'Pass Interceptions'};
    const threshold=text.match(new RegExp('^(.+?)\\s+\\(\\s*([A-Z]{2,5})\\s*\\)\\s+(\\d+)\\+\\s+'+stat+'(?:\\s+([+-]\\s*\\d{3,5}))?\\s*$','i'));
    if(threshold){
      const player=threshold[1].trim(),minimum=Number(threshold[3]),prop_type=type(threshold[4]);
      if(!/^[\p{L}.' -]+$/u.test(player)||player.split(/\s+/).length<2||/\b(?:over|under)\b/i.test(player)||!Number.isSafeInteger(minimum))return null;
      // Integer counting/yardage thresholds: 51+ wins at 51, equivalent to Over 50.5.
      return {market:'player_prop',player,player_team:threshold[2].toUpperCase(),prop_type:prop_type==='sacks'?'sacks_gte':prop_type,side:prop_type==='sacks'?'gte':'over',line:prop_type==='sacks'?minimum:minimum-.5,odds:threshold[5]?Number(threshold[5].replace(/\s/g,'')):null,selection:player+' '+minimum+'+ '+labels[prop_type],period:'game',raw_selection:text};
    }
    const compact=text.match(new RegExp('^(.+?)\\s+\\(\\s*([A-Z]{2,5})\\s*\\)\\s+(Over|Under)\\s+'+number+'\\s+'+stat+'(?:\\s+([+-]\\s*\\d{3,5}))?\\s*$','i'));
    if(compact){
      const player=compact[1].trim();
      if(!/^[\p{L}.' -]+$/u.test(player)||player.split(/\s+/).length<2||/\b(?:over|under)\b/i.test(player))return null;
      const token=compact[4].replace(/\s/g,''),fraction=token.match(/^([0-9]*)([¼½¾])$/);
      const line=fraction?Number(fraction[1]||0)+({'¼':.25,'½':.5,'¾':.75}[fraction[2]]):Number(token);
      if(!Number.isFinite(line)||line<0)return null;
      const side=compact[3].toLowerCase(),stat=compact[5],prop_type=type(stat);
      const label=labels[prop_type];
      return {market:'player_prop',player,player_team:compact[2].toUpperCase(),prop_type,side,line,odds:compact[6]?Number(compact[6].replace(/\s/g,'')):null,
        selection:player+' '+(side==='over'?'Over':'Under')+' '+line+' '+label,period:'game',raw_selection:text};
    }
    const pattern=new RegExp('^(NFL|NCAA|NCAAF)\\s+Game\\s+Props\\s*-\\s*(.+?)\\s+(?:@|at|vs\\.?)\\s+(.+?)\\s*-\\s*(.+?)\\s+(?:\\(\\s*([A-Z]{2,5})\\s*\\)|([A-Z]{2,5}))\\s+'+stat+'\\s*-\\s*(Over|Under)\\s+'+number+'\\s+'+stat+'(?:\\s+([+-]\\s*\\d{3,5}))?\\s*$','i');
    const m=text.match(pattern);if(!m)return null;
    if(type(m[7])!==type(m[10]))return null;
    const away=m[2].trim(),home=m[3].trim(),player=m[4].trim();
    if(!/^[\p{L}.' -]+$/u.test(player)||player.split(/\s+/).length<2||!/[\p{L}]/u.test(away)||!/[\p{L}]/u.test(home)||away.toLowerCase()===home.toLowerCase()||/\b(?:over|under)\b/i.test(player))return null;
    const token=m[9].replace(/\s/g,''),fraction=token.match(/^([0-9]*)([¼½¾])$/);
    const line=fraction?Number(fraction[1]||0)+({'¼':.25,'½':.5,'¾':.75}[fraction[2]]):Number(token);
    if(!Number.isFinite(line)||line<0)return null;
    const side=m[8].toLowerCase(),prop_type=type(m[7]),sport=m[1].toUpperCase()==='NFL'?'NFL':'College';
    const label=labels[prop_type];
    return {market:'player_prop',player,prop_type,side,line,odds:m[11]?Number(m[11].replace(/\s/g,'')):null,
      selection:player+' '+(side==='over'?'Over':'Under')+' '+line+' '+label,
      game_text:away+' vs '+home,sport,league:sport==='NFL'?'NFL':'NCAA',period:'game',raw_selection:text};
  }

  function parsePlayerPropText(text) {
    const source = stripGameSuffix(clean(text));
    let m;

    // Live BetOnline format: "BRONCOS at PANTHERS - Total Passing Yards by Bo Nix - UNDER 228.5".
    // The "by [player]" form is distinct from the existing "[player] TOTAL ..." form.
    // Anchor to the market delimiter so matchup names never become part of the player.
    const byPlayer = source.replace(/^Mobile\s*-\s*/i, "").match(
      /(?:^|\s+-\s+)Total\s+(Passing|Rushing|Receiving)\s+Yards\s+by\s+([\p{L}][\p{L}.'’ -]*?)\s+-\s+(Over|Under)\s+(\d+(?:\.\d+)?|\d*\s*[¼½¾])(?:\s+([+-]\d{3,5}))?\s*$/iu
    );
    if (byPlayer) {
      const stat = byPlayer[1][0].toUpperCase() + byPlayer[1].slice(1).toLowerCase() + " Yards";
      const player = clean(byPlayer[2]);
      const side = byPlayer[3].toLowerCase();
      const line = numberFromText(byPlayer[4]);
      if (player.split(/\s+/).length >= 2 && Number.isFinite(line) && line >= 0) {
        return {
          market: "player_prop", player, prop_type: classifyStat(stat),
          side, line, odds: byPlayer[5] ? Number(byPlayer[5]) : null,
          selection: humanizePropSelection(player, side, line, stat),
          period: "game", raw_selection: source
        };
      }
    }

    const gameProp = parseGamePropDescription(source);
    if (gameProp) return gameProp;

    // Recover compact player props even when BetOnline's expanded Description
    // data-testid is empty. Strictly match the complete wager line only.
    for (const rawLine of source.split("\n")) {
      const compactLine = clean(rawLine).replace(/^Description:\s*/i, "");
      const m = compactLine.match(/^([A-Za-z.'’ -]+?)\s*\(([A-Z]{2,5})\)\s+(Over|Under)\s+(\d+(?:\.\d+)?)\s+(Rushing|Receiving|Passing)\s+(Yards|Yds)$/i);
      if (!m) continue;
      const player=clean(m[1]),side=m[3].toLowerCase(),line=Number(m[4]);
      const stat=m[5]+' Yards',prop_type=classifyStat(stat);
      return {market:'player_prop',player,player_team:m[2],prop_type,side,line,odds:null,
        selection:humanizePropSelection(player,side,line,stat),period:'game',raw_selection:compactLine};
    }

    // BetOnline SGP wording: Player TDs - Travis Kelce Score anytime
    m = source.match(/Player TDs\s*-\s*(.+?)\s+Score anytime\b/i);
    if (m) {
      const player = clean(m[1]);
      return {
        market: "player_prop", player, prop_type: "anytime_td",
        side: "anytime_td", line: null, odds: parseOdds(source),
        selection: humanizePropSelection(player, "anytime_td", null, "TD"),
        raw_selection: source
      };
    }

    // Straight/detail wording variants such as:
    // TRAVIS KELCE ... TO SCORE A TOUCHDOWN / ANYTIME TOUCHDOWN
    m = source.match(/(?:Player\s+TDs?\s*-\s*)?(.+?)\s+(?:to\s+)?(?:score\s+(?:a\s+)?touchdown|anytime\s+(?:TD|touchdown))\b/i);
    if (m) {
      const player = clean(m[1].replace(/^.*?-\s*/, ""));
      return {
        market: "player_prop", player, prop_type: "anytime_td",
        side: "anytime_td", line: null, odds: parseOdds(source),
        selection: humanizePropSelection(player, "anytime_td", null, "TD"),
        raw_selection: source
      };
    }

    // Player stats - Swift over 49.5 Rushing yds
    m = source.match(/Player stats\s*-\s*(.+?)\s+(over|under)\s+([\d¼½¾.]+)\s+(.+?)(?:\s+[+-]\d{3,5})?$/i);
    if (m) {
      const player = clean(m[1]);
      const side = m[2].toLowerCase();
      const line = numberFromText(m[3]);
      const stat = clean(m[4]);
      return {
        market: "player_prop", player, prop_type: classifyStat(stat),
        side, line, odds: parseOdds(source),
        selection: humanizePropSelection(player, side, line, stat),
        raw_selection: source
      };
    }

    // Common straight-bet wording:
    // D'ANDRE SWIFT (CHI) TOTAL RUSHING YARDS - Over 49.5
    m = source.match(/(.+?)(?:\s+\([A-Z]{2,4}\))?\s+TOTAL\s+(RUSHING|RECEIVING|PASSING)\s+YARDS\s*-\s*(Over|Under)\s+([\d¼½¾.]+)/i);
    if (m) {
      const player = clean(m[1].replace(/^.*?-\s*/, ""));
      const stat = `${m[2][0].toUpperCase()}${m[2].slice(1).toLowerCase()} Yards`;
      const side = m[3].toLowerCase();
      const line = numberFromText(m[4]);
      return {
        market: "player_prop", player, prop_type: classifyStat(stat),
        side, line, odds: parseOdds(source),
        selection: humanizePropSelection(player, side, line, stat),
        raw_selection: source
      };
    }

    // Receptions wording.
    m = source.match(/(.+?)(?:\s+\([A-Z]{2,4}\))?\s+TOTAL\s+RECEPTIONS\s*-\s*(Over|Under)\s+([\d¼½¾.]+)/i);
    if (m) {
      const player = clean(m[1].replace(/^.*?-\s*/, ""));
      const side = m[2].toLowerCase();
      const line = numberFromText(m[3]);
      return {
        market: "player_prop", player, prop_type: "receptions",
        side, line, odds: parseOdds(source),
        selection: humanizePropSelection(player, side, line, "Receptions"),
        raw_selection: source
      };
    }

    // Threshold wording: Player stats - X 50+ Rushing yds
    m = source.match(/Player stats\s*-\s*(.+?)\s+(\d+(?:\.\d+)?)\+\s+(.+)$/i);
    if (m) {
      const player = clean(m[1]);
      const line = Number(m[2]);
      const stat = clean(m[3]);
      return {
        market: "player_prop", player, prop_type: classifyStat(stat) === "sacks" ? "sacks_gte" : classifyStat(stat),
        side: "gte", line, odds: parseOdds(source),
        selection: humanizePropSelection(player, "gte", line, stat),
        raw_selection: source
      };
    }

    return null;
  }

  function parseRaceToPoints(text) {
    const source = clean(text);
    const m = source.match(/Race\s+To\s+(\d+)\s+Points?(?:\s*\([^)]*\))?\s*-\s*([A-Za-z .'-]+)/i);
    if (!m) return null;
    return {
      market: "race_to_points",
      selection: clean(m[2]),
      side: "",
      line: Number(m[1]),
      odds: parseOdds(source),
      period: "game",
      raw_selection: source
    };
  }

  function parseLiveSelection(text) {
    const periods = {
      "1st half": "first_half", "2nd half": "second_half",
      "1st quarter": "first_quarter", "2nd quarter": "second_quarter",
      "3rd quarter": "third_quarter", "4th quarter": "fourth_quarter",
      "game": "game"
    };
    for (const raw of clean(text).split("\n")) {
      const source = clean(raw).replace(/^Mobile\s*-\s*/i, "");
      const m = source.match(/^(.+?\s+at\s+.+?)\s+-\s+(Total|Moneyline|Side)(?:\s*\[([^\]]+)\])?\s+-\s+(.+)$/i);
      if (!m) continue;
      const period = m[3] ? periods[clean(m[3]).toLowerCase()] : "game";
      if (!period) continue;
      const out = {market: "", selection: "", side: "", line: null,
        odds: null, period, raw_selection: source};
      let pick;
      if (/^Total$/i.test(m[2])) {
        pick = normalizeHalfChars(m[4]).match(/^(over|under)\s+(\d+(?:\.\d+)?)(?:\s+([+-]\d{3,5}))?$/i);
        if (!pick) continue;
        out.market = "total";
        out.selection = out.side = pick[1].toLowerCase();
        out.line = Number(pick[2]);
        out.odds = pick[3] ? Number(pick[3]) : null;
      } else if (/^Side$/i.test(m[2])) {
        pick = normalizeHalfChars(m[4]).match(/^(.+?)\s+([+-]\d+(?:\.\d+)?)(?:\s+([+-]\d{3,5}))?$/);
        if (!pick) continue;
        out.market = "spread";
        out.selection = clean(pick[1]);
        out.line = Number(pick[2]);
        out.odds = pick[3] ? Number(pick[3]) : null;
      } else {
        pick = m[4].match(/^(.+?)(?:\s+([+-]\d{3,5}))?$/);
        out.market = "moneyline";
        out.selection = clean(pick[1]);
        out.odds = pick[2] ? Number(pick[2]) : null;
      }
      return out;
    }
    return null;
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

  function parseStraightFromSources(description, rawRow, expandedText, type) {
    const sources = [description, expandedText, rawRow].map(clean).filter(Boolean);

    for (const source of [expandedText, description, rawRow].map(clean).filter(Boolean)) {
      const detail = source.replace(/\s+/g, " ").match(/Football\s*-\s*(?:NFL|NCAA)\s*-\s*([^|]+?)\s*-\s*Team Total\s*\|\s*([^|]+)/i);
      if (detail) {
        const parsed = parseTraditionalSelection(detail[2], "Team Total");
        if (parsed.market === "team_total") return {...parsed, game_text: clean(detail[1])};
      }
      for (const line of source.split("\n")) {
        const candidate = clean(line).replace(/^Description:\s*/i, "").replace(/^FOOTBALL\s*-\s*/i, "");
        if (!/team\s+total/i.test(candidate) && !/^team\s+total$/i.test(clean(type))) continue;
        const parsed = parseTraditionalSelection(candidate, type);
        if (parsed.market === "team_total") return parsed;
      }
    }

    for (const source of sources) {
      const prop = parsePlayerPropText(source);
      if (prop) return {...prop, period: "game"};
      const race = parseRaceToPoints(source);
      if (race) return race;
      if (/^Live$/i.test(clean(type))) {
        const live = parseLiveSelection(source);
        if (live) return live;
      }
    }

    const collapsed = parseCollapsedStraight(rawRow, type);
    return {
      market: collapsed.market,
      selection: collapsed.selection,
      side: collapsed.side,
      line: collapsed.line,
      odds: collapsed.odds,
      period: collapsed.period,
      raw_selection: collapsed.raw_selection
    };
  }

  /*
   * Straight bets often have a blank Description in the expanded BetOnline
   * detail panel. Recover the actual wager from the collapsed row instead.
   *
   * Example collapsed row:
   * FOOTBALL - 375 Missouri +5½ -113
   * Spread $40.00 $35.40 PENDING
   */
  function parseCollapsedStraight(rawRow, type) {
    const raw = clean(rawRow);
    const firstLine = raw.split("\n").map(clean).find(line => /^FOOTBALL\s*-/i.test(line)) || "";
    const m = firstLine.match(/^FOOTBALL\s*-\s*(\d+)\s+(.+)$/i);

    if (!m) {
      return {
        rotation: null,
        raw_selection: "",
        description: "",
        market: /^(spread|total|moneyline|parlay|teaser)$/i.test(clean(type)) ? clean(type).toLowerCase() : "unknown",
        selection: "",
        side: "",
        line: null,
        odds: null,
        period: "game"
      };
    }

    const rotation = Number(m[1]);
    const rawSelection = clean(m[2]);
    const parsed = parseTraditionalSelection(`${rotation} ${rawSelection}`, type);

    // Trust BetOnline's Type label when it is more specific than our parser.
    const typeMarket = String(type || "").toLowerCase();
    if (parsed.market !== "team_total" && ["spread", "total", "moneyline"].includes(typeMarket)) {
      parsed.market = typeMarket;
    }

    return {
      rotation,
      raw_selection: rawSelection,
      description: `${rotation} ${normalizeHalfChars(rawSelection)}`,
      market: parsed.market,
      selection: parsed.selection,
      side: parsed.side,
      line: parsed.line,
      odds: parsed.odds,
      period: parsed.period
    };
  }

  /*
   * Traditional parlay selection parser.
   *
   * Examples:
   * 320 Oklahoma/Michigan under 21½ -117 For 1st Half
   * 331 South Florida +3½ -116 For Game
   */
  function parseTraditionalSelection(text, type = "") {
    const normalized =
      normalizeHalfChars(clean(text));

    const out = {
      raw_selection: clean(text),
      market: "unknown",
      selection: "",
      side: "",
      line: null,
      odds: parseOdds(normalized),
      period: "game"
    };

    if (/For 1st Half/i.test(normalized)) {
      out.period = "first_half";
    }

    /*
     * Remove rotation number and period suffix.
     */
    let body =
      normalized
        .replace(/^\d+\s+/, "")
        .replace(/\s+For\s+1st\s+Half.*$/i, "")
        .replace(/\s+For\s+Game.*$/i, "")
        .replace(/\s+buying\s+[+-]?(?:\d+(?:\.\d+)?|\.\d+)\s*$/i, "")
        .trim();

    /*
     * Total:
     * Oklahoma/Michigan under 21.5 -117
     */
    // Team totals must precede generic totals: selection is the TEAM, not "over".
    let m = body.match(/^(.+?)\s+team\s+total\s+(over|under)\s+(\d+(?:\.\d+)?)(?:\s+([+-]\d{3,5}))?$/i);
    if (!m && /^team\s+total$/i.test(clean(type))) {
      m = body.match(/^(.+?)\s+(over|under)\s+(\d+(?:\.\d+)?)(?:\s+([+-]\d{3,5}))?$/i);
    }
    if (m) {
      out.market = "team_total";
      out.selection = clean(m[1]);
      out.side = m[2].toLowerCase();
      out.line = Number(m[3]);
      return out;
    }

    m = body.match(
      /^(.+?)\s+(over|under)\s+(\d+(?:\.\d+)?)\s+([+-]\d{3,5})$/i
    );

    if (m) {
      out.market = "total";
      out.selection = m[2].toLowerCase();
      out.side = m[2].toLowerCase();
      out.line = Number(m[3]);

      return out;
    }

    /*
     * Spread:
     * South Florida +3.5 -116
     * Ohio -2.5 -107
     */
    m = body.match(
      /^(.+?)\s+([+-]\d+(?:\.\d+)?)\s+([+-]\d{3,5})$/i
    );

    if (m) {
      out.market = "spread";
      out.selection = clean(m[1]);
      out.line = Number(m[2]);

      return out;
    }

    /*
     * Pick'em.
     */
    m = body.match(
      /^(.+?)\s+(?:pk|pick|pick'em)\s+([+-]\d{3,5})$/i
    );

    if (m) {
      out.market = "spread";
      out.selection = clean(m[1]);
      out.line = 0;

      return out;
    }

    /*
     * Moneyline fallback.
     */
    m = body.match(
      /^(.+?)\s+([+-]\d{3,5})$/i
    );

    if (m) {
      out.market = "moneyline";
      out.selection = clean(m[1]);

      return out;
    }

    out.selection = body;

    return out;
  }

  /*
   * Parses the detailed traditional-parlay lines we discovered.
   *
   * Example:
   *
   * Football - NCAA - Oklahoma vs Michigan - Parlay |
   * 320 Oklahoma/Michigan under 21½ -117 For 1st Half |
   * 09/12/2026 |
   * 12:00:00 PM (EST) |
   * Won
   */
  function parseTraditionalParlay(text) {
    // InnerText can wrap a single leg over multiple lines. Match records by
    // their complete pipe-delimited fields, not by display line breaks.
    const normalized = String(text || "").replace(/\s+/g, " ").trim();
    const pattern = /Football\s*-\s*(NFL|NCAA)\s*-\s*([^|]+?)\s*-\s*(Parlay|Teaser)\s*\|\s*([^|]+)\|\s*(\d{2}\/\d{2}\/\d{4})\s*\|\s*([^|]+)\|\s*(WON|LOST|PENDING|PUSH|VOID|CANCELLED|OPEN)\b/gi;
    return [...normalized.matchAll(pattern)].map((m, i) => {
      const selection = parseTraditionalSelection(m[4]);
      return {
        leg_number: i + 1, sport: m[1].toUpperCase() === "NFL" ? "NFL" : "College",
        matchup: clean(m[2]), ...parseVsMatchup(m[2]),
        market: selection.market, selection: selection.selection,
        side: selection.side, line: selection.line, odds: selection.odds,
        period: selection.period, event_date: m[5], event_time: clean(m[6]),
        status: m[7].toUpperCase(), espn_event_id: null, raw: m[0]
      };
    });
  }

  // Compact summaries expose selections but NOT opponents, dates or leg results.
  // Never promote them to complete detailed legs or infer the football league.
  function parseCompactParlay(text) {
    const description = String(text || "").replace(/^Description:\s*/i, "")
      .split(/\n(?:Type|Comment|Bet ID|Accepted Date|Graded Date|Risk|To Win|Status):/i)[0];
    const parts = [...description.matchAll(/(?:^|(?:Desktop|Mobile)\s*-\s*)FOOTBALL\s*-\s*(\d+\s+.*?)(?=\s+(?:Desktop|Mobile)\s*-\s*FOOTBALL\s*-|$)/gi)];
    return parts.map((m, i) => ({leg_number:i + 1, ...parseTraditionalSelection(m[1]),
      raw:m[0], incomplete_detail:true}));
  }

  function liveClassification(type) {
    // A historical non-Live label alone does not prove pregame placement.
    if (/^live$/i.test(clean(type))) return true;
    if (/^(pre[- ]?game|pre[- ]?match)$/i.test(clean(type))) return false;
    return null;
  }

  async function readTraditionalPanel({betId, expected, readId, readText, reopen,
    wait = waitFor, attempts = 3}) {
    let best = {text:"", legs:[]};
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt && !await reopen()) break;
      let changed = false;
      await wait(() => {
        if (readId() !== betId) { changed = true; return true; }
        const text = readText();
        const complete = parseTraditionalParlay(text);
        const legs = complete.length ? complete : parseCompactParlay(text);
        const score = list => list.filter(l => !l.incomplete_detail).length * 100 + list.length;
        if (score(legs) > score(best.legs) || !best.text) best = {text, legs};
        return complete.length > 0 && (expected == null || complete.length === expected);
      }, 8000);
      if (changed || readId() !== betId) return {text:"", legs:[], changed:true};
      if (best.legs.length && !best.legs.some(l => l.incomplete_detail) &&
          (expected == null || best.legs.length === expected)) break;
    }
    return best;
  }

  function detectParlayTeamCount(rawRow) {
    const m = String(rawRow || "").match(/(?:Parlay|Teaser)\s*\((\d+)\s+Teams?\)/i);
    return m ? Number(m[1]) : null;
  }

  function multiLegErrors(type, raw, legs) {
    if (!/^(?:parlay|teaser)$/i.test(type) &&
        !/(?:Parlay|Teaser)\s*\(\d+\s+Teams?\)/i.test(raw)) return "";
    const expected = detectParlayTeamCount(raw);
    let error = !legs.length ? "Multi-leg wager details missing; " : "";
    if (expected != null && legs.length !== expected)
      error += `Expected ${expected} legs, parsed ${legs.length}; `;
    if (legs.some(l => l.incomplete_detail))
      error += "Incomplete leg details: matchup, event date/time and individual settlement unavailable; ";
    if (legs.some(l => l.market === "unknown"))
      error += "Unrecognized leg market; ";
    return error;
  }

  async function retryDetail(attempt, pause = sleep) {
    for (let count = 1; count <= 3; count++) {
      try { if (await attempt(count)) return true; }
      catch (error) { console.warn("Detail read failed", error); }
      if (count < 3) {
        console.warn("Detail panel not ready; retrying (" + count + "/3)");
        await pause(500 * count);
      }
    }
    return false;
  }

  function parseLeagueDetails(text) {
    const normalized = String(text || "").replace(/\s+/g, " ");
    const detail = normalized.match(/Football\s*-\s*(NFL|NCAAF?)\s*-\s*([^|]+?)\s*-\s*(?:Spread|Total|Team Total|Moneyline|Parlay|Teaser)\s*\|/i);
    const label = detail?.[1] || normalized.match(/Football\s*-\s*(NFL|NCAAF?)\s*-/i)?.[1] || "";
    const league = label ? (/^NFL$/i.test(label) ? "NFL" : "NCAA") : "";
    return {league, game_text: detail ? clean(detail[2]) : ""};
  }

  function runParserRegressionTests() {
    const fixtures = [
      {
        name: "Bo Nix live passing under - full market, player and line",
        actual: () => {
          const p = parseStraightFromSources("Mobile - BRONCOS at PANTHERS - Total Passing Yards by Bo Nix - UNDER 228.5", "", "", "Live");
          return JSON.stringify([p.market,p.player,p.prop_type,p.selection,p.side,p.line,p.period]);
        },
        expected: JSON.stringify(["player_prop","Bo Nix","passing_yards","Bo Nix Under 228.5 Passing Yards","under",228.5,"game"])
      },
      {
        name: "By-player rushing over keeps odds",
        actual: () => {
          const p = parseStraightFromSources("Mobile - BEARS at PACKERS - Total Rushing Yards by D'Andre Swift - OVER 49.5 -115", "", "", "Live");
          return JSON.stringify([p.player,p.prop_type,p.side,p.line,p.odds]);
        },
        expected: JSON.stringify(["D'Andre Swift","rushing_yards","over",49.5,-115])
      },
      {
        name: "Malformed by-player prop remains unparsed",
        actual: () => String(parsePlayerPropText("Mobile - BRONCOS at PANTHERS - Total Passing Yards by Bo Nix - UNDER")),
        expected: "null"
      },
      {
        name: "Expanded NCAA league and matchup survive line wrapping",
        actual: () => JSON.stringify(parseLeagueDetails("Description:\nFootball - NCAA - Buffalo vs College Opponent - Spread | 335 Buffalo +20½ -110 For Game | 10/10/2026 | Pending")),
        expected: JSON.stringify({league:"NCAA",game_text:"Buffalo vs College Opponent"})
      },
      {
        name: "Expanded NFL remains NFL",
        actual: () => parseLeagueDetails("Football - NFL - Buffalo Bills vs NFL Opponent - Spread | 100 Buffalo -3 -110").league,
        expected: "NFL"
      },
      {
        name: "Detroit team total keeps team and half point",
        actual: () => {
          const p = parseStraightFromSources("277 Detroit Lions team total over 27.5 -130", "10/03/26\nFOOTBALL - 277 Detroit Lions team total over 27½ -130\nTeam Total $40.00 $0.00 LOST", "", "Team Total");
          return JSON.stringify([p.market,p.selection,p.side,p.line,p.odds,p.period]);
        },
        expected: JSON.stringify(["team_total","Detroit Lions","over",27.5,-130,"game"])
      },
      {
        name: "Type label identifies team total without repeated wording",
        actual: () => {
          const p = parseCollapsedStraight("FOOTBALL - 277 Detroit Lions under 14½ -110", "Team Total");
          return JSON.stringify([p.market,p.selection,p.side,p.line]);
        },
        expected: JSON.stringify(["team_total","Detroit Lions","under",14.5])
      },
      {
        name: "First half team total preserves period",
        actual: () => {
          const p = parseTraditionalSelection("277 Detroit Lions team total under 14½ -110 For 1st Half");
          return JSON.stringify([p.market,p.selection,p.side,p.line,p.period]);
        },
        expected: JSON.stringify(["team_total","Detroit Lions","under",14.5,"first_half"])
      },
      {
        name: "SGP anytime TD keeps requirement",
        actual: () => parseSgpLeg("Player TDs - Travis Kelce Score anytime (Game)").selection,
        expected: "Travis Kelce score TD"
      },
      {
        name: "SGP receiving threshold",
        actual: () => parseSgpLeg("Player stats - Colston Loveland 25+ Receiving yds (Game)").selection,
        expected: "Colston Loveland 25+ Receiving yds"
      },
      {
        name: "straight rushing prop",
        actual: () => parsePlayerPropText("D'ANDRE SWIFT (CHI) TOTAL RUSHING YARDS - Over 49.5").selection,
        expected: "D'ANDRE SWIFT Over 49.5 Rushing Yards"
      },
      {
        name: "straight receptions prop",
        actual: () => parsePlayerPropText("TRAVIS KELCE (KC) TOTAL RECEPTIONS - Over 4.5").selection,
        expected: "TRAVIS KELCE Over 4.5 Receptions"
      },
      {
        name: "straight anytime TD",
        actual: () => parsePlayerPropText("TRAVIS KELCE (KC) TO SCORE A TOUCHDOWN").selection,
        expected: "TRAVIS KELCE (KC) score TD"
      },
      {
        name: "first-half total",
        actual: () => {
          const p = parseTraditionalSelection("320 Oklahoma/Michigan under 21½ -117 For 1st Half");
          return `${p.market}|${p.side}|${p.line}|${p.period}`;
        },
        expected: "total|under|21.5|first_half"
      },
      {
        name: "spread",
        actual: () => {
          const p = parseTraditionalSelection("331 South Florida +3½ -116 For Game");
          return `${p.market}|${p.selection}|${p.line}`;
        },
        expected: "spread|South Florida|3.5"
      },
      {
        name: "race to points",
        actual: () => {
          const p = parseRaceToPoints("EAGLES at BEARS - Race To 20 Points (OT Included) - BEARS");
          return `${p.market}|${p.selection}|${p.line}`;
        },
        expected: "race_to_points|BEARS|20"
      },
      {
        name: "traditional teaser/parlay leg count",
        actual: () => parseTraditionalParlay(
          "Football - NFL - A vs B - Teaser | 101 A +7 -110 For Game | 10/03/2026 | 08:00:00 PM (EST) | PENDING " +
          "Football - NFL - C vs D - Teaser | 102 D +8 -110 For Game | 10/03/2026 | 08:30:00 PM (EST) | PENDING"
        ).length,
        expected: 2
      }
    ];

    // Real export regressions: live periods and college player props.
    const exportFixtures = [
  {
    "description": "Mobile - EAGLES at BEARS - Total - OVER 38.5",
    "type": "Live",
    "expected": [
      "total",
      "over",
      "over",
      38.5,
      null,
      "game"
    ]
  },
  {
    "description": "Mobile - RAMS at BRONCOS - Moneyline - RAMS",
    "type": "Live",
    "expected": [
      "moneyline",
      "RAMS",
      "",
      null,
      null,
      "game"
    ]
  },
  {
    "description": "Mobile - RAMS at BRONCOS - Side [1st Half] - RAMS -10.5",
    "type": "Live",
    "expected": [
      "spread",
      "RAMS",
      "",
      -10.5,
      null,
      "first_half"
    ]
  },
  {
    "description": "Mobile - OREGON at USC - Total - OVER 53.5",
    "type": "Live",
    "expected": [
      "total",
      "over",
      "over",
      53.5,
      null,
      "game"
    ]
  },
  {
    "description": "NCAAF Game Props - Oregon @ USC - Dakorien Moore (ORE) Receiving Yards - Over 56½ Receiving Yards -115",
    "type": "Future/Prop",
    "expected": [
      "player_prop",
      "Dakorien Moore Over 56.5 Receiving Yards",
      "over",
      56.5,
      -115,
      "game"
    ]
  },
  {
    "description": "NCAAF Game Props - Oregon @ USC - Evan Stewart (ORE) Receiving Yards - Over 65½ Receiving Yards -115",
    "type": "Future/Prop",
    "expected": [
      "player_prop",
      "Evan Stewart Over 65.5 Receiving Yards",
      "over",
      65.5,
      -115,
      "game"
    ]
  },
  {
    "description": "NCAAF Game Props - Oregon @ USC - Dierre Hill Jr (ORE) Rushing Yards - Over 57½ Rushing Yards -115",
    "type": "Future/Prop",
    "expected": [
      "player_prop",
      "Dierre Hill Jr Over 57.5 Rushing Yards",
      "over",
      57.5,
      -115,
      "game"
    ]
  },
  {
    "description": "NCAAF Game Props - Oregon @ USC - Jordon Davison (ORE) Rushing Yards - Over 68½ Rushing Yards -115",
    "type": "Future/Prop",
    "expected": [
      "player_prop",
      "Jordon Davison Over 68.5 Rushing Yards",
      "over",
      68.5,
      -115,
      "game"
    ]
  },
  {
    "description": "Mobile - HOUSTON at TEXAS TECH - Moneyline - HOUSTON",
    "type": "Live",
    "expected": [
      "moneyline",
      "HOUSTON",
      "",
      null,
      null,
      "game"
    ]
  },
  {
    "description": "Mobile - HOUSTON at TEXAS TECH - Side [3rd Quarter] - HOUSTON +6.5",
    "type": "Live",
    "expected": [
      "spread",
      "HOUSTON",
      "",
      6.5,
      null,
      "third_quarter"
    ]
  }
];
    for (const fixture of exportFixtures) {
      fixtures.push({
        name: fixture.description,
        actual: () => {
          const p = parseStraightFromSources(fixture.description, "", "", fixture.type);
          return JSON.stringify([p.market, p.selection, p.side, p.line, p.odds, p.period]);
        },
        expected: JSON.stringify(fixture.expected)
      });
    }

    for (const team of ['CAR', '(CAR)', '( CAR )']) {
      fixtures.push({name:'Game Props team-code variant '+team,
        actual:()=>{const p=parseStraightFromSources('NFL Game Props - Carolina Panthers @ Green Bay Packers - Bryce Young '+team+' Rushing Yards - Under 10½ Rushing Yards -125','','','Future/Prop');return JSON.stringify([p.player,p.prop_type,p.side,p.line,p.odds,p.league,p.game_text]);},
        expected:JSON.stringify(['Bryce Young','rushing_yards','under',10.5,-125,'NFL','Carolina Panthers vs Green Bay Packers'])});
    }
    fixtures.push({name:'Game Props missing line remains unparsed',actual:()=>String(parseGamePropDescription('NFL Game Props - Carolina Panthers @ Green Bay Packers - Bryce Young CAR Rushing Yards - Under Rushing Yards -125')),expected:'null'});
    fixtures.push({name:'Game Props conflicting stat remains unparsed',actual:()=>String(parseGamePropDescription('NFL Game Props - Carolina Panthers @ Green Bay Packers - Bryce Young CAR Rushing Yards - Under 10½ Passing Yards -125')),expected:'null'});

    for (const odds of [-10000,10000,-99999,99999,-135,-1700]) {
      fixtures.push({name:'Traditional parlay five-digit odds '+odds,
        actual:()=>{const p=parseTraditionalSelection('159 Notre Dame '+(odds>0?'+':'')+odds+' For Game');return JSON.stringify([p.market,p.selection,p.odds]);},
        expected:JSON.stringify(['moneyline','Notre Dame',odds])});
    }
    for (const [player,team,line] of [['Geno Smith','NYJ',6.5],['Dak Prescott','DAL',5.5]]) {
      fixtures.push({name:'Collapsed compact prop '+player,
        actual:()=>{const raw='11/07/26\n'+player+' ('+team+') Under '+line+' Rushing Yards\nFuture/Prop $25.00 $0.00 LOST';
          const p=parseStraightFromSources('',raw,'','Future/Prop');
          return JSON.stringify([p.market,p.player,p.prop_type,p.side,p.line,p.selection]);},
        expected:JSON.stringify(['player_prop',player,'rushing_yards','under',line,player+' Under '+line+' Rushing Yards'])});
    }
    fixtures.push({name:'Compact integer threshold',actual:()=>{const p=parseStraightFromSources('Colston Loveland (CHI) 51+ Receiving Yards','','','Future/Prop');return JSON.stringify([p.prop_type,p.side,p.line]);},expected:JSON.stringify(['receiving_yards','over',50.5])});
    fixtures.push({name:'Compact pass interceptions',actual:()=>{const p=parseStraightFromSources('Sam Darnold (SEA) Over 0.5 Pass Interceptions','','','Future/Prop');return JSON.stringify([p.prop_type,p.side,p.line]);},expected:JSON.stringify(['passing_interceptions','over',0.5])});
    fixtures.push({name:'Malformed compact threshold',actual:()=>String(parseGamePropDescription('Colston Loveland (CHI) 51.5+ Receiving Yards')),expected:'null'});
    fixtures.push({name:'Defensive sacks compact',actual:()=>{const p=parseStraightFromSources('Grady Jarrett (CHI) Over 0.5 Sacks','','','Future/Prop');return JSON.stringify([p.prop_type,p.side,p.line]);},expected:JSON.stringify(['sacks','over',0.5])});
    fixtures.push({name:'Whole sack minimum preserves half sacks',actual:()=>{const p=parseGamePropDescription('Montez Sweat (CHI) 1+ Sacks');return JSON.stringify([p.prop_type,p.side,p.line]);},expected:JSON.stringify(['sacks_gte','gte',1])});
    fixtures.push({name:'SGP sack minimum',actual:()=>parseSgpLeg('Player stats - Montez Sweat 1+ Sacks (Game)').prop_type,expected:'sacks_gte'});
    const failures = [];
    for (const fixture of fixtures) {
      let actual;
      try { actual = fixture.actual(); }
      catch (error) { actual = `THREW: ${error.message}`; }
      if (actual !== fixture.expected) {
        failures.push({test: fixture.name, expected: fixture.expected, actual});
      }
    }

    if (failures.length) {
      console.error("BetOnline parser regression tests FAILED", failures);
    } else {
      console.log(`BetOnline parser regression tests passed (${fixtures.length}/${fixtures.length}).`);
    }
    return failures;
  }

  const parserTestFailures = runParserRegressionTests();

  // Requiring this file in Node exposes pure helpers; it never opens a browser
  // or exports account data. The pasted browser script runs normally.
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {compoundFromText, parseGamePropDescription, parseStraightFromSources, parsePlayerPropText, parseTraditionalParlay,
      parseCompactParlay, multiLegErrors, readTraditionalPanel, liveClassification,
      parseTraditionalSelection, parseSgpLeg, retryDetail, parserTestFailures};
    return;
  }
  if (parserTestFailures.length) throw Error("Parser self-tests failed; export stopped.");

  const processed = new Set();
  const results = [];

  let previousBetId = "";
  let safetyCounter = 0;

  while (safetyCounter < 200) {
    safetyCounter++;

    const alreadyOpen =
      getVisibleCollapseButton();

    if (alreadyOpen) {
      alreadyOpen.click();

      await waitFor(
        () => !visibleBetId(),
        3000
      );

      await sleep(200);
    }

    const buttons =
      getExpandButtons();

    let target = null;
    let targetRaw = "";

    // Do not key rows only by their visible text: two separately placed wagers
    // can be text-identical (we already saw this with duplicate Loveland props).
    // Use the occurrence number among identical visible rows as part of the key.
    const seenOccurrences = new Map();
    let targetKey = "";
    let targetOccurrence = 0;

    for (const btn of buttons) {
      const raw = getCollapsedRowText(btn);
      if (!raw) continue;

      const occurrence = seenOccurrences.get(raw) || 0;
      seenOccurrences.set(raw, occurrence + 1);
      const key = `${raw}@@occurrence=${occurrence}`;

      if (!processed.has(key)) {
        target = btn;
        targetRaw = raw;
        targetKey = key;
        targetOccurrence = occurrence;
        break;
      }
    }

    if (!target) {
      console.log(
        "No unprocessed wager rows remain."
      );
      break;
    }

    processed.add(targetKey);

    target.scrollIntoView({
      block: "center",
      behavior: "instant"
    });

    await sleep(200);

    console.log(
      `Opening wager ${
        results.length + 1
      }: ${targetRaw.substring(0, 100)}`
    );

    const openTargetDetail = async () => {
      const open = getVisibleCollapseButton();
      if (open) {
        open.click();
        if (!await waitFor(() => !visibleBetId(), 5000)) return false;
      }
      // Re-find the row after each render instead of reusing a stale button.
      const matching = getExpandButtons().filter(btn => getCollapsedRowText(btn) === targetRaw);
      const fresh = matching[targetOccurrence] || null;
      if (!fresh) return false;
      fresh.scrollIntoView({block: "center", behavior: "instant"});
      await sleep(250);
      const beforeClickId = visibleBetId();
      fresh.click();
      return waitFor(() => {
        const id = visibleBetId();
        return id && id !== beforeClickId && id !== previousBetId &&
          !!detailValue("accepted-date") && !!detailValue("type");
      }, 8000);
    };
    const loaded = await retryDetail(openTargetDetail);

    if (!loaded) {
      results.push({
        bet_id: "", accepted_date: "", graded_date: "", description: "",
        type: "", risk: "", to_win: "", status: "", comment: "",
        game_text: "", leg_count: "", legs_json: "", parlay_team_count: "",
        expanded_text: "", raw_row: targetRaw, raw_selection: "",
        raw_detail_json: JSON.stringify({collapsed_row_raw: targetRaw}),
        extraction_error: "Detail panel failed to load after 3 attempts"
      });
      continue;
    }

    await sleep(700);

    const currentBetId =
      visibleBetId();

    const type =
      detailValue("type")
        .replace(/^Type:\s*/i, "")
        .trim();

    const expandedDescription =
      detailValue("description")
        .replace(/^Description:\s*/i, "")
        .trim();

    const collapsedStraight =
      parseCollapsedStraight(targetRaw, type);

    // BetOnline frequently leaves Description blank for ordinary straight bets.
    // Prefer the expanded value, but fall back to the collapsed wager row.
    const compactPropSource = [expandedDescription, targetRaw]
      .map(v => parsePlayerPropText(v)).find(Boolean);
    const compactDescription = compactPropSource?.raw_selection || "";
    const description =
      expandedDescription || compactDescription || collapsedStraight.description;

    const compound = /^Future\/Prop$/i.test(type) ? compoundFromText(description, parseGamePropDescription) : null;
    const isSgp =
      /same game parlay/i.test(type) ||
      /same game parlay/i.test(targetRaw);

    const isTraditionalParlay =
      /^(?:parlay|teaser)$/i.test(type) ||
      /(?:Parlay|Teaser)\s*\(\d+\s+Teams?\)/i.test(targetRaw);

    const expandedText =
      collectExpandedText();

    let nearbyText = collectAllVisibleTextNearDetail();

    let gameText = "";
    let legs = [];
    let straightDetails = {
      market: collapsedStraight.market || "",
      selection: collapsedStraight.selection || "",
      side: collapsedStraight.side || "",
      line: collapsedStraight.line,
      odds: collapsedStraight.odds,
      period: collapsedStraight.period || "game",
      raw_selection: collapsedStraight.raw_selection || ""
    };

    if (isSgp) {
      const parsed =
        parseSgp(targetRaw);

      gameText =
        parsed.game_text;

      legs =
        parsed.legs.map((leg, i) => ({
          leg_number: i + 1,
          ...leg,
          espn_event_id: null,
          status: ""
        }));
    }

    if (isTraditionalParlay) {
      const panel = await readTraditionalPanel({
        betId:currentBetId, expected:detectParlayTeamCount(targetRaw),
        readId:visibleBetId, readText:collectAllVisibleTextNearDetail,
        reopen:openTargetDetail
      });
      nearbyText = panel.text;
      legs = panel.legs;
    }

    if (!isSgp && !isTraditionalParlay) {
      straightDetails = parseStraightFromSources(
        description || collapsedStraight.description,
        targetRaw,
        nearbyText || expandedText,
        type
      );
      gameText = straightDetails.game_text || "";
    }

    if(compound){legs=compound.legs;gameText=compound.gameText;straightDetails={market:'parlay',selection:description,period:'game'};}

    // League and opponent live in expanded details, not the abbreviated row.
    // Wait for that description to render independently from the summary.
    if (!isSgp && !isTraditionalParlay) {
      await waitFor(() => {
        if (visibleBetId() !== currentBetId) return false;
        nearbyText = collectAllVisibleTextNearDetail();
        return !!straightDetails.player_team || !!straightDetails.league || /Football\s*-\s*(?:NFL|NCAA|NCAAF)\s*-/i.test(nearbyText);
      }, 5000);
    }
    const leagueDetail = parseLeagueDetails(nearbyText);
    const league = leagueDetail.league || straightDetails.league || "";
    if (!isSgp && !isTraditionalParlay && leagueDetail.game_text) gameText = leagueDetail.game_text;

    const rawDetail = {
      bet_id: currentBetId,
      accepted_date: detailValue("accepted-date"),
      graded_date: detailValue("graded-date"),
      description_raw: detailValue("description"),
      type_raw: detailValue("type"),
      risk_raw: detailValue("risk"),
      to_win_raw: detailValue("to-win"),
      status_raw: detailValue("status"),
      comment_raw: detailValue("comment"),
      collapsed_row_raw: targetRaw,
      expanded_panel_raw: nearbyText || expandedText
    };

    const record = {
      bet_id:
        currentBetId,

      accepted_date:
        detailValue("accepted-date"),

      graded_date:
        detailValue("graded-date"),

      description,

      type,
      is_live_bet: liveClassification(type),
      league,
      sport: league ? (league === "NFL" ? "NFL" : "College") : "",

      risk:
        detailValue("risk")
          .replace(/^Risk:\s*/i, "")
          .replace(/\$/g, "")
          .replace(/,/g, "")
          .trim(),

      to_win:
        detailValue("to-win")
          .replace(/^To Win:\s*/i, "")
          .replace(/\$/g, "")
          .replace(/,/g, "")
          .trim(),

      status:
        detailValue("status")
          .replace(/^Status:\s*/i, "")
          .trim()
          .toUpperCase(),

      comment:
        detailValue("comment")
          .replace(/^Comment:\s*/i, "")
          .trim(),

      structure: compound ? 'same_game_parlay' : '',
      game_text:
        gameText,

      rotation:
        collapsedStraight.rotation ?? "",

      player: straightDetails.player || "",
      player_team: straightDetails.player_team || "",
      prop_type: straightDetails.prop_type || "",

      market:
        straightDetails.market || "",

      selection:
        straightDetails.selection || "",

      side:
        straightDetails.side || "",

      line:
        straightDetails.line ?? "",

      odds:
        straightDetails.odds ?? "",

      period:
        straightDetails.period || "",

      leg_count:
        legs.length,

      legs_json:
        JSON.stringify(legs),

      parlay_team_count:
        isTraditionalParlay
          ? detectParlayTeamCount(targetRaw)
          : "",

      expanded_text:
        nearbyText || expandedText,

      raw_row:
        targetRaw,

      raw_selection:
        straightDetails.raw_selection || "",

      raw_detail_json:
        JSON.stringify(rawDetail),

      extraction_error:
        ""
    };

    if (/^(PUSH|VOID|CANCELLED|CANCELED)$/.test(record.status) && /^[-–—]$/.test(record.to_win)) {
      record.to_win = "0.00";
    }

    if (!record.bet_id) {
      record.extraction_error +=
        "Missing Bet ID; ";
    }
    if (visibleBetId() !== currentBetId) {
      record.extraction_error += "Wager changed while reading details; ";
      record.legs_json = "[]";
      record.leg_count = 0;
    }

    if (!record.accepted_date) {
      record.extraction_error +=
        "Missing accepted date; ";
    }

    if (
      isSgp &&
      legs.length === 0
    ) {
      record.extraction_error +=
        "SGP legs not parsed; ";
    }

    record.extraction_error += multiLegErrors(type, targetRaw, legs);

    // A straight wager is not a successful extraction unless we know what was bet.
    // This prevents another CSV full of anonymous "Bet" records from looking valid.
    if (!isSgp && !isTraditionalParlay) {
      if (!record.description) {
        record.extraction_error += "Straight bet description missing; ";
      }
      if (!record.selection || !record.market || record.market === "unknown") {
        record.extraction_error += "Straight bet selection/market not parsed; ";
      }
    }

    results.push(record);

    previousBetId =
      currentBetId;

    console.log(
      `✓ ${results.length}: ` +
      `${record.bet_id} | ` +
      `${record.type} | ` +
      `${record.leg_count} legs`
    );

    if (legs.length) {
      console.table(
        legs.map(l => ({
          leg:
            l.leg_number,

          game:
            l.matchup || gameText || "",

          market:
            l.market,

          selection:
            l.selection,

          line:
            l.line,

          status:
            l.status || ""
        }))
      );
    }

    const collapse =
      getVisibleCollapseButton();

    if (collapse) {
      collapse.click();

      await waitFor(
        () => !visibleBetId(),
        3000
      );

      await sleep(200);
    }
  }

  // Export locally only. No account writes, bets, uploads, or publishing.
  const columns = ["bet_id","accepted_date","graded_date","description","type","sport","league",
    "risk","to_win","status","comment","game_text","rotation","market","selection",
    "side","line","odds","period","leg_count","legs_json","parlay_team_count",
    "expanded_text","raw_row","raw_selection","raw_detail_json","extraction_error","player","player_team","prop_type","is_live_bet","structure"];
  const ids = results.map(r => r.bet_id).filter(Boolean);
  const duplicateIds = ids.filter((id, i) => ids.indexOf(id) !== i);
  const errors = results.filter(r => r.extraction_error);
  const output = [columns.join(","), ...results.map(r =>
    columns.map(key => csvEscape(r[key])).join(","))].join("\r\n");
  window.betOnlineExport = {rows: results, csv: output, errors, duplicateIds, parserTestFailures};
  console.table(results.map(r => ({betId:r.bet_id,type:r.type,legs:r.leg_count,error:r.extraction_error})));
  if (errors.length || duplicateIds.length) console.warn("Review export issues before import", {errors,duplicateIds});
  const url = URL.createObjectURL(new Blob([output], {type:"text/csv;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "betonline-bets-" + new Date().toISOString().slice(0,10) + ".csv";
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  console.log(`Exported ${results.length} visible-page wagers; ${errors.length} need review. Other history pages must be exported separately.`);
})();
