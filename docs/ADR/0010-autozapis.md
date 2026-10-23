# ADR 0010 — Autozapis w przeglądarce

## Kontekst

„Zero backendu" znaczyło też zero trwałości: dokument żył wyłącznie w pamięci
karty, a „Zapisz" pobiera plik dopiero na żądanie. Zamknięta karta, odświeżenie
albo restart przeglądarki kasowały całą pracę. To najgroźniejsza dziura
w produkcie bez serwera — utrata jest nieodwracalna.

## Decyzja

`src/app/persistence.ts`: zapis dokumentu do IndexedDB (`idb-keyval`, ten sam
magazyn co podkłady) z debounce 1 s, plus historia dziesięciu migawek.

- Migawka nie leci przy każdym zapisie, tylko co dwudziesty. Inaczej dziesięć
  kopii to dziesięć ostatnich sekund pracy — zero wartości przy pomyłce sprzed
  kwadransa.
- Autozapis podpina się DOPIERO po wczytaniu stanu startowego. Odwrotna
  kolejność zapisywała odtworzony dokument z powrotem i każde przeładowanie
  karty wypychało z historii jedną prawdziwą kopię.
- Uszkodzona albo starsza migawka nie blokuje startu: `loadAutosave` łapie
  wyjątek i zwraca `null`.
- Cała migawka to dokument w całości. Przy tej wielkości modelu prościej trzymać
  dziesięć kopii niż liczyć różnice.

## Konsekwencje

- To NIE jest kopia zapasowa: wyczyszczenie danych witryny kasuje wszystko.
  README i `OGRANICZENIA.md` mówią to wprost, a plik `.elplan.json` nadal
  zapisuje użytkownik.
- `parseProject` rozróżnia plik z NOWSZEJ wersji aplikacji (komunikat: zaktualizuj,
  bo otwarcie skasowałoby nieznane pola) od numeru w ogóle nieznanego
  (plik uszkodzony).
