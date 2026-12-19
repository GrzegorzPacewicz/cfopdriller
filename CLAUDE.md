# CFOP Driller

PWA do treningu szybkości algorytmów CFOP (F2L/OLL/PLL). Siostrzany projekt BLD AlgDriller (repo bldtrainer) — ten sam stack, styl i przebieg.

## Stack
- Vanilla JS/CSS/HTML
- IndexedDB (store `cases`), localStorage (ustawienia, wybór przypadków, statystyki dzienne)
- xlsx.js z CDN (import/eksport)
- Service Worker (network-first)

## Struktura
- `index.html` — ekrany + modal edycji + modal pomocy
- `css/style.css` — style z BLD AlgDriller + sekcja „CFOP Driller” na końcu
- `js/cube.js` — model kostki (naklejki), parser notacji, `caseState`, walidacja (`solves`), `mirrorY2`, rysowanie SVG
- `js/db.js` — IndexedDB
- `js/import.js` — import/eksport Excel, przełożenie tylnych slotów
- `js/stats.js` — ao5/ao12, kategorie, render statystyk; `withScrResults` / `loadCasesFor` — CLL: `results` z ułożeń scramblera `c2` (wszystkie sesje, bez pomyłek i DNF, +2 doliczane; stare wyniki z drillera pomijane), `scr {all, session, misses, missRate, missStreak, clean5}`; `stageOf`, `readyToMaster`
- `js/game.js` — sesja treningowa (Game)
- `js/app.js` — UI, nawigacja (history/Android back), nauka, edycja
- `js/lib/min2phase.js` — solver (cs0x7f, MIT), używany przez scrambler
- `js/pairsolver.js` — solver pary F2L (moduł `PairSolver`): model elementów jak w scrambler.js, IDA* z tablicą krzyża (24^4) i par (576 na slot); zachowuje krzyż i sloty ułożone przed algiem; zestawy ruchów `all` / `eo` (bez ćwierćobrotów F/B; krawędzie śledzone muszą mieć dobre EO) / `ru`; `fromAlg(setup)` (tylko U R F D L B), `solveAll(st, slot)` → {opt, eo, ru, closed}
- `data/f2l-niestandardowe.json` — katalog niestandardowych F2L (zestawy `f2l_FR_niestandardowe`, `f2l_FL_niestandardowe`, po 126 przypadków; generator: `cd tools && node pair-catalog.js && node pair-records.js`), wczytywany przyciskiem na ekranie slotów (`loadPairCatalog` w import.js)
- `js/cube2.js` — 2x2 (moduł `Cube2`): narożniki w konwencji Kociemby, ruchy R/U/F (DBL stały), optymalny solver IDA* (heurystyki: permutacja 5040, orientacja 729), losowy stan, pierwsza warstwa (BFS po DFR/DLF/DRB), `fromStickers` (z modelu Cube)
- `js/recog.js` — tryb Rozpoznawanie (moduł `Recog`): obrazek → grupa → przypadek na czas; wyniki w polu przypadku `recog` [{t, ok, d}] (max 50); tryb `localStorage recogMode` (round/cont; ciągły: `pickNext`, pomyłki w `run.retry` wracają po 3–5 przypadkach); color neutral: `localStorage recogCN`, `Cube.randomColorMap()` (jeden z 24 obrotów) + `Cube.recolor(svg, map)`
- `js/scrambler.js` — losowy stan (krzyż/sloty ułożone, reszta losowa z zachowaniem parzystości i orientacji), facelety Kociemby, scramble = odwrotność rozwiązania min2phase, siatka SVG (`netSVG`, pokazywana po kliknięciu „Scramble”, `localStorage scrNet`)
- `js/scrambler-ui.js` — ekran Scramblera (moduł `Scr`): timer przytrzymaj-i-puść, inspekcja, statystyki; IndexedDB store `solves` {id, variant, time, scramble, date, sessionId}, store `sessions` {id, variant, name, created, lastUsed, auto}

