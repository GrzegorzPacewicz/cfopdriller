// IndexedDB: jeden store 'cases' — każdy przypadek to {id, set, name, group, caseAlg, alg, alts, setup, notes, results, ...}
const DB_NAME = 'cfopdriller';
const DB_VERSION = 1;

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
    return renamed;
}

function clearAllData() {
    return reqPromise(db.transaction('cases', 'readwrite').objectStore('cases').clear());
}
