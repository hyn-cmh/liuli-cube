// Two-phase Rubik's Cube solver core (Kociemba's algorithm), freestanding C
// for wasm32. Original implementation for make.fun rubiks-cube-solver-01.
// Cubie conventions: corners URF UFL ULB UBR DFR DLF DBL DRB (0..7),
// edges UR UF UL UB DR DF DL DB FR FL BL BR (0..11). A move is stored as
// the transform a solved cube takes after the turn:
//   new_cp[i] = old_cp[mv_cp[i]], new_co[i] = (old_co[mv_cp[i]] + mv_co[i]) % 3
// All move/pruning tables are generated at init from the six basic turns.
// The search is budgeted by node count only (never the clock), so two
// executions produce identical output.

typedef unsigned char u8;
typedef unsigned short u16;
typedef unsigned int u32;
typedef int i32;

// compiler-emitted helpers (volatile to stop clang turning these loops back
// into calls to themselves)
void* memset(void* d, int v, unsigned long n) { volatile u8* b = (volatile u8*)d; for (unsigned long i = 0; i < n; i++) b[i] = (u8)v; return d; }
void* memcpy(void* d, const void* s, unsigned long n) { volatile u8* a = (volatile u8*)d; const volatile u8* b = (const volatile u8*)s; for (unsigned long i = 0; i < n; i++) a[i] = b[i]; return d; }
void* memmove(void* d, const void* s, unsigned long n) {
  volatile u8* a = (volatile u8*)d; const volatile u8* b = (const volatile u8*)s;
  if (a < b) { for (unsigned long i = 0; i < n; i++) a[i] = b[i]; }
  else { for (unsigned long i = n; i-- > 0;) a[i] = b[i]; }
  return d;
}

// ------------------------------------------------------------ cubie moves
// The six basic quarter turns, faces U R F D L B.
static const u8 BASIC_CP[6][8] = {
  {3,0,1,2,4,5,6,7}, {4,1,2,0,7,5,6,3}, {1,5,2,3,0,4,6,7},
  {0,1,2,3,5,6,7,4}, {0,2,6,3,4,1,5,7}, {0,1,3,7,4,5,2,6},
};
static const u8 BASIC_CO[6][8] = {
  {0,0,0,0,0,0,0,0}, {2,0,0,1,1,0,0,2}, {1,2,0,0,2,1,0,0},
  {0,0,0,0,0,0,0,0}, {0,1,2,0,0,2,1,0}, {0,0,1,2,0,0,2,1},
};
static const u8 BASIC_EP[6][12] = {
  {3,0,1,2,4,5,6,7,8,9,10,11}, {8,1,2,3,11,5,6,7,4,9,10,0},
  {0,9,2,3,4,8,6,7,1,5,10,11}, {0,1,2,3,5,6,7,4,8,9,10,11},
  {0,1,10,3,4,5,9,7,8,2,6,11}, {0,1,2,11,4,5,6,10,8,9,3,7},
};
static const u8 BASIC_EO[6][12] = {
  {0,0,0,0,0,0,0,0,0,0,0,0}, {0,0,0,0,0,0,0,0,0,0,0,0},
  {0,1,0,0,0,1,0,0,1,1,0,0}, {0,0,0,0,0,0,0,0,0,0,0,0},
  {0,0,0,0,0,0,0,0,0,0,0,0}, {0,0,0,1,0,0,0,1,0,0,1,1},
};

// All 18 moves: index = face*3 + (power-1), power 1..3.
static u8 MV_CP[18][8], MV_CO[18][8], MV_EP[18][12], MV_EO[18][12];

// compose: result of applying move a then move b to a solved cube.
static void composeMove(const u8* acp, const u8* aco, const u8* aep, const u8* aeo,
                        const u8* bcp, const u8* bco, const u8* bep, const u8* beo,
                        u8* ocp, u8* oco, u8* oep, u8* oeo) {
  for (int i = 0; i < 8; i++) { int f = bcp[i]; ocp[i] = acp[f]; oco[i] = (aco[f] + bco[i]) % 3; }
  for (int i = 0; i < 12; i++) { int f = bep[i]; oep[i] = aep[f]; oeo[i] = (aeo[f] + beo[i]) & 1; }
}

