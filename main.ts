// Two-phase Rubik's Cube solver (Kociemba's algorithm), written for make.fun
// rubiks-cube-solver-01. Cubie conventions follow Kociemba's standard numbering
// (corners URF..DRB, edges UR..BR; facelet order U,R,F,D,L,B), which is also
// the competition's cube.txt format. All move/pruning tables are generated at
// startup from the six basic face turns. The search is budgeted by node count
// (never the clock), so two executions write identical bytes.
//
// v2 improvements over the first version: phase-1 children are tried in
// pruning-value order at every depth (so a node-budgeted search spends its
// nodes on the most promising subtrees), phase-1 depth may go to 16 (longer
// phase 1 often yields much shorter phase 2), endpoint rebuilds are
// allocation-free, and the final sequence is simplified by merging same-face
// moves separated only by commuting opposite-face moves.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------- cubie model
// Corners: URF UFL ULB UBR DFR DLF DBL DRB (0..7)
// Edges:   UR UF UL UB DR DF DL DB FR FL BL BR (0..11)
// A move is stored as the permutation/orientation a solved cube takes after
// the turn: new_cp[i] = old_cp[cp[i]], new_co[i] = (old_co[cp[i]] + co[i]) % 3.
const BASIC = [
  // U
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // R
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // F
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  // D
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // L
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // B
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// All 18 moves (face*3 + power-1, power 1..3), as cubie transforms.
function composeMove(a, b) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { const f = b.cp[i]; cp[i] = a.cp[f]; co[i] = (a.co[f] + b.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const f = b.ep[i]; ep[i] = a.ep[f]; eo[i] = (a.eo[f] + b.eo[i]) & 1; }
  return { cp, co, ep, eo };
}
const ID = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
const MOVES = [];
for (let f = 0; f < 6; f++) {
  let m = ID;
  for (let p = 0; p < 3; p++) { m = composeMove(m, BASIC[f]); MOVES.push(m); }
}
function applyMove(cube, mv) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { const f = mv.cp[i]; cp[i] = cube.cp[f]; co[i] = (cube.co[f] + mv.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const f = mv.ep[i]; ep[i] = cube.ep[f]; eo[i] = (cube.eo[f] + mv.eo[i]) & 1; }
  return { cp, co, ep, eo };
}

// ------------------------------------------------------------ facelet parsing
// Facelet index: face*9 + n, faces U R F D L B, n row-major as seen looking
// at the face (U up for the side faces; F at the bottom of U, top of D).
const CF = [ // corner facelets, primary (U/D) sticker first
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EF = [ // edge facelets, primary sticker first
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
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

// ---------------------------------------------------------------- coordinates
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function permFromCoordInto(x, n, offset, out, outOff) {
  let used = 0;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    let k = (x / f) | 0; x -= k * f;
    let v = -1;
    for (let j = 0; j < n; j++) if (!(used & (1 << j))) { if (k === 0) { v = j; break; } k--; }
    used |= 1 << v;
    out[outOff + i] = v + offset;
  }
}
function permCoordN(p, off, n) { // Lehmer code of p[off..off+n)
  let x = 0;
  for (let i = 0; i < n; i++) {
    let cnt = 0;
    const pi = p[off + i];
    for (let j = i + 1; j < n; j++) if (p[off + j] < pi) cnt++;
    x += cnt * FACT[n - 1 - i];
  }
  return x;
}
function twistCoord(co) { let x = 0; for (let i = 0; i < 7; i++) x = x * 3 + co[i]; return x; }
function flipCoord(eo) { let x = 0; for (let i = 0; i < 11; i++) x = x * 2 + eo[i]; return x; }
const BINOM = [];
for (let n = 0; n < 13; n++) { BINOM.push([]); for (let k = 0; k < 13; k++) BINOM[n][k] = k === 0 || k === n ? 1 : (k > n ? 0 : 0); }
for (let n = 1; n < 13; n++) for (let k = 1; k < n; k++) BINOM[n][k] = BINOM[n - 1][k - 1] + BINOM[n - 1][k];
// Slice coordinate: positions of the four slice edges (8..11), 0 = in place.
function sliceCoord(ep) {
  let x = 0, k = 0;
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) { x += BINOM[i][k + 1]; k++; }
  return 494 - x;
}
function slicePositions(x) { // inverse of sliceCoord: sorted positions
  let v = 494 - x;
  const pos = [];
  let k = 4;
  for (let i = 11; i >= 0 && k > 0; i--) {
    if (BINOM[i][k] <= v) { v -= BINOM[i][k]; pos.unshift(i); k--; }
  }
  return pos;
}

// --------------------------------------------------------------- move tables
// Fast table builder: decode fills scratch cubie arrays, moves applied into
// a second scratch set, encode reads the result. No per-state allocation.
function buildTableFast(size, moveIdxs, decode, encode) {
  const nMoves = moveIdxs.length;
  const table = new Uint32Array(size * nMoves);
  const cp = new Int32Array(8), co = new Int32Array(8), ep = new Int32Array(12), eo = new Int32Array(12);
  const ncp = new Int32Array(8), nco = new Int32Array(8), nep = new Int32Array(12), neo = new Int32Array(12);
  for (let c = 0; c < size; c++) {
    decode(c, cp, co, ep, eo);
    for (let mi = 0; mi < nMoves; mi++) {
      const mv = MOVES[moveIdxs[mi]];
      const mcp = mv.cp, mco = mv.co, mep = mv.ep, meo = mv.eo;
      for (let i = 0; i < 8; i++) { const f = mcp[i]; ncp[i] = cp[f]; nco[i] = (co[f] + mco[i]) % 3; }
      for (let i = 0; i < 12; i++) { const f = mep[i]; nep[i] = ep[f]; neo[i] = (eo[f] + meo[i]) & 1; }
      table[c * nMoves + mi] = encode(ncp, nco, nep, neo);
    }
  }
  return table;
}
const ALL18 = [...Array(18).keys()];
const P2MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16]; // U U2 U' D D2 D' R2 L2 F2 B2 (move indices)

