// Headless check: build a fixture set (or read a baked one) and sweep the AI personalities.
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import * as E from '../js/engine.js';
import { PRESETS, playOut } from '../js/ai.js';

export function fixture(n = 240) {
  const s = { v: 7 }, r = () => E.rnd(s), cards = [];
  const types = ['Creature', 'Creature', 'Creature', 'Creature', 'Creature', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land'];
  const kws = ['Flying', 'Trample', 'Lifelink', 'Vigilance', 'Haste'];
  for (let i = 0; i < n; i++) {
    const t = types[Math.floor(r() * types.length)], col = E.GOODS[Math.floor(r() * 5)];
    const cmc = t === 'Land' ? 0 : 1 + Math.floor(r() * 6);
    cards.push({
      id: 'fx' + i, name: `${t} ${i}`, type_line: t === 'Creature' ? 'Creature — Test' : t, cmc,
      colors: t === 'Land' || t === 'Artifact' ? [] : [col], color_identity: t === 'Artifact' ? [] : [col],
      power: t === 'Creature' ? String(Math.max(0, cmc - 1 + Math.floor(r() * 3))) : undefined,
      keywords: t === 'Creature' && r() < 0.35 ? [kws[Math.floor(r() * kws.length)]] : [],
      rarity: ['common', 'common', 'uncommon', 'rare', 'mythic'][Math.floor(r() * 5)], usd: +(r() * r() * 8).toFixed(2),
      oracle_text: 'Fixture card.', img: '', art: '', uri: '',
    });
  }
  return cards;
}

if (process.argv[1].endsWith('sim.mjs')) {
  const baked = new URL('../data/cards-fdn.json', import.meta.url);
  const cards = existsSync(baked) ? JSON.parse(readFileSync(baked)).cards : fixture();
  if (process.argv[2] === '--write') writeFileSync(new URL('../data/cards-test.json', import.meta.url), JSON.stringify({ set: 'test', t: Date.now(), cards }));
  E.setDB(cards);
  const names = Object.keys(PRESETS), N = +process.argv[3] || 600, tally = {};
  names.forEach(n => tally[n] = { g: 0, w: 0, wealth: 0, bust: 0, U: 0 });
  let endT = 0, cardsN = 0, seatsN = 0;
  for (let i = 0; i < N; i++) {
    const pick = E.shuffle(names.slice(), { v: i + 1 }).slice(0, 4);
    const G = playOut(E.newGame({ seats: pick.map(n => ({ name: n, preset: n })), rounds: 12, seed: i + 1 }));
    for (const p of G.players) {
      const t = tally[p.preset]; t.g++; t.wealth += E.wealth(p); t.U += p.U; if (p.out) t.bust++; if (G.winner === p.id) t.w++;
      endT += p.T; cardsN += p.cards.length; seatsN++;
      if (![p.T, p.W, p.U, p.pop, p.I].every(Number.isFinite)) throw new Error('non-finite state in game ' + i);
    }
  }
  console.log(`${N} games of 4, ${cards.length} cards. Avg end treasury ${(endT / seatsN).toFixed(0)}, avg cards held ${(cardsN / seatsN).toFixed(1)}`);
  for (const n of names.sort((a, b) => tally[b].w / tally[b].g - tally[a].w / tally[a].g)) {
    const t = tally[n];
    console.log(n.padEnd(16), `win ${(100 * t.w / t.g).toFixed(0)}%`.padEnd(9), `wealth ${(t.wealth / t.g).toFixed(0)}`.padEnd(13), `unrest ${(t.U / t.g).toFixed(0)}`.padEnd(11), `bust ${(100 * t.bust / t.g).toFixed(0)}%`);
  }
}
