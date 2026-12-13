// Statystyki i kategorie przypadków (te same zasady co w BLD AlgDriller)
const RARE_DAYS = 14;

function mean(arr) {
    if (!arr || arr.length === 0) return NaN;
    return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function std(arr) {
    if (!arr || arr.length === 0) return NaN;
    const avg = mean(arr);
    return Math.sqrt(mean(arr.map(x => (x - avg) ** 2)));
}

function trimmedAvg(arr, n) {
    if (!arr || arr.length < n) return NaN;
    const sorted = arr.slice(-n).sort((a, b) => a - b);
    return mean(sorted.slice(1, -1));
}

const ao5 = arr => trimmedAvg(arr, 5);
const ao12 = arr => trimmedAvg(arr, 12);

function getCurrentAo(results) {
    if (results.length >= 12) return ao12(results);
    if (results.length >= 5) return ao5(results);
    return NaN;
}

function getTrend(results) {
    if (results.length < 6) return 'none';
    const last3 = mean(results.slice(-3));
    const prev3 = mean(results.slice(-6, -3));
    const diff = (last3 - prev3) / prev3;
    if (diff < -0.1) return 'improving';
    if (diff > 0.1) return 'declining';
    return 'stable';
}

function categorizeCase(results, setStats, lastTrainedAt) {
    const states = [];
    if (results.length < 5) return { speed: null, states: ['new'] };

    const daysSince = lastTrainedAt ? (Date.now() - lastTrainedAt) / 86400000 : 0;
    if (isNaN(ao12(results)) || daysSince > RARE_DAYS) states.push('rare');

    if (results.length >= 10) {
        const last5 = mean(results.slice(-5));
        const prev5 = mean(results.slice(-10, -5));
        if (last5 > prev5 * 1.2) states.push('regressing');
    }

    const { tempo, avgStdDev } = setStats;
    if (avgStdDev > 0 && std(results.slice(-12)) > avgStdDev * 1.5) states.push('unstable');

    const caseAo = getCurrentAo(results);
    let speed = null;
    if (!isNaN(caseAo) && tempo) {
        if (caseAo <= tempo * 0.8) speed = 'fast';
        else if (caseAo >= tempo * 1.2) speed = 'slow';
        else speed = 'average';
    }
    return { speed, states };
}

// Statystyki zestawu + kategorie każdego przypadku
function analyzeSet(cases) {
    const aoValues = [], stdValues = [];
    for (const c of cases) {
        const r = c.results || [];
        const ao = getCurrentAo(r);
        if (!isNaN(ao)) aoValues.push(ao);
        if (r.length >= 5) stdValues.push(std(r.slice(-12)));
    }
    const setStats = {
        tempo: aoValues.length ? mean(aoValues) : null,
        avgStdDev: stdValues.length ? mean(stdValues) : 0,
    };
    const details = cases.map(c => {
        const r = c.results || [];
        const cat = categorizeCase(r, setStats, c.lastTrainedAt);
        return {
            ...c,
            executions: r.length,
            avg: r.length ? mean(r) : null,
            best: r.length ? Math.min(...r) : null,
            ao5v: r.length >= 5 ? ao5(r) : null,
            ao12v: r.length >= 12 ? ao12(r) : null,
            stdDev: r.length >= 2 ? std(r.slice(-12)) : null,
            speed: cat.speed,
            states: cat.states,
            trend: getTrend(r),
        };
    });
    return { setStats, details };
}

function matchesCategory(d, cat) {
    switch (cat) {
        case 'all': return true;
        case 'difficult': return d.difficult;
        case 'rare': return d.states.includes('rare');
        case 'new': return d.states.includes('new');
        case 'unstable': return d.states.includes('unstable');
        case 'regressing': return d.states.includes('regressing');
        case 'fast': case 'average': case 'slow': return d.speed === cat;
        case 'weak': return d.speed === 'slow' || d.difficult || d.states.includes('unstable') || d.states.includes('regressing');
        case 'maintain': return d.speed === 'fast' || d.speed === 'average';
        case 'verify': return !!d.verify;
        default: return false;
    }
}

const CATEGORY_LABELS = {
    weak: 'Słabe', maintain: 'Utrzymanie', new: 'Nowe', fast: 'Szybkie', average: 'Średnie', slow: 'Wolne',
    unstable: 'Niestabilne', regressing: 'Regres', difficult: 'Trudne', rare: 'Rzadkie', verify: 'Do weryfikacji',
};

function saveDailyStats(times) {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const daily = JSON.parse(localStorage.getItem('dailyStats') || '{}');
    if (!daily[today]) daily[today] = { executions: 0, totalTime: 0 };
    for (const t of times) {
        daily[today].executions++;
        daily[today].totalTime += t;
    }
    localStorage.setItem('dailyStats', JSON.stringify(daily));
}

const fmt = v => (v === null || v === undefined || isNaN(v) ? '-' : v.toFixed(2));

function renderDailyStats() {
    const daily = JSON.parse(localStorage.getItem('dailyStats') || '{}');
    const days = Object.keys(daily).sort().reverse().slice(0, 7);
    if (!days.length) return '';
    const rows = days.map(day => {
        const d = daily[day];
        const avg = d.executions ? (d.totalTime / d.executions).toFixed(2) : '-';
        const mins = Math.floor(d.totalTime / 60), secs = Math.floor(d.totalTime % 60);
        return `<tr><td>${day}</td><td>${d.executions}</td><td>${mins}:${String(secs).padStart(2, '0')}</td><td>${avg}s</td></tr>`;
    }).join('');
    return `<div class="daily-stats"><div class="stat-label">Ostatnie 7 dni</div>
        <table class="daily-table"><thead><tr><th>Data</th><th>Wyk.</th><th>Czas</th><th>Avg</th></tr></thead>
        <tbody>${rows}</tbody></table></div>`;
}

async function renderGlobalStats() {
    const all = await getAllCases();
    const sets = sortSets([...new Set(all.map(c => c.set))]);
    const bySet = {};
    for (const set of sets) {
        const cases = all.filter(c => c.set === set);
        bySet[set] = set === 'cll' ? await withScrResults(cases) : cases;
    }
    const rows = sets.map(set => {
        const cases = bySet[set];
        const { setStats, details } = analyzeSet(cases);
        const trained = details.filter(d => d.executions > 0).length;
        const execs = details.reduce((s, d) => s + (d.scr ? d.scr.all : d.executions), 0);
        return `<tr><td>${setLabel(set)}</td><td>${trained}/${cases.length}</td><td>${execs}</td><td>${fmt(setStats.tempo)}</td></tr>`;
    }).join('');
    return `<div class="stats-section">
        <table class="cases-table global-table"><thead><tr><th>Zestaw</th><th>Przyp.</th><th>Wyk.</th><th>Tempo</th></tr></thead>
        <tbody>${rows}</tbody></table>${renderDailyStats()}</div>`;
}

function renderSetStats(set, analysis) {
    const { setStats, details } = analysis;
    const counts = {};
    for (const cat of Object.keys(CATEGORY_LABELS)) counts[cat] = details.filter(d => matchesCategory(d, cat)).length;
    const order = ['weak', 'maintain', 'new', 'fast', 'average', 'slow', 'unstable', 'regressing', 'difficult', 'rare', 'verify'];
    const badges = order.filter(c => counts[c] > 0)
        .map(c => `<span class="cat-badge cat-${c}" data-filter-cat="${c}">${CATEGORY_LABELS[c]}: ${counts[c]}</span>`).join(' ');
    const trained = details.filter(d => d.executions > 0).length;
    const execs = details.reduce((s, d) => s + (d.scr ? d.scr.all : d.executions), 0);
    return `<div class="stats-section">
        <h3>${setLabel(set)}</h3>
        <div class="stat-row"><span class="stat-label">Przypadki</span><span class="stat-value">${trained} / ${details.length}</span></div>
        <div class="stat-row"><span class="stat-label">${set === 'cll' ? 'Ułożenia w scramblerze' : 'Wykonania'}</span><span class="stat-value">${execs}</span></div>
        ${set === 'cll' ? renderCllStageRow(details) : ''}
        <div class="stat-row"><span class="stat-label">Aktualne tempo</span><span class="stat-value">${setStats.tempo ? setStats.tempo.toFixed(2) + 's' : '-'}</span></div>
        <div class="stat-categories"><div class="stat-label">Kategorie:</div>
            <div class="cat-badges">${badges || '<span class="text-muted">brak danych</span>'}</div></div>
        <div class="cases-table-wrapper">${renderCasesTable(set, details)}</div>
    </div>`;
}

function renderCllStageRow(details) {
    const n = st => details.filter(d => stageOf(d) === st).length;
    const ready = details.filter(readyToMaster).length;
    return `<div class="stat-row"><span class="stat-label">Etap</span><span class="stat-value">` +
        `<span class="stage-dot st-new"></span>${n('new')} · <span class="stage-dot st-learning"></span>${n('learning')} · <span class="stage-dot st-mastered"></span>${n('mastered')}</span></div>` +
        (ready ? `<div class="stat-row"><span class="stat-label">Gotowe do „Opanowany” ⬆</span><span class="stat-value">${ready}</span></div>` : '') +
        `<div class="stats-note">Czasy z ułożeń w scramblerze (CLL, wszystkie sesje), bez pomyłek i DNF. „Ses.” — ułożenia w bieżącej sesji, „Pom.” — odsetek pomyłek. ⬆ — 5 ostatnich ułożeń bez pomyłki, przypadek nie jest wolny: możesz oznaczyć jako opanowany.</div>`;
}

function renderCllTable(details) {
    const speedLabels = { fast: 'S', average: 'Ś', slow: 'W' };
    const stateLabels = { unstable: 'N', new: '?', regressing: 'R', rare: 'Rz' };
    const rows = details.map(d => {
        const cat = (d.speed ? speedLabels[d.speed] : '') + d.states.map(s => stateLabels[s] || '').join('');
        const classes = [d.speed ? `cat-${d.speed}` : '', ...d.states.map(s => `cat-${s}`)].filter(Boolean).join(' ');
        const mr = d.scr.missRate;
        return `<tr class="case-row ${classes}" data-id="${escapeAttr(d.id)}">
            <td class="case-thumb">${caseThumb(d, 44)}</td>
            <td class="case-name"><span class="stage-dot st-${stageOf(d)}" title="${STAGE_LABELS[stageOf(d)]}"></span>${escapeHtml(d.name)}${readyToMaster(d) ? ' <span class="ready-up" title="Gotowy do „Opanowany”">⬆</span>' : ''}</td>
            <td data-v="${d.scr.all}">${d.scr.all}</td>
            <td data-v="${d.scr.session}">${d.scr.session}</td>
            <td data-v="${d.ao5v ?? ''}">${fmt(d.ao5v)}</td>
            <td data-v="${d.best ?? ''}">${fmt(d.best)}</td>
            <td data-v="${mr ?? ''}" class="${mr ? 'miss-rate' : ''}">${mr === null ? '-' : Math.round(mr * 100) + '%'}</td>
            <td>${cat}</td>
        </tr>`;
    }).join('');
    return `<table class="cases-table cll-table" data-set="cll"><thead><tr>
        <th></th><th data-sort="name">Przyp.</th><th data-sort="num">Ułoż.</th><th data-sort="num">Ses.</th><th data-sort="num">ao5</th>
        <th data-sort="num">Best</th><th data-sort="num">Pom.</th><th>Kat.</th>
        </tr></thead><tbody>${rows}</tbody></table>`;
}

function renderCasesTable(set, details) {
    if (set === 'cll') return renderCllTable(details);
    const trendIcons = { improving: '↑', declining: '↓', stable: '→', none: '' };
    const speedLabels = { fast: 'S', average: 'Ś', slow: 'W' };
    const stateLabels = { unstable: 'N', new: '?', regressing: 'R', rare: 'Rz' };
    const rows = details.map(d => {
        const cat = (d.speed ? speedLabels[d.speed] : '') + d.states.map(s => stateLabels[s] || '').join('');
        const classes = [d.speed ? `cat-${d.speed}` : '', ...d.states.map(s => `cat-${s}`),
            d.difficult ? 'cat-difficult' : '', d.verify ? 'cat-verify' : ''].filter(Boolean).join(' ');
        return `<tr class="case-row ${classes}" data-id="${escapeAttr(d.id)}">
            <td class="case-thumb">${caseThumb(d, 44)}</td>
            <td class="case-name">${escapeHtml(d.name)}${d.difficult ? '!' : ''}${d.verify ? ' ⚠' : ''}</td>
            <td data-v="${d.executions}">${d.executions}</td>
            <td data-v="${d.ao5v ?? ''}">${fmt(d.ao5v)}</td>
            <td data-v="${d.ao12v ?? ''}">${fmt(d.ao12v)}</td>
            <td data-v="${d.best ?? ''}">${fmt(d.best)}</td>
            <td>${cat}</td>
            <td class="case-trend trend-${d.trend}">${trendIcons[d.trend]}</td>
        </tr>`;
    }).join('');
    return `<table class="cases-table" data-set="${set}"><thead><tr>
        <th></th><th data-sort="name">Przyp.</th><th data-sort="num">Wyk.</th><th data-sort="num">ao5</th>
        <th data-sort="num">ao12</th><th data-sort="num">Best</th><th>Kat.</th><th>Tr.</th>
        </tr></thead><tbody>${rows}</tbody></table>`;
}

// ---------- CLL: wyniki ze scramblera (wariant c2) ----------
// Statystyki przypadków CLL liczone z ułożeń w scramblerze (wszystkie sesje).
// Do czasów nie wchodzą pomyłki ani DNF; +2 doliczane. Stare wyniki z treningu w drillerze są pomijane.
const MISS_CLEAR = 5;   // pomyłka znika z listy po 5 poprawnych ułożeniach z rzędu
const scrEff = x => (x.penalty === 'dnf' ? Infinity : x.time + (x.penalty === 2 ? 2 : 0));

async function withScrResults(cases) {
    const solves = (await getSolves('c2')).filter(x => x.cll);
    const sess = Number(localStorage.getItem('scrSession:c2'));
    const byId = new Map(cases.map(c => [c.id, c])), byName = new Map(cases.map(c => [c.name, c]));
    const acc = new Map();
    for (const x of solves) {
        const c = (x.cll.id && byId.get(x.cll.id)) || byName.get(x.cll.name);
        if (!c) continue;
        const a = acc.get(c.id) || { results: [], all: 0, session: 0, misses: 0, last: 0, marks: [], streak: null };
        a.all++;
        if (x.sessionId === sess) a.session++;
        a.last = x.date;
        if (x.miss) { a.misses++; a.streak = 0; }
        else if (a.streak !== null && x.penalty !== 'dnf') { a.streak++; if (a.streak >= MISS_CLEAR) a.streak = null; }
        a.marks.push(!!x.miss);
        const t = scrEff(x);
        if (!x.miss && Number.isFinite(t)) a.results.push(t);
        acc.set(c.id, a);
    }
    return cases.map(c => {
        const a = acc.get(c.id);
        const last5 = a ? a.marks.slice(-5) : [];
        return {
            ...c,
            results: a ? a.results : [],
            lastTrainedAt: a ? a.last : undefined,
            scr: {
                all: a ? a.all : 0, session: a ? a.session : 0, misses: a ? a.misses : 0,
                missRate: a && a.all ? a.misses / a.all : null,
                missStreak: a ? a.streak : null,               // null = nie ma na liście pomyłek
                clean5: last5.length === 5 && last5.every(m => !m),
            },
        };
    });
}

// Przypadki zestawu do statystyk i wyboru; CLL z wynikami ze scramblera
async function loadCasesFor(set) {
    const cases = await getCasesBySet(set);
    return set === 'cll' ? withScrResults(cases) : cases;
}

const STAGE_LABELS = { new: 'Nowy', learning: 'Uczę się', mastered: 'Opanowany' };
const stageOf = c => (STAGE_LABELS[c.stage] ? c.stage : 'new');
// Podpowiedź „gotowy do Opanowany”: 5 ostatnich ułożeń bez pomyłki i przypadek nie jest wolny
const readyToMaster = d => stageOf(d) === 'learning' && d.scr && d.scr.clean5 && d.speed !== 'slow';
