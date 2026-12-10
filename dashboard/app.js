/* Token Launch Radar — dashboard logic.
 *
 * Data keys (from data.js, kept short so the dossier fits its text cap):
 *   board row: r rank, s slug, n name, c category, h chains, t TVL usd,
 *              g 7-day change %, a age days, v implied value usd,
 *              m category multiple, y tier (W watchlist, A early, B extended)
 *   live row:  s slug, n name, c category, h chains, t TVL, k market cap, g 7d
 * The farm steps below mirror lib/model.ts step for step, so the page shows
 * exactly the plan board.json carries for the same row. */

const D = window.RADAR;
const MODEL = D.model;

/** Escape text for HTML. */
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** $1,234,567 or $1.23B. */
function money(n) {
  if (n === null || n === undefined) return '—';
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
  return '$' + Math.round(n).toLocaleString('en-US');
}

function moneyFull(n) {
  if (n === null || n === undefined) return '—';
  return '$' + Math.round(n).toLocaleString('en-US');
}

function pct(g) {
  if (g === null || g === undefined) return '—';
  const v = g.toFixed(1) + '%';
  const cls = g > 0 ? 'up' : g < 0 ? 'down' : '';
  return '<span class="' + cls + '">' + (g > 0 ? '+' : '') + v + '</span>';
}

function ageText(a) {
  if (a === null || a === undefined) return '—';
  if (a < 365) return a + 'd';
  return (a / 365).toFixed(1) + 'y';
}

// ---------------------------------------------------------------- farm steps (mirrors lib/model.ts)

function capitalFor(tvl) {
  if (tvl >= 1e9) return 250;
  if (tvl >= 1e8) return 150;
  if (tvl >= 5e7) return 100;
  return 50;
}

function holdDaysFor(age) {
  if (age === null || age === undefined) return 60;
  if (age < 180) return 90;
  if (age < 365) return 60;
  return 45;
}

function actionFor(row, capital, chain) {
  const c = (row.c || '').toLowerCase();
  const name = row.n;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'Lend $' + capital + ' of USDC into ' + name + "'s lending market on " + chain + ' and leave the deposit earning.';
  if (c.includes('dex')) return 'Add $' + capital + " of liquidity to " + name + "'s deepest pool on " + chain + ', a stable pair if one is listed, and hold the LP position.';
  if (c.includes('yield') || c.includes('leveraged farm')) return 'Deposit $' + capital + " into " + name + "'s largest vault on " + chain + ' and keep the vault shares in the farming wallet.';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) return 'Post $' + capital + ' of USDC as collateral on ' + name + ' and open a single small hedged position, then leave it alone.';
  if (c.includes('bridge')) return 'Move $' + capital + ' of USDC across ' + name + ' onto ' + chain + ' and put the bridged funds to work in the destination app.';
  if (c.includes('staking') || c.includes('restak')) return 'Stake $' + capital + ' through ' + name + ' on ' + chain + ' and keep the staking receipt in the same wallet.';
  if (c.includes('rwa')) return 'Mint or buy $' + capital + " of " + name + "'s tokenised asset on " + chain + ' and hold it in the farming wallet.';
  if (c.includes('insurance')) return 'Buy $' + capital + ' of cover on ' + name + ' for a position on ' + chain + ' and keep the policy active.';
  if (c.includes('prediction')) return 'Fund $' + capital + ' and take one position in an active market on ' + name + ', then let it settle.';
  if (c.includes('stable')) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it.';
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares until the window ends.';
  if (c.includes('payments')) return 'Route $' + capital + ' of real payments through ' + name + ' on ' + chain + ' over two separate weeks.';
  return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open for the full window.';
}

function stepText(step) {
  let s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
  if (s.length > 600) s = s.slice(0, 597) + '...';
  if (s.length < 20) s = s + " Keep the position open and check the protocol's own page for updates.";
  return s;
}

