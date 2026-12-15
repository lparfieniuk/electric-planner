# ADR 0013 — Wymiarowanie: dwa łańcuchy, jawna baza, bez deklaracji PN

**Status:** przyjęty · **Data:** 2026-10-22
· Implementacja: `src/core/dimensions.ts` (geometria łańcuchów),
`src/app/plan-render.ts` (`drawDimensionChains`, `drawWallDimension`)

## Kontekst

Rzut pokazywał przy każdej ścianie jej długość **po osi** — tak trzyma ją model
(ADR 0003, ADR 0005). Wykonawca tak nie mierzy: mierzy pomieszczenie od muru do
muru i budynek od lica do lica. Po D7 (wykończenie narożników) rysunek wyglądał
już jak mur, a liczby dalej mówiły o osiach.

Użytkownik wybrał wymiarowanie zgodne z dokumentacją techniczną. Research
(`docs/RESEARCH-WYMIAROWANIE.md`) nie dał treści PN-B-01029:2000 ani postanowień
ISO 129-1 — tylko definicję odniesienia do obrysu lub osi (ISO 129-1, 3.1.3)
i praktykę CAD (Archicad, AutoCAD Architecture). Oryginałów norm w tej chwili
nie będzie.

## Decyzja

1. **Dwa łańcuchy** (praktyka CAD, nie nakaz normy):
   - **wewnętrzny** — każde pomieszczenie w świetle muru surowego: wielokąt
     pomieszczenia (po osiach) odsunięty do środka o pół grubości ściany, na
     której leży każda krawędź;
   - **zewnętrzny** — gabaryt kondygnacji po licach, z wykończeniem narożników
     z `wallJoinExtensions` (D7).
2. **Długość po osi** zostaje tylko na ekranie, przy zaznaczonej ścianie,
   z prefiksem „oś" — bo po osi się ją edytuje. Na papier nie trafia.
3. **Bez tynku.** Model nie ma warstw wykończenia; doliczony centymetr byłby
   liczbą zmyśloną.
4. **Bez etykiety „zgodne z PN".** To jawna konwencja produktu.
5. Geometria w rdzeniu, jedna dla ekranu i wydruku (ADR 0012). Schemat pliku bez
   zmian — wymiar jest pochodną ścian, nie danymi.

## Konsekwencje

- Trójnik ścianki działowej nie dzieli lica ściany zewnętrznej na dwa wymiary
  (krawędzie współliniowe tej samej grubości są scalane). Ściana zmieniająca
  grubość na tej samej osi daje uskok — osobny, krótki odcinek łańcucha.
- Ścianka między dwoma pomieszczeniami ma dwa wymiary, po jednym z każdej
  strony — to dwa różne mury w świetle, nie dubel.
- Odcinki krótsze niż 40 px na danym rysunku nie dostają podpisu.
- Krawędź pomieszczenia, która nie leży na żadnej ścianie, nie dostaje wymiaru
  „w świetle" — liczba po osi z takim podpisem by kłamała. Wnęka węższa niż
  zdjęte z niej połówki muru (światło ≤ 0) też nie. Kikut ściany w pokoju
  daje wymiar z każdej strony plus czoło.
- **Czego nie ma:** łańcucha otworów (osie/krawędzie okien i drzwi), wymiarów
  wysokościowych, wymiarów do konkretnego lica rdzenia warstwowej ściany.
  Wejście: oryginał PN-B-01029 albo zgłoszenie od wykonawcy.
- Gdy pojawi się treść normy: przypisać każdą regułę do punktu normy
  w `docs/NORMY.md` i dopiero wtedy mówić o zgodności.

## Dopisek 2026-12-15 — powierzchnia

Podpis powierzchni na rzucie i lista pomieszczeń na wydruku liczą się teraz
w świetle muru surowego (`roomClearArea`), tak jak łańcuch wewnętrzny.
Wcześniej szły z `Room.area`, czyli po osiach ścian: pokój 4 × 3 m po osiach
w murze 20 cm miał podpis 12,00 m² obok wymiarów 3800 × 2800 mm. `Room.area`
zostaje po osiach — używa go tylko porządkowanie pomieszczeń, nie podpis.
