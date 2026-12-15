# Ograniczenia — czego ta aplikacja NIE wie

Jedno miejsce na wszystko, co w kodzie jest oznaczone 🟡 albo opisane
w komentarzu „uwaga". Lista jest po to, żeby liczba z ekranu nie zaczęła żyć
własnym życiem w cudzym arkuszu.

**Zasada nadrzędna:** to jest narzędzie pomocnicze. Nie zastępuje projektu
branżowego ani uprawnionego elektryka.

---

## 1. Normy przepisane ze źródeł wtórnych

Nie mamy dostępu do płatnych oryginałów PN. Wszystko poniżej pochodzi
z publikacji branżowych, opracowań SEP i z poprzedniej wersji programu.
Szczegóły i linki: [`NORMY.md`](NORMY.md).

| Wielkość | Wartość w kodzie | Skąd |
|---|---|---|
| Obciążalność `AMPACITY` (metoda B2) | 1,5 → 15,5 A … 16 → 68 A | przepisane z poprzednika, NIE z normy (§8.1) |
| Limit ΔU | 3 % oświetlenie / 5 % reszta | źródła wtórne; N SEP-E-002 mówi o 3 % od licznika (§8.2) |
| Strefy łazienkowe | 2,25 m wysokości, 0,60 m w bok | dwa źródła wtórne zgodne (§4.1) |
| Limit gniazd na obwodzie | 10 | zgodne z N SEP-E-002 (§5) |
| Limit punktów świetlnych | 20 | źródło wtórne (§5) |
| Kabel obwodu 400 V | 5 żył, zabezpieczenie 3-biegunowe | praktyka, nie cytat z normy (§5.1) |
| Wysokości montażu | gniazdo 0,30 m, łącznik 1,05 m | konwencja projektowa (§3) |

### Jak dotrzeć do oryginału (sprawdzone 2026-08-28)

Żeby nie szukać tego drugi raz. Przykład na `PN-HD 60364-7-701:2010` (strefy
w łazience) — reszta norm PN działa tak samo.

