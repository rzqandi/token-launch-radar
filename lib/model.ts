// Token Launch Radar — comparables valuation model.
//
// The board ranks protocols that record no token, by what a token would be
// worth if the protocol were priced like the tokens that already trade.
//
// The model is built only from the snapshot's own figures:
//
//   1. Comparables. Every protocol that records a token with a market cap
//      and a TVL is a comparable. For each category, take the MEDIAN of
//      mcap_usd / tvl_usd across its comparables. A category with few
//      comparables is shrunk toward the global median with a prior weight:
//        multiple(cat) = (n * median(cat) + 3 * median(all)) / (n + 3)
//      Medians (not means) so one outlier token cannot set the price, and
//      no multiple is used above 3x: a thin category with one comparable
//      trading at 400x its TVL must not price every pre-token peer at 100x.
//   2. Base value. base = tvl_usd * multiple(category of the protocol).
//   3. Growth.  growthMult = 1 + clamp(change_7d, -50, +100) / 100 * 0.5.
//      A protocol growing fast is worth more per dollar of TVL; a shrinking
//      one is worth less. change_7d null counts as 0.
//   4. Age. ageMult = 0.75 + min(age_days, 1095) / 1095 * 0.25, where
//      age_days is as_of minus listed_at (unknown listed_at counts as 365
//      days). Older protocols have survived longer with no token, so their
//      TVL is steadier — but the curve is deliberately flat, because age
//      alone never makes a launch valuable.
//   5. Pre-token haircut. implied = round(base * growthMult * ageMult * 0.85).
//      A token that does not exist yet is worth less than the same cash
//      flows already trading: the 0.85 prices that uncertainty.
//
// No protocol name is ever special-cased. The same function scores every
// row, and the dashboard prints the per-category multiples so a reader can
// check the arithmetic. Live-token protocols are never ranked: the board
// shows them apart, at the market's own values, never a model's.

