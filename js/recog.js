// Trening rozpoznawania: obrazek → jak najszybciej wybierz przypadek (grupa, potem nazwa).
// Mierzy czas rozpoznania; wynik zapisywany w przypadku (pole recog: [{t, ok, d}]).
const Recog = (() => {
    const $ = id => document.getElementById(id);
    let run = null;   // {cases, queue, i, t0, group, results:[{c, t, ok, picked}], auf}

    // „grupa nazwa”; bez powtórzenia, gdy nazwa zaczyna się od grupy
    const label = c => (c.group && !c.name.toLowerCase().startsWith(c.group.toLowerCase()) ? `${c.group} · ${c.name}` : c.name);
    const cnOn = () => localStorage.getItem('recogCN') === 'on';
    function renderCN() {
        $('recog-cn').setAttribute('aria-checked', String(cnOn()));
        $('recog-cn').textContent = `Kolory: ${cnOn() ? 'losowe' : 'stałe'}`;
    }
    const contOn = () => localStorage.getItem('recogMode') === 'cont';
    function renderMode() {
        document.querySelectorAll('#recog-mode [data-mode]').forEach(b => b.classList.toggle('active', (b.dataset.mode === 'cont') === contOn()));
    }
    // Tryb ciągły: losowo bez powtórzenia pod rząd; pomyłka wraca po kilku przypadkach
    function pickNext() {
        const due = run.retry.findIndex(x => x.at <= run.i);
        if (due >= 0) return run.retry.splice(due, 1)[0].c;
        const last = run.queue[run.queue.length - 1];
        const pool = run.cases.filter(c => !last || c.id !== last.id);
        return pool[Math.floor(Math.random() * pool.length)];
    }
    const groupsOf = cases => [...new Set(cases.map(c => c.group || ''))];
    const topView = set => set === 'pll' || set === 'oll' || set === 'cll';

    function start(cases) {
        if (cases.length < 2) { alert('Wybierz przynajmniej dwa przypadki'); return; }
        newRun(cases, cases);
        showScreen('recog-screen');
        renderCN();
        renderMode();
        next();
    }

    function newRun(all, cases) {
        run = { cases: all, queue: contOn() ? [] : Game.prototype.shuffle([...cases]), i: 0, results: [], retry: [], cont: contOn() };
    }

    function next() {
        if (run.cont && run.i >= run.queue.length) run.queue.push(pickNext());
        if (run.i >= run.queue.length) { summary(); return; }
        const c = run.queue[run.i];
        run.auf = topView(c.set) ? Math.floor(Math.random() * 4) : 0;
        run.group = null;
        run.answered = false;
        if (run.cont) {
            const n = run.results.length, ok = run.results.filter(x => x.ok).length;
            $('recog-progress').textContent = n ? `${n} · ✓ ${Math.round(100 * ok / n)}%` : '∞';
        } else $('recog-progress').textContent = `${run.i + 1}/${run.queue.length}`;
        $('recog-stop').classList.remove('hidden');
        const svg = caseSVG(c, run.auf, 260);
        $('recog-case').innerHTML = cnOn() ? Cube.recolor(svg, Cube.randomColorMap()) : svg;
        $('recog-feedback').innerHTML = '';
        $('recog-feedback').className = 'recog-feedback';
        $('recog-next').classList.add('hidden');
        renderChoices();
        run.t0 = performance.now();
    }

    function renderChoices() {
        const groups = groupsOf(run.cases);
        const useGroups = groups.length > 1 && !run.group;
        let html;
        if (useGroups) {
            html = groups.map(g => `<button type="button" class="recog-btn" data-group="${escapeAttr(g)}">${escapeHtml(g || 'Bez grupy')}</button>`).join('');
        } else {
            const list = run.cases.filter(c => groups.length <= 1 || (c.group || '') === run.group);
            html = (groups.length > 1 ? '<button type="button" class="recog-btn recog-backbtn" data-back>← grupy</button>' : '') +
                list.map(c => `<button type="button" class="recog-btn" data-id="${escapeAttr(c.id)}">${escapeHtml(c.name)}</button>`).join('');
        }
        $('recog-choices').innerHTML = html;
        $('recog-choices').classList.toggle('groups', useGroups);
    }

    async function answer(id) {
        if (run.answered) return;
        run.answered = true;
        const t = (performance.now() - run.t0) / 1000;
        const c = run.queue[run.i];
        const ok = id === c.id;
        const picked = run.cases.find(x => x.id === id);
        run.results.push({ c, t, ok, picked });
        const fb = $('recog-feedback');
        fb.className = `recog-feedback ${ok ? 'ok' : 'bad'}`;
        fb.innerHTML = ok
            ? `✓ ${escapeHtml(label(c))} · ${t.toFixed(2)} s`
            : `✗ To był: <strong>${escapeHtml(label(c))}</strong>${picked ? ` (wybrano: ${escapeHtml(label(picked))})` : ''}<div class="recog-alg">${escapeHtml(c.alg)}</div>`;
        $('recog-choices').innerHTML = '';
        try {
            const rec = (c.recog || []).concat({ t: Number(t.toFixed(3)), ok, d: Date.now() }).slice(-50);
            c.recog = rec;
            await updateCase(c.id, { recog: rec });
        } catch (e) { /* zapis niekrytyczny */ }
        if (!ok && run.cont) run.retry.push({ c, at: run.i + 3 + Math.floor(Math.random() * 3) });
        run.i++;
        if (ok) setTimeout(() => { if (run && run.answered && $('recog-screen').classList.contains('active')) next(); }, 700);
        else $('recog-next').classList.remove('hidden');
    }

    function summary() {
        const r = run.results;
        const okList = r.filter(x => x.ok);
        const mean = okList.length ? okList.reduce((a, x) => a + x.t, 0) / okList.length : NaN;
        // pomyłki i czasy zgrupowane po przypadku
        const byCase = new Map();
        for (const x of r) {
            const e = byCase.get(x.c.id) || { c: x.c, n: 0, bad: 0, picks: new Map(), times: [] };
            e.n++;
            if (x.ok) e.times.push(x.t);
            else { e.bad++; const k = x.picked ? label(x.picked) : '?'; e.picks.set(k, (e.picks.get(k) || 0) + 1); }
            byCase.set(x.c.id, e);
        }
        const wrongCases = [...byCase.values()].filter(e => e.bad).sort((a, b) => b.bad - a.bad);
        const wrong = r.filter(x => !x.ok);
        const slow = [...byCase.values()].filter(e => e.times.length)
            .map(e => ({ c: e.c, t: e.times.reduce((p, q) => p + q, 0) / e.times.length }))
            .sort((a, b) => b.t - a.t).slice(0, 5);
        $('recog-case').innerHTML = '';
        $('recog-choices').innerHTML = '';
        $('recog-next').classList.add('hidden');
        $('recog-progress').textContent = 'Podsumowanie';
        $('recog-stop').classList.add('hidden');
        if (!r.length) { $('recog-feedback').className = 'recog-feedback summary'; $('recog-feedback').innerHTML = '<div class="recog-sum-actions"><button type="button" class="btn btn-primary" data-act="again">Jeszcze raz</button><button type="button" class="btn btn-secondary" data-act="back">Wróć</button></div>'; run.finished = true; return; }
        const fb = $('recog-feedback');
        fb.className = 'recog-feedback summary';
        fb.innerHTML = `
            <div class="recog-sum-row"><span>Trafione</span><strong>${okList.length}/${r.length} (${Math.round(100 * okList.length / r.length)}%)</strong></div>
            <div class="recog-sum-row"><span>Śr. czas rozpoznania</span><strong>${isNaN(mean) ? '-' : mean.toFixed(2) + ' s'}</strong></div>
            ${wrongCases.length ? `<h4>Pomyłki</h4>${wrongCases.map(e => `<div class="recog-sum-item">${caseThumb(e.c, 40)}<span>${escapeHtml(label(e.c))}${e.bad > 1 ? ` ×${e.bad}` : ''}</span><span class="muted">→ ${[...e.picks.keys()].map(escapeHtml).join(', ')}</span></div>`).join('')}` : ''}
            ${slow.length ? `<h4>Najwolniej rozpoznane</h4>${slow.map(x => `<div class="recog-sum-item">${caseThumb(x.c, 40)}<span>${escapeHtml(label(x.c))}</span><span class="muted">${x.t.toFixed(2)} s</span></div>`).join('')}` : ''}
            <div class="recog-sum-actions">
                ${wrong.length ? '<button type="button" class="btn btn-primary" data-act="wrong">Powtórz pomyłki</button>' : ''}
                <button type="button" class="btn btn-primary" data-act="again">Jeszcze raz</button>
                <button type="button" class="btn btn-secondary" data-act="back">Wróć</button>
            </div>`;
        run.finished = true;
    }

    function exit() {
        run = null;
        history.back();
    }

    function init() {
        $('recog-choices').addEventListener('click', e => {
            if (!run) return;
            const b = e.target.closest('button');
            if (!b) return;
            if (b.dataset.back !== undefined) { run.group = null; renderChoices(); return; }
            if (b.dataset.group !== undefined) { run.group = b.dataset.group; renderChoices(); return; }
            if (b.dataset.id) answer(b.dataset.id);
        });
        $('recog-next').addEventListener('click', () => { if (run) next(); });
        $('recog-feedback').addEventListener('click', e => {
            const b = e.target.closest('[data-act]');
            if (!b || !run) return;
            const act = b.dataset.act;
            if (act === 'back') { exit(); return; }
            const cases = act === 'wrong' ? [...new Map(run.results.filter(x => !x.ok).map(x => [x.c.id, x.c])).values()] : run.cases;
            newRun(run.cases, cases);
            if (act === 'wrong' && run.cont) run.cases = cases;   // ciągły: tylko pomylone
            next();
        });
        $('btn-recog-back').addEventListener('click', exit);
        $('recog-stop').addEventListener('click', () => { if (run && !run.finished) summary(); });
        $('recog-mode').addEventListener('click', e => {
            const b = e.target.closest('[data-mode]');
            if (!b || !run) return;
            localStorage.setItem('recogMode', b.dataset.mode);
            renderMode();
            const all = run.cases;
            newRun(all, all);
            next();
        });
        $('recog-cn').addEventListener('click', () => {
            localStorage.setItem('recogCN', cnOn() ? 'off' : 'on');
            renderCN();
            if (run && !run.finished && !run.answered) {
                const c = run.queue[run.i];
                const svg = caseSVG(c, run.auf, 260);
                $('recog-case').innerHTML = cnOn() ? Cube.recolor(svg, Cube.randomColorMap()) : svg;
            }
        });
    }

    return { start, init, stop: () => { run = null; }, active: () => !!run };
})();
