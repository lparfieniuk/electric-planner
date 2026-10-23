# ADR 0002 — Model dokumentu projektu

**Status:** przyjęty (Lukasz, 2026-08-11) · **Data:** 2026-08-11
· Implementacja: `src/core/model.ts`

## Kontekst

Trzy najdroższe długi poprzednika siedzą w modelu danych, nie w kodzie:
płaski stan bez kondygnacji, „gniazdo podwójne" w trzech reprezentacjach naraz i
obwód jako wolny tekst. Szczegóły: `docs/LEKCJE-POPRZEDNIKA.md` §B.

## Decyzja

1. **Schemat Zod jest definicją, typy TS są z niego wyprowadzane** (`z.infer`).
   Jedno miejsce prawdy — walidacja pliku nie może rozjechać się z typami.
2. **Wszystko należy do kondygnacji, poza tym co ją przebija.** `Level` ma własne
   `walls`, `openings`, `boxes`, `luminaires`, `labels`, `underlays`. Ponad
   poziomami żyją: `circuits`, `boards`, `risers`, `ctrlGroups`, `settings`.
3. **Puszka (`Box`) z listą mechanizmów (`Mechanism[]`)** zamiast „urządzenia".
   Gniazdo podwójne to jedna puszka z dwoma mechanizmami — jedna reprezentacja,
   koniec klasy błędów z poprzednika.
4. **Jeśli czegoś może być więcej niż jedno, jest listą od pierwszego commita**
   (`underlays`, `mechanisms`, `levelIds` w pionie). Poprzednik ma trzy migracje
   w locie dokładnie dlatego, że pola pojedyncze stawały się listami.
5. **`Circuit` to obiekt**, nie napis: zabezpieczenie, RCD, przekrój, rozdzielnica.
6. **Kotwica osprzętu to unia rozłączna**: `{kind:"wall", wallId, off, side}` albo
   `{kind:"free", x, y}`. Przesunięcie ściany przesuwa osprzęt na niej.
7. **`Riser`** (pion) jako jedyny element wiążący kondygnacje — bez niego
   trasowanie wielokondygnacyjne wymagałoby przepisania routingu.
8. **Jednostki: metry.** Wysokości montażu od gotowej podłogi kondygnacji,
   rzędne (`elevation`) od poziomu 0.00 budynku.
9. **`schemaVersion`** sprawdzany w jednym miejscu (`parseProject`) — migracje
   wchodzą tam, nie „w locie" w trzech miejscach jak w poprzedniku.

## Konsekwencje

- Wartości domyślne mieszkają w schemacie (`Level.parse({…})` uzupełnia puste
  listy), więc fabryki nie powielają wiedzy o modelu.
- Wykrywanie pomieszczeń z grafu ścian dochodzi jako **pochodna**, nie jako pole
  w dokumencie — pomieszczenie liczy się ze ścian, nie zapisuje.
- Otwarte przed implementacją osprzętu: kształt `variant` mechanizmu (dziś wolny
  string — wymaga listy wariantów z normy, patrz `docs/NORMY.md` §1) oraz zakres
  `frame` puszki (dziś sama liczba modułów).
- Pomieszczenia liczy `src/core/rooms.ts` z grafu ścian i **nie trafiają do
  dokumentu** — zgodnie z zasadą, że pomieszczenie jest pochodną ścian.
- Jednostki: model w metrach, interfejs w milimetrach — patrz ADR 0003.
