# 111 Gaming-Challenges

Eine kleine Website zum Abhaken von 111 harten Gaming-Challenges – von Malenia bis NES-Tetris.

**Live:** https://luca-356.github.io/111-Gaming-Challenge/

## Funktionen

- Challenges abhaken (mit Datum „Geschafft am“ und Notizen)
- Fortschritt gesamt, pro Schwierigkeit und pro Kategorie
- Suche, Filter nach Status, Kategorie und Schwierigkeit
- „Was spiel ich als Nächstes?“ würfelt eine offene Challenge aus
- Hell/Dunkel-Modus, fürs Handy optimiert, lässt sich zum Home-Bildschirm hinzufügen

## Wo wird der Fortschritt gespeichert?

Lokal im Browser (localStorage) – es gibt keinen Server. Über **⋯ → Übertragungs-Link erstellen**
lässt sich der Fortschritt per Link aufs Handy bzw. an den PC übertragen. Zusätzlich gibt es ein
Backup als JSON-Datei.

## Challenges bearbeiten

Alle Challenges stehen in [`challenges.js`](challenges.js). Neue Einträge brauchen eine neue,
eindeutige `id`; bestehende ids nicht ändern, sonst passt der gespeicherte Fortschritt nicht mehr.
