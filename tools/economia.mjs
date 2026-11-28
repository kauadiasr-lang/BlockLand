import { BIOMES, PETS, rollEgg, petIncome, petValue } from '../shared/pets.js';
function sim(minutes, seed) {
  let coins = 2000, rb = 0, up = 0, pets = [], t = 0, log = [], bestBiome = -1; const mul = () => 1 + rb * 0.5 + up * 0.15;
  const cap = () => 10 + (rb >= 1 ? 5 : 0);
  const rebCost = () => 150000 * Math.pow(4, rb);
  for (t = 0; t < minutes * 60; t++) {
    coins += pets.reduce((s, p) => s + petIncome(p.type, p.size, p.mut), 0) * mul();
    // compra: melhor bioma acessível; se cheio, vende o pior se o ovo é melhor em média
    for (let k = 0; k < 3; k++) {
      let bi = -1; for (let i = BIOMES.length - 1; i >= 0; i--) if (coins >= BIOMES[i].eggPrice) { bi = i; break; }
      if (bi < 0) break;
      if (pets.length >= cap() && bi <= bestBiome && coins < BIOMES[bestBiome].eggPrice * 6) break;
      if (pets.length >= cap()) { pets.sort((a, b) => petIncome(a.type, a.size, a.mut) - petIncome(b.type, b.size, b.mut)); const worst = pets[0]; const r = rollEgg(bi); if (petIncome(r.type, r.size, r.mut) <= petIncome(worst.type, worst.size, worst.mut) * 1.0 && true) { /* compra mesmo assim e vende o pior */ } if (coins < BIOMES[bi].eggPrice) break; coins -= BIOMES[bi].eggPrice; coins += petValue(worst.type, worst.size, worst.mut); pets.shift(); const q = rollEgg(bi); if (petIncome(q.type, q.size, q.mut) > petIncome(worst.type, worst.size, worst.mut)) pets.push(q); else coins += petValue(q.type, q.size, q.mut); }
      else { coins -= BIOMES[bi].eggPrice; pets.push(rollEgg(bi)); }
      if (bi > bestBiome) { bestBiome = bi; log.push(`${(t / 60).toFixed(1)}min bioma ${BIOMES[bi].name}`); }
    }
    if (up < 12 && coins >= 8000 * Math.pow(2.1, up) * 3) { coins -= 8000 * Math.pow(2.1, up); up++; }
    if (rb < 10 && coins >= rebCost()) { coins = 2000; up = 0; rb++; log.push(`${(t / 60).toFixed(1)}min RENASCER ${rb}`); }
  }
  return { log, coins, income: pets.reduce((s, p) => s + petIncome(p.type, p.size, p.mut), 0) * mul() };
}
const r = sim(600, 1); console.log(r.log.join('\n')); console.log('final', r.coins.toExponential(2), 'renda/s', r.income.toExponential(2));
