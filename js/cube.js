// Model kostki 3x3 na poziomie naklejek + generator obrazków SVG.
// Układ współrzędnych: x → R, y → U, z → F. Kolory: U żółty, F pomarańczowy, R niebieski.
const Cube = (() => {
    const AX = { x: 0, y: 1, z: 2 };

    // Obrót wektora wokół osi; sgn = -1 → zgodnie z ruchem wskazówek zegara patrząc od +osi
    function rot(v, axis, sgn) {
        const [x, y, z] = v;
        if (axis === 'x') return [x, -sgn * z, sgn * y];
        if (axis === 'y') return [sgn * z, y, -sgn * x];
        return [-sgn * y, sgn * x, z];
    }

    const MOVES = {
        R: ['x', [1], -1], L: ['x', [-1], 1], M: ['x', [0], 1],
        U: ['y', [1], -1], D: ['y', [-1], 1], E: ['y', [0], 1],
        F: ['z', [1], -1], B: ['z', [-1], 1], S: ['z', [0], -1],
        r: ['x', [1, 0], -1], l: ['x', [-1, 0], 1],
        u: ['y', [1, 0], -1], d: ['y', [-1, 0], 1],
        f: ['z', [1, 0], -1], b: ['z', [-1, 0], 1],
        x: ['x', [-1, 0, 1], -1], y: ['y', [-1, 0, 1], -1], z: ['z', [-1, 0, 1], -1],
    };

    const key = v => v.join(',');

    function solved() {
        const st = [];
        for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
            const p = [x, y, z];
            for (let i = 0; i < 3; i++) {
                if (p[i] === 0) continue;
                const n = [0, 0, 0]; n[i] = p[i];
                st.push({ p: [...p], n: [...n], hp: [...p], hn: [...n] });
            }
        }
        return st;
    }

    function clone(st) {
        return st.map(s => ({ p: [...s.p], n: [...s.n], hp: [...s.hp], hn: [...s.hn] }));
    }

    // Zamienia tekst alga na listę ruchów [{b, n}], n = liczba ćwierćobrotów zgodnie z zegarem (1..3)
    function parse(alg) {
        if (!alg) return [];
        const cleaned = alg
            .replace(/[’‘`´′]/g, "'")
            .replace(/[()[\],]/g, ' ')
            .trim();
        if (!cleaned) return [];
        const out = [];
        for (const t of cleaned.split(/\s+/)) {
            const m = t.match(/^([RLUDFBMESrludfbxyz])(w?)(\d?)('?)(\d?)$/);
            if (!m) throw new Error(`Nieznany ruch: ${t}`);
            let [, b, w, a1, pr, a2] = m;
            if (w) b = b.toLowerCase();
            const amount = parseInt(a1 || a2 || '1', 10) % 4;
            let n = pr ? (4 - amount) % 4 : amount;
            if (n === 0) continue;
            out.push({ b, n });
        }
        return out;
    }

    function invertMoves(moves) {
        return moves.slice().reverse().map(({ b, n }) => ({ b, n: (4 - n) % 4 }));
    }

    function movesToString(moves) {
        return moves.map(({ b, n }) => b + (n === 1 ? '' : n === 2 ? '2' : "'")).join(' ');
    }

    function applyMoves(st, moves) {
        for (const { b, n } of moves) {
            const [ax, layers, sgn] = MOVES[b];
            const i = AX[ax];
            for (let k = 0; k < n; k++) {
                for (const s of st) {
                    if (layers.includes(s.p[i])) {
                        s.p = rot(s.p, ax, sgn);
                        s.n = rot(s.n, ax, sgn);
                    }
                }
            }
        }
        return st;
    }

    function apply(st, alg) {
        return applyMoves(st, typeof alg === 'string' ? parse(alg) : alg);
    }

    const ROTS24 = [];
    for (const a of ['', 'x', 'x2', "x'", 'z', "z'"]) for (const b of ['', 'y', 'y2', "y'"]) ROTS24.push(`${a} ${b}`.trim());

    function isCenter(s) { return Math.abs(s.p[0]) + Math.abs(s.p[1]) + Math.abs(s.p[2]) === 1; }

    // Obrót całej kostki, który ustawia centra na swoich miejscach
    function normRotation(st) {
        const centers = st.filter(isCenter);
        for (const r of ROTS24) {
            const c = clone(centers);
            if (r) apply(c, r);
            if (c.every(s => key(s.n) === key(s.hn))) return r;
        }
        return '';
    }

    function normalize(st) {
        const r = normRotation(st);
        if (r) apply(st, r);
        return st;
    }

    // Stan przypadku: taki, który alg rozwiązuje (poprawnie także dla algów z obrotami w środku)
    function caseState(alg) {
        const P = apply(solved(), alg);
        const r = normRotation(P);
        return P.map(s => {
            const t = [{ p: [...s.p], n: [...s.n], hp: [0, 0, 0], hn: [0, 0, 0] }];
            if (r) apply(t, r);
            return { p: [...s.hp], n: [...s.hn], hp: t[0].p, hn: t[0].n };
        });
    }

    // Setup, który z ułożonej kostki (standardowy chwyt) tworzy przypadek alga
    function setupFromAlg(alg) {
        const P = apply(solved(), alg);
        const r = normRotation(P);
        const prefix = r ? movesToString(invertMoves(parse(r))) : '';
        const inv = movesToString(invertMoves(parse(alg)));
        return `${prefix} ${inv}`.trim();
    }

    function setupState(setup) {
        return normalize(apply(solved(), setup));
    }

    const isLL = s => s.hp[1] === 1;
    const atHome = s => key(s.p) === key(s.hp) && key(s.n) === key(s.hn);

    function f2lSolved(st) { return st.every(s => isLL(s) || atHome(s)); }
    function llOriented(st) { return st.every(s => s.hn[1] !== 1 || s.n[1] === 1); }
    function allSolved(st) { return st.every(atHome); }

    const AUFS = ['', 'U', 'U2', "U'"];

    // Czy alg rozwiązuje dany stan (z tolerancją AUF przed i — dla PLL — po)
    // F2L z podanym slotem: po algu muszą być ułożone krzyż, ten slot i sloty ułożone przed algiem
    // (pozostałe — „otwarte”, z elementami tej pary — mogą się zmienić). Dla zwykłych przypadków to to samo co cały F2L.
    const SLOT_XZ = { FR: [1, 1], FL: [-1, 1], BL: [-1, -1], BR: [1, -1] };
    const slotOfPiece = s => { if (s.hp[1] === 1 || s.hp[0] === 0 || s.hp[2] === 0) return null; return Object.keys(SLOT_XZ).find(k => SLOT_XZ[k][0] === s.hp[0] && SLOT_XZ[k][1] === s.hp[2]); };
    function requiredF2L(state, slot) {
        const solvedBefore = new Set(Object.keys(SLOT_XZ).filter(k => k !== slot &&
            state.filter(s => slotOfPiece(s) === k).every(atHome)));
        return s => {
            if (isLL(s)) return false;
            const k = slotOfPiece(s);
            return k === null || k === slot || solvedBefore.has(k);
        };
    }
    function solves(state, alg, kind, slot) {
        if (kind === 'cll') {
            for (const pre of AUFS) for (const post of AUFS) {
                const s = clone(state);
                apply(s, `${pre} ${alg} ${post}`);
                if (cornersSolved(s)) return true;
            }
            return false;
        }
        for (const pre of AUFS) {
            const s = clone(state);
            if (pre) apply(s, pre);
            apply(s, alg);
            normalize(s);
            if (kind === 'pll') {
                for (const post of AUFS) {
                    const s2 = clone(s);
                    if (post) apply(s2, post);
                    if (allSolved(s2)) return true;
                }
            } else if (kind === 'oll') {
                if (f2lSolved(s) && llOriented(s)) return true;
            } else if (slot) {
                const need = requiredF2L(state, slot);
                if (s.every(x => !need(x) || atHome(x))) return true;
            } else if (f2lSolved(s)) {
                return true;
            }
        }
        return false;
    }

    function kindOf(set) {
        if (set === 'pll') return 'pll';
        if (set === 'oll') return 'oll';
        if (set === 'cll') return 'cll';
        return 'f2l';
    }

    // ---------- 2x2 / CLL: liczą się tylko narożniki, kostka może być obrócona ----------
    const isCorner = s => Math.abs(s.p[0]) + Math.abs(s.p[1]) + Math.abs(s.p[2]) === 3;
    // Narożniki ułożone względem siebie (każda ściana w jednym kolorze), dowolny obrót całej kostki
    function cornersSolved(st) {
        const by = {};
        for (const s of st) {
            if (!isCorner(s)) continue;
            const f = key(s.n);
            if (!by[f]) by[f] = key(s.hn);
            else if (by[f] !== key(s.hn)) return false;
        }
        return true;
    }
    const dCornersHome = st => st.every(s => !isCorner(s) || s.hp[1] !== -1 || atHome(s));
    // Obraca całą kostkę tak, żeby warstwa D (narożniki) była na miejscu; null, gdy warstwa jest rozbita
    function normalizeD(st) {
        for (const r of ROTS24) {
            const t = clone(st);
            if (r) apply(t, r);
            if (dCornersHome(t)) return t;
        }
        return null;
    }
    function caseState2(alg) {
        const st = normalizeD(caseState(alg));
        if (!st) throw new Error('alg rozbija pierwszą warstwę');
        return st;
    }

    // Czy alg w ogóle nie psuje tego, co ma zostać (F2L / dla PLL także orientacja)
    function isValidAlg(alg, kind) {
        if (kind === 'cll') return !!normalizeD(apply(solved(), alg));
        const s = normalize(apply(solved(), alg));
        if (!f2lSolved(s)) return false;
        if (kind === 'pll') return llOriented(s);
        return true;
    }

    const SLOT_NAMES = { '1,1': 'FR', '-1,1': 'FL', '1,-1': 'BR', '-1,-1': 'BL' };

    // Które sloty F2L są zaburzone w stanie przypadku
    function disturbedSlots(state) {
        const slots = new Set();
        for (const s of state) {
            if (isLL(s) || atHome(s)) continue;
            if (s.hp[0] !== 0 && s.hp[2] !== 0) slots.add(SLOT_NAMES[`${s.hp[0]},${s.hp[2]}`]);
            else if (s.hp[1] === -1) slots.add('cross');
        }
        return [...slots];
    }

    // Przełożenie alga o 180° (y2): R↔L, F↔B, r↔l, f↔b; M, S, x, z zmieniają kierunek
    function mirrorY2(alg) {
        const MAP = { R: 'L', L: 'R', F: 'B', B: 'F', r: 'l', l: 'r', f: 'b', b: 'f' };
        const FLIP = new Set(['M', 'S', 'x', 'z']);
        return movesToString(parse(alg).map(({ b, n }) => {
            if (MAP[b]) return { b: MAP[b], n };
            if (FLIP.has(b)) return { b, n: (4 - n) % 4 };
            return { b, n };
        }));
    }

    // Odbicie lustrzane lewo-prawo: R↔L, r↔l; wszystkie ruchy odwrócone poza M i x (FR → FL)
    function mirrorLR(alg) {
        const MAP = { R: 'L', L: 'R', r: 'l', l: 'r' };
        const KEEP = new Set(['M', 'x']);
        return movesToString(parse(alg).map(({ b, n }) => ({
            b: MAP[b] || b,
            n: KEEP.has(b) ? n : (4 - n) % 4,
        })));
    }

    // ---------- Rysowanie ----------
    const COLORS = {
        '0,1,0': '#FFD43B', '0,-1,0': '#F1F3F7', '0,0,1': '#FF7A1A',
        '0,0,-1': '#E5383B', '1,0,0': '#3B7BFF', '-1,0,0': '#22B45A',
    };
    const GREY = '#3A3F4D';
    const colorOf = s => COLORS[key(s.hn)];

    // Color neutral: zamiana kolorów zgodna z obrotem całej kostki (24 możliwości, schemat zawsze poprawny)
    function randomColorMap() {
        const r = ROTS24[Math.floor(Math.random() * ROTS24.length)];
        const st = solved();
        if (r) apply(st, r);
        const map = {};
        for (const c of st) {
            if (Math.abs(c.p[0]) + Math.abs(c.p[1]) + Math.abs(c.p[2]) !== 1) continue;   // środki
            map[COLORS[key(c.n)].toLowerCase()] = COLORS[key(c.hn)];
        }
        return map;
    }
    function recolor(svg, map) {
        return svg.replace(/#[0-9a-fA-F]{6}\b/g, h => map[h.toLowerCase()] || h);
    }

    function rect(x, y, w, h, rx, fill) {
        const r = Math.min(rx, Math.min(w, h) / 2);
        return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${r.toFixed(1)}" fill="${fill}"/>`;
    }

    // Widok z góry: PLL (wszystkie kolory) lub OLL (żółte vs szare, na bokach tylko żółte)
    function topSVG(state, mode = 'pll', size = 200) {
        const c = size / 5, o = c, side = c * 0.42, g = c * 0.13, rx = c * 0.18;
        const parts = [], gap = c * 0.1;
        for (const s of state) {
            if (s.p[1] !== 1) continue;
            const [x, , z] = s.p;
            const n = key(s.n);
            let X, Y, w, h;
            if (n === '0,1,0') { X = o + (x + 1) * c; Y = o + (z + 1) * c; w = h = c; }
            else if (n === '0,0,1') { X = o + (x + 1) * c; Y = o + 3 * c + gap; w = c; h = side; }
            else if (n === '0,0,-1') { X = o + (x + 1) * c; Y = o - side - gap; w = c; h = side; }
            else if (n === '1,0,0') { X = o + 3 * c + gap; Y = o + (z + 1) * c; w = side; h = c; }
            else if (n === '-1,0,0') { X = o - side - gap; Y = o + (z + 1) * c; w = side; h = c; }
            else continue;
            let fill;
            if (mode === 'oll') {
                const yellow = key(s.hn) === '0,1,0';
                if (n !== '0,1,0' && !yellow) continue;
                fill = yellow ? COLORS['0,1,0'] : GREY;
            } else {
                fill = colorOf(s);
            }
            parts.push(rect(X + g / 2, Y + g / 2, w - g, h - g, rx, fill));
        }
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" class="cube-svg">${parts.join('')}</svg>`;
    }

    // Widok z góry 2x2: górna ściana i boczne naklejki narożników (pełne kolory, jak na schematach CLL)
    function top2SVG(state, size = 200) {
        const c = size * 0.3, o = size * 0.2, side = c * 0.36, gap = c * 0.08, g = c * 0.1, rx = c * 0.14;
        const parts = [];
        for (const s of state) {
            if (s.p[1] !== 1 || !isCorner(s)) continue;
            const [x, , z] = s.p;
            const i = x > 0 ? 1 : 0, j = z > 0 ? 1 : 0;
            const n = key(s.n);
            let X, Y, w, h;
            if (n === '0,1,0') { X = o + i * c; Y = o + j * c; w = h = c; }
            else if (n === '0,0,1') { X = o + i * c; Y = o + 2 * c + gap; w = c; h = side; }
            else if (n === '0,0,-1') { X = o + i * c; Y = o - side - gap; w = c; h = side; }
            else if (n === '1,0,0') { X = o + 2 * c + gap; Y = o + j * c; w = side; h = c; }
            else if (n === '-1,0,0') { X = o - side - gap; Y = o + j * c; w = side; h = c; }
            else continue;
            parts.push(rect(X + g / 2, Y + g / 2, w - g, h - g, rx, colorOf(s)));
        }
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" class="cube-svg">${parts.join('')}</svg>`;
    }

    const SLOT_VIEW = { FR: 'R', FL: 'L', BR: 'R', BL: 'L' };
    const ELEVATION = 22 * Math.PI / 180;   // kąt patrzenia z góry (izometria to ~35°)

    // Widok 3D F2L: kostka trzymana normalnie (góra, przód i bok); prawe sloty z prawej, lewe z lewej
    function isoSVG(state, slot = 'FR', size = 200) {
        // elementy slotów otwartych (innych niż docelowy, nieułożonych) — szare, jak ostatnia warstwa
        const open = new Set(Object.keys(SLOT_XZ).filter(k => k !== slot && state.some(s => slotOfPiece(s) === k && !atHome(s))));
        const sideName = SLOT_VIEW[slot] || 'R';
        const sx = sideName === 'R' ? 1 : -1;
        const a = Math.SQRT1_2, ce = Math.cos(ELEVATION), se = Math.sin(ELEVATION);
        const height = 3 * ce + 3 * 2 * a * se;
        const map = slotMap(state, slot, size);   // przy mapie slotów kostka mniejsza i przesunięta w prawo/dół
        const sc = (size * (map ? 0.76 : 0.9)) / Math.max(height, 6 * a);
        const pr = ([X, Y, Z]) => sx === 1
            ? [(X - Z) * a * sc, (-Y * ce + (X + Z) * a * se) * sc]
            : [(X + Z) * a * sc, (-Y * ce + (-X + Z) * a * se) * sc];
        const faces = [
            { n: [0, 1, 0], a: [1, 0, 0], b: [0, 0, 1] },
            { n: [0, 0, 1], a: [1, 0, 0], b: [0, 1, 0] },
            { n: [sx, 0, 0], a: [0, 0, 1], b: [0, 1, 0] },
        ];
        const polys = [];
        let minY = Infinity, maxY = -Infinity;
        const hh = 0.5 * 0.86;
        for (const s of state) {
            const f = faces.find(F => key(F.n) === key(s.n));
            if (!f) continue;
            const ctr = s.p.map((v, i) => v + 0.5 * s.n[i]);
            const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sa, sb]) =>
                pr(ctr.map((v, i) => v + hh * (sa * f.a[i] + sb * f.b[i]))));
            pts.forEach(([, y]) => { minY = Math.min(minY, y); maxY = Math.max(maxY, y); });
            polys.push({ pts, fill: isLL(s) || open.has(slotOfPiece(s)) ? GREY : colorOf(s) });
        }
        const dx = size / 2 + (map ? size * 0.09 : 0), dy = (size - (maxY - minY)) / 2 - minY + (map ? size * 0.07 : 0);
        const sw = (size * 0.012).toFixed(2);
        const parts = polys.map(({ pts, fill }) =>
            `<polygon points="${pts.map(([x, y]) => `${(x + dx).toFixed(1)},${(y + dy).toFixed(1)}`).join(' ')}" fill="${fill}" stroke="${fill}" stroke-width="${sw}" stroke-linejoin="round"/>`);
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" class="cube-svg">${parts.join('')}${map}</svg>`;
    }

    // Zestaw niestandardowych przypadków F2L (para w dowolnym slocie / na górze)
    const isPairSet = set => /^f2l_(FR|FL|BR|BL)_niestandardowe$/.test(set || '');

    // Mini mapa slotów (widok z góry, przód na dole): gdzie są narożnik (R) i krawędź (K) pary,
    // rysowana, gdy któryś z nich siedzi w innym slocie niż docelowy
    function slotMap(state, slot, size) {
        const [tx, tz] = SLOT_XZ[slot];
        const pair = state.filter(s => s.hp[0] === tx && s.hp[2] === tz && s.hp[1] !== 1);
        const where = {};
        for (const s of pair) {
            if (s.p[1] === 1) continue;
            const k = Object.keys(SLOT_XZ).find(q => SLOT_XZ[q][0] === s.p[0] && SLOT_XZ[q][1] === s.p[2]);
            if (!k) continue;
            const isCornerPiece = s.hp[1] === -1;
            (where[k] = where[k] || new Set()).add(isCornerPiece ? 'R' : 'K');
        }
        if (!Object.keys(where).some(k => k !== slot)) return '';
        const c = size * 0.14, x0 = size * 0.01, y0 = size * 0.01, fs = (c * 0.55).toFixed(1);
        const cell = { BL: [0, 0], BR: [1, 0], FL: [0, 1], FR: [1, 1] };
        let out = `<g font-family="Arial,sans-serif" font-weight="700" font-size="${fs}" text-anchor="middle">`;
        for (const [k, [i, j]] of Object.entries(cell)) {
            const x = x0 + i * c, y = y0 + j * c, w = where[k] ? [...where[k]].sort().reverse().join('') : '';
            out += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(c - 2).toFixed(1)}" height="${(c - 2).toFixed(1)}" rx="2" fill="${w ? '#F59E0B' : '#E5E7EB'}" stroke="${k === slot ? '#111' : 'none'}" stroke-width="${k === slot ? 1.5 : 0}"/>`;
            if (w) out += `<text x="${(x + (c - 2) / 2).toFixed(1)}" y="${(y + (c - 2) / 2 + c * 0.22).toFixed(1)}" fill="#111">${w}</text>`;
        }
        return out + '</g>';
    }

    function slotOfSet(set) {
        const m = /^f2l_(FR|FL|BR|BL)/.exec(set || '');
        return m ? m[1] : 'FR';
    }

    // Obrazek przypadku; auf = 0..3 obrotów U nałożonych na przypadek
    function caseSVG(caseAlg, set, auf = 0, size = 200) {
        let st;
        const kind = kindOf(set);
        try { st = kind === 'cll' ? caseState2(caseAlg) : caseState(caseAlg); } catch (e) { return `<div class="cube-error">${e.message}</div>`; }
        if (auf) apply(st, AUFS[auf]);
        if (kind === 'cll') return top2SVG(st, size);
        if (kind === 'f2l') return isoSVG(st, slotOfSet(set), size);
        return topSVG(st, kind, size);
    }

    function setupWithAuf(setup, auf) {
        return [setup, AUFS[auf] || ''].filter(Boolean).join(' ');
    }

    return {
        parse, movesToString, invertMoves, apply, solved, clone, normalize,
        caseState, setupFromAlg, setupState, solves, isValidAlg, disturbedSlots,
        mirrorY2, mirrorLR, caseSVG, topSVG, isoSVG, kindOf, slotOfSet, setupWithAuf, AUFS,
        caseState2, cornersSolved, normalizeD, top2SVG, randomColorMap, recolor, isPairSet,
    };
})();

if (typeof module !== 'undefined') module.exports = Cube;