/** The six farm steps for a board row — the same plan board.json carries. */
function farmStepsFor(row) {
  const chain = row.h && row.h.length > 0 ? row.h[0] : 'its main chain';
  const capital = capitalFor(row.t);
  const hold = holdDaysFor(row.a);
  const action = actionFor(row, capital, chain);
  const gas = capital >= 150 ? 8 : 4;
  return [
    { text: 'Open a fresh wallet that holds only the funds you plan to farm, and write its seed phrase on paper, never in a screenshot.', cost: 'about $2 of gas for the first transaction', time: '5 minutes' },
    { text: action, cost: '$' + capital + ' of capital and about $' + gas + ' of gas', time: '15 minutes to set up' },
    { text: 'Do one qualifying action each week on ' + chain + ', such as a deposit, a borrow, a swap or a vote, so the wallet shows repeat use.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
    { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
    { text: "Before you withdraw, open " + row.n + "'s own points or rewards page from the link the protocol itself publishes and claim only there.", cost: 'free to check, and never pay anyone to claim for you', time: '10 minutes' },
    { text: 'Write the wallet, the dates and every transaction hash in a farm log so you can repeat the position or unwind it cleanly.', cost: 'nothing but the log', time: '5 minutes' },
  ].map(stepText);
}

// ---------------------------------------------------------------- model arithmetic (mirrors lib/model.ts)

function growthMult(g) {
  const raw = g === null || g === undefined ? 0 : g;
  const clamped = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, raw));
  return 1 + (clamped / 100) * MODEL.growth_weight;
}

function ageMult(a) {
  const age = a === null || a === undefined ? MODEL.unknown_age_days : a;
  return MODEL.age_floor + (Math.min(Math.max(age, 0), MODEL.age_days) / MODEL.age_days) * MODEL.age_range;
}

// ---------------------------------------------------------------- board table

const state = { q: '', cat: '', chain: '', tier: '', sort: 'rank', view: 'board', detail: null };

function filteredRows() {
  const q = state.q.trim().toLowerCase();
  let rows = D.rows.filter((row) => {
    if (q && !(row.n.toLowerCase().includes(q) || row.s.toLowerCase().includes(q))) return false;
    if (state.cat && row.c !== state.cat) return false;
    if (state.chain && !(row.h || []).includes(state.chain)) return false;
    if (state.tier && row.y !== state.tier) return false;
    return true;
  });
  const key = state.sort;
  const by = {
    rank: (a, b) => a.r - b.r,
    name: (a, b) => (a.n < b.n ? -1 : a.n > b.n ? 1 : 0),
    cat: (a, b) => (a.c || '').localeCompare(b.c || '') || a.r - b.r,
    tvl: (a, b) => b.t - a.t || a.r - b.r,
    growth: (a, b) => (b.g === null ? -1 : a.g === null ? 1 : b.g - a.g) || a.r - b.r,
    age: (a, b) => (b.a === null ? -1 : a.a === null ? 1 : b.a - a.a) || a.r - b.r,
    value: (a, b) => b.v - a.v || a.r - b.r,
  };
  rows = rows.slice().sort(by[key] || by.rank);
  return rows;
}

function tierBadge(y) {
  if (y === 'W') return '<span class="tier w" title="Watchlist">W</span>';
  if (y === 'A') return '<span class="tier a" title="Early radar">A</span>';
  return '<span class="tier b" title="Extended row">B</span>';
}

function renderBoard() {
  const rows = filteredRows();
  document.getElementById('count').textContent =
    rows.length + ' of ' + D.rows.length + ' protocols shown — ' +
    D.watchlist_size + ' watchlist, ' + D.early_size + ' early, ' + D.extended_size + ' extended.';
  const tb = document.getElementById('rows');
  tb.innerHTML = rows.map((row) => {
    const top = row.r <= 3 ? ' top' : '';
    return '<tr data-slug="' + esc(row.s) + '"' + (state.detail === row.s ? ' class="selected"' : '') + '>' +
      '<td><span class="rank-badge' + top + '">' + row.r + '</span></td>' +
      '<td><strong>' + esc(row.n) + '</strong>' + tierBadge(row.y) + '<br><span class="slug">' + esc(row.s) + '</span></td>' +
      '<td>' + esc(row.c || '—') + '</td>' +
      '<td>' + esc((row.h || []).join(', ') || '—') + '</td>' +
      '<td class="num">' + money(row.t) + '</td>' +
      '<td class="num">' + pct(row.g) + '</td>' +
      '<td class="num">' + ageText(row.a) + '</td>' +
      '<td class="num"><strong>' + money(row.v) + '</strong></td>' +
      '<td class="num">' + row.m.toFixed(3) + '×</td></tr>';
  }).join('');
}