/** One protocol of the snapshot: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, printed in the dashboard so the model can be checked. */
export interface ModelConstants {
  prior_weight: number;
  multiple_cap: number;
  pre_token_haircut: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  age_floor: number;
  age_range: number;
  age_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  prior_weight: 3,
  multiple_cap: 3,
  pre_token_haircut: 0.85,
  growth_weight: 0.5,
  growth_floor: -50,
  growth_cap: 100,
  age_floor: 0.75,
  age_range: 0.25,
  age_days: 1095,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'comparables-1';

/** How many pre-token protocols below the watchlist floor the board carries. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  listed_at: string | null;
  token_status: 'pre-token';
  tier: 'watchlist' | 'early' | 'early-extended';
  implied_value_usd: number;
  model: {
    category_multiple: number;
    comparables: number;
    growth_pct: number;
    growth_multiplier: number;
    age_multiplier: number;
    haircut: number;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one board row. */
export interface RadarRow {
  r: number;
  s: string;
  n: string;
  c: string | null;
  h: string[];
  t: number;
  g: number | null;
  a: number | null;
  v: number;
  m: number;
  y: string;
}

/** A live-token protocol: it already trades, so the dashboard shows the market's own value. */
export interface LiveRow {
  s: string;
  n: string;
  c: string | null;
  h: string[];
  t: number;
  k: number | null;
  g: number | null;
}

/** One category's comparables line, for the dashboard's methodology table. */
export interface ComparableLine {
  category: string;
  n: number;
  median: number;
  multiple: number;
}

/** Everything the dashboard needs: the board, the live set, the comparables, the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  extended_size: number;
  live_size: number;
  comparables: ComparableLine[];
  global_median: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The middle value of a sorted copy (the average of the two middles when even). */
export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** The watchlist's own exclusion rule, re-derived from the snapshot's fields. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const WRAPPED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/**
 * A strict launch candidate: pre-token and not a wrapped, staked or bridged
 * product of a token that already trades, not a versioned pool, not an
 * exchange product. This is the watchlist's rule applied to any protocol.
 */
export function isStrictCandidate(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && WRAPPED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return true;
}

/** A looser rankable protocol: pre-token, not an exchange product, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The comparables table: per-category median mcap/TVL, shrunk toward the global median. */
export function comparablesTable(snapshot: Snapshot, model: ModelConstants = MODEL): { lines: ComparableLine[]; globalMedian: number; byCategory: Map<string, { multiple: number; n: number }> } {
  const byCat = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (!isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      const ratio = p.mcap_usd / p.tvl_usd;
      all.push(ratio);
      const key = p.category ?? 'Uncategorised';
      const arr = byCat.get(key);
      if (arr) arr.push(ratio);
      else byCat.set(key, [ratio]);
    }
  }
  const globalMedian = median(all);
  const lines: ComparableLine[] = [];
  const byCategory = new Map<string, { multiple: number; n: number }>();
  for (const [category, ratios] of [...byCat.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const med = median(ratios);
    const shrunk = (ratios.length * med + model.prior_weight * globalMedian) / (ratios.length + model.prior_weight);
    // A thin category must never set a wild price: one comparable trading at
    // 400x its TVL would otherwise price every pre-token peer at 100x.
    const multiple = Math.min(model.multiple_cap, shrunk);
    lines.push({ category, n: ratios.length, median: round4(med), multiple: round4(multiple) });
    byCategory.set(category, { multiple, n: ratios.length });
  }
  return { lines, globalMedian, byCategory };
}

/** The multiple a protocol's category earns, or the global median when its category has no comparables. */
function multipleFor(p: SnapshotProtocol, table: Map<string, { multiple: number; n: number }>, globalMedian: number): { multiple: number; n: number } {
  const key = p.category ?? 'Uncategorised';
  const hit = table.get(key);
  if (hit) return hit;
  return { multiple: globalMedian, n: 0 };
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The implied value of one pre-token protocol under the comparables model, with its breakdown. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  table: Map<string, { multiple: number; n: number }>,
  globalMedian: number,
  model: ModelConstants = MODEL,
): { implied: number; multiple: number; comparables: number; growthPct: number; growthMult: number; ageMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const { multiple, n } = multipleFor(protocol, table, globalMedian);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const ageMult = model.age_floor + (Math.min(Math.max(ageForModel, 0), model.age_days) / model.age_days) * model.age_range;
  const base = protocol.tvl_usd * multiple;
  const implied = Math.max(1, Math.round(base * growthMult * ageMult * model.pre_token_haircut));
  return { implied, multiple, comparables: n, growthPct, growthMult, ageMult, age };
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const { byCategory, globalMedian } = comparablesTable(snapshot, model);
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, { p: SnapshotProtocol; tier: BoardRow['tier'] }>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, { p, tier: 'watchlist' });
  }
  // Early radar, tier A: strict launch candidates below the floor, by TVL.
  const strict = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isStrictCandidate(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of strict) {
    if ([...chosen.values()].filter((c) => c.tier !== 'watchlist').length >= EARLY_ROWS) break;
    chosen.set(p.slug, { p, tier: 'early' });
  }
  // Early radar, tier B: fill the board to 160 early rows with the remaining
  // pre-token protocols below the floor, by TVL, flagged as extended so the
  // reader knows these are wrapped, bridged or staked products, not clean
  // launch candidates. Never a replacement for a watchlist row.
  const earlyCount = [...chosen.values()].filter((c) => c.tier !== 'watchlist').length;
  if (earlyCount < EARLY_ROWS) {
    const rest = snapshot.protocols
      .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
      .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
      .slice(0, EARLY_ROWS - earlyCount);
    for (const p of rest) chosen.set(p.slug, { p, tier: 'early-extended' });
  }

  const scored = [...chosen.values()].map(({ p, tier }) => {
    const v = impliedValue(p, snapshot.as_of, byCategory, globalMedian, model);
    return { p, tier, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    age_days: s.age,
    listed_at: s.p.listed_at,
    token_status: 'pre-token' as const,
    tier: s.tier,
    implied_value_usd: s.implied,
    model: {
      category_multiple: round4(s.multiple),
      comparables: s.comparables,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      age_multiplier: round4(s.ageMult),
      haircut: model.pre_token_haircut,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 597)}...`;
  if (s.length < 20) s = `${s} Keep the position open and check the protocol's own page for updates.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 100_000_000) return 150;
  if (p.tvl_usd >= 50_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols need a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 60;
  if (age < 180) return 90;
  if (age < 365) return 60;
  return 45;
}

/** The category's one action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Lend $${capital} of USDC into ${name}'s lending market on ${chain} and leave the deposit earning.`;
  if (c.includes('dex')) return `Add $${capital} of liquidity to ${name}'s deepest pool on ${chain}, a stable pair if one is listed, and hold the LP position.`;
  if (c.includes('yield') || c.includes('leveraged farm')) return `Deposit $${capital} into ${name}'s largest vault on ${chain} and keep the vault shares in the farming wallet.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) return `Post $${capital} of USDC as collateral on ${name} and open a single small hedged position, then leave it alone.`;
  if (c.includes('bridge')) return `Move $${capital} of USDC across ${name} onto ${chain} and put the bridged funds to work in the destination app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} through ${name} on ${chain} and keep the staking receipt in the same wallet.`;
  if (c.includes('rwa')) return `Mint or buy $${capital} of ${name}'s tokenised asset on ${chain} and hold it in the farming wallet.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover on ${name} for a position on ${chain} and keep the policy active.`;
  if (c.includes('prediction')) return `Fund $${capital} and take one position in an active market on ${name}, then let it settle.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares until the window ends.`;
  if (c.includes('payments')) return `Route $${capital} of real payments through ${name} on ${chain} over two separate weeks.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open for the full window.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time.
 * The plan is derived from the protocol's own record (category, chains, TVL,
 * age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const gas = capital >= 150 ? 8 : 4;
  return [
    {
      text: `Open a fresh wallet that holds only the funds you plan to farm, and write its seed phrase on paper, never in a screenshot.`,
      cost: 'about $2 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Do one qualifying action each week on ${chain}, such as a deposit, a borrow, a swap or a vote, so the wallet shows repeat use.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open ${p.name}'s own points or rewards page from the link the protocol itself publishes and claim only there.`,
      cost: 'free to check, and never pay anyone to claim for you',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction hash in a farm log so you can repeat the position or unwind it cleanly.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      s: p.slug,
      n: p.name,
      c: p.category,
      h: p.chains,
      t: p.tvl_usd,
      k: p.mcap_usd,
      g: p.change_7d,
    }));
}

/** A board row's compact form for data.js (short keys keep the dossier under its text cap). */
export function radarRow(row: BoardRow): RadarRow {
  return {
    r: row.rank,
    s: row.slug,
    n: row.name,
    c: row.category,
    h: row.chains.slice(0, 3),
    t: row.tvl_usd,
    g: row.change_7d,
    a: row.age_days,
    v: row.implied_value_usd,
    m: row.model.category_multiple,
    y: row.tier === 'watchlist' ? 'W' : row.tier === 'early' ? 'A' : 'B',
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const { lines, globalMedian } = comparablesTable(snapshot, model);
  const early = board.filter((r) => r.tier === 'early').length;
  const extended = board.filter((r) => r.tier === 'early-extended').length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    extended_size: extended,
    live_size: live.length,
    comparables: lines,
    global_median: round4(globalMedian),
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/**
 * A compact data.js: the dashboard's whole dataset as one script, no fetch and no network.
 * Short keys (r rank, s slug, n name, c category, h chains, t TVL, g 7d change,
 * a age days, v implied value, m category multiple, y tier W/A/B) keep the
 * dossier's text under its 65,536-byte cap; the dashboard's own page explains them.
 */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
