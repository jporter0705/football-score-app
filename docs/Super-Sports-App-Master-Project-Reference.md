# Super Sports App — Master Project Reference

**Owner:** Jeff Porter · **Reference revision:** 1.3 · **Updated:** December 3, 2026 (Pacific); original synthesis October 10

This is the reusable project memory and development starting point. It consolidates product decisions, source inspection, release records, and project conversations. It is documentation, not a new feature specification or authorization to publish.

## December 3 matching audit and approved v4.8.12 release

Reviewed main `bd845983cf5591560fcddc92dd11b2d5dae32b93` (4.8.11). Existing ESPN ID/URL confirmation, team aliases, related-wager opt-in, and private preview/save safeguards remain in place. Approved changes: distinguish explicit Washington NFL/college names, allow explicitly reviewed cross-league corrections for saved straight wagers only, retain those corrections on compatible reimports, unify player identity/stat/logo evidence, and show scoped prop labels. Tests use synthetic events, existing regression fixtures and in-memory private storage; no ledger, scores, auth settings, history, icons or production data are changed.

Still outstanding: durable, user-confirmed aliases by sport, ESPN season, team ID and athlete ID, revalidated against the relevant game roster (no reuse after team changes); cross-league corrections for compound tickets and new imports need individual-leg/parent reconciliation first. Keep unavailable or ambiguous statistics in review and preserve sportsbook settlement authority. Fantasy dashboard is a separate read-only feasibility track; no roster mutation or assumed supported private ESPN API. Reuse existing scoreboard status and possession when supplied, without guessing missing possession.

## November 12 compound Future/Prop checkpoint

Approved v4.8.11 adds narrow recovery for compact `player prop, to win: TEAM (AWAY @ HOME)` wagers in both exporter and importer. Preserve both conditions as same-game legs and the original Future/Prop source type. The older CSV is recoverable without rerunning the exporter. No private wager records were changed. See `2026-11-12-compound-prop-handoff.md` for verification and limitations.

## November 12 ingestion maintenance checkpoint

The sections below retain the original October 10 baseline. They are superseded by the verified November 12 handoff for BetOnline ingestion and by the latest repository source for intervening releases. Implementation began from fresh main `7b0122a7bb5c40cd6d6c499d683580bdfe402975` (v4.8.9), not the older source snapshot described below. Production deployment and preview evidence are recorded in `2026-11-12-betonline-ingestion-handoff.md`. No private wager save is authorized by code publication.

## 1. October 10 checkpoint and evidence rules

| Item | Confirmed checkpoint |
|---|---|
| Production | https://gorgeous-dolphin-89ad00.netlify.app/ |
| Repository | https://github.com/jporter0705/football-score-app |
| Latest confirmed release | **v4.8.2** |
| Main commit, checked October 10 | `29685f279fe2be8667adeed703fe67422c2b9bae` |
| Release outcome | Published October 9; production footer verified as v4.8.2; complete test suite passed |
| Latest issue | CSV import disabled Save because some SGP legs remained unrecognized; app parser corrected in v4.8.2 |
| Still awaiting evidence | User's successful production retry of that CSV; do not equate deployment with a completed data import |

**Status vocabulary:** *Shipped* means a release or live verification establishes publication. *Implemented* means current source supports the behavior, but may not prove every real-world case. *Prototype* means a local experiment. *Planned* means a proposal without a completed implementation. *Unverified* means evidence is insufficient.

Resolve conflicting records using the latest verified release and relevant source, then dated conversation outcomes. Older preparation documents still contain “local only” and “awaiting approval” language; those statements describe their original checkpoint, not today's release status. A mockup, approval, passing test, successful deploy, and saved private-data change are different events.

## 2. Purpose and durable product decisions

The app is a personal NFL/college football scoreboard, private wager tracker, and results history. Routine bet uploads should work inside the app without AI processing or Work/Codex credits. Development, chat interpretation of screenshots, and assisted browser work are separate from ordinary app operation.

