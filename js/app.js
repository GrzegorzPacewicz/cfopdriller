// Główna logika UI
let currentSet = null;
let setCases = [];          // przypadki bieżącego zestawu (z analizą statystyk)
let selected = new Set();   // wybrane id
let currentGame = null;
let gameState = 'idle';     // idle | countdown | timing | showingAlg | paused
let pausedState = null;
let algPauseTimeout = null;
let algPauseRemaining = 0;
let algPauseStartedAt = 0;
let timerInterval = null;
let flash = null;           // {cases, index, revealed}
let editingId = null;
let editOrigin = null;      // 'flashcard' | 'stats'
let resultsSort = { column: 'time', dir: 'desc' };

const $ = id => document.getElementById(id);

function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
const escapeAttr = escapeHtml;

const svgCache = new Map();
function caseSVG(c, auf = 0, size = 200) {
    const k = `${c.set}|${c.caseAlg}|${auf}|${size}`;
    if (!svgCache.has(k)) svgCache.set(k, Cube.caseSVG(c.caseAlg, c.set, auf, size));
    return svgCache.get(k);
}
function caseThumb(c, size = 56) {
    return `<span class="thumb" style="width:${size}px;height:${size}px">${caseSVG(c, 0, 120)}</span>`;
}

// CLL (2x2): setup = odwrotność optymalnego rozwiązania (same R/U/F, warstwa D zostaje na miejscu)
// Losowo jedno z optymalnych rozwiązań — setup za każdym razem inny, żeby nie rozpoznawać przypadku po setupie
const setup2Cache = new Map();
function cllSetup(alg) {
    if (!setup2Cache.has(alg)) {
        let list;
        try { list = Cube2.solveVaried(Cube2.fromStickers(Cube.caseState2(alg))).map(Cube2.invert); } catch (e) { list = [Cube.setupFromAlg(alg)]; }
        setup2Cache.set(alg, list.length ? list : [Cube.setupFromAlg(alg)]);
    }
    const list = setup2Cache.get(alg);
    return list[Math.floor(Math.random() * list.length)];
}

function caseSetup(c, auf = 0) {
    const base = c.setup || (c.set === 'cll' ? cllSetup(c.caseAlg) : Cube.setupFromAlg(c.caseAlg));
    return Cube.setupWithAuf(base, auf);
}

// ---------- Nawigacja ----------
function showScreen(screenId, addToHistory = true) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    $(screenId).classList.add('active');
    if (screenId === 'menu-screen') {
        history.replaceState({ screen: 'menu-screen' }, '', '');
    } else if (addToHistory && history.state?.screen !== screenId) {
        history.pushState({ screen: screenId }, '', '');
    }
}

let closingModal = false;

function initHistoryNavigation() {
    history.replaceState({ screen: 'menu-screen' }, '', '');
    window.addEventListener('popstate', (e) => {
        if ($('edit-modal').classList.contains('active')) { closeEditModal(true); return; }
        if ($('pair-modal').classList.contains('active')) { closePairModal(true); return; }
        if ($('scrambler-screen').classList.contains('active') && Scr.busy()) {
            Scr.cancel();
            history.pushState({ screen: 'scrambler-screen' }, '', '');
            return;
        }
        if (closingModal) { closingModal = false; return; }
        if ($('help-modal').classList.contains('active')) { $('help-modal').classList.remove('active'); return; }
        if ($('pause-overlay').classList.contains('active')) {
            resumeGame();
            history.pushState({ screen: 'game-screen' }, '', '');
            return;
        }
        if ($('results-screen').classList.contains('active') && currentGame) {
            currentGame = null;
            openSubset(currentSet, false);
            return;
        }
        if (currentGame && $('game-screen').classList.contains('active')) {
            pauseGame();
            history.pushState({ screen: 'game-screen' }, '', '');
            return;
        }
        if ($('flashcard-screen').classList.contains('active')) {
            exitFlashcard(false);
            return;
        }
        if ($('preview-screen').classList.contains('active')) {
            exitPreview(false);
            return;
        }
        if ($('recog-screen').classList.contains('active')) Recog.stop();
        const target = e.state?.screen || 'menu-screen';
        if (target === 'subset-screen' && currentSet) openSubset(currentSet, false);
        else {
            showScreen(target, false);
            if (target === 'menu-screen') refreshMenu();
        }
    });
}

function goToMenu() {
    if (currentGame && $('game-screen').classList.contains('active')) return;
    currentGame = null;
    flash = null;
    preview = null;
    showScreen('menu-screen');
    refreshMenu();
}

// ---------- Menu ----------
async function refreshMenu() {
    const sets = await getSets();
    const has = s => sets.includes(s);
    $('btn-pll').disabled = !has('pll');
    $('btn-oll').disabled = !has('oll');
    $('btn-cll').disabled = !has('cll');
    $('btn-f2l').disabled = !sets.some(s => s.startsWith('f2l_'));
    $('menu-empty').classList.toggle('hidden', sets.length > 0);
}

async function openF2L() {
    const sets = sortSets((await getSets()).filter(s => s.startsWith('f2l_')));
    const all = await getAllCases();
    $('slot-list').innerHTML = sets.map(set => {
        const n = all.filter(c => c.set === set).length;
        const v = all.filter(c => c.set === set && c.verify).length;
        return `<button class="btn btn-primary slot-btn" data-set="${set}">${setLabel(set)}
            <span class="slot-count">${n}${v ? ` · ⚠ ${v}` : ''}</span></button>`;
    }).join('');
    $('slot-list').querySelectorAll('[data-set]').forEach(b => b.addEventListener('click', () => openSubset(b.dataset.set)));
    $('btn-pair-catalog').classList.toggle('hidden', ['f2l_FR_niestandardowe', 'f2l_FL_niestandardowe'].every(s => sets.includes(s)));
    if (!$('slot-screen').classList.contains('active')) showScreen('slot-screen');
}

// ---------- Wybór przypadków ----------
async function loadSetCases() {
    const cases = await loadCasesFor(currentSet);
    setCases = analyzeSet(cases).details;
}