static void buildMoves(void) {
  for (int f = 0; f < 6; f++) {
    u8 cp[8], co[8], ep[12], eo[12];
    for (int i = 0; i < 8; i++) { cp[i] = i; co[i] = 0; }
    for (int i = 0; i < 12; i++) { ep[i] = i; eo[i] = 0; }
    for (int p = 0; p < 3; p++) {
      u8 ncp[8], nco[8], nep[12], neo[12];
      composeMove(cp, co, ep, eo, BASIC_CP[f], BASIC_CO[f], BASIC_EP[f], BASIC_EO[f], ncp, nco, nep, neo);
      int idx = f * 3 + p;
      for (int i = 0; i < 8; i++) { MV_CP[idx][i] = ncp[i]; MV_CO[idx][i] = nco[i]; }
      for (int i = 0; i < 12; i++) { MV_EP[idx][i] = nep[i]; MV_EO[idx][i] = neo[i]; }
      for (int i = 0; i < 8; i++) { cp[i] = ncp[i]; co[i] = nco[i]; }
      for (int i = 0; i < 12; i++) { ep[i] = nep[i]; eo[i] = neo[i]; }
    }
  }
}

// -------------------------------------------------------------- coordinates
static const int FACT[9] = {1, 1, 2, 6, 24, 120, 720, 5040, 40320};
static int BINOM[13][13];

static void permFromCoord(int x, int n, int offset, u8* out) {
  int used = 0;
  for (int i = 0; i < n; i++) {
    int f = FACT[n - 1 - i];
    int k = x / f; x -= k * f;
    int v = -1;
    for (int j = 0; j < n; j++) if (!(used & (1 << j))) { if (k == 0) { v = j; break; } k--; }
    used |= 1 << v;
    out[i] = (u8)(v + offset);
  }
}
static int permCoord(const u8* p, int n) {
  // Lehmer code via suffix bitmask: digit_i = #{j>i : p[j] < p[i]}.
  int x = 0;
  int seen = 0;
  for (int i = n - 1; i >= 0; i--) {
    int v = p[i];
    int digit = __builtin_popcount((unsigned)(seen & ((1 << v) - 1)));
    x += digit * FACT[n - 1 - i];
    seen |= 1 << v;
  }
  return x;
}
static int twistCoord(const u8* co) { int x = 0; for (int i = 0; i < 7; i++) x = x * 3 + co[i]; return x; }
static int flipCoord(const u8* eo) { int x = 0; for (int i = 0; i < 11; i++) x = x * 2 + eo[i]; return x; }
// Slice coordinate: positions of the four slice edges (8..11); 0 = in place.
static int sliceCoord(const u8* ep) {
  int x = 0, k = 0;
  for (int i = 0; i < 12; i++) if (ep[i] >= 8) { x += BINOM[i][k + 1]; k++; }
  return 494 - x;
}
static void slicePositions(int x, int* pos) {
  int v = 494 - x;
  int k = 4;
  int tmp[4]; int cnt = 0;
  for (int i = 11; i >= 0 && k > 0; i--) {
    if (BINOM[i][k] <= v) { v -= BINOM[i][k]; tmp[cnt++] = i; k--; }
  }
  for (int i = 0; i < 4; i++) pos[i] = tmp[3 - i];
}

// --------------------------------------------------------------- move tables
#define NTWIST 2187
#define NFLIP 2048
#define NSLICE 495
#define NPERM 40320
#define NSPERM 24

static const u8 P2MOVES[10] = {0, 1, 2, 9, 10, 11, 4, 13, 7, 16}; // U U2 U' D D2 D' R2 L2 F2 B2

static u16 twistMove[NTWIST * 18];
static u16 flipMove[NFLIP * 18];
static u16 sliceMove[NSLICE * 18];
static u16 cornerMove[NPERM * 10];
static u16 udEdgeMove[NPERM * 10];
static u16 slicePermMove[NSPERM * 10];
static u16 cornerMove18[NPERM * 18];
static u8 cornerDist[NPERM];

