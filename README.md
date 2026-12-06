# PROJECT BERLIN

Open-World-Spiel in einer originalgetreu nachgebildeten Berliner Innenstadt.
Startpunkt: **Kantstraße 103, 10627 Berlin**. Erstes Zentrum: **Kurfürstendamm**. Erster vollständiger Bezirk: **Charlottenburg**. Langfristig: **ganz Berlin**.

> Eigenständiges Spiel. Keine Übernahme geschützter Inhalte, Figuren, Dialoge, Musik, Missionen, Marken oder Assets anderer Spiele.

## Projektstand

Die Entscheidung ist umgesetzt: Gebaut wird als **Webspiel (TypeScript + three.js)**, spielbar im iPad-Safari. Details und den ehrlichen Funktionsstand enthält [`docs/07_Umsetzungsstand.md`](docs/07_Umsetzungsstand.md).

| Bereich | Status |
|---|---|
| Planung (docs/00–06) | IMPLEMENTIERT. Die Engine-Empfehlung Godot ist durch die Web-Entscheidung ersetzt |
| Geodatenpipeline (Geoportal Berlin, dl-de/zero-2.0) | GETESTET |
| Vertical Slice: Kantstraße 103 bis Ku'damm | IMPLEMENTIERT, auf echtem iPad noch NICHT getestet |

### Starten

```bash
cd game
npm install
npm run dev        # Entwicklung
npx vite build     # erzeugt game/dist (statisch, läuft in jedem Browser)
npx vitest run     # Unit-Tests
```

Steuerung iPad: linke Bildschirmhälfte ziehen = gehen, rechte Hälfte wischen = umsehen. Dazu kommen die Tasten Aktion, Rennen und Springen; das Handy-Symbol öffnet Karte, Tasche, Aufgaben und Speichern.
Steuerung Tastatur: WASD gehen, Maus ziehen = umsehen, E Aktion, Shift rennen, Leertaste springen, M Handy.

## Dokumentation

| Datei | Inhalt |
|---|---|
| [`docs/00_Bestandsaufnahme.md`](docs/00_Bestandsaufnahme.md) | A: Analyse des vorhandenen Projekts und der Entwicklungsumgebung |
| [`docs/01_Technische_Bewertung.md`](docs/01_Technische_Bewertung.md) | B: Bewertung der Engines, Rendering, Pipeline, Performance, Empfehlung |
| [`docs/02_Geografische_Strategie.md`](docs/02_Geografische_Strategie.md) | C: Geodaten, Lizenzen, Koordinatensystem, Rekonstruktion Kantstraße bis Ku'damm |
| [`docs/03_Spielarchitektur.md`](docs/03_Spielarchitektur.md) | D: Module, Schnittstellen, Datenformate |
| [`docs/04_Roadmap.md`](docs/04_Roadmap.md) | E: Stufe 0 bis 9 mit Arbeitspaketen, Abnahmekriterien, Risiken, Tests |
| [`docs/05_Vertical_Slice.md`](docs/05_Vertical_Slice.md) | F: Erster spielbarer Prototyp |
| [`docs/06_Offene_Entscheidungen.md`](docs/06_Offene_Entscheidungen.md) | Entscheidungen, die vor Stufe 0 getroffen werden müssen |
| [`docs/07_Umsetzungsstand.md`](docs/07_Umsetzungsstand.md) | Getroffene Entscheidungen, Datenquellen, Funktionsstand, bekannte Mängel |

## Statuswerte

`NICHT BEGONNEN` → `IN ENTWICKLUNG` → `IMPLEMENTIERT` → `GETESTET` → `ABGENOMMEN`

Implementiert heißt noch nicht getestet. Als abgenommen gilt etwas erst, wenn die Projektleitung es bestätigt hat.
