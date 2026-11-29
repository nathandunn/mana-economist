import * as E from './engine.js';
import { PRESETS, TRAITS, aiTurn, playOut } from './ai.js';
import { loadCards } from './cards.js';

const VERSION = '0.2.1';
const BACK = '<a class="back-to-apps" href="https://apps.precogsoftwareservices.com">← Apps</a>';
const app = document.getElementById('app');
const PC = ['#e6b84f', '#5cc8ff', '#ff7a90', '#7be08a', '#c79bff'];
const GC = { W: '#f3e9b8', U: '#6fb7ff', B: '#b49ac6', R: '#ff8266', G: '#6fcf7f' };
const h = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n0 = x => Math.round(x).toLocaleString(), n1 = x => (+x).toFixed(1);
const chip = g => `<span class="chip" style="background:${GC[g]}"></span>${E.GNAME[g]}`;
const LEGAL = `<p class="legal">Mana Economist v${VERSION} is unofficial Fan Content permitted under the Fan Content Policy. Not approved or endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC. Card data and images come from <a href="https://scryfall.com" target="_blank" rel="noopener">Scryfall</a>. The economic rules are this game's own and are not the rules of Magic.</p>`;

const S = {
  view: 'setup', tab: 'eco', set: 'fdn', cards: [], status: '', rounds: 12, seed: Date.now() % 100000,
  seats: [{ name: 'You', type: 'Human' }, { name: 'Adam', type: 'Free Trader' }, { name: 'Colbert', type: 'Mercantilist' }, { name: 'Gosplan', type: 'Central Planner' }],
  G: null, vp: 0, hand: false, report: null, target: -1, toast: '', f: { q: '', role: '', col: '', sort: 'name' }, modal: null, sweep: null, auto: false,
};
const humans = G => G.players.filter(p => p.human && !p.out);
const turnP = () => S.G.players[S.G.turn];
const mine = () => { const p = turnP(); return p && p.human && !p.out && p.id === S.vp && !S.G.over; };
const save = () => { try { localStorage.setItem('mana-econ-save', JSON.stringify({ set: S.set, G: S.G })); } catch (e) { /* ignore */ } };

async function load(set) {
  S.status = `Loading set "${set}"…`; render();
  try {
    S.cards = await loadCards(set, (n, t) => { S.status = `Fetching from Scryfall: ${n} of ${t}`; render(); });
    S.set = set; E.setDB(S.cards); S.status = `${S.cards.length} cards loaded from set "${set.toUpperCase()}".`;
  } catch (e) { S.status = `Could not load "${set}": ${e.message}`; }
  render();
}

// ---------- turn flow ----------
function step() {
  const G = S.G;
  while (!G.over) {
    if (G.turn >= G.players.length) {
      const rep = E.resolveRound(G); G.turn = 0; save();
      if (humans(G).length) { S.report = rep; render(); return; }
      S.report = null; render();
      if (S.auto && !G.over) setTimeout(step, 500);
      return;
    }
    const p = G.players[G.turn];
    if (p.out) { G.turn++; continue; }
    if (!p.human) { aiTurn(G, p.id); G.turn++; continue; }
    S.vp = p.id; S.target = -1; S.toast = ''; S.hand = humans(G).length > 1; S.tab = 'eco';
    save(); render(); return;
  }
  save(); render();
}