## Scrambler
- Trzymanie: żółty U, zielony F (biały krzyż na dole) — inne niż w drillerze (pomarańczowy F)
- Historia scramble’i w sesji (max 50): „← Poprzedni” / „Następny →” nad scramblem; następny po końcu historii generuje nowy
- Sesje: osobne per wariant; `resolveSession` — jeśli bieżąca sesja nie była używana dziś, przełącza na dzisiejszą sesję auto (tworzy ją); stare ułożenia bez `sessionId` migrowane do sesji dziennych; scalanie = ułożenia do najstarszej sesji, reszta usunięta
- Kary: `solve.penalty` = 0 | 2 | 'dnf'; `effTime` (DNF = Infinity), ao5/ao12 bez najlepszego i najgorszego (1 DNF odpada, 2+ = DNF), mo3 z DNF = DNF, średnia i best tylko z udanych
- UI scramblera: cele dotyku min. 44×44 px, pola formularzy 16 px
- Układ (v2.11): pasek `#btn-scr-pill` (podsumowanie ustawień) + ⚙ otwierają panel `#scr-sheet` (warianty w dwóch rzędach: Cross / krzyż ułożony, rodzaj scramble’a, długość, przełączniki `role=switch` z `aria-checked`); strzałki `#btn-scr-prev/next` przy scramblu; `#scr-bottom` jak w csTimerze: podsumowanie z nazwą sesji + ⋯ (w menu `#scr-session` i akcje sesji) u góry, `.scr-grid` = tabela `#scr-stats` z lewej, podsumowanie i lista czasów z prawej (v2.13, bez zwijania); obecna wartość = rekord → `td.pb` (zielona); `#scr-aos` ukryte (v2.14); pasek kar bez OK — ponowne dotknięcie +2/DNF cofa (v3.7); „stop po…” tylko gdy nie „całej kostce”; CLL: bez linii „Poprzedni”, lista #/czas/CLL
- Tryby (`VARIANTS[v].mode`): `cross` — pełny losowy stan, warianty `c0` (krzyż), `c1` (+1 para), `xc` (XCross), `cf` (cały F2L); `f2l` — `cross` (krzyż ułożony, klucz zachowany dla starych danych), `l2s`, `ls`
- Solver krzyża w scrambler.js: ruchy na poziomie elementów (Kociemba), tablica odległości krzyża 24^4, optymalny krzyż = zejście po tablicy; XCross = IDA* (max(krzyż, para slotu)), najkrótszy z 4 slotów. `generate(variant, want)` — `want` = długość (pierwsza z `LENGTHS` = „ta lub krótsza”), losowanie z odrzucaniem; wynik ma `hint {kind, slot, moves}`
- Krótki scramble (`generate(v, want, true)` → `generateShort`): losowe ruchy od ułożonego krzyża (`c0`, `c1`) albo F2L (`xc`, `cf`), śledzone tylko znane elementy, odrzucanie aż długość optimum pasuje; siatka z `partialFacelets` (nieznane = `X`, szare)
- 2x2 w scramblerze: tryb `2x2`, warianty `p2` (pełny, ≥4 ruchy), `c2` (CLL; `Scrambler.setCllCases(list, pick)` — `pick` = talia z ekranu scramblera; źródło `localStorage scrCllGroups`: grupy lub `__learn` / `__mastered` (etap) / `__miss`; hint po zatrzymaniu; ułożenie zapisuje `cll {id, name, group, alg}` i `miss`), `l2` (pierwsza warstwa, `LENGTHS.layer`)
- Talia CLL (`pickCll` w scrambler-ui.js): `localStorage scrCllDeck` {key = sesja|źródło|wagi, cards: [id]}, losowanie bez powtórzeń, nowa po wyczerpaniu; kopie przypadku: wolny wg σ średnich z 5 ostatnich ułożeń (z > 0,5 ×2, > 1 ×3, > 1,5 ×4; <2 ułożeń ×2), niestabilny (`analyzeSet`) +1 — oba tylko przy `scrCllWeighted`; na liście pomyłek +2. Pomyłka: `missQueue` w pamięci, wraca po 2–3 ułożeniach (`solveCount`)
- Pomyłki CLL liczone z historii ułożeń (`withScrResults`, `scr.missStreak`): pomyłka → na liście, znika po `MISS_CLEAR` (5) poprawnych z rzędu (DNF nie liczy się)
- localStorage: `scrShort` (on/off), `scrVariant`, `scrVariant:{mode}`, `scrLen:{cross|xcross}`, `scrSolWhen` (before/after); ułożenie zapisuje `opt` (długość optimum)

## Model kostki (cube.js)
- Współrzędne: x → R, y → U, z → F. Naklejka: `p` (pozycja kostki), `n` (normalna), `hp`/`hn` (miejsce docelowe; kolor = `hn`)
- Kolory: U żółty, F pomarańczowy, R niebieski, L zielony, B czerwony, D biały
- `caseState(alg)` — stan, który alg rozwiązuje. Poprawnie obsługuje obroty (`y`, `x`, `d`…) w środku alga. NIE używać „odwrotność alga + normalizacja” — dla algów z obrotami daje zły stan
- `setupFromAlg(alg)` — setup ze standardowego chwytu (z prefiksem obrotu, jeśli alg ma obroty netto)
- `solves(state, alg, kind)` — sprawdzenie funkcjonalne z tolerancją AUF (pll: też AUF po; oll: F2L + orientacja; f2l: F2L)
- `mirrorY2(alg)` — R↔L, F↔B, r↔l, f↔b; M, S, x, z odwrócone. FR → BL, FL → BR
- Widok 3D F2L: rzut ortogonalny, azymut 45°, elewacja 22° (`ELEVATION`); kostka zawsze w standardowym chwycie, sloty prawe z prawej, lewe z lewej
- `mirrorLR(alg)` — odbicie lustrzane: R↔L, r↔l, wszystkie ruchy odwrócone poza M i x. FR → FL (uzupełnia brakujące FL przy imporcie)