async function openSubset(set, addToHistory = true) {
    currentSet = set;
    await loadSetCases();
    $('subset-title').textContent = Cube.kindOf(set) === 'f2l' ? `F2L ${setLabel(set)}` : setLabel(set);
    $('auf-setting').classList.toggle('hidden', set !== 'pll' && set !== 'cll');
    // CLL: bez treningu na czas (ćwiczy się w scramblerze) — Podgląd, Rozpoznawanie, Statystyki, etapy nauki
    $('btn-add-pair').classList.toggle('hidden', !Cube.isPairSet(set));
    const cll = set === 'cll';
    ['btn-start-game', 'btn-start-flashcard', 'game-settings'].forEach(id => $(id).classList.toggle('hidden', cll));
    ['btn-start-preview', 'btn-subset-stats', 'stage-box', 'cll-train-note'].forEach(id => $(id).classList.toggle('hidden', !cll));
    document.querySelector('#subset-screen [data-cat="difficult"]').classList.toggle('hidden', cll);
    const saved = JSON.parse(localStorage.getItem(`selection:${set}`) || 'null');
    selected = new Set((saved || setCases.map(c => c.id)).filter(id => setCases.some(c => c.id === id)));
    if (!selected.size) selected = new Set(setCases.map(c => c.id));
    renderSubsetControls();
    showScreen('subset-screen', addToHistory);
}

function renderSubsetControls() {
    // Liczniki kategorii na przyciskach
    document.querySelectorAll('#subset-screen [data-cat]').forEach(btn => {
        const cat = btn.dataset.cat;
        const n = setCases.filter(c => matchesCategory(c, cat)).length;
        if (!btn.dataset.label) btn.dataset.label = btn.textContent.trim();
        btn.innerHTML = `${escapeHtml(btn.dataset.label)} <span class="btn-count">${n}</span>`;
        btn.disabled = n === 0;
    });
    $('btn-verify').classList.toggle('hidden', !setCases.some(c => c.verify));
    document.querySelectorAll('#stage-box [data-stage]').forEach(b => {
        const ids = setCases.filter(c => stageOf(c) === b.dataset.stage).map(c => c.id);
        const on = ids.filter(id => selected.has(id)).length;
        b.querySelector('.chip-count').textContent = ids.length;
        b.classList.toggle('on', ids.length > 0 && on === ids.length && selected.size === ids.length);
        b.disabled = ids.length === 0;
    });

    // Grupy
    const groups = [...new Set(setCases.map(c => c.group).filter(Boolean))];
    $('groups-box').classList.toggle('hidden', groups.length === 0);
    $('group-chips').innerHTML = groups.map(g => {
        const ids = setCases.filter(c => c.group === g).map(c => c.id);
        const on = ids.filter(id => selected.has(id)).length;
        const state = on === ids.length ? 'on' : on > 0 ? 'partial' : '';
        return `<button class="chip ${state}" data-group="${escapeAttr(g)}">${escapeHtml(g)} <span class="chip-count">${on}/${ids.length}</span></button>`;
    }).join('');

    // Ręczny wybór
    $('manual-grid').innerHTML = setCases.map(c => `
        <button class="manual-item ${selected.has(c.id) ? 'on' : ''}" data-id="${escapeAttr(c.id)}" title="${escapeAttr(c.name)}">
            ${currentSet === 'cll' ? `<span class="stage-dot st-${stageOf(c)} manual-stage"></span>` : ''}${caseThumb(c, 56)}<span class="manual-name">${escapeHtml(c.name)}</span>
        </button>`).join('');

    $('selected-info').textContent = `Wybrane: ${selected.size} / ${setCases.length}`;
    localStorage.setItem(`selection:${currentSet}`, JSON.stringify([...selected]));

    const setupOn = isSetupMode(currentSet);
    document.querySelectorAll('#setup-setting [data-setup]').forEach(b =>
        b.classList.toggle('active', (b.dataset.setup === 'on') === setupOn));

    $('image-setting').classList.toggle('hidden', !(Cube.kindOf(currentSet) === 'cll' && setupOn));
    const hidden = localStorage.getItem(`hideImage:${currentSet}`) !== 'off';
    document.querySelectorAll('#image-setting [data-img]').forEach(b =>
        b.classList.toggle('active', (b.dataset.img === 'on') === hidden));

    const auf = localStorage.getItem('randomAuf') !== 'off';
    document.querySelectorAll('#auf-setting [data-auf]').forEach(b =>
        b.classList.toggle('active', (b.dataset.auf === 'on') === auf));
}

function initSubsetHandlers() {
    document.querySelectorAll('#subset-screen [data-cat]').forEach(btn => {
        btn.addEventListener('click', () => {
            selected = new Set(setCases.filter(c => matchesCategory(c, btn.dataset.cat)).map(c => c.id));
            renderSubsetControls();
        });
    });
    $('group-chips').addEventListener('click', e => {
        const chip = e.target.closest('[data-group]');
        if (!chip) return;
        const ids = setCases.filter(c => c.group === chip.dataset.group).map(c => c.id);
        const allOn = ids.every(id => selected.has(id));
        ids.forEach(id => (allOn ? selected.delete(id) : selected.add(id)));
        renderSubsetControls();
    });
    $('manual-grid').addEventListener('click', e => {
        const item = e.target.closest('[data-id]');
        if (!item) return;
        const id = item.dataset.id;
        selected.has(id) ? selected.delete(id) : selected.add(id);
        renderSubsetControls();
    });
    $('stage-box').addEventListener('click', e => {
        const b = e.target.closest('[data-stage]');
        if (!b || b.disabled) return;
        selected = new Set(setCases.filter(c => stageOf(c) === b.dataset.stage).map(c => c.id));
        renderSubsetControls();
    });
    $('btn-reset-selection').addEventListener('click', () => {
        selected = new Set();
        renderSubsetControls();
    });
    document.querySelectorAll('#setup-setting [data-setup]').forEach(b => b.addEventListener('click', () => {
        localStorage.setItem(`setupMode:${currentSet}`, b.dataset.setup);
        renderSubsetControls();
    }));
    document.querySelectorAll('#image-setting [data-img]').forEach(b => b.addEventListener('click', () => {
        localStorage.setItem(`hideImage:${currentSet}`, b.dataset.img);
        renderSubsetControls();
    }));
    document.querySelectorAll('#auf-setting [data-auf]').forEach(b => b.addEventListener('click', () => {
        localStorage.setItem('randomAuf', b.dataset.auf);
        renderSubsetControls();
    }));
    const pause = $('pause-duration');
    pause.value = localStorage.getItem('pauseDuration') || '1500';
    pause.addEventListener('change', () => localStorage.setItem('pauseDuration', pause.value));
    $('btn-start-game').addEventListener('click', startGame);
    $('btn-start-flashcard').addEventListener('click', startFlashcard);
    $('btn-start-recog').addEventListener('click', () => Recog.start(selectedCases()));
    $('btn-start-preview').addEventListener('click', startPreview);
    $('btn-subset-stats').addEventListener('click', () => { currentStatsTab = currentSet; statsFilter = null; showStats(); });
}

