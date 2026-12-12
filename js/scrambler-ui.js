// Ekran Scramblera (Cross / F2L): scramble (poprzedni/następny), timer (przytrzymaj i puść), opcjonalna inspekcja, statystyki
const Scr = (() => {
    let state = 'idle';          // idle | inspecting | holding | timing
    let holdFrom = 'idle';       // stan, do którego wraca nieudane przytrzymanie
    let current = null;          // {scramble, facelets, variant}
    let scrHistory = [];            // scramble'y bieżącego wariantu (poprzedni/następny)
    let pos = -1;                // indeks `current` w `history`
    let next = null;             // scramble przygotowany z wyprzedzeniem
    let startTime = 0;
    let inspectStart = 0;
    let tick = null;
    let holdTimeout = null;
    let holdReady = false;
    let lastTouchAt = 0;
    let sessionId = null;
    let lastSolveId = null;
    let lastSolveCll = false;      // ostatnie ułożenie (pasek OK / +2 / DNF)
    let rowSolveId = null;       // ułożenie wybrane z listy        // bieżąca sesja wariantu

    const el = id => document.getElementById(id);
    const variant = () => (Scrambler.VARIANTS[localStorage.getItem('scrVariant')] ? localStorage.getItem('scrVariant') : 'cross');
    const mode = () => Scrambler.VARIANTS[variant()].mode;
    const lenKind = () => ({ xcross: 'xcross', layer: 'layer' }[Scrambler.VARIANTS[variant()].hint] || 'cross');
    const hasLen = () => mode() === 'cross' || variant() === 'l2';
    const want = () => (hasLen() ? Number(localStorage.getItem(`scrLen:${lenKind()}`) || 0) : 0);
    const hasSolution = () => mode() === 'cross' || variant() === 'l2';
    // CLL 2x2: przypadki z zestawu „cll” (wybrane grupy albo wybór z drillera)
    const cllGroups = () => { try { return JSON.parse(localStorage.getItem('scrCllGroups') || '[]'); } catch (e) { return []; } };
    let cllAll = [];
    // Pomyłki CLL: nazwy przypadków do powtórki (localStorage scrCllMiss)
    const missList = () => { try { return JSON.parse(localStorage.getItem('scrCllMiss') || '[]'); } catch (e) { return []; } };
    function setMiss(name, on) {
        const l = missList().filter(n => n !== name);
        if (on) l.push(name);
        localStorage.setItem('scrCllMiss', JSON.stringify(l));
    }
    async function loadCll() {
        cllAll = await getCasesBySet('cll');
        const g = cllGroups();
        let list = cllAll;
        if (g.includes('__driller')) {
            let sel = [];
            try { sel = JSON.parse(localStorage.getItem('selection:cll') || '[]'); } catch (e) { /* */ }
            list = cllAll.filter(c => sel.includes(c.id));
        } else if (g.includes('__miss')) {
            const m = missList();
            list = cllAll.filter(c => m.includes(c.name));
            if (!list.length) list = cllAll;   // brak pomyłek — wszystkie
        } else if (g.length) list = cllAll.filter(c => g.includes(c.group));
        // Częściej wolne przypadki: średnia z 5 ostatnich ułożeń przypadku vs średnia wszystkich przypadków
        cllSlow = [];
        const weights = {};
        if (weightedOn()) {
            const solves = (await getSolves('c2')).filter(x => x.cll);
            const by = {};
            for (const x of solves) { const t = effTime(x); if (Number.isFinite(t)) (by[x.cll.name] = by[x.cll.name] || []).push(t); }
            const avg = {};
            for (const n in by) { const l = by[n].slice(-5); if (l.length >= 2) avg[n] = l.reduce((a, b) => a + b, 0) / l.length; }
            const vals = Object.values(avg);
            const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
            for (const c of list) {
                if (!(c.name in avg)) { weights[c.name] = 2; continue; }
                const over = mean ? avg[c.name] / mean - 1 : 0;
                weights[c.name] = over >= 0.3 ? 4 : over >= 0.2 ? 3 : over >= 0.1 ? 2 : 1;
                if (over >= 0.1) cllSlow.push({ name: c.name, over });
            }
            cllSlow.sort((a, b) => b.over - a.over);
        }
        Scrambler.setCllCases(list.map(c => ({ name: c.name, group: c.group, alg: c.caseAlg, w: weights[c.name] || 1 })));
    }
    let cllSlow = [];
    const weightedOn = () => localStorage.getItem('scrCllWeighted') !== 'off';
    const solBefore = () => localStorage.getItem('scrSolWhen') !== 'after';
    const shortOn = () => mode() === 'cross' && localStorage.getItem('scrShort') !== 'off';
    const inspectionOn = () => localStorage.getItem('scrInspection') === 'on';
    const netOn = () => localStorage.getItem('scrNet') === 'on';

    function busy() {
        return state !== 'idle';
    }

    function show() {
        renderControls();
        showScreen('scrambler-screen');
        el('scr-scramble').textContent = 'Generuję…';
        scrHistory = [];
        pos = -1;
        setTimeout(async () => { await loadCll(); renderControls(); newScramble(); await resolveSession(variant()); renderStats(); }, 30);
    }

    function prefetch() {
        setTimeout(() => {
            try { next = Scrambler.generate(variant(), want(), shortOn()); } catch (e) { next = null; }
        }, 50);
    }

    // Następny: wraca do przodu w historii albo generuje nowy
    function newScramble() {
        if (pos < scrHistory.length - 1) { pos++; showCurrent(); return; }
        try {
            current = next && next.variant === variant() && next.want === want() && !!next.short === shortOn() ? next : Scrambler.generate(variant(), want(), shortOn());
        } catch (e) {
            el('scr-scramble').textContent = `Błąd: ${e.message}`;
            return;
        }
        next = null;
        scrHistory.push(current);
        if (scrHistory.length > 50) scrHistory.shift();
        pos = scrHistory.length - 1;
        showCurrent();
        prefetch();
    }

    function prevScramble() {
        if (pos <= 0) return;
        pos--;
        showCurrent();
    }

    function showCurrent() {
        current = scrHistory[pos];
        el('scr-scramble').textContent = current.scramble;
        el('scr-solution').innerHTML = solBefore() && hasSolution() ? solutionHTML(current) : '';
        const stopAfter = Scrambler.VARIANTS[current.variant].stopAfter;
        el('scr-hint').textContent = (current.short ? `Od ułożonego ${current.from === 'f2l' ? 'F2L' : 'krzyża'}` : '') +
            (stopAfter === 'całej kostce' ? '' : `${current.short ? ' · ' : ''}stop po ${stopAfter}`);
        el('btn-scr-prev').disabled = pos <= 0;
        el('scr-net').innerHTML = current.facelets ? Scrambler.netSVG(current.facelets, 300) : '';
        setTimerText('0.00');
    }

    // Optymalne rozwiązanie krzyża / XCrossa
    function solutionHTML(scr, prefix = '') {
        const h = scr && scr.hint;
        if (!h) return '';
        if (h.kind === 'cll') return `${prefix}<strong>CLL ${escapeHtml(h.name)}:</strong> ${escapeHtml(h.moves.join(' '))}`;
        const name = h.kind === 'xcross' ? `XCross ${h.slot}` : h.kind === 'layer' ? 'Warstwa' : 'Krzyż';
        return `${prefix}<strong>${name} (${h.moves.length}):</strong> ${h.moves.join(' ')}`;
    }

    function restartScrambles() {
        next = null;
        scrHistory = [];
        pos = -1;
        newScramble();
        el('scr-delta').textContent = '';
    }

    function renderControls() {
        const V = Scrambler.VARIANTS;
        const SUB = { cross: 'Pełny scramble — układasz krzyż', f2l: 'Krzyż ułożony', '2x2': 'Kostka 2x2' };
        const row = m => `<div class="scr-sheet-sub">${SUB[m]}</div><div class="segmented">` + Object.keys(V).filter(k => V[k].mode === m)
            .map(k => `<button type="button" data-variant="${k}" class="${k === variant() ? 'active' : ''}">${m === 'f2l' && k === 'cross' ? 'F2L' : V[k].short}</button>`).join('') + '</div>';
        el('scr-variant').innerHTML = row('cross') + row('f2l') + row('2x2');
        const cross = mode() === 'cross';
        const is2 = mode() === '2x2';
        // CLL: grupy przypadków
        const groups = [...new Set(cllAll.map(c => c.group).filter(Boolean))];
        const g = cllGroups();
        el('scr-cll').classList.toggle('hidden', variant() !== 'c2');
        el('scr-cll-groups').innerHTML = cllAll.length
            ? `<button type="button" class="chip ${g.length === 0 ? 'on' : ''}" data-cllg="">Wszystkie</button>` +
              groups.map(x => `<button type="button" class="chip ${g.includes(x) ? 'on' : ''}" data-cllg="${escapeHtml(x)}">${escapeHtml(x)}</button>`).join('') +
              `<button type="button" class="chip ${g.includes('__driller') ? 'on' : ''}" data-cllg="__driller">Z drillera</button>` +
              `<button type="button" class="chip chip-miss ${g.includes('__miss') ? 'on' : ''}" data-cllg="__miss">✗ Pomyłki (${missList().length})</button>` +
              (g.includes('__miss') ? `<div class="scr-sheet-note">${missList().length ? `Do powtórki: ${missList().map(escapeHtml).join(', ')}. Przypadek znika z listy po ułożeniu bez pomyłki.` : 'Brak pomyłek — losowane są wszystkie przypadki.'}</div>` : '')
            : '<span class="scr-sheet-note">Brak przypadków CLL — zaimportuj arkusz „cll” (Import w menu).</span>';
        el('scr-cll-weighted').setAttribute('aria-checked', String(weightedOn()));
        el('scr-cll-slow').textContent = !weightedOn() ? '' : cllSlow.length
            ? `Najwolniejsze: ${cllSlow.slice(0, 5).map(x => `${x.name} +${Math.round(x.over * 100)}%`).join(', ')}`
            : 'Na razie brak przypadków wolniejszych o ponad 10% od średniej.';
        const lens = Scrambler.LENGTHS[lenKind()];
        el('scr-len').classList.toggle('hidden', !hasLen());
        el('scr-len-label').textContent = { xcross: 'Długość XCrossa', layer: 'Długość warstwy' }[lenKind()] || 'Długość krzyża';
        el('scr-len-opts').innerHTML = [0, ...lens].map((n, i) =>
            `<button type="button" data-len="${n}" class="${n === want() ? 'active' : ''}">${n === 0 ? 'Losowa' : i === 1 ? `≤${n}` : n}</button>`).join('');
        el('scr-kind').classList.toggle('hidden', !cross);
        document.querySelectorAll('#scr-kind-opts [data-short]').forEach(b => b.classList.toggle('active', (b.dataset.short === 'on') === shortOn()));
        const fromF2L = variant() === 'xc' || variant() === 'cf';
        el('scr-kind-note').textContent = shortOn() ? `Krótki: zaczynasz od ułożonego ${fromF2L ? 'F2L' : 'krzyża'}` : 'Pełny: zaczynasz od ułożonej kostki';
        el('scr-solwhen').classList.toggle('hidden', !hasSolution());
        el('btn-scr-net').classList.toggle('hidden', is2);
        el('scr-solwhen').setAttribute('aria-checked', String(solBefore()));
        el('scr-inspection').setAttribute('aria-checked', String(inspectionOn()));
        el('btn-scr-net').setAttribute('aria-checked', String(netOn()));
        el('scr-net').classList.toggle('hidden', !netOn() || is2);
        // pasek u góry: co jest ustawione
        const parts = [is2 ? `2x2 ${V[variant()].short}` : cross ? V[variant()].short : (variant() === 'cross' ? 'F2L' : V[variant()].short)];
        if (mode() === 'f2l') parts.push('krzyż ułożony');
        if (variant() === 'c2') parts.push(g.includes('__driller') ? 'z drillera' : g.includes('__miss') ? 'pomyłki' : g.length ? g.join(', ') : 'wszystkie');
        if (variant() === 'l2') { const w = want(); parts.push(w === 0 ? 'losowa' : w === lens[0] ? `≤${w}` : `${w} ruchów`); }
        if (cross) {
            parts.push(shortOn() ? 'krótki' : 'pełny');
            const w = want();
            parts.push(w === 0 ? 'losowa' : w === lens[0] ? `≤${w}` : `${w} ruchów`);
        }
        el('scr-pill-text').innerHTML = `<b>${parts[0]}</b>` + parts.slice(1).map(x => ` · ${x}`).join('');
    }

    function openSheet() { if (!busy()) el('scr-sheet').classList.add('active'); }
    function closeSheet() { el('scr-sheet').classList.remove('active'); }


    function setTimerText(t, cls = '') {
        const timer = el('scr-timer');
        timer.textContent = t;
        timer.className = `scr-timer ${cls}`.trim();
    }

    function setFocus(on) {
        el('scrambler-screen').classList.toggle('focus', on);
    }

    // ---------- Timer ----------
    function startInspection() {
        state = 'inspecting';
        inspectStart = performance.now();
        setFocus(true);
        clearInterval(tick);
        const upd = () => {
            const t = (performance.now() - inspectStart) / 1000;
            if (state !== 'inspecting' && state !== 'holding') return;
            if (state === 'holding') return;
            if (t < 15) setTimerText(String(Math.ceil(15 - t)), 'inspect');
            else if (t < 17) setTimerText('+2', 'inspect over');
            else setTimerText('DNF', 'inspect over');
        };
        upd();
        tick = setInterval(upd, 100);
    }

    function startTiming() {
        clearInterval(tick);
        state = 'timing';
        startTime = performance.now();
        setFocus(true);
        tick = setInterval(() => setTimerText(((performance.now() - startTime) / 1000).toFixed(1), 'running'), 100);
    }

    async function stopTiming() {
        const time = Math.round((performance.now() - startTime) / 10) / 100;
        clearInterval(tick);
        state = 'idle';
        setFocus(false);
        setTimerText(time.toFixed(2), 'done');
        if (time >= 0.2) {
            if (dayKey((await getSession(sessionId))?.lastUsed || 0) !== dayKey(Date.now())) await resolveSession(current.variant);
            const prevSolve = (await sessionSolves()).pop();
            const prev = prevSolve ? effTime(prevSolve) : undefined;
            const cll = current.hint && current.hint.kind === 'cll' ? { name: current.hint.name, group: current.hint.group, alg: current.hint.moves.join(' ') } : null;
            lastSolveId = await addSolve({ variant: current.variant, time, scramble: current.scramble, date: Date.now(), sessionId,
                ...(current.hint && !cll ? { opt: current.hint.moves.length } : {}), ...(cll ? { cll, miss: false } : {}) });
            lastSolveCll = !!cll;
            if (cll && missList().includes(cll.name)) setMiss(cll.name, false);
            if (cll) { await loadCll(); next = null; }
            const sess = await getSession(sessionId);
            if (sess) await putSession({ ...sess, lastUsed: Date.now() });
            saveDailyStats([time]);
            renderStats();
            const d = prev === undefined || prev === Infinity ? null : time - prev;
            showPenaltyBar();
            el('scr-delta').textContent = d === null ? '' : `(${d > 0 ? '+' : ''}${d.toFixed(2)})`;
            el('scr-delta').className = `scr-delta ${d === null ? '' : d <= 0 ? 'faster' : 'slower'}`;
        }
        const shown = time.toFixed(2);
        const solved = current;
        newScramble();
        setTimerText(shown, 'done');
        if (solved && solved.hint && solved.hint.kind !== 'cll' && !solBefore()) el('scr-solution').innerHTML = solutionHTML(solved, 'Poprzedni · ');
    }

    function cancel() {
        clearInterval(tick);
        clearHold();
        state = 'idle';
        setFocus(false);
        setTimerText('0.00');
    }

    function clearHold() {
        if (holdTimeout) clearTimeout(holdTimeout);
        holdTimeout = null;
        holdReady = false;
        el('scr-timer').classList.remove('holding', 'ready');
    }

    function press() {
        el('scr-session-menu').classList.add('hidden');
        if (!current) return;
        if (state === 'timing') { stopTiming(); return; }
        if (state !== 'idle' && state !== 'inspecting') return;
        if (state === 'idle' && inspectionOn()) { holdFrom = 'start-inspection'; state = 'holding'; return; }
        holdFrom = state;
        state = 'holding';
        if (holdFrom === 'idle') hidePenaltyBar();
        if (holdFrom === 'idle') setTimerText('0.00');
        el('scr-timer').classList.add('holding');
        holdTimeout = setTimeout(() => {
            holdTimeout = null;
            holdReady = true;
            el('scr-timer').classList.replace('holding', 'ready');
            if (holdFrom === 'inspecting') el('scr-timer').textContent = '0.00';
        }, HOLD_MS);
    }

    function release() {
        if (state !== 'holding') return;
        if (holdFrom === 'start-inspection') { startInspection(); return; }
        const ready = holdReady;
        clearHold();
        if (ready) startTiming();
        else {
            state = holdFrom;
            if (state === 'idle') setTimerText('0.00');
        }
    }

    // ---------- Sesje ----------
    const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
    function dayName(ts) {
        const d = new Date(ts), now = new Date();
        const base = `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`;
        return d.getFullYear() === now.getFullYear() ? base : `${base}.${d.getFullYear()}`;
    }

    // Stare ułożenia bez sesji trafiają do sesji dziennych
    async function migrate(v) {
        const solves = (await getSolves(v)).filter(s => !s.sessionId);
        if (!solves.length) return;
        const byDay = new Map();
        solves.forEach(s => {
            const k = dayKey(s.date);
            if (!byDay.has(k)) byDay.set(k, []);
            byDay.get(k).push(s);
        });
        const existing = await getSessions(v);
        for (const list of byDay.values()) {
            const first = list[0].date;
            let sess = existing.find(x => x.auto && dayKey(x.created) === dayKey(first));
            const id = sess ? sess.id : await addSession({ variant: v, name: dayName(first), created: first, lastUsed: list[list.length - 1].date, auto: true });
            for (const s of list) await putSolve({ ...s, sessionId: id });
        }
    }

    // Bieżąca sesja; nowego dnia automatycznie zaczyna się nowa (chyba że wybrano sesję dziś)
    async function resolveSession(v) {
        await migrate(v);
        const sessions = await getSessions(v);
        const today = dayKey(Date.now());
        let sess = sessions.find(x => x.id === Number(localStorage.getItem(`scrSession:${v}`)));
        if (!sess || dayKey(sess.lastUsed || sess.created) !== today) {
            sess = sessions.find(x => x.auto && dayKey(x.created) === today);
            if (!sess) {
                const id = await addSession({ variant: v, name: dayName(Date.now()), created: Date.now(), lastUsed: Date.now(), auto: true });
                sess = await getSession(id);
            }
        }
        await setSession(sess.id);
    }

    async function setSession(id) {
        sessionId = id;
        localStorage.setItem(`scrSession:${variant()}`, String(id));
        const s = await getSession(id);
        if (s) await putSession({ ...s, lastUsed: Date.now() });
        await renderSessionSelect();
    }

    async function renderSessionSelect() {
        const sessions = (await getSessions(variant())).reverse();
        const solves = await getSolves(variant());
        const count = id => solves.filter(s => s.sessionId === id).length;
        el('scr-session').innerHTML = sessions.map(s =>
            `<option value="${s.id}" ${s.id === sessionId ? 'selected' : ''}>${escapeHtml(s.name)} (${count(s.id)})</option>`).join('');
    }

    const sessionVariantKey = () => variant();

    async function sessionSolves() {
        return (await getSolves(variant())).filter(s => s.sessionId === sessionId);
    }

    async function newSession() {
        const name = prompt('Nazwa nowej sesji:', `${dayName(Date.now())} (${new Date().getHours()}:${String(new Date().getMinutes()).padStart(2, '0')})`);
        if (name === null) return;
        const id = await addSession({ variant: variant(), name: name.trim() || dayName(Date.now()), created: Date.now(), lastUsed: Date.now(), auto: false });
        await setSession(id);
        el('scr-delta').textContent = '';
        renderStats();
    }

    async function renameSession() {
        const s = await getSession(sessionId);
        const name = prompt('Nowa nazwa sesji:', s.name);
        if (!name || !name.trim()) return;
        await putSession({ ...s, name: name.trim(), auto: false });
        renderSessionSelect();
    }

    async function removeSession() {
        const s = await getSession(sessionId);
        const solves = await sessionSolves();
        if (!confirm(`Usunąć sesję „${s.name}”${solves.length ? ` razem z ${solves.length} czasami` : ''}?`)) return;
        await deleteSessionWithSolves(s.id, solves.map(x => x.id));
        localStorage.removeItem(`scrSession:${variant()}`);
        const left = await getSessions(variant());
        if (left.length) await setSession(left[left.length - 1].id);
        else await resolveSession(variant());
        renderStats();
    }

    async function openMerge() {
        const sessions = (await getSessions(variant())).reverse();
        if (sessions.length < 2) { alert('Do scalenia potrzebne są co najmniej dwie sesje.'); return; }
        const solves = await getSolves(variant());
        const count = id => solves.filter(s => s.sessionId === id).length;
        el('merge-list').innerHTML = sessions.map(s => `
            <label class="checkbox-row"><input type="checkbox" value="${s.id}" ${s.id === sessionId ? 'checked' : ''}/>
                ${escapeHtml(s.name)} <span class="text-muted">(${count(s.id)})</span></label>`).join('');
        el('merge-name').value = '';
        el('merge-warning').classList.add('hidden');
        el('merge-modal').classList.add('active');
    }

    async function doMerge() {
        const ids = [...el('merge-list').querySelectorAll('input:checked')].map(i => Number(i.value));
        const warn = msg => { el('merge-warning').textContent = msg; el('merge-warning').classList.remove('hidden'); };
        if (ids.length < 2) { warn('Zaznacz co najmniej dwie sesje.'); return; }
        const sessions = (await getSessions(variant())).filter(s => ids.includes(s.id));
        const target = sessions[0];   // najstarsza
        const name = el('merge-name').value.trim() || `${sessions[0].name} – ${sessions[sessions.length - 1].name}`;
        await mergeSessions(target.id, name, sessions.slice(1).map(s => s.id), await getSolves(variant()));
        el('merge-modal').classList.remove('active');
        await setSession(target.id);
        renderStats();
    }

    // ---------- Kary (+2 / DNF) ----------
    function showPenaltyBar(pen = 0, miss = false) {
        el('scr-penalty').classList.remove('hidden');
        el('scr-penalty').querySelectorAll('[data-pen]').forEach(b => b.classList.toggle('active', String(pen) === b.dataset.pen));
        el('scr-miss').classList.toggle('hidden', !lastSolveCll);
        el('scr-miss').classList.toggle('active', !!miss);
    }

    async function toggleMiss(id) {
        const x = (await getSolves(sessionVariantKey())).find(z => z.id === id);
        if (!x || !x.cll) return null;
        const miss = !x.miss;
        await putSolve({ ...x, miss });
        setMiss(x.cll.name, miss);
        if (cllGroups().includes('__miss')) await loadCll();
        renderControls();
        await renderStats();
        return miss;
    }

    function hidePenaltyBar() {
        el('scr-penalty').classList.add('hidden');
    }

    async function setPenalty(id, pen) {
        const x = (await getSolves(sessionVariantKey())).find(z => z.id === id);
        if (!x) return;
        await putSolve({ ...x, penalty: pen === '0' ? 0 : pen === '2' ? 2 : 'dnf' });
        await renderStats();
    }

    async function openRowMenu(id) {
        const x = (await getSolves(sessionVariantKey())).find(z => z.id === id);
        if (!x) return;
        rowSolveId = id;
        el('scr-row-title').textContent = fmtSolve(x) + (x.miss ? ' · pomyłka' : '');
        el('scr-row-scramble').textContent = (x.cll ? 'Scramble: ' : '') + x.scramble;
        el('scr-row-case').innerHTML = x.cll
            ? `${Cube.caseSVG(x.cll.alg, 'cll', 0, 120)}<div><div class="scr-row-cname">${escapeHtml(x.cll.name)}</div><div class="scr-row-calg">${escapeHtml(x.cll.alg)}</div></div>`
            : '';
        el('scr-row-case').classList.toggle('hidden', !x.cll);
        el('scr-row-miss').classList.toggle('hidden', !x.cll);
        el('scr-row-miss').classList.toggle('active', !!x.miss);
        el('scr-row-modal').querySelector('.scr-row-pen').classList.toggle('four', !!x.cll);
        el('scr-row-modal').querySelectorAll('[data-pen]').forEach(b =>
            b.classList.toggle('active', String(x.penalty || 0) === b.dataset.pen));
        el('scr-row-modal').classList.add('active');
    }

    function closeRowMenu() {
        el('scr-row-modal').classList.remove('active');
        rowSolveId = null;
    }

    // ---------- Statystyki ----------
    // Kary: penalty 2 (+2) lub 'dnf'; DNF liczony jako Infinity (zasady WCA dla średnich)
    const effTime = x => (x.penalty === 'dnf' ? Infinity : x.time + (x.penalty === 2 ? 2 : 0));
    const fmtT = v => (v === Infinity ? 'DNF' : v === null || v === undefined || isNaN(v) ? '-' : v.toFixed(2));
    const fmtSolve = x => (x.penalty === 'dnf' ? `DNF (${x.time.toFixed(2)})` : x.penalty === 2 ? `${(x.time + 2).toFixed(2)}+` : x.time.toFixed(2));
    const meanOk = a => { const v = a.filter(Number.isFinite); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : NaN; };
    function avgAt(times, i, n, trim) {
        if (i + 1 < n) return NaN;
        const w = times.slice(i + 1 - n, i + 1);
        if (!trim) return w.includes(Infinity) ? Infinity : w.reduce((p, q) => p + q, 0) / n;
        const mid = w.slice().sort((p, q) => p - q).slice(1, -1);
        return mid.includes(Infinity) ? Infinity : mid.reduce((p, q) => p + q, 0) / mid.length;
    }
    const rolling = (times, n, trim) => times.map((_, i) => avgAt(times, i, n, trim));
    const bestOf = arr => { const v = arr.filter(Number.isFinite); return v.length ? Math.min(...v) : NaN; };
    const successRate = arr => {
        if (!arr.length) return '-';
        const ok = arr.filter(Number.isFinite).length;
        return `${ok}/${arr.length} (${Math.round(100 * ok / arr.length)}%)`;
    };

    async function renderStats() {
        const solves = await sessionSolves();
        const times = solves.map(effTime);
        const last = times.length - 1;
        const rows = [['czas', 1, false], ['mo3', 3, false], ['ao5', 5, true], ['ao12', 12, true]];
        const series = {};
        rows.forEach(([name, n, trim]) => { series[name] = n === 1 ? times : rolling(times, n, trim); });
        el('scr-aos').innerHTML = `ao5: ${fmtT(series.ao5[last])} &nbsp;·&nbsp; ao12: ${fmtT(series.ao12[last])}`;
        el('scr-stats').innerHTML = `<thead><tr><th></th><th>obecny</th><th>najlepszy</th></tr></thead><tbody>` +
            rows.map(([name]) => {
                const cur = series[name][last], pb = bestOf(series[name]);
                const isPb = Number.isFinite(cur) && cur === pb && series[name].filter(Number.isFinite).length > 1;
                return `<tr><th>${name}</th><td class="${isPb ? 'pb' : ''}">${fmtT(cur)}</td><td>${fmtT(pb)}</td></tr>`;
            }).join('') +
            '</tbody>';
        const dnfs = times.filter(t => t === Infinity).length;
        const sess = await getSession(sessionId);
        el('scr-summary').innerHTML = `${sess ? `<span class="scr-sname">${escapeHtml(sess.name)}</span> · ` : ''}Ułożenia: <strong>${times.length}</strong> · śr. <strong>${fmtT(meanOk(times))}</strong>` +
            (dnfs ? ` · ✓ ${successRate(times)}` : '');
        const best = bestOf(times);
        const isCll = variant() === 'c2';
        const th = document.querySelector('.scr-times thead tr');
        if (th) th.innerHTML = isCll ? '<th>#</th><th>czas</th><th>CLL</th>' : '<th>#</th><th>czas</th><th>ao5</th><th>ao12</th>';
        el('scr-times').innerHTML = solves.map((x, i) => ({ x, i })).reverse().map(({ x, i }) => `
            <tr class="scr-row ${times[i] === best ? 'best' : ''} ${x.penalty === 'dnf' ? 'dnf' : ''}" data-id="${x.id}">
                <td>${i + 1}</td><td>${fmtSolve(x)}</td>${isCll
                    ? `<td class="scr-case ${x.miss ? 'miss' : ''}">${x.cll ? (x.miss ? '✗ ' : '') + escapeHtml(x.cll.name) : '-'}</td>`
                    : `<td>${fmtT(series.ao5[i])}</td><td>${fmtT(series.ao12[i])}</td>`}
            </tr>`).join('');
        renderSessionSelect();
        return times;
    }

    function init() {
        el('btn-scrambler').addEventListener('click', show);
        el('btn-scr-back').addEventListener('click', () => { cancel(); window.history.back(); });
        const switchVariant = v => {
            localStorage.setItem('scrVariant', v);
            localStorage.setItem(`scrVariant:${Scrambler.VARIANTS[v].mode}`, v);
            renderControls();
            hidePenaltyBar();
            restartScrambles();
            resolveSession(variant()).then(renderStats);
        };
        el('scr-variant').addEventListener('click', e => {
            const b = e.target.closest('[data-variant]');
            if (!b || busy() || b.dataset.variant === variant()) return;
            switchVariant(b.dataset.variant);
        });
        el('scr-cll-weighted').addEventListener('click', async () => {
            if (busy()) return;
            localStorage.setItem('scrCllWeighted', weightedOn() ? 'off' : 'on');
            await loadCll();
            renderControls();
            restartScrambles();
        });
        el('scr-cll-groups').addEventListener('click', async e => {
            const b = e.target.closest('[data-cllg]');
            if (!b || busy()) return;
            const v = b.dataset.cllg;
            let g = cllGroups();
            if (!v) g = [];
            else if (v === '__driller' || v === '__miss') g = g.includes(v) ? [] : [v];
            else { g = g.filter(x => x !== '__driller' && x !== '__miss'); g = g.includes(v) ? g.filter(x => x !== v) : [...g, v]; }
            localStorage.setItem('scrCllGroups', JSON.stringify(g));
            await loadCll();
            renderControls();
            restartScrambles();
        });
        el('scr-len-opts').addEventListener('click', e => {
            const b = e.target.closest('[data-len]');
            if (!b || busy()) return;
            localStorage.setItem(`scrLen:${lenKind()}`, b.dataset.len);
            renderControls();
            restartScrambles();
        });
        el('scr-kind-opts').addEventListener('click', e => {
            const b = e.target.closest('[data-short]');
            if (!b || busy()) return;
            localStorage.setItem('scrShort', b.dataset.short);
            renderControls();
            restartScrambles();
        });
        el('scr-solwhen').addEventListener('click', () => {
            if (busy()) return;
            localStorage.setItem('scrSolWhen', solBefore() ? 'after' : 'before');
            renderControls();
            el('scr-solution').innerHTML = solBefore() ? solutionHTML(current) : '';
        });
        el('scr-session').addEventListener('change', async e => {
            if (busy()) return;
            el('scr-session-menu').classList.add('hidden');
            await setSession(Number(e.target.value));
            el('scr-delta').textContent = '';
            renderStats();
        });
        el('btn-scr-session').addEventListener('click', e => {
            e.stopPropagation();
            el('scr-session-menu').classList.toggle('hidden');
        });
        document.addEventListener('click', e => {
            if (!e.target.closest('#scr-session-menu')) el('scr-session-menu').classList.add('hidden');
        });
        el('scr-session-menu').addEventListener('click', e => {
            const b = e.target.closest('[data-action]');
            if (!b || busy()) return;
            el('scr-session-menu').classList.add('hidden');
            ({ new: newSession, rename: renameSession, merge: openMerge, remove: removeSession })[b.dataset.action]();
        });
        el('merge-ok').addEventListener('click', doMerge);
        el('merge-cancel').addEventListener('click', () => el('merge-modal').classList.remove('active'));
        el('scr-inspection').addEventListener('click', () => {
            if (busy()) return;
            localStorage.setItem('scrInspection', inspectionOn() ? 'off' : 'on');
            renderControls();
        });
        el('btn-scr-next').addEventListener('click', () => { if (!busy()) newScramble(); });
        el('btn-scr-net').addEventListener('click', () => {
            localStorage.setItem('scrNet', netOn() ? 'off' : 'on');
            renderControls();
        });
        el('btn-scr-pill').addEventListener('click', openSheet);
        el('btn-scr-settings').addEventListener('click', openSheet);
        el('scr-sheet').addEventListener('click', e => {
            if (e.target.id === 'scr-sheet' || e.target.closest('[data-close]')) closeSheet();
        });
        el('btn-scr-prev').addEventListener('click', () => { if (!busy()) prevScramble(); });
        el('scr-times').addEventListener('click', e => {
            const row = e.target.closest('.scr-row');
            if (!row || busy()) return;
            openRowMenu(Number(row.dataset.id));
        });
        el('scr-penalty').addEventListener('click', async e => {
            if (e.target.closest('#scr-miss')) {
                if (!lastSolveId || busy()) return;
                const m = await toggleMiss(lastSolveId);
                if (m !== null) el('scr-miss').classList.toggle('active', m);
                return;
            }
            const b = e.target.closest('[data-pen]');
            if (!b || !lastSolveId || busy()) return;
            const pen = b.classList.contains('active') ? '0' : b.dataset.pen;   // ponowne dotknięcie cofa
            await setPenalty(lastSolveId, pen);
            showPenaltyBar(pen, el('scr-miss').classList.contains('active'));
            if (pen === 'dnf') el('scr-delta').textContent = '';
        });
        el('scr-row-modal').addEventListener('click', async e => {
            if (e.target.id === 'scr-row-modal' || e.target.closest('[data-close]')) { closeRowMenu(); return; }
            if (e.target.closest('#scr-row-miss') && rowSolveId) {
                const m = await toggleMiss(rowSolveId);
                if (rowSolveId === lastSolveId && m !== null) el('scr-miss').classList.toggle('active', m);
                closeRowMenu();
                return;
            }
            const pen = e.target.closest('[data-pen]');
            if (pen && rowSolveId) {
                await setPenalty(rowSolveId, pen.dataset.pen);
                if (rowSolveId === lastSolveId) showPenaltyBar(pen.dataset.pen);
                closeRowMenu();
                return;
            }
            if (e.target.closest('[data-delete]') && rowSolveId) {
                if (!confirm('Usunąć ten czas?')) return;
                await deleteSolve(rowSolveId);
                if (rowSolveId === lastSolveId) hidePenaltyBar();
                closeRowMenu();
                renderStats();
            }
        });
        document.addEventListener('touchstart', e => {
            if (!e.target.closest('#scr-session-menu') && !e.target.closest('#btn-scr-session')) el('scr-session-menu').classList.add('hidden');
        }, { passive: true });

        const tap = el('scr-tap');
        tap.addEventListener('touchstart', e => { e.preventDefault(); lastTouchAt = Date.now(); press(); }, { passive: false });
        tap.addEventListener('touchend', e => { e.preventDefault(); lastTouchAt = Date.now(); release(); }, { passive: false });
        tap.addEventListener('touchcancel', () => release());
        tap.addEventListener('mousedown', e => { e.preventDefault(); if (Date.now() - lastTouchAt > 800) press(); });
        tap.addEventListener('mouseup', () => { if (Date.now() - lastTouchAt > 800) release(); });

        document.addEventListener('keydown', e => {
            if (!el('scrambler-screen').classList.contains('active')) return;
            if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) press(); }
            else if (e.code === 'Escape' && busy()) { e.preventDefault(); cancel(); }
        });
        document.addEventListener('keyup', e => {
            if (e.code === 'Space' && el('scrambler-screen').classList.contains('active')) release();
        });
    }

    // ---------- Zakładka w Statystykach ----------
    async function renderStatsPanel() {
        const labels = Scrambler.VARIANTS;
        let html = '';
        for (const v of Object.keys(labels)) {
            const solves = await getSolves(v);
            if (!solves.length) continue;
            const sessions = await getSessions(v);
            const times = solves.map(effTime);
            const line = (name, val) => `<div class="stat-row"><span class="stat-label">${name}</span><span class="stat-value">${val}</span></div>`;
            const rows = sessions.slice().reverse().map(sess => {
                const t = solves.filter(s => s.sessionId === sess.id).map(effTime);
                if (!t.length) return '';
                return `<tr><td class="case-name">${escapeHtml(sess.name)}</td><td>${t.length}</td><td>${fmtT(meanOk(t))}</td>
                    <td>${fmtT(bestOf(t))}</td><td>${successRate(t)}</td><td>${fmtT(bestOf(rolling(t, 5, true)))}</td><td>${fmtT(bestOf(rolling(t, 12, true)))}</td></tr>`;
            }).join('');
            html += `<div class="stats-section"><h3>${labels[v].label}</h3>
                ${line('Ułożenia', times.length)}
                ${line('Skuteczność', successRate(times))}
                ${line('Średnia (udane)', fmtT(meanOk(times)) + 's')}
                ${line('Najlepszy', fmtT(bestOf(times)) + 's')}
                ${line('Najlepsze mo3', fmtT(bestOf(rolling(times, 3, false))))}
                ${line('Najlepsze ao5', fmtT(bestOf(rolling(times, 5, true))))}
                ${line('Najlepsze ao12', fmtT(bestOf(rolling(times, 12, true))))}
                <div class="cases-table-wrapper"><table class="cases-table">
                    <thead><tr><th>Sesja</th><th>Wyk.</th><th>Śr.</th><th>Best</th><th>Skut.</th><th>ao5</th><th>ao12</th></tr></thead>
                    <tbody>${rows}</tbody></table></div></div>`;
        }
        return html || '<p class="text-muted">Brak ułożeń w scramblerze.</p>';
    }

    return { init, show, busy, cancel, renderStatsPanel };
})();