let twistMove, flipMove, sliceMove, cornerMove, udEdgeMove, slicePermMove;
let twistSlicePrune, flipSlicePrune, cornerSlicePrune, edgeSlicePrune, twistFlipPrune;

function bfsPruneFast(sizeA, sizeB, moveA, moveB, nMoves) {
  const dist = new Uint8Array(sizeA * sizeB).fill(255);
  const queue = new Int32Array(sizeA * sizeB);
  let head = 0, tail = 0;
  dist[0] = 0; queue[tail++] = 0;
  while (head < tail) {
    const s = queue[head++];
    const d = dist[s] + 1;
    const a = (s / sizeB) | 0, b = s % sizeB;
    const aBase = a * nMoves, bBase = b * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const ns = moveA[aBase + m] * sizeB + moveB[bBase + m];
      if (dist[ns] === 255) { dist[ns] = d; queue[tail++] = ns; }
    }
  }
  return dist;
}

function initTables() {
  twistMove = buildTableFast(2187, ALL18,
    (x, cp, co, ep, eo) => {
      for (let i = 0; i < 8; i++) cp[i] = i;
      let s = 0;
      for (let i = 6; i >= 0; i--) { co[i] = x % 3; s += co[i]; x = (x / 3) | 0; }
      co[7] = (3 - (s % 3)) % 3;
      for (let i = 0; i < 12; i++) { ep[i] = i; eo[i] = 0; }
    },
    (cp, co) => twistCoord(co));
  flipMove = buildTableFast(2048, ALL18,
    (x, cp, co, ep, eo) => {
      for (let i = 0; i < 8; i++) { cp[i] = i; co[i] = 0; }
      let s = 0;
      for (let i = 10; i >= 0; i--) { eo[i] = x & 1; s += eo[i]; x >>= 1; }
      eo[11] = s & 1;
      for (let i = 0; i < 12; i++) ep[i] = i;
    },
    (cp, co, ep, eo) => flipCoord(eo));
  sliceMove = buildTableFast(495, ALL18,
    (x, cp, co, ep, eo) => {
      for (let i = 0; i < 8; i++) { cp[i] = i; co[i] = 0; }
      const pos = slicePositions(x);
      let si = 0, ui = 0;
      for (let i = 0; i < 12; i++) { ep[i] = pos.includes(i) ? 8 + (si++) : (ui++); eo[i] = 0; }
    },
    (cp, co, ep) => sliceCoord(ep));
  cornerMove = buildTableFast(40320, P2MOVES,
    (x, cp, co, ep, eo) => {
      permFromCoordInto(x, 8, 0, cp, 0);
      for (let i = 0; i < 8; i++) co[i] = 0;
      for (let i = 0; i < 12; i++) { ep[i] = i; eo[i] = 0; }
    },
    (cp) => permCoordN(cp, 0, 8));
  udEdgeMove = buildTableFast(40320, P2MOVES,
    (x, cp, co, ep, eo) => {
      for (let i = 0; i < 8; i++) { cp[i] = i; co[i] = 0; }
      permFromCoordInto(x, 8, 0, ep, 0);
      for (let i = 8; i < 12; i++) ep[i] = i;
      for (let i = 0; i < 12; i++) eo[i] = 0;
    },
    (cp, co, ep) => permCoordN(ep, 0, 8));
  slicePermMove = buildTableFast(24, P2MOVES,
    (x, cp, co, ep, eo) => {
      for (let i = 0; i < 8; i++) { cp[i] = i; co[i] = 0; ep[i] = i; }
      permFromCoordInto(x, 4, 8, ep, 8);
      for (let i = 0; i < 12; i++) eo[i] = 0;
    },
    (cp, co, ep) => permCoordN(ep, 8, 4));

  twistSlicePrune = bfsPruneFast(2187, 495, twistMove, sliceMove, 18);
  flipSlicePrune = bfsPruneFast(2048, 495, flipMove, sliceMove, 18);
  twistFlipPrune = bfsPruneFast(2187, 2048, twistMove, flipMove, 18);
  cornerSlicePrune = bfsPruneFast(40320, 24, cornerMove, slicePermMove, 10);
  edgeSlicePrune = bfsPruneFast(40320, 24, udEdgeMove, slicePermMove, 10);
}