// Setup w treningu: zapamiętywany per zestaw, domyślnie włączony dla F2L i CLL
function isSetupMode(set) {
    const v = localStorage.getItem(`setupMode:${set}`);
    return v ? v === 'on' : ['f2l', 'cll'].includes(Cube.kindOf(set));
}

// Obrazek w treningu z setupem (CLL): domyślnie ukryty do zatrzymania czasu — rozpoznajesz na kostce
function hideImage(set) {
    return Cube.kindOf(set) === 'cll' && isSetupMode(set) && localStorage.getItem(`hideImage:${set}`) !== 'off';
}

function selectedCases() {
    return setCases.filter(c => selected.has(c.id));
}

// ---------- Gra ----------
function startGame() {
    const cases = selectedCases();
    if (!cases.length) { alert('Wybierz przynajmniej jeden przypadek'); return; }
    const randomAuf = (currentSet === 'pll' || currentSet === 'cll') && localStorage.getItem('randomAuf') !== 'off';
    currentGame = new Game(cases, { randomAuf });
    $('game-case').innerHTML = '';
    $('game-alg').textContent = '';
    $('game-name').textContent = '';
    $('game-reveal').classList.remove('visible');
    $('game-setup').classList.add('hidden');
    $('game-timer').textContent = '';
    $('game-avg').textContent = '';
    $('game-progress').textContent = '';
    $('game-tap-area').classList.remove('timing');
    $('game-screen').classList.remove('timing');
    currentGame.setupMode = isSetupMode(currentSet);
    showScreen('game-screen');
    if (currentGame.setupMode) startNextCase();
    else startCountdown(startNextCase);
}

function startCountdown(callback) {
    gameState = 'countdown';
    const el = $('game-countdown');
    let count = 3;
    el.textContent = count;
    el.classList.remove('hidden');
    const interval = setInterval(() => {
        if (gameState !== 'countdown') { clearInterval(interval); return; }
        count--;
        if (count > 0) el.textContent = count;
        else {
            clearInterval(interval);
            el.classList.add('hidden');
            callback();
        }
    }, 700);
}

function startNextCase() {
    const c = currentGame.current();
    $('game-case').innerHTML = hideImage(currentSet) ? '<div class="case-hidden">?</div>' : caseSVG(c, c.auf, 260);
    $('game-name').textContent = c.name;
    $('game-alg').textContent = c.alg;
    $('game-reveal').classList.remove('visible');
    $('game-progress').textContent = currentGame.progress();
    const avg = currentGame.average();
    $('game-avg').textContent = avg ? `avg ${avg.toFixed(2)}` : '';
    $('game-timer').textContent = '';
    if (currentGame.setupMode) {
        $('game-setup').textContent = caseSetup(c, c.auf);
        $('game-setup').classList.remove('hidden');
        $('game-timer').innerHTML = '<span class="tap-hint">Nakręć przypadek, przytrzymaj i puść, żeby wystartować</span>';
        gameState = 'awaitingStart';
        return;
    }
    startCaseTiming();
}

function startCaseTiming() {
    clearHold();
    $('game-setup').classList.add('hidden');
    $('game-timer').textContent = '';
    currentGame.startTimer();
    startTimerDisplay();
    $('game-tap-area').classList.add('timing');
    $('game-screen').classList.add('timing');
    gameState = 'timing';
}

function startTimerDisplay() {
    stopTimerDisplay();
    timerInterval = setInterval(() => {
        if (currentGame) $('game-timer').textContent = currentGame.currentTime().toFixed(1);
    }, 100);
}

function stopTimerDisplay() {
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = null;
}

function advanceGame() {
    if (currentGame.next()) startNextCase();
    else { gameState = 'idle'; endGame(); }
}

// Start: przytrzymaj ≥ HOLD_MS i puść (jak stackmat). Stop: samo dotknięcie.
const HOLD_MS = 300;
let holdTimeout = null;
let holdReady = false;
let lastTouchAt = 0;

function stopCaseTiming() {
    const time = currentGame.stopTimer();
    stopTimerDisplay();
    $('game-timer').textContent = `${time.toFixed(2)}s`;
    $('game-tap-area').classList.remove('timing');
    $('game-screen').classList.remove('timing');
    currentGame.saveResult(time);
    if (hideImage(currentSet)) { const c = currentGame.current(); $('game-case').innerHTML = caseSVG(c, c.auf, 260); }
    $('game-reveal').classList.add('visible');
    gameState = 'showingAlg';
    const pause = parseInt($('pause-duration').value, 10) || 0;
    algPauseRemaining = pause;
    algPauseStartedAt = performance.now();
    algPauseTimeout = setTimeout(() => { algPauseTimeout = null; advanceGame(); }, pause);
}

function clearHold() {
    if (holdTimeout) clearTimeout(holdTimeout);
    holdTimeout = null;
    holdReady = false;
    $('game-timer').classList.remove('holding', 'ready');
}

function onGamePress() {
    if (!currentGame) return;
    if (gameState === 'timing') { stopCaseTiming(); return; }
    if (gameState !== 'awaitingStart') return;
    gameState = 'holding';
    $('game-timer').textContent = '0.00';
    $('game-timer').classList.add('holding');
    holdTimeout = setTimeout(() => {
        holdTimeout = null;
        holdReady = true;
        $('game-timer').classList.replace('holding', 'ready');
    }, HOLD_MS);
}

function onGameRelease() {
    if (gameState !== 'holding') return;
    const ready = holdReady;
    clearHold();
    if (ready) startCaseTiming();
    else {
        gameState = 'awaitingStart';
        $('game-timer').innerHTML = '<span class="tap-hint">Przytrzymaj i puść, żeby wystartować</span>';
    }
}

function pauseGame() {
    if (!currentGame || gameState === 'paused' || gameState === 'idle') return;
    if (gameState === 'holding') { clearHold(); gameState = 'awaitingStart'; $('game-timer').textContent = ''; }
    pausedState = gameState;
    gameState = 'paused';
    stopTimerDisplay();
    if (pausedState === 'timing') currentGame.pauseTimer();
    if (algPauseTimeout) {
        clearTimeout(algPauseTimeout);
        algPauseTimeout = null;
        algPauseRemaining = Math.max(0, algPauseRemaining - (performance.now() - algPauseStartedAt));
    }
    $('btn-pause-finish').disabled = currentGame.results.size === 0;
    $('pause-overlay').classList.add('active');
}

function resumeGame() {
    $('pause-overlay').classList.remove('active');
    gameState = pausedState;
    pausedState = null;
    if (gameState === 'timing') {
        currentGame.resumeTimer();
        startTimerDisplay();
    } else if (gameState === 'showingAlg') {
        algPauseStartedAt = performance.now();
        algPauseTimeout = setTimeout(() => { algPauseTimeout = null; advanceGame(); }, algPauseRemaining);
    } else if (gameState === 'countdown') {
        startCountdown(startNextCase);
    } else if (gameState === 'awaitingStart') {
        $('game-timer').innerHTML = '<span class="tap-hint">Przytrzymaj i puść, żeby wystartować</span>';
    }
}