- Top tabs, left to right: **Bets · My Games · Results · All Games**.
- Preserve Midnight navy/blue styling, orange trim, lightly graduated summary background, inset scores, team logos and rankings, and compact controls.
- Keep the phone layout dense but readable. The Bets summary has **four columns**, including open exposure. Risk and potential profit use equal-sized amounts within that column.
- Keep lock and import as recognizable icon buttons. Status/sport filter corners are consistent by row/type; retain the vertical separator between the two filter groups.
- Prefer compact familiar team names for display without changing underlying matching identity. Directional school names must not be collapsed into an ambiguous identity.
- Game information includes score, possession football, down/distance/field position, last play, quarter/clock, network, and ESPN Gamecast. Upcoming time and network read together.
- SGP headings show the matchup and both teams' logos, not an assumption that all props belong to one team. Each leg shows its requirement, selected/verified team logo, relevant progress, status, and bars where supported.
- Show shared SGP game details once in the main card. Do not repeat scoreboards, plays, networks, and clocks on every leg.
- Bars sit at the upper right below status. No visible extra “rough estimate” paragraph or covering-margin commentary. Their accessible labels still explain their limits.

## 3. Architecture and source map

The production app is static HTML/CSS/JavaScript with Netlify Functions and Netlify Blobs. It is not a React application. Node 20+ runs the build and test tools; `@netlify/blobs` supplies hosted storage.

```mermaid
flowchart LR
  B[BetOnline history in user's browser] --> E[User-run exporter]
  E --> C[CSV file]
  C --> P[Authenticated preview and normalization]
  P --> S[Review and save]
  S --> W[Private week records and recovery snapshots]
  ESPN[ESPN scores and summaries] --> F[Score functions and caches]
  F --> H[Score history]
  W --> UI[Bets / My Games / Results]
  H --> UI
```

| Source/component | Responsibility |
|---|---|
| `index.html`, `weeks.js` | Core state, tabs, week selection, game/wager rendering, grading helpers |
| `scripts/build.cjs` | Explicit public asset build to `dist`; injects compatibility code and enhancement scripts |
| `enhancements.js`, `sgp-details.js` | Canonical matchup/display logic, player evidence, parlay/leg behavior |
| `live-progress.js`, `position-estimates.js`, `wager-display.js` | Scoped scores, ordinal position estimates, team totals, grading evidence |
| `midnight-ui.js`, `midnight-ui.css` | Latest approved phone layout and game/card styling |
| `results.js`, `results.css` | History, date/sport controls, totals, weekly/cumulative chart, bet-type table |
| `upload-bets.html`, `csv-import-ui.mjs`, `csv-records.mjs` | CSV selection, preview/review/save interaction and file parsing |
| `netlify/functions/_bet-normalize.mjs`, `_bet-sport.mjs`, `_csv-plan.mjs` | Canonical records, league evidence, matching, reconciliation plan |
| `_archive.mjs`, `_private.mjs`, `_bet-backups.mjs` | Score/private stores, sessions, merge/update rules, recovery snapshots |
| `_score-fetch.mjs`, `_score-policy.mjs`, `score-feed.js` | Fetching, freshness, coalescing and outage behavior |
| `server.cjs` | Local preview and disk archives; different persistence from hosted production |
| `manifest.webmanifest`, `sw.js`, icons | Installable app assets and service worker versioning |

**Important build detail:** scripts wrap/replace earlier functions. Later scripts can supersede behavior in `index.html`; the build injects resolver overrides too. Inspect and test the **built production page**, not just one earlier definition. Final load sequence includes enhancements/compatibility code, SGP details, live progress, position estimates, wager display, Results, then Midnight UI.

### Runtime endpoints

| Endpoint | Purpose |
|---|---|
| `/api/session` | Check/unlock/lock private browser session |
| `/api/archive` | Week catalog and archived scores/private bets; anonymous responses lock/redact bets |
| `/api/refresh`, `/api/live` | Manual/open refresh and visible current-week updates |
| `/api/summary`, `/api/conference` | Same-origin ESPN enrichment |
| `/api/csv-import` | Authenticated CSV preview and conditional save |
| `/api/chat-import` | Prepared reviewed-record import route |
| `/api/bets` | Token-authorized programmatic import path |
| `/api/bet-backups` | Authenticated listing, preview, and explicit restore |

Hosted scores use `football-score-history`; wagers/recovery snapshots use `football-private-bets`. A correct access key establishes a signed seven-day HttpOnly/Secure/SameSite=Strict session. Hosted private bets remain in memory rather than the persistent browser score cache. Manual overrides are local browser state. Lock clears private in-memory state; key rotation invalidates sessions.

