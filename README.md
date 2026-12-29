# CFOP Driller

PWA do treningu szybkości algorytmów CFOP (F2L, OLL, PLL) na Rubika 3x3 — z obrazkami przypadków generowanymi z algorytmów.

**Live:** https://cfopdriller.grzegorzpacewicz.pl

## Funkcje

- Import algorytmów z Excela (.xlsx), eksport ze statystykami
- Obrazki przypadków generowane z algów (symulacja kostki) — działa offline, każdy alg od razu „sprawdza się” obrazkiem
  - PLL: widok z góry z bokami, opcjonalnie losowy AUF
  - OLL: widok z góry, na bokach tylko żółte naklejki
  - F2L: widok 3D, ostatnia warstwa wyszarzona; kostka trzymana normalnie (prawe sloty z prawej, lewe z lewej)
  - Niestandardowe F2L: katalog 126 przypadków na slot (FR, FL) z elementami pary w innych slotach; rozwiązania optymalne / bez psucia EO / tylko RU liczone solverem; własne przypadki z setupu
- Schemat kolorów: żółty na górze, pomarańczowy z przodu
- Walidacja przy imporcie i edycji: czy alternatywy i setup pasują do przypadku, czy alg F2L trafia w swój slot
- Brakujące przypadki FL generowane jako odbicia lustrzane FR
- Tylne sloty (BR, BL) generowane automatycznie z FL/FR (obrót o 180°); przypadki z krawędzią w slocie źle zorientowaną oznaczone do weryfikacji
- Trening z timerem: jeden czas, po zatrzymaniu nazwa przypadku i alg
- Setup w treningu (per zestaw, domyślnie dla F2L): setup pod obrazkiem, timer startuje po przytrzymaniu i puszczeniu (jak stackmat)
- Nauka (fiszki): obrazek → alg, alternatywy, setup
- Wybór przypadków: tryby (Słabe, Utrzymanie, Nowe), kategorie, grupy z arkusza, ręczny wybór
- Statystyki per zestaw: ao5, ao12, najlepszy, kategorie, trendy, ostatnie 7 dni
- Edycja algów w aplikacji z kontrolą, czy alg rozwiązuje pokazany przypadek
- CLL (2x2): zestaw 42 przypadków (arkusz `cll`), obrazki 2x2 z kolorami boków; Podgląd do nauki z etapami (Nowy / Uczę się / Opanowany), trening na czas w scramblerze (talia, częściej wolne przypadki, powtórki pomyłek), statystyki przypadków z ułożeń w scramblerze
- Rozpoznawanie: obrazek → wybór grupy i przypadku na czas, dla każdego zestawu
- Scrambler: tryb Cross (pełny scramble; stop po krzyżu, +1 parze, XCrossie albo całym F2L; wybór długości optymalnego krzyża/XCrossa; optymalne rozwiązanie przed albo po ułożeniu) i tryb F2L (ułożony krzyż / 2 sloty / 1 slot; min2phase), poprzedni/następny scramble, obrazek kostki po scramblu na żądanie, timer, inspekcja, kary +2/DNF, sesje, statystyki
- Działa offline (PWA)

## Import

Każdy arkusz to zestaw:

```
pll           PLL
oll           OLL
f2l_FR        F2L, slot FR
f2l_FL        F2L, slot FL
f2l_BR        opcjonalnie — własne algi tylnego slotu (nadpisują przełożone)
f2l_BL        j.w.
f2l_FR_xxx    rozszerzenia, np. f2l_FR_back
```

Kolumny (pierwszy wiersz to nagłówek, kolejność dowolna):

| nazwa | grupa | alg | alt1 | alt2 | setup | uwagi |
|-------|-------|-----|------|------|-------|-------|
| T | | R U R' U' R' F R2 U' R' U' R U R' F' | | | | |
| OLL 45 | Kształt T | F R U R' U' F' | | | | |
| 2.7 Kangur | Róg i krawędź rozdzielone | R U2 R' U R U' R' | | | R U R' U' R U2 R' | |