// ---------------------------------------------------------------- live + comparables

function renderLive() {
  document.getElementById('liveRows').innerHTML = D.live.map((row) => {
    const ratio = row.t > 0 && row.k !== null ? (row.k / row.t).toFixed(3) + '×' : '—';
    return '<tr><td><strong>' + esc(row.n) + '</strong><br><span style="color:var(--muted);font-size:12px">' + esc(row.s) + '</span></td>' +
      '<td>' + esc(row.c || '—') + '</td><td>' + esc((row.h || []).join(', ') || '—') + '</td>' +
      '<td class="num">' + money(row.t) + '</td><td class="num">' + money(row.k) + '</td>' +
      '<td class="num">' + pct(row.g) + '</td><td class="num">' + ratio + '</td></tr>';
  }).join('');
}

function renderComparables() {
  document.getElementById('compRows').innerHTML = D.comparables.map((line) =>
    '<tr><td>' + esc(line.category) + '</td><td class="num">' + line.n + '</td>' +
    '<td class="num">' + line.median.toFixed(3) + '×</td><td class="num"><strong>' + line.multiple.toFixed(3) + '×</strong></td></tr>'
  ).join('');
  document.getElementById('globalMedian').textContent = D.global_median.toFixed(3) + '×';
}

// ---------------------------------------------------------------- detail view

function renderDetail() {
  const box = document.getElementById('detail');
  if (!state.detail) { box.hidden = true; return; }
  const row = D.rows.find((r) => r.s === state.detail);
  if (!row) { box.hidden = true; return; }
  const gm = growthMult(row.g);
  const am = ageMult(row.a);
  const base = row.t * row.m;
  const steps = farmStepsFor(row);
  const tierName = row.y === 'W' ? 'Watchlist' : row.y === 'A' ? 'Early radar' : 'Extended row';
  document.getElementById('detailBody').innerHTML =
    '<h2>' + esc(row.n) + ' <span style="font-size:15px;color:var(--muted)">#' + row.r + ' &middot; ' + tierName + '</span></h2>' +
    '<p style="color:var(--muted)">' + esc(row.s) + ' &middot; ' + esc(row.c || 'Uncategorised') + ' &middot; ' + esc((row.h || []).join(', ') || 'no chain listed') + '</p>' +
    '<div class="kv">' +
    '<div><div class="k">Implied value</div><div class="v">' + moneyFull(row.v) + '</div></div>' +
    '<div><div class="k">TVL</div><div class="v">' + moneyFull(row.t) + '</div></div>' +
    '<div><div class="k">7-day change</div><div class="v">' + (row.g === null ? '—' : (row.g > 0 ? '+' : '') + row.g.toFixed(1) + '%') + '</div></div>' +
    '<div><div class="k">Age</div><div class="v">' + ageText(row.a) + '</div></div>' +
    '<div><div class="k">Category multiple</div><div class="v">' + row.m.toFixed(3) + '×</div></div>' +
    '</div>' +
    '<h3>How the value is worked out</h3>' +
    '<p class="math">' + money(row.t) + ' TVL &times; ' + row.m.toFixed(3) + ' (' + esc(row.c || 'Uncategorised') + ' multiple) = ' + money(base) +
    ' &times; ' + gm.toFixed(2) + ' growth &times; ' + am.toFixed(2) + ' age &times; ' + MODEL.pre_token_haircut + ' pre-token haircut = <strong>' + money(row.v) + '</strong></p>' +
    '<p class="fine">The multiple is the median market-cap-to-TVL ratio of trading tokens in this category, shrunk toward the global median of ' + D.global_median.toFixed(3) + '×. The growth factor uses the 7-day TVL change clamped to &minus;50%…+100%.</p>' +
    (row.y === 'B' ? '<p class="fine"><strong>Extended row:</strong> this is a wrapped, bridged or staked product, so treat its launch value as indicative — the clean launch candidates are the W and A rows.</p>' : '') +
    '<h3>Farm plan — six steps</h3>' +
    '<ol class="steps">' + steps.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ol>' +
    '<p class="fine">Costs are gas plus the capital in the position; nothing here asks you to pay anyone to claim. A token may never launch — the plan is preparation, not a promise.</p>';
  box.hidden = false;
  window.scrollTo({ top: box.getBoundingClientRect().top + window.scrollY - 12, behavior: 'auto' });
}