static u8 twistSlicePrune[NTWIST * NSLICE];
static u8 flipSlicePrune[NFLIP * NSLICE];
static u8 twistFlipPrune[NTWIST * NFLIP];
static u8 cornerSlicePrune[NPERM * NSPERM];
static u8 edgeSlicePrune[NPERM * NSPERM];
static u32 bfsQueue[NTWIST * NFLIP];

// scratch cubies for table building
static u8 s_cp[8], s_co[8], s_ep[12], s_eo[12];
static u8 t_cp[8], t_co[8], t_ep[12], t_eo[12];

static void applyToScratch(int mv) {
  const u8* mcp = MV_CP[mv]; const u8* mco = MV_CO[mv];
  const u8* mep = MV_EP[mv]; const u8* meo = MV_EO[mv];
  for (int i = 0; i < 8; i++) { int f = mcp[i]; t_cp[i] = s_cp[f]; t_co[i] = (s_co[f] + mco[i]) % 3; }
  for (int i = 0; i < 12; i++) { int f = mep[i]; t_ep[i] = s_ep[f]; t_eo[i] = (s_eo[f] + meo[i]) & 1; }
}
static void scratchIdentity(void) {
  for (int i = 0; i < 8; i++) { s_cp[i] = i; s_co[i] = 0; }
  for (int i = 0; i < 12; i++) { s_ep[i] = i; s_eo[i] = 0; }
}

static void buildTables(void) {
  for (int n = 0; n < 13; n++) for (int k = 0; k < 13; k++) BINOM[n][k] = (k == 0 || k == n) ? 1 : 0;
  for (int n = 1; n < 13; n++) for (int k = 1; k < n; k++) BINOM[n][k] = BINOM[n - 1][k - 1] + BINOM[n - 1][k];

  for (int x = 0; x < NTWIST; x++) {
    scratchIdentity();
    int xx = x, s = 0;
    for (int i = 6; i >= 0; i--) { s_co[i] = xx % 3; s += s_co[i]; xx /= 3; }
    s_co[7] = (3 - (s % 3)) % 3;
    for (int m = 0; m < 18; m++) { applyToScratch(m); twistMove[x * 18 + m] = (u16)twistCoord(t_co); }
  }
  for (int x = 0; x < NFLIP; x++) {
    scratchIdentity();
    int xx = x, s = 0;
    for (int i = 10; i >= 0; i--) { s_eo[i] = xx & 1; s += s_eo[i]; xx >>= 1; }
    s_eo[11] = s & 1;
    for (int m = 0; m < 18; m++) { applyToScratch(m); flipMove[x * 18 + m] = (u16)flipCoord(t_eo); }
  }
  for (int x = 0; x < NSLICE; x++) {
    scratchIdentity();
    int pos[4]; slicePositions(x, pos);
    int inPos[12] = {0,0,0,0,0,0,0,0,0,0,0,0};
    for (int i = 0; i < 4; i++) inPos[pos[i]] = 1;
    int si = 0, ui = 0;
    for (int i = 0; i < 12; i++) s_ep[i] = inPos[i] ? (u8)(8 + si++) : (u8)(ui++);
    for (int m = 0; m < 18; m++) { applyToScratch(m); sliceMove[x * 18 + m] = (u16)sliceCoord(t_ep); }
  }
  for (int x = 0; x < NPERM; x++) {
    scratchIdentity();
    permFromCoord(x, 8, 0, s_cp);
    for (int mi = 0; mi < 10; mi++) { applyToScratch(P2MOVES[mi]); cornerMove[x * 10 + mi] = (u16)permCoord(t_cp, 8); }
    for (int m = 0; m < 18; m++) { applyToScratch(m); cornerMove18[x * 18 + m] = (u16)permCoord(t_cp, 8); }
  }
  for (int x = 0; x < NPERM; x++) {
    scratchIdentity();
    permFromCoord(x, 8, 0, s_ep);
    for (int mi = 0; mi < 10; mi++) { applyToScratch(P2MOVES[mi]); udEdgeMove[x * 10 + mi] = (u16)permCoord(t_ep, 8); }
  }
  for (int x = 0; x < NSPERM; x++) {
    scratchIdentity();
    permFromCoord(x, 4, 8, s_ep + 8);
    for (int mi = 0; mi < 10; mi++) { applyToScratch(P2MOVES[mi]); slicePermMove[x * 10 + mi] = (u16)permCoord(t_ep + 8, 4); }
  }
}