// -------------------------------------------------------------------- search
// Move redundancy: never repeat a face; on the same axis only allow the
// "second" face after the first in a fixed order (U after D is kept, D after
// U is dropped, etc.) so commuting pairs are tried once.
function moveAllowed(face, lastFace) {
  if (lastFace < 0) return true;
  if (face === lastFace) return false;
  if ((face % 3) === (lastFace % 3)) return face > lastFace; // axis pairs (U,D)(R,L)(F,B) by index%3
  return true;
}
// Precomputed allowed moves per last face (index lastFace+1), and face of move.
const FACE_OF = new Int32Array(18);
for (let mv = 0; mv < 18; mv++) FACE_OF[mv] = (mv / 3) | 0;
const ALLOWED18 = [];
for (let lf = -1; lf < 6; lf++) {
  const list = [];
  for (let mv = 0; mv < 18; mv++) if (moveAllowed(FACE_OF[mv], lf)) list.push(mv);
  ALLOWED18.push(list);
}
const ALLOWED_P2 = [];
for (let lf = -1; lf < 6; lf++) {
  const list = [];
  for (let mi = 0; mi < 10; mi++) if (moveAllowed(FACE_OF[P2MOVES[mi]], lf)) list.push(mi);
  ALLOWED_P2.push(list);
}

let nodes = 0, nodeBudget = 0;
// Scratch cubie buffers for endpoint rebuilds (ping-pong, no allocation).
const scpA = new Int32Array(8), scoA = new Int32Array(8), sepA = new Int32Array(12), seoA = new Int32Array(12);
const scpB = new Int32Array(8), scoB = new Int32Array(8), sepB = new Int32Array(12), seoB = new Int32Array(12);
let endCp = scpA, endEp = sepA;
function applyMovesInPlace(cube, path, n) {
  let cp = scpA, co = scoA, ep = sepA, eo = seoA;
  let ncp = scpB, nco = scoB, nep = sepB, neo = seoB;
  for (let i = 0; i < 8; i++) { cp[i] = cube.cp[i]; co[i] = cube.co[i]; }
  for (let i = 0; i < 12; i++) { ep[i] = cube.ep[i]; eo[i] = cube.eo[i]; }
  for (let k = 0; k < n; k++) {
    const mv = MOVES[path[k]];
    const mcp = mv.cp, mco = mv.co, mep = mv.ep, meo = mv.eo;
    for (let i = 0; i < 8; i++) { const f = mcp[i]; ncp[i] = cp[f]; nco[i] = (co[f] + mco[i]) % 3; }
    for (let i = 0; i < 12; i++) { const f = mep[i]; nep[i] = ep[f]; neo[i] = (eo[f] + meo[i]) & 1; }
    let t; t = cp; cp = ncp; ncp = t; t = co; co = nco; nco = t; t = ep; ep = nep; nep = t; t = eo; eo = neo; neo = t;
  }
  endCp = cp; endEp = ep;
}
// Per-depth candidate scratch for ordered phase-1 expansion.
const candMv = Array.from({ length: 21 }, () => new Int32Array(18));
const candNt = Array.from({ length: 21 }, () => new Int32Array(18));
const candNf = Array.from({ length: 21 }, () => new Int32Array(18));
const candNs = Array.from({ length: 21 }, () => new Int32Array(18));
const candH = Array.from({ length: 21 }, () => new Int32Array(18));
const candOrd = Array.from({ length: 21 }, () => new Int32Array(18));
const candBucket = Array.from({ length: 21 }, () => new Int32Array(64));
const p2pathG = new Array(32);

