// Dados do "Steal a Pet": 11 biomas ("tipos") e 83 pets (8,8,8,8,6,8,8,8,7,7,7).
// Nomes, números e visuais são originais; só a estrutura (biomas/pets por bioma) segue o jogo de referência.

export const RARITIES = [
  { id: 'common', name: 'Comum', color: '#b9c2d3', mult: 1, weight: 50, grow: 8 },
  { id: 'uncommon', name: 'Incomum', color: '#5ad66b', mult: 2.2, weight: 25, grow: 14 },
  { id: 'rare', name: 'Raro', color: '#4aa8ff', mult: 5, weight: 13, grow: 24 },
  { id: 'epic', name: 'Épico', color: '#b36bff', mult: 12, weight: 7, grow: 40 },
  { id: 'legendary', name: 'Lendário', color: '#ffae2e', mult: 32, weight: 3.5, grow: 70 },
  { id: 'mythic', name: 'Mítico', color: '#ff4d8d', mult: 90, weight: 1.3, grow: 110 },
  { id: 'secret', name: 'Secreto', color: '#ffe94d', mult: 280, weight: 0.2, grow: 160 },
];
export const SIZES = [
  { id: 'normal', name: 'Normal', weight: 70, mult: 1, scale: 1 },
  { id: 'big', name: 'Grande', weight: 22, mult: 1.6, scale: 1.18 },
  { id: 'huge', name: 'Enorme', weight: 6.5, mult: 3, scale: 1.4 },
  { id: 'giant', name: 'Gigante', weight: 1.5, mult: 7, scale: 1.7 },
];
export const MUTATIONS = [
  { id: 'none', name: '', weight: 85, mult: 1, color: '#ffffff' },
  { id: 'gold', name: 'Dourado', weight: 8, mult: 1.5, color: '#ffcf3a' },
  { id: 'diamond', name: 'Diamante', weight: 4, mult: 2.5, color: '#7fefff' },
  { id: 'rainbow', name: 'Arco-íris', weight: 2, mult: 5, color: '#ff7ad6' },
  { id: 'cosmic', name: 'Cósmico', weight: 1, mult: 10, color: '#9a7bff' },
  // Mutações de evento: só aparecem em ovos durante o evento correspondente.
  { id: 'hacked', name: 'Hackeado', weight: 0, mult: 14, color: '#25ff7a', event: 'hacked' },
  { id: 'alien', name: 'Alienígena', weight: 0, mult: 16, color: '#a6ff3a', event: 'alien' },
  { id: 'electric', name: 'Elétrico', weight: 0, mult: 12, color: '#ffe94d', event: 'storm' },
];
// Eventos do mundo (a cada alguns minutos): mudam o céu e dão chance de mutação especial nos ovos.
export const EVENTS = [
  { id: 'hacked', name: 'SISTEMA HACKEADO', sub: 'Ovos podem gerar pets Hackeados!', mut: 5, color: '#25ff7a', top: '#021208', horizon: '#0c3b1c', fog: '#0a2a14' },
  { id: 'alien', name: 'INVASÃO ALIENÍGENA', sub: 'Ovos podem gerar pets Alienígenas!', mut: 6, color: '#a6ff3a', top: '#1a0a3a', horizon: '#5a2a8a', fog: '#3a1a66' },
  { id: 'storm', name: 'TEMPESTADE ELÉTRICA', sub: 'Ovos podem gerar pets Elétricos!', mut: 7, color: '#ffe94d', top: '#10131f', horizon: '#3a4358', fog: '#2a3144' },
];
export const EVENT_CHANCE = 0.4; // chance de um ovo sair com a mutação do evento ativo


// Sequência de raridades conforme a quantidade de pets do bioma
const SEQ = {
  8: [0, 0, 1, 2, 3, 4, 5, 6],
  7: [0, 0, 1, 2, 3, 4, 5],
  6: [0, 0, 1, 2, 4, 6],
};

