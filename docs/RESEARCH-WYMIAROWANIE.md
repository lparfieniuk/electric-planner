# Wymiarowanie architektoniczne — dowody i luki

Sprawdzenie: 2026-09-21. Zakres: bazy wymiarów, stan surowy/wykończony, jednostki i łańcuchy. Bez zakupów, analizy kodu i deklaracji pełnej zgodności z normami.

## Źródła pierwotne

- **[P1] [PKN — PN-B-01029:2000](https://sklep.pkn.pl/pn-b-01029-2000p.html)**: katalog potwierdza tytuł, publikację 2000-05-08, 8 stron i zastąpienie wydania 1960. Zakres obejmuje elementy konstrukcyjne, otwory, kanały, schody, pochylnie i elementy powtarzalne. Dostępny był indeksowany opis PKN; bezpośrednie otwarcie zwróciło HTTP 502. Nie uzyskano treści postanowień.
- **[I1] [ISO — ISO 129-1:2018](https://www.iso.org/standard/64007.html)**: ogólna prezentacja wymiarów na rysunkach 2D, także do zastosowania w 3D; nie rozstrzyga znaczenia tolerancji. Katalog wskazuje potwierdzenie w 2023, przygotowywaną rewizję oraz poprawkę [Amd 1:2020](https://www.iso.org/standard/75971.html). Odsyła też do ISO 6284 w zakresie budownictwa.
- **[I2] [ISO OBP — podgląd ISO 129-1:2018](https://www.iso.org/obp/ui?_escaped_fragment_=iso:std:iso:129:-1:ed-2:v1:en)**: odczytano zakres i definicje 3.1–3.2; rozdziały 4.1–4.3 są widoczne w spisie treści, bez postanowień. Definicja 3.1.3 dopuszcza linię pomocniczą jako przedłużenie obrysu albo osi.
- **[I3] [SIST — oficjalny podgląd przyjęcia EN ISO 129-1:2019](https://preview.sist.si/sist-preview/68740/9868f044c60944f6baadf24bd5b5a6c2/SIST-EN-ISO-129-1-2019.pdf)**: potwierdza przyjęcie tekstu ISO 129-1:2018 bez zmian. Nie uzyskano z niego dowodu reguł stanu wykończenia ani jednostek; dalszy odczyt miał timeout, wyszukanie odpowiednich fragmentów nie zwróciło wyników.
- **[C1] [Graphisoft — Dimension Wall or Slab Thickness](https://help.graphisoft.com/AC/27/INT/_AC27_Help/070_Documentation/070_Documentation-36.htm)**: dokumentacja Archicad rozróżnia zewnętrzne lica, lica rdzenia oraz linie odniesienia; umożliwia ich wybór i łączenie. To dowód funkcji CAD, nie wymagań PN.
- **[C2] [Autodesk — Defining Dimensioned Objects in the AEC Dimension Style](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-Architecture/files/GUID-085E70B2-9AE9-4091-8341-C1EC4F8FAD2C.htm)**: dokumentacja AutoCAD Architecture opisuje punkty ścian, otworów i środki okien oraz wiele łańcuchów. Przykład rozdziela szczegóły ścian i ich zewnętrzny obrys; zaleca ograniczanie liczby punktów w jednym łańcuchu.

## Potwierdzone ustalenia i zastosowanie

- **Lica a osie:** ISO definiuje oba rodzaje odniesienia [I2]; dokumentacja CAD rozróżnia lica, rdzeń i linię odniesienia [C1]. Nie znaleziono podstawy dla zasady „zawsze do osi” ani „zawsze do lic”. Wniosek projektowy: przechowywać jawnie rodzaj bazy i faktyczny punkt odniesienia. Koszt: potrzebna jest semantyka warstw ściany; sama linia geometrii nie identyfikuje lica.
- **Stan surowy/wykończony:** wybór lica rdzenia lub obrysu istnieje w CAD [C1], lecz nie dowodzi polskiej zasady normatywnej. Wniosek projektowy: stan odniesienia musi być jawny; nie utożsamiać automatycznie rdzenia ze stanem surowym ani obrysu ze stanem wykończonym. Koszt: model bez warstw nie pozwala wiarygodnie przeliczyć tych baz.
- **Jednostki:** definicja wartości wymiarowej ISO wiąże liczbę z konkretną jednostką [I2, 3.2.2]. Wniosek projektowy: zachować jednostkę w modelu i jasno opisać jednostkę rysunku. Nie potwierdzono obowiązku stosowania cm, mm lub m ani warunków pomijania symbolu przy liczbie; wybór domyślny pozostaje decyzją produktu.
- **Łańcuchy:** CAD pozwala rozdzielić szczegóły, przecięcia, otwory i gabaryty między łańcuchy [C2]. Wniosek projektowy: oddzielić punkty szczegółowe od wymiaru całkowitego i ograniczać zatłoczenie. Koszt: więcej miejsca na rysunku. Kolejność warstw oraz reguły zamykania łańcucha nie zostały potwierdzone jako wymagania PN/ISO.

## Dokładne luki przed deklaracją zgodności

1. **PN-B-01029:2000:** brak treści punktów i rysunków określających wybór lic/osi, uwzględnianie tynku i okładzin, jednostki, dokładność zapisu oraz układ i zamykanie łańcuchów. Nie potwierdzono też aktualnego statusu wycofania/zastąpienia; obecność produktu w sklepie tego nie rozstrzyga.
2. **ISO 129-1:2018:** brak odczytanych postanowień 4.1–4.3, szczegółowych zasad łańcuchów i treści poprawki 2020. Twierdzenia o domyślnym stanie wykończonym oraz pomijaniu dominującej jednostki nie są tutaj zweryfikowane; wyniki z kopii na innych serwisach nie zastępują przyjętego dowodu pierwotnego.
3. **Relacja norm:** nie ustalono, jak szczegółowe reguły polskiego rysunku budowlanego współdziałają z ogólnymi regułami ISO. Katalogi i przykłady CAD nie wystarczają do rozstrzygnięcia potencjalnych różnic.
4. **Domknięcie:** potrzebny jest legalnie dostępny tekst odpowiednich punktów PN oraz ISO z poprawką, a następnie przypisanie każdej reguły aplikacji do numeru punktu. Do tego czasu opisywać rozwiązanie jako jawne konwencje projektowe oparte na zweryfikowanych pojęciach i praktyce CAD, bez etykiety pełnej zgodności z PN/ISO.

Nie badano ogólnego renderowania linii ani implementacji aplikacji — pozostają w zakresie zadania nadrzędnego.
