// Scrambler F2L: losowy stan z ułożonym krzyżem (i ewentualnie częścią slotów), scramble z solvera min2phase.
// Konwencja trzymania: żółty na górze (U), zielony z przodu (F), biały krzyż na dole (D).
const Scrambler = (() => {
    // Kolejność elementów jak w Kociemba/min2phase
    // Narożniki: URF UFL ULB UBR DFR DLF DBL DRB; krawędzie: UR UF UL UB DR DF DL DB FR FL BL BR
    const CORNER_FACELET = [[8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11], [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]];
    const EDGE_FACELET = [[5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14]];
    const CORNER_COLOR = [['U', 'R', 'F'], ['U', 'F', 'L'], ['U', 'L', 'B'], ['U', 'B', 'R'], ['D', 'F', 'R'], ['D', 'L', 'F'], ['D', 'B', 'L'], ['D', 'R', 'B']];
    const EDGE_COLOR = [['U', 'R'], ['U', 'F'], ['U', 'L'], ['U', 'B'], ['D', 'R'], ['D', 'F'], ['D', 'L'], ['D', 'B'], ['F', 'R'], ['F', 'L'], ['B', 'L'], ['B', 'R']];

    // Sloty: [narożnik, krawędź]
    const SLOTS = { FR: [4, 8], FL: [5, 9], BL: [6, 10], BR: [7, 11] };
    const CROSS_EDGES = [4, 5, 6, 7];

    // mode: 'cross' — pełny losowy scramble (krzyż pomieszany), 'f2l' — krzyż ułożony
    const VARIANTS = {
        c0: { mode: 'cross', short: 'Krzyż', label: 'Cross', stopAfter: 'krzyżu', hint: 'cross' },
        c1: { mode: 'cross', short: '+1 para', label: 'Cross + 1. para', stopAfter: 'krzyżu i 1. parze', hint: 'cross' },
        xc: { mode: 'cross', short: 'XCross', label: 'XCross', stopAfter: 'XCrossie', hint: 'xcross' },
        cf: { mode: 'cross', short: 'Cały F2L', label: 'Cross + F2L', stopAfter: 'F2L', hint: 'cross' },
        cross: { mode: 'f2l', short: 'Cross ułożony', label: 'F2L (cross ułożony)', solvedSlots: 0, stopAfter: 'F2L' },
        l2s: { mode: 'f2l', short: '2 sloty', label: '2 ostatnie sloty + LL', solvedSlots: 2, stopAfter: 'całej kostce' },
        ls: { mode: 'f2l', short: '1 slot', label: 'Ostatni slot + LL', solvedSlots: 3, stopAfter: 'całej kostce' },
        p2: { mode: '2x2', short: 'Pełny', label: '2x2', stopAfter: 'całej kostce' },
        c2: { mode: '2x2', short: 'CLL', label: 'CLL', stopAfter: 'całej kostce', hint: 'cll' },
        l2: { mode: '2x2', short: 'Warstwa', label: '2x2 pierwsza warstwa', stopAfter: 'pierwszej warstwie', hint: 'layer' },
    };
    // Długości optymalnego rozwiązania do wyboru (pierwsza = „ta lub krótsza”)
    const LENGTHS = { cross: [4, 5, 6, 7, 8], xcross: [6, 7, 8, 9], layer: [3, 4, 5, 6, 7] };

    // ---------- 2x2 (Cube2) ----------
    let cllCases = [];   // [{name, group, alg}] — ustawiane przez ekran scramblera
    let cllPick = null;  // funkcja wybierająca przypadek (talia w ekranie scramblera); brak = losowanie ważone
    function setCllCases(list, pick) { cllCases = list || []; cllPick = pick || null; }

    function generate2(variant, want) {
        let X, hint = null;
        if (variant === 'c2') {
            if (!cllCases.length) throw new Error('Brak przypadków CLL — zaimportuj arkusz cll albo wybierz grupy');
            // losowanie ważone (w: częściej wolne przypadki); brak wag = równo
            let c = cllPick ? cllPick() : null;
            if (!c) {
                const total = cllCases.reduce((t, x) => t + (x.w || 1), 0);
                let r = Math.random() * total;
                c = cllCases[cllCases.length - 1];
                for (const x of cllCases) { r -= x.w || 1; if (r < 0) { c = x; break; } }
            }
            X = Cube2.fromStickers(Cube.caseState2(c.caseAlg || c.alg));   // stan z caseAlg (obrazek), wyświetlany alg = c.alg
            const auf = rnd(4);
            if (auf) X = Cube2.apply(X, auf - 1);           // losowy AUF przed (U, U2, U')
            if (X.cp.every((v, i) => v === i) && X.co.every(v => v === 0)) X = Cube2.apply(X, 0);
            hint = { kind: 'cll', id: c.id, name: c.name, group: c.group, moves: c.alg.trim().split(/\s+/) };
        } else {
            for (let tries = 0; ; tries++) {
                X = Cube2.randomState();
                if (variant === 'l2') {
                    const len = Cube2.layerDistOf(X);
                    if (len === 0 || (tries < 5000 && want && !(want === LENGTHS.layer[0] ? len <= want : len === want))) continue;
                    hint = { kind: 'layer', moves: Cube2.solveLayer(X) };
                }
                break;
            }
        }
        // CLL: losowo jedno z optymalnych rozwiązań (różne scramble dla tego samego przypadku)
        let sol;
        if (variant === 'c2') { const all = Cube2.solveVaried(X); sol = all[rnd(all.length)]; }
        else sol = Cube2.solve(X);
        // WCA: scramble 2x2 co najmniej 4 ruchy — przy bardzo krótkim optimum losujemy ponownie (poza CLL)
        if (variant !== 'c2' && sol.split(' ').length < 4) return generate2(variant, want);
        return { scramble: Cube2.invert(sol), facelets: null, variant, want, hint, freeSlots: [] };
    }

    const rnd = n => Math.floor(Math.random() * n);

    function shuffle(a) {
        for (let i = a.length - 1; i > 0; i--) {
            const j = rnd(i + 1);
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }

    function parity(perm, positions) {
        // parzystość permutacji ograniczonej do podanych pozycji
        const idx = positions.map(p => perm[p]);
        let swaps = 0;
        const seen = new Array(idx.length).fill(false);
        const pos = new Map(positions.map((p, i) => [p, i]));
        for (let i = 0; i < idx.length; i++) {
            if (seen[i]) continue;
            let j = i, len = 0;
            while (!seen[j]) { seen[j] = true; j = pos.get(idx[j]); len++; }
            swaps += len - 1;
        }
        return swaps % 2;
    }

    // Losowy stan: krzyż ułożony, `solvedSlots` losowo wybranych slotów ułożonych, reszta losowa
    function randomState(variant = 'cross') {
        if (VARIANTS[variant].mode === 'cross') return fullRandomState();
        const solvedCount = VARIANTS[variant].solvedSlots;
        const slotNames = shuffle(Object.keys(SLOTS));
        const solved = slotNames.slice(0, solvedCount);
        const free = slotNames.slice(solvedCount);

        const freeCorners = [0, 1, 2, 3, ...free.map(s => SLOTS[s][0])];
        const freeEdges = [0, 1, 2, 3, ...free.map(s => SLOTS[s][1])];

        const cp = [0, 1, 2, 3, 4, 5, 6, 7], co = new Array(8).fill(0);
        const ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo = new Array(12).fill(0);

        const pc = shuffle([...freeCorners]);
        freeCorners.forEach((pos, i) => { cp[pos] = pc[i]; });
        const pe = shuffle([...freeEdges]);
        freeEdges.forEach((pos, i) => { ep[pos] = pe[i]; });

        // Parzystość narożników i krawędzi musi być równa
        if (parity(cp, freeCorners) !== parity(ep, freeEdges)) {
            const [a, b] = [freeEdges[0], freeEdges[1]];
            [ep[a], ep[b]] = [ep[b], ep[a]];
        }

        let csum = 0;
        freeCorners.slice(0, -1).forEach(p => { co[p] = rnd(3); csum += co[p]; });
        co[freeCorners[freeCorners.length - 1]] = (3 - (csum % 3)) % 3;
        let esum = 0;
        freeEdges.slice(0, -1).forEach(p => { eo[p] = rnd(2); esum += eo[p]; });
        eo[freeEdges[freeEdges.length - 1]] = esum % 2;

        return { cp, co, ep, eo, solvedSlots: solved, freeSlots: free };
    }

    // Pełny losowy stan (z zachowaniem parzystości i orientacji)
    function fullRandomState() {
        const cp = shuffle([0, 1, 2, 3, 4, 5, 6, 7]);
        const ep = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
        const all8 = [0, 1, 2, 3, 4, 5, 6, 7], all12 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
        if (parity(cp, all8) !== parity(ep, all12)) [ep[0], ep[1]] = [ep[1], ep[0]];
        const co = new Array(8).fill(0), eo = new Array(12).fill(0);
        let cs = 0, es = 0;
        for (let i = 0; i < 7; i++) { co[i] = rnd(3); cs += co[i]; }
        co[7] = (3 - (cs % 3)) % 3;
        for (let i = 0; i < 11; i++) { eo[i] = rnd(2); es += eo[i]; }
        eo[11] = es % 2;
        return { cp, co, ep, eo, solvedSlots: [], freeSlots: Object.keys(SLOTS) };
    }

    // ---------- Solver krzyża i XCrossa ----------
    // Ruchy na poziomie elementów (konwencja Kociemby: stan.ep[pozycja] = element)
    const BASIC = {
        U: { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
        R: { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
        F: { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
        D: { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
        L: { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
        B: { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
    };
    let EM = null, CM = null, crossDist = null, pairDist = null;
    const MOVE_NAMES = [];
    const CI = (a, b, c, d) => ((a * 24 + b) * 24 + c) * 24 + d;

    function initSolver() {
        if (EM) return;
        const mul = (a, b) => ({
            cp: b.cp.map(i => a.cp[i]), co: b.cp.map((i, k) => (a.co[i] + b.co[k]) % 3),
            ep: b.ep.map(i => a.ep[i]), eo: b.ep.map((i, k) => (a.eo[i] + b.eo[k]) % 2),
        });
        const ID = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: new Array(8).fill(0), ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: new Array(12).fill(0) };
        const moves = [];
        for (const f of 'URFDLB') {
            let m = ID;
            for (let k = 0; k < 3; k++) { m = mul(m, BASIC[f]); moves.push(m); MOVE_NAMES.push(f + ['', '2', "'"][k]); }
        }
        // przejścia pojedynczej krawędzi (pozycja*2+orientacja) i narożnika (pozycja*3+orientacja)
        EM = moves.map(m => { const t = new Uint8Array(24); for (let j = 0; j < 12; j++) for (let o = 0; o < 2; o++) t[m.ep[j] * 2 + o] = j * 2 + (o + m.eo[j]) % 2; return t; });
        CM = moves.map(m => { const t = new Uint8Array(24); for (let j = 0; j < 8; j++) for (let o = 0; o < 3; o++) t[m.cp[j] * 3 + o] = j * 3 + (o + m.co[j]) % 3; return t; });
        // odległość krzyża (krawędzie DR DF DL DB)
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
        // odległość pary (narożnik + krawędź) dla każdego slotu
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

    // położenia elementów: e[element] = pozycja*2+orientacja, c[element] = pozycja*3+orientacja
    function locate(st) {
        const e = [], c = [];
        for (let j = 0; j < 12; j++) e[st.ep[j]] = j * 2 + st.eo[j];
        for (let j = 0; j < 8; j++) c[st.cp[j]] = j * 3 + st.co[j];
        return { e, c };
    }

    const crossLength = L => crossDist[CI(L.e[4], L.e[5], L.e[6], L.e[7])];

    // Optymalny krzyż: zejście po tablicy odległości (losowo wśród najlepszych ruchów)
    function solveCross(L) {
        let [a, b, c, d] = [L.e[4], L.e[5], L.e[6], L.e[7]];
        const path = [];
        let last = -1;
        while (crossDist[CI(a, b, c, d)] > 0) {
            const cur = crossDist[CI(a, b, c, d)];
            const opts = [];
            for (let m = 0; m < 18; m++) {
                const f = (m / 3) | 0;
                if (f === last) continue;
                const E = EM[m];
                if (crossDist[CI(E[a], E[b], E[c], E[d])] === cur - 1) opts.push(m);
            }
            const m = opts[rnd(opts.length)], E = EM[m];
            [a, b, c, d] = [E[a], E[b], E[c], E[d]];
            last = (m / 3) | 0;
            path.push(MOVE_NAMES[m]);
        }
        return path;
    }

    // Optymalny XCross dla slotu (IDA*, heurystyka: max(krzyż, para))
    function solveXCross(L, slot, maxLen = 20) {
        const [c0, e0] = SLOTS[slot];
        const pd = pairDist[slot];
        const path = [];
        function dfs(a, b, c, d, f, k, g, bound, last) {
            const hh = Math.max(crossDist[CI(a, b, c, d)], pd[k * 24 + f]);
            if (hh === 0) return true;
            if (g + hh > bound) return false;
            for (let m = 0; m < 18; m++) {
                const fa = (m / 3) | 0;
                if (fa === last || fa === last + 3) continue;   // ten sam ruch / przeciwna ściana w ustalonej kolejności
                const E = EM[m];
                path.push(m);
                if (dfs(E[a], E[b], E[c], E[d], E[f], CM[m][k], g + 1, bound, fa)) return true;
                path.pop();
            }
            return false;
        }
        for (let bound = 0; bound <= maxLen; bound++) {
            if (dfs(L.e[4], L.e[5], L.e[6], L.e[7], L.e[e0], L.c[c0], 0, bound, -1)) return path.map(m => MOVE_NAMES[m]);
        }
        return null;
    }

    function bestXCross(L) {
        let best = null;
        for (const slot of Object.keys(SLOTS)) {
            const p = solveXCross(L, slot, best ? best.moves.length - 1 : 20);
            if (p && (!best || p.length < best.moves.length)) best = { slot, moves: p };
        }
        return best;
    }

    // Czy długość pasuje do wybranej (pierwsza na liście = ta lub krótsza)
    function lengthOk(len, want, kind) {
        if (!want) return true;
        return want === LENGTHS[kind][0] ? len <= want : len === want;
    }

    function toFacelets({ cp, co, ep, eo }) {
        const f = new Array(54);
        'URFDLB'.split('').forEach((c, i) => { f[i * 9 + 4] = c; });
        for (let c = 0; c < 8; c++) {
            for (let n = 0; n < 3; n++) f[CORNER_FACELET[c][(n + co[c]) % 3]] = CORNER_COLOR[cp[c]][n];
        }
        for (let e = 0; e < 12; e++) {
            for (let n = 0; n < 2; n++) f[EDGE_FACELET[e][(n + eo[e]) % 2]] = EDGE_COLOR[ep[e]][n];
        }
        return f.join('');
    }

    // ---------- Krótki scramble (od ułożonego krzyża lub F2L) ----------
    // Siatka tylko ze znanych elementów (reszta szara)
    function partialFacelets(L, edges, corners) {
        const f = new Array(54).fill('X');
        'URFDLB'.split('').forEach((c, i) => { f[i * 9 + 4] = c; });
        for (const p of edges) {
            const pos = L.e[p] >> 1, o = L.e[p] & 1;
            for (let n = 0; n < 2; n++) f[EDGE_FACELET[pos][(n + o) % 2]] = EDGE_COLOR[p][n];
        }
        for (const p of corners) {
            const pos = (L.c[p] / 3) | 0, o = L.c[p] % 3;
            for (let n = 0; n < 3; n++) f[CORNER_FACELET[pos][(n + o) % 3]] = CORNER_COLOR[p][n];
        }
        return f.join('');
    }

    // Losowe ruchy (bez tej samej ściany pod rząd i bez „U D U”)
    function randomMoves(n) {
        const out = [];
        let last = -1, prev = -1;
        while (out.length < n) {
            const m = rnd(18), f = (m / 3) | 0;
            if (f === last || (f === prev && f % 3 === last % 3)) continue;
            prev = last; last = f;
            out.push(m);
        }
        return out;
    }

    // Krzyż / +1 para: start = ułożony krzyż; XCross / cały F2L: start = ułożone F2L
    function generateShort(variant, want = 0) {
        initSolver();
        const v = VARIANTS[variant];
        const fromF2L = variant === 'xc' || variant === 'cf';
        const edges = fromF2L ? [4, 5, 6, 7, 8, 9, 10, 11] : [4, 5, 6, 7];
        const corners = fromF2L ? [4, 5, 6, 7] : [];
        // docelowa długość krzyża: wybrana albo jak w losowym stanie
        let target = want;
        if (!fromF2L && !target) do { target = crossLength(locate(fullRandomState())); } while (target < 3);
        for (let tries = 0; ; tries++) {
            const n = fromF2L ? 13 + rnd(3) + (want >= 9 ? 1 : 0) : Math.max(target, 4) + (target >= 7 ? 3 + rnd(4) : 2 + rnd(3));
            const seq = randomMoves(n);
            const L = { e: [], c: [] };
            for (let i = 0; i < 12; i++) L.e[i] = i * 2;
            for (let i = 0; i < 8; i++) L.c[i] = i * 3;
            for (const m of seq) {
                for (const p of edges) L.e[p] = EM[m][L.e[p]];
                for (const p of corners) L.c[p] = CM[m][L.c[p]];
            }
            const cl = crossLength(L);
            const last = tries > 50000;
            let hint;
            if (cl === 0) continue;
            if (v.hint === 'xcross') {
                if (cl < 3 && !last) continue;
                const x = bestXCross(L);
                if (!last && (x.moves.length < 5 || !lengthOk(x.moves.length, want, 'xcross'))) continue;
                hint = { kind: 'xcross', slot: x.slot, moves: x.moves };
            } else {
                const ok = want ? lengthOk(cl, want, 'cross') : fromF2L ? cl >= 3 : cl === target;
                if (!ok && !last) continue;
                hint = { kind: 'cross', moves: solveCross(L) };
            }
            return {
                scramble: seq.map(m => MOVE_NAMES[m]).join(' '),
                facelets: partialFacelets(L, edges, corners),
                variant, want, hint, short: true, from: fromF2L ? 'f2l' : 'cross', freeSlots: Object.keys(SLOTS),
            };
        }
    }

    let ready = false;
    function init() {
        if (!ready) { min2phase.initFull(); ready = true; }
    }

    function invertSolution(sol) {
        return sol.trim().split(/\s+/).filter(Boolean).reverse()
            .map(m => (m.endsWith("'") ? m[0] : m.endsWith('2') ? m : `${m}'`)).join(' ');
    }

    // Scramble prowadzący z ułożonej kostki do losowego stanu wariantu
    // want — wybrana długość optymalnego krzyża/XCrossa (0 = dowolna)
    function generate(variant = 'cross', want = 0, short = false) {
        if (VARIANTS[variant].mode === '2x2') return generate2(variant, want);
        if (short && VARIANTS[variant].mode === 'cross') return generateShort(variant, want);
        init();
        const v = VARIANTS[variant];
        let state, facelets, hint = null;
        for (let tries = 0; ; tries++) {
            state = randomState(variant);
            if (v.mode === 'cross') {
                initSolver();
                const L = locate(state);
                if (v.hint === 'xcross') {
                    const x = bestXCross(L);
                    if (tries < 400 && !lengthOk(x.moves.length, want, 'xcross')) continue;
                    hint = { kind: 'xcross', slot: x.slot, moves: x.moves };
                } else {
                    const len = crossLength(L);
                    if (len === 0 || (tries < 20000 && !lengthOk(len, want, 'cross'))) continue;
                    hint = { kind: 'cross', moves: solveCross(L) };
                }
            }
            facelets = toFacelets(state);
            if (facelets !== 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB') break;
        }
        const solution = min2phase.solve(facelets);
        if (/Error/i.test(solution)) throw new Error(`Solver: ${solution}`);
        return { scramble: invertSolution(solution), facelets, variant, want, hint, freeSlots: state.freeSlots };
    }

    // ---------- Siatka ----------
    // Kolory przy trzymaniu: żółty U, zielony F, pomarańczowy R, niebieski B, czerwony L, biały D
    const NET_COLORS = { U: '#FFD43B', F: '#22B45A', R: '#FF7A1A', B: '#3B7BFF', L: '#E5383B', D: '#F1F3F7', X: '#5B6170' };

    function netSVG(facelets, size = 300) {
        const c = size / 12.6, g = c * 0.1, rx = c * 0.18, gap = c * 0.25;
        const faceOrigin = {
            U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2],
        };
        const faceIndex = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };
        const parts = [];
        for (const [face, [fx, fy]] of Object.entries(faceOrigin)) {
            const base = faceIndex[face] * 9;
            const ox = fx * (3 * c + gap), oy = fy * (3 * c + gap);
            for (let i = 0; i < 9; i++) {
                const x = ox + (i % 3) * c, y = oy + Math.floor(i / 3) * c;
                parts.push(`<rect x="${(x + g / 2).toFixed(1)}" y="${(y + g / 2).toFixed(1)}" width="${(c - g).toFixed(1)}" height="${(c - g).toFixed(1)}" rx="${rx.toFixed(1)}" fill="${NET_COLORS[facelets[base + i]]}"/>`);
            }
        }
        const w = 4 * 3 * c + 3 * gap, h = 3 * 3 * c + 2 * gap;
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" class="net-svg">${parts.join('')}</svg>`;
    }

    return { generate, randomState, toFacelets, netSVG, init, VARIANTS, LENGTHS, invertSolution, setCllCases };
})();

if (typeof module !== 'undefined') module.exports = Scrambler;