`BET_ACCESS_TOKEN` and `BET_IMPORT_TOKEN` are distinct server secrets. Never put their values, BetOnline credentials, private CSVs, or archived wagers in public source/build output. Routine authenticated CSV saving is its own endpoint; the import token is for the separate programmatic path.

Current-week visible polling is approximately every 30 seconds; historical weeks do not poll continuously. Selected weeks load on demand with bounded hosted snapshot caching. Final scores/player summaries are reused and rechecked for corrections; partial failures should retain successful data. Local preview disk archives are not automatically uploaded by deployment.

## 4. BetOnline export and import process

### Normal user workflow

1. Sign in to BetOnline in the user's browser; open bet history and select the required date range.
2. Run the correct exporter. It expands visible wagers and captures descriptions, IDs, amounts, dates, status, periods, markets, and legs.
3. Check exporter warnings and the visible-page count. Other history pages must be exported separately; a date filter alone does not establish complete pagination coverage.
4. Open **Import CSV** in the app, unlock private bets if prompted, select the file, and preview.
5. Review **new / updated / unchanged / needs review** counts. Resolve genuine week/record ambiguity. If a week choice invalidates the preview, preview again.
6. Check the review checkbox and save. If Save remains disabled, read the blocker explanation and follow its link to unresolved rows.
7. Verify the affected weeks, sportsbook results, payouts, and representative legs. Reimporting the same information should be unchanged.

The checkbox confirms review; it does **not** override invalid or unresolved records. No AI service is called by routine CSV uploads. Sending screenshots to chat is a different, assisted workflow requiring extraction and review.

### Exporter checkpoint

The latest named delivery found in the user folder is:

`C:\Users\v-jepor\OneDrive\BillyWalters\ScoreAppStuff\betonline-export-2026-10-08.txt`

Its embedded header still says `v2026.10.06 — team totals`. The delivery filename is newer than the header, so do not choose a version from that comment alone. The workspace copy `scraper-team-total-fix/betonline-export.js` contains expanded league/matchup capture and per-leg sport evidence. Earlier copies under `scraper-v3`, `scraper-period-fix`, `scraper-format-fix`, and `scraper-initialization-fix` are history, not interchangeable current releases. An older `Export_BetOnline_History2Copy.js` also exists in the user folder; do not assume it is current.

**Not established:** which text the user currently pastes/runs. For a future exporter issue, compare the active file contents to the delivered version before changing anything. The v4.8.2 fix was an **app parser fix**; it did not require another exporter run or file update.

Completed exporter work includes robust expand/re-find behavior; preservation of full/raw descriptions; separate handling of distinct IDs with identical-looking wagers; half/quarter parsing; fractional line normalization; player-prop requirements; team totals; and league evidence. Built-in regressions cover representative props, spread/total, periods, Race-to-X and multi-leg structures. Passing parser tests do not establish live DOM coverage after a sportsbook page change.

### Canonical records and reconciliation invariants

Core fields include `betId`, `acceptedDate`, `gradedDate`, `risk`, `toWin`, `status`, `betOnlineStatus`, `sport`, `league`, `structure`, `market`, `selection`, `side`, `line`, `odds`, `period`, `player`, `propType`, `espnEventId`, matchup/event metadata, and `legs`. CSV snake_case aliases normalize to camelCase. Preserve raw description/row evidence.

- The **full Bet ID including suffix** is the absolute key. Identical descriptions or the same player/line do not imply the same wager.
- Search IDs across all saved weeks. Existing records keep their saved week. Imports merge; they do not delete wagers absent from a limited export.
- Protect useful prior metadata and expanded player names when incoming fields are blank or abbreviated.
- Pending exports cannot undo official settlements. Later authoritative bookmaker results can update the same record.
- A losing ticket's displayed `$0 to win` must not erase an existing positive potential profit.
- New wager week assignment uses event/leg dates or unique matching evidence. Placement date alone may be insufficient. Weeks run **Tuesday–Monday**.
- Duplicate IDs in one CSV, IDs saved in multiple weeks, malformed legs/amounts, unresolved fields and relevant exporter warnings can block save. Narrow recovery patterns exist; do not silently ignore arbitrary warnings.
- Limits currently include 1–500 wagers and a request under 2 MB.
- Preview is tied to current data revisions and recalculated server-side on save. Stale previews require another preview. Concurrent saves are serialized.
- Before each changed week, save an immutable recovery snapshot. Backup failure prevents that write. Multi-week saves can partly succeed; repreview after failure so already-saved rows become unchanged and retries remain safe.