static void bfsPrune(int sizeA, int sizeB, const u16* moveA, const u16* moveB, int nMoves, u8* dist) {
  int total = sizeA * sizeB;
  for (int i = 0; i < total; i++) dist[i] = 255;
  int head = 0, tail = 0;
  dist[0] = 0; bfsQueue[tail++] = 0;
  while (head < tail) {
    u32 s = bfsQueue[head++];
    int d = dist[s] + 1;
    int a = s / sizeB, b = s % sizeB;
    const u16* aRow = moveA + a * nMoves;
    const u16* bRow = moveB + b * nMoves;
    for (int m = 0; m < nMoves; m++) {
      u32 ns = (u32)aRow[m] * sizeB + bRow[m];
      if (dist[ns] == 255) { dist[ns] = (u8)d; bfsQueue[tail++] = ns; }
    }
  }
}

void init(void) {
  buildMoves();
  buildTables();
  bfsPrune(NTWIST, NSLICE, twistMove, sliceMove, 18, twistSlicePrune);
  bfsPrune(NFLIP, NSLICE, flipMove, sliceMove, 18, flipSlicePrune);
  bfsPrune(NTWIST, NFLIP, twistMove, flipMove, 18, twistFlipPrune);
  bfsPrune(NPERM, NSPERM, cornerMove, slicePermMove, 10, cornerSlicePrune);
  bfsPrune(NPERM, NSPERM, udEdgeMove, slicePermMove, 10, edgeSlicePrune);
  // cornerDist: BFS distance of corner permutation to solved, all 18 moves.
  for (int i = 0; i < NPERM; i++) cornerDist[i] = 255;
  {
    int head = 0, tail = 0;
    cornerDist[0] = 0; bfsQueue[tail++] = 0;
    while (head < tail) {
      u32 s = bfsQueue[head++];
      int d = cornerDist[s] + 1;
      const u16* row = cornerMove18 + s * 18;
      for (int m = 0; m < 18; m++) {
        u32 ns = row[m];
        if (cornerDist[ns] == 255) { cornerDist[ns] = (u8)d; bfsQueue[tail++] = ns; }
      }
    }
  }
}

// -------------------------------------------------------------------- search
// Move redundancy: never repeat a face; on the same axis allow only the
// second face after the first in a fixed order (D after U, L after R,
// B after F), so commuting pairs are tried once.
static int moveAllowed(int face, int lastFace) {
  if (lastFace < 0) return 1;
  if (face == lastFace) return 0;
  if ((face % 3) == (lastFace % 3)) return face > lastFace;
  return 1;
}
static u8 ALLOWED18[7][18]; static int ALLOWED18N[7];
static u8 ALLOWEDP2[7][10]; static int ALLOWEDP2N[7];
static int allowedInit = 0;
static void initAllowed(void) {
  if (allowedInit) return;
  allowedInit = 1;
  for (int lf = -1; lf < 6; lf++) {
    int n = 0;
    for (int mv = 0; mv < 18; mv++) if (moveAllowed(mv / 3, lf)) ALLOWED18[lf + 1][n++] = (u8)mv;
    ALLOWED18N[lf + 1] = n;
    n = 0;
    for (int mi = 0; mi < 10; mi++) if (moveAllowed(P2MOVES[mi] / 3, lf)) ALLOWEDP2[lf + 1][n++] = (u8)mi;
    ALLOWEDP2N[lf + 1] = n;
  }
}

