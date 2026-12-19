// Import z Excela: arkusze pll, oll, cll, f2l_FR, f2l_FL, f2l_BR, f2l_BL oraz rozszerzenia f2l_FR_xxx
// Kolumny (wg nagłówka): nazwa | grupa | alg | alt1 | alt2 | ... | setup | uwagi

const SET_RE = /^(pll|oll|cll|f2l_(FR|FL|BR|BL))(_[\w\u00C0-\u017F-]+)?$/i;
const MIRROR_SET = { f2l_FR: 'f2l_BL', f2l_FL: 'f2l_BR' };

function normalizeSetName(sheetName) {
    const m = SET_RE.exec(sheetName.trim());
    if (!m) return null;
    const base = m[1].toLowerCase().startsWith('f2l') ? `f2l_${m[2].toUpperCase()}` : m[1].toLowerCase();
    return base + (m[3] || '');
}

function setLabel(set) {
    if (set === 'pll') return 'PLL';
    if (set === 'oll') return 'OLL';
    if (set === 'cll') return 'CLL';
    const m = /^f2l_(FR|FL|BR|BL)(?:_(.+))?$/.exec(set);
    if (!m) return set;
    return m[2] ? `${m[1]} ${m[2].replace(/_/g, ' ')}` : m[1];
}

function setSortKey(set) {
    const order = ['pll', 'oll', 'cll', 'f2l_FR', 'f2l_FL', 'f2l_BR', 'f2l_BL'];
    const base = set.replace(/^(f2l_(FR|FL|BR|BL)).*$/, '$1');
    return `${String(order.indexOf(base)).padStart(2, '0')}${set === base ? '' : set}`;
}

function sortSets(sets) {
    return [...sets].sort((a, b) => setSortKey(a).localeCompare(setSortKey(b)));
}

function cellText(v) {
    return v === undefined || v === null ? '' : String(v).replace(/\s+/g, ' ').trim();
}

function readSheetRows(sheet) {
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (!rows.length) return [];
    const header = rows[0].map(h => cellText(h).toLowerCase());
    const col = name => header.indexOf(name);
    const altCols = header.map((h, i) => (/^alt\d*$/.test(h) ? i : -1)).filter(i => i >= 0);
    const iName = col('nazwa'), iGroup = col('grupa'), iAlg = col('alg'), iSetup = col('setup'), iNotes = col('uwagi');
    if (iName < 0 || iAlg < 0) throw new Error('brak kolumn "nazwa" i "alg" w nagłówku');
    return rows.slice(1).map(r => ({
        name: cellText(r[iName]),
        group: iGroup >= 0 ? cellText(r[iGroup]) : '',
        alg: cellText(r[iAlg]),
        alts: altCols.map(i => cellText(r[i])).filter(Boolean),
        setup: iSetup >= 0 ? cellText(r[iSetup]) : '',
        notes: iNotes >= 0 ? cellText(r[iNotes]) : '',
    })).filter(r => r.name);
}

