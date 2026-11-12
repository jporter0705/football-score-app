# Compact compound Future/Prop — v4.8.11

Approved focused follow-up to main e9f0c5b (v4.8.10). No private wager saves, deletions or updates performed.

## Cause and fix
BetOnline describes a player rushing prop plus a team win in one Future/Prop line, rather than labeling it a Same Game Parlay. Both existing simple-prop parsers reject the suffix. Added narrow full-string parsing of `player prop, to win: TEAM (AWAY @ HOME)` to the canonical exporter and independent app recovery. Both requirements become two same-game legs. The source Future/Prop type, full suffixed ID, risk/profit and official status remain unchanged. Live classification remains unknown without evidence.

Team identities must agree. Conflicting raw sources/structured legs and malformed suffixes remain blocked. Only the precisely resolved simple-parser warning is cleared; unrelated extraction errors remain. Financial `To Win:` panel labels are not interpreted as conditions. CSV structure now survives parsing and ordinary normalization/reconciliation. Existing metadata/leg statuses are preserved when verified structured legs are present.

## Verification
- Existing full suite passed before changes.
- New compound regression covers both conditions, exporter/app consistency, full IDs, official settlement, malformed/conflicting terms, repeated import, unknown live classification and week review.
- Full npm test and npm run build passed after changes, including 46 inherited exporter fixtures.
- Actual five-row uploaded CSV: 5 valid / 0 parser errors with explicit isolated game-week selections. Reimport: 5 unchanged. This does not waive normal week selection or game matching when schedule evidence is absent.
- Uploaded CSV contains both conditions and matchup but no explicit event time/individual-leg odds/status. None invented.
- Production browser authenticated preview/save not performed. Public release verification is reported separately; no private wager write is authorized by these tests.

## Delivery
Exporter version 2026.11.12.2 replaces 2026.11.12.1 for future exports. Existing CSV is recoverable by this importer and need not be re-exported. TXT delivery is byte-identical to scripts/betonline-export.js. Live BetOnline DOM execution of the new version remains unverified; pure parser and import paths are tested. No artwork or unrelated UI changed.
