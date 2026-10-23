# ADR 0009 — Rozdzielnica jako dokument (schemat v4)

## Kontekst

MVP kończyło się na „da się zaprojektować". Wydruk był poglądowy: bez metryki,
bez numeracji obwodów, z różnicówką jako `boolean`. Elektryk pyta „które obwody
wiszą na tej samej różnicówce" — a tego z `rcd: true` nie da się odpowiedzieć.

## Decyzja

Schemat v4. Pierwsza migracja, która PRZEPISUJE dane, a nie tylko podbija numer:

- `Rcd` jako osobny obiekt (`name`, `rating` [mA], `type` AC/A/F/B) w projekcie;
  obwód wskazuje ją przez `rcdId`. Migracja v3 → v4 tworzy jedną wspólną „RCD1"
  30 mA typ A i wiąże z nią obwody, które miały `rcd: true` — tak wyglądał stan
  faktyczny, bo starszy format nie umiał rozróżnić dwóch różnicówek.
- `circuit.nr` — numer na wydruku. 0 = nienadany i sortuje się na koniec.
- `docInfo` — obiekt, adres, inwestor, wykonawca, WLZ, zabezpieczenie
  przedlicznikowe, współczynnik jednoczesności.

## Konsekwencje

- Audyt „strefa bez RCD" sprawdza też `rating`: różnicówka 300 mA w łazience
  jest tak samo błędem jak jej brak.
- Zestawienie materiału ma kolumnę „do zamówienia": metry z tras × 1,15,
  w górę do pełnego kręgu 50 m. Zapas jest praktyką wykonawczą, nie normą —
  napisane wprost w CSV.
- Moc obliczeniowa = suma mocy × współczynnik jednoczesności. Współczynnik
  wpisuje projektant; aplikacja go nie zgaduje (domyślnie 1).
- `boardCsv` i wydruk niosą numer, nazwę różnicówki i metrykę.