const A = {
  tab: d => { S.tab = d.t; S.toast = ''; },
  load: () => load(document.getElementById('set').value.trim() || 'fdn'),
  addSeat: () => { if (S.seats.length < 5) S.seats.push({ name: 'Seat ' + (S.seats.length + 1), type: 'Free Trader' }); },
  delSeat: d => { if (S.seats.length > 2) S.seats.splice(+d.i, 1); },
  start: () => {
    S.G = E.newGame({ rounds: S.rounds, seed: S.seed, seats: S.seats.map(s => ({ name: s.name, human: s.type === 'Human', preset: s.type, traits: s.type === 'Human' ? null : { ...(s.traits || PRESETS[s.type]) } })) });
    S.view = 'game'; S.tab = humans(S.G).length ? 'eco' : 'world'; S.vp = 0; S.report = null; S.auto = false; S.seen = false; if (humans(S.G).length) { step(); return true; }
  },
  resume: () => { try { const s = JSON.parse(localStorage.getItem('mana-econ-save')); if (s && s.set === S.set) { S.G = s.G; S.view = 'game'; S.vp = (turnP() || S.G.players[0]).id; S.tab = 'eco'; } } catch (e) { /* ignore */ } },
  quit: () => { S.view = 'setup'; S.G = null; S.auto = false; },
  browse: () => { S.view = S.view === 'browse' ? 'setup' : 'browse'; },
  begin: () => { S.hand = false; },
  end: () => { S.G.turn++; step(); return true; },
  next: () => { S.report = null; step(); return true; },
  round: () => { step(); return true; },
  auto: () => { S.auto = !S.auto; if (S.auto) { step(); return true; } },
  buy: d => { S.toast = E.buy(S.G, S.vp, +d.i, S.target); save(); },
  sell: d => { E.sell(S.G, S.vp, +d.i); save(); },
  view: d => { S.vp = +d.i; S.tab = 'eco'; },
  show: d => { S.modal = d.id; },
  hide: () => { S.modal = null; },
  seen: () => { S.seen = true; S.tab = 'world'; },
  sweep: () => { runSweep(); return true; },
};

function runSweep() {
  const names = Object.keys(PRESETS), N = 300, tally = {}; let i = 0;
  names.forEach(n => tally[n] = { g: 0, w: 0, wealth: 0 });
  const chunk = () => {
    for (let k = 0; k < 10 && i < N; k++, i++) {
      const pick = E.shuffle(names.slice(), { v: i + 1 }).slice(0, 4);
      const G = playOut(E.newGame({ seats: pick.map(n => ({ name: n, preset: n })), rounds: S.rounds, seed: i + 1 }));
      for (const p of G.players) { const t = tally[p.preset]; t.g++; t.wealth += E.wealth(p); if (G.winner === p.id) t.w++; }
    }
    S.sweep = { i, N, tally }; render();
    if (i < N) setTimeout(chunk);
  };
  chunk();
}

function setField(el) {
  const d = el.dataset;
  if (d.s) { // setup fields
    const v = el.value;
    if (d.s === 'rounds') S.rounds = +v;
    else if (d.s === 'seed') S.seed = +v || 1;
    else if (d.s === 'name') S.seats[+d.i].name = v || 'Seat';
    else if (d.s === 'type') { S.seats[+d.i].type = v; S.seats[+d.i].traits = v === 'Human' ? null : { ...PRESETS[v] }; }
    else if (d.s === 'trait') { const s = S.seats[+d.i]; s.traits = s.traits || { ...PRESETS[s.type] }; s.traits[d.k] = +v / 100; }
    else if (d.s === 'target') S.target = +v;
    else S.f[d.s] = v;
    return;
  }
  if (!d.p || !mine()) return;
  const pol = turnP().pol, g = d.g, k = d.p, v = el.type === 'checkbox' ? el.checked : el.value === '' ? null : +el.value;
  const cl = (x, a, b) => Math.max(a, Math.min(b, x));
  if (k === 'tax') pol.tax = cl((v || 0) / 100, 0, 0.5);
  else if (k === 'print') pol.print = cl(Math.round(v || 0), 0, 200);
  else if (k === 'embargo') { const id = +d.i; pol.embargo = pol.embargo.filter(x => x !== id); if (v) pol.embargo.push(id); }
  else if (k === 'tariff') pol.tariff[g] = cl((v || 0) / 100, 0, 2);
  else if (k === 'subsidy') pol.subsidy[g] = cl(v || 0, 0, 10);
  else if (k === 'ban') pol.ban[g] = v;
  else pol[k][g] = v == null ? null : Math.max(0, v);
  save();
}
app.addEventListener('click', e => {
  const el = e.target.closest('[data-a]'); if (!el) return;
  if (!A[el.dataset.a](el.dataset)) render();
});
app.addEventListener('change', e => { setField(e.target); render(); });

