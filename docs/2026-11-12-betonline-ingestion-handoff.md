# BetOnline ingestion reliability — November 12, 2026

## Scope and source

Approved focused release: v4.8.10, based on GitHub main `7b0122a7bb5c40cd6d6c499d683580bdfe402975` (v4.8.9). Read Master Project Reference revision 1.0 in full first. Preserve newer main fixes, icons, private-storage safeguards and UI. No private wager records were saved, replaced or deleted.

Exporter baseline: `BetOnline-export-fixed-2026-11-12.txt`, emailed November 12 at 03:47:55Z; identical named Library delivery. Its old embedded v2026.11.11 header was not used to select a different source. New canonical source: `scripts/betonline-export.js`, version 2026.11.12.1; downloadable TXT has identical bytes. Replace the locally run exporter with this version.

## Root causes and changes

- Importer ignored CSV `player`, `player_team` and `prop_type`, even when supplied by the corrected exporter. It now retains these and raw evidence.
- App recovery independently parses complete by-player yardage and compact team-tagged props across raw description, collapsed row and expanded fields. Conflicting evidence remains a review blocker. Only precisely resolved missing-description/parser warning clauses are cleared; unrelated warnings remain.
- `isLiveBet` is independent of market: true from explicit Live/in-play evidence, false from explicit pregame evidence, null when unknown. Original BetOnline type is preserved. Unknown reimports/direct merges cannot erase known classification. Live is never a market.
- Later multi-leg export contained compact selection summaries instead of complete detail panels. Exporter now retries/reopens a bounded number of times with full-ID verification and preserves the best complete panel. Compact selections may be recovered but retain explicit missing-detail warnings. Deterministic tests verify delayed panels and wrong-ID protection; a fresh live sportsbook export is still unverified.
- Full suffix IDs, authoritative settlements, risk/profit, saved weeks, conditional previews, backup and save protections remain intact. No live-vs-pregame analytics screen or unrelated UI changes.

## Actual export validation (isolated planner, no production save)

Both source uploads contain 62 wagers. Explicit local game-week choices were supplied for parser/reconciliation testing; this does not waive ordinary production week/matching review.

| File | Before | After | Repeated plan |
|---|---|---|---|
| Original November 12 CSV | 61 valid / Bo Nix warning | 62 valid, zero parser/review errors | 62 unchanged |
| Later `(1)` CSV | 58 valid / four warnings | 60 valid / two missing-leg blockers | 60 unchanged / same two blockers |

Bo Nix 1013528189-1: player_prop, passing_yards, under 228.5, Live/true, LOST. Geno Smith 1013277480-1: NYJ rushing_yards under 6.5, LOST, $25 risk. Dak Prescott 1013277374-1: DAL rushing_yards under 5.5, WON, $25 risk/$23 profit. Historical Future/Prop labels remain unknown live classification, not falsely pregame.

Remaining later-file blockers: parlay `1012928082-3` expects two legs; teaser `1012926224-1` expects nine. The later export has their selections/odds but lacks full matchups, event date/time and individual leg settlement detail. The original upload contains complete authoritative legs. No automatic cross-file merge or invented data was performed.

## Tests and deployment evidence

Baseline and release full `npm test` passed; release `npm run build` passed. Coverage includes the 46 inherited exporter parser fixtures, new scraper delay/reopen/identity tests, raw prop recovery, live classification, merge persistence, malformed/conflicting evidence and leg-count regressions. Private CSVs and local QA outputs are excluded from source/build.

Production import page was inspected in the cloud browser and is locked. An authenticated production preview remains unverified until Jeff unlocks it. Public deployed version and GitHub/Netlify commit status are verified separately in the release delivery; do not equate a deployed footer or isolated preview with a production wager save.

## Next action

After deployment, Jeff can review the original November 12 CSV in the app, or run exporter 2026.11.12.1 against a fresh BetOnline history page. Check its visible count and warnings. Production import/save is separately reserved for Jeff's review. If compact-only multi-leg detail persists, retain blockers and inspect the live panel rather than relaxing safeguards.
