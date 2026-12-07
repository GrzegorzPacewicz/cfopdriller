// Ekran Scramblera F2L: scramble + siatka, timer (przytrzymaj i puść), opcjonalna inspekcja, statystyki
const Scr = (() => {
    let state = 'idle';          // idle | inspecting | holding | timing
    let holdFrom = 'idle';       // stan, do którego wraca nieudane przytrzymanie
    let current = null;          // {scramble, facelets, variant}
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
        el('scr-net').innerHTML = '';
        setTimeout(() => { newScramble(); renderStats(); }, 30);
    }

    function prefetch() {
        setTimeout(() => {
            try { next = Scrambler.generate(variant()); } catch (e) { next = null; }
        }, 50);
    }

    function newScramble() {
        try {
            current = next && next.variant === variant() ? next : Scrambler.generate(variant());
        } catch (e) {
            el('scr-scramble').textContent = `Błąd: ${e.message}`;
            return;
        }
        next = null;
        el('scr-scramble').textContent = current.scramble;
        el('scr-net').innerHTML = Scrambler.netSVG(current.facelets, 300);
        el('scr-hint').textContent = `Stop po ${Scrambler.VARIANTS[current.variant].stopAfter}`;
        setTimerText('0.00');
        prefetch();
    }

    function renderControls() {
        document.querySelectorAll('#scr-variant [data-variant]').forEach(b =>
            b.classList.toggle('active', b.dataset.variant === variant()));
        el('scr-inspection').classList.toggle('active', inspectionOn());
        el('scr-inspection').textContent = `Inspekcja 15 s: ${inspectionOn() ? 'wł.' : 'wył.'}`;
        el('scr-net').classList.toggle('hidden', !netOn());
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
            await addSolve({ variant: current.variant, time, scramble: current.scramble, date: Date.now() });
            renderStats();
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
    async function renderStats() {
        const solves = await getSolves(variant());
        const times = solves.map(s => s.time);
        const f = v => (v === null || v === undefined || isNaN(v) ? '-' : v.toFixed(2));
        el('scr-aos').innerHTML = `ao5: ${f(ao5(times))}<br>ao12: ${f(ao12(times))}`;
        el('scr-summary').textContent = `Sesja · ${times.length} ${times.length === 1 ? 'ułożenie' : 'ułożeń'} · najlepszy ${times.length ? Math.min(...times).toFixed(2) : '-'}`;
        el('scr-stats').innerHTML = `
            <div><span>ao5</span><strong>${f(ao5(times))}</strong></div>
            <div><span>ao12</span><strong>${f(ao12(times))}</strong></div>
            <div><span>najlepszy</span><strong>${times.length ? Math.min(...times).toFixed(2) : '-'}</strong></div>
            <div><span>średnia</span><strong>${f(mean(times))}</strong></div>
            <div><span>ułożeń</span><strong>${times.length}</strong></div>`;
        const best = times.length ? Math.min(...times) : null;
        el('scr-times').innerHTML = solves.slice(-50).reverse().map(s => `
            <span class="scr-time ${s.time === best ? 'best' : ''}" title="${escapeAttr(s.scramble)}">
                ${s.time.toFixed(2)}<button class="scr-del" data-id="${s.id}" aria-label="Usuń czas">×</button>
            </span>`).join('');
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
            newScramble();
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
        el('scr-times').addEventListener('click', async e => {
            const b = e.target.closest('.scr-del');
            if (!b || busy()) return;
            if (!confirm(`Usunąć czas ${b.parentElement.firstChild.textContent.trim()}?`)) return;
            await deleteSolve(Number(b.dataset.id));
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
