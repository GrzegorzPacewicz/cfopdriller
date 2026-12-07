// Ekran Scramblera F2L: scramble (poprzedni/następny), timer (przytrzymaj i puść), opcjonalna inspekcja, statystyki
const Scr = (() => {
    let state = 'idle';          // idle | inspecting | holding | timing
    let holdFrom = 'idle';       // stan, do którego wraca nieudane przytrzymanie
    let current = null;          // {scramble, facelets, variant}
    let history = [];            // scramble'y bieżącego wariantu (poprzedni/następny)
    let pos = -1;                // indeks `current` w `history`
    let next = null;             // scramble przygotowany z wyprzedzeniem
    let startTime = 0;
    let inspectStart = 0;
    let tick = null;
    let holdTimeout = null;
    let holdReady = false;
    let lastTouchAt = 0;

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
        history = [];
        pos = -1;
        setTimeout(() => { newScramble(); renderStats(); }, 30);
    }

    function prefetch() {
        setTimeout(() => {
            try { next = Scrambler.generate(variant()); } catch (e) { next = null; }
        }, 50);
    }

    // Następny: wraca do przodu w historii albo generuje nowy
    function newScramble() {
        if (pos < history.length - 1) { pos++; showCurrent(); return; }
        try {
            current = next && next.variant === variant() ? next : Scrambler.generate(variant());
        } catch (e) {
            el('scr-scramble').textContent = `Błąd: ${e.message}`;
            return;
        }
        next = null;
        history.push(current);
        if (history.length > 50) history.shift();
        pos = history.length - 1;
        showCurrent();
        prefetch();
    }

    function prevScramble() {
        if (pos <= 0) return;
        pos--;
        showCurrent();
    }

    function showCurrent() {
        current = history[pos];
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
            const prev = (await getSolves(current.variant)).map(x => x.time).pop();
            await addSolve({ variant: current.variant, time, scramble: current.scramble, date: Date.now() });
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
        const solves = await getSolves(variant());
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
        const best = bestOf(times);
        el('scr-times').innerHTML = solves.map((s, i) => ({ s, i })).reverse().map(({ s, i }) => `
            <tr class="scr-row ${s.time === best ? 'best' : ''}" data-id="${s.id}" data-time="${s.time.toFixed(2)}" title="${escapeAttr(s.scramble)}">
                <td>${i + 1}</td><td>${s.time.toFixed(2)}</td><td>${fmtT(series.ao5[i])}</td><td>${fmtT(series.ao12[i])}</td>
            </tr>`).join('');
        return times;
    }

    function init() {
        el('btn-scrambler').addEventListener('click', show);
        el('btn-scr-back').addEventListener('click', () => { cancel(); history.back(); });
        el('scr-variant').addEventListener('click', e => {
            const b = e.target.closest('[data-variant]');
            if (!b || busy()) return;
            localStorage.setItem('scrVariant', b.dataset.variant);
            renderControls();
            next = null;
            history = [];
            pos = -1;
            newScramble();
            el('scr-delta').textContent = '';
            renderStats();
        });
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

    return { init, show, busy, cancel };
})();
