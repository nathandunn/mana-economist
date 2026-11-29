# Mana Economist

An unofficial Magic: The Gathering fan game where each player runs an economy built from Magic cards:
fix prices, set tariffs, quotas, subsidies and embargoes, print money, and end richer than your rivals.
Play it yourself (hot-seat for several humans), or watch AI economists play each other and sweep their win rates.

- Static site, no build. `index.html` + ES modules in `js/`.
- Card data from the Scryfall API. `node scripts/fetch-cards.mjs fdn` bakes a set into `data/` so the browser does not hit the API.
- `node test/sim.mjs x 600` runs a headless sweep of the six AI personalities.

Unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards.
Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.
