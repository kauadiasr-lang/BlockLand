// Efeitos sonoros sintetizados (Web Audio, sem arquivos): golpe, dano, compra, bloco, cama, explosão, vitória...
let ctx = null, master = null, on = true, vol = 0.6;
function ensure() {
  if (ctx) return ctx;
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = vol; master.connect(ctx.destination); } catch { ctx = null; }
  return ctx;
}
export function setSound(enabled, volume) { on = enabled; if (volume != null) vol = volume; if (master) master.gain.value = on ? vol : 0; }
const tone = (f0, f1, dur, type = 'square', gain = 0.25, delay = 0) => {
  const c = ensure(); if (!c || !on) return; if (c.state === 'suspended') c.resume();
  const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
};
const noise = (dur, gain = 0.3, lp = 1800, delay = 0) => {
  const c = ensure(); if (!c || !on) return; if (c.state === 'suspended') c.resume();
  const n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = c.createBufferSource(); s.buffer = buf; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; const g = c.createGain(); g.gain.value = gain;
  s.connect(f); f.connect(g); g.connect(master); s.start(c.currentTime + delay);
};
export const sfx = {
  unlock: () => { ensure(); },
  click: () => tone(660, 880, 0.06, 'square', 0.12),
  swing: () => noise(0.09, 0.12, 2600),
  hit: () => { tone(220, 90, 0.12, 'sawtooth', 0.28); noise(0.08, 0.2, 1500); },
  hurt: () => { tone(160, 60, 0.22, 'sawtooth', 0.35); noise(0.15, 0.25, 900); },
  place: () => { tone(300, 180, 0.07, 'square', 0.18); },
  breakBlock: () => { noise(0.14, 0.3, 1400); tone(140, 70, 0.1, 'triangle', 0.2); },
  buy: () => { tone(880, 1320, 0.08, 'square', 0.18); tone(1320, 1760, 0.1, 'square', 0.16, 0.07); },
  deny: () => { tone(200, 150, 0.14, 'square', 0.22); },
  heal: () => { tone(520, 1040, 0.18, 'sine', 0.25); tone(780, 1560, 0.18, 'sine', 0.2, 0.08); },
  coin: () => { tone(1200, 1800, 0.07, 'square', 0.14); tone(1800, 2400, 0.12, 'square', 0.12, 0.06); },
  fuse: () => { for (let i = 0; i < 6; i++) tone(900 + i * 60, 600, 0.06, 'square', 0.08, i * 0.35); },
  boom: () => { noise(0.7, 0.7, 700); tone(110, 28, 0.6, 'sawtooth', 0.55); },
  bed: () => { tone(300, 80, 0.5, 'sawtooth', 0.4); tone(200, 60, 0.6, 'square', 0.3, 0.12); noise(0.3, 0.3, 900); },
  alarm: () => { for (let i = 0; i < 4; i++) tone(i % 2 ? 620 : 880, i % 2 ? 620 : 880, 0.16, 'square', 0.22, i * 0.17); },
  event: () => { tone(330, 330, 0.2, 'square', 0.2); tone(440, 440, 0.2, 'square', 0.2, 0.22); tone(660, 660, 0.35, 'square', 0.22, 0.44); },
  win: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.22, 'square', 0.2, i * 0.16)); },
  lose: () => { [392, 330, 262].forEach((f, i) => tone(f, f * 0.9, 0.3, 'triangle', 0.25, i * 0.22)); },
  portal: () => { tone(300, 900, 0.5, 'sine', 0.25); tone(450, 1350, 0.5, 'sine', 0.18, 0.05); },
  // voz de cada mob (0 vaca, 1 ovelha, 2 galinha, 3 zumbi, 4 estourão); kind 'hit' ao apanhar, 'die' ao morrer
  mob: (type, kind = 'hit') => {
    const k = kind === 'die' ? 0.6 : 1;
    if (type === 0) tone(150, 95 * k, 0.32, 'sawtooth', 0.22);
    else if (type === 1) { tone(420, 380, 0.12, 'triangle', 0.2); tone(400, 330 * k, 0.16, 'triangle', 0.18, 0.12); }
    else if (type === 2) { tone(1100, 900, 0.05, 'square', 0.12); tone(1250, 800 * k, 0.07, 'square', 0.1, 0.07); }
    else if (type === 3) { tone(110, 60 * k, 0.35, 'sawtooth', 0.3); noise(0.25, 0.16, 500); }
    else { noise(0.4, 0.22, 3200); tone(500, 200 * k, 0.3, 'sawtooth', 0.12); }
  },
  hatch: () => { [660, 880, 1100, 1320].forEach((f, i) => tone(f, f * 1.05, 0.14, 'square', 0.16, i * 0.09)); },
};
