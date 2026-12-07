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

    const VARIANTS = {
        cross: { label: 'Cross solved', solvedSlots: 0, stopAfter: 'F2L' },
        l2s: { label: '2 ostatnie sloty + LL', solvedSlots: 2, stopAfter: 'całej kostce' },
        ls: { label: 'Ostatni slot + LL', solvedSlots: 3, stopAfter: 'całej kostce' },
    };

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

    let ready = false;
    function init() {
        if (!ready) { min2phase.initFull(); ready = true; }
    }

    function invertSolution(sol) {
        return sol.trim().split(/\s+/).filter(Boolean).reverse()
            .map(m => (m.endsWith("'") ? m[0] : m.endsWith('2') ? m : `${m}'`)).join(' ');
    }

    // Scramble prowadzący z ułożonej kostki do losowego stanu wariantu
    function generate(variant = 'cross') {
        init();
        let state, facelets;
        do {
            state = randomState(variant);
            facelets = toFacelets(state);
        } while (facelets === 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB');
        const solution = min2phase.solve(facelets);
        if (/Error/i.test(solution)) throw new Error(`Solver: ${solution}`);
        return { scramble: invertSolution(solution), facelets, variant, freeSlots: state.freeSlots };
    }

    // ---------- Siatka ----------
    // Kolory przy trzymaniu: żółty U, zielony F, pomarańczowy R, niebieski B, czerwony L, biały D
    const NET_COLORS = { U: '#FFD43B', F: '#22B45A', R: '#FF7A1A', B: '#3B7BFF', L: '#E5383B', D: '#F1F3F7' };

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

    return { generate, randomState, toFacelets, netSVG, init, VARIANTS, invertSolution };
})();

if (typeof module !== 'undefined') module.exports = Scrambler;
