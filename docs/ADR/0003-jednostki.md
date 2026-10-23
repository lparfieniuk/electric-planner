# ADR 0003 — Jednostki: model w metrach, interfejs w milimetrach

**Status:** przyjęty · **Data:** 2026-08-11 · Implementacja: `src/core/units.ts`

## Kontekst

Rysunek budowlany w Polsce wymiaruje się w milimetrach — elektryk czyta `4000`,
nie `4,00`. Widać to w planerze kuchni IKEA (`docs/RESEARCH-PLANNERY.md` §3) i w
każdym rysunku wykonawczym. Jednocześnie geometria liczy się wygodniej w
metrach: powierzchnie wychodzą w m², a przekroje i wysokości montażu w normach
podawane są w metrach i milimetrach na przemian.

Norma wymiarowania: **PN-B-01029:2000** „Rysunek budowlany — Zasady wymiarowania
na rysunkach architektoniczno-budowlanych" (zaadaptowana do PN-ISO 129).
Konkretny zapis o jednostkach nie został zweryfikowany w oryginale — patrz
`docs/NORMY.md` §7.

## Decyzja

- **Model i cała geometria: metry** (liczby zmiennoprzecinkowe). Plik projektu
  zapisuje metry — jedna jednostka w danych, zero konwersji w rdzeniu.
- **Interfejs: milimetry** dla wymiarów liniowych (długości ścian, szerokości
  otworów, wysokości montażu).
- **Wyjątki, które zostają w metrach:** rzędne kondygnacji (`±0.00`, `+2.90` —
  to poziomy, nie wymiary liniowe) i powierzchnie (`20,00 m²`).
- Konwersja mieszka wyłącznie w `src/core/units.ts`. `parseLength` przyjmuje
  `4200`, `4200 mm`, `420 cm`, `4,2 m` i zwraca metry **albo `null`** — pole
  wymiaru nigdy nie wpisze do modelu `NaN`.

## Konsekwencje

- Każde nowe pole wymiarowe używa `formatLength` / `parseLength`. Ręczne
  `* 1000` w komponencie to błąd.
- Wpisanie długości podczas rysowania ściany dociąga kierunek do wielokrotności
  45° — wpisany wymiar traktujemy jako deklarację „dokładnie tyle, w tę stronę",
  a nie jako sugestię korygowaną drżeniem ręki na myszy.
- Gdyby kiedyś doszła obsługa jednostek imperialnych, punkt zmiany jest jeden.
