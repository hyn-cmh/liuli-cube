import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';

// Rubik's cube solver: two-phase (Kociemba-style) search core in WebAssembly,
// driven by node-count budgets (deterministic; no clock reads).
// Phase 1: IDA* over phase-1 depth, 6 rotated/inverse views per cube.
// Phase 2: deep DFS to depth 14 (endpoints at all depths) on hard cubes.
// Phase 3: deep DFS to depth 13 with a large budget on the hardest cubes.

const WASM_B64 = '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';

const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];
function composeMove(a, b) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { const f = b.cp[i]; cp[i] = a.cp[f]; co[i] = (a.co[f] + b.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const f = b.ep[i]; ep[i] = a.ep[f]; eo[i] = (a.eo[f] + b.eo[i]) & 1; }
  return { cp, co, ep, eo };
}
const ID = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
const MOVES = [];
for (let f = 0; f < 6; f++) { let m = ID; for (let p = 0; p < 3; p++) { m = composeMove(m, BASIC[f]); MOVES.push(m); } }
function applyMove(cube, mv) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { const f = mv.cp[i]; cp[i] = cube.cp[f]; co[i] = (cube.co[f] + mv.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const f = mv.ep[i]; ep[i] = cube.ep[f]; eo[i] = (cube.eo[f] + mv.eo[i]) & 1; }
  return { cp, co, ep, eo };
}
const CF = [[8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11], [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]];
const EF = [[5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14]];
const CCOL = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const ECOL = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
function fromFacelets(s) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CF[i][ori]] !== 'U' && s[CF[i][ori]] !== 'D') ori++;
    const c1 = s[CF[i][(ori + 1) % 3]], c2 = s[CF[i][(ori + 2) % 3]], c0 = s[CF[i][ori]];
    let j = -1;
    for (let k = 0; k < 8; k++) if (CCOL[k][0] === c0 && CCOL[k][1] === c1 && CCOL[k][2] === c2) { j = k; break; }
    cp[i] = j; co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = s[EF[i][0]], b = s[EF[i][1]];
    let j = -1, o = 0;
    for (let k = 0; k < 12; k++) if (ECOL[k][0] === a && ECOL[k][1] === b) { j = k; break; }
    if (j < 0) { o = 1; for (let k = 0; k < 12; k++) if (ECOL[k][0] === b && ECOL[k][1] === a) { j = k; break; } }
    ep[i] = j; eo[i] = o;
  }
  return { cp, co, ep, eo };
}
function inverseCube(c) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { cp[c.cp[i]] = i; co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[c.ep[i]] = i; eo[c.ep[i]] = c.eo[i]; }
  return { cp, co, ep, eo };
}
function rotationCubies() {
  const pos = [], nrm = [];
  const add = (p, n) => { pos.push(p); nrm.push(n); };
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) add([c - 1, 1, r - 1], [0, 1, 0]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) add([1, 1 - r, 1 - c], [1, 0, 0]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) add([c - 1, 1 - r, 1], [0, 0, 1]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) add([c - 1, -1, 1 - r], [0, -1, 0]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) add([-1, 1 - r, c - 1], [-1, 0, 0]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) add([1 - c, 1 - r, -1], [0, 0, -1]);
  const key = (p, n) => p.join(',') + '|' + n.join(',');
  const lookup = new Map();
  for (let i = 0; i < 54; i++) lookup.set(key(pos[i], nrm[i]), i);
  const toCubie = (M) => {
    const pi = new Array(54);
    for (let i = 0; i < 54; i++) pi[i] = lookup.get(key(M(pos[i]), M(nrm[i])));
    const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
    for (let c = 0; c < 8; c++) {
      const moved = CF[c].map((f) => pi[f]);
      for (let j = 0; j < 8; j++) if (CF[j].every((f) => moved.includes(f))) { cp[j] = c; co[j] = CF[j].indexOf(moved[0]); break; }
    }
    for (let c = 0; c < 12; c++) {
      const moved = EF[c].map((f) => pi[f]);
      for (let j = 0; j < 12; j++) if (EF[j].every((f) => moved.includes(f))) { ep[j] = c; eo[j] = EF[j].indexOf(moved[0]); break; }
    }
    return { cp, co, ep, eo };
  };
  const rotX = ([x, y, z]) => [x, -z, y];
  const rotZ = ([x, y, z]) => [-y, x, z];
  return [ID, toCubie(rotX), toCubie(rotZ)];
}
let ROTATIONS = null;
function moveIndexOf(m) {
  for (let i = 0; i < 18; i++) {
    const t = MOVES[i];
    let ok = true;
    for (let k = 0; k < 8 && ok; k++) if (t.cp[k] !== m.cp[k] || t.co[k] !== m.co[k]) ok = false;
    for (let k = 0; k < 12 && ok; k++) if (t.ep[k] !== m.ep[k] || t.eo[k] !== m.eo[k]) ok = false;
    if (ok) return i;
  }
  return -1;
}
const FACES = 'URFDLB';
const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
const invMove = (m) => ((m / 3) | 0) * 3 + (2 - (m % 3));
function viewsOf(cube) {
  if (!ROTATIONS) ROTATIONS = rotationCubies();
  const out = [];
  for (const R of ROTATIONS) {
    const Rinv = inverseCube(R);
    const rotated = composeMove(composeMove(Rinv, cube), R);
    out.push({ cube: rotated, map: (sol) => sol.map((mp) => moveIndexOf(composeMove(composeMove(R, MOVES[mp]), Rinv))) });
    const invRotated = inverseCube(rotated);
    out.push({ cube: invRotated, map: (sol) => sol.slice().reverse().map(invMove).map((mp) => moveIndexOf(composeMove(composeMove(R, MOVES[mp]), Rinv))) });
  }
  return out;
}
const FACE_OF = (m) => (m / 3) | 0;
function simplify(moves) {
  let m = moves.slice();
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < m.length && !changed; i++) {
      const f1 = FACE_OF(m[i]);
      for (let j = i + 1; j < m.length; j++) {
        const fj = FACE_OF(m[j]);
        if (fj === f1) {
          const p = ((m[i] % 3) + 1 + (m[j] % 3) + 1) % 4;
          m.splice(j, 1);
          if (p === 0) m.splice(i, 1); else m[i] = f1 * 3 + p - 1;
          changed = true;
          break;
        }
        if ((fj % 3) !== (f1 % 3)) break;
      }
    }
  }
  return m;
}