function phase2Search(corner, udEdge, slicePerm, depth, maxDepth, lastFace, path) {
  if (depth === maxDepth) return corner === 0 && udEdge === 0 && slicePerm === 0;
  if (++nodes > nodeBudget) return false;
  const rem = maxDepth - depth;
  if (cornerSlicePrune[corner * 24 + slicePerm] > rem) return false;
  if (edgeSlicePrune[udEdge * 24 + slicePerm] > rem) return false;
  const allowed = ALLOWED_P2[lastFace + 1];
  for (let ai = 0; ai < allowed.length; ai++) {
    const mi = allowed[ai];
    const mv = P2MOVES[mi], face = FACE_OF[mv];
    path[depth] = mv;
    if (phase2Search(
      cornerMove[corner * 10 + mi], udEdgeMove[udEdge * 10 + mi], slicePermMove[slicePerm * 10 + mi],
      depth + 1, maxDepth, face, path)) return true;
    if (nodes > nodeBudget) return false;
  }
  return false;
}

function phase1Search(twist, flip, slice, cube, depth, maxDepth, lastFace, path, state) {
  if (nodes > nodeBudget) return;
  if (depth === maxDepth) {
    if (twist === 0 && flip === 0 && slice === 0) {
      // Rebuild the cubie after the phase-1 moves and run phase 2 on it.
      applyMovesInPlace(cube, path, maxDepth);
      const corner = permCoordN(endCp, 0, 8);
      const udEdge = permCoordN(endEp, 0, 8);
      const slicePerm = permCoordN(endEp, 8, 4);
      const lb = Math.max(cornerSlicePrune[corner * 24 + slicePerm], edgeSlicePrune[udEdge * 24 + slicePerm]);
      if (lb <= state.maxPhase2) {
        const lastFace1 = maxDepth > 0 ? FACE_OF[path[maxDepth - 1]] : -1;
        for (let d2 = lb; d2 <= state.maxPhase2; d2++) {
          if (phase2Search(corner, udEdge, slicePerm, 0, d2, lastFace1, p2pathG)) {
            const total = maxDepth + d2;
            if (total < state.bestLen) {
              state.bestLen = total;
              state.best = path.slice(0, maxDepth).concat(p2pathG.slice(0, d2));
              state.maxPhase2 = Math.min(state.maxPhase2, state.bestLen - 1 - maxDepth);
            }
            break;
          }
          if (nodes > nodeBudget) return;
        }
      }
    }
    return;
  }
  if (++nodes > nodeBudget) return;
  const rem = maxDepth - depth;
  if (twistSlicePrune[twist * 495 + slice] > rem) return;
  if (flipSlicePrune[flip * 495 + slice] > rem) return;
  if (twistFlipPrune[twist * 2048 + flip] > rem) return;
  // Try children in pruning-value order (bucket sort, child coordinates
  // reused), so a budget-limited search spends its nodes on the most
  // promising subtrees first.
  const mvs = candMv[depth], nts = candNt[depth], nfs = candNf[depth], nss = candNs[depth], hs = candH[depth];
  const tBase = twist * 18, fBase = flip * 18, sBase = slice * 18;
  const allowed = ALLOWED18[lastFace + 1];
  let cnt = 0;
  for (let ai = 0; ai < allowed.length; ai++) {
    const mv = allowed[ai];
    const nt = twistMove[tBase + mv], nf = flipMove[fBase + mv], ns = sliceMove[sBase + mv];
    const h = Math.max(twistSlicePrune[nt * 495 + ns], flipSlicePrune[nf * 495 + ns]);
    if (h > rem - 1) continue;
    mvs[cnt] = mv; nts[cnt] = nt; nfs[cnt] = nf; nss[cnt] = ns; hs[cnt] = h; cnt++;
  }
  const ord = candOrd[depth], bucket = candBucket[depth];
  bucket.fill(0);
  for (let i = 0; i < cnt; i++) bucket[hs[i] < 64 ? hs[i] : 63]++;
  let pos = 0;
  for (let b = 0; b < 64; b++) { const c = bucket[b]; bucket[b] = pos; pos += c; }
  for (let i = 0; i < cnt; i++) { const b = hs[i] < 64 ? hs[i] : 63; ord[bucket[b]++] = i; }
  for (let i = 0; i < cnt; i++) {
    const k = ord[i];
    path[depth] = mvs[k];
    phase1Search(nts[k], nfs[k], nss[k], cube, depth + 1, maxDepth, FACE_OF[mvs[k]], path, state);
    if (nodes > nodeBudget) return;
  }
}

