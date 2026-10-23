# ADR 0005 — Otwory i osprzęt: kotwica parametryczna, symbole tymczasowe

**Status:** przyjęty · **Data:** 2026-08-12
· Implementacja: `src/core/openings.ts`, `src/core/boxes.ts`,
`src/core/project.ts` (`reshapeWall`, `removeWall`), `src/app/symbols.ts`

## Kontekst

Drzwi, okna i puszki wiszą na ścianach, a ściany się przesuwa i skraca. W
poprzedniku osprzęt miał sztywne `x/y`, więc po poprawce rzutu gniazdka zostawały
w powietrzu — i nie było jak tego wykryć inaczej niż okiem.

Otwarte było też pytanie, czy otwór dzieli ścianę na dwa odcinki w modelu.

## Decyzja

1. **Kotwica parametryczna dla wszystkiego, co siedzi na ścianie.** Otwór ma
   `{wallId, off, width}`, puszka `{wallId, off, side}`. Przesunięcie i obrót
   ściany nie wymagają przeliczania czegokolwiek — pozycja jest pochodną ściany.
2. **Zmiana geometrii ściany idzie wyłącznie przez `reshapeWall`.** Skrócenie
   przycina otwory do nowej długości, a te, z których zostałby pasek węższy niż
   `MIN_OPENING_WIDTH` (100 mm), usuwa; kotwice osprzętu dociąga do końca
   ściany. Sklep nie wystawia akcji zmieniającej `a`/`b` inaczej — `updateWall`
   przyjmuje wyłącznie grubość i „nośna", żeby nie dało się obejść tej ścieżki.
3. **Otwór nie dzieli ściany w modelu.** Przerwa istnieje tylko na rysunku
   (`wallSolidSpans`). Graf pomieszczeń (`rooms.ts`) nic o otworach nie wie i
   ma nie wiedzieć: przejście między pokojami nie robi z nich jednego pokoju.
   Pilnuje tego test w `rooms.test.ts` z przejściem przez prawie całą ściankę.
4. **Kasowanie ściany zabiera jej otwory i osprzęt** (`removeWall`) — sieroty w
   pliku projektu są gorsze niż utrata elementu, którego i tak nie ma na czym
   powiesić.
5. **Symbole osprzętu są tymczasowe i oznaczone w kodzie** (`src/app/symbols.ts`,
   `PROVISIONAL_SYMBOLS`). To kółka z literami — świadomie **niepodobne** do
   symboli normowych, żeby nikt nie wziął ich za zgodne z PN-EN 60617-11.
   Kształty normowe wchodzą dopiero po przerysowaniu z oryginału normy
   (`docs/NORMY.md` §1 i §8).

## Konsekwencje

- Rysunek ściany przestał być jednym odcinkiem: `drawWalls` maluje odcinki
  zwracane przez `wallSolidSpans`. Nachodzące na siebie otwory dają jedną
  przerwę, nie odcinek ujemnej długości.
- Otwór po przycięciu ma nową szerokość zapisaną w dokumencie — cofnięcie
  przywraca poprzednią, bo historia trzyma cały dokument.
- `frameModules` puszki startuje z liczby mechanizmów, ale jest polem
  niezależnym: ramka bywa szersza niż liczba mechanizmów w niej.
- Wysokość montażu bierze się z `settings.heights` przez `defaultBoxHeight`;
  rodzaje bez własnego wpisu (LAN, RTV, wypusty) dostają wysokość gniazda.
  Rozdzielenie ich to zmiana w ustawieniach, nie w kodzie osprzętu.
- Wymiana `symbols.ts` na symbole normowe nie rusza modelu ani rdzenia.