// Formato: 'Nome|arquétipo|cor1|cor2|cor3|opções'
const RAW = [
  { name: 'Campina', icon: '🌿', color: '#5fcf6a', pets: [
    'Lebrinha|bunny|#f2efe6|#ffffff|#ffb3c1|ears:long,tail:ball,blush',
    'Ratinho|bunny|#b9b0a8|#f3e8e0|#ff9fb0|ears:round,tail:thin,blush',
    'Ouriço|hedgehog|#8a6a4f|#f1d9b5|#4a3326|spikes,snout:short',
    'Raposinha|fox|#f08a3c|#fff3e0|#3b2a22|ears:point,tail:bushy',
    'Cervo Gentil|deer|#c98d54|#f6e3c8|#7a4b2a|antlers,spots',
    'Urso do Mel|bear|#a8672f|#f3d19c|#3b2410|ears:round,tail:ball',
    'Coruja Sábia|owl|#8c7a63|#efe3cf|#ffcf4a|tufts,disc',
    'Lobo da Lua|fox|#dfe6ff|#ffffff|#8fb0ff|ears:point,tail:bushy,snout:long,glow',
  ] },
  { name: 'Lagoa', icon: '🌊', color: '#3fc2d6', pets: [
    'Pinguinzinho|penguin|#2b3a55|#f4f7ff|#ffa63a|beak',
    'Capivara|bear|#a77a4f|#d9b88a|#4a3322|ears:round,snout:blunt,tail:none',
    'Axolote|frog|#ffb3d1|#ffe3ee|#ff6fa3|gills',
    'Filhote de Tubarão|fish|#5a8fd1|#e8f3ff|#2a4a7a|dorsal',
    'Axolote Tempestade|frog|#7a8cff|#d9e0ff|#ffe35a|gills,spots',
    'Lontra Cintilante|cat|#7ad9c8|#e9fff9|#2b6f62|ears:round,tail:thick,long',
    'Dragão de Cristal|dragon|#8fe3ff|#e6fbff|#ffffff|horns,wings,crystals',
    'Axolote Cavaleiro|frog|#3aa7ff|#bfe6ff|#ffd84d|gills,crown',
  ] },
  { name: 'Vulcão', icon: '🌋', color: '#ff7a3a', pets: [
    'Aranhinha|spider|#3a2a33|#6a4a5a|#ff5a5a|eyes:many',
    'Diabrete|dragon|#c23a3a|#ff9a7a|#ffd24a|horns,wings,small',
    'Orc Fofo|bear|#6aa84f|#c8e6a0|#f3f0d8|ears:point,tusks,tail:none',
    'Gato de Fogo|cat|#ff7a2e|#ffd27a|#ffef9e|ears:point,tail:flame',
    'Demônio de Brasa|dragon|#d93a2b|#ff9d5c|#ffd24a|horns,wings',
    'Dragão Místico|dragon|#a23bff|#e2b5ff|#ffcf5a|horns,wings,spikes',
    'Bruxo|blob|#5a2d82|#a77bd6|#ffd24a|hat,stars',
    'Dragão do Inferno|dragon|#ff3b1f|#ffb347|#fff1a8|horns,wings,spikes,flame',
  ] },
  { name: 'Doceria', icon: '🍭', color: '#ff7ab8', pets: [
    'Porquinho|bear|#ffb3c8|#ffe3ea|#ff8aa8|ears:floppy,snout:pig,tail:curl',
    'Gatinho Doce|cat|#ffc2e0|#fff0f7|#ff7ab8|ears:point,tail:curve,blush',
    'Abelhinha|insect|#ffd23f|#3a2a14|#ffffff|stripes,antennae',
    'Pandinha Ruivo|fox|#d9622b|#fff0e0|#3a2218|ears:round,tail:ringed',
    'Doninha de Algodão|cat|#ffffff|#ffd9ec|#b9a0ff|ears:round,tail:ball,long',
    'Panda de Pelúcia|bear|#ffffff|#2a2a2e|#2a2a2e|ears:round,patch',
    'Gato Coringa|cat|#a56bff|#ffe27a|#2ad4a8|hat,ears:point,tail:curve',
    'Leão de Algodão|cat|#ffc47a|#fff0d0|#ff7ab8|mane,tail:tuft,glow',
  ] },
  { name: 'Cosmos', icon: '🪐', color: '#7a5cff', pets: [
    'Alienzinho|blob|#8aff9a|#d6ffe0|#1b3d28|antennae,eyes:big',
    'Robozinho|robot|#9aa6c4|#e8eeff|#4ac8ff|visor,antenna',
    'Estrelinha|blob|#ffe27a|#fff6c8|#ff9a3a|stars,eyes:big',
    'Raposa Cometa|fox|#5a4aff|#c8c0ff|#ffe27a|ears:point,tail:comet',
    'Urso Astronauta|bear|#e8eeff|#ffffff|#4a6aff|helmet,ears:none',
    'Entidade Cósmica|blob|#2a1d5c|#6a4ad6|#ff7ad6|halo,galaxy,eyes:big,glow',
  ] },
  { name: 'Neve', icon: '❄️', color: '#9be7ff', pets: [
    'Coelho da Neve|bunny|#f4fbff|#ffffff|#ffb3c1|ears:long,tail:ball,blush',
    'Raposa Ártica|fox|#eaf6ff|#ffffff|#6a7a8a|ears:point,tail:bushy',
    'Coruja Branca|owl|#f4f7ff|#ffffff|#ffb43a|tufts,disc',
    'Filhote de Lobo|fox|#9aa8b8|#e8f0f8|#2a3440|ears:point,tail:bushy,snout:long',
    'Urso Polar|bear|#f2f6fb|#ffffff|#2a3440|ears:round,tail:ball',
    'Pinguim Imperador|penguin|#232a3c|#fbfcff|#ffc43a|beak,patch',
    'Senhor do Gelo|dragon|#9fe8ff|#e6fbff|#ffffff|horns,wings,crystals',
    'Yeti|bear|#dfe8f2|#ffffff|#6aa8d6|ears:round,fur,tail:none,horns',
  ] },
  { name: 'Sakura', icon: '🌸', color: '#ff9ac8', pets: [
    'Ratinho Mochi|bunny|#ffe9f0|#ffffff|#ff9ac0|ears:round,tail:thin,blush',
    'Panda de Bambu|bear|#ffffff|#3a3a40|#7ac98a|ears:round,patch,leaf',
    'Salamandra|frog|#ff9a7a|#ffe3d0|#d94a3a|spots,gills',
    'Ninja Ruivo|fox|#c2402a|#f6e0d0|#2a2a2e|ears:round,tail:ringed,mask',
    'Tanuki|bear|#8a6a4f|#e3cfae|#3a2a1f|ears:round,tail:ball,hat',
    'Cervo Sakura|deer|#ffd0e0|#fff4f8|#ff7aa8|antlers,blossoms',
    'Espírito Raposa|fox|#fff0f8|#ffd0e8|#ff7ad0|ears:point,tail:bushy,tails:3,glow',
    'Tigre Oni|cat|#e8473a|#ffe0c0|#2a1a2a|ears:point,stripes,horns,mane',
  ] },
  { name: 'Céu', icon: '☁️', color: '#ffe27a', pets: [
    'Pintinho Santo|penguin|#fff3a8|#ffffff|#ffae3a|beak,halo,wings',
    'Porquinho Alado|bear|#ffd9e6|#ffffff|#ff9ab8|ears:floppy,snout:pig,tail:curl,wings',
    'Mariposa Sagrada|insect|#fff6e0|#ffe0a0|#ffb43a|antennae,bigwings',
    'Vaca Celestial|bear|#ffffff|#2a2a2e|#ffd0a0|ears:floppy,spots,horns,snout:blunt',
    'Coruja Celeste|owl|#cfe0ff|#ffffff|#ffd23a|tufts,disc,halo',
    'Serafim|penguin|#ffffff|#fff0b0|#ffd23a|wings,halo,beak,bigwings',
    'Pégaso|deer|#ffffff|#e0ecff|#7ac8ff|wings,horse,mane',
    'Arcanjo|penguin|#fffbe8|#ffe27a|#ffffff|wings,halo,beak,bigwings,crown,glow',
  ] },
  { name: 'Submundo', icon: '💀', color: '#9a5cff', pets: [
    'Aranha Sombria|spider|#1d1626|#44305a|#9aff3a|eyes:many',
    'Chama Viva|blob|#ff7a2a|#ffd24a|#fff6c0|flame,eyes:big',
    'Cão Infernal|fox|#3a2230|#7a4a5a|#ff5a2a|ears:point,tail:flame,snout:long',
    'Presa Navalha|cat|#4a2f6a|#9a7ad6|#ffffff|ears:point,tail:curve,fangs',
    'Gárgula|dragon|#6a6a78|#a8a8b8|#ffd24a|horns,wings,stone',
    'Touro Sombrio|bear|#2a1f33|#5a4468|#ff5a8a|ears:point,horns,big,tail:none',
    'Cavalo Esqueleto|deer|#e8e4d8|#bdb8a8|#7aff9a|horse,mane,skeleton,glow',
  ] },
  { name: 'Floresta Encantada', icon: '🍄', color: '#6af0b0', pets: [
    'Lagartixa Prisma|frog|#6af0c0|#d8fff0|#ff7ad6|spots',
    'Besouro Pétala|insect|#ff9ad0|#ffe0f0|#7a3a5a|antennae,spots,bigwings',
    'Esquilo Brilho|fox|#c98a54|#ffe9c8|#ffd24a|ears:round,tail:huge,glow',
    'Coelho Astral|bunny|#d9c8ff|#ffffff|#7a5cff|ears:long,tail:ball,antlers',
    'Duende|penguin|#6ac85a|#e0ffd0|#d9462a|hat,beak',
    'Raposa Estelar|fox|#7ad6c8|#e0fff8|#ffe27a|ears:point,tail:comet,stars',
    'Leão Solar|cat|#ffb84a|#fff0c0|#ff7a2a|mane,tail:tuft,glow,crown',
  ] },
  { name: 'Cavernas de Cristal', icon: '💎', color: '#7ae6f0', pets: [
    'Toupeira Gema|bear|#8a7a9a|#d6c8e6|#7ae6f0|ears:round,snout:blunt,tail:none,gems',
    'Morcego de Quartzo|blob|#c8a8ff|#f0e0ff|#ff7ad6|wings,ears,eyes:big',
    'Ouriço Cristal|hedgehog|#a8d6f0|#e8f8ff|#7a8cff|spikes,crystals,snout:short',
    'Tartaruga Geodo|turtle|#8a7ad6|#e0d6ff|#7ae6f0|crystals',
    'Pantera Ametista|cat|#5a2d9a|#b08af0|#ff7ad6|ears:point,tail:curve,long,gems',
    'Fênix de Opala|penguin|#ffd6f0|#ffffff|#7ae6f0|wings,bigwings,beak,flame,crest',
    'Dragão de Diamante|dragon|#bff6ff|#ffffff|#7ae6f0|horns,wings,crystals,spikes,glow',
  ] },
];