function finishGameWithResults() {
    $('pause-overlay').classList.remove('active');
    if (algPauseTimeout) clearTimeout(algPauseTimeout);
    algPauseTimeout = null;
    gameState = 'idle';
    endGame();
}

function cancelGame() {
    $('pause-overlay').classList.remove('active');
    if (algPauseTimeout) clearTimeout(algPauseTimeout);
    algPauseTimeout = null;
    stopTimerDisplay();
    gameState = 'idle';
    currentGame = null;
    history.back();
}

function endGame() {
    stopTimerDisplay();
    if (!currentGame || currentGame.results.size === 0) {
        currentGame = null;
        history.back();
        return;
    }
    renderResults();
    showScreen('results-screen', false);
    history.replaceState({ screen: 'results-screen' }, '', '');
}

function renderResults() {
    const list = currentGame.resultsList();
    const times = list.map(r => r.time);
    const avg = mean(times);
    $('session-summary').innerHTML = `
        <div class="stat-row"><span class="stat-label">Przypadki</span><span class="stat-value">${list.length}</span></div>
        <div class="stat-row"><span class="stat-label">Średnia</span><span class="stat-value">${avg.toFixed(2)}s</span></div>
        <div class="stat-row"><span class="stat-label">Najlepszy</span><span class="stat-value">${Math.min(...times).toFixed(2)}s</span></div>`;
    const { column, dir } = resultsSort;
    const sorted = [...list].sort((a, b) => {
        const v = column === 'time' ? a.time - b.time : a.case.name.localeCompare(b.case.name, 'pl', { numeric: true });
        return dir === 'asc' ? v : -v;
    });
    $('results-list').innerHTML = sorted.map(r => `
        <div class="result-item" data-id="${escapeAttr(r.id)}">
            <span class="case">${caseThumb(r.case, 40)}<span>${escapeHtml(r.case.name)}</span></span>
            <span class="result-actions">
                <span class="time">${r.time.toFixed(2)}</span>
                <button class="btn-difficult-toggle ${r.difficult ? 'active' : ''}" data-id="${escapeAttr(r.id)}" title="Trudne">💩</button>
            </span>
        </div>`).join('');
    document.querySelectorAll('#results-screen .sort-btn').forEach(b => {
        b.querySelector('.sort-arrow').textContent = b.dataset.sort === column ? (dir === 'asc' ? '↑' : '↓') : '';
    });
}

function initResultsHandlers() {
    $('results-list').addEventListener('click', e => {
        const btn = e.target.closest('.btn-difficult-toggle');
        if (!btn || !currentGame) return;
        const id = btn.dataset.id;
        if (currentGame.difficultCases.has(id)) currentGame.difficultCases.delete(id);
        else currentGame.difficultCases.add(id);
        btn.classList.toggle('active');
    });
    document.querySelectorAll('#results-screen .sort-btn').forEach(b => b.addEventListener('click', () => {
        resultsSort = { column: b.dataset.sort, dir: resultsSort.column === b.dataset.sort && resultsSort.dir === 'desc' ? 'asc' : 'desc' };
        renderResults();
    }));
    $('btn-save-results').addEventListener('click', async () => {
        await currentGame.saveAll();
        currentGame = null;
        history.back();
    });
    $('btn-discard-results').addEventListener('click', async () => {
        if (!confirm('Odrzucić wyniki tej sesji?')) return;
        currentGame = null;
        history.back();
    });
}

function initGameHandlers() {
    const tap = $('game-tap-area');
    // Po dotyku przeglądarka potrafi dosłać zdarzenia myszy — ignorujemy je przez chwilę
    tap.addEventListener('touchstart', e => { e.preventDefault(); lastTouchAt = Date.now(); onGamePress(); }, { passive: false });
    tap.addEventListener('touchend', e => { e.preventDefault(); lastTouchAt = Date.now(); onGameRelease(); }, { passive: false });
    tap.addEventListener('touchcancel', () => { if (gameState === 'holding') onGameRelease(); });
    tap.addEventListener('mousedown', e => { e.preventDefault(); if (Date.now() - lastTouchAt > 800) onGamePress(); });
    tap.addEventListener('mouseup', e => { if (Date.now() - lastTouchAt > 800) onGameRelease(); });
    $('btn-pause').addEventListener('click', pauseGame);
    $('btn-pause-resume').addEventListener('click', resumeGame);
    $('btn-pause-finish').addEventListener('click', finishGameWithResults);
    $('btn-pause-cancel').addEventListener('click', cancelGame);
    document.addEventListener('keydown', e => {
        if (!$('game-screen').classList.contains('active')) return;
        if (e.code === 'Space') {
            e.preventDefault();
            if (gameState === 'paused' || e.repeat) return;
            onGamePress();
        } else if (e.code === 'Escape') {
            e.preventDefault();
            gameState === 'paused' ? resumeGame() : pauseGame();
        }
    });
    document.addEventListener('keyup', e => {
        if (e.code === 'Space' && $('game-screen').classList.contains('active')) onGameRelease();
    });
}

// ---------- Nauka ----------
function startFlashcard() {
    const cases = selectedCases();
    if (!cases.length) { alert('Wybierz przynajmniej jeden przypadek'); return; }
    flash = { cases: Game.prototype.shuffle([...cases]), index: 0, revealed: false };
    showScreen('flashcard-screen');
    showFlashcard();
}

function showFlashcard() {
    const c = flash.cases[flash.index];
    flash.revealed = false;
    $('flashcard-progress').textContent = `${flash.index + 1}/${flash.cases.length}`;
    $('flashcard-case').innerHTML = caseSVG(c, 0, 260);
    $('flashcard-name').textContent = '';
    $('flashcard-alg').innerHTML = '';
    $('flashcard-alg').classList.remove('visible');
    $('flashcard-tap-area').classList.remove('hidden');
    $('flashcard-buttons').classList.add('hidden');
}

function renderFlashcardAlg(c) {
    const alts = (c.alts || []).map(a => `<div class="fc-alt">${escapeHtml(a)}</div>`).join('');
    $('flashcard-name').textContent = c.name + (c.verify ? ' ⚠' : '');
    $('flashcard-alg').innerHTML = `
        <div class="fc-main">${escapeHtml(c.alg)}</div>
        ${alts ? `<div class="fc-alts">${alts}</div>` : ''}
        <div class="fc-setup"><span>Setup:</span> ${escapeHtml(caseSetup(c))}</div>
        ${c.notes ? `<div class="fc-notes">${escapeHtml(c.notes)}</div>` : ''}`;
}