static long nodes = 0, nodeBudget = 0;
static int targetLenG = 0;
static long cntP1 = 0, cntP2 = 0, cntEnd = 0, cntP2Call = 0;
static long d1Nodes[20];
static int bestD1 = 0, bestD2 = 0;
static int orderMode = 0;
static int dbgRootCnt = -1, dbgRootNAllow = -1, dbgRootRem = -1;
void set_order(int m) { orderMode = m; }
int debug_rootcnt(void) { return dbgRootCnt * 10000 + dbgRootNAllow * 100 + dbgRootRem; }
int stats_d1nodes(int i) { return (int)d1Nodes[i]; }
int stats_bestd1(void) { return bestD1; }
int stats_bestd2(void) { return bestD2; }
int stats_p1(void) { return (int)cntP1; }
int stats_p2(void) { return (int)cntP2; }
int stats_end(void) { return (int)cntEnd; }
int stats_p2call(void) { return (int)cntP2Call; }
static u8 origCp[8], origCo[8], origEp[12], origEo[12];
static u8 bestSol[40];
static int bestLen = 0, maxPhase2 = 0;
static u8 p2path[32];
// Corner permutation tracked along the phase-1 DFS path (for cornerDist prune).
static u8 cpStack[18][8];

// Endpoint rebuild buffers (ping-pong). Only cp/ep are tracked: at a G1
// endpoint orientations are 0 by definition, and phase-2 coordinates need
// only the permutations.
static u8 eA_cp[8], eA_ep[12];
static u8 eB_cp[8], eB_ep[12];
static u8 *endCp, *endEp;

static void applyPathToOrig(const u8* path, int n) {
  u8 *cp = eA_cp, *ep = eA_ep;
  u8 *ncp = eB_cp, *nep = eB_ep;
  for (int i = 0; i < 8; i++) cp[i] = origCp[i];
  for (int i = 0; i < 12; i++) ep[i] = origEp[i];
  for (int k = 0; k < n; k++) {
    int mv = path[k];
    const u8* mcp = MV_CP[mv];
    const u8* mep = MV_EP[mv];
    for (int i = 0; i < 8; i++) ncp[i] = cp[mcp[i]];
    for (int i = 0; i < 12; i++) nep[i] = ep[mep[i]];
    u8* t; t = cp; cp = ncp; ncp = t; t = ep; ep = nep; nep = t;
  }
  endCp = cp; endEp = ep;
}

static int phase2Search(int corner, int udEdge, int slicePerm, int depth, int maxDepth, int lastFace) {
  if (depth == maxDepth) return corner == 0 && udEdge == 0 && slicePerm == 0;
  cntP2++;
  if (++nodes > nodeBudget) return 0;
  int rem = maxDepth - depth;
  if (cornerSlicePrune[corner * 24 + slicePerm] > rem) return 0;
  if (edgeSlicePrune[udEdge * 24 + slicePerm] > rem) return 0;
  // Children in pruning-value order.
  const u8* allowed = ALLOWEDP2[lastFace + 1];
  int nAllow = ALLOWEDP2N[lastFace + 1];
  u8 candMi[10]; int candC[10], candE[10], candS[10], candH[10];
  int cnt = 0;
  const u16* cRow = cornerMove + corner * 10;
  const u16* eRow = udEdgeMove + udEdge * 10;
  const u16* sRow = slicePermMove + slicePerm * 10;
  for (int ai = 0; ai < nAllow; ai++) {
    int mi = allowed[ai];
    int nc = cRow[mi], ne = eRow[mi], ns = sRow[mi];
    int h1 = cornerSlicePrune[nc * 24 + ns];
    int h2 = edgeSlicePrune[ne * 24 + ns];
    int h = h1 > h2 ? h1 : h2;
    if (h > rem - 1) continue;
    candMi[cnt] = (u8)mi; candC[cnt] = nc; candE[cnt] = ne; candS[cnt] = ns; candH[cnt] = h; cnt++;
  }
  // insertion sort by h (cnt <= 10)
  for (int i = 1; i < cnt; i++) {
    u8 mi = candMi[i]; int c = candC[i], e = candE[i], s = candS[i], h = candH[i];
    int j = i - 1;
    while (j >= 0 && candH[j] > h) {
      candMi[j + 1] = candMi[j]; candC[j + 1] = candC[j]; candE[j + 1] = candE[j];
      candS[j + 1] = candS[j]; candH[j + 1] = candH[j]; j--;
    }
    candMi[j + 1] = mi; candC[j + 1] = c; candE[j + 1] = e; candS[j + 1] = s; candH[j + 1] = h;
  }
  for (int i = 0; i < cnt; i++) {
    int mi = candMi[i];
    p2path[depth] = P2MOVES[mi];
    if (phase2Search(candC[i], candE[i], candS[i], depth + 1, maxDepth, P2MOVES[mi] / 3)) return 1;
    if (nodes > nodeBudget) return 0;
  }
  return 0;
}

