# Electric Planner

Projektowanie instalacji elektrycznych w budynkach wielokondygnacyjnych: rzut,
osprzęt, obwody, trasowanie z metrażem, audyt, zestawienia, wydruk.
**Lokalnie w przeglądarce — bez konta, bez serwera, bez telemetrii.** Plik
projektu zostaje na dysku użytkownika.

> **Status: MVP domknięte, trwa droga do produktu.** Kondygnacje ze ścianami
> i otworami, wykrywanie pomieszczeń, podkłady DXF/obraz/PDF z kalibracją,
> puszki z mechanizmami i symbolami normowymi, obwody, grupy sterowania,
> rozdzielnice, piony, trasowanie A* z metrażem, spadek napięcia i bilans faz,
> strefy łazienkowe PN-HD 60364-7-701, 36 reguł audytu, autozapis, eksport
> CSV / DXF / PNG i wydruk z metryką, import projektu poprzedniej wersji.
> Plan dalszych prac: [`BRIEF.md`](BRIEF.md) §6a (kroki P1–P6).

> ⚠️ Narzędzie pomocnicze. **Nie zastępuje projektu branżowego ani uprawnionego
> elektryka.**

> 🇵🇱 **Aplikacja jest po polsku i pod polskie przepisy.** Reguły audytu, limity
> i konwencje rysunku opierają się na polskich wydaniach norm (PN-HD, PN-EN,
> N SEP-E-002) oraz na sieci 230/400 V. Nie tłumaczymy interfejsu, dopóki nie ma
> zestawu reguł dla innego kraju — przetłumaczony audyt wyglądałby na
> uniwersalny, a nie jest. Uzasadnienie: [`BRIEF.md`](BRIEF.md) §6a, krok P6.

![Rzut przykładowego mieszkania z trasami przewodów](docs/screenshots/rzut-i-trasy.png)

*Przykładowy projekt wbudowany w aplikację (przycisk **Przykład**): rzut, osprzęt,
trasy przewodów z metrażem, bilans faz. Wszystkie zrzuty pokazują ten przykład —
prawdziwe rzuty domów nie trafiają do repozytorium.*

## Skąd to się wzięło

Poprzednia wersja (jeden plik HTML, vanilla JS) doprowadziła do wykonania realną
instalację w domu 184 m² — 102 punkty osprzętu, ~550 m kabla. Zadziałała i
pokazała, gdzie leżą granice: płaski model bez kondygnacji, obwód jako wolny
tekst, ikony zamiast symboli normowych. To repo powstaje z tamtych lekcji —
spisane w [`docs/LEKCJE-POPRZEDNIKA.md`](docs/LEKCJE-POPRZEDNIKA.md).

## Uruchomienie

```bash
pnpm install
pnpm dev
```

| Polecenie | Co robi |
|---|---|
| `pnpm dev` | serwer deweloperski |
| `pnpm test` | testy rdzenia domenowego (Vitest) |
| `pnpm test:cov` | testy z raportem pokrycia (`coverage/`) |
| `pnpm build` | typecheck + build produkcyjny |
| `pnpm check` / `pnpm fix` | lint i format (Biome) |

## Obsługa

| Klawisz / gest | Działanie |
|---|---|
| `V` | narzędzie wyboru (przeciąganie = przesuwanie widoku) |
| `W` | rysowanie ścian — klik za klikiem, łańcuchem |
| cyfry + `Enter` | długość rysowanej ściany w milimetrach — wskaż kierunek myszą, wpisz `4200`, zatwierdź |
| `Backspace` | popraw wpisywaną długość |
| `D` / `O` / `P` | drzwi / okno / przejście w ścianie |
| `B` / `L` | puszka / oprawa |
| Miarka | dwa kliknięcia = odległość w mm i m; trzecie zaczyna nowy pomiar |
| `Del` | usuń zaznaczony element |
| `Esc` | przerwij bieżącą operację |
| `Ctrl/Cmd + Z`, `+ Shift` | cofnij / ponów |
| `Shift + przeciągnięcie` | zaznaczenie ramką i edycja zbiorcza |
| `Ctrl/Cmd + C` / `V` | kopiuj i wklej zaznaczony osprzęt — na tej samej kondygnacji kopia siada 30 cm obok, na innej w tym samym miejscu |
| kółko myszy | zoom w punkcie pod kursorem |
| prawy przycisk | przesuwanie widoku w każdym narzędziu |

Ściany dociągają się do siatki 10 cm i prostują do poziomu/pionu przy małej
odchyłce; przy wpisanej długości kierunek dociąga się do wielokrotności 45°.
Kondygnacja poniżej bieżącej rysuje się jako „kalka", a przycisk *Kopiuj ściany
z dołu* przenosi obrys na nową kondygnację. Zamknięte obrysy ścian są
automatycznie rozpoznawane jako pomieszczenia i podpisywane powierzchnią —
liczone z grafu ścian, nie zapisywane w pliku.

Wymiary liniowe w milimetrach, rzędne kondygnacji w metrach ([ADR 0003](docs/ADR/0003-jednostki.md)).

**Podkłady.** „Wgraj DXF" wczytuje rzut architekta jako wektory — skala bierze
się z nagłówka pliku ([ADR 0004](docs/ADR/0004-podklad-dxf.md)). Obraz i PDF
kalibruje się dwoma punktami po znanych wymiarach; PDF kalibruje się też
automatycznie z wymiarów odczytanych z rysunku. Podkład należy do kondygnacji,
ma przełącznik widoczności i suwak krycia, a jego geometria siedzi w IndexedDB
przeglądarki, nie w pliku projektu (przenosząc plik na inny komputer, wgraj
podkład ponownie — aplikacja ostrzeże).

