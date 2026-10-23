# ADR 0007 — Import zapisu v4 poprzednika

## Kontekst

Poprzednik zapisuje płaski JSON v4: `devices[]` (typy `g1/g2/gb/gip/l1/l2/ls/lk/
rj/tv/kk/cz/rz/wy`, kotwica `wallId+off+side` albo wolne `x,y`), `lamps[]`,
`labels[]`, obwody jako napisy (`"GN-KUCH"`), grupy sterowania jako napisy `ctrl`
i klawisze `buttons[].ctrl`. Pliki są prywatne — w repo trafia tylko importer,
nigdy dane.

## Decyzja

`src/core/legacy-import.ts`: czysta funkcja JSON → `Project`, wszystko do
`levels[0]` (model i tak jest wielokondygnacyjny od pierwszego commita).

- urządzenia → mechanizmy; punkty bliższe niż **6 cm** (ta sama ściana i
  zbliżone `off`, albo bliskie `x,y`) scalają się w JEDNĄ puszkę wielokrotną;
- `rz` → `Board` (nie puszka); naścienna RZ dostaje punkt liczony jak u
  poprzednika (off + odsunięcie na lico ściany),
- napisy obwodów → `Circuit`; rodzaj z prefiksu nazwy: `GN*` = gniazda,
  `OŚ/OS/Ł*` = oświetlenie, reszta dedykowana,
- napisy `ctrl`/klawisze → `CtrlGroup` z zachowaniem nazwy,
- lampy → oprawy, etykiety zostają etykietami,
- podkład pomijamy — to względna ścieżka na dysku autora.

Weryfikacja licznikami na realnym pliku (BRIEF §3): 102 urządzenia → 101
mechanizmów (RZ rozdzielnicą) w 82 puszkach, 23 lampy, 18 grup, 8 obwodów,
0 pominiętych. Plik weryfikacyjny nie wchodzi do repo.

## Konsekwencje

- Progi 6 cm są heurystyką scalania banków; dziwny układ może scalić za dużo —
  audyt „osprzęt zdublowany" z poprzednika nie jest potrzebny, bo duplikaty znikają
  już na wejściu.
- Rodzaj obwodu zgadywany z prefiksu: nietypowa nazwa (bez GN/OŚ) wyląduje jako
  „dedykowany", co jest bezpieczne.