// Sprawdza wiersz i buduje rekord przypadku; zwraca {record, warnings}
function buildCase(set, row, order) {
    const warnings = [];
    const kind = Cube.kindOf(set);
    if (!row.alg) return { record: null, warnings: [`${setLabel(set)} ${row.name}: brak alga — pominięty`] };
    let state;
    try {
        Cube.parse(row.alg);
        // Dla F2L ten test nie ma sensu (alg na ułożonej kostce zawsze wyciąga parę) — tam sprawdzany jest slot
        if (kind !== 'f2l' && !Cube.isValidAlg(row.alg, kind)) {
            if (kind === 'cll') return { record: null, warnings: [`${setLabel(set)} ${row.name}: alg rozbija pierwszą warstwę — pominięty`] };
            warnings.push(`${setLabel(set)} ${row.name}: alg psuje F2L — sprawdź zapis`);
        }
        state = kind === 'cll' ? Cube.caseState2(row.alg) : Cube.caseState(row.alg);
    } catch (e) {
        return { record: null, warnings: [`${setLabel(set)} ${row.name}: ${e.message} — pominięty`] };
    }
    const slot = kind === 'f2l' ? Cube.slotOfSet(set) : undefined;
    if (kind === 'f2l' && Cube.isPairSet(set)) {
        if (!Cube.solves(state, row.alg, kind, slot) || !Cube.disturbedSlots(state).includes(slot)) {
            warnings.push(`${setLabel(set)} ${row.name}: alg nie wstawia pary ${slot}`);
        }
    } else if (kind === 'f2l') {
        const slots = Cube.disturbedSlots(state);
        if (slots.length !== 1 || slots[0] !== slot) {
            warnings.push(`${setLabel(set)} ${row.name}: alg rozwiązuje ${slots.join('+') || 'nic'}, a nie ${slot}`);
        }
    }
    const alts = [];
    for (const a of row.alts) {
        try {
            if (Cube.solves(state, a, kind, slot)) alts.push(a);
            else warnings.push(`${setLabel(set)} ${row.name}: alternatywa "${a}" rozwiązuje inny przypadek`);
        } catch (e) {
            warnings.push(`${setLabel(set)} ${row.name}: alternatywa "${a}" — ${e.message}`);
        }
    }
    let setup = row.setup;
    if (setup) {
        try {
            if (!Cube.solves(Cube.setupState(setup), row.alg, kind, slot)) {
                warnings.push(`${setLabel(set)} ${row.name}: setup nie pasuje — użyto odwrotności alga`);
                setup = '';
            }
        } catch (e) {
            warnings.push(`${setLabel(set)} ${row.name}: setup — ${e.message}`);
            setup = '';
        }
    }
    return {
        record: {
            id: caseId(set, row.name),
            set,
            name: row.name,
            group: row.group,
            caseAlg: row.alg,
            alg: row.alg,
            alts,
            setup,
            notes: row.notes,
            order,
            results: [],
            difficult: false,
            derived: false,
            verify: /WERYFIKACJI|POPRAWIONO/i.test(row.notes),
            updatedAt: Date.now(),
        },
        warnings,
    };
}

function isMisorientedEdgeGroup(rec) {
    return /źle zorientowan/i.test(rec.group) || /^5\./.test(rec.name);
}

// Przypadek tylnego slotu przełożony o 180° z przedniego
function mirrorCase(rec, targetSet) {
    const alg = Cube.mirrorY2(rec.alg);
    const verify = isMisorientedEdgeGroup(rec);
    return {
        ...rec,
        id: caseId(targetSet, rec.name),
        set: targetSet,
        caseAlg: alg,
        alg,
        alts: rec.alts.map(a => Cube.mirrorY2(a)),
        setup: rec.setup ? Cube.mirrorY2(rec.setup) : '',
        notes: verify ? 'Przełożony automatycznie z przodu — na tył robisz inaczej, sprawdź alg' : '',
        derived: true,
        verify,
        results: [],
    };
}

async function importWorkbook(workbook, confirmDelete = async () => true) {
    const warnings = [];
    const bySet = {};
    for (const sheetName of workbook.SheetNames) {
        const set = normalizeSetName(sheetName);
        if (!set) continue;
        let rows;
        try {
            rows = readSheetRows(workbook.Sheets[sheetName]);
        } catch (e) {
            warnings.push(`Arkusz ${sheetName}: ${e.message}`);
            continue;
        }
        bySet[set] = [];
        rows.forEach((row, i) => {
            const { record, warnings: w } = buildCase(set, row, i);
            warnings.push(...w);
            if (record) bySet[set].push(record);
        });
    }
    if (!Object.keys(bySet).length) {
        throw new Error('Nie znaleziono arkuszy pll, oll ani f2l_XX');
    }

    // FL uzupełniony odbiciami lustrzanymi FR (tylko przypadki, których nie ma w arkuszu f2l_FL)
    if (bySet.f2l_FR) {
        const fl = bySet.f2l_FL || [];
        const names = new Set(fl.map(r => r.name));
        const generated = [];
        for (const rec of bySet.f2l_FR) {
            const alg = Cube.mirrorLR(rec.alg);
            const state = Cube.caseState(alg);
            if (fl.some(f => Cube.solves(state, f.alg, 'f2l'))) continue;
            let name = rec.name;
            if (names.has(name)) name += ' (L)';
            names.add(name);
            generated.push({
                ...rec,
                id: caseId('f2l_FL', name),
                set: 'f2l_FL',
                name,
                caseAlg: alg,
                alg,
                alts: rec.alts.map(x => Cube.mirrorLR(x)),
                setup: rec.setup ? Cube.mirrorLR(rec.setup) : '',
                notes: ['Wygenerowany jako odbicie lustrzane FR', rec.verify ? rec.notes : ''].filter(Boolean).join('; '),
                derived: true,
                results: [],
            });
        }
        bySet.f2l_FL = [...fl, ...generated]
            .sort((x, y) => x.name.localeCompare(y.name, 'pl', { numeric: true }))
            .map((r, i) => ({ ...r, order: i }));
    }

    // Tylne sloty: przełożone z FR/FL, chyba że arkusz f2l_BL/f2l_BR ma własny alg dla tej nazwy
    for (const [front, back] of Object.entries(MIRROR_SET)) {
        if (!bySet[front]) continue;
        const own = new Map((bySet[back] || []).map(r => [r.name, r]));
        const merged = bySet[front].map((rec, i) => {
            const o = own.get(rec.name);
            if (o) { own.delete(rec.name); return { ...o, order: i }; }
            return { ...mirrorCase(rec, back), order: i };
        });
        let extra = merged.length;
        for (const o of own.values()) merged.push({ ...o, order: extra++ });
        bySet[back] = merged;
    }

    // Dopasowanie do istniejących: przypadek przemianowany w aplikacji jest rozpoznawany po nazwie z arkusza
    const existing = await getAllCases();
    const byImportName = new Map(existing.map(c => [`${c.set}|${c.importName || c.name}`, c]));
    const all = Object.values(bySet).flat().map(rec => {
        const prev = byImportName.get(`${rec.set}|${rec.name}`);
        const out = { ...rec, importName: rec.name };
        if (prev && prev.id !== rec.id) {
            out.id = prev.id;
            out.name = prev.name;
        }
        return out;
    });

    // Synchronizacja: w zestawach obecnych w pliku usuwamy przypadki, których plik już nie ma
    const newIds = new Set(all.map(c => c.id));
    const importedSets = new Set(Object.keys(bySet));
    const stale = existing.filter(c => importedSets.has(c.set) && !newIds.has(c.id));
    let removed = [];
    if (stale.length && await confirmDelete(stale)) {
        await deleteCases(stale.map(c => c.id));
        removed = stale;
    }

    await saveImportedCases(all);
    return {
        counts: Object.fromEntries(sortSets(Object.keys(bySet)).map(s => [s, bySet[s].length])),
        warnings,
        toVerify: all.filter(c => c.verify).length,
        removed,
        kept: stale.length - removed.length,
    };
}