function revealFlashcard() {
    if (!flash || flash.revealed) return;
    flash.revealed = true;
    renderFlashcardAlg(flash.cases[flash.index]);
    $('flashcard-alg').classList.add('visible');
    $('flashcard-tap-area').classList.add('hidden');
    $('flashcard-buttons').classList.remove('hidden');
}

async function flashcardAnswer(known) {
    const c = flash.cases[flash.index];
    if (c.difficult === known) {
        await setDifficult(c.id, !known);
        c.difficult = !known;
    }
    flash.index++;
    if (flash.index >= flash.cases.length) exitFlashcard(true);
    else showFlashcard();
}

async function exitFlashcard(viaButton = true) {
    if (viaButton) { history.back(); return; }   // popstate wywoła exitFlashcard(false)
    flash = null;
    await openSubset(currentSet, false);
}

function initFlashcardHandlers() {
    $('flashcard-tap-area').addEventListener('click', revealFlashcard);
    $('flashcard-case').addEventListener('click', revealFlashcard);
    $('btn-flashcard-ok').addEventListener('click', () => flashcardAnswer(true));
    $('btn-flashcard-fail').addEventListener('click', () => flashcardAnswer(false));
    $('btn-flashcard-back').addEventListener('click', () => exitFlashcard(true));
    $('btn-flashcard-edit').addEventListener('click', () => {
        if (flash) openEditModal(flash.cases[flash.index].id, 'flashcard');
    });
    document.addEventListener('keydown', e => {
        if (!$('flashcard-screen').classList.contains('active') || $('edit-modal').classList.contains('active')) return;
        if (e.code === 'Space') { e.preventDefault(); revealFlashcard(); }
        else if (flash?.revealed && e.key === 'ArrowRight') flashcardAnswer(true);
        else if (flash?.revealed && e.key === 'ArrowLeft') flashcardAnswer(false);
    });
}

// ---------- Podgląd (CLL): nauka nowego alga, wszystko od razu ----------
let preview = null;         // {cases, index}

function startPreview() {
    const cases = selectedCases();
    if (!cases.length) { alert('Wybierz przynajmniej jeden przypadek'); return; }
    preview = { cases: [...cases], index: 0 };   // kolejność jak w zestawie (po grupach)
    showScreen('preview-screen');
    showPreview();
}

function showPreview(newSetup = true) {
    const c = preview.cases[preview.index];
    $('preview-progress').textContent = `${preview.index + 1} / ${preview.cases.length}`;
    if (newSetup) $('preview-setup').textContent = caseSetup(c);   // CLL: przy każdym pokazaniu inny setup
    $('preview-case').innerHTML = caseSVG(c, 0, 160);
    $('preview-name').innerHTML = `${c.group ? `<span>${escapeHtml(c.group)} ·</span> ` : ''}${escapeHtml(c.name)}`;
    $('preview-alg').textContent = c.alg;
    $('preview-alts').innerHTML = (c.alts || []).map(a => `<div>${escapeHtml(a)}</div>`).join('');
    $('preview-notes').textContent = c.notes ? `Uwagi: ${c.notes}` : '';
    const st = stageOf(c);
    document.querySelectorAll('#preview-stage [data-stage]').forEach(b => {
        b.classList.toggle('active', b.dataset.stage === st);
        b.setAttribute('aria-checked', String(b.dataset.stage === st));
    });
    $('btn-preview-prev').disabled = preview.index === 0;
    $('btn-preview-next').textContent = preview.index === preview.cases.length - 1 ? 'Koniec' : 'Następny ›';
}

function previewStep(d) {
    if (!preview) return;
    const i = preview.index + d;
    if (i < 0) return;
    if (i >= preview.cases.length) { exitPreview(true); return; }
    preview.index = i;
    showPreview();
}

async function exitPreview(viaButton = true) {
    if (viaButton) { history.back(); return; }   // popstate wywoła exitPreview(false)
    preview = null;
    await openSubset(currentSet, false);
}

function initPreviewHandlers() {
    $('btn-preview-back').addEventListener('click', () => exitPreview(true));
    $('btn-preview-prev').addEventListener('click', () => previewStep(-1));
    $('btn-preview-next').addEventListener('click', () => previewStep(1));
    $('btn-preview-edit').addEventListener('click', () => { if (preview) openEditModal(preview.cases[preview.index].id, 'preview'); });
    $('preview-stage').addEventListener('click', async e => {
        const b = e.target.closest('[data-stage]');
        if (!b || !preview) return;
        const c = preview.cases[preview.index];
        c.stage = b.dataset.stage;
        await updateCase(c.id, { stage: c.stage });
        showPreview(false);
    });
    // przesunięcie palcem: w lewo = następny, w prawo = poprzedni
    let sx = null, sy = null;
    $('preview-screen').addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    $('preview-screen').addEventListener('touchend', e => {
        if (sx === null) return;
        const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
        sx = null;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) previewStep(dx < 0 ? 1 : -1);
    });
    document.addEventListener('keydown', e => {
        if (!$('preview-screen').classList.contains('active') || $('edit-modal').classList.contains('active')) return;
        if (e.key === 'ArrowRight' || e.code === 'Space') { e.preventDefault(); previewStep(1); }
        else if (e.key === 'ArrowLeft') previewStep(-1);
    });
}

// ---------- Niestandardowe F2L: katalog i własne przypadki z setupu ----------
let pairDraft = null;

async function loadCatalogClick() {
    const btn = $('btn-pair-catalog');
    btn.disabled = true;
    $('pair-catalog-status').textContent = 'Wczytuję katalog…';
    try {
        const r = await loadPairCatalog();
        $('pair-catalog-status').textContent = `Dodano ${r.count} przypadków${r.warnings.length ? ` (uwagi: ${r.warnings.length})` : ''}.`;
        await refreshMenu();
        await openF2L();
    } catch (e) {
        $('pair-catalog-status').textContent = `Błąd: ${e.message}`;
    }
    btn.disabled = false;
}

function openPairModal() {
    pairDraft = null;
    $('pair-setup').value = '';
    $('pair-name').value = '';
    $('pair-result').classList.add('hidden');
    $('pair-warning').classList.add('hidden');
    $('pair-save').disabled = true;
    $('pair-modal').classList.add('active');
    history.pushState({ screen: history.state?.screen, modal: 'pair' }, '', '');
    setTimeout(() => $('pair-setup').focus(), 50);
}