## Dane przypadku
`{id: "set|nazwa", set, name, group, caseAlg, alg, alts[], setup, notes, order, results[], difficult, lastTrainedAt, derived, edited, verify}`
- `caseAlg` definiuje obrazek; `alg` to alg wyświetlany/trenowany (zwykle równe)
- `importName` — nazwa z arkusza; po zmianie nazwy w aplikacji (`renameCase`, nowe `id`) import dopasowuje po niej
- Import synchronizuje: w zestawach obecnych w pliku przypadki spoza pliku są usuwane po potwierdzeniu (`confirmDelete`)
- `derived` — przypadek wygenerowany automatycznie (FL z lustra, BR/BL); `edited` — alg poprawiony ręcznie; `notesEdited` — uwagi poprawione ręcznie (re-import nie nadpisuje uwag ani flagi `verify`)

## CLL w drillerze
- Bez treningu na czas i Nauki (ćwiczenie w scramblerze); ekran CLL: Podgląd (`#preview-screen`, `startPreview` — setup/obrazek/alg/alternatywy/uwagi od razu, nowy setup przy każdym pokazaniu), Rozpoznawanie, Statystyki
- Etap nauki: pole przypadku `stage` = new | learning | mastered (brak = new), zachowywane przy imporcie; chipsy etapu na ekranie wyboru, kropki w ręcznym wyborze
- `renameCase` dla CLL przepisuje `cll.id/name` w ułożeniach scramblera
- Nazwa zestawu: „CLL”

## Niestandardowe F2L
- `Cube.isPairSet(set)` — zestawy `f2l_XX_niestandardowe`; `Cube.solves(state, alg, 'f2l', slot)` — wymagane: krzyż, slot docelowy i sloty ułożone w stanie (otwarte mogą się zmienić); import i edycja przekazują slot dla wszystkich F2L (dla zwykłych przypadków bez zmian)
- Obrazek (`isoSVG(state, slot, size, pair)`): kolorowe tylko krzyż, środki (bez górnego) i elementy pary slotu docelowego; przy size ≥ 100 obok mała kostka od tyłu (stan po `y2`, ten sam rzut), miniatury tylko przód
- Główny alg: najkrótszy bez psucia EO, inaczej optymalny; alternatywy: optymalny, RU; uwagi z długościami. Własne przypadki: grupa „Własne”, setup użytkownika (`#pair-modal`, `calcPair`/`savePair` w app.js); katalog przy ponownym wczytaniu zachowuje „Własne”

## Zestawy
`cll` (2x2: `Cube.kindOf` = 'cll', `caseState2` — normalizacja po warstwie D z narożników, `cornersSolved` — tylko narożniki, dowolny obrót; obrazek `top2SVG`; setup = losowo jedno z `Cube2.solveVaried` (optymalne i o 1–2 ruchy dłuższe, odwrócone) — inny przy każdym pokazaniu; trening: setup domyślnie wł., obrazek ukryty do zatrzymania (`localStorage hideImage:cll`, `hideImage()` w app.js)), `pll`, `oll`, `f2l_FR`, `f2l_FL`, `f2l_BR`, `f2l_BL`, rozszerzenia `f2l_XX_nazwa`

## UI Flow
1. Menu → F2L (wybór slotu) / OLL / PLL
2. Wybór przypadków: kategorie, grupy (chipsy), ręczny wybór (siatka miniatur); Start / Nauka
3. Gra: setup w treningu wył. → odliczanie, timer startuje sam; wł. (`localStorage setupMode:{set}`, domyślnie F2L) → setup pod obrazkiem; start: przytrzymaj ≥ `HOLD_MS` (300 ms) i puść (stany awaitingStart → holding → timing). Tap/spacja zatrzymuje, nazwa + alg widoczne w pauzie
4. Wyniki → Zapisz/Odrzuć

## Uruchomienie lokalne
```bash
npx serve .
```

## Deploy
GitHub Pages + Cloudflare subdomain: `cfopdriller.grzegorzpacewicz.pl` (CNAME)

## Wydanie nowej wersji
- Wersja i data w `index.html` (`<div class="version">`)
- Wpis w Changelog w `README.md`
- Po zmianie pliku JS/CSS podbij `?v=N` w `index.html` i w `ASSETS` w `sw.js` (oraz `CACHE_NAME`)
- README i modal pomocy aktualizuj przy nowych funkcjach
