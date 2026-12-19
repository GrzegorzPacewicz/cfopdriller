// Solver pary F2L: optymalne wstawienie jednej pary przy zachowaniu krzyża i ułożonych slotów.
// Zestawy ruchów: 'all' (bez obrotów), 'eo' (bez ćwierćobrotów F i B — nie psuje orientacji krawędzi), 'ru' (tylko R i U).
// Model na poziomie elementów jak w scrambler.js (Kociemba): narożniki URF UFL ULB UBR DFR DLF DBL DRB,
// krawędzie UR UF UL UB DR DF DL DB FR FL BL BR.
const PairSolver = (() => {
    const BASIC = {
        U: { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
        R: { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
        F: { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
        D: { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
        L: { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
        B: { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
    };
    const SLOTS = { FR: [4, 8], FL: [5, 9], BL: [6, 10], BR: [7, 11] };
    const FACES = 'URFDLB';
    const NAMES = [];
    let MOVES = null, EM = null, CM = null, crossDist = null, pairDist = null;
    const CI = (a, b, c, d) => ((a * 24 + b) * 24 + c) * 24 + d;
    const ID = () => ({ cp: [0, 1, 2, 3, 4, 5, 6, 7], co: new Array(8).fill(0), ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: new Array(12).fill(0) });
    const mul = (a, b) => ({
        cp: b.cp.map(i => a.cp[i]), co: b.cp.map((i, k) => (a.co[i] + b.co[k]) % 3),
        ep: b.ep.map(i => a.ep[i]), eo: b.ep.map((i, k) => (a.eo[i] + b.eo[k]) % 2),
    });

    function init() {
        if (EM) return;
        MOVES = [];
        for (const f of FACES) {
            let m = ID();
            for (let k = 0; k < 3; k++) { m = mul(m, BASIC[f]); MOVES.push(m); NAMES.push(f + ['', '2', "'"][k]); }
        }
        EM = MOVES.map(m => { const t = new Uint8Array(24); for (let j = 0; j < 12; j++) for (let o = 0; o < 2; o++) t[m.ep[j] * 2 + o] = j * 2 + (o + m.eo[j]) % 2; return t; });
        CM = MOVES.map(m => { const t = new Uint8Array(24); for (let j = 0; j < 8; j++) for (let o = 0; o < 3; o++) t[m.cp[j] * 3 + o] = j * 3 + (o + m.co[j]) % 3; return t; });
        crossDist = new Uint8Array(24 ** 4).fill(255);
        const q = new Uint32Array(24 ** 4);
        let h = 0, t = 0;
        const s0 = CI(8, 10, 12, 14);
        crossDist[s0] = 0; q[t++] = s0;
        while (h < t) {
            const x = q[h++];
            const a = (x / 13824) | 0, b = ((x / 576) | 0) % 24, c = ((x / 24) | 0) % 24, d = x % 24;
            const nd = crossDist[x] + 1;
            for (let m = 0; m < 18; m++) {
                const e = EM[m], y = CI(e[a], e[b], e[c], e[d]);
                if (crossDist[y] === 255) { crossDist[y] = nd; q[t++] = y; }
            }
        }
        pairDist = {};
        for (const [name, [c0, e0]] of Object.entries(SLOTS)) {
            const tab = new Uint8Array(576).fill(255);
            const st = c0 * 3 * 24 + e0 * 2;
            tab[st] = 0;
            const qq = [st];
            for (let i = 0; i < qq.length; i++) {
                const x = qq[i], c = (x / 24) | 0, e = x % 24;
                for (let m = 0; m < 18; m++) {
                    const y = CM[m][c] * 24 + EM[m][e];
                    if (tab[y] === 255) { tab[y] = tab[x] + 1; qq.push(y); }
                }
            }
            pairDist[name] = tab;
        }
    }

    // Setup (tylko ruchy ścian U R F D L B, z ' i 2) → stan
    function fromAlg(alg) {
        init();
        let st = ID();
        const toks = (alg || '').replace(/[()]/g, ' ').split(/\s+/).filter(Boolean);
        for (const tk of toks) {
            const m = /^([URFDLB])(2|'|2'|’)?$/.exec(tk);
            if (!m) throw new Error(`setup może zawierać tylko ruchy ścian U R F D L B (bez obrotów i ruchów szerokich): „${tk}”`);
            const k = !m[2] ? 0 : m[2].startsWith('2') ? 1 : 2;
            st = mul(st, MOVES[FACES.indexOf(m[1]) * 3 + k]);
        }
        return st;
    }

    function locate(st) {
        const e = [], c = [];
        for (let j = 0; j < 12; j++) e[st.ep[j]] = j * 2 + st.eo[j];
        for (let j = 0; j < 8; j++) c[st.cp[j]] = j * 3 + st.co[j];
        return { e, c };
    }

    const slotSolved = (L, s) => L.c[SLOTS[s][0]] === SLOTS[s][0] * 3 && L.e[SLOTS[s][1]] === SLOTS[s][1] * 2;
    // Sloty ułożone (poza docelowym) — rozwiązanie ich nie może zepsuć
    const closedSlots = (st, slot) => { init(); const L = locate(st); return Object.keys(SLOTS).filter(s => s !== slot && slotSolved(L, s)); };

    const MOVESET = {
        all: [...Array(18).keys()],
        eo: [...Array(18).keys()].filter(m => !((FACES[(m / 3) | 0] === 'F' || FACES[(m / 3) | 0] === 'B') && m % 3 !== 1)),
        ru: [0, 1, 2, 3, 4, 5],
    };
    // Pozycje osiągalne ruchami R i U: narożniki URF UFL ULB UBR DFR DRB, krawędzie UR UF UL UB DR FR BR
    const RU_C = new Set([0, 1, 2, 3, 4, 7]), RU_E = new Set([0, 1, 2, 3, 4, 8, 11]);

    // Optymalne rozwiązanie w danym zestawie ruchów; null, gdy nie ma do maxLen
    function solve(st, slot, set = 'all', maxLen = 14) {
        init();
        const L = locate(st);
        const closed = closedSlots(st, slot);
        if (set === 'ru') {
            const [c0, e0] = SLOTS[slot];
            const cpos = x => (x / 3) | 0, epos = x => x >> 1;
            if (!RU_C.has(c0) || !RU_E.has(e0) || !RU_C.has(cpos(L.c[c0])) || !RU_E.has(epos(L.e[e0]))) return null;
            for (const ce of [4, 5, 6, 7]) if (L.e[ce] !== ce * 2 && !RU_E.has(epos(L.e[ce]))) return null;
        }
        if (set === 'eo' || set === 'ru') {
            // ruchy bez ćwierćobrotów F/B nie zmieniają orientacji krawędzi — śledzone krawędzie muszą już być dobre
            const edges = [4, 5, 6, 7, ...[slot, ...closed].map(s => SLOTS[s][1])];
            if (edges.some(x => L.e[x] % 2)) return null;
        }
        const pieces = [slot, ...closed].map(s => SLOTS[s]);
        const tabs = [slot, ...closed].map(s => pairDist[s]);
        const ms = MOVESET[set];
        const path = [];
        const cr = [L.e[4], L.e[5], L.e[6], L.e[7]];
        const pc = pieces.map(([c0, e0]) => [L.c[c0], L.e[e0]]);
        let nodes = 0;
        function dfs(a, b, c, d, P, g, bound, last) {
            let hh = crossDist[CI(a, b, c, d)];
            for (let i = 0; i < P.length; i++) { const v = tabs[i][P[i][0] * 24 + P[i][1]]; if (v > hh) hh = v; }
            if (hh === 0) return true;
            if (g + hh > bound) return false;
            if (++nodes > 3e7) throw new Error('za długie liczenie');
            for (const m of ms) {
                const fa = (m / 3) | 0;
                if (fa === last || fa === last + 3) continue;
                const E = EM[m], C = CM[m];
                path.push(m);
                if (dfs(E[a], E[b], E[c], E[d], P.map(([x, y]) => [C[x], E[y]]), g + 1, bound, fa)) return true;
                path.pop();
            }
            return false;
        }
        for (let bound = 0; bound <= maxLen; bound++) {
            if (dfs(cr[0], cr[1], cr[2], cr[3], pc, 0, bound, -1)) return path.map(m => NAMES[m]).join(' ');
        }
        return null;
    }

    // Trzy rozwiązania: optymalne, bez psucia EO, tylko RU
    function solveAll(st, slot) {
        const opt = solve(st, slot, 'all');
        const eo = solve(st, slot, 'eo');
        let ru = null;
        try { ru = solve(st, slot, 'ru', 15); } catch (e) { ru = null; }
        return { opt, eo, ru, closed: closedSlots(st, slot) };
    }

    const len = s => (s ? s.split(' ').length : 0);

    return { init, fromAlg, solve, solveAll, closedSlots, locate, SLOTS, ID, len };
})();

if (typeof module !== 'undefined') module.exports = PairSolver;