static void phase1Search(int twist, int flip, int slice, int depth, int maxDepth, int lastFace, u8* path) {
  if (nodes > nodeBudget || bestLen <= targetLenG) return;
  if (depth == maxDepth) {
    if (twist == 0 && flip == 0 && slice == 0) {
      cntEnd++;
      applyPathToOrig(path, maxDepth);
      int corner = permCoord(endCp, 8);
      int udEdge = permCoord(endEp, 8);
      int slicePerm = permCoord(endEp + 8, 4);
      int lb1 = cornerSlicePrune[corner * 24 + slicePerm];
      int lb2 = edgeSlicePrune[udEdge * 24 + slicePerm];
      int lb = lb1 > lb2 ? lb1 : lb2;
      if (lb <= maxPhase2) {
        cntP2Call++;
        int lastFace1 = maxDepth > 0 ? path[maxDepth - 1] / 3 : -1;
        for (int d2 = lb; d2 <= maxPhase2; d2++) {
          if (phase2Search(corner, udEdge, slicePerm, 0, d2, lastFace1)) {
            int total = maxDepth + d2;
            if (total < bestLen) {
              bestLen = total;
              bestD1 = maxDepth; bestD2 = d2;
              for (int i = 0; i < maxDepth; i++) bestSol[i] = path[i];
              for (int i = 0; i < d2; i++) bestSol[maxDepth + i] = p2path[i];
              int np2 = bestLen - 1 - maxDepth;
              if (np2 < maxPhase2) maxPhase2 = np2;
            }
            break;
          }
          if (nodes > nodeBudget) return;
        }
      }
    }
    return;
  }
  cntP1++;
  if (++nodes > nodeBudget) return;
  int rem = maxDepth - depth;
  if (twistSlicePrune[twist * NSLICE + slice] > rem) return;
  if (flipSlicePrune[flip * NSLICE + slice] > rem) return;
  if (twistFlipPrune[twist * NFLIP + flip] > rem) return;
  // Children in pruning-value order (bucket sort).
  u8 candMv[18]; int candT[18], candF[18], candS[18], candH[18];
  const u16* tRow = twistMove + twist * 18;
  const u16* fRow = flipMove + flip * 18;
  const u16* sRow = sliceMove + slice * 18;
  const u8* allowed = ALLOWED18[lastFace + 1];
  int nAllow = ALLOWED18N[lastFace + 1];
  int cnt = 0;
  for (int ai = 0; ai < nAllow; ai++) {
    int mv = allowed[ai];
    int nt = tRow[mv], nf = fRow[mv], ns = sRow[mv];
    int h1 = twistSlicePrune[nt * NSLICE + ns];
    int h2 = flipSlicePrune[nf * NSLICE + ns];
    int h = h1 > h2 ? h1 : h2;
    if (h > rem - 1) continue;
    candMv[cnt] = (u8)mv; candT[cnt] = nt; candF[cnt] = nf; candS[cnt] = ns; candH[cnt] = h; cnt++;
  }
  int bucket[16]; int ord[18];
  for (int b = 0; b < 16; b++) bucket[b] = 0;
  for (int i = 0; i < cnt; i++) bucket[candH[i] < 16 ? candH[i] : 15]++;
  int pos = 0;
  if (orderMode == 1) {
    for (int b = 15; b >= 0; b--) { int c = bucket[b]; bucket[b] = pos; pos += c; }
  } else {
    for (int b = 0; b < 16; b++) { int c = bucket[b]; bucket[b] = pos; pos += c; }
  }
  for (int i = 0; i < cnt; i++) { int b = candH[i] < 16 ? candH[i] : 15; ord[bucket[b]++] = i; }
  if (orderMode == 2) for (int i = 0; i < cnt; i++) ord[i] = i;
  for (int i = 0; i < cnt; i++) {
    int k = ord[i];
    path[depth] = candMv[k];
    phase1Search(candT[k], candF[k], candS[k], depth + 1, maxDepth, candMv[k] / 3, path);
    if (nodes > nodeBudget) return;
  }
}