function closePairModal(fromHistory = false) {
    $('pair-modal').classList.remove('active');
    pairDraft = null;
    if (!fromHistory) { closingModal = true; history.back(); }
}

function pairWarn(msg) {
    $('pair-warning').textContent = msg;
    $('pair-warning').classList.toggle('hidden', !msg);
}

function calcPair() {
    const setup = $('pair-setup').value.replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
    pairWarn('');
    $('pair-save').disabled = true;
    $('pair-result').classList.add('hidden');
    if (!setup) { pairWarn('Wpisz setup.'); return; }
    const slot = Cube.slotOfSet(currentSet);
    let st;
    try { st = PairSolver.fromAlg(setup); } catch (e) { pairWarn(e.message); return; }
    $('pair-calc').disabled = true;
    $('pair-calc').textContent = 'Liczę…';
    setTimeout(() => {
        try {
            const r = PairSolver.solveAll(st, slot);
            if (!r.opt) throw new Error('nie znaleziono rozwiązania');
            if (PairSolver.len(r.opt) === 0) throw new Error(`para ${slot} jest już ułożona po tym setupie`);
            const main = r.eo || r.opt;
            const alts = [...new Set([r.opt, r.ru].filter(a => a && a !== main))];
            const L = PairSolver.len;
            pairDraft = { setup, alg: main, alts, notes: `Optymalne: ${L(r.opt)} · bez psucia EO: ${r.eo ? L(r.eo) : '—'} · RU: ${r.ru ? L(r.ru) : '—'}` };
            $('pair-image').innerHTML = Cube.caseSVG(main, currentSet, 0, 140);
            const row = (label, a) => `<div class="pair-sol"><span>${label}</span><code>${a ? `${escapeHtml(a)} <small>(${L(a)})</small>` : '—'}</code></div>`;
            $('pair-sols').innerHTML = row('Optymalne', r.opt) + row('Bez psucia EO', r.eo) + row('Tylko RU', r.ru) +
                `<div class="text-muted pair-main">Główny alg: ${r.eo ? 'bez psucia EO' : 'optymalny'}</div>`;
            const n = setCases.filter(c => c.group === 'Własne').length + 1;
            if (!$('pair-name').value) $('pair-name').value = `Własny ${n}`;
            $('pair-result').classList.remove('hidden');
            $('pair-save').disabled = false;
        } catch (e) {
            pairWarn(`Nie udało się policzyć: ${e.message}. Setup psuje za dużo (np. krzyż) — spróbuj prostszego.`);
        }
        $('pair-calc').disabled = false;
        $('pair-calc').textContent = 'Policz rozwiązania';
    }, 30);
}

async function savePair() {
    if (!pairDraft) return;
    const name = $('pair-name').value.replace(/\s+/g, ' ').trim();
    if (!name) { pairWarn('Podaj nazwę.'); return; }
    if (setCases.some(c => c.name === name)) { pairWarn('Przypadek o tej nazwie już jest.'); return; }
    const { record, warnings } = buildCase(currentSet, { name, group: 'Własne', ...pairDraft }, setCases.length);
    if (!record) { pairWarn(warnings.join(' ')); return; }
    await putCase({ ...record, importName: name });
    closePairModal();
    await openSubset(currentSet, false);
}

function initPairHandlers() {
    $('btn-pair-catalog').addEventListener('click', loadCatalogClick);
    $('btn-add-pair').addEventListener('click', openPairModal);
    $('pair-calc').addEventListener('click', calcPair);
    $('pair-save').addEventListener('click', savePair);
    $('pair-cancel').addEventListener('click', () => closePairModal());
    $('pair-setup').addEventListener('input', () => { $('pair-save').disabled = true; });
}

// ---------- Edycja ----------
let editCase = null;

async function openEditModal(id, origin) {
    editCase = await getCase(id);
    if (!editCase) return;
    editingId = id;
    editOrigin = origin;
    $('edit-modal-image').innerHTML = caseSVG(editCase, 0, 160);
    $('edit-modal-name').value = editCase.name;
    $('edit-modal-group').textContent = [setLabel(editCase.set), editCase.group].filter(Boolean).join(' · ');
    $('edit-modal-alg').value = editCase.alg;
    $('edit-modal-alts').value = (editCase.alts || []).join('\n');
    $('edit-modal-setup').textContent = caseSetup(editCase);
    $('edit-modal-notes').value = editCase.notes || '';
    $('edit-modal-difficult').checked = !!editCase.difficult;
    $('edit-modal-difficult-row').classList.toggle('hidden', editCase.set === 'cll');
    renderEditSolves(editCase);
    $('edit-modal-verify').checked = !!editCase.verify;
    $('edit-modal-warning').classList.add('hidden');
    $('edit-modal-force').classList.add('hidden');
    $('edit-modal').classList.add('active');
    history.pushState({ screen: history.state?.screen, modal: 'edit' }, '', '');
}

function closeEditModal(fromHistory = false) {
    $('edit-modal').classList.remove('active');
    editCase = null;
    if (!fromHistory) {
        closingModal = true;
        history.back();
    }
}

