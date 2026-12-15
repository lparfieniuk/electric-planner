# Normy i konwencje — baza wiedzy domenowej

Wszystko tutaj ma źródło z linkiem. Nic „z pamięci" (zasada 5 i 7 w `CLAUDE.md`).

**Legenda wiarygodności:**

| Znacznik | Znaczenie |
|---|---|
| ✅ | Potwierdzone w źródle pierwotnym (norma, akt prawny, baza IEC) |
| 🟡 | Zgodne w kilku źródłach wtórnych (prasa branżowa, SEP, wykłady) — do potwierdzenia w oryginale normy |
| ❓ | Wymaga weryfikacji przed użyciem w kodzie |

Aktualizacja: 2026-08-11.

---

## 1. Symbole graficzne instalacji elektrycznych

**Norma właściwa: PN-EN 60617-11 — „Symbole graficzne stosowane w schematach —
Część 11: Architektoniczne i topograficzne plany i schematy instalacji
elektrycznych"** (189 symboli). Wersja polska: PN-EN 60617-11:2004, angielska:
PN-EN 60617-11:2002. 🟡

Status: PKN **wycofał** serię PN-EN 60617 (za wycofaniem wersji europejskiej), ale
pozostaje ona faktycznym standardem rysunkowym w projektach branżowych i w
programach CAD. Odpowiednik międzynarodowy IEC 60617 żyje dziś jako **baza online
IEC 60617 Graphical Symbols for Diagrams** (~1750 symboli, 13 klas). 🟡

