// Ekran Scramblera F2L: scramble (poprzedni/następny), timer (przytrzymaj i puść), opcjonalna inspekcja, statystyki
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
    let sessionId = null;        // bieżąca sesja wariantu

    const el = id => document.getElementById(id);
    const variant = () => localStorage.getItem('scrVariant') || 'cross';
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
        setTimeout(async () => { newScramble(); await resolveSession(variant()); renderStats(); }, 30);
    }

    function prefetch() {
        setTimeout(() => {
            try { next = Scrambler.generate(variant()); } catch (e) { next = null; }
        }, 50);
    }

    // Następny: wraca do przodu w historii albo generuje nowy
    function newScramble() {
        if (pos < scrHistory.length - 1) { pos++; showCurrent(); return; }
        try {
            current = next && next.variant === variant() ? next : Scrambler.generate(variant());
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
        el('scr-hint').textContent = `Stop po ${Scrambler.VARIANTS[current.variant].stopAfter}`;
        el('btn-scr-prev').disabled = pos <= 0;
        el('scr-net').innerHTML = Scrambler.netSVG(current.facelets, 300);
        setTimerText('0.00');
    }

    function renderControls() {
        document.querySelectorAll('#scr-variant [data-variant]').forEach(b =>
            b.classList.toggle('active', b.dataset.variant === variant()));
        el('scr-inspection').classList.toggle('active', inspectionOn());
        el('scr-inspection').textContent = `Inspekcja: ${inspectionOn() ? 'wł.' : 'wył.'}`;
        el('scr-net').classList.toggle('hidden', !netOn());
        el('scr-bottom').classList.toggle('net-on', netOn());
        el('btn-scr-net').classList.toggle('active', netOn());
    }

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
            const prev = (await sessionSolves()).map(x => x.time).pop();
            await addSolve({ variant: current.variant, time, scramble: current.scramble, date: Date.now(), sessionId });
            const sess = await getSession(sessionId);
            if (sess) await putSession({ ...sess, lastUsed: Date.now() });
            saveDailyStats([time]);
            renderStats();
            const d = prev === undefined ? null : time - prev;
            el('scr-delta').textContent = d === null ? '' : `(${d > 0 ? '+' : ''}${d.toFixed(2)})`;
            el('scr-delta').className = `scr-delta ${d === null ? '' : d <= 0 ? 'faster' : 'slower'}`;
        }
        const shown = time.toFixed(2);
        newScramble();
        setTimerText(shown, 'done');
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
        if (!current) return;
        if (state === 'timing') { stopTiming(); return; }
        if (state !== 'idle' && state !== 'inspecting') return;
        if (state === 'idle' && inspectionOn()) { holdFrom = 'start-inspection'; state = 'holding'; return; }
        holdFrom = state;
        state = 'holding';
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

    // ---------- Statystyki ----------
    const fmtT = v => (v === null || v === undefined || isNaN(v) ? '-' : v.toFixed(2));

    // Średnia krocząca kończąca się na indeksie i (mo = bez odrzucania, ao = bez najlepszego i najgorszego)
    function avgAt(times, i, n, trim) {
        if (i + 1 < n) return NaN;
        const w = times.slice(i + 1 - n, i + 1);
        if (!trim) return mean(w);
        return mean(w.sort((x, y) => x - y).slice(1, -1));
    }

    function rolling(times, n, trim) {
        return times.map((_, i) => avgAt(times, i, n, trim));
    }

    function bestOf(arr) {
        const v = arr.filter(x => !isNaN(x));
        return v.length ? Math.min(...v) : NaN;
    }

    async function renderStats() {
        const solves = await sessionSolves();
        const times = solves.map(s => s.time);
        const last = times.length - 1;
        const rows = [['czas', 1, false], ['mo3', 3, false], ['ao5', 5, true], ['ao12', 12, true]];
        const series = {};
        rows.forEach(([name, n, trim]) => { series[name] = n === 1 ? times : rolling(times, n, trim); });

        el('scr-aos').innerHTML = `ao5: ${fmtT(series.ao5[last])} &nbsp;·&nbsp; ao12: ${fmtT(series.ao12[last])}`;
        el('scr-stats').innerHTML = `<thead><tr><th></th><th>obecny</th><th>najlepszy</th></tr></thead><tbody>` +
            rows.map(([name]) => `<tr><th>${name}</th><td>${fmtT(series[name][last])}</td><td>${fmtT(bestOf(series[name]))}</td></tr>`).join('') +
            '</tbody>';
        el('scr-summary').innerHTML = `Ułożenia: <strong>${times.length}</strong> · śr. <strong>${fmtT(mean(times))}</strong>`;
        renderSessionSelect();
        const best = bestOf(times);
        el('scr-times').innerHTML = solves.map((s, i) => ({ s, i })).reverse().map(({ s, i }) => `
            <tr class="scr-row ${s.time === best ? 'best' : ''}" data-id="${s.id}" data-time="${s.time.toFixed(2)}" title="${escapeAttr(s.scramble)}">
                <td>${i + 1}</td><td>${s.time.toFixed(2)}</td><td>${fmtT(series.ao5[i])}</td><td>${fmtT(series.ao12[i])}</td>
            </tr>`).join('');
        return times;
    }

    function init() {
        el('btn-scrambler').addEventListener('click', show);
        el('btn-scr-back').addEventListener('click', () => { cancel(); window.history.back(); });
        el('scr-variant').addEventListener('click', e => {
            const b = e.target.closest('[data-variant]');
            if (!b || busy()) return;
            localStorage.setItem('scrVariant', b.dataset.variant);
            renderControls();
            next = null;
            scrHistory = [];
            pos = -1;
            newScramble();
            el('scr-delta').textContent = '';
            resolveSession(variant()).then(renderStats);
        });
        el('scr-session').addEventListener('change', async e => {
            if (busy()) return;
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
        el('btn-scr-prev').addEventListener('click', () => { if (!busy()) prevScramble(); });
        el('scr-times').addEventListener('click', async e => {
            const row = e.target.closest('.scr-row');
            if (!row || busy()) return;
            if (!confirm(`Usunąć czas ${row.dataset.time}?\n\nScramble: ${row.title}`)) return;
            await deleteSolve(Number(row.dataset.id));
            renderStats();
        });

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
            const times = solves.map(s => s.time);
            const line = (name, val) => `<div class="stat-row"><span class="stat-label">${name}</span><span class="stat-value">${val}</span></div>`;
            const rows = sessions.slice().reverse().map(sess => {
                const t = solves.filter(s => s.sessionId === sess.id).map(s => s.time);
                if (!t.length) return '';
                return `<tr><td class="case-name">${escapeHtml(sess.name)}</td><td>${t.length}</td><td>${fmtT(mean(t))}</td>
                    <td>${fmtT(Math.min(...t))}</td><td>${fmtT(bestOf(rolling(t, 5, true)))}</td><td>${fmtT(bestOf(rolling(t, 12, true)))}</td></tr>`;
            }).join('');
            html += `<div class="stats-section"><h3>${labels[v].label}</h3>
                ${line('Ułożenia', times.length)}
                ${line('Średnia', fmtT(mean(times)) + 's')}
                ${line('Najlepszy', fmtT(Math.min(...times)) + 's')}
                ${line('Najlepsze mo3', fmtT(bestOf(rolling(times, 3, false))))}
                ${line('Najlepsze ao5', fmtT(bestOf(rolling(times, 5, true))))}
                ${line('Najlepsze ao12', fmtT(bestOf(rolling(times, 12, true))))}
                <div class="cases-table-wrapper"><table class="cases-table">
                    <thead><tr><th>Sesja</th><th>Wyk.</th><th>Śr.</th><th>Best</th><th>ao5</th><th>ao12</th></tr></thead>
                    <tbody>${rows}</tbody></table></div></div>`;
        }
        return html || '<p class="text-muted">Brak ułożeń w scramblerze.</p>';
    }

    return { init, show, busy, cancel, renderStatsPanel };
})();
