// Conversa com o Stockfish (UCI) e decide como cada bot joga. Licença: GPL v3.
export class Engine {
  constructor(post) { this.post = post; this.chain = Promise.resolve(); this.wait = null; this.lines = []; }
  // Recebe cada linha que o motor imprime
  feed(text) {
    for (const l of String(text).split('\n')) {
      if (l.startsWith('info ') && l.includes(' pv ') && !/(lower|upper)bound/.test(l)) {
        const n = +(l.match(/ multipv (\d+)/)?.[1] ?? 1), s = l.match(/ score (cp|mate) (-?\d+)/);
        if (s) this.lines[n - 1] = { [s[1]]: +s[2], depth: +l.match(/ depth (\d+)/)[1], pv: l.split(' pv ')[1].trim().split(' ') };
      }
      if (this.wait && l.startsWith(this.wait.key)) { const w = this.wait; this.wait = null; w.ok(l); }
    }
  }
  ask(cmds, key) { return new Promise(ok => { this.wait = { key, ok }; cmds.forEach(c => this.post(c)); }); }
  queue(fn) { const p = this.chain.then(fn); this.chain = p.catch(() => {}); return p; }
  init() { return this.queue(async () => { await this.ask(['uci'], 'uciok'); await this.ask(['setoption name Hash value 32', 'isready'], 'readyok'); }); }
  newGame() { return this.queue(() => this.ask(['ucinewgame', 'isready'], 'readyok')); }
  search(position, go, { multipv = 1, elo = 0 } = {}) {
    return this.queue(async () => {
      this.lines = [];
      const best = await this.ask([
        `setoption name MultiPV value ${multipv}`,
        `setoption name UCI_LimitStrength value ${!!elo}`,
        ...(elo ? [`setoption name UCI_Elo value ${elo}`] : []),
        `position ${position}`, `go ${go}`], 'bestmove');
      return { best: best.split(' ')[1], lines: this.lines.filter(Boolean) };
    });
  }
}

export const ELO_MIN = 1320, ELO_MAX = 3190, FULL = 3200;

// O Stockfish só limita a força a partir de 1320. Abaixo disso, o bot olha poucos lances
// à frente (depth), aceita lances piores (t, em centipeões) e às vezes joga sem olhar (slip).
const WEAK = [
  { r: 250, depth: 1, t: 320, slip: .34 },
  { r: 400, depth: 2, t: 220, slip: .22 },
  { r: 700, depth: 4, t: 125, slip: .10 },
  { r: 1000, depth: 5, t: 85, slip: .055 },
  { r: 1320, depth: 6, t: 55, slip: .03 }];
export function weakness(r) {
  let i = WEAK.findIndex(w => w.r >= r); if (i < 1) i = 1;
  const a = WEAK[i - 1], b = WEAK[i], k = Math.max(0, (r - a.r) / (b.r - a.r));
  const mix = key => a[key] + (b[key] - a[key]) * k;
  return { depth: Math.round(mix('depth')), t: mix('t'), slip: mix('slip') };
}
const value = l => l.mate != null ? (l.mate > 0 ? 2000 : -2000) : Math.max(-1500, Math.min(1500, l.cp));

export async function botMove(engine, position, legal, rating, rnd = Math.random) {
  if (rating >= FULL) return (await engine.search(position, 'movetime 1200')).best;
  if (rating >= ELO_MIN) return (await engine.search(position, 'movetime 500', { elo: Math.min(rating, ELO_MAX) })).best;
  const w = weakness(rating);
  if (rnd() < w.slip) return legal[Math.floor(rnd() * legal.length)];
  const { best, lines } = await engine.search(position, `depth ${w.depth}`, { multipv: Math.min(legal.length, 60) });
  if (!lines.length) return best;
  const top = Math.max(...lines.map(value)), odds = lines.map(l => Math.exp((value(l) - top) / w.t));
  let x = rnd() * odds.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lines.length; i++) if ((x -= odds[i]) <= 0) return lines[i].pv[0];
  return best;
}

// Chance de vitória e precisão: fórmulas publicadas pelo Lichess
export const winPct = e => e.mate != null ? (e.mate > 0 ? 100 : 0) : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * e.cp)) - 1);
export const accuracy = loss => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
export const KINDS = {
  best: ['Melhor lance', '★'], good: ['Bom lance', '✓'], inacc: ['Imprecisão', '?!'], mistake: ['Erro', '?'], blunder: ['Erro grave', '??'] };
export const kindOf = (loss, isBest) => isBest ? 'best' : loss < 5 ? 'good' : loss < 10 ? 'inacc' : loss < 20 ? 'mistake' : 'blunder';