async function saveEdit(force = false) {
    const kind = Cube.kindOf(editCase.set);
    const alg = $('edit-modal-alg').value.replace(/\s+/g, ' ').trim();
    const alts = $('edit-modal-alts').value.split('\n').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const warn = msg => {
        $('edit-modal-warning').textContent = msg;
        $('edit-modal-warning').classList.remove('hidden');
    };
    if (!alg) { warn('Alg nie może być pusty'); return; }
    let state;
    try {
        Cube.parse(alg);
        alts.forEach(a => Cube.parse(a));
        state = Cube.caseState(editCase.caseAlg);
    } catch (e) { warn(e.message); return; }

    const changes = {
        alg, alts,
        difficult: $('edit-modal-difficult').checked,
        verify: $('edit-modal-verify').checked,
    };
    const notes = $('edit-modal-notes').value.replace(/\s+/g, ' ').trim();
    if (notes !== (editCase.notes || '')) {
        changes.notes = notes;
        changes.notesEdited = true;
    }
    if (alg !== editCase.alg || alts.join('|') !== (editCase.alts || []).join('|')) {
        changes.edited = true;
        if (editCase.verify && $('edit-modal-verify').checked === editCase.verify) changes.verify = false;
    }
    const slot = kind === 'f2l' ? Cube.slotOfSet(editCase.set) : undefined;
    if (!Cube.solves(state, alg, kind, slot)) {
        if (!force) {
            warn('Ten alg nie rozwiązuje pokazanego przypadku. „Zapisz mimo to” zmieni obrazek na przypadek z nowego alga.');
            $('edit-modal-force').classList.remove('hidden');
            return;
        }
        changes.caseAlg = alg;
        changes.setup = '';
        state = Cube.caseState(alg);
    }
    const badAlt = alts.find(a => !Cube.solves(state, a, kind, slot));
    if (badAlt && !force) {
        warn(`Alternatywa „${badAlt}” nie rozwiązuje tego przypadku.`);
        $('edit-modal-force').classList.remove('hidden');
        return;
    }
    const newName = $('edit-modal-name').value.replace(/\s+/g, ' ').trim();
    if (!newName) { warn('Nazwa nie może być pusta'); return; }
    if (newName !== editCase.name) {
        try {
            const renamed = await renameCase(editingId, newName);
            renameInSelection(editCase.set, editingId, renamed.id);
            if (flash) flash.cases.forEach(c => { if (c.id === editingId) { c.id = renamed.id; c.name = newName; } });
            if (preview) preview.cases.forEach(c => { if (c.id === editingId) { c.id = renamed.id; c.name = newName; } });
            editingId = renamed.id;
        } catch (e) { warn(e.message); return; }
    }
    const updated = await updateCase(editingId, changes);
    if (preview && editOrigin === 'preview') {
        const i = preview.cases.findIndex(c => c.id === editingId || c.id === editCase.id);
        if (i >= 0) { preview.cases[i] = { ...preview.cases[i], ...updated }; if (i === preview.index) showPreview(); }
    }
    if (flash && editOrigin === 'flashcard') {
        const i = flash.cases.findIndex(c => c.id === editingId);
        if (i >= 0) {
            flash.cases[i] = { ...flash.cases[i], ...updated };
            if (i === flash.index && flash.revealed) $('flashcard-name').textContent = updated.name;
            if (i === flash.index) {
                $('flashcard-case').innerHTML = caseSVG(flash.cases[i], 0, 260);
                if (flash.revealed) renderFlashcardAlg(flash.cases[i]);
            }
        }
    }
    closeEditModal();
    if (editOrigin === 'stats') renderStatsTab(currentStatsTab);
}

function renameInSelection(set, oldId, newId) {
    const key = `selection:${set}`;
    const sel = JSON.parse(localStorage.getItem(key) || 'null');
    if (sel) localStorage.setItem(key, JSON.stringify(sel.map(id => (id === oldId ? newId : id))));
}

async function deleteEditedCase() {
    const c = editCase;
    const n = (c.results || []).length;
    const extra = c.derived ? '\n\nTo przypadek wygenerowany automatycznie — wróci przy następnym imporcie.' : '';
    if (!confirm(`Usunąć „${c.name}” (${setLabel(c.set)})${n ? ` razem z wynikami (${n})` : ''}?${extra}`)) return;
    await deleteCase(c.id);
    const origin = editOrigin;
    closeEditModal();
    if (flash && origin === 'flashcard') {
        const i = flash.cases.findIndex(x => x.id === c.id);
        if (i >= 0) flash.cases.splice(i, 1);
        if (!flash.cases.length) { exitFlashcard(true); return; }
        if (flash.index >= flash.cases.length) flash.index = flash.cases.length - 1;
        showFlashcard();
    } else if (preview && origin === 'preview') {
        const i = preview.cases.findIndex(x => x.id === c.id);
        if (i >= 0) preview.cases.splice(i, 1);
        if (!preview.cases.length) { exitPreview(true); return; }
        if (preview.index >= preview.cases.length) preview.index = preview.cases.length - 1;
        showPreview();
    } else if (origin === 'stats') {
        renderStatsTab(currentStatsTab);
    }
}

function initEditModal() {
    $('edit-modal-delete').addEventListener('click', deleteEditedCase);
    $('edit-modal-save').addEventListener('click', () => saveEdit(false));
    $('edit-modal-force').addEventListener('click', () => saveEdit(true));
    $('edit-modal-cancel').addEventListener('click', () => closeEditModal());
    $('edit-modal').addEventListener('click', e => { if (e.target.id === 'edit-modal') closeEditModal(); });
    ['edit-modal-alg', 'edit-modal-alts'].forEach(id => $(id).addEventListener('input', () => {
        $('edit-modal-warning').classList.add('hidden');
        $('edit-modal-force').classList.add('hidden');
    }));
}

// ---------- Statystyki ----------
// CLL: ostatnie ułożenia przypadku w scramblerze (w oknie edycji)
async function renderEditSolves(c) {
    const box = $('edit-modal-solves');
    box.classList.add('hidden');
    if (c.set !== 'cll') return;
    const list = (await getSolves('c2')).filter(x => x.cll && (x.cll.id ? x.cll.id === c.id : x.cll.name === c.name));
    if (editCase !== c && editCase?.id !== c.id) return;
    const t = x => (x.penalty === 'dnf' ? 'DNF' : (x.time + (x.penalty === 2 ? 2 : 0)).toFixed(2) + (x.penalty === 2 ? '+' : ''));
    const d = x => new Date(x.date).toLocaleDateString('pl-PL', { day: 'numeric', month: 'numeric' });
    box.innerHTML = `<div class="field-label">Ułożenia w scramblerze (${list.length})</div>` + (list.length
        ? `<div class="edit-solves-list">${list.slice(-20).reverse().map(x =>
            `<span class="${x.miss ? 'miss' : ''}">${x.miss ? '✗ ' : ''}${t(x)} <small>${d(x)}</small></span>`).join('')}</div>`
        : '<div class="text-muted">Brak — ćwicz w Scramblerze → CLL.</div>');
    box.classList.remove('hidden');
}

let currentStatsTab = 'global';
const statsSort = {};

