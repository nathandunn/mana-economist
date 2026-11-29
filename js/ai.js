// AI economists: a personality is eight trait sliders, each 0..1.
import * as E from './engine.js';
export const TRAITS = {
  tax: 'Taxation', tariff: 'Tariffs', control: 'Price controls', subsidy: 'Subsidies',
  print: 'Money printing', hostile: 'Hostility', spend: 'Spending', autarky: 'Self-sufficiency',
};
export const PRESETS = {
  'Free Trader': { tax: 0.2, tariff: 0, control: 0, subsidy: 0, print: 0, hostile: 0, spend: 0.7, autarky: 0.1 },
  'Mercantilist': { tax: 0.4, tariff: 0.7, control: 0.1, subsidy: 0.6, print: 0, hostile: 0.4, spend: 0.5, autarky: 0.3 },
  'Central Planner': { tax: 0.5, tariff: 0.3, control: 0.9, subsidy: 0.5, print: 0.3, hostile: 0.2, spend: 0.6, autarky: 0.6 },
  'Monopolist': { tax: 0.3, tariff: 0.2, control: 0.5, subsidy: 0.2, print: 0, hostile: 0.8, spend: 0.6, autarky: 0 },
  'Protectionist': { tax: 0.4, tariff: 0.9, control: 0.2, subsidy: 0.3, print: 0.1, hostile: 0.3, spend: 0.5, autarky: 0.9 },
  'Money Printer': { tax: 0.1, tariff: 0.1, control: 0.6, subsidy: 0.3, print: 0.9, hostile: 0.1, spend: 0.9, autarky: 0.4 },
};

export function aiTurn(G, pid) {
  const p = G.players[pid], t = p.traits || PRESETS[p.preset] || PRESETS['Free Trader'];
  const P = E.P0 * p.I, L = p.last, R = Math.max(1, G.rounds - G.round + 1), pol = p.pol;
  const pr = g => L ? L.price[g] : (g === p.home ? P * 0.6 : P * 2);
  const lead = E.leader(G, p);
  pol.tax = Math.max(0.03, 0.08 + 0.35 * t.tax - (p.U > 60 ? 0.08 : 0));
  pol.embargo = t.hostile > 0.6 && lead && E.wealth(lead) > E.wealth(p) ? [lead.id] : [];
  for (const g of E.GOODS) {
    const r = pr(g) / P, home = g === p.home, ctl = t.control > 0.5 && r > 2.1 && !home;
    pol.tariff[g] = +(t.tariff * (home ? 0 : r > 2.2 ? 0.1 : 0.3)).toFixed(2);
    pol.quota[g] = t.autarky > 0.7 && !home ? 6 : null;
    pol.ceil[g] = ctl ? +(P * (2.3 - 0.5 * t.control)).toFixed(1) : null;
    pol.ban[g] = ctl;
    pol.floor[g] = home && t.hostile > 0.6 && t.control >= 0.4 && r < 0.9 ? +(P * 0.9).toFixed(1) : null;
    pol.subsidy[g] = t.subsidy > 0.3 && (home || r > 1.6) ? Math.round(t.subsidy * 4) : 0;
  }
  // Retaliation: answer a tariff on my export good with one on theirs
  for (const q of G.players) {
    const hit = q !== p && !q.out ? q.pol.tariff[p.home] || 0 : 0;
    if (hit >= 0.2 && q.home !== p.home) pol.tariff[q.home] = Math.max(pol.tariff[q.home], +(Math.min(0.5, hit) * (0.3 + 0.7 * Math.max(t.hostile, t.tariff))).toFixed(2));
  }
  pol.print = t.print > 0.3 && p.T < 60 + 80 * t.print ? Math.round(t.print * 40) : 0;
  for (let n = 0; n < 4 && p.buysLeft > 0; n++) {
    const st = E.stats(p); let best = -1, bv = 0;
    G.bazaar.forEach((id, i) => {
      const e = E.econ(E.card(id)), c = E.price(G, p, id); let v = 0;
      if (e.shot) {
        const k = e.shot.k, m = e.shot.m;
        v = k === 'W' ? (p.U > 40 ? (6 + 3 * m) * 12 : 0)
          : k === 'G' ? (0.1 + 0.05 * m) * st.total * P
          : k === 'C' ? 5 + 5 * m
          : (k === 'U' ? 40 + 25 * m : k === 'B' ? 10 + 8 * m : (0.1 + 0.05 * m) * 100) * (0.3 + t.hostile);
      } else {
        for (const g in e.out) v += e.out[g] * (1 + ((p.skill || {})[g] || 0)) * Math.min(pr(g), P * 3) * (g === p.home ? 1 + (1 - t.autarky) * 0.5 : 1 + t.autarky * 0.5);
        v += e.cap * st.total * P + e.calm * (p.U > 35 ? 14 : 4) + e.trade * 4 + e.tithe + e.buys * 8;
        v = (v - e.wage * p.I) * R;
      }
      const ratio = v / c;
      if (ratio > bv && ratio > 1.8 - t.spend && p.T - c > -40 * t.spend) { bv = ratio; best = i; }
    });
    if (best < 0) break;
    E.buy(G, pid, best, lead ? lead.id : -1);
  }
}

// Play a whole game with every seat on autopilot.
export function playOut(G) {
  while (!G.over) {
    for (const p of G.players) if (!p.out) aiTurn(G, p.id);
    E.resolveRound(G);
  }
  return G;
}