| Droga | Koszt | Haczyk |
|---|---|---|
| [Sklep PKN](https://sklep.pkn.pl/pn-hd-60364-7-701-2010p.html), wersja polska | 136,00 zł netto / **167,28 zł brutto** | PDF na własność, od ręki |
| [Czytelnie PKN](https://www.pkn.pl/strefa-klienta/produkty-i-uslugi/normy/czytelnie-norm-w-warszawie-lodzi-i-katowicach): Warszawa (Świętokrzyska 14), Łódź, Katowice | 0 zł | tylko na miejscu, bez kopiowania i druku |
| Czytelnia norm na politechnice (np. [Biblioteka PB](https://biblioteka.pb.edu.pl/jak-korzystac/regulaminy-i-wnioski/), konto dla osób spoza uczelni — załącznik nr 3) | 0 zł | stanowisko w bibliotece; zadzwonić i potwierdzić bazę PN: 85 746 9322 |
| [Biblioteka norm PKN dla członków PIIB](https://www.piib.org.pl/aktualnosci/informacje-biezace/1899-biblioteka-norm-pkn-ju-dostpna-dla-czonkow-piib) | 0 zł, zdalnie | wymaga członkostwa w izbie inżynierów |

**Fotografowanie norm w czytelni odpada.** PKN: „Reprodukcja Polskich Norm może
odbywać się jedynie za oficjalną zgodą PKN", fragment do 30% objętości
([FAQ PKN](https://www.pkn.pl/na-skroty/faq)). Notatki odręczne są legalne —
wymiar jest faktem, nie utworem, a do `NORMY.md` i tak wpisujemy wartość
z numerem punktu, nie treść normy.

**Dlaczego w ogóle płatna.** PKN i CENELEC finansują się ze sprzedaży.
Wyrok TSUE C-588/21 z 5 marca 2024 otworzył bezpłatny dostęp do norm
**zharmonizowanych powołanych w prawie UE**; seria 60364 nie jest taką normą,
więc wyrok jej nie obejmuje.

**Czego zakup NIE rozstrzygnie:** założenia „ściana ucina strefę" (§2, pozycja 2)
— norma najpewniej nie wypowiada się o tym wprost.

## 2. Założenia własne, których nie ma w żadnym źródle

1. **Strefa 0 = obrys wanny poniżej wysokości obrzeża** (`RIM_H`: wanna 0,60 m,
   brodzik 0,15 m). Norma mówi „wnętrze wanny"; model nie zna wysokości obrzeża
   konkretnego wyrobu.
2. **Ściana ucina strefę.** Żadne z przejrzanych źródeł tego nie potwierdza.
   Działa w stronę MNIEJ bezpieczną: wycisza ostrzeżenia o osprzęcie za ścianą.
   Gdy okaże się fałszywe — usunąć, nie poluzować.
3. **Wzór symetrii faz** (min. faza ÷ średnia) — zgadnięty przez autora
   poprzednika z jednego zrzutu arkusza ZPE. Wskaźnik „przed / po rozłożeniu",
   nie wielkość normowa.
4. **Zapas kabla 1,15 i krąg 50 m** — praktyka wykonawcza.

## 3. Wzory z zapasem, nie obliczenia do projektu

- **ΔU** liczy pełny prąd obwodu przyłożony na KOŃCU najdłuższej trasy.
  W pętli gniazdowej prąd maleje po drodze, więc realny spadek jest mniejszy.
  To czerwona lampka „za cienki przewód", nie obliczenie.
- **ΔU jest warte tyle, co wpisane `kW`.** Przy `kW = 0` nie liczymy go wcale,
  zamiast pokazać liczbę z wypełniacza.
- **Moc obliczeniowa** = suma mocy × współczynnik jednoczesności wpisany ręcznie.
  Aplikacja nie dobiera współczynnika.

## 4. Model upraszcza rzeczywistość

- **Trasa kabla biegnie pod stropem.** `elevDelta` zakłada podejście pod strop
  po obu stronach pionu; przy trasie w posadzce piętra metraż wyjdzie za duży
  o wysokość kondygnacji. To brak pola „gdzie biegnie trasa", nie błąd wzoru.
- **Kondygnacja rozdzielnicy bez ani jednej ściany** nie ma siatki A*
  (`buildGrid` zwraca `null`) — trasa leci wtedy wprost do współrzędnej
  rozdzielnicy, mimo poprawnego pionu. Znane, świadomie nienaprawione.
- **Pomieszczenia wykrywamy z cykli grafu ścian.** Szczelina w obrysie scala dwa
  pokoje w jeden i psuje każdą regułę liczoną per pomieszczenie. Audyt zgłasza
  takie szczeliny („ściana kończy się w powietrzu"), ale ich nie zasypuje.
- **Strona puszki na ścianie to jeden znak w kotwicy.** Audyt zgłasza („puszka
  po zewnętrznej stronie muru", info) puszkę, po której stronie nie ma
  pomieszczenia, gdy po drugiej stronie ściany jest. Gniazdo ogrodowe na
  elewacji dostaje tę samą uwagę — rozróżnić ich nie umiemy, stąd „info".
- **Domknięcie narożnika** liczy się do LICA ściany (pół grubości + 20 mm).
  Realny rzut z poprzednika daje 5 pomieszczeń z kilkunastu — reszta ma
  prawdziwe luki 3–54 cm.
- **Schody: tylko bieg prosty.** Zabiegowych, dwubiegowych i spoczników model nie
  ma. Otwór w stropie piętra to cały obrys biegu (uproszczenie). Trasowanie nie
  omija otworu, a w widoku 3D po schodach się nie chodzi — bieg i otwór są
  przeszkodą. Płaszczyzna cięcia rzutu 1,0 m jest przyjęta, nie normowa.
- **Wanna i brodzik to jedyne meble w modelu.** Są, bo od ich obrysu liczą się
  strefy. Umywalka, pralka czy blat nie mają żadnej reguły, więc ich nie ma.
- **Grubość ściany nie wchodzi do geometrii DXF** — eksport rysuje osie ścian.

## 5. Symbole rysunkowe

Symbole osprzętu odrysowano z tablic pozycji PN-EN 60617-11 dostępnych
publicznie, nie z kupionej normy. Pozycje bez zweryfikowanego kształtu są
oznaczone jako prowizoryczne i rysują się jako litera w kółku (czujnik, wypust
siłowy, osprzęt 400 V).

## 6. Czego aplikacja nie robi wcale

Schemat jednokreskowy rozdzielnicy, dobór zabezpieczeń, obliczenia zwarciowe,
selektywność, bilans mocy do umowy z zakładem energetycznym, 3D, współdzielenie
projektów, konta użytkowników, wersja mobilna.

## 7. Dane i prywatność

Wszystko zostaje na dysku i w IndexedDB przeglądarki. Autozapis trzyma bieżący
stan i dziesięć migawek — to zabezpieczenie przed zamkniętą kartą, **nie kopia
zapasowa**. Wyczyszczenie danych witryny kasuje je bezpowrotnie; plik `.elplan.json`
zapisuj sam.