async function showStats() {
    const sets = sortSets(await getSets());
    $('stats-tabs').innerHTML = [['global', 'Ogólne'], ...sets.map(s => [s, setLabel(s)]), ['scrambler', 'Scrambler']]
        .map(([k, l]) => `<button class="stats-tab ${k === currentStatsTab ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('');
    if (!['global', 'scrambler'].includes(currentStatsTab) && !sets.includes(currentStatsTab)) currentStatsTab = 'global';
    showScreen('stats-screen');
    renderStatsTab(currentStatsTab);
}

let statsFilter = null;

async function renderStatsTab(tab) {
    currentStatsTab = tab;
    document.querySelectorAll('#stats-tabs .stats-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
    if (tab === 'global') {
        $('stats-panel').innerHTML = await renderGlobalStats();
        return;
    }
    if (tab === 'scrambler') {
        $('stats-panel').innerHTML = await Scr.renderStatsPanel();
        return;
    }
    const analysis = analyzeSet(await loadCasesFor(tab));
    $('stats-panel').innerHTML = renderSetStats(tab, analysis);
    applyStatsFilter();
    const s = statsSort[tab];
    if (s) sortStatsTable(s.index, s.dir);
}

function applyStatsFilter() {
    const rows = document.querySelectorAll('#stats-panel .case-row');
    document.querySelectorAll('#stats-panel [data-filter-cat]').forEach(b =>
        b.classList.toggle('active', b.dataset.filterCat === statsFilter));
    if (!statsFilter) { rows.forEach(r => r.classList.remove('hidden')); return; }
    const ids = new Set();
    loadCasesFor(currentStatsTab).then(cases => {
        analyzeSet(cases).details.filter(d => matchesCategory(d, statsFilter)).forEach(d => ids.add(d.id));
        rows.forEach(r => r.classList.toggle('hidden', !ids.has(r.dataset.id)));
    });
}

function sortStatsTable(index, dir) {
    const table = document.querySelector('#stats-panel .cases-table');
    if (!table) return;
    const th = table.querySelectorAll('th')[index];
    const type = th.dataset.sort;
    const rows = [...table.tBodies[0].rows];
    rows.sort((a, b) => {
        let va = a.cells[index], vb = b.cells[index];
        let r;
        if (type === 'num') {
            const x = parseFloat(va.dataset.v), y = parseFloat(vb.dataset.v);
            if (isNaN(x) && isNaN(y)) r = 0; else if (isNaN(x)) return 1; else if (isNaN(y)) return -1; else r = x - y;
        } else {
            r = va.textContent.localeCompare(vb.textContent, 'pl', { numeric: true });
        }
        return dir === 'asc' ? r : -r;
    });
    rows.forEach(r => table.tBodies[0].appendChild(r));
    table.querySelectorAll('th').forEach((h, i) => h.classList.toggle('sorted', i === index));
}

function initStatsHandlers() {
    $('stats-tabs').addEventListener('click', e => {
        const t = e.target.closest('[data-tab]');
        if (t) { statsFilter = null; renderStatsTab(t.dataset.tab); }
    });
    $('stats-panel').addEventListener('click', e => {
        const badge = e.target.closest('[data-filter-cat]');
        if (badge) {
            statsFilter = statsFilter === badge.dataset.filterCat ? null : badge.dataset.filterCat;
            applyStatsFilter();
            return;
        }
        const th = e.target.closest('th[data-sort]');
        if (th) {
            const index = [...th.parentNode.children].indexOf(th);
            const prev = statsSort[currentStatsTab];
            const dir = prev && prev.index === index && prev.dir === 'desc' ? 'asc' : 'desc';
            statsSort[currentStatsTab] = { index, dir };
            sortStatsTable(index, dir);
            return;
        }
        const row = e.target.closest('.case-row');
        if (row) openEditModal(row.dataset.id, 'stats');
    });
}

// ---------- Import / Export ----------
function initImportHandlers() {
    $('import-file').addEventListener('change', async e => {
        const file = e.target.files[0];
        if (!file) return;
        const status = $('import-status');
        status.innerHTML = 'Importuję…';
        try {
            const res = await importFile(file, async stale => {
                const list = stale.map(c => {
                    const n = (c.results || []).length;
                    return `• ${setLabel(c.set)} ${c.name}${n ? ` (wyniki: ${n})` : ''}`;
                }).join('\n');
                return confirm(`Tych przypadków nie ma już w pliku:\n\n${list}\n\nUsunąć je razem z wynikami?`);
            });
            svgCache.clear();
            const counts = Object.entries(res.counts).map(([s, n]) => `<li>${setLabel(s)}: ${n}</li>`).join('');
            const warns = res.warnings.length
                ? `<details class="import-warnings"><summary>Uwagi (${res.warnings.length})</summary><ul>${res.warnings.map(w => `<li>${escapeHtml(w)}</li>`).join('')}</ul></details>`
                : '';
            status.innerHTML = `<p class="import-ok">Zaimportowano</p><ul class="import-counts">${counts}</ul>
                ${res.toVerify ? `<p>⚠ Do weryfikacji: ${res.toVerify}</p>` : ''}
                ${res.removed.length ? `<p>Usunięte: ${res.removed.map(c => `${setLabel(c.set)} ${escapeHtml(c.name)}`).join(', ')}</p>` : ''}
                ${res.kept ? `<p>Pozostawione (brak w pliku): ${res.kept}</p>` : ''}${warns}`;
            refreshMenu();
        } catch (err) {
            status.innerHTML = `<p class="import-error">Błąd: ${escapeHtml(err.message)}</p>`;
        }
        e.target.value = '';
    });
}

// ---------- Inne ----------
function applyTheme(theme) {
    if (theme === 'light') document.documentElement.setAttribute('data-theme', 'light');
    else document.documentElement.removeAttribute('data-theme');
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg-primary').trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
}

function initMenuHandlers() {
    applyTheme(localStorage.getItem('theme'));
    $('theme-toggle').addEventListener('click', () => {
        const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
        localStorage.setItem('theme', next);
        applyTheme(next);
    });
    $('btn-pll').addEventListener('click', () => openSubset('pll'));
    $('btn-oll').addEventListener('click', () => openSubset('oll'));
    $('btn-cll').addEventListener('click', () => openSubset('cll'));
    $('btn-f2l').addEventListener('click', openF2L);
    $('btn-import').addEventListener('click', () => { $('import-status').innerHTML = ''; showScreen('import-screen'); });
    $('btn-export').addEventListener('click', async () => {
        if (!(await getSets()).length) { alert('Brak danych do eksportu'); return; }
        exportToExcel();
    });
    $('btn-stats').addEventListener('click', showStats);
    $('btn-help').addEventListener('click', () => {
        $('help-modal').classList.add('active');
        history.pushState({ screen: history.state?.screen, modal: 'help' }, '', '');
    });
    const closeHelp = () => { $('help-modal').classList.remove('active'); closingModal = true; history.back(); };
    $('help-modal-close').addEventListener('click', closeHelp);
    $('help-modal-close-x').addEventListener('click', closeHelp);
    document.querySelectorAll('.btn-logo').forEach(b => b.addEventListener('click', goToMenu));
    document.querySelectorAll('.btn-back').forEach(b => b.addEventListener('click', () => history.back()));
}

async function init() {
    await initDB();
    initHistoryNavigation();
    initMenuHandlers();
    initSubsetHandlers();
    initGameHandlers();
    initResultsHandlers();
    initFlashcardHandlers();
    initPreviewHandlers();
    initPairHandlers();
    Recog.init();
    initEditModal();
    initStatsHandlers();
    initImportHandlers();
    Scr.init();
    refreshMenu();
}

document.addEventListener('DOMContentLoaded', init);
