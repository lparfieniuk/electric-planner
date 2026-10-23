# ADR 0006 — Trasowanie przewodów: port siatki A* z poprzednika

## Kontekst

Metraż kabla to główna liczba produktu. W poprzedniku działała siatka 24 cm
z wagami premiującymi bieganie wzdłuż ścian (`CELL=0.24`, `WWEIGHT=0.3`,
`WNEAR=0.35`), A* czterokierunkowy z dopuszczalną heurystyką manhattan × min-waga.
Wartości dobrane empirycznie i sprawdzone na realnym domu (~550 m kabla).

## Decyzja

Portujemy algorytm 1:1 do `src/core/routing.ts` (czysty TS, testy na rdzeniu).
Topologia segmentów przenoszona bez zmian:

- grupa sterowania: zasilanie rozdzielnica → łącznik1 (3 żyły), korespondencyjne
  między łącznikami (4 żyły), każda lampa do najbliższego łącznika (2) + N/PE
  z rozdzielnicy (2),
- reszta gwiazdą do rozdzielnicy; LAN/RTV mają kabel specjalny i 1 żyłę,
- metraż = suma długości poziomej + pionowe podejścia (pod strop / do punktu).

Rozdzielnica może być na innej kondygnacji (wspólne współrzędne); piony
międzykondygnacyjne to przyszłe rozszerzenie trasowania, nie zmiana jego rdzenia.

## Konsekwencje

- Wybór min-f na open jest liniowy — przy domu znacznie większym niż 184 m²
  może wymagać kopca (notka „ponytail" przeniesiona do kodu).
- Trasy liczą się na żądanie (przełącznik widoku), nie przy każdej zmianie stanu.