const parseOpts = (s) => { const o = {}; s.split(',').filter(Boolean).forEach((t) => { const [k, v] = t.split(':'); o[k] = v ?? true; }); return o; };

// Regras de renascimento compartilhadas (servidor e cliente usam os mesmos números)
export const REBIRTH = { base: 150000, growth: 4, max: 10, bonus: 0.5 };
export const rebirthCost = (n) => Math.floor(REBIRTH.base * Math.pow(REBIRTH.growth, n));

// Fábrica (melhoria de renda) compartilhada
export const FACTORY = { base: 8000, growth: 2.1, max: 12, bonus: 0.15 };
export const factoryCost = (lvl) => Math.floor(FACTORY.base * Math.pow(FACTORY.growth, lvl));

export const BIOMES = [];
export const PETS = []; // lista plana; índice = id do tipo de pet
RAW.forEach((b, bi) => {
  const seq = SEQ[b.pets.length];
  const incomeBase = Math.round(2 * Math.pow(3.6, bi));
  const biome = { id: bi, name: b.name, icon: b.icon, color: b.color, incomeBase, eggPrice: incomeBase * 40, pets: [] };
  b.pets.forEach((line, i) => {
    const [name, arch, c1, c2, c3, opts] = line.split('|');
    const pet = { type: PETS.length, biome: bi, name, arch, c1, c2, c3, opts: parseOpts(opts || ''), rarity: seq[i] };
    PETS.push(pet); biome.pets.push(pet.type);
  });
  BIOMES.push(biome);
});
// Preço do ovo = renda média esperada do bioma × tempo de retorno alvo (1:30 no primeiro bioma até ~13:00 no último).
export const expectedIncome = (bi) => {
  const b = BIOMES[bi], rs = [...new Set(b.pets.map((t) => PETS[t].rarity))], wr = rs.reduce((s, r) => s + RARITIES[r].weight, 0);
  const er = rs.reduce((s, r) => s + (RARITIES[r].weight / wr) * RARITIES[r].mult, 0);
  const es = SIZES.reduce((s, x) => s + x.weight * x.mult, 0) / SIZES.reduce((s, x) => s + x.weight, 0), em = MUTATIONS.reduce((s, x) => s + x.weight * x.mult, 0) / MUTATIONS.reduce((s, x) => s + x.weight, 0);
  return b.incomeBase * er * es * em;
};
BIOMES.forEach((b, bi) => { const raw = expectedIncome(bi) * (90 + 70 * bi), mag = Math.pow(10, Math.floor(Math.log10(raw)) - 1); b.eggPrice = Math.max(100, Math.round(raw / mag) * mag); });

