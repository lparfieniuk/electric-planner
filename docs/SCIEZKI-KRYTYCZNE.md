# Ścieżki krytyczne — co sprawdzać przed każdym wydaniem

Spisane po pierwszym przejściu aplikacji w przeglądarce „jak użytkownik"
(2026-09-01, Chrome, `npm run dev`). Kryterium wejścia na tę listę: **ścieżka,
której awarię widać dopiero u wykonawcy albo wcale**. Kolejność = malejący koszt
pomyłki, nie kolejność klikania.

Testy jednostkowe (`npx vitest run`) pokrywają rdzeń. Ta lista jest o tym, czego
rdzeń nie widzi: układ panelu, przejścia między narzędziami, wyjścia do pliku.

---

## Jak to sprawdzać tanio

Aplikacja daje się prowadzić z konsoli przeglądarki, bez klikania po pikselach —
to skraca przejście z godziny do kilku minut:

```js
// stan dokumentu prosto z autozapisu (IndexedDB)
const dump = async () => { const db = await new Promise(r=>{const q=indexedDB.open('keyval-store'); q.onsuccess=()=>r(q.result)});
  const os = db.transaction('keyval','readonly').objectStore('keyval');
  const [k,v] = await Promise.all([
    new Promise(r=>{const q=os.getAllKeys(); q.onsuccess=()=>r(q.result)}),
    new Promise(r=>{const q=db.transaction('keyval','readonly').objectStore('keyval').getAll(); q.onsuccess=()=>r(q.result)})]);
  return Object.fromEntries(k.map((x,i)=>[x,v[i]])); };
const doc = async () => (await dump())['elplan:doc'].doc;

// rdzeń domenowy wprost w stronie (Vite serwuje moduły źródłowe)
const R = await import('/src/core/routing.ts');
const M = await import('/src/core/rooms.ts');

// pobrania bez zaśmiecania dysku
window.__caught = [];
const realClick = HTMLAnchorElement.prototype.click, realCreate = URL.createObjectURL;
window.__blobs = new Map();
URL.createObjectURL = b => { const u = realCreate.call(URL,b); window.__blobs.set(u,b); return u; };
HTMLAnchorElement.prototype.click = function(){ if(this.download){ window.__caught.push({name:this.download, href:this.href}); return; } return realClick.call(this); };

// import pliku bez okna systemowego
const feed = (input, file) => { const dt=new DataTransfer(); dt.items.add(file); input.files=dt.files;
  input.dispatchEvent(new Event('change',{bubbles:true})); };
```

**Autozapis jest debounce'owany (~1,5 s).** Odczyt stanu tuż po akcji pokaże
poprzednią wersję — to nie jest błąd aplikacji, tylko pułapka przy testowaniu.
Zawsze `await new Promise(r=>setTimeout(r,1500))` przed sprawdzeniem.

**Nie ufaj pikselom ze zrzutu.** Zrzut bywa przeskalowany (u mnie 3840 → 1512 px)
i odczyt liczby z etykiety myli 4 z 6. Liczby czytaj ze stanu albo z `zoom`.

---

## 1. Wyjścia dla wykonawcy — najwyższy koszt pomyłki

Plik wychodzi z aplikacji i wraca jako wykonana instalacja. Błąd tutaj kosztuje
kucie ściany, nie kliknięcie.

| Co | Jak sprawdzić | Na co patrzeć |
|---|---|---|
| **CSV rozdzielnicy** | przechwyć pobranie, policz pola | liczba kolumn nagłówka **równa** liczbie pól w każdym wierszu; przecinek dziesiętny; średnik w treści w cudzysłowie |
| **CSV zestawienia** | jw. | przecinek dziesiętny **w tym samym pliku** co „1,15×"; metry z tras zgodne z panelem TRASY |
| **Wydruk kondygnacji** | podmień `window.open`, przeczytaj HTML | rzut jako obraz, lista pomieszczeń, tabela obwodów, stopka z disclaimerem |
| **DXF rzutu** | przechwyć pobranie, wczytaj `parseDxf` | rundtrip: `unitSource === "header"`, `unitScale === 1` |
| **PNG rzutu** | przechwyć pobranie | niepuste, wymiary płótna |

