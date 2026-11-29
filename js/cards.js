// Card data: a baked copy on our own server first, the Scryfall API otherwise.
export const trim = c => {
  const f = (c.card_faces && c.card_faces[0]) || {}, iu = c.image_uris || f.image_uris || {};
  return {
    id: c.id, name: c.name, mana_cost: c.mana_cost ?? f.mana_cost ?? '', cmc: c.cmc || 0,
    type_line: c.type_line || f.type_line || '', oracle_text: c.oracle_text ?? f.oracle_text ?? '',
    colors: c.colors || f.colors || [], color_identity: c.color_identity || [],
    power: c.power ?? f.power, toughness: c.toughness ?? f.toughness, keywords: c.keywords || [],
    rarity: c.rarity, usd: parseFloat(c.prices && (c.prices.usd || c.prices.usd_foil)) || 0,
    img: iu.small || '', art: iu.normal || '', uri: c.scryfall_uri || '', set: c.set,
  };
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function fetchSet(set, headers, onProg) {
  const cards = [];
  let url = 'https://api.scryfall.com/cards/search?order=set&unique=cards&q=' + encodeURIComponent(`set:${set} game:paper`);
  while (url) {
    const r = await fetch(url, { headers });
    if (!r.ok) throw new Error(`Scryfall said ${r.status} for set "${set}"`);
    const j = await r.json();
    cards.push(...j.data.map(trim));
    if (onProg) onProg(cards.length, j.total_cards);
    url = j.has_more ? j.next_page : null;
    if (url) await sleep(600); // search is capped at 2 requests a second
  }
  return cards;
}

export async function loadCards(set, onProg) {
  set = set.toLowerCase().replace(/[^a-z0-9]/g, '');
  const key = 'mana-econ-cards-' + set;
  try {
    const c = JSON.parse(localStorage.getItem(key));
    if (c && Date.now() - c.t < 7 * 864e5 && c.cards.length) return c.cards;
  } catch (e) { /* no cache */ }
  let cards = null;
  try {
    const r = await fetch(`data/cards-${set}.json`);
    if (r.ok) cards = (await r.json()).cards;
  } catch (e) { /* not baked */ }
  if (!cards) cards = await fetchSet(set, { Accept: 'application/json' }, onProg);
  try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), cards })); } catch (e) { /* storage full */ }
  return cards;
}
