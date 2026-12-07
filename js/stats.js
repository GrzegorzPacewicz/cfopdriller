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
    const rows = sets.map(set => {
        const cases = all.filter(c => c.set === set);
        const { setStats, details } = analyzeSet(cases);
        const trained = details.filter(d => d.executions > 0).length;
        const execs = details.reduce((s, d) => s + d.executions, 0);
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
    const execs = details.reduce((s, d) => s + d.executions, 0);
    return `<div class="stats-section">
        <h3>${setLabel(set)}</h3>
        <div class="stat-row"><span class="stat-label">Przypadki</span><span class="stat-value">${trained} / ${details.length}</span></div>
        <div class="stat-row"><span class="stat-label">Wykonania</span><span class="stat-value">${execs}</span></div>
        <div class="stat-row"><span class="stat-label">Aktualne tempo</span><span class="stat-value">${setStats.tempo ? setStats.tempo.toFixed(2) + 's' : '-'}</span></div>
        <div class="stat-categories"><div class="stat-label">Kategorie:</div>
            <div class="cat-badges">${badges || '<span class="text-muted">brak danych</span>'}</div></div>
        <div class="cases-table-wrapper">${renderCasesTable(set, details)}</div>
    </div>`;
}

function renderCasesTable(set, details) {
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
