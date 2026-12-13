// IndexedDB: jeden store 'cases' — każdy przypadek to {id, set, name, group, caseAlg, alg, alts, setup, notes, results, ...}
const DB_NAME = 'cfopdriller';
const DB_VERSION = 3;

let db = null;

function initDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => { db = request.result; resolve(db); };
        request.onupgradeneeded = (e) => {
            const database = e.target.result;
            if (!database.objectStoreNames.contains('cases')) {
                const store = database.createObjectStore('cases', { keyPath: 'id' });
                store.createIndex('set', 'set', { unique: false });
            }
            if (!database.objectStoreNames.contains('solves')) {
                const solves = database.createObjectStore('solves', { keyPath: 'id', autoIncrement: true });
                solves.createIndex('variant', 'variant', { unique: false });
            }
            if (!database.objectStoreNames.contains('sessions')) {
                const sessions = database.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true });
                sessions.createIndex('variant', 'variant', { unique: false });
            }
        };
    });
}

function caseId(set, name) {
    return `${set}|${name}`;
}

function reqPromise(request) {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function getAllCases() {
    return reqPromise(db.transaction('cases', 'readonly').objectStore('cases').getAll());
}

async function getCasesBySet(set) {
    const list = await reqPromise(db.transaction('cases', 'readonly').objectStore('cases').index('set').getAll(set));
    return list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

function getCase(id) {
    return reqPromise(db.transaction('cases', 'readonly').objectStore('cases').get(id));
}

function putCase(c) {
    return reqPromise(db.transaction('cases', 'readwrite').objectStore('cases').put(c));
}

async function getSets() {
    const all = await getAllCases();
    return [...new Set(all.map(c => c.set))];
}

// Zapis importu: zachowuje wyniki, flagę "trudne" i ręczne edycje algów
function saveImportedCases(cases) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction('cases', 'readwrite');
        const store = tx.objectStore('cases');
        cases.forEach(newCase => {
            const getReq = store.get(newCase.id);
            getReq.onsuccess = () => {
                const existing = getReq.result;
                if (existing) {
                    newCase.results = existing.results || [];
                    newCase.difficult = !!existing.difficult;
                    newCase.lastTrainedAt = existing.lastTrainedAt;
                    if (existing.stage) newCase.stage = existing.stage;
                    if (existing.notesEdited) {
                        // Uwagi poprawione w aplikacji wygrywają z arkuszem i z automatycznymi
                        newCase.notes = existing.notes;
                        newCase.verify = !!existing.verify;
                        newCase.notesEdited = true;
                    }
                    if (existing.edited && newCase.derived) {
                        // Ręcznie poprawiony przypadek przełożony automatycznie — zostaje wersja użytkownika
                        newCase.alg = existing.alg;
                        newCase.alts = existing.alts;
                        newCase.caseAlg = existing.caseAlg;
                        newCase.edited = true;
                        newCase.verify = false;
                        newCase.notes = existing.notes;
                    }
                }
                store.put(newCase);
            };
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

async function updateCase(id, changes) {
    const c = await getCase(id);
    if (!c) throw new Error('Nie znaleziono przypadku');
    Object.assign(c, changes, { updatedAt: Date.now() });
    await putCase(c);
    return c;
}

async function appendResult(id, time) {
    const c = await getCase(id);
    if (!c) return;
    c.results = c.results || [];
    c.results.push(time);
    c.lastTrainedAt = Date.now();
    c.updatedAt = c.lastTrainedAt;
    await putCase(c);
}

function setDifficult(id, difficult) {
    return updateCase(id, { difficult });
}

function deleteCase(id) {
    return reqPromise(db.transaction('cases', 'readwrite').objectStore('cases').delete(id));
}

function deleteCases(ids) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction('cases', 'readwrite');
        const store = tx.objectStore('cases');
        ids.forEach(id => store.delete(id));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

// Zmiana nazwy = nowy klucz; wyniki i reszta danych przechodzą na nowy rekord
async function renameCase(id, newName) {
    const c = await getCase(id);
    if (!c) throw new Error('Nie znaleziono przypadku');
    const newId = caseId(c.set, newName);
    if (newId === id) return c;
    if (await getCase(newId)) throw new Error(`Przypadek „${newName}” już istnieje w tym zestawie`);
    const renamed = { ...c, id: newId, name: newName, importName: c.importName || c.name, updatedAt: Date.now() };
    await new Promise((resolve, reject) => {
        const tx = db.transaction('cases', 'readwrite');
        const store = tx.objectStore('cases');
        store.delete(id);
        store.put(renamed);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
    // CLL: ułożenia ze scramblera przechodzą na nową nazwę (statystyki przypadku)
    if (c.set === 'cll') {
        for (const x of await getSolves('c2')) {
            if (x.cll && (x.cll.id === id || (!x.cll.id && x.cll.name === c.name))) await putSolve({ ...x, cll: { ...x.cll, id: newId, name: newName } });
        }
    }
    return renamed;
}

// ---------- Scrambler: ułożenia ----------
function addSolve(solve) {
    return reqPromise(db.transaction('solves', 'readwrite').objectStore('solves').add(solve));
}

async function getSolves(variant) {
    const list = await reqPromise(db.transaction('solves', 'readonly').objectStore('solves').index('variant').getAll(variant));
    return list.sort((a, b) => a.date - b.date);
}

function deleteSolve(id) {
    return reqPromise(db.transaction('solves', 'readwrite').objectStore('solves').delete(id));
}

function putSolve(solve) {
    return reqPromise(db.transaction('solves', 'readwrite').objectStore('solves').put(solve));
}

// ---------- Scrambler: sesje {id, variant, name, created, auto} ----------
async function getSessions(variant) {
    const list = await reqPromise(db.transaction('sessions', 'readonly').objectStore('sessions').index('variant').getAll(variant));
    return list.sort((a, b) => a.created - b.created);
}

function getSession(id) {
    return reqPromise(db.transaction('sessions', 'readonly').objectStore('sessions').get(id));
}

function addSession(session) {
    return reqPromise(db.transaction('sessions', 'readwrite').objectStore('sessions').add(session));
}

function putSession(session) {
    return reqPromise(db.transaction('sessions', 'readwrite').objectStore('sessions').put(session));
}

// Usuwa sesję razem z jej ułożeniami
function deleteSessionWithSolves(sessionId, solveIds) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(['sessions', 'solves'], 'readwrite');
        tx.objectStore('sessions').delete(sessionId);
        solveIds.forEach(id => tx.objectStore('solves').delete(id));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

// Scala sesje: ułożenia przechodzą do `targetId`, pozostałe sesje są usuwane
function mergeSessions(targetId, name, otherIds, solves) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(['sessions', 'solves'], 'readwrite');
        const sessions = tx.objectStore('sessions');
        const req = sessions.get(targetId);
        req.onsuccess = () => {
            sessions.put({ ...req.result, name, auto: false });
            otherIds.forEach(id => sessions.delete(id));
        };
        const store = tx.objectStore('solves');
        solves.filter(s => otherIds.includes(s.sessionId)).forEach(s => store.put({ ...s, sessionId: targetId }));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

function clearAllData() {
    return reqPromise(db.transaction('cases', 'readwrite').objectStore('cases').clear());
}
