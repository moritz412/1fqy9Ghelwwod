# Umsetzungsstand – spielbarer Prototyp (Stufe 1, Vertical Slice)

Stand: 06.12.2026

## Geänderte Entscheidungen

| Thema | Plan (docs/01, 06) | Jetzt | Grund |
|---|---|---|---|
| Engine | Godot 4 | **Web: TypeScript + three.js + Vite** | Wunsch der Projektleitung: spielbar auf dem iPad. Läuft in Safari, ohne App Store und ohne Installation |
| Zielplattform | PC | **iPad (Safari, Touch)**, Desktop-Browser zusätzlich mit Tastatur | wie oben |
| Veröffentlichung | – | **privat** (nur für die Projektleitung) | Wunsch der Projektleitung |
| Geodaten | OSM + Berliner Open Data | **nur Geoportal Berlin (WFS, gdi.berlin.de)** | Overpass und Geofabrik waren aus der Entwicklungsumgebung nicht erreichbar. Die Berliner Daten sind genauer und haben die freiere Lizenz |

## Datenquellen und Lizenzen

Alle Quellen: Geoportal Berlin, Lizenz **Datenlizenz Deutschland – Zero – Version 2.0** (dl-de/zero-2.0). Sie erlaubt jede Nutzung ohne Namensnennung; genannt werden die Quellen trotzdem im Titelbildschirm.

| Dienst | Inhalt | Verwendung |
|---|---|---|
| `alkis_gebaeude` | Gebäudegrundrisse, Geschosszahl, Funktion, Adresse | 2505 Gebäude als Kubaturen mit Fassadentyp |
| `detailnetz` | Straßenabschnitte mit Namen, Klasse, Richtung | Straßennamen, Verkehrsgraph, Ampelknoten |
| `strassenbefahrung` | 29 Ebenen: Fahrbahn, Gehweg (mit Belag), Radweg, Parkflächen, Grün, Baumscheiben, Markierungen, Bordsteine, Lichtsignalanlagen, Verkehrszeichen, Poller, Bänke, Papierkörbe, Fahrradbügel, Hydranten, Litfaßsäulen u. a. | Bodenflächen und Stadtmöbel an ihren echten Positionen |
| `baumbestand` | Straßen- und Anlagenbäume mit Höhe, Kronendurchmesser, Gattung | 6295 Bäume |

**Generiert** (dafür gibt es keine offenen Daten, im Datensatz als `generated` markiert): die Straßenlaternen (regelbasiert am Gehwegrand) und die Fußgängerwege.
Gebiet: rund 3,2 × 1,35 km um Kantstraße 103, von westlich der Wilmersdorfer Straße bis über den Breitscheidplatz hinaus, mit Savignyplatz und Ku'damm.
Koordinaten: EPSG:25833; der Ursprung liegt am Hauseingang Kantstraße 103.

Neu erzeugen: `python3 tools/geopipeline/build_world.py`. Die Rohdaten in `data/raw/` sind nicht eingecheckt und werden über WFS-GetFeature (GeoJSON, EPSG:25833) neu geladen.

## Funktionsstand

| Bereich | Status | Anmerkung |
|---|---|---|
| Weltgeometrie aus Geodaten (Straßen, Gehwege, Gebäude, Bäume, Stadtmöbel) | GETESTET | Sichtprüfung per Screenshot an Kantstraße, Savignyplatz und Ku'damm |
| Fassaden | IMPLEMENTIERT | prozedural (Altbau, Nachkrieg, Büro). **Nicht** die echten Fassaden, auch nicht die von Nr. 103 |
| Spielerfigur, Gehen/Rennen/Springen, Kollision, Kamera | GETESTET | Touch-Joystick und Tastatur |
| Innenräume: Wohnung, Treppenhaus, Kantkiosk (fiktiv) | GETESTET | |
| Tageszeit, Sonnenstand für Berlin, Nacht mit Fenster- und Laternenlicht | GETESTET | 1 echte Sekunde = 0,5 Spielminuten |
| Autoverkehr (Verkehrsfolgemodell, Ampeln, Einbahnstraßen, Busse) | IMPLEMENTIERT | einfaches Verhalten, keine Spurwechsel, keine Unfälle |
| Passanten, abhängig von Tageszeit und Wochentag | IMPLEMENTIERT | |
| NPCs mit Tagesablauf: Hanne (Nachbarin), Murat (Kiosk) | GETESTET | Unit-Tests für Dialoge und Tagesablauf |
| Dialogsystem, Bedingungen und Effekte, Gedächtnis, Beziehung | GETESTET | 16 Unit-Tests insgesamt |
| Aushilfsjob im Kantkiosk: tägliche Schicht ab 6:45 (Ware einräumen, kassieren, Wechselgeld), Lohn und Trinkgeld, Murat reagiert auf Pünktlichkeit und Leistung | GETESTET | Unit-Tests und ein kompletter Durchlauf über die Oberfläche |
| Inventar, Geld (Bar/Konto), Einkauf, Kontoauszug | GETESTET | Kauf im Kiosk über die Oberfläche geprüft |
| Handy: Karte, Tasche, Kontakte, Aufgaben, Bank, Speichern, Einstellungen | IMPLEMENTIERT | |
| Speichern/Laden (localStorage, Versionierung) | GETESTET | Spielstände bleiben nur auf diesem Gerät, in diesem Browser |
| Test auf einem echten iPad | **NICHT BEGONNEN** | bisher nur Chromium headless mit Software-Rendering. Performance auf dem iPad ist ungeprüft |
| Fahrzeuge selbst fahren, Charlottenburg und ganz Berlin, Missionen, Audio über Ambient hinaus | NICHT BEGONNEN | Stufen 2–9 |

## Bekannte Mängel

- Gebäude sind Kubaturen mit Flachdach und prozeduraler Fassade; Dachformen und Hinterhöfe sind vereinfacht.
- Türen sitzen an den amtlichen Eingangspunkten, aber nicht immer an der optisch passenden Stelle der Fassade.
- Passanten weichen Hindernissen nur einfach aus.
- Auf dem iPad startet das Spiel mit der Qualitätsstufe „Niedrig“. Umstellen geht im Handy unter Einstellungen; die Änderung wirkt beim nächsten Start.