- Wymagane: `nazwa`, `alg`. Kolumn `alt` może być więcej (`alt3`…).
- Pusty `setup` → odwrotność alga.
- Wiersze z „DO WERYFIKACJI” lub „POPRAWIONO” w uwagach trafiają do filtra „Do weryfikacji”.
- Ponowny import zachowuje wyniki, ręczne poprawki algów, uwag i nazw. Przypadki, których nie ma już w arkuszu, usuwa po potwierdzeniu (tylko w zestawach obecnych w pliku).

## Licencje

Solver scrambli: [min2phase.js](https://github.com/cs0x7f/min2phase.js) © Chen Shuang (cs0x7f), licencja MIT.

Notacja: `R U F L D B`, `M E S`, `r u f l d b` (oraz `Rw`), `x y z`, `'`, `2`, `2'`; nawiasy są ignorowane.

## Changelog

### v3.13 (2026-12-29)
- Scrambler CLL: podpowiedź i okno ułożenia pokazują aktualny alg przypadku (po edycji w drillerze), a nie alg, z którego powstał obrazek

### v3.12 (2026-12-19)
- Niestandardowe F2L: obrazek jak w F2L, kolorowe tylko krzyż, środki i elementy pary; obok mała kostka od tyłu (zamiast mapy slotów)

### v3.11 (2026-12-19)
- Niestandardowe F2L: katalog FR i FL (po 126 przypadków: narożnik lub krawędź pary w innym slocie), grupy wg położenia, rozwiązania optymalne / bez psucia EO / tylko RU (solver par w aplikacji, `js/pairsolver.js`)
- Własne przypadki z setupu (＋ Dodaj przypadek) — rozwiązania liczone na telefonie
- Obrazek F2L: elementy otwartych slotów szare, mapa slotów z położeniem narożnika (R) i krawędzi (K)

### v3.10 (2026-12-13)
- Wybór przypadków: przyciski Start / Nauka / Podgląd / Rozpoznawanie / Statystyki przypięte na dole ekranu — widoczne bez przewijania

### v3.9 (2026-12-13)
- CLL Podgląd: mieści się na ekranie telefonu (mniejszy obrazek i czcionki, przyciski nie chowają się pod paskiem systemu)

### v3.8 (2026-12-13)
- CLL: bez treningu na czas i Nauki w drillerze — ćwiczy się w scramblerze; nowy ekran Podgląd (setup, obrazek, alg, alternatywy, uwagi od razu; ‹ ›, przesunięcie palcem, ✎)
- CLL: etapy nauki Nowy / Uczę się / Opanowany (Podgląd, wybór na ekranie CLL, źródła w scramblerze); bez Trudne/Łatwe
- CLL: statystyki przypadków z ułożeń w scramblerze (wszystkie sesje; ułożenia, w bieżącej sesji, ao5, najlepszy, % pomyłek, kategorie; ⬆ gotowy do „Opanowany”), lista ułożeń w oknie przypadku
- Scrambler CLL: losowanie z talii (każdy przypadek raz w rundzie, talia per sesja); wolne przypadki wg odchylenia standardowego (0,5σ ×2, 1σ ×3, 1,5σ ×4), niestabilne +1; pomyłka wraca po 2–3 ułożeniach, +2 kopie w talii, znika z listy po 5 poprawnych z rzędu; bez źródła „Z drillera”
- Nazwa „CLL” zamiast „CLL 2x2”

### v3.7 (2026-12-12)
- Scrambler: prostszy ekran — bez przycisku OK (ponowne dotknięcie +2/DNF cofa karę), bez „stop po całej kostce”, w CLL bez linii z algiem po ułożeniu (przypadek na liście i po dotknięciu wiersza), lista CLL: #, czas, przypadek

### v3.6 (2026-12-12)
- Scrambler 2x2 CLL: częściej wolne przypadki — waga wg średniej z 5 ostatnich ułożeń przypadku względem średniej wszystkich (>10%: ×2, >20%: ×3, >30%: ×4, bez czasów: ×2), lista najwolniejszych w panelu

### v3.5 (2026-12-12)
- Scrambler 2x2 CLL: przypadek zapisywany przy ułożeniu (kolumna CLL na liście, obrazek + alg po dotknięciu wiersza), przycisk ✗ Pomyłka, źródło „✗ Pomyłki” — powtórka pomylonych przypadków

### v3.4 (2026-12-11)
- CLL: setup losowany spośród wielu krótkich rozwiązań (inny za każdym razem); w treningu CLL setup domyślnie włączony, obrazek ukryty do zatrzymania czasu (ustawienie „Obrazek do zatrzymania czasu”)
- Scrambler 2x2 CLL: różne scramble dla tego samego przypadku

### v3.3 (2026-12-10)
- Rozpoznawanie: tryb ciągły (bez końca, pomyłki wracają po kilku przypadkach), przycisk Zakończ, podsumowanie zgrupowane po przypadkach

### v3.2 (2026-12-10)
- Rozpoznawanie: wynik i podsumowanie w formacie „grupa · nazwa” (np. „U · Szachownica”)

### v3.1 (2026-12-10)
- Rozpoznawanie: color neutral — przełącznik „Kolory: stałe / losowe” (losowe ułożenie kolorów zgodne z obrotem kostki)

### v3.0 (2026-12-10)
- CLL 2x2: nowy zestaw (import arkusza `cll`), obrazki 2x2 z kolorami boków, sprawdzanie algów na narożnikach (dozwolony obrót kostki), setup z optymalnego rozwiązania 2x2
- Rozpoznawanie: nowy tryb dla każdego zestawu — obrazek, wybór grupy i przypadku na czas, podsumowanie z pomyłkami
- Scrambler 2x2: pełny (optymalny), CLL (warstwa ułożona, przypadek z wybranych grup lub z drillera), pierwsza warstwa (optymalne rozwiązanie, wybór długości)

### v2.14 (2026-12-09)
- Scrambler: wybór sesji w menu ⋯ (nazwa sesji w linii podsumowania), rekord w tabeli na zielono, bez linii ao5/ao12 pod timerem

### v2.13 (2026-12-09)
- Scrambler: statystyki jak w csTimerze, zawsze widoczne — sesja u góry, tabela czas/mo3/ao5/ao12 z lewej, lista czasów z prawej (bez zwijania)

### v2.12 (2026-12-09)
- Scrambler: nagłówki kolumn (#, czas, ao5, ao12) widoczne także w zwiniętych statystykach

### v2.11 (2026-12-09)
- Scrambler: prostszy ekran — ustawienia w panelu od dołu (pasek u góry / ⚙), strzałki ‹ › przy scramblu, statystyki zwinięte do jednej linii (rozwijane „więcej”)

### v2.10 (2026-12-08)
- Scrambler Cross: krótki scramble (domyślnie) — od ułożonego krzyża (Krzyż, +1 para) albo od ułożonego F2L (XCross, Cały F2L); przełącznik Krótki / Pełny; obrazek pokazuje tylko znane elementy

### v2.9 (2026-12-08)
- Scrambler: tryb Cross (pełny scramble) z wariantami Krzyż / +1 para / XCross / Cały F2L, wybór długości optymalnego krzyża (XCross: XCrossa), optymalne rozwiązanie pod scramblem (przed albo po ułożeniu); dotychczasowe warianty w trybie F2L (Cross ułożony / 2 sloty / 1 slot)

### v2.8 (2026-12-08)
- Scrambler: kary +2 i DNF (pasek OK / +2 / DNF po ułożeniu, menu wiersza na liście czasów); średnie według WCA, skuteczność; menu sesji chowa się po dotknięciu w dowolnym miejscu

### v2.7 (2026-12-08)
- Scrambler: rozmiary zgodne z wytycznymi dotykowymi — przyciski, wybór sesji i wiersze listy czasów min. 44×44 px, pola 16 px

### v2.6 (2026-12-07)
- Scrambler: sesje — osobne dla każdego wariantu, nowa automatycznie każdego dnia, ręczne zakładanie, zmiana nazwy, scalanie i usuwanie; dotychczasowe ułożenia rozdzielone na sesje dzienne
- Statystyki: nowa zakładka Scrambler (podsumowanie wariantów i tabela sesji); ułożenia scramblera wliczane do „Ostatnich 7 dni”
- Poprawka: przycisk „← Menu” w scramblerze znów wraca do menu

### v2.5 (2026-12-07)
- Scrambler: układ dopasowany do wysokości ekranu telefonu (nic nie nachodzi na siebie); obrazek po scramblu w panelu na dole zamiast lewej tabeli

### v2.4 (2026-12-07)
- Scrambler: wraca link „Scramble” — pokazuje/chowa obrazek kostki po scramblu (domyślnie schowany)

### v2.3 (2026-12-07)
- Scrambler: zamiast siatki przyciski „← Poprzedni” / „Następny →” nad scramblem (powrót do wcześniejszego scramble’a)

### v2.2 (2026-12-07)
- Scrambler: tabela czasów jak w csTimerze — obecny/najlepszy czas, mo3, ao5, ao12 oraz lista ułożeń (#, czas, ao5, ao12); dotknięcie wiersza usuwa czas; różnica względem poprzedniego czasu pod timerem

### v2.1 (2026-12-07)
- Scrambler: układ jak w csTimerze — duży scramble u góry, duży timer na środku z ao5/ao12, cały środek ekranu jako pole dotyku; siatka domyślnie schowana (przycisk „Siatka”), sesja zwinięta na dole

### v2.0 (2026-12-07)
- Scrambler F2L: losowe stany jak w csTimerze (solver min2phase) — Cross solved, 2 ostatnie sloty + LL, ostatni slot + LL; siatka kostki po scramblu, timer przytrzymaj-i-puść, opcjonalna inspekcja 15 s, ao5/ao12, usuwanie czasów

### v1.9 (2026-12-07)
- Import synchronizuje zestawy z pliku: przypadki usunięte z arkusza są usuwane (po potwierdzeniu)
- Edycja: zmiana nazwy przypadku (wyniki zostają, ponowny import ją respektuje) i usuwanie przypadku

### v1.8 (2026-12-07)
- Import: usunięte fałszywe ostrzeżenia „alg psuje F2L” przy przypadkach F2L

### v1.7 (2026-12-07)
- Uwagi przypadku edytowalne w oknie edycji (✎); ponowny import ich nie nadpisuje

### v1.6 (2026-12-07)
- Start timera jak na stackmacie: przytrzymaj (≥ 0,3 s, czas zielony) i puść; stop nadal samym dotknięciem
- Poprawka: dosłane przez przeglądarkę zdarzenia myszy po dotyku nie zatrzymują już timera

### v1.5 (2026-12-07)
- Nowa ikona aplikacji: kostka w widoku 22°, jak obrazki w aplikacji

### v1.4 (2026-12-07)
- Widok 3D F2L z niższego kąta (22° zamiast izometrii 35°) — góra mniej dominuje, bliżej tego, jak patrzysz na kostkę w dłoniach

### v1.3 (2026-12-07)
- Tylne sloty rysowane bez obracania kostki — tak, jak trzymasz ją przy układaniu (pomarańczowy z przodu)

### v1.2 (2026-12-07)
- FL uzupełniany odbiciami lustrzanymi FR — wszystkie sloty mają komplet przypadków (także BR)

### v1.1 (2026-12-07)
- Setup w treningu: przełącznik per zestaw (domyślnie włączony dla F2L), timer startuje tapnięciem
- Nazwa przypadku pokazywana razem z algiem po zatrzymaniu timera

### v1.0 (2026-12-07)
- Pierwsza wersja
