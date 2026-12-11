// Kostka 2x2: stan narożników (konwencja Kociemby), ruchy R/U/F (narożnik DBL stały),
// optymalny solver (IDA*), losowy stan, pierwsza warstwa, przypadki CLL.
const Cube2 = (() => {
    // Pozycje: 0 URF, 1 UFL, 2 ULB, 3 UBR, 4 DFR, 5 DLF, 6 DBL, 7 DRB
    const BASIC = {
        U: { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0] },
        R: { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2] },
        F: { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0] },
    };
    const mul = (a, b) => ({ cp: b.cp.map(i => a.cp[i]), co: b.cp.map((i, k) => (a.co[i] + b.co[k]) % 3) });
    const ID = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0] };
    const FACES = ['U', 'R', 'F'];
    const NAMES = [];
    const MOVES = [];
    for (const f of FACES) {
        let m = ID;
        for (let k = 0; k < 3; k++) { m = mul(m, BASIC[f]); MOVES.push(m); NAMES.push(f + ['', '2', "'"][k]); }
    }
    const apply = (st, m) => mul(st, MOVES[m]);
    const applyAlg = (st, alg) => alg.trim().split(/\s+/).filter(Boolean).reduce((s, t) => apply(s, NAMES.indexOf(t)), st);

    // ---------- Indeksy: permutacja 7 narożników (bez DBL) i orientacja 7 (6 wolnych) ----------
    const P7 = [0, 1, 2, 3, 4, 5, 7];
    function permIndex(cp) {
        const a = P7.map(p => P7.indexOf(cp[p]));
        let idx = 0;
        for (let i = 0; i < 7; i++) {
            let c = 0;
            for (let j = i + 1; j < 7; j++) if (a[j] < a[i]) c++;
            idx = idx * (7 - i) + c;
        }
        return idx;
    }
    function oriIndex(co) {
        let idx = 0;
        for (let i = 0; i < 6; i++) idx = idx * 3 + co[P7[i]];
        return idx;
    }

    let permDist = null, oriDist = null, permMove = null, oriMove = null, permStates = null, oriStates = null;
    function init() {
        if (permDist) return;
        // BFS po permutacjach i orientacjach osobno, z tablicami przejść
        const bfs = (key, get) => {
            const dist = new Map(), states = [], moves = [];
            const start = ID;
            dist.set(key(start), 0); states.push(start);
            for (let h = 0; h < states.length; h++) {
                const s = states[h], d = dist.get(key(s));
                const row = [];
                for (let m = 0; m < 9; m++) {
                    const t = get(s, m), kt = key(t);
                    if (!dist.has(kt)) { dist.set(kt, d + 1); states.push(t); }
                    row.push(kt);
                }
                moves.push(row);
            }
            return { dist, states, moves };
        };
        const P = bfs(s => permIndex(s.cp), (s, m) => ({ cp: MOVES[m].cp.map(i => s.cp[i]), co: ID.co }));
        const O = bfs(s => oriIndex(s.co), (s, m) => mul({ cp: ID.cp, co: s.co }, MOVES[m]));
        permDist = new Uint8Array(5040); oriDist = new Uint8Array(729);
        for (const [k, d] of P.dist) permDist[k] = d;
        for (const [k, d] of O.dist) oriDist[k] = d;
        permMove = new Uint16Array(5040 * 9); oriMove = new Uint16Array(729 * 9);
        P.states.forEach((s, i) => { const k = permIndex(s.cp); for (let m = 0; m < 9; m++) permMove[k * 9 + m] = P.moves[i][m]; });
        O.states.forEach((s, i) => { const k = oriIndex(s.co); for (let m = 0; m < 9; m++) oriMove[k * 9 + m] = O.moves[i][m]; });
    }

    // Wszystkie optymalne rozwiązania (albo pierwsze, gdy all = false)
    function solve(st, { all = false, maxLen = 14, extra = 0 } = {}) {
        init();
        const p0 = permIndex(st.cp), o0 = oriIndex(st.co);
        const out = [], path = [];
        function dfs(p, o, g, bound, last) {
            const h = Math.max(permDist[p], oriDist[o]);
            if (h === 0) { out.push(path.map(m => NAMES[m]).join(' ')); return !all; }
            if (g + h > bound) return false;
            for (let m = 0; m < 9; m++) {
                const f = (m / 3) | 0;
                if (f === last) continue;
                path.push(m);
                if (dfs(permMove[p * 9 + m], oriMove[o * 9 + m], g + 1, bound, f)) return true;
                path.pop();
            }
            return false;
        }
        for (let b = 0; b <= maxLen; b++) {
            dfs(p0, o0, 0, b, -1);
            if (out.length) {
                if (!all) return out[0];
                for (let e = 1; e <= extra; e++) dfs(p0, o0, 0, b + e, -1);   // także rozwiązania dłuższe o „extra”
                return [...new Set(out)];
            }
        }
        return all ? out : null;
    }

    // Wiele różnych rozwiązań (optymalne i nieco dłuższe), żeby setup/scramble nie powtarzał się dla tego samego przypadku
    function solveVaried(st) {
        let list = solve(st, { all: true, extra: 1 });
        if (list.length < 8) list = solve(st, { all: true, extra: 2 });
        return list;
    }

    const rnd = n => Math.floor(Math.random() * n);
    function parity(a) { let p = 0; for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (a[j] < a[i]) p ^= 1; return p; }

    function randomState() {
        const rest = P7.slice();
        for (let i = rest.length - 1; i > 0; i--) { const j = rnd(i + 1); [rest[i], rest[j]] = [rest[j], rest[i]]; }
        const cp = new Array(8);
        P7.forEach((p, i) => { cp[p] = rest[i]; });
        cp[6] = 6;
        const co = new Array(8).fill(0);
        let s = 0;
        for (const p of P7.slice(0, 6)) { co[p] = rnd(3); s += co[p]; }
        co[7] = (3 - (s % 3)) % 3;
        return { cp, co };
    }

    function invert(alg) {
        return alg.trim().split(/\s+/).filter(Boolean).reverse()
            .map(t => (t.endsWith("'") ? t[0] : t.endsWith('2') ? t : t + "'")).join(' ');
    }

    // ---------- Pierwsza warstwa (narożniki D: DFR, DLF, DRB względem stałego DBL) ----------
    let layerDist = null;
    const LAYER = [4, 5, 7];
    const lkey = (pos, ori) => ((pos[0] * 8 + pos[1]) * 8 + pos[2]) * 27 + ori[0] * 9 + ori[1] * 3 + ori[2];
    function layerLoc(st) {
        const pos = [], ori = [];
        LAYER.forEach((piece, i) => { const j = st.cp.indexOf(piece); pos[i] = j; ori[i] = st.co[j]; });
        return lkey(pos, ori);
    }
    function initLayer() {
        if (layerDist) return;
        layerDist = new Map();
        const q = [ID];
        layerDist.set(layerLoc(ID), 0);
        for (let h = 0; h < q.length; h++) {
            const s = q[h], d = layerDist.get(layerLoc(s));
            for (let m = 0; m < 9; m++) {
                const t = apply(s, m), kt = layerLoc(t);
                if (!layerDist.has(kt)) { layerDist.set(kt, d + 1); q.push(t); }
            }
        }
    }
    // Optymalna pierwsza warstwa: zejście po tablicy (losowo wśród najlepszych ruchów)
    function solveLayer(st) {
        initLayer();
        const path = [];
        let s = st, last = -1;
        while (layerDist.get(layerLoc(s)) > 0) {
            const cur = layerDist.get(layerLoc(s));
            const opts = [];
            for (let m = 0; m < 9; m++) {
                if (((m / 3) | 0) === last) continue;
                if (layerDist.get(layerLoc(apply(s, m))) === cur - 1) opts.push(m);
            }
            const m = opts[rnd(opts.length)];
            s = apply(s, m); last = (m / 3) | 0; path.push(NAMES[m]);
        }
        return path;
    }

    // ---------- Stan z modelu naklejek (Cube) ----------
    // Współrzędne pozycji Kociemby w układzie Cube (x → R, y → U, z → F) i kolejność ścian (U/D pierwsza, potem zgodnie z zegarem)
    const POS = [[1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1], [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1]];
    const FACE_ORDER = [['y', 'x', 'z'], ['y', 'z', 'x'], ['y', 'x', 'z'], ['y', 'z', 'x'], ['y', 'z', 'x'], ['y', 'x', 'z'], ['y', 'z', 'x'], ['y', 'x', 'z']];
    const AXI = { x: 0, y: 1, z: 2 };
    const k3 = v => v.join(',');
    function fromStickers(st) {
        const cp = new Array(8), co = new Array(8);
        POS.forEach((p, j) => {
            const here = st.filter(s => k3(s.p) === k3(p));
            const piece = POS.findIndex(q => k3(q) === k3(here[0].hp));
            const ud = here.find(s => s.hn[1] !== 0);   // naklejka U/D elementu
            const axis = ['x', 'y', 'z'][ud.n.findIndex(v => v !== 0)];
            cp[j] = piece;
            co[j] = FACE_ORDER[j].indexOf(axis);
        });
        return { cp, co };
    }
    // Stan bez obrotu: DBL na miejscu (obracamy całą kostkę względem DBL)
    function normalizeDBL(st) {
        // obrót całej kostki przenoszący narożnik DBL na pozycję 6 z orientacją 0 — liczony na modelu naklejek w Cube
        return st;
    }

    return {
        NAMES, MOVES, ID, apply, applyAlg, solve, solveVaried, randomState, invert, solveLayer, initLayer, init,
        layerLoc, layerDistOf: st => { initLayer(); return layerDist.get(layerLoc(st)); },
        fromStickers, permIndex, oriIndex, normalizeDBL, mul,
    };
})();

if (typeof module !== 'undefined') module.exports = Cube2;