- [PN-EN 60617-11:2004 — karta normy, sklep PKN](https://sklep.pkn.pl/pn-en-60617-11-2004p.html)
- [PN-EN 60617-11:2002 (wersja angielska)](https://sklep.pkn.pl/pn-en-60617-11-2002e.html)
- [Baza IEC 60617 online](https://std.iec.ch/iec60617)

**❓ Zadanie przed rysowaniem symboli:** dokładne kształty (gniazdo pojedyncze /
podwójne / z uziemieniem, łącznik jedno-/dwubiegunowy / świecznikowy / schodowy /
krzyżowy, oprawa, puszka, rozdzielnica, oznaczenie liczby żył i przekroju na
trasie) trzeba wziąć **z oryginału normy albo z bazy IEC**, nie z artykułów
w internecie i nie z pamięci modelu. Do czasu weryfikacji rysujemy symbole
tymczasowe i oznaczamy je w kodzie jako `provisional`.

Stan na 2026-08-21: kształty osprzętu podstawowego **przerisowane z tabelic
pozycji normowych** (🟡 — kilka zgodnych źródeł wtórnych, oryginał PKN/IEC nadal
nieobejrzany; pozycje normy się zgadzają między źródłami). Implementacja:
`src/app/symbols.ts`. Otwory: przerwa w kresce ściany, drzwi z łukiem otwierania,
okno dwiema kreskami. Patrz `docs/ADR/0005-otwory-i-osprzet.md`.

| Pozycja PN-EN 60617 | Nazwa | Kształt na rzucie | Status |
|---|---|---|---|
| 11-13-01 | gniazdo wtykowe instalacyjne, symbol ogólny | półkole otwartym liciem do ściany + trzonek od środka średnicy do ściany | 🟡 przerysowane |
| 11-13-02 | gniazdo potrójne | j.w. + cyfra liczby gniazd przy symbolu | 🟡 przerysowane |
| 11-13-04 | gniazdo ze stykiem ochronnym | j.w. + kreska przez średnicę wystająca poza półkole | 🟡 przerysowane (wariant tekstem „PE/uziemienie" w inspektorze) |
| 11-13-09 | gniazdo telekomunikacyjne | baza gniazda + litera (TP/FX/M/L/TV); u nas LAN/TV pod symbolem | 🟡 przerysowane |
| 11-14-01 | łącznik instalacyjny, symbol ogólny | kółko + jedna dźwignia ukośna | 🟡 przerysowane |
| 11-14-03/-04 | łącznik jedno-/dwubiegunowy | dźwignia z jedną/dwiema „chorągiewkami" na końcu | ❓ do przerysowania (model nie ma polarności) |
| 11-14-05 | łącznik grupowy (świecznikowy) | kółko + dwie dźwignie w rozsunięcie V | 🟡 przerysowane (wariant „podwójny" z importu i n kluczy → V) |
| 11-14-06 | łącznik zmienny (schodowy) | kółko + dźwignie w przeciwne strony (NE+SW) | 🟡 przerysowane (`variant: "staircase"`) |
| 11-14-07 | łącznik krzyżowy | kółko + cztery dźwignie (NE+NW+SE+SW) | 🟡 przerysowane (`variant: "cross"`) |
| 11-15-01 | wypust oświetleniowy | odcinek linii zakończony krzyżykiem × | 🟡 przerysowane |
| 11-15-02 | kinkiet | odcinek zakończony rozwartym half-krzyżykiem (strzałką bez grota) | 🟡 przerysowane (oprawa ścienna) |
| 11-15-03 | lampa (symbol ogólny) | okrąg z pełnym krzyżykiem ⊗ | 🟡 przerysowane (oprawa sufitowa) |
| 11-12-07 | rozdzielnica | prostokąt z grzebieniem kresek od górnej krawędzi + wyprowadzenie w dół | 🟡 przerysowane |

Czujnik, wypust siłowy i pion (przebicie stropu) nie mają tu zweryfikowanej
pozycji normowej — zostają przy konwencjach projektowych oznaczonych
`provisional` w `symbols.ts`.

### 1.1 Ramka wielokrotna z różnym osprzętem — co znaczy cyfra przy symbolu

Ustalone 2026-09-01, na potrzeby P8 poz. 14 (`BRIEF.md` §6b). Pytanie brzmiało:
jak narysować ramkę, w której siedzi łącznik **i** gniazdo.

**Odpowiedź: taka ramka nie istnieje na rzucie instalacyjnym.** Rysunek pokazuje
aparaty, nie ramki — ramka jest szczegółem montażowym, tak jak puszka podtynkowa
czy kolor osprzętu. Każdy aparat ma własny symbol.

**Cyfra przy symbolu oznacza krotność JEDNEGO aparatu, nie liczbę aparatów.**
Pozycja 11-13-02 to „gniazdo potrójne" — jedno gniazdo o trzech wtykach, nie trzy
gniazda obok siebie. Analogicznie po stronie łączników krotność nie jest cyfrą
tylko osobnym symbolem: świecznikowy (11-14-05) ma dwie dźwignie w V, schodowy
(11-14-06) dźwignie po dwóch stronach, krzyżowy (11-14-07) cztery.

Potwierdzenie w narzędziu projektowym stosowanym w Polsce — **ArCADia-INSTALACJE
ELEKTRYCZNE** (INTERsoft), podręcznik użytkownika v15:

- Gniazdo wtykowe ma parametr **„Liczba wtyków — określa ilość wtyków
  w gnieździe"** (s. 123). Liczba dotyczy jednego aparatu.
- Łącznik ma **rodzaj** z listy („pojedynczy, świecznikowy, schodowy, krzyżowy,
  żaluzjowy, cięgnowy") i **liczbę biegunów**, czyli przewodów fazowych (s. 129).
  Nie ma „liczby klawiszy" ani cyfry krotności.
- **Pojęcia ramki wielokrotnej w modelu nie ma w ogóle.** Każdy aparat wstawia
  się na rzut osobno. „Puszka instalacyjna" w tym programie to puszka
  **rozgałęźna na trasie przewodu** (s. 134), nie puszka pod osprzęt.

Wniosek dla nas: model trzyma prawdę montażową (jedna puszka, lista mechanizmów
— `BRIEF.md` §3, świadoma poprawka po poprzedniku), a **rysunek musi ją
zdekomponować**: tyle symboli, ile aparatów, rozsuniętych wzdłuż ściany. Cyfra
zostaje wyłącznie tam, gdzie mechanizmy są tego samego rodzaju i wariantu — wtedy
jest zgodna z 11-13-02.

Symbole rysujemy w **pikselach ekranu, nie w metrach** (`symbols.ts`: promień
gniazda 5,5 px niezależnie od zoomu). To nie jest uproszczenie: symbol na rysunku
technicznym jest poza skalą, bo przy 1:100 rozstaw modułów w ramce (rzędu 71 mm)
byłby cieńszy od kreski. Rozsunięcie symboli w ramce idzie tą samą drogą.

Źródła (wtórne, 🟡 — oryginału normy nadal nie widzieliśmy):
- [Podręcznik ArCADia-INSTALACJE ELEKTRYCZNE v15 (PDF, INTERsoft)](https://www.intersoft.pl/pdf/podreczniki/Podrecznik_ArCADia-INSTALACJE-ELEKTRYCZNE_v15.pdf) — s. 120–134
- [ZPE (MEN): Symbole występujące w instalacjach elektrycznych](https://zpe.gov.pl/a/symbole-wystepujace-w-instalacjach-elektrycznych/DaIbR8wrv) — „gniazdo potrójne… służy do przyłączania trzech odbiorników", czyli jeden aparat
- Konwencja brytyjska mówi to samo od drugiej strony: liczba półkoli/kresek
  w symbolu gniazda to liczba gniazd w jednym osprzęcie
  ([elec-mate, IEC 60617 / BS EN 60617](https://www.elec-mate.com/guides/electrical-socket-symbols))

**Dostęp do oryginału — sprawdzone 2026-09-01, wynik negatywny.** Bazy IEC 60617
online **nie da się przejrzeć za darmo**: subskrypcja 12-miesięczna CHF 710,
odnowienie CHF 280 ([IEC Webstore](https://webstore.iec.ch/en/publication/2723)),
a `std.iec.ch/iec60617` zwraca 403 bez logowania. Spotykane w sieci twierdzenie,
że „wersja angielska jest darmowa na stronie IEC", jest **nieprawdziwe**.
Pozostaje PN-EN 60617-11 ze sklepu PKN albo czytelnia norm
(`docs/OGRANICZENIA.md` §1).

**Czego ten research NIE rozstrzygnął:** jak daleko rozsuwać symbole i czy norma
w ogóle reguluje kompozycję rysunku (to domena PN-EN 61082-1 „Przygotowanie
dokumentów stosowanych w elektrotechnice", której też nie widzieliśmy —
[karta PKN](https://sklep.pkn.pl/pn-en-61082-1-2015-03e.html)). Odstęp przyjmujemy
z czytelności rysunku i oznaczamy jako konwencję, nie jako wymaganie normy.

Źródła kształtów (wtórne, zgodne co do pozycji normy):
- [Symbole elektryczne — blog TIM „Łączy nas napięcie"](https://laczynasnapiecie.pl/blog/symbole-elektryczne-klucz-do-zrozumienia-instalacji-elektrycznych) (tabele PDF z pozycjami 11-13-x/11-14-x/11-15-x/11-12-07, aktualizacja 2026-03)
- [Rozpiska symboli graficznych wg PN-EN 60617 — SlideShare (TIM)](https://www.slideshare.net/slideshow/lnn_symbole_graficzne_stosowane-_w_schematch_elektrycznych-pdf/273857536)

Do pełnej wiarygodności (✅): obejrzeć oryginalne figury w bazie
[IEC 60617 online](https://std.iec.ch/iec60617) (subskrypcja) lub w PN-EN
60617-11 ze sklepu PKN — linki wyżej.

---

## 2. Strefy instalacyjne — prowadzenie przewodów

Wg N SEP-E-002 przewody w ścianach prowadzi się w wydzielonych strefach, poziomo
i pionowo — nigdy po skosie. To jest **twarde wejście dla trasowania** (A\* nie
może ciąć na ukos, a trasy poziome mają preferowane wysokości).

| Strefa | Zakres | Uwaga |
|---|---|---|
| SH-g (górna pozioma) | 15–45 cm **pod** gotową powierzchnią sufitu | 🟡 |
| SH-s (środkowa pozioma) | 90–120 cm **nad** gotową powierzchnią podłogi | 🟡 |
| SH-d (dolna pozioma) | 15–45 cm **nad** gotową powierzchnią podłogi | 🟡 |
| Strefy pionowe (przy drzwiach, oknach, narożnikach) | szerokość i odsunięcie od ościeżnicy | ❓ do weryfikacji w oryginale |

- [Wytyczne montażu instalacji elektrycznych w budynkach (vademecum)](https://instsani.pl/technik-urzadzen-i-systemow-energetyki-odnawialnej/vademecum-energetyki-odnawialnej/instalacje-elektryczne-podstawy/wytyczne-montazu-instalacji-elektrycznych-w-budynkach/)
- [N SEP-E-002 — opis normy, Portal Elektryka](https://portalelektryka.pl/mieszkaniowe/n-sepe002-instalacje-elektryczne-w-budynkach-mieszkalnych-2091.html)

---

## 3. Wysokości montażu osprzętu

| Element | Wysokość | Źródło |
|---|---|---|
| Gniazdo wtyczkowe (pokój) | 15–45 cm, typowo **30 cm** nad podłogą (strefa SH-d) | 🟡 |
| Gniazdo nad blatem (kuchnia, biurko) | **105 cm** nad podłogą | 🟡 |
| Gniazdo kuchenne dolne | 30 cm | 🟡 |
| Łącznik oświetlenia | ok. **105 cm**; środek najwyżej położonego łącznika **nie wyżej niż 115 cm** | 🟡 |
| Gniazdo przyłóżkowe | ok. 60 cm — **praktyka, nie norma** | ❓ |

Przyjęte w poprzedniku 1.20 m dla łączników jest **wyższe niż zalecane 1.05–1.15 m**
— przy migracji nie „poprawiamy" danych, ale audyt ma to zgłaszać jako odchyłkę.

- [Zasady wykonywania obwodów oświetleniowych i gniazd wtyczkowych — Strefa Inżyniera](https://strefainzyniera.pl/artykul/1211/zasady-wykonywania-obwodow-oswietleniowych-i-gniazd-wtyczkowych-instalacji-elektrycznych)

---

## 4. Pomieszczenia kąpielowe — PN-HD 60364-7-701

Norma: **PN-HD 60364-7-701** „Instalacje elektryczne niskiego napięcia — Część
7-701: Wymagania dotyczące specjalnych instalacji lub lokalizacji —
Pomieszczenia wyposażone w wannę lub natrysk". ✅ (numer normy potwierdzony w
prasie branżowej i w publikacjach SEP)

| Strefa | Co wolno | IP |
|---|---|---|
| 0 — wnętrze wanny / brodzika | tylko urządzenia SELV ≤ 12 V AC / 30 V DC | IPX7 🟡 |
| 1 | puszki łączeniowe zasilające odbiorniki w tej strefie; gniazda tylko SELV/PELV (25 V AC / 60 V DC) | IPX4 🟡 |
| 2 | gniazdo wyłącznie do golarki; pralka | IPX4 🟡 |
| poza strefami | gniazda zwykłe, zalecane **IP44** przy narażeniu na bryzgi | 🟡 |

**Wydanie — sprawdzone 2026-10-22:** w katalogu istnieje
[SIST HD 60364-7-701:2025](https://standards.iteh.ai/catalog/standards/sist/4a146cf5-330b-4de1-a832-9e62e683f408/sist-hd-60364-7-701-2025)
(status `listed` — sam wpis katalogowy, bez treści). Wartości w §4.1 pochodzą ze
źródeł wtórnych opisujących wcześniejsze wydanie; nie wiadomo, czy wydanie 2025
je zmienia. ❓ Wartości w `zones.ts` zostają bez zmian do czasu odczytu oryginału.

### 4.1 Wymiary stref przyjęte w kodzie (`src/core/zones.ts`)

| Wielkość | Wartość | Status |
|---|---|---|
| Górna granica stref 1 i 2 nad podłogą | 2,25 m | 🟡 dwa źródła wtórne zgodne |
| Zasięg strefy 2 poziomo, od płaszczyzny strefy 1 | 0,60 m | 🟡 dwa źródła wtórne zgodne |
| Strefa 3 | nie istnieje | 🟡 zniesiona w wydaniu z 2010 |

Wymiary potwierdzone w DWÓCH niezależnych źródłach wtórnych (elektro.info,
prasa branżowa), **nie w oryginale normy** — oryginał jest płatny i nie mamy go
w ręku. Cytat z elektro.info: strefa 2 to „0,60 m na zewnątrz od płaszczyzny
ograniczającej strefę 1", granica wysokości „do 2,25 m nad podłogą".

**Dwa założenia WŁASNE, nie z normy — obowiązkowo do weryfikacji:**

1. **Strefa 0 = obrys wyrobu poniżej wysokości obrzeża** (`RIM_H`: wanna 0,60 m,
   brodzik 0,15 m). Norma definiuje strefę 0 jako wnętrze wanny, a model nie
   trzyma wysokości obrzeża konkretnego wyrobu. 🟡
2. **Ściana ucina strefę** (przeniesione z poprzednika). Żadne z przejrzanych źródeł
   tego nie potwierdza, a działa w stronę MNIEJ bezpieczną: wycisza ostrzeżenia
   o osprzęcie za ścianą. Gdy okaże się fałszywe — usunąć, nie poluzować. 🟡

Górna granica strefy 1 sięga wyżej niż 2,25 m, gdy stała głowica natrysku wisi
wyżej; aplikacja nie zna jej wysokości, więc dla opraw powyżej 2,25 m nad rzutem
wanny wypisuje `info` „sprawdź IP", a nie orzeczenie o naruszeniu.

**Zawsze, bez wyjątku:**
- Wszystkie obwody wprowadzone do łazienki objęte ochroną uzupełniającą
  wyłącznikiem różnicowoprądowym **IΔn ≤ 30 mA**. 🟡
- Miejscowe połączenia wyrównawcze: PE do urządzeń klasy I, przewód wyrównawczy
  do części przewodzących obcych. 🟡

Powiązane: PN-EN 60529 (stopnie ochrony IP), PN-EN 60335-2-7, PN-EN 60335-2-105.

- [Wymagania stawiane instalacji elektrycznej w pomieszczeniach kąpielowych — Inżynier Budownictwa](https://inzynierbudownictwa.pl/wymagania-stawiane-instalacji-elektrycznej-w-pomieszczeniach-kapielowych/)
- [Instalacje elektryczne w pomieszczeniach wyposażonych w wannę lub prysznic — elektro.info](http://www.elektro.info.pl/artykul/id5686,instalacje-elektryczne-w-pomieszczeniach-wyposazonych-w-wanne-lub-prysznic) (wymiary stref, zniesienie strefy 3)
- [Instalacja elektryczna w łazience — wymagania PN-HD 60364-7-701](https://kanalelektryczny.pl/instalacja-elektryczna-w-lazience-wymagania-normy-pn-hd-60364-7-701/)

---

## 5. Obwody — podział, obciążenie, przekroje

| Reguła | Wartość | Znacznik |
|---|---|---|
| Maks. punktów świetlnych na obwodzie | 20 | 🟡 |
| Maks. gniazd na obwodzie | 10 | 🟡 |
| Przekrój — oświetlenie | min. 1,5 mm² | 🟡 |
| Przekrój — gniazda | min. 2,5 mm² | 🟡 |
| Rozdział obwodów | obwody gniazd i oświetlenia **całkowicie niezależne**, osobne zabezpieczenia | 🟡 |
| Pomieszczenia wilgotne / mokre | osobna ochrona różnicowoprądowa | 🟡 |
| Obwód kuchenki elektrycznej | min. 16 A (3-fazowo) / 25 A (1-fazowo) | 🟡 |

Reguła „maks. 10 gniazd na obwodzie" z poprzednika jest **zgodna** z tym, co podaje
N SEP-E-002 — przenosimy ją bez zmian.

### 5.1 Obwody 400 V

| Reguła | Wartość | Znacznik |
|---|---|---|
| Kabel obwodu 400 V | 5 żył: L1, L2, L3, N, PE | 🟡 |
| Zabezpieczenie | 3-biegunowe (zapis `.../3`, np. `B16/3`) | 🟡 |
| Mieszanie z odbiornikami 230 V | niedopuszczalne — własny obwód | 🟡 |
| Płyta indukcyjna / piekarnik | własny obwód, przekrój wg mocy wyrobu | 🟡 |

Źródło: praktyka przeniesiona z poprzednika i zgodna z tym, co podają
opracowania branżowe; **nie z oryginału normy** — do potwierdzenia razem
z resztą pozycji 🟡. Audyt zgłasza: obwód 400 V zmieszany z 230 V (błąd),
obwód z odbiornikiem 400 V, ale fazą inną niż `3f` (błąd — metraż liczy wtedy
trzy żyły zamiast pięciu), wiele odbiorników 400 V na jednym obwodzie
(informacja).

- [Zasady wykonywania obwodów — Strefa Inżyniera](https://strefainzyniera.pl/artykul/1211/zasady-wykonywania-obwodow-oswietleniowych-i-gniazd-wtyczkowych-instalacji-elektrycznych)
- [N SEP-E-002 — Portal Elektryka](https://portalelektryka.pl/mieszkaniowe/n-sepe002-instalacje-elektryczne-w-budynkach-mieszkalnych-2091.html)

---

## 6. Wymiarowanie rysunku

Norma: **PN-B-01029:2000** „Rysunek budowlany — Zasady wymiarowania na rysunkach
architektoniczno-budowlanych"; jej postanowienia zaadaptowano do **PN-ISO 129**
(wymiarowanie w rysunku technicznym). 🟡

Praktyka, na której opieramy interfejs (ADR 0003): **wymiary liniowe w
milimetrach**, **rzędne wysokościowe w metrach** (`±0,00`, `+2,90`),
powierzchnie w m². ❓ — dokładny zapis o jednostkach do sprawdzenia w oryginale
normy; dopuszcza ona podawanie wartości również w centymetrach lub metrach,
„z dokładnością wymaganą dla danego rysunku".

- [PN-B-01029:2000 — karta normy, biblioteka WSEiZ](https://lib.wseiz.pl/en/search_results/91460)

---

### Wymiarowanie architektoniczne — research 2026-09-21

❓ **Szczegółowe zasady PN pozostają niezweryfikowane.**
[PN-B-01029:2000 — katalog PKN](https://sklep.pkn.pl/pn-b-01029-2000p.html)
potwierdza zakres rysunków architektoniczno-budowlanych, ale nie udostępnia
postanowień potrzebnych do implementacji. Katalog nie zastępuje treści normy.

[Podgląd ISO 129-1:2018](https://www.iso.org/obp/ui?_escaped_fragment_=iso:std:iso:129:-1:ed-2:v1:en)
rozróżnia odniesienia do obrysu i osi (definicja 3.1.3); nie uzasadnia zasady
„zawsze do osi” ani „zawsze do lic”. Obecne etykiety aplikacji pokazują długość
osi ściany. Nie należy przedstawiać ich jako wymiarów w świetle lub gabarytowych.

Pełna lista źródeł, potwierdzone praktyki CAD i brakujące postanowienia:
[RESEARCH-WYMIAROWANIE.md](RESEARCH-WYMIAROWANIE.md).
Przed implementacją zgodności potrzeba zweryfikować wybór baz, stan
surowy/wykończony, jednostki i układ łańcuchów w odpowiednich punktach norm.
Dotychczasowe mm pozostają konwencją produktu, nie potwierdzonym tutaj nakazem PN.

**Konwencja produktu od 2026-10-22** (ADR 0013): łańcuch wewnętrzny w świetle
muru surowego, zewnętrzny — gabaryt po licach, bez tynku. 🟡 praktyka CAD [C2],
nie postanowienie PN.

### Skale wydruku — sprawdzone 2026-10-22

🟡 [EN ISO 5455:1994 — katalog iTeh](https://standards.iteh.ai/catalog/standards/cen/c8481713-48f5-4746-9c99-03ab93cf6d71/en-iso-5455-1994):
norma podaje tabelę skal zalecanych; opis katalogowy wymienia wśród skal
zmniejszających 1:50, 1:100, 1:200. Treści normy nie czytaliśmy. Wydruk
(`sheetLayout` w `src/app/plan-render.ts`) bierze pierwszą z tych trzech, w której
kondygnacja mieści się na A3; gdy żadna — „bez skali" z jawnym opisem.
Tabelka rysunkowa ma pola własne produktu, bez deklaracji zgodności z normą
tabelek (np. ISO 7200 — nieweryfikowana).

## 7. Rodzina norm instalacyjnych — mapa

| Norma | Zakres |
|---|---|
| PN-HD 60364-4-41 | Ochrona przeciwporażeniowa ❓ |
| PN-HD 60364-5-52 | Dobór i montaż oprzewodowania ❓ |
| PN-HD 60364-7-701 | Łazienki 🟡 (§4) |
| N SEP-E-002 | Planowanie instalacji w budynkach mieszkalnych 🟡 |
| PN-EN 60617-11 | Symbole na planach architektonicznych 🟡 (§1) |
| PN-EN 60529 | Stopnie ochrony IP 🟡 |

Numery norm z serii 60364 wpisane z map źródeł wtórnych — **przed powołaniem się
na konkretny punkt normy trzeba je sprawdzić w katalogu PKN.** ❓

---

## 8. Obciążalność przewodów i spadek napięcia

Dwie reguły, które łapią rzeczy groźne dla ludzi: przewód za cienki pod zbyt
mocnym zabezpieczeniem oraz zbyt duży spadek napięcia. Kod: `AMPACITY`,
`voltDrop`, `circHints` w `src/core/circuits.ts`.

### 8.1 Obciążalność długotrwała `Iz` — PN-HD 60364-5-52, metoda B2

Metoda B2 = przewód wielożyłowy w rurce lub korycie, na ścianie. Wartości
odniesienia: miedź, izolacja PVC, temperatura otoczenia 30 °C, pojedynczy obwód.

| Przekrój [mm²] | `AMPACITY` w kodzie [A] | Znacznik |
|---|---|---|
| 1,5 | 15,5 | ❓ |
| 2,5 | 21 | ❓ |
| 4 | 28 | ❓ |
| 6 | 36 | ❓ |
| 10 | 50 | ❓ |
| 16 | 68 | ❓ |

**Uwaga — liczby przepisane z poprzednika, nie z oryginału normy.**
Źródło wtórne (KalkulatorPro) podaje dla metody B2 przy **2 żyłach obciążonych**
wartości WYŻSZE: 16,5 / 23 / 30 / 38 / 52 / 69 A. Nasza tabela jest niższa, więc
najpewniej odpowiada kolumnie dla **3 żył obciążonych** — komentarz w kodzie
poprzednika mówił „2 obciążone żyły" i to jest prawdopodobnie pomyłka opisu, nie
liczb. Kierunek błędu jest bezpieczny (próg zaniżony), ale przed powołaniem się
na normę trzeba to sprawdzić w oryginale. Metoda C (kabel wprost na murze pod
tynkiem) zniesie więcej niż B2.

- [Kalkulator obciążalności prądowej — tabela Iz wg PN-HD 60364-5-52](https://kalkulatorpro.pl/elektryka/obciazalnosc-pradowa-przewodow/)
- [Wymagania dotyczące oprzewodowania w PN-HD 60364-5-52:2011 — Portal Elektryka](https://portalelektryka.pl/normy/pnhd-603645522011-wymagania-dotyczace-oprzewodowania-zawarte-w-normie-3006.html)

### 8.2 Dopuszczalny spadek napięcia ΔU

| Rodzaj obwodu | Limit | Znacznik |
|---|---|---|
| Oświetleniowy | 3% | 🟡 |
| Pozostałe (gniazda, odbiorniki) | 5% | 🟡 |

N SEP-E-002 stawia sprawę inaczej niż limit per obwód: od licznika do dowolnego
odbiornika **3%**, od złącza instalacji **4%**. Limity 3%/5% pochodzą ze źródeł
wtórnych powołujących się na PN-HD 60364-5-52. ❓ — który zapis obowiązuje w
konkretnym projekcie, trzeba potwierdzić w oryginałach obu norm.

- [Dopuszczalne spadki napięcia według norm — Pomiary w Elektryce](https://pomiarywelektryce.pl/instalacje-elektryczne/dopuszczalne-spadki-napiecia-wedlug-norm-262.html)
- [Jaki spadek napięcia przyjąć w instalacjach — Łączy Nas Napięcie](https://laczynasnapiecie.pl/pytanie/jaki-spadek-napiecia-nalezy-przyjac-w-instalacjach-elektrycznych)

### 8.3 Ograniczenia naszego wzoru — czytać przed użyciem liczby

Przeniesione razem z kodem, bo autor poprzednika sam je nazwał:

1. **ΔU liczy pełny prąd obwodu przyłożony na KOŃCU najdłuższej trasy.**
   W pętli gniazdowej prąd maleje po drodze, więc realny spadek jest MNIEJSZY.
   To jest wartość z zapasem — czerwona lampka „za cienki przewód", a nie
   obliczenie do projektu.
2. **Wynik jest wart tyle, co wpisane `kW`.** Obwód oświetleniowy na LED-ach to
   realnie 0,05–0,15 kW; wpisane „0,5 kW z palca" zawyża ΔU kilkanaście razy.
   Dlatego `kW = 0` (brak danych) nie liczy ΔU wcale, zamiast pokazać liczbę
   z wypełniacza.
3. **Do wzoru wchodzi droga do najdalszego punktu (`cum`), nie suma metrów
   obwodu.** Obwód 12 gniazd potrafi mieć 60 m kabla przy 25 m do najdalszego
   gniazda — podstawienie sumy zawyża ΔU ponad dwukrotnie.
4. **Wzór na symetrię faz z poprzednika (`min. faza ÷ średnia`) jest ZGADNIĘTY
   z jednego zrzutu arkusza ZPE i NIEPOTWIERDZONY w źródle.** Nie jest jeszcze
   przeniesiony; jeśli będzie — musi jechać z tym ostrzeżeniem.

Przyjęte stałe: ρ_Cu = 1/56 Ω·mm²/m, cos φ = 0,95. 🟡

---

## 10. Schody — zapis na rzucie i światło (2026-12-15)

- Zapis wg PN-B-01025:2004 (źródło wtórne 🟡, [materiał Viessmann](https://www.viessmann.edu.pl/wp-content/uploads/T3_2_RT__KG.pdf)):
  oś biegu z kółkiem w miejscu rozpoczęcia wznoszenia i grotem w stronę
  wznoszenia; opis „liczba stopni × wysokość / głębokość"; na kondygnacji
  najniższej bieg do płaszczyzny cięcia, na wyższej widoczny w całości.
- Wysokość płaszczyzny cięcia: norma jej nie podaje, CAD ustawia per widok
  ([ArchiCAD](https://help.graphisoft.com/AC/28/POL/_AC28_Help/050_ViewsVB/050_ViewsVB-11.htm)).
  Przyjęte 1,0 m (`PLAN_CUT_HEIGHT`).
- Łącznik schodowy na dole i na górze schodów — praktyka, nie przepis (🟡,
  [Ropam](https://ropam.com.pl/jak-podlaczyc-wlacznik-schodowy-przewody-i-schemat-instalacji/)).
  Stąd reguła `info` „schody sterowane z jednego końca"; zasięg „światła nad
  schodami" 0,5 m wokół biegu przyjęty.

## 9. Do zrobienia

Skąd wziąć oryginały (sklep PKN, czytelnie, biblioteka uczelniana, zasady
kopiowania): [`OGRANICZENIA.md` §1, „Jak dotrzeć do oryginału"](OGRANICZENIA.md#jak-dotrzeć-do-oryginału-sprawdzone-2026-08-28).

- [ ] Kupić albo wypożyczyć PN-EN 60617-11 i przerysować symbole 1:1 (blokuje docelowe symbole na rzucie).
- [ ] Zweryfikować w oryginale PN-HD 60364-7-701: wymiary stref 0/1/2 (§4.1 ma
      liczby ze źródeł wtórnych), definicję strefy 0 oraz to, czy stała przegroda
      ogranicza zasięg strefy — na tym ostatnim opiera się ucinanie stref
      w `zones.ts`, a nie potwierdza go żadne z przejrzanych źródeł.
- [ ] Zweryfikować wymiary pionowych stref instalacyjnych w N SEP-E-002.
- [ ] Sprawdzić Rozporządzenie w sprawie warunków technicznych (dział instalacje elektryczne) — wymagania prawne, nie normowe.
- [ ] Potwierdzić w PN-B-01029 jednostki wymiarowania (mm) i rzędnych (m).
- [ ] Sprawdzić w oryginale PN-HD 60364-5-52, czy `AMPACITY` to kolumna B2 dla 3 żył obciążonych (§8.1) — dziś liczby są przepisane z poprzednika.
- [ ] Rozstrzygnąć, czy obowiązuje limit ΔU 3%/5% per obwód, czy 3% od licznika wg N SEP-E-002 (§8.2).
- [ ] Minimalna liczba gniazd i punktów świetlnych per typ pomieszczenia — nie znaleziono wiarygodnego źródła wtórnego, potrzebny oryginał N SEP-E-002.

---

## 9. Zastrzeżenie

Ten dokument jest notatką roboczą projektu, **nie wykładnią norm**. Aplikacja nie
zastępuje projektu branżowego ani uprawnionego elektryka.
