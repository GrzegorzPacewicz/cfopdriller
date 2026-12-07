// Sesja treningowa: losowa kolejność, losowy AUF (tylko PLL), jeden czas na przypadek
class Game {
    constructor(cases, { randomAuf = false } = {}) {
        this.cases = this.shuffle([...cases]).map(c => ({
            ...c,
            auf: randomAuf ? Math.floor(Math.random() * 4) : 0,
        }));
        this.index = 0;
        this.results = new Map();
        this.startTime = null;
        this.isTiming = false;
        this.elapsed = 0;
        this.originalDifficult = new Set(cases.filter(c => c.difficult).map(c => c.id));
        this.difficultCases = new Set(this.originalDifficult);
    }

    shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    current() {
        return this.cases[this.index] || null;
    }

    progress() {
        return `${Math.min(this.index + 1, this.cases.length)}/${this.cases.length}`;
    }

    startTimer() {
        this.startTime = performance.now();
        this.elapsed = 0;
        this.isTiming = true;
    }

    stopTimer() {
        if (!this.isTiming) return null;
        this.elapsed = (performance.now() - this.startTime) / 1000;
        this.isTiming = false;
        return this.elapsed;
    }

    pauseTimer() {
        if (!this.isTiming) return;
        this.elapsed = (performance.now() - this.startTime) / 1000;
        this.isTiming = false;
    }

    resumeTimer() {
        if (this.isTiming) return;
        this.startTime = performance.now() - this.elapsed * 1000;
        this.isTiming = true;
    }

    currentTime() {
        return this.isTiming ? (performance.now() - this.startTime) / 1000 : this.elapsed;
    }

    saveResult(time) {
        const c = this.current();
        if (c && time >= 0.2) this.results.set(c.id, Math.round(time * 100) / 100);
    }

    next() {
        this.index++;
        return this.index < this.cases.length;
    }

    isFinished() {
        return this.index >= this.cases.length;
    }

    average() {
        if (!this.results.size) return null;
        return mean([...this.results.values()]);
    }

    resultsList() {
        return [...this.results].map(([id, time]) => {
            const c = this.cases.find(x => x.id === id);
            return { id, case: c, time, difficult: this.difficultCases.has(id) };
        });
    }

    async saveAll() {
        for (const [id, time] of this.results) await appendResult(id, time);
        for (const id of this.difficultCases) if (!this.originalDifficult.has(id)) await setDifficult(id, true);
        for (const id of this.originalDifficult) if (!this.difficultCases.has(id)) await setDifficult(id, false);
        saveDailyStats([...this.results.values()]);
    }
}