**Regresja z 2026-09-01:** nagłówek CSV rozdzielnicy miał 11 nazw na 12 wartości
w wierszu — cały arkusz przesunięty o kolumnę, przekrój pod „Metrami". Plik
wyglądał poprawnie i przechodził testy, bo żaden test nie porównywał nagłówka
z wierszem. Test parzystości kolumn stoi teraz w `inventory.test.ts`.

---

## 2. Dostępność akcji w panelu — awaria niewidoczna

Panel boczny ma stałe 240 px. Rząd przycisków bez `flex-wrap` **wyjeżdża poza
panel na płótno**, gdzie nic go nie zasłania, ale płótno przechwytuje kliknięcie
(`elementFromPoint` zwraca `CANVAS`). Przycisk przestaje istnieć dla użytkownika,
a klik w jego miejsce **stawia puszkę na rzucie**.

**Sprawdzenie, jedna linijka w konsoli:**

```js
[...document.querySelectorAll('aside,div')].filter(e=>e.scrollWidth>e.clientWidth+1 && e.clientWidth>0 && e.clientWidth<260)
  .map(e=>({t:e.textContent.slice(0,40), sw:e.scrollWidth, cw:e.clientWidth}))
```

Pusto = dobrze. Każdy wynik to rząd, który wyjechał poza panel.

Dodatkowo: dla każdego przycisku w panelu `document.elementFromPoint(środek)`
ma zwracać ten przycisk, nie `CANVAS`.

**Regresja z 2026-09-01:** „PNG rzutu", „DXF rzutu" i „Drukuj kondygnację" były
**nieklikalne** — rząd pięciu przycisków miał 513 px treści na 200 px miejsca.
Wydruku nie dało się uruchomić z interfejsu w ogóle.

---

## 3. Geometria, która wycisza audyt

Pomieszczenie, którego nie ma, nie ma też reguł audytu. Zielony audyt na
niedomkniętym obrysie jest gorszy niż czerwony.

| Scenariusz | Oczekiwane |
|---|---|
| Dwie ścianki „na krzyż" w pokoju | 4 pomieszczenia, nie 1 (A1) |
| Przeciągnięcie końca ściany w pobliże **cudzego** narożnika | koniec **dokładnie** w narożniku, także poza siatką (A2) |
| Przeciągnięcie końca w pobliże **własnego** drugiego końca | ściana się **nie** zapada w punkt |
| Wolnostojący obrys w środku pokoju | powierzchnia pokoju **pomniejszona**, podpis **poza** wyspą (A6) |
| Dwa osobne budynki obok siebie | żaden nie odejmuje się od drugiego |

Sprawdzenie liczbowe bez klikania:
`(await import('/src/core/rooms.ts')).detectRooms((await doc()).levels[0].walls)`

---

## 4. Ramki mieszane — rzut nie widzi wysokości

Rzut jest widokiem z góry, więc **łącznik nad gniazdem ma ten sam punkt co
gniazdo**. Wszystko, co pyta „czy te dwie puszki to jedna ramka", musi pytać też
o wysokość — inaczej układ pionowy przy drzwiach jest nie do odróżnienia od
ramki podwójnej.

| Układ | Oczekiwane |
|---|---|
| Łącznik 1,05 m **nad** gniazdem 0,30 m (ten sam `off`) | dwie osobne puszki; audyt milczy; „Wyrównaj puszki w ramkach" **nic nie rusza** |
| Łącznik + gniazdo **obok siebie** 6 cm, ta sama wysokość | jedna puszka, dwa mechanizmy różnych rodzajów, `frameModules = 2` |
| Dwie puszki obok siebie, 1,05 i 1,12 m | zgłoszone jako krzywa ramka i wyrównywane — to nadal ma działać |
| Gniazdo 400 V 1,40 m nad łącznikiem 1,05 m | nie ruszane (0,35 m to celowy odstęp z `settings.heights`) |
| Ramka mieszana z łącznikiem na obwodzie oświetleniowym | audyt **nie** zgłasza „rozdzielonych obwodów" |

Próg rozstrzygający: `FRAME_DH_MAX` w `core/collisions.ts`. Trzy miejsca go
używają przez wspólny `sameFrame` — jeśli dojdzie czwarte, ma iść tą samą drogą,
a nie liczyć odległości samodzielnie.