// Phase 1 may run to depth 16: a longer phase 1 can land on endpoints whose
// phase 2 is far shorter, which the depth-12 cap of the first version missed.
const D1MAX = 16;

function solveCube(cube, budget, maxLen) {
  nodes = 0; nodeBudget = budget;
  const twist = twistCoord(cube.co), flip = flipCoord(cube.eo), slice = sliceCoord(cube.ep);
  const lb1 = Math.max(twistSlicePrune[twist * 495 + slice], flipSlicePrune[flip * 495 + slice], twistFlipPrune[twist * 2048 + flip]);
  const state = { best: null, bestLen: maxLen + 1, maxPhase2: maxLen };
  const path = new Array(32);
  for (let d1 = lb1; d1 <= D1MAX; d1++) {
    if (d1 >= state.bestLen) break;
    state.maxPhase2 = state.bestLen - 1 - d1;
    if (state.maxPhase2 < 0) break;
    phase1Search(twist, flip, slice, cube, 0, d1, -1, path, state);
    if (nodes > nodeBudget) break;
  }
  return state.best;
}

// Simplify a move sequence: merge same-face moves separated only by
// opposite-face moves (which commute with them), repeated until fixpoint.
function simplify(moves) {
  let m = moves.slice();
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < m.length && !changed; i++) {
      const f1 = FACE_OF[m[i]];
      for (let j = i + 1; j < m.length; j++) {
        const fj = FACE_OF[m[j]];
        if (fj === f1) {
          const p = ((m[i] % 3) + 1 + (m[j] % 3) + 1) % 4;
          m.splice(j, 1);
          if (p === 0) m.splice(i, 1); else m[i] = f1 * 3 + p - 1;
          changed = true;
          break;
        }
        if ((fj % 3) !== (f1 % 3)) break; // a non-commuting move blocks the merge
      }
    }
  }
  return m;
}

// ------------------------------------------------------------- cube rotations
// Facelet geometry (x=+R, y=+U, z=+F) gives whole-cube rotations as facelet
// permutations; from those, cubie transforms. Solving a rotated cube and
// conjugating the moves back yields a solution of the original cube; the
// three choices of which axis plays the UD role give different two-phase
// decompositions and often different lengths.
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
// Views of a cube: 3 axis rotations x {normal, inverse}. Each view carries a
// function mapping a solution of the viewed cube back to the original cube.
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

// Node budgets per cube (deterministic; never the clock). One pass over the
// six views, each capped below the best solution found so far. The fallback
// budgets only run if the main pass finds nothing at all.
const VIEW_BUDGET = 800000;
const FALLBACK_BUDGET = 3000000;
const LASTRESORT_BUDGET = 30000000;

function solveOne(cube) {
  const views = viewsOf(cube);
  let best = null;
  const consider = (vi, sol) => {
    if (!sol) return;
    const mapped = views[vi].map(sol);
    if (mapped.some((m) => m < 0)) return;
    if (!best || mapped.length < best.length) best = mapped;
  };
  for (let vi = 0; vi < views.length; vi++) {
    if (best && best.length <= 14) break;
    consider(vi, solveCube(views[vi].cube, VIEW_BUDGET, best ? best.length - 1 : 21));
  }
  if (!best) {
    for (let vi = 0; vi < views.length && !best; vi++) {
      consider(vi, solveCube(views[vi].cube, FALLBACK_BUDGET, 24));
    }
  }
  if (!best) consider(0, solveCube(views[0].cube, LASTRESORT_BUDGET, 30));
  return best ? simplify(best) : [];
}

function main() {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  initTables();
  for (const id of readdirSync(I).sort()) {
    const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
    const moves = solveOne(cube);
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
  }
}

main();