**Zacznij od przykładu.** Przycisk *Przykład* wczytuje mieszkanie 48 m²
z kompletem osprzętu, obwodów, różnicówką i wanną — widać na nim, jak wygląda
gotowy projekt, zanim narysujesz pierwszą ścianę. *Dopasuj* ustawia widok na
rzucie, gdy plan ucieknie poza ekran.

**Instalacja.** Puszki stawiasz na ścianie albo wolnostojąco, każda ma wysokość
montażu i mechanizmy (gniazda 230 V i 400 V, łączniki, RTV/LAN, wypusty).
Obwody i grupy sterowania definiujesz w panelu i przypisujesz w inspektorze;
rozdzielnica i piony wiążą kondygnacje. Obwód ma moc, fazę, zabezpieczenie,
przekrój i różnicówkę — z tego liczy się spadek napięcia i bilans faz
(przycisk *Rozłóż fazy* rozkłada obwody na L1/L2/L3). Przełącznik
*Trasy i metraż* uruchamia trasowanie A*.

**Wanna i brodzik** to jedyne meble w modelu — od ich obrysu liczą się strefy
PN-HD 60364-7-701, a rzut rysuje granicę strefy 2.

**Audyt** sprawdza kondygnację: strefy łazienkowe, obwody 400 V, topologię grup
schodowych, kolizje osprzętu z otworami i ze sobą nawzajem, szczeliny w obrysie
ścian, pomieszczenia bez gniazda czy światła, limity punktów na obwodzie.
Panel *Porządki* poprawia hurtem to, co audyt zgłasza: wysokości łączników,
puszki w jednej ramce, brakujące obwody, numerację.

**Oddanie wykonawcy.** *Metryka projektu* (obiekt, inwestor, WLZ, współczynnik
jednoczesności) trafia na wydruk i do CSV. *Zestawienie CSV* liczy materiał
z zapasem kabla i zaokrągleniem do kręgu; *Rozdzielnica CSV* daje tabelę obwodów
z ΔU; *PNG rzutu* i *DXF rzutu* wypuszczają rysunek do innych programów.

**Autozapis.** Dokument zapisuje się w przeglądarce co sekundę bezczynności,
a dziesięć ostatnich migawek jest do przywrócenia przyciskiem *Kopie*. To
zabezpieczenie przed zamkniętą kartą, nie kopia zapasowa — plik `.elplan.json`
zapisuj sam.

![Audyt kondygnacji](docs/screenshots/audyt.png)

*Audyt sprawdza 36 reguł. Na przykładzie zostają dwie uwagi „do rozważenia" —
błędów i ostrzeżeń nie ma, bo przykład ma uczyć dobrych nawyków.*

## Jak to jest zbudowane

```
src/core/    rdzeń domenowy — czysty TypeScript, zero DOM, testowalny
src/app/     stan (Zustand) i rzut 2D (Canvas)
docs/        normy, lekcje, decyzje architektoniczne (ADR)
```

Rdzeń domenowy jest jedyną warstwą chronioną: geometria, obwody, trasowanie i
audyt nie wiedzą nic o Reakcie ani o canvasie. UI jest cienki i wymienny.

- Stack i uzasadnienia: [`docs/ADR/0001-stack.md`](docs/ADR/0001-stack.md)
- Model danych: [`docs/ADR/0002-model-dokumentu.md`](docs/ADR/0002-model-dokumentu.md)
- Jednostki: [`docs/ADR/0003-jednostki.md`](docs/ADR/0003-jednostki.md)
- Podkład DXF: [`docs/ADR/0004-podklad-dxf.md`](docs/ADR/0004-podklad-dxf.md)
- Otwory i osprzęt: [`docs/ADR/0005-otwory-i-osprzet.md`](docs/ADR/0005-otwory-i-osprzet.md)
- Trasowanie: [`docs/ADR/0006-trasowanie.md`](docs/ADR/0006-trasowanie.md)
- Import z poprzedniej wersji: [`docs/ADR/0007-import-poprzednika.md`](docs/ADR/0007-import-poprzednika.md)
- Strefy łazienkowe i jedyny mebel w modelu: [`docs/ADR/0008-strefy-mokre.md`](docs/ADR/0008-strefy-mokre.md)
- Rozdzielnica jako dokument: [`docs/ADR/0009-rozdzielnica-dokument.md`](docs/ADR/0009-rozdzielnica-dokument.md)
- Autozapis: [`docs/ADR/0010-autozapis.md`](docs/ADR/0010-autozapis.md)
- Normy i konwencje rysunku: [`docs/NORMY.md`](docs/NORMY.md)
- **Czego aplikacja NIE wie:** [`docs/OGRANICZENIA.md`](docs/OGRANICZENIA.md)
- Co pożyczyliśmy od innych planerów: [`docs/RESEARCH-PLANNERY.md`](docs/RESEARCH-PLANNERY.md)

## Prywatność

Aplikacja nie wysyła nigdzie żadnych danych. Rzut domu to informacja wrażliwa
(adres, rozkład pomieszczeń), więc backendu nie ma i nie będzie. Podkłady rzutów
i pliki projektów użytkownika nie trafiają do tego repozytorium — pilnuje tego
`.gitignore`.

## Licencja

MIT — [`LICENSE`](LICENSE).
