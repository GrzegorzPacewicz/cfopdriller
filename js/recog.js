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
    const groupsOf = cases => [...new Set(cases.map(c => c.group || ''))];
    const topView = set => set === 'pll' || set === 'oll' || set === 'cll';

    function start(cases) {
        if (cases.length < 2) { alert('Wybierz przynajmniej dwa przypadki'); return; }
        run = { cases, queue: Game.prototype.shuffle([...cases]), i: 0, results: [] };
        showScreen('recog-screen');
        renderCN();
        next();
    }

    function next() {
        if (run.i >= run.queue.length) { summary(); return; }
        const c = run.queue[run.i];
        run.auf = topView(c.set) ? Math.floor(Math.random() * 4) : 0;
        run.group = null;
        run.answered = false;
        $('recog-progress').textContent = `${run.i + 1}/${run.queue.length}`;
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
        run.i++;
        if (ok) setTimeout(() => { if (run && run.answered && $('recog-screen').classList.contains('active')) next(); }, 700);
        else $('recog-next').classList.remove('hidden');
    }

    function summary() {
        const r = run.results;
        const okList = r.filter(x => x.ok);
        const mean = okList.length ? okList.reduce((a, x) => a + x.t, 0) / okList.length : NaN;
        const wrong = r.filter(x => !x.ok);
        const slow = okList.slice().sort((a, b) => b.t - a.t).slice(0, 5);
        $('recog-case').innerHTML = '';
        $('recog-choices').innerHTML = '';
        $('recog-next').classList.add('hidden');
        $('recog-progress').textContent = 'Podsumowanie';
        const fb = $('recog-feedback');
        fb.className = 'recog-feedback summary';
        fb.innerHTML = `
            <div class="recog-sum-row"><span>Trafione</span><strong>${okList.length}/${r.length} (${Math.round(100 * okList.length / r.length)}%)</strong></div>
            <div class="recog-sum-row"><span>Śr. czas rozpoznania</span><strong>${isNaN(mean) ? '-' : mean.toFixed(2) + ' s'}</strong></div>
            ${wrong.length ? `<h4>Pomyłki</h4>${wrong.map(x => `<div class="recog-sum-item">${caseThumb(x.c, 40)}<span>${escapeHtml(label(x.c))}</span><span class="muted">→ ${escapeHtml(x.picked ? label(x.picked) : '?')}</span></div>`).join('')}` : ''}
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
            const all = run.cases;
            run = { cases: all, queue: Game.prototype.shuffle([...cases]), i: 0, results: [] };
            next();
        });
        $('btn-recog-back').addEventListener('click', exit);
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
