// Mana Economist rules engine. Pure functions over a plain-JSON game state.
export const GOODS = ['W', 'U', 'B', 'R', 'G'];
export const GNAME = { W: 'Grain', U: 'Fish', B: 'Peat', R: 'Iron', G: 'Timber' };
export const P0 = 10, SUBS = 4;
const RAR = { common: 0, uncommon: 4, rare: 10, mythic: 18 };
const LAND = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };
export const SHOT = {
  W: ['Relief', m => `calms your unrest by ${6 + 3 * m}`],
  U: ['Insider trading', m => `skims up to ${40 + 30 * m} from a rival's private wealth`],
  B: ['Predatory loan', m => `takes up to ${10 + 8 * m} from a rival's treasury`],
  R: ['Strike', m => `cuts a rival's next harvest by ${10 + 5 * m}%`],
  G: ['Boom', m => `lifts your next harvest by ${10 + 5 * m}%`],
  C: ['Windfall', m => `adds ${5 + 5 * m} to your treasury`],
};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const zero = () => ({ W: 0, U: 0, B: 0, R: 0, G: 0 });
const nul = () => ({ W: null, U: null, B: null, R: null, G: null });

export function rnd(s) {
  s.v = (s.v + 0x6D2B79F5) | 0;
  let t = Math.imul(s.v ^ (s.v >>> 15), 1 | s.v);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function shuffle(a, s) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(s) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

let DB = {}, POOL = [];
export function setDB(cards) {
  DB = {}; POOL = [];
  for (const c of cards) { DB[c.id] = c; POOL.push(c.id); }
  for (const g of GOODS) {
    const real = cards.find(c => /Basic/.test(c.type_line || '') && /Land/.test(c.type_line) && (c.color_identity || [])[0] === g) || {};
    DB['basic-' + g] = { id: 'basic-' + g, name: LAND[g], type_line: 'Basic Land', color_identity: [g], colors: [], cmc: 0, rarity: 'common', usd: 0, img: real.img || '', art: real.art || '', uri: real.uri || '', oracle_text: '' };
  }
  POOL.sort();
}
export const card = id => DB[id];

// What a Magic card is in the economy, derived from its printed characteristics.
export function econ(c) {
  if (c.e) return c.e;
  const t = c.type_line || '', cmc = c.cmc || 0, kw = (c.keywords || []).map(k => k.toLowerCase());
  const cols = ((c.colors && c.colors.length ? c.colors : c.color_identity) || []).filter(x => GOODS.includes(x));
  const e = { role: '', out: {}, wage: 0, cap: 0, calm: 0, trade: 0, tithe: 0, buys: 0, shot: null };
  const spread = n => { const cs = cols.length ? cols : GOODS; for (const g of cs) e.out[g] = +(n / cs.length).toFixed(2); };
  if (/\bLand\b/.test(t)) { e.role = 'Resource'; spread(4); }
  else if (/Creature/.test(t)) {
    e.role = 'Labour';
    const p = parseFloat(c.power);
    spread(1.5 + clamp(isNaN(p) ? 1 : p, 0, 7) * 0.5 + (kw.includes('trample') ? 1 : 0));
    e.wage = 1 + cmc * 0.5;
    if (kw.includes('flying')) e.trade = 3;
    if (kw.includes('lifelink')) e.tithe = 2;
    if (kw.includes('vigilance') || kw.includes('defender')) e.calm = 1;
  }
  else if (/Planeswalker/.test(t)) { e.role = 'Advisor'; e.buys = 1; e.calm = 2; e.wage = 2; }
  else if (/Instant|Sorcery/.test(t)) { e.role = 'Shock'; e.shot = { k: cols[0] || 'C', m: cmc }; }
  else if (/Artifact/.test(t)) { e.role = 'Capital'; e.cap = +(0.03 * (1 + cmc)).toFixed(2); e.wage = 1; }
  else if (/Enchantment/.test(t)) { e.role = 'Institution'; e.calm = 1 + cmc * 0.5; e.wage = 0.5; }
  else { e.role = 'Shock'; e.shot = { k: cols[0] || 'C', m: cmc }; }
  e.base = Math.round(4 * ((e.role === 'Resource' ? 14 : 6) + 4 * cmc + (RAR[c.rarity] || 0) + Math.min(30, (c.usd || 0) * 3)));
  const bits = [];
  const o = Object.entries(e.out).map(([g, n]) => `${n} ${GNAME[g]}`).join(' + ');
  if (o) bits.push(`makes ${o} a round`);
  if (e.cap) bits.push(`+${Math.round(e.cap * 100)}% output from all your cards`);
  if (e.calm) bits.push(`-${e.calm} unrest a round`);
  if (e.trade) bits.push(`+${e.trade} export capacity`);
  if (e.tithe) bits.push(`+${e.tithe} gold a round`);
  if (e.buys) bits.push(`+${e.buys} purchase a turn`);
  if (e.shot) bits.push(`${SHOT[e.shot.k][0]}: ${SHOT[e.shot.k][1](e.shot.m)} (one use)`);
  if (e.wage) bits.push(`upkeep ${e.wage}`);
  e.text = bits.join('; ');
  return c.e = e;
}

export const newPol = () => ({ tax: 0.2, print: 0, ceil: nul(), floor: nul(), quota: nul(), tariff: zero(), subsidy: zero(), ban: {}, embargo: [] });

export function stats(p) {
  const s = { out: zero(), total: 5 * SUBS, cap: 0, calm: 0, trade: 8, tithe: 0, wage: 0, buys: 0 }, sk = p.skill || {};
  for (const id of p.cards) {
    const e = econ(DB[id]);
    for (const g in e.out) { const n = e.out[g] * (1 + (sk[g] || 0)); s.out[g] += n; s.total += n; }
    s.cap += e.cap; s.calm += e.calm; s.trade += e.trade; s.tithe += e.tithe; s.wage += e.wage; s.buys += e.buys;
  }
  return s;
}
export function controls(p) {
  let n = p.pol.embargo.length;
  for (const g of GOODS) n += (p.pol.ceil[g] != null) + (p.pol.floor[g] != null) + (p.pol.quota[g] != null) + (p.pol.tariff[g] > 0) + (p.pol.subsidy[g] > 0) + (p.pol.ban[g] ? 1 : 0);
  return n;
}
export const wealth = p => p.W + (p.T > 0 ? p.T / p.I : p.T) + 0.5 * p.cards.reduce((a, id) => a + econ(DB[id]).base, 0);
export function leader(G, p) {
  let b = null;
  for (const q of G.players) if (q !== p && !q.out && (!b || wealth(q) > wealth(b))) b = q;
  return b;
}
export const price = (G, p, id) => Math.round(econ(DB[id]).base * (G.heat[econ(DB[id]).role] || 1) * p.I);

function draw(G) {
  if (!G.deck.length) G.deck = shuffle(POOL.slice(), G.rs);
  return G.deck.pop();
}

export function newGame(cfg) {
  const G = { round: 1, rounds: cfg.rounds || 12, rs: { v: (cfg.seed | 0) || 1 }, players: [], bazaar: [], deck: [], heat: {}, turn: 0, log: [], hist: [], over: false, winner: -1 };
  const homes = shuffle(GOODS.slice(), G.rs);
  cfg.seats.forEach((st, i) => {
    const h = homes[i % 5];
    G.players.push({ id: i, name: st.name, human: !!st.human, preset: st.preset || '', traits: st.traits || null, home: h, T: 120, W: 0, pop: 10, U: 10, I: 1, stock: zero(), cards: ['basic-' + h, 'basic-' + h, 'basic-' + h], pol: newPol(), last: null, out: false, boom: 0, strike: 0, buysLeft: 2, skill: {}, prot: {} });
  });
  for (let i = 0; i < 8; i++) G.bazaar.push(draw(G));
  G.hist.push(G.players.map(wealth));
  return G;
}

export function buy(G, pid, slot, tid) {
  const p = G.players[pid], id = G.bazaar[slot];
  if (!id || p.buysLeft < 1) return 'No purchases left this turn.';
  const e = econ(DB[id]), c = price(G, p, id);
  if (p.T - c < -100) return 'The bank refuses: too deep in debt.';
  p.T -= c; p.buysLeft--;
  G.heat[e.role] = (G.heat[e.role] || 1) * 1.1;
  G.bazaar.splice(slot, 1); G.bazaar.push(draw(G));
  let msg = `${p.name} bought ${DB[id].name} for ${c}`;
  if (e.shot) {
    const m = e.shot.m;
    let t = G.players[tid]; if (!t || t.out || t === p) t = leader(G, p);
    switch (e.shot.k) {
      case 'W': p.U = Math.max(0, p.U - (6 + 3 * m)); msg += ' and calmed the streets'; break;
      case 'U': if (t) { const x = Math.max(0, Math.min(t.W * (0.04 + 0.02 * m), 40 + 30 * m)); t.W -= x; p.W += x; msg += ` and skimmed ${Math.round(x)} from ${t.name}'s merchants`; } break;
      case 'B': if (t) { const x = Math.max(0, Math.min(t.T, 10 + 8 * m)); t.T -= x; p.T += x; msg += ` and squeezed ${Math.round(x)} from ${t.name}'s treasury`; } break;
      case 'R': if (t) { t.strike = Math.min(0.6, t.strike + 0.1 + 0.05 * m); msg += ` and set off a strike in ${t.name}'s economy`; } break;
      case 'G': p.boom += 0.1 + 0.05 * m; msg += ' and a boom is coming'; break;
      default: p.T += 5 + 5 * m; msg += ' for a windfall';
    }
  } else p.cards.push(id);
  G.log.push(`R${G.round}: ${msg}.`);
  return msg + '.';
}
export function sell(G, pid, idx) {
  const p = G.players[pid], id = p.cards[idx];
  if (!id) return;
  const x = Math.round(econ(DB[id]).base * 0.4);
  p.cards.splice(idx, 1); p.T += x;
  G.log.push(`R${G.round}: ${p.name} sold ${DB[id].name} for ${x}.`);
}

const mkt = (p, g) => Math.max(0.5, P0 * p.I * (3 - 2 * p.stock[g] / p.pop));
function eff(p, g) {
  let x = mkt(p, g); const c = p.pol.ceil[g], f = p.pol.floor[g];
  if (c != null && x > c) x = c;
  if (f != null && x < f) x = f;
  return x;
}

export function resolveRound(G) {
  const live = G.players.filter(p => !p.out), rep = {};
  const before = G.players.map(wealth);
  // 0. World events: trade is not always there when you need it
  let ev = null; const roll = rnd(G.rs);
  if (G.round > 1 && roll < 0.4 && live.length) {
    const k = Math.floor(rnd(G.rs) * 3), v = live[Math.floor(rnd(G.rs) * live.length)];
    ev = { k, id: v.id, text: [`Storms at sea: every economy's export capacity is cut by 60% this round`, `Harvest failure: ${v.name}'s ${GNAME[v.home]} output is halved this round`, `Port closure: nothing moves in or out of ${v.name} this round`][k] };
    G.log.push(`R${G.round}: ${ev.text}.`);
  }
  // 1. Money, production, state costs
  for (const p of live) {
    const s = stats(p), P = P0 * p.I, L = p.last;
    const r = rep[p.id] = { prod: zero(), cons: zero(), price: zero(), imp: zero(), exp: zero(), tax: 0, tariff: 0, cost: 0, sat: 0, notes: [], s };
    if (p.pol.print > 0) { const k = 1 + p.pol.print / (70 * p.pop); p.T += p.pol.print; p.I *= k; if (p.W > 0) p.W /= k; // the inflation tax falls on savers
      r.notes.push(`printed ${p.pol.print}; prices now ${Math.round((p.I - 1) * 100)}% above par`); }
    const f = (1 - p.U / 200) * (1.1 - p.pol.tax) * (1 + p.boom) * (1 - p.strike);
    if (p.strike) r.notes.push('strike cut the harvest');
    if (p.boom) r.notes.push('boom lifted the harvest');
    for (const g of GOODS) {
      const sub = p.pol.subsidy[g] || 0;
      const inc = clamp((((L ? L.price[g] : P) + sub) / P) ** 0.35, 0.6, 1.5);
      const q = (SUBS + s.out[g] * (1 + s.cap)) * inc * f * (ev && ev.k === 1 && ev.id === p.id && g === p.home ? 0.5 : 1);
      r.prod[g] = q; p.stock[g] += q;
      if (sub) { p.T -= sub * q; p.W += sub * q; r.cost += sub * q; }
    }
    p.boom = 0; p.strike = 0;
    const fixed = s.wage * p.I + 2 * controls(p);
    p.T += s.tithe - fixed; r.cost += fixed;
  }
  // 2. Trade: one unit at a time across the widest price gap
  const cap = {}, shut = ev && ev.k === 2 ? ev.id : -1;
  for (const p of live) cap[p.id] = p.id === shut ? 0 : Math.floor(rep[p.id].s.trade * (ev && ev.k === 0 ? 0.4 : 1));
  for (let n = 0; n < 800; n++) {
    let best = null, bg = 0;
    for (const g of GOODS) for (const a of live) {
      if (a.stock[g] < 1 || cap[a.id] < 1 || a.pol.ban[g]) continue;
      const pa = eff(a, g) / a.I; // trade compares real prices, so a debased currency buys no more abroad
      for (const b of live) {
        if (a === b || b.id === shut || a.pol.embargo.includes(b.id) || b.pol.embargo.includes(a.id)) continue;
        const q = b.pol.quota[g]; if (q != null && rep[b.id].imp[g] >= q) continue;
        const tb = b.pol.tariff[g] || 0, pb = eff(b, g) / b.I, gap = pb / (1 + tb) - pa - 0.5;
        if (gap > bg) { bg = gap; best = [a, b, g, (pa + pb / (1 + tb)) / 2, tb]; }
      }
    }
    if (!best) break;
    const [a, b, g, m, tb] = best;
    a.stock[g]--; b.stock[g]++; cap[a.id]--;
    a.W += m * (1 - a.pol.tax); a.T += m * a.pol.tax; rep[a.id].tax += m * a.pol.tax; rep[a.id].exp[g]++;
    b.W -= m * (1 + tb); b.T += m * tb; rep[b.id].tariff += m * tb; rep[b.id].imp[g]++;
  }
  // 3. Consumption, controls, taxes, unrest
  for (const p of live) {
    const r = rep[p.id], P = P0 * p.I; let queue = 0;
    p.skill = p.skill || {}; p.prot = p.prot || {};
    for (const g of GOODS) {
      const S = p.stock[g], c = p.pol.ceil[g], f = p.pol.floor[g], x = mkt(p, g);
      let pr = x, cons = Math.min(S, 1.5 * p.pop);
      if (f != null && x < f) {
        pr = f; cons = Math.min(S, Math.max(0, p.pop * (3 - f / P) / 2));
        const pay = f * (S - cons); p.T -= pay; p.W += pay; r.cost += pay;
        if (pay > 1) r.notes.push(`bought ${(S - cons).toFixed(1)} unsold ${GNAME[g]} at the floor for ${Math.round(pay)}`);
      } else if (c != null && x > c) {
        pr = c; const short = (p.pop * (3 - c / P) / 2 - S) / p.pop;
        if (short > 0.05) { queue += short; r.notes.push(`${GNAME[g]} shortage: queues at the capped price`); }
      }
      const tax = cons * pr * p.pol.tax;
      p.W += P0 * (3 * cons - cons * cons / p.pop) - tax; p.T += tax; r.tax += tax;
      r.cons[g] = cons; r.price[g] = pr; r.sat += Math.min(1, cons / p.pop) / 5;
      p.stock[g] = (S - cons) * 0.5;
      // Infant industry: a protected sector you actually work learns by doing, then goes soft if coddled too long
      const prot = g !== p.home && r.s.out[g] > 0 && (p.pol.tariff[g] >= 0.1 || p.pol.quota[g] != null);
      p.prot[g] = prot ? (p.prot[g] || 0) + 1 : 0;
      if (prot) p.skill[g] = p.prot[g] > 8 ? Math.max(0, (p.skill[g] || 0) - 0.02) : Math.min(0.3, (p.skill[g] || 0) + 0.03);
    }
    p.U = clamp(p.U + (0.8 - r.sat) * 30 + queue * 25 + Math.max(0, p.pol.tax - 0.25) * 40 + (p.I - 1) * 15 - r.s.calm - 1, 0, 100);
    if (r.sat > 0.9 && p.U < 40) p.pop *= 1.04; else if (r.sat < 0.55) p.pop *= 0.97;
    p.I = 1 + (p.I - 1) * 0.95;
    if (p.T < 0) p.T *= 1.08;
    if (p.U >= 100) {
      if (p.T > 0) p.T /= 2;
      if (p.cards.length > 3) p.cards.splice(Math.floor(rnd(G.rs) * p.cards.length), 1);
      p.pol = newPol(); p.U = 60; r.notes.push('REVOLUTION: half the treasury gone, a card lost, all policies repealed');
    }
    if (p.T < -400) { p.out = true; r.notes.push('BANKRUPT: the economy has defaulted and is out'); }
    p.pol.print = 0;
    p.buysLeft = 2 + r.s.buys;
    p.last = { prod: r.prod, cons: r.cons, price: r.price, imp: r.imp, exp: r.exp, tax: r.tax, tariff: r.tariff, cost: r.cost, sat: r.sat, notes: r.notes };
    for (const nt of r.notes) G.log.push(`R${G.round}: ${p.name} ${nt}.`);
  }
  // 4. Bazaar churn, bookkeeping
  G.bazaar.splice(0, 2); G.bazaar.push(draw(G), draw(G));
  for (const k in G.heat) G.heat[k] = 1 + (G.heat[k] - 1) * 0.85;
  const now = G.players.map(wealth); G.hist.push(now);
  const out = { round: G.round, event: ev ? ev.text : '', rows: G.players.map((p, i) => ({ id: p.id, name: p.name, d: now[i] - before[i], w: now[i], notes: rep[p.id] ? rep[p.id].notes : ['out'] })) };
  G.round++;
  const alive = G.players.filter(p => !p.out);
  if (G.round > G.rounds || alive.length <= 1) {
    G.over = true;
    G.winner = alive.sort((a, b) => wealth(b) - wealth(a))[0]?.id ?? -1;
  }
  if (G.log.length > 200) G.log.splice(0, G.log.length - 200);
  return out;
}