**Rysowanie ramki mieszanej — naprawione 2026-09-01 (P8 poz. 14).** Ramka nie
istnieje na rzucie: każdy aparat ma własny symbol, rozsunięty wzdłuż ściany
(`docs/NORMY.md` §1.1). **Sprawdzenie:** puszka z łącznikiem i gniazdem ma na
rzucie DWA symbole obok siebie, żaden z cyfrą 2; puszka z dwoma gniazdami ma
jeden symbol z cyfrą 2.

---

## 5. Kondygnacje i piony — najmniej używana część

| Krok | Pułapka |
|---|---|
| Dodaj kondygnację → „Kopiuj ściany z dołu" | na **najniższej** przycisk ma być `disabled` z powodem w `title` (P8 poz. 9) |
| Postaw pion na piętrze | ma od razu obejmować **dwie** kondygnacje: tę z rozdzielnicą, a jak jej tu nie ma — sąsiednią niżej (P8 poz. 6) |
| Odznacz drugą kondygnację w inspektorze pionu | trasowanie **po cichu** spada na trasę zastępczą po bieżącym poziomie — pion widać na rzucie, a metraż jest jak bez pionu |
| TRASY I METRAŻ | metraż ma się zmienić po podpięciu pionu; przy dwóch pionach wygrywa **tańszy trasą**, nie bliższy w linii prostej (A3) |

---

## 5b. Widok 3D — drugi widok tego samego modelu

Nie ma synchronizacji między widokami, bo nie ma czego synchronizować: 3D jest
funkcją modelu (`core/model3d.ts`). Awarią byłoby więc **rozjechanie się** obu
widoków, nie ich niezgodność w czasie.

| Ścieżka | Oczekiwane |
|---|---|
| „Puszka" + klik w ścianę w 3D | puszka na wysokości standardowej rodzaju (gniazdo 0,30 m), a po przełączeniu na rzut — w tym samym miejscu |
| „Wybór" + klik w ścianę w 3D | **nic nie stawia**, tylko zaznacza; inaczej obracanie sceny sypie puszkami |
| Ściana z oknem | w 3D widać otwór: filarki po bokach, nadproże nad, podokiennik pod |
| Widok 3D → PNG rzutu / Drukuj | przyciski **wyłączone** z powodem w `title` — powstają ze zrzutu rzutu, nie sceny |
| Pierwsze wejście w 3D | krótkie „Wczytywanie widoku 3D…", potem scena (`three.js` idzie osobnym kawałkiem) |
| Przełącznik „symbole normowe / punkty" | symbole to TE SAME znaki co na rzucie (wspólny `drawBox`), nie osobne kształty — poprawka symbolu w `symbols.ts` musi zmienić oba widoki |
| Ramka z łącznikiem i gniazdem w 3D | dwa symbole obok siebie, tak jak na rzucie — nie jeden z cyfrą (P8 poz. 14) |

Sprawdzenie odwracalności bez klikania — to warunek, na którym stoi cały widok:
```js
const M = await import('/src/core/model3d.ts');
const lvl = (await doc()).levels[0];
const f = M.fixturePoints3d(lvl)[0];
const wall = lvl.walls.find(w => w.id === lvl.boxes[0].anchor.wallId);
M.pickToAnchor(f.at, wall, lvl); // off i side muszą wrócić takie same
```

---

## 6. Trwałość danych

| Ścieżka | Oczekiwane |
|---|---|
| Rysuj → odśwież stronę (F5) | projekt wraca z autozapisu |
| „Zapisz" → „Wczytaj" ten sam plik | dokument identyczny **co do treści** (kolejność kluczy po `Zod.parse` się zmienia — porównuj po polach, nie po `JSON.stringify`) |
| Podkład DXF → odśwież | geometria wraca z IndexedDB (`dxf_*`), nie z pliku projektu |
| Import DXF bez `$INSUNITS` | komunikat z **nazwą przyjętej jednostki** i listą tych, które też pasowały (A5) |
| Import DXF z **kłamliwym** `$INSUNITS` (np. rysunek w metrach deklarujący mm) | podkład wchodzi w skali budynku, a nie 1000× za mały; komunikat zaczyna się od „Nagłówek pliku deklaruje…" (P8 poz. 15) |

