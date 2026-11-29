// Bake a set's card data from Scryfall into data/cards-<set>.json.  Usage: node scripts/fetch-cards.mjs fdn
import { writeFileSync, mkdirSync } from 'node:fs';
import { fetchSet } from '../js/cards.js';
const set = (process.argv[2] || 'fdn').toLowerCase();
const cards = await fetchSet(set, { Accept: 'application/json', 'User-Agent': 'ManaEconomist/0.1 (precogsoftwareservices.com)' }, (n, t) => console.log(`${n}/${t}`));
mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
writeFileSync(new URL(`../data/cards-${set}.json`, import.meta.url), JSON.stringify({ set, t: Date.now(), cards }));
console.log(`wrote ${cards.length} cards`);
