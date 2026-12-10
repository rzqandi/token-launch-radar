[![token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/rzqandi/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/rzqandi/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

# Token Launch Radar

What would a token be worth if a protocol that records no token launched one —
priced like the tokens that already trade?

This entry ranks **200 pre-token protocols** from the frozen DefiLlama snapshot
(2026-11-14): all 40 watchlist protocols, plus 138 early strict launch
candidates and 22 extended rows below the $50M floor. Live-token protocols are
kept apart in their own view, at the market's own values — never ranked by
the model.

## The model: valuation by comparables (`comparables-1`)

No hardcoded list of names. Every implied value comes from the snapshot's own
figures:

1. **Comparables.** For each category, the median `mcap / TVL` of the
   protocols in that category whose token already trades (128 comparables).
   A thin category is shrunk toward the global median (0.214×) with a prior
   weight of 3, and no multiple is used above 3× — one token trading at
   400× its TVL must not price every pre-token peer at 100×.
2. **Base** = TVL × category multiple.
3. **Growth** = 1 + clamped 7-day TVL change (−50%…+100%) × 0.5.
4. **Age** = 0.75 + min(age, 3 years) / 3 years × 0.25 (unknown listing date
   counts as 1 year).
5. **Pre-token haircut** × 0.85: a token that does not exist yet is worth
   less than the same flows already trading.

`implied = round(TVL × multiple × growth × age × 0.85)`, shown per protocol
in the detail view with its full arithmetic. The dashboard prints the whole
per-category comparables table so the model can be checked.

## The dashboard

A static page, no network, no framework: sortable and filterable board,
a detail view for every protocol (model breakdown + six farm steps with
cost and time), a live-token comparison view, and the methodology with the
comparables table. Farm steps are generated from each protocol's own
category, chains, TVL and age — never from a list of names.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

Node 22, standard library only. `main.ts` reads the snapshot, writes
`board.json`, `data.js`, copies `dashboard/` and `screenshots/`, and writes
`dossier.json` with the vendored `vendor/makefun-board.ts`. Two runs produce
byte-identical output.

## Files

- `main.ts` — entrypoint
- `lib/model.ts` — comparables model, board builder, farm plans
- `vendor/makefun-board.ts` — make.fun dossier library (kit file, copied as-is)
- `dashboard/` — `index.html`, `app.css`, `app.js` (static, no network)
- `screenshots/` — board, detail view, filtered view (rendered from this dashboard)
- `board.json`, `dossier.json` — produced by running `main.ts` (also in `/output` at grade time)

Implied values are this entry's own claim, not a price, not a prediction
that a token will launch or when, and not financial advice.