async function importFile(file, confirmDelete) {
    const data = await file.arrayBuffer();
    const workbook = XLSX.read(data, { type: 'array' });
    return importWorkbook(workbook, confirmDelete);
}

// Eksport: te same kolumny co import + statystyki (import je ignoruje)
async function exportToExcel() {
    const all = await getAllCases();
    const sets = sortSets([...new Set(all.map(c => c.set))]);
    const wb = XLSX.utils.book_new();
    for (const set of sets) {
        const cases = all.filter(c => c.set === set && (!c.derived || c.edited))
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        if (!cases.length) continue;
        const maxAlts = Math.max(2, ...cases.map(c => (c.alts || []).length));
        const header = ['nazwa', 'grupa', 'alg', ...Array.from({ length: maxAlts }, (_, i) => `alt${i + 1}`),
            'setup', 'uwagi', 'trudne', 'wykonania', 'ao5', 'ao12', 'najlepszy'];
        const rows = cases.map(c => {
            const r = c.results || [];
            const alts = Array.from({ length: maxAlts }, (_, i) => (c.alts || [])[i] || '');
            const fmt = v => (isNaN(v) ? '' : Math.round(v * 100) / 100);
            return [c.name, c.group, c.alg, ...alts, c.setup, c.notes, c.difficult ? 'tak' : '',
                r.length, fmt(ao5(r)), fmt(ao12(r)), r.length ? Math.min(...r) : ''];
        });
        const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
        XLSX.utils.book_append_sheet(wb, ws, set);
    }
    const d = new Date();
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    XLSX.writeFile(wb, `cfopdriller_${stamp}.xlsx`);
}


// Katalog niestandardowych przypadków F2L (data/f2l-niestandardowe.json, policzony solverem par)
async function loadPairCatalog() {
    const res = await fetch('data/f2l-niestandardowe.json');
    if (!res.ok) throw new Error('nie udało się pobrać katalogu');
    const data = await res.json();
    const existing = await getAllCases();
    const out = [], warnings = [];
    for (const [set, rows] of Object.entries(data)) {
        const own = existing.filter(c => c.set === set && c.group === 'Własne');
        rows.forEach((row, i) => {
            const { record, warnings: w } = buildCase(set, row, i);
            warnings.push(...w);
            if (record) out.push({ ...record, importName: record.name });
        });
        own.forEach((c, j) => out.push({ ...c, order: rows.length + j }));
    }
    await saveImportedCases(out);
    return { count: out.length, warnings };
}
