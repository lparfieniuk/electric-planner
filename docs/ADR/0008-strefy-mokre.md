# ADR 0008 — Strefy PN-HD 60364-7-701 i jedyny mebel w modelu

## Kontekst

Reguły stref łazienkowych to jedyna reguła bezpieczeństwa z poprzednika, której
nie mieliśmy. Strefy liczą się od OBRYSU wanny albo brodzika, a `BRIEF.md` §6
świadomie zostawiał meble poza zakresem — więc nie było od czego ich liczyć.

Poprzednik trzymał pełną listę mebli (`furniture[]`: wanna, prysznic, umywalka,
szafka, blat…) i używał jej głównie do rysunku 3D, którego u nas nie ma.

## Decyzja

Do modelu wchodzi JEDEN rodzaj mebla: `WetFixture` (`kind: bathtub | shower`,
`at`, `w`, `d`, `rot`) — schemat v3. Kryterium jest twarde: mebel wchodzi do
modelu wtedy i tylko wtedy, gdy jakaś reguła audytu go czyta. Umywalka, pralka
i blat nie mają żadnej reguły, więc ich nie ma.

Rdzeń w `src/core/zones.ts`:

- `zoneAt(level, p, h)` → `0 | 1 | 2 | null`, z górną granicą 2,25 m,
- `zonePlanAt(level, p)` → sam rzut poziomy, bez granicy wysokości; oprawa nad
  brodzikiem wisi na 2,80 m i `zoneAt` milczałaby o niej,
- strefę ucina ściana. Poprzednik testował przynależność do tego samego
  pomieszczenia (raster `roomGrid`); u nas `detectRooms` na realnym imporcie
  zwracał ZERO pomieszczeń, więc ucinamy widocznością: czy między wyrobem
  a punktem stoi ściana (`segmentsCross`).

## Konsekwencje

- Cztery reguły audytu: gniazdo w strefie, łącznik w strefie, oprawa
  w strefie / nad rzutem strefy, osprzęt w strefie bez RCD ≤ 30 mA.
- Wymiary (2,25 m, 0,60 m) są ze źródeł wtórnych — 🟡 w `NORMY.md` §4.1.
- Dwa założenia własne, opisane w `OGRANICZENIA.md`: definicja strefy 0 przez
  wysokość obrzeża i ucinanie strefy ścianą. To drugie działa w stronę MNIEJ
  bezpieczną (wycisza ostrzeżenia), więc gdy okaże się fałszywe — usunąć,
  nie poluzować.
- Narzędzie „Wanna" stawia wyrób jednym kliknięciem; rodzaj, wymiary i obrót
  zmienia inspektor. Rzut rysuje obrys i kreskowaną granicę strefy 2 — bez niej
  nie widać, dlaczego audyt krzyczy.