## 5. ESPN matching, evidence and grading

Use explicit NFL/NCAA evidence first. Normalization constrains candidate pools by sport, prefers a valid event ID, and otherwise resolves canonical team names to a **unique** game. Reversed imported team order can be repaired from ESPN home/away metadata. Team totals must identify the selected team's points, not the game total. Each leg retains its own league evidence; a uniform set of legs can repair a mistaken parent sport.

Player props use evidence from the matched game's summary/box score or roster, including abbreviated player-name handling. Do not infer a player team from an outdated roster assumption or force missing data to zero. TD grading now uses structured touchdown categories instead of searching play-description text.

**Resolver audit item:** the build also injects `resolveAcrossPools`, which can fall back to the other football pool after a preferred-pool miss. Backend normalization is sport-constrained. This difference is confirmed in source, but no new bad match was reproduced for this reference. Before modifying matching, reconcile this behavior with Jeff's explicit preference to restrict NCAA bets to NCAA teams and add a meaningful production-build regression.

### Settlement hierarchy and supported boundaries

1. Final **BetOnline result** is authoritative.
2. Saved manual correction applies where permitted.
3. Supported ESPN evidence can determine a result when sufficient and final.

Closed cards retain relevant final score/stat evidence when available. Evidence explains the wager; it does not override sportsbook settlement. CANCELLED/VOID return stake and have zero net profit; retain the original bookmaker status even if the user's practical outcome resembles a push.

Implemented markets include spreads, moneylines, game totals, team totals, adjusted teaser legs, common player yards/receptions/TDs/interceptions, and supported period scores. v4.8.2 adds combined rushing + receiving yards and passing + rushing TDs. Combined stats require all component categories; missing/invalid inputs remain unavailable. Passing + rushing TDs excludes receiving TDs. Yardage crossing a target live is reversible and must not be treated as a locked final result.

Partial-game scoring uses actual quarter linescores, not a slice/projection of the full-game score. Some quarter/half outcomes can be supported; Q4/second-half overtime rules and period-specific player stats remain restricted. Unsupported or ambiguous cases await sportsbook results/review. A losing parlay leg loses the wager; all winning legs win; reductions involving pushes need the actual reduced profit rather than invented odds. Each parent wager counts once in financial totals.

### Five-box bars: implemented, not calibrated probabilities

The shipped bars are **ordinal position estimates**. No numeric win probabilities or combined parlay probability model has been implemented.

- Full-game early/first-half positions stay uncertain even with a large current spread cushion.
- Later spread/ML estimates use conservative clock/cushion thresholds and possession checks.
- Totals remain uncertain until late; overtime uncertainty matters.
- Props use observed box-score stats, without extrapolating usage or pace. Missing stats mean no bar.
- No bars when every leg is upcoming. Once a leg starts or completes, a parlay follows its weakest remaining leg; upcoming or unverified legs cap the overall position at the middle.
- Bars do not affect settlements, payouts or Results. There is no historical calibration/backtest supporting probability claims.

## 6. Feature inventory — shipped baseline

| Area | Implemented behavior |
|---|---|
| Bets | Week selection; All/Live/Upcoming/Review/Closed; All/NFL/College; compact four-column summary; risk/profit row; live/final details; leg requirements and stats; gated bars; private lock/import icons |
| My Games | Games linked to wagers; **All** at the left of NFL/College; shared logo/ranking/game-detail styling; upcoming teams without an empty score inset |
| All Games | NFL or college browsing with existing controls; no combined All button, per user preference |
| Results | This year, This month, Custom range; month fields only for Custom; All/NFL/College; weekly bars + cumulative line; compact horizontally scrolling chart; expandable weekly history; **By bet type below history**, not a replacement or separate subtab |
| Import | In-app preview/save, exact-ID reconciliation, week preservation/choices, changed-field review, safe retry, backups, visible Save blockers |
| Recovery | Authenticated backup list/preview and explicit revision-checked restore; pre-restore backup; no automatic deletion |
| UI | Midnight styling, orange outlines, inset scoreboard, possession/down/play/clock/network, logos/rankings, clearer Won/Lost icons, subtle entry/navigation motion |