// ---------------------------------------------------------------- wiring

function setView(view) {
  state.view = view;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  document.getElementById('view-board').hidden = view !== 'board';
  document.getElementById('view-live').hidden = view !== 'live';
  document.getElementById('view-method').hidden = view !== 'method';
}

function fillSelect(id, values) {
  const sel = document.getElementById(id);
  values.forEach((v) => {
    const o = document.createElement('option');
    o.value = v; o.textContent = v;
    sel.appendChild(o);
  });
}

function init() {
  document.getElementById('asOf').textContent = D.as_of;
  document.getElementById('source').textContent = D.source;
  document.getElementById('chips').innerHTML =
    '<span class="chip"><b>' + D.board_size + '</b> protocols ranked</span>' +
    '<span class="chip"><b>' + D.watchlist_size + '</b> on the watchlist</span>' +
    '<span class="chip">model <b>' + esc(D.model_version) + '</b></span>' +
    '<span class="chip">global median <b>' + D.global_median.toFixed(3) + '×</b></span>' +
    '<span class="chip">floor <b>' + money(D.floor_usd) + '</b></span>';
  fillSelect('cat', [...new Set(D.rows.map((r) => r.c).filter(Boolean))].sort());
  fillSelect('chain', [...new Set(D.rows.flatMap((r) => r.h || []))].sort());

  // Deep-link state: #view=live, #q=..., #cat=..., #chain=..., #tier=W, #detail=slug
  const hash = new URLSearchParams((window.location.hash || '').slice(1));
  if (hash.get('view')) state.view = hash.get('view');
  if (hash.get('q')) { state.q = hash.get('q'); document.getElementById('q').value = state.q; }
  if (hash.get('cat')) { state.cat = hash.get('cat'); document.getElementById('cat').value = state.cat; }
  if (hash.get('chain')) { state.chain = hash.get('chain'); document.getElementById('chain').value = state.chain; }
  if (hash.get('tier')) { state.tier = hash.get('tier'); document.getElementById('tier').value = state.tier; }
  if (hash.get('sort')) { state.sort = hash.get('sort'); document.getElementById('sort').value = state.sort; }
  if (hash.get('detail')) state.detail = hash.get('detail');

  document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => { setView(b.dataset.view); }));
  document.getElementById('q').addEventListener('input', (e) => { state.q = e.target.value; renderBoard(); });
  document.getElementById('cat').addEventListener('change', (e) => { state.cat = e.target.value; renderBoard(); });
  document.getElementById('chain').addEventListener('change', (e) => { state.chain = e.target.value; renderBoard(); });
  document.getElementById('tier').addEventListener('change', (e) => { state.tier = e.target.value; renderBoard(); });
  document.getElementById('sort').addEventListener('change', (e) => { state.sort = e.target.value; renderBoard(); });
  document.querySelectorAll('#board thead th[data-sort]').forEach((th) => th.addEventListener('click', () => {
    const map = { rank: 'rank', name: 'name', cat: 'cat', tvl: 'tvl', growth: 'growth', age: 'age', value: 'value' };
    state.sort = map[th.dataset.sort] || 'rank';
    document.getElementById('sort').value = state.sort;
    renderBoard();
  }));
  document.getElementById('rows').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    state.detail = tr.dataset.slug;
    renderBoard();
    renderDetail();
  });
  document.getElementById('closeDetail').addEventListener('click', () => { state.detail = null; renderBoard(); renderDetail(); });

  setView(state.view);
  renderBoard();
  renderLive();
  renderComparables();
  renderDetail();
}

if (typeof document !== 'undefined') init();