// ---------- views ----------
function cardBox(c, extra = '') {
  const e = E.econ(c);
  return `<div class="card"><div data-a="show" data-id="${h(c.id)}">${c.img ? `<img loading="lazy" src="${h(c.img)}" alt="${h(c.name)}">` : `<div class="noimg">${h(c.name)}</div>`}</div>
  <b>${h(c.name)}</b><span class="role">${e.role}${c.mana_cost ? ' · ' + h(c.mana_cost) : ''}</span><span>${h(e.text)}</span>${extra}</div>`;
}

function browse() {
  const f = S.f, q = f.q.toLowerCase();
  let list = S.cards.filter(c => (!q || (c.name + ' ' + c.type_line + ' ' + c.oracle_text).toLowerCase().includes(q)) && (!f.role || E.econ(c).role === f.role) && (!f.col || (f.col === 'C' ? !(c.color_identity || []).length : (c.color_identity || []).includes(f.col))));
  const key = { name: c => c.name, price: c => -E.econ(c).base, cmc: c => c.cmc, usd: c => -c.usd }[f.sort];
  list = list.slice().sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
  const opt = (v, t, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`;
  return `<div class="row"><input data-s="q" placeholder="Search name, type or text" value="${h(f.q)}"></div>
  <div class="row" style="margin:8px 0"><select data-s="role">${opt('', 'All roles', f.role)}${['Resource', 'Labour', 'Capital', 'Institution', 'Advisor', 'Shock'].map(r => opt(r, r, f.role)).join('')}</select>
  <select data-s="col">${opt('', 'All colours', f.col)}${E.GOODS.map(g => opt(g, E.GNAME[g] + ' (' + g + ')', f.col)).join('')}${opt('C', 'Colourless', f.col)}</select>
  <select data-s="sort">${opt('name', 'Sort: name', f.sort)}${opt('price', 'Sort: game price', f.sort)}${opt('cmc', 'Sort: mana value', f.sort)}${opt('usd', 'Sort: real price', f.sort)}</select></div>
  <p class="dim">${list.length} of ${S.cards.length} cards. Tap a card for the full view.</p>
  <div class="grid">${list.map(c => cardBox(c, `<small>Base price ${E.econ(c).base}${c.usd ? ` · $${c.usd.toFixed(2)}` : ''}</small>`)).join('')}</div>`;
}

function modal() {
  const c = E.card(S.modal); if (!c) return '';
  const e = E.econ(c);
  return `<div class="over" data-a="hide"><div class="in">${c.art || c.img ? `<img src="${h(c.art || c.img)}" alt="" style="width:100%;max-width:340px;border-radius:14px;display:block;margin:auto">` : ''}
  <h2>${h(c.name)} <small>${h(c.mana_cost || '')}</small></h2><p class="dim">${h(c.type_line)}${c.power != null ? ` · ${h(c.power)}/${h(c.toughness)}` : ''} · ${h(c.rarity || '')}</p>
  <div class="panel"><h3 class="role">In the economy: ${e.role}</h3><p>${h(e.text)}</p><p class="dim">Base price ${e.base}${c.usd ? `, seeded from a real price of $${c.usd.toFixed(2)}` : ''}.</p></div>
  <p class="dim">Printed text (not used by this game): ${h(c.oracle_text || 'none')}</p>
  ${c.uri ? `<p><a href="${h(c.uri)}" target="_blank" rel="noopener">Open on Scryfall</a></p>` : ''}<button>Close</button></div></div>`;
}

function setup() {
  const types = ['Human', ...Object.keys(PRESETS)], ok = S.cards.length > 0;
  let saved = false; try { const s = JSON.parse(localStorage.getItem('mana-econ-save')); saved = !!(s && s.set === S.set && s.G && !s.G.over); } catch (e) { /* ignore */ }
  const sw = S.sweep;
  return `<main><p class="back-to-apps-row">${BACK}</p><h1>Mana Economist</h1><p class="dim">Run an economy built from Magic cards. Fix prices, set tariffs, print money, and end richer than your rivals.</p>
  <div class="panel"><h3>Card set</h3><div class="row"><input id="set" value="${h(S.set)}" placeholder="Scryfall set code"><button class="fix" data-a="load">Load</button><button class="fix" data-a="browse"${ok ? '' : ' disabled'}>Browse cards</button></div><p class="dim">${h(S.status)}</p></div>
  <div class="panel"><h3>Seats</h3>${S.seats.map((s, i) => `<div class="row" style="margin-bottom:6px"><input data-s="name" data-i="${i}" value="${h(s.name)}"><select data-s="type" data-i="${i}">${types.map(t => `<option${t === s.type ? ' selected' : ''}>${t}</option>`).join('')}</select><button class="fix" data-a="delSeat" data-i="${i}"${S.seats.length > 2 ? '' : ' disabled'}>✕</button></div>
  ${s.type === 'Human' ? '' : `<details style="margin:0 0 10px"><summary>Tune ${h(s.name)}'s personality</summary>${Object.entries(TRAITS).map(([k, label]) => { const v = Math.round((s.traits || PRESETS[s.type])[k] * 100); return `<label class="dim">${label}: ${v}<input type="range" min="0" max="100" value="${v}" data-s="trait" data-i="${i}" data-k="${k}"></label>`; }).join('')}</details>`}`).join('')}
  <button data-a="addSeat"${S.seats.length < 5 ? '' : ' disabled'}>Add seat</button><p class="dim">No human seats means you watch the economists play each other. Two or more humans share the device and it hands over turn by turn.</p></div>
  <div class="panel"><div class="row"><label>Rounds<select data-s="rounds">${[8, 12, 16, 20].map(r => `<option${r === S.rounds ? ' selected' : ''}>${r}</option>`).join('')}</select></label><label>Seed<input type="number" data-s="seed" value="${S.seed}"></label></div></div>
  <div class="row"><button class="go" data-a="start"${ok ? '' : ' disabled'}>Start game</button>${saved ? '<button data-a="resume">Resume saved game</button>' : ''}</div>
  <h2>Which economist wins?</h2><p class="dim">Plays 300 four-seat games between the six stock personalities with this card set.</p><button data-a="sweep"${ok ? '' : ' disabled'}>Run sweep</button>
  ${sw ? `<p class="dim">${sw.i} of ${sw.N} games</p><table><tr><th>Personality</th><th>Wins</th><th>Avg wealth</th></tr>${Object.entries(sw.tally).sort((a, b) => b[1].w / (b[1].g || 1) - a[1].w / (a[1].g || 1)).map(([n, t]) => `<tr><td>${n}</td><td>${t.g ? Math.round(100 * t.w / t.g) : 0}%</td><td>${t.g ? n0(t.wealth / t.g) : 0}</td></tr>`).join('')}</table>` : ''}
  <h2>How it works</h2><div class="panel"><p>Every economy needs all five goods. You start strong in one, so you must trade or build for the rest.</p>
  <p><b>Cards:</b> lands are resources, creatures are labour, artifacts are capital, enchantments are institutions, planeswalkers are advisors, instants and sorceries are one-off shocks.</p>
  <p><b>Each turn:</b> buy up to two cards from the bazaar and set policy. When everyone has moved, the round resolves: harvest, trade, consumption, taxes, unrest.</p>
  <p><b>Policies:</b> a price ceiling makes goods cheap but causes shortages and drives goods abroad. A floor props up producers but you must buy what goes unsold. Tariffs earn revenue, choke imports, and let a young industry learn behind them; rivals retaliate. Storms, failed harvests and port closures strike about two rounds in five, so relying on imports is a risk. Subsidies and printing cost you later.</p>
  <p><b>Winning:</b> most wealth after the last round. Treasury below −400 is bankruptcy; unrest at 100 is revolution.</p></div>${LEGAL}</main>`;
}

function eco(p) {
  const s = E.stats(p), L = p.last, lead = S.G.players.slice().sort((a, b) => E.wealth(b) - E.wealth(a));
  const st = (v, l, c = '') => `<div class="stat"><b class="${c}">${v}</b><span>${l}</span></div>`;
  return `<div class="stats">${st(n0(E.wealth(p)), `Wealth (rank ${lead.indexOf(p) + 1} of ${lead.length})`)}${st(n0(p.T), 'Treasury', p.T < 0 ? 'bad' : '')}${st(n0(p.W), 'Private wealth')}${st(n1(p.pop), 'Population')}${st(n0(p.U), 'Unrest', p.U > 60 ? 'bad' : p.U < 25 ? 'good' : '')}${st(Math.round((p.I - 1) * 100) + '%', 'Inflation', p.I > 1.15 ? 'bad' : '')}${st(L ? Math.round(L.sat * 100) + '%' : '–', 'Needs met')}${st(p.cards.length, 'Cards held')}</div>
  <h2>Goods</h2><div class="panel" style="overflow-x:auto"><table><tr><th>Good</th><th>Capacity</th><th>Made</th><th>Used</th><th>Price</th><th>In</th><th>Out</th></tr>
  ${E.GOODS.map(g => `<tr><td>${chip(g)}${g === p.home ? ' ★' : ''}</td><td>${n1(E.SUBS + s.out[g] * (1 + s.cap))}</td><td>${L ? n1(L.prod[g]) : '–'}</td><td>${L ? n1(L.cons[g]) : '–'}</td><td class="${L && L.price[g] > 20 * p.I ? 'bad' : ''}">${L ? n1(L.price[g]) : '–'}</td><td>${L ? L.imp[g] : '–'}</td><td>${L ? L.exp[g] : '–'}</td></tr>`).join('')}</table>
  <p class="dim">★ home good. A population of ${n1(p.pop)} wants about ${n1(p.pop)} of each; the fair price is ${n1(E.P0 * p.I)}. Export capacity ${s.trade} units a round.</p></div>
  ${L ? `<h2>Last round's books</h2><div class="panel"><p>Tax ${n0(L.tax)} · Tariffs ${n0(L.tariff)} · Spending ${n0(L.cost)}</p>${L.notes.map(n => `<p class="bad">${h(n)}</p>`).join('')}</div>` : '<p class="dim">Figures appear after the first round resolves.</p>'}`;
}

function policy(p) {
  const ed = mine() ? '' : ' disabled', pol = p.pol, L = p.last, num = (k, g, v, ph) => `<input type="number" inputmode="decimal" data-p="${k}" data-g="${g}" value="${v ?? ''}" placeholder="${ph}"${ed}>`;
  return `${mine() ? '' : '<p class="dim">Read only: not this seat\'s turn.</p>'}
  <div class="panel"><label>Tax rate: ${Math.round(pol.tax * 100)}%<input type="range" min="0" max="50" value="${Math.round(pol.tax * 100)}" data-p="tax"${ed}></label><p class="dim">Tax funds the treasury. Above 25% it breeds unrest, and all tax dulls production.</p>
  <label>Print money this round<input type="number" data-p="print" value="${pol.print || ''}" placeholder="0"${ed}></label><p class="dim">Instant gold. Each ${Math.round(7 * p.pop)} printed adds about 10% inflation, and your citizens' savings shrink by the same share. Cards and upkeep get dearer and unrest rises.</p></div>
  ${E.GOODS.map(g => `<div class="panel"><h3>${chip(g)}${g === p.home ? ' ★' : ''} <small>last price ${L ? n1(L.price[g]) : '–'}, fair ${n1(E.P0 * p.I)}${(p.skill || {})[g] ? `, skill +${Math.round(p.skill[g] * 100)}%` : ''}</small></h3><div class="pol">
  <div><label>Price ceiling</label>${num('ceil', g, pol.ceil[g], 'none')}</div><div><label>Price floor</label>${num('floor', g, pol.floor[g], 'none')}</div><div><label>Subsidy / unit</label>${num('subsidy', g, pol.subsidy[g] || '', '0')}</div>
  <div><label>Import tariff %</label>${num('tariff', g, pol.tariff[g] ? Math.round(pol.tariff[g] * 100) : '', '0')}</div><div><label>Import quota</label>${num('quota', g, pol.quota[g], 'none')}</div><div><label>Ban exports</label><input type="checkbox" data-p="ban" data-g="${g}"${pol.ban[g] ? ' checked' : ''}${ed}></div></div></div>`).join('')}
  <div class="panel"><h3>Embargo</h3>${S.G.players.filter(q => q !== p && !q.out).map(q => `<label class="row"><input class="fix" type="checkbox" data-p="embargo" data-i="${q.id}"${pol.embargo.includes(q.id) ? ' checked' : ''}${ed}><span>No trade either way with ${h(q.name)}</span></label>`).join('')}
  <p class="dim">Infant industries: a good you make with cards, behind a tariff of 10% or more or a quota, gains 3% output a round up to 30% and keeps it. Protect it longer than 8 rounds running and it goes soft, losing 2% a round. Rivals may answer a tariff of 20% or more on their home good with one on yours.</p><p class="dim">Every active control costs 2 gold a round to administer. You have ${E.controls(p)} active.</p></div>`;
}

function bazaar(p) {
  const G = S.G, can = mine();
  return `<p>Treasury <b>${n0(p.T)}</b> · purchases left <b>${p.buysLeft}</b></p>${S.toast ? `<div class="toast">${h(S.toast)}</div>` : ''}
  <label class="dim">Rival hit by your shock cards<select data-s="target"><option value="-1">The richest rival</option>${G.players.filter(q => q !== p && !q.out).map(q => `<option value="${q.id}"${S.target === q.id ? ' selected' : ''}>${h(q.name)}</option>`).join('')}</select></label>
  <div class="grid" style="margin-top:10px">${G.bazaar.map((id, i) => { const c = E.card(id), pr = E.price(G, p, id); return cardBox(c, `<button class="go" data-a="buy" data-i="${i}"${can && p.buysLeft > 0 && p.T - pr >= -100 ? '' : ' disabled'}>Buy for ${pr}</button>`); }).join('')}</div>
  <p class="dim">Two cards rotate out every round. Each purchase pushes up the price of that kind of card for everyone. You may borrow down to −100 at 8% a round.</p>`;
}

function holdings(p) {
  const can = mine();
  return `<p class="dim">${p.cards.length} cards. Total upkeep ${n1(E.stats(p).wage * p.I)} a round.</p><div class="grid">${p.cards.map((id, i) => cardBox(E.card(id), can ? `<button data-a="sell" data-i="${i}">Sell for ${Math.round(E.econ(E.card(id)).base * 0.4)}</button>` : '')).join('')}</div>`;
}

function world() {
  const G = S.G, ps = G.players.slice().sort((a, b) => E.wealth(b) - E.wealth(a));
  const max = Math.max(1, ...G.hist.flat()), n = Math.max(1, G.hist.length - 1);
  const lines = G.players.map((p, i) => `<polyline fill="none" stroke="${PC[i]}" stroke-width="2" points="${G.hist.map((r, x) => `${(x / n * 300).toFixed(1)},${(140 - r[i] / max * 130).toFixed(1)}`).join(' ')}"/>`).join('');
  return `<div class="panel" style="overflow-x:auto"><table><tr><th>Economy</th><th>Wealth</th><th>Treasury</th><th>Unrest</th><th>Pop</th><th>Cards</th></tr>
  ${ps.map(p => `<tr data-a="view" data-i="${p.id}"><td><span class="chip" style="background:${PC[p.id]}"></span>${h(p.name)}${p.out ? ' (bankrupt)' : ''}<br><small>${p.human ? 'Human' : h(p.preset)} · ${E.GNAME[p.home]}</small></td><td>${n0(E.wealth(p))}</td><td>${n0(p.T)}</td><td>${n0(p.U)}</td><td>${n1(p.pop)}</td><td>${p.cards.length}</td></tr>`).join('')}</table><p class="dim">Tap a row to inspect that economy.</p></div>
  <h2>Wealth by round</h2><div class="panel"><svg viewBox="0 0 300 145" preserveAspectRatio="none">${lines}</svg></div>
  <h2>Prices last round</h2><div class="panel" style="overflow-x:auto"><table><tr><th>Economy</th>${E.GOODS.map(g => `<th>${chip(g)}</th>`).join('')}</tr>${G.players.filter(p => p.last).map(p => `<tr><td>${h(p.name)}</td>${E.GOODS.map(g => `<td>${n1(p.last.price[g])}</td>`).join('')}</tr>`).join('')}</table></div>
  <h2>News</h2><div class="panel">${G.log.slice(-25).reverse().map(l => `<p>${h(l)}</p>`).join('') || '<p class="dim">Nothing yet.</p>'}</div>`;
}

function game() {
  const G = S.G, p = G.players[S.vp], tp = turnP(), hum = humans(G).length;
  const tabs = [['eco', 'Economy'], ['pol', 'Policy'], ['baz', 'Bazaar'], ['own', 'Holdings'], ['world', 'World'], ['cards', 'All cards']];
  const body = { eco: () => eco(p), pol: () => policy(p), baz: () => bazaar(p), own: () => holdings(p), world, cards: browse }[S.tab]();
  let bar;
  if (G.over) bar = '<button class="go" data-a="quit">New game</button>';
  else if (!hum) bar = `<button class="go" data-a="round">Play round ${G.round}</button><button data-a="auto">${S.auto ? 'Pause' : 'Auto-run'}</button><button data-a="quit">Quit</button>`;
  else bar = `${tp && tp.id !== S.vp ? `<button data-a="view" data-i="${tp.id}">Back to ${h(tp.name)}</button>` : ''}<button class="go" data-a="end">End ${h(tp.name)}'s turn</button>`;
  let over = '';
  if (S.modal) over = modal();
  else if (G.over) { const r = G.players.slice().sort((a, b) => (a.out - b.out) || E.wealth(b) - E.wealth(a)); over = S.seen ? '' : `<div class="over"><div class="in"><div class="big">${h(r[0].name)} wins</div>${r.map((q, i) => `<p>${i + 1}. <b>${h(q.name)}</b> <small>${q.human ? 'Human' : h(q.preset)}</small> · ${q.out ? 'bankrupt' : n0(E.wealth(q))}</p>`).join('')}<div class="row" style="margin-top:16px"><button data-a="seen">See the world</button><button class="go" data-a="quit">New game</button></div></div></div>`; }
  else if (S.report) over = `<div class="over"><div class="in"><div class="big">Round ${S.report.round} results</div>${S.report.event ? `<div class="panel"><b class="bad">${h(S.report.event)}</b></div>` : ''}${S.report.rows.map(r => `<div class="panel"><b>${h(r.name)}</b> · wealth ${n0(r.w)} <span class="${r.d >= 0 ? 'good' : 'bad'}">(${r.d >= 0 ? '+' : ''}${n0(r.d)})</span>${r.notes.map(n => `<p class="dim">${h(n)}</p>`).join('')}</div>`).join('')}<button class="go" data-a="next" style="width:100%">Continue</button></div></div>`;
  else if (S.hand) over = `<div class="over"><div class="in" style="text-align:center"><div class="big">Pass the device to ${h(tp.name)}</div><p class="dim">Round ${G.round} of ${G.rounds}</p><button class="go" data-a="begin" style="margin-top:20px;padding:14px 28px">Begin ${h(tp.name)}'s turn</button></div></div>`;
  return `<header><div class="top">${BACK}<div class="grow"><b style="color:${PC[p.id]}">${h(p.name)}</b> <small>${p.human ? '' : h(p.preset) + ' · '}${E.GNAME[p.home]} economy</small></div><small>Round ${Math.min(G.round, G.rounds)} of ${G.rounds}</small></div>
  <nav>${tabs.map(([t, l]) => `<button data-a="tab" data-t="${t}" class="${S.tab === t ? 'on' : ''}">${l}</button>`).join('')}</nav></header>
  <main>${body}${LEGAL}</main><footer class="bar">${bar}</footer>${over}`;
}

function render() {
  const keep = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.s === 'q';
  app.innerHTML = S.view === 'game' ? game() : S.view === 'browse' ? `<header><div class="top">${BACK}<h1 class="grow">All cards</h1><button data-a="browse">Back</button></div></header><main>${browse()}${LEGAL}</main>${S.modal ? modal() : ''}` : setup();
  if (keep) { const q = app.querySelector('[data-s="q"]'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
}

load(new URLSearchParams(location.search).get('set') || 'fdn');