#define D1MAX 16

static u8 inBuf[64];
static u8 outBuf[64];

u8* inbuf(void) { return inBuf; }
u8* outbuf(void) { return outBuf; }
int nodes_used(void) { return (int)nodes; }

// ---- Deep DFS: single traversal to depth D with tight prune (h <= D-depth),
// endpoints checked at every depth. Bounded by total length via bestLen. ----
static int deepD = 16;
static void phase1SP(int twist, int flip, int slice, int depth, int lastFace, u8* path) {
  if (nodes > nodeBudget || bestLen <= targetLenG) return;
  if (twist == 0 && flip == 0 && slice == 0) {
    cntEnd++;
    applyPathToOrig(path, depth);
    int corner = permCoord(endCp, 8);
    int udEdge = permCoord(endEp, 8);
    int slicePerm = permCoord(endEp + 8, 4);
    int lb1 = cornerSlicePrune[corner * 24 + slicePerm];
    int lb2 = edgeSlicePrune[udEdge * 24 + slicePerm];
    int lb = lb1 > lb2 ? lb1 : lb2;
    int cap = bestLen - 1 - depth;
    if (lb <= cap) {
      cntP2Call++;
      int lastFace1 = depth > 0 ? path[depth - 1] / 3 : -1;
      for (int d2 = lb; d2 <= cap; d2++) {
        if (phase2Search(corner, udEdge, slicePerm, 0, d2, lastFace1)) {
          int total = depth + d2;
          if (total < bestLen) {
            bestLen = total;
            bestD1 = depth; bestD2 = d2;
            for (int i = 0; i < depth; i++) bestSol[i] = path[i];
            for (int i = 0; i < d2; i++) bestSol[depth + i] = p2path[i];
          }
          break;
        }
        if (nodes > nodeBudget) return;
      }
    }
    // Still extend past G1 endpoints (longer phase-1 can give shorter phase-2).
  }
  if (depth >= deepD || depth >= bestLen - 1) return;
  cntP1++;
  if (++nodes > nodeBudget) return;
  int rem = deepD - depth;
  if (twistSlicePrune[twist * NSLICE + slice] > rem) return;
  if (flipSlicePrune[flip * NSLICE + slice] > rem) return;
  if (twistFlipPrune[twist * NFLIP + flip] > rem) return;
  const u8* allowed = ALLOWED18[lastFace + 1];
  int nAllow = ALLOWED18N[lastFace + 1];
  u8 candMv[18];
  u16 candT[18], candF[18], candS[18];
  u8 candH[18];
  int cnt = 0;
  const u16* tRow = twistMove + twist * 18;
  const u16* fRow = flipMove + flip * 18;
  const u16* sRow = sliceMove + slice * 18;
  for (int ai = 0; ai < nAllow; ai++) {
    int mv = allowed[ai];
    int nt = tRow[mv], nf = fRow[mv], ns = sRow[mv];
    int hh1 = twistSlicePrune[nt * NSLICE + ns];
    int hh2 = flipSlicePrune[nf * NSLICE + ns];
    int h = hh1 > hh2 ? hh1 : hh2;
    if (h > rem - 1) continue;
    candMv[cnt] = (u8)mv; candT[cnt] = nt; candF[cnt] = nf; candS[cnt] = ns; candH[cnt] = h; cnt++;
  }
  int bucket[16]; int ord[18];
  for (int b = 0; b < 16; b++) bucket[b] = 0;
  for (int i = 0; i < cnt; i++) bucket[candH[i] < 16 ? candH[i] : 15]++;
  int pos = 0;
  for (int b = 0; b < 16; b++) { int c = bucket[b]; bucket[b] = pos; pos += c; }
  for (int i = 0; i < cnt; i++) { int b = candH[i] < 16 ? candH[i] : 15; ord[bucket[b]++] = i; }
  if (depth == 0) { dbgRootCnt = cnt; dbgRootNAllow = nAllow; dbgRootRem = rem; }
  for (int i = 0; i < cnt; i++) {
    int k = ord[i];
    path[depth] = candMv[k];
    phase1SP(candT[k], candF[k], candS[k], depth + 1, candMv[k] / 3, path);
    if (nodes > nodeBudget || bestLen <= targetLenG) return;
  }
}