const ex = new WebAssembly.Instance(new WebAssembly.Module(brotliDecompressSync(Buffer.from(WASM_B64, 'base64'))), {}).exports;
ex.init();
const mem = new Uint8Array(ex.memory.buffer);
const inPtr = ex.inbuf(), outPtr = ex.outbuf();

const B1 = 2000000, B2 = 4200000, B3 = 11000000;
const CAP2 = 185000000, CAPT = 250000000;
const STOP1 = 17, TOPK = 3, TARGET = 15;
let totalNodes = 0;

function fill(cube) {
  for (let i = 0; i < 8; i++) { mem[inPtr + i] = cube.cp[i]; mem[inPtr + 8 + i] = cube.co[i]; }
  for (let i = 0; i < 12; i++) { mem[inPtr + 16 + i] = cube.ep[i]; mem[inPtr + 28 + i] = cube.eo[i]; }
}
function readSol(len, v) {
  const moves = [];
  for (let i = 0; i < len; i++) moves.push(mem[outPtr + i]);
  return simplify(v.map(moves));
}
function isSolvedCube(c) {
  return c.cp.every((x, i) => x === i) && c.co.every(x => x === 0) &&
    c.ep.every((x, i) => x === i) && c.eo.every(x => x === 0);
}
function verifies(cube, sol) {
  return isSolvedCube(sol.reduce((c, m) => applyMove(c, MOVES[m]), cube));
}
function consider(e, len, v) {
  if (len < 0) return 99;
  const sol = readSol(len, v);
  if (!verifies(e.cube, sol)) return 99;
  if (!e.best || sol.length < e.best.len) e.best = { len: sol.length, sol };
  return sol.length;
}

function solveAll(entries) {
  // Phase 1: IDA* per view.
  for (const e of entries) {
    if (isSolvedCube(e.cube)) { e.best = { len: 0, sol: [] }; e.viewLens = e.views.map(() => 0); continue; }
    e.viewLens = [];
    for (const v of e.views) {
      if (e.best && e.best.len <= STOP1) { e.viewLens.push(99); continue; }
      fill(v.cube);
      const len = ex.solve(B1, e.best ? e.best.len - 1 : 21, TARGET);
      totalNodes += ex.nodes_used();
      e.viewLens.push(consider(e, len, v));
    }
  }
  // Fallback: any cube still unsolved gets escalated budgets (globally bounded).
  for (const e of entries) {
    if (e.best) continue;
    for (const v of e.views) {
      if (totalNodes >= 320000000) break;
      fill(v.cube);
      const len = ex.solve(Math.min(30000000, 320000000 - totalNodes), 24, 0);
      totalNodes += ex.nodes_used();
      consider(e, len, v);
      if (e.best) break;
    }
    if (!e.best && totalNodes < 320000000) {
      fill(e.views[0].cube);
      const len = ex.solve(Math.min(60000000, 320000000 - totalNodes), 30, 0);
      totalNodes += ex.nodes_used();
      consider(e, len, e.views[0]);
    }
  }
  const worstFirst = (a, b) => (b.best ? b.best.len : 99) - (a.best ? a.best.len : 99);
  // Phase 2: deep DFS D=14 on hard cubes.
  for (const e of [...entries].sort(worstFirst)) {
    if (!e.best || e.best.len < 18) continue;
    for (const v of e.views) {
      if (e.best.len <= TARGET || totalNodes >= CAP2) break;
      fill(v.cube);
      const len = ex.solve_sp(B2, e.best.len - 1, TARGET, 14);
      totalNodes += ex.nodes_used();
      consider(e, len, v);
    }
  }
  // Phase 3: deep DFS D=13, large budget, top views of hardest cubes.
  for (const e of [...entries].sort(worstFirst)) {
    if (!e.best || e.best.len < 19) continue;
    const order = e.views.map((v, i) => i).sort((a, b) => e.viewLens[a] - e.viewLens[b]).slice(0, TOPK);
    for (const vi of order) {
      if (e.best.len <= TARGET || totalNodes >= CAPT) break;
      const v = e.views[vi];
      fill(v.cube);
      const len = ex.solve_sp(B3, e.best.len - 1, TARGET, 13);
      totalNodes += ex.nodes_used();
      consider(e, len, v);
    }
  }
}

function main() {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const entries = [];
  for (const id of readdirSync(I).sort()) {
    let cube;
    try {
      cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
    } catch {
      continue;
    }
    entries.push({ id, cube, views: viewsOf(cube), best: null, viewLens: [] });
  }
  solveAll(entries);
  for (const e of entries) {
    mkdirSync(join(O, e.id), { recursive: true });
    const moves = e.best ? e.best.sol : [];
    writeFileSync(join(O, e.id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
  }
}

main();