export const petIncome = (typeIdx, size = 0, mut = 0) => {
  const p = PETS[typeIdx], b = BIOMES[p.biome];
  return b.incomeBase * RARITIES[p.rarity].mult * SIZES[size].mult * MUTATIONS[mut].mult;
};
export const petValue = (typeIdx, size, mut) => Math.floor(petIncome(typeIdx, size, mut) * 22); // vender devolve ~metade do preço médio do ovo

const pick = (list, rnd) => { const t = list.reduce((s, x) => s + x.w, 0); let r = rnd() * t; for (const x of list) { if ((r -= x.w) < 0) return x.v; } return list[list.length - 1].v; };
// Sorteia pet de um ovo do bioma (raridade ponderada entre as existentes no bioma).
export function rollEgg(biomeIdx, rnd = Math.random, eventMut = null) {
  const b = BIOMES[biomeIdx];
  const avail = [...new Set(b.pets.map((t) => PETS[t].rarity))];
  const rar = pick(avail.map((r) => ({ v: r, w: RARITIES[r].weight })), rnd);
  const cands = b.pets.filter((t) => PETS[t].rarity === rar);
  const type = cands[Math.floor(rnd() * cands.length)];
  const size = pick(SIZES.map((s, i) => ({ v: i, w: s.weight })), rnd);
  let mut = pick(MUTATIONS.map((m, i) => ({ v: i, w: m.weight })), rnd);
  if (eventMut != null && rnd() < EVENT_CHANCE) mut = eventMut;
  return { type, size, mut };
}
export const stealTime = (typeIdx) => 1.4 + PETS[typeIdx].rarity * 0.45;

// ---- esteira de pets: uma RETA ao longo do eixo Z, cortando a ilha ao meio, entre dois portais ----
// Os pets saem do portal de ENTRADA (z0), andam até o portal de SAÍDA (z1) e somem nele. Servidor e cliente usam esta mesma conta,
// então a posição de um pet só depende de quando ele nasceu (`born`) e da hora atual.
export const BELT = { x: 0.5, z0: -36.5, z1: 37.5, speed: 2.2, halfW: 2, buyRange: 2.7, lanes: [-1, 0, 1] }; // simétrica em torno de z=0,5 (centro dos cubos)
BELT.life = (BELT.z1 - BELT.z0) / BELT.speed; // segundos até chegar ao portal de saída (~34 s)
export const laneOf = (born) => ((Math.floor(born * 1000) % 3) + 3) % 3; // faixa (esquerda/meio/direita), igual nos dois lados
export const beltPos = (born, t) => ({ x: BELT.x + BELT.lanes[laneOf(born)] * 0.9, z: BELT.z0 + (t - born) * BELT.speed });