int debug_lb1(void) {
  for (int i = 0; i < 8; i++) { origCp[i] = inBuf[i]; origCo[i] = inBuf[8 + i]; }
  for (int i = 0; i < 12; i++) { origEp[i] = inBuf[16 + i]; origEo[i] = inBuf[28 + i]; }
  int twist = twistCoord(origCo), flip = flipCoord(origEo), slice = sliceCoord(origEp);
  int a = twistSlicePrune[twist * NSLICE + slice];
  int b = flipSlicePrune[flip * NSLICE + slice];
  int c = twistFlipPrune[twist * NFLIP + flip];
  return a * 10000 + b * 100 + c;
}

int solve_sp(int budget, int maxLen, int targetLen, int D) {
  initAllowed();
  targetLenG = targetLen;
  deepD = D;
  for (int i = 0; i < 8; i++) { origCp[i] = inBuf[i]; origCo[i] = inBuf[8 + i]; }
  for (int i = 0; i < 12; i++) { origEp[i] = inBuf[16 + i]; origEo[i] = inBuf[28 + i]; }
  nodes = 0; nodeBudget = budget;
  cntP1 = 0; cntP2 = 0; cntEnd = 0; cntP2Call = 0;
  for (int i = 0; i < 20; i++) d1Nodes[i] = 0;
  bestD1 = 0; bestD2 = 0;
  int twist = twistCoord(origCo), flip = flipCoord(origEo), slice = sliceCoord(origEp);
  bestLen = maxLen + 1;
  u8 path[32];
  phase1SP(twist, flip, slice, 0, -1, path);
  if (bestLen > maxLen) return -1;
  for (int i = 0; i < bestLen; i++) outBuf[i] = bestSol[i];
  return bestLen;
}

// Solve the cube in inBuf (cp[8] co[8] ep[12] eo[12] as bytes).
// Returns solution length (moves written to outBuf) or -1 if none found.
// Stops early once a solution of length <= targetLen is found.
int solve(int budget, int maxLen, int targetLen) {
  initAllowed();
  targetLenG = targetLen;
  for (int i = 0; i < 8; i++) { origCp[i] = inBuf[i]; origCo[i] = inBuf[8 + i]; }
  for (int i = 0; i < 12; i++) { origEp[i] = inBuf[16 + i]; origEo[i] = inBuf[28 + i]; }
  nodes = 0; nodeBudget = budget;
  cntP1 = 0; cntP2 = 0; cntEnd = 0; cntP2Call = 0;
  for (int i = 0; i < 20; i++) d1Nodes[i] = 0;
  bestD1 = 0; bestD2 = 0;
  int twist = twistCoord(origCo), flip = flipCoord(origEo), slice = sliceCoord(origEp);
  int lb1 = twistSlicePrune[twist * NSLICE + slice];
  int t = flipSlicePrune[flip * NSLICE + slice]; if (t > lb1) lb1 = t;
  t = twistFlipPrune[twist * NFLIP + flip]; if (t > lb1) lb1 = t;
  bestLen = maxLen + 1;
  u8 path[32];
  for (int d1 = lb1; d1 <= D1MAX; d1++) {
    if (d1 >= bestLen || bestLen <= targetLenG) break;
    maxPhase2 = bestLen - 1 - d1;
    if (maxPhase2 < 0) break;
    long before = nodes;
    phase1Search(twist, flip, slice, 0, d1, -1, path);
    d1Nodes[d1] = nodes - before;
    if (nodes > nodeBudget) break;
  }
  if (bestLen > maxLen) return -1;
  for (int i = 0; i < bestLen; i++) outBuf[i] = bestSol[i];
  return bestLen;
}