Results uses **placement date in Pacific time** for range membership; weekly grouping is Tuesday–Monday. This can differ from a bet's saved game week. Net P/L excludes returned stake. ROI uses settled stake, including pushes and excluding voids. **Total Bet = settled stake + open risk, excluding voids.** Open bets do not affect P/L/ROI. Each parlay counts once. Cumulative P/L restarts at zero for the selected range; missing weeks are not fabricated as zero. Results uses sportsbook/manual settlements rather than live position estimates.

## 7. Completed work and historical defects

| Work / defect | Resolution and evidence |
|---|---|
| Blank/frozen Bets, slow filters | Repeated schedule searches during rendering caused severe blocking. Render-scoped matchup caching, including unmatched results, restored responsiveness; published/live verified in September |
| Import reliability, growth, refresh, backup improvements | Shipped maintenance work: normalize/preserve metadata, load weeks on demand, reuse score/summary data, private recovery snapshots; regression fixtures include 500 bets, 750 legs and 60 weeks |
| SGP incorrectly waits for props to show Live | Resolve its game before player-stat enrichment; shipped and verified live |
| TD props missed Kelce/Walker results | Structured TD category counts replaced play-text search; live results verified; absent stats stay unresolved |
| Exporter `straightDetails` initialization error | Ordering/scope corrected in October 3 exporter work; historical defect, not an open app bug |
| Team Total treated as generic/unknown | Exporter support plus app normalization/display/evaluation added; selected-team scores used |
| NCAA wager matched/classified incorrectly | Expanded league evidence preserved; fresh league evidence clears stale opposite-league metadata; per-leg sport classification implemented |
| Refunded ticket `to_win` shown as dash | Parser accepts refund dash as zero while preserving cancellation/void status |
| Upcoming supported props shown as Review; pregame bars | Player evidence/upcoming status and bar gating corrected |
| Midnight design | **v4.8.0**, commit `66c820200453b9dc5e1bbefc4201621ed42823af`; published October 8 |
| Exposure wraps below summary; repeated SGP game blocks | **v4.8.1**, commit `7ef5cd14464bd2a2c2bd714cb02a6d4054e7a365`; four columns at phone widths, compact leg progress and same-row wager amounts |
| Latest CSV Save disabled | **v4.8.2**, commit `29685f279fe2be8667adeed703fe67422c2b9bae`; recovered raw SGP spread/total and combined props; visible unresolved-row explanation |

For v4.8.2, the actual October 10 CSV had 10 wagers; isolated local planning produced zero review rows/unknown legs after supplying week choices. A repeat against that fixture was 10 unchanged. Full tests passed and production v4.8.2 was verified. Those checks **did not import the user's CSV into production**.

Earlier reconciliation found older missing grades and prepared approval links. The three specifically missing official outcomes were later supplied (Purdue/Clemson wins and the Buccaneers/Chargers teaser loss). Do not list them as still awaiting a grade. Final persistence of every historical batch is not proven here; inspect private records before claiming complete reconciliation.

## 8. Open issues and prioritized roadmap

The following order is a recommendation based on the project's current reliability needs, not a previously approved implementation scope.

| Priority | Item | Status / completion criterion |
|---|---|---|
| P0 | Confirm latest real CSV saves successfully | Awaiting user retry. Verify counts, official grades, new SGP legs, affected weeks, repeat preview unchanged; investigate only if still failing |
| P1 | Review/matching reliability | General Needs Review improvements were deferred. Revisit unresolved-warning UX, ambiguous game weeks, and league fallback audit with representative fixtures; never relax blockers by guessing |
| P1 | Exporter version clarity | Confirm active user script; establish one clearly named current JS/TXT pair and version marker. Avoid multiple “latest” copies; preserve existing exports |
| P1 | Historical record completeness | Read-only audit before any changes; identify missing pages/grades, exact-ID duplicates and unconfirmed prior batch saves; preserve both identical-looking wagers |
| P2 | Assisted helper versus manual exporter | Assisted browser extraction was demonstrated in this development history with a saved October 4 CSV, but is not a shipped autonomous sync feature. Compare convenience, laptop/session availability, user login burden, and completeness before investing |
| P2 | TinyFish / one-button sync | Research/prototype remains separate. Proven authenticated session reuse, full history extraction, interactive login, and repeat reconciliation are prerequisites; do not claim unattended or phone-only sync works |
| P3 | Calibrated win-probability bars | Planned research. Requires held-out historical validation, separate NFL/college treatment, appropriate spread/total/prop inputs and correlated parlay handling. Current bars remain ordinal |
| P3 | Other sports | User expects expansion later; current matching/feeds are football-specific. Preserve extensible sport fields; no multi-sport implementation is confirmed |
| P3 | Further analysis / screenshot ingestion | Bet-type table is already shipped. Drilldown filters and automatic in-app screenshot interpretation are not confirmed implementations; latter would require a connected extraction service and review |

