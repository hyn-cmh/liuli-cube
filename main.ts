import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';

// Rubik's cube solver: two-phase (Kociemba-style) search core in WebAssembly,
// driven by node-count budgets (deterministic; no clock reads).
// Phase 1: IDA* over phase-1 depth, 6 rotated/inverse views per cube.
// Phase 2: deep DFS to depth 14 (endpoints at all depths) on hard cubes.
// Phase 3: deep DFS to depth 13 with a large budget on the hardest cubes.
// Phase 4: large-budget IDA* on cubes still >= 19 moves.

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

const B1 = 2000000, B2 = 4200000, B3 = 11000000, B4 = 10000000;
const CAP2 = 200000000, CAPT = 270000000, CAP4 = 340000000;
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
  // Phase 4: large-budget IDA* on cubes still >= 19 moves.
  for (const e of [...entries].sort(worstFirst)) {
    if (!e.best || e.best.len < 19) continue;
    for (const v of e.views) {
      if (e.best.len <= TARGET || totalNodes >= CAP4) break;
      fill(v.cube);
      const len = ex.solve(B4, e.best.len - 1, TARGET);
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