| Import DXF z opisami pomieszczeń | opisy wchodzą jako etykiety kondygnacji (komunikat „Przeniesiono N opisów…"), a łańcuchy wymiarowe NIE (P8 poz. 16) |

| Import PDF z dokumentacji wielostronicowej | wczytuje stronę z pola „s.", nie zawsze pierwszą; komunikat podaje numer i liczbę stron (P9 poz. 17) |
| Import PDF rzutu **architektonicznego** z wymiarami | skala odczytana automatycznie, arkusz wychodzi kilkadziesiąt metrów, nie kilkaset (P9 poz. 18–19) |
| Import PDF rzutu **branżowego** (bez wymiarów) | brak autokalibracji, ale **z komunikatem** i włączonym narzędziem Kalibracja — nie po cichu |

**Skąd wziąć plik do tej ścieżki:** publiczne próbki z listy w `BRIEF.md` §6b —
`floor-plan-apartment.dxf` z dwgvieweronline.com ma dokładnie ten defekt. Własne
DXF-y pisane do testów go NIE mają, bo w nich nagłówek zawsze zgadza się z treścią.

---

## 7. Rzeczy, które audyt przepuszcza (świadomie albo nie)

Sprawdzone 2026-09-01, wszystkie trzy **zamknięte tego samego dnia** (P8 5, 6,
7, 8) — zostają tu jako ścieżki do sprawdzenia, nie jako lista braków:

- Puszka postawiona **kilkanaście metrów poza budynkiem** (np. omyłkowym klikiem
  w płótno) była trasowana i wchodziła do metrażu. W teście dała 16,2 m z 31,0 m
  całości — ponad połowę zestawienia kabli — a jedyny ślad to informacyjne
  „1 mechanizm bez obwodu". *Dziś:* uwaga „punkt poza obrysem kondygnacji"
  z odległością od budynku. **Sprawdzenie:** postaw puszkę kilkanaście metrów
  obok ścian → uwaga jest.
- Pion przebijający jedną kondygnację. *Dziś:* nowy pion sam łączy się
  z kondygnacją rozdzielnicy albo sąsiednią. **Sprawdzenie:** dwie kondygnacje,
  postaw pion na piętrze → w inspektorze zaznaczone DWA poziomy.
- Pomieszczenia bez nazw: audyt wypisywał cztery identyczne wiersze
  „pomieszczenie bez nazwy", a klik w wiersz **zamykał cały panel**. *Dziś:*
  wiersz ma współrzędne podpisu, a audyt jest panelem bocznym — klik lokalizuje
  i **zostawia listę otwartą**. **Sprawdzenie:** dwa bezimienne pokoje → dwa
  różne wiersze; klik w uwagę → panel dalej widoczny, rzut też.

---

## Minimalne przejście przed wydaniem (~10 minut)

1. Narysuj pokój 6×4 z wpisanych długości, dołóż dwie ścianki na krzyż → **4 pomieszczenia**.
2. Rząd przycisków: uruchom jednolinijkowiec z §2 → **pusto**.
3. Rozdzielnica + obwód + RCD + puszki → audyt pokazuje uwagi, klik w uwagę lokalizuje.
4. Łącznik nad gniazdem na tym samym `off` → „Wyrównaj puszki w ramkach" **nic nie rusza**.
5. Druga kondygnacja, kopia ścian, pion **z zaznaczonym Parterem** → metraż niezerowy.
6. Oba CSV: policz kolumny nagłówka i wiersza, poszukaj kropki dziesiętnej.
7. Wydruk: HTML ma rzut, pomieszczenia, obwody, stopkę.
8. F5 → projekt wraca.
9. Import publicznego DXF-a z §6 (ten z kłamliwym nagłówkiem) → podkład wielkości
   budynku, w JEDNYM komunikacie „Nagłówek pliku deklaruje…" i „Przeniesiono 6
   opisów…"; w etykietach kondygnacji nie ma „12000" ani „9000".
10. Import publicznej dokumentacji PDF ze strony z rzutem → wczytana ta strona,
    a nie tytułowa; skala arkusza rzędu kilkudziesięciu metrów, nie kilkuset.