Other limitations: ESPN availability/freshness controls what scores/stats can be recovered; unsupported period props cannot be invented; browser-local manual overrides are not cross-device hosted grades; backup restoration logic is tested, but a full restore drill on an approved development environment remains advisable. Older public data copies/history are not erased by private storage; no repository-history cleanup is confirmed.

## 9. Development and release handoff rules

Use **Sports App Main Chat** for planning/decisions and **App Development Work Chat** for implementation continuity. The reference does not require creating or messaging another chat. Read the relevant prior record when a statement here is insufficient.

The current local production snapshot is under `csv-import-release` in the project workspace. Other folders are older experiments/source snapshots. Its local Git HEAD may be older than production. Compare the live remote main/commit and release log before transferring work; never copy an entire old snapshot onto current source.

- Read applicable `AGENTS.md`. This project's standing rule requires **explicit user approval before each commit, push, merge, publication or Netlify deployment**. Approval to edit is not approval to deploy. A main update can trigger a Netlify release and spend hosting credits.
- Preserve `icon-192.png` and `icon-512.png` and unrelated changes. Synced `sources/` is read-only.
- Keep diagnosis fixtures, screenshots, local archives, private CSVs and QA servers out of published assets. Inspect the build's named `imports` directory as well as its asset allowlist.
- Run relevant tests, then the required suite/build for release. Existing tests use DOM harnesses and in-memory Blobs doubles; passing them does not prove actual hosted service behavior or phone performance.
- Browser-check the built page at phone sizes for UI changes. Verify core Bets/My Games/Results, representative SGP/prop/scoped evidence, filters and refresh. Restore testing belongs in a safe development environment.
- After an approved deploy, confirm commit/build version and actual production behavior. Keep code publication separate from private wager changes. Update this reference and dated release record with evidence and unresolved items.

Copy the companion **Development-Handoff-Template.md** for every substantial new task. Supply a concrete next action and a precise approval boundary, not a vague “continue everything.”

## 10. Sources and maintenance notes

Primary records used:

- **App Development Work Chat** — this development history, approved product decisions, v4.8.0–v4.8.2 implementation/publication and latest import diagnosis.
- **Sports App Main Chat**, conversation `6aaab73b-7ff8-83e8-bea1-7ff9080c8040` — original project context and master-reference request. The currently retrievable preview contains only recent turns and opaque content references; it is not a full export.
- **Fix blank Bets tab regression**, chat `01a0df2a-765e-72b2-a66e-d57f4b2cff0b` — published responsiveness/maintenance/TD fixes and exporter-period history.
- **Reconcile BetOnline bets**, chat `01a0f504-6516-7863-91ee-0fd09e681d41` — exact-ID audit, authoritative results and prepared historical batches.
- **Prototype BetOnline bet sync**, chat `01a0daf0-e5fb-7a92-adc9-753f6a1ca109` — early local import prototype and unproven automation assumptions. Later development supersedes early prototype limitations; no complete autonomous sync release is established.
- Local source and tests in `csv-import-release`; `MIDNIGHT-RELEASE.md`, `POSITION-ESTIMATES.md`, `PRIVATE-STORAGE.md`, `PREVIEW.md`, maintenance/import preparation records; delivered exporter files.
- GitHub main ref checked October 10, 2026: `29685f279fe2be8667adeed703fe67422c2b9bae`.

This reference is a bounded synthesis, not a claim that every older chat or private record was exhaustively audited. No secrets or complete betting ledger are included. After future changes, update the checkpoint, feature status, defect status, roadmap, and source evidence together. Do not silently turn a proposed feature into a shipped claim.
