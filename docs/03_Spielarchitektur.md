# D. Spielarchitektur

Status: IMPLEMENTIERT (Entwurf) · gilt für die empfohlene Godot-Variante, lässt sich auf UE5 übertragen (Spalte „UE5-Entsprechung")

## 1. Leitprinzipien

1. **Daten statt Code für Inhalte.** NPCs, Dialoge, Missionen, Gegenstände, Fahrzeuge, Geschäfte, Immobilien und Ereignisse sind JSON-Dateien mit JSON-Schema. Neue Inhalte erfordern keinen Engine-Umbau.
2. **Eine gemeinsame Bedingungs- und Effektsprache** für Dialoge, Missionen, Zufallsereignisse, Ladenpreise und NPC-Reaktionen. Damit verhält sich das Spiel überall konsistent.
3. **Simulation getrennt von Darstellung.** NPCs, Verkehr, Geschäfte und Polizei existieren als Daten in einer Simulation. Nur in Spielernähe bekommen sie eine sichtbare, physikalische Darstellung. So „lebt" die Stadt auch dort, wo der Spieler gerade nicht ist.
4. **Lose Kopplung über einen Ereignisbus.** Module kennen einander nicht direkt. Sie veröffentlichen Ereignisse (`crime.committed`, `item.purchased`, `npc.met` …) und abonnieren sie.
5. **Jedes Modul ist speicherbar** (Schnittstelle `ISaveable`) und **testbar ohne Grafik** (Logik in reinen Klassen, Darstellung in Szenen).

## 2. Schichtenmodell

```
┌──────────────────────────────────────────────────────────────────┐
│ Präsentation   HUD · Smartphone-UI · Dialog-UI · Menüs · Audio   │
├──────────────────────────────────────────────────────────────────┤
│ Gameplay       Spieler · Fahrzeuge · Kampf · Aktivitäten ·       │
│                Interaktion · Inventar                            │
├──────────────────────────────────────────────────────────────────┤
│ Simulation     Bevölkerung/NPC · Verkehr · Polizei/Fahndung ·    │
│                Wirtschaft · Immobilien · Missionen · Ereignisse  │
├──────────────────────────────────────────────────────────────────┤
│ Welt           Kachel-Streaming · Innenräume · Orte/POIs ·       │
│                Zeit & Wetter · Floating Origin · Navigation      │
├──────────────────────────────────────────────────────────────────┤
│ Kern           Ereignisbus · Datenregister · Bedingungen/Effekte │
│                · Weltzustand · Speichern · Lokalisierung · Debug │
└──────────────────────────────────────────────────────────────────┘
```

Abhängigkeiten zeigen nur nach unten. Der Kern kennt kein Gameplay.

## 3. Kernmodule

| Modul | Aufgabe | Schnittstelle (Auszug) | UE5-Entsprechung |
|---|---|---|---|
| `EventBus` | typisierte Ereignisse veröffentlichen und abonnieren | `emit(id, payload)`, `subscribe(id, handler)` | Gameplay Message Subsystem |
| `DataRegistry` | lädt und validiert alle Inhaltsdateien, löst IDs auf | `get(kind, id)`, `all(kind)` | Data Assets / Data Registry |
| `WorldState` | zentraler Schlüssel-Wert-Speicher für Flags, Zähler, Ruf und Story-Status | `get/set(key)`, Änderungen als Ereignis | eigenes Subsystem |
| `Conditions` / `Effects` | Ausdrucksprache für Bedingungen und Wirkungen, siehe §4 | `evaluate(cond, ctx) → bool`, `apply(effects, ctx)` | eigenes Modul |
| `GameClock` | Spielzeit mit Wochentag und einstellbarem Zeitfaktor (Standard: 1 Spieltag = 48 Echtminuten), Pause | `now()`, `on_hour(h)`, `schedule(time, cb)` | eigenes Subsystem |
| `SaveSystem` | versionierte Speicherstände aus Modul-Slices, Migrationen, Auto- und manuelles Speichern | `ISaveable.save() → dict`, `load(dict)`, `version` | SaveGame + eigene Serialisierung |
| `Localization` | Deutsch als Quellsprache, Englisch optional; alle Texte über Schlüssel | `tr(key, args)` | String Tables |
| `Debug` | Konsole, Teleport, Zeitsprung, UTM-Anzeige, Streckenmessung, Zustands-Inspektor | – | Cheat Manager |

## 4. Bedingungs- und Effektsprache

Eine kleine, deklarative Sprache, die in JSON steht und von allen Inhaltssystemen genutzt wird:

```json
{
  "all": [
    { "time.between": ["18:00", "02:00"] },
    { "relation.at_least": { "npc": "npc_hanne_kowalski", "value": 20 } },
    { "flag": "mission.m01_ankommen.completed" },
    { "not": { "wanted.level.above": 0 } }
  ]
}
```

```json
[
  { "money.transfer": { "from": "player.cash", "to": "business.spaeti_kant", "amount": 3.50 } },
  { "inventory.add": { "item": "item_club_mate", "count": 1 } },
  { "relation.change": { "npc": "npc_murat_aydin", "delta": 2 } },
  { "memory.add": { "npc": "npc_murat_aydin", "event": "bought_something", "weight": 1 } }
]
```

Jede Bedingung und jeder Effekt ist eine registrierte Klasse mit Schema. Die Validierung erfolgt beim Laden und in CI. Unbekannte Schlüssel sind ein Fehler.

## 5. Weltmodule

| Modul | Aufgabe | Details |
|---|---|---|
| `WorldStreamer` | lädt und entlädt 200-m-Kacheln asynchron um Spieler und Kamera, schaltet HLOD um | Ring 1 (Nähe): volle Geometrie und Kollision. Ring 2: LOD ohne Kollision. Außen: HLOD. Ladebudget pro Frame |
| `FloatingOrigin` | verschiebt die Welt, wenn der Spieler > 4 km vom Ursprung entfernt ist | alle Systeme speichern Positionen in UTM-Doppelgenauigkeit; die Engine-Position ist abgeleitet |
| `InteriorManager` | Innenräume als eigene Szenen, über Türen/Portale verbunden. Die Außenwelt bleibt geladen (nahtlos) oder wird bei großen Gebäuden ausgeblendet | Innenraum gehört zu einer Gebäude-ID der Geodaten |
| `PlaceRegistry` | alle benannten Orte: Adressen, Geschäfte, Haltestellen, Missionsorte, Sitzplätze, Spawnpunkte | stabile IDs, verknüpft mit Kachel und Gebäude |
| `Navigation` | Fußgänger-NavMesh pro Kachel, zusammengefügt. Spurgraph für Verkehr. Hierarchische Wegfindung über Kachelgrenzen | Godot NavigationServer + eigener Grobgraph |
| `TimeOfDay` / `Weather` | Sonnenstand aus echtem Datum und Berliner Koordinaten; Wetterzustände mit Übergängen; nasse Oberflächen | beeinflusst Bevölkerungsdichte, Verkehr, Ambience |
| `DistrictRegistry` | Bezirke als Inhaltspakete: Kacheln, NPC-Gruppen, Geschäfte, Missionen, Ambience | `content/districts/charlottenburg/` – ein neuer Bezirk ist ein neues Paket |

## 6. Spieler

| Modul | Aufgabe |
|---|---|
| `CharacterController` | Zustandsautomat: Stehen, Gehen, Rennen, Sprinten, Springen, Ducken, Klettern (Kanten bis 2 m), Treppen, Sitzen, Liegen, Schwimmen (später), Fahrzeug ein- und aussteigen |
| `CameraRig` | Third-Person mit Kollisionsvermeidung, Schulterwechsel, Fahrzeugkameras, Innenraum-Modus |
| `Interaction` | `Interactable`-Komponente an Türen, Klingeln, Briefkästen, NPCs, Kassen, Sitzplätzen. Das Ziel ist kontextsensitiv, die Taste immer dieselbe |
| `Vitals` | Gesundheit, Ausdauer, Verletzungen, Hunger, Durst, Müdigkeit, Stress, Fitness. Werte ändern sich langsam und wirken über sanfte Modifikatoren (z. B. kürzerer Sprint) statt über harte Strafen |
| `Appearance` | Körper, Gesicht, Frisur, Bart, Kleidung in Slots, Tattoos, gespeicherte Outfits. Der Kleidungsstil liefert einen Wert, auf den NPCs reagieren (Türsteher, Polizei, Geschäfte) |

## 7. NPC-System

Drei Stufen, damit die Rechenzeit dort landet, wo der Spieler hinsieht:

| Stufe | Wer | Simulation | Erinnerung |
|---|---|---|---|
| **C – Bevölkerung** | anonyme Passanten, Autofahrer | **virtuell:** Dichte je Ort, Uhrzeit, Wochentag und Wetter. In Spielernähe werden Agenten mit Archetyp, Aussehen und kurzem Ziel erzeugt (z. B. „von U-Bahn zum Café") | keine (nur kurzfristig: hat den Spieler angerempelt) |
| **B – Funktional** | Verkäufer, Barkeeper, Taxifahrer, Polizisten, Nachbarn | **zeitplanbasiert:** fester Tagesablauf (Wohnung → Arbeit → Pause → Feierabend), auch außer Sichtweite abstrakt fortgeführt | einfache Zählerspeicher (getroffen, gekauft, bestohlen) |
| **A – Story** | Hauptfiguren, wichtige Kontakte | Zeitplan plus Zielverhalten, an Missionen gekoppelt | volles Erinnerungs- und Beziehungsmodell |

- **Tagesablauf:** Datei `schedule` mit Blöcken (`wochentag`, `von`, `bis`, `aktivität`, `ort`). Außerhalb der Sichtweite „springt" ein NPC an den Ort, an dem er laut Plan sein muss, statt den Weg zu simulieren.
- **Verhalten nah am Spieler:** Utility-AI (Bedürfnisse und Situation bewerten), ausgeführt über einfache Verhaltensbäume. Reaktionen auf Ereignisse im Wahrnehmungsradius: Lärm, Gewalt, Unfall, Polizei, Spieler.
- **Vielfalt der Bevölkerung:** Archetypen pro Ort und Uhrzeit (Morgen: Pendler, Schüler, Lieferanten. Nacht am Ku'damm: Ausgehende, Taxis, Security). Aussehen modular kombiniert. Kein Gesicht und kein Outfit darf innerhalb eines Sichtfelds doppelt auftauchen.
- **Erinnerung und Beziehung (A/B):** `relation[npc] ∈ [−100, 100]`, dazu eine Ereignisliste mit Gewicht und Verfall. Wichtige Ereignisse (bestohlen, bedroht, gerettet) verfallen nie. Daraus ergeben sich Dialogoptionen, Preise, Hilfsbereitschaft und Bereitschaft zur Zeugenaussage.

## 8. Dialogsystem

- **Format:** Graph aus Knoten (`line`, `choice`, `branch`, `effect`, `end`). Jede Kante kann Bedingungen tragen, jeder Knoten Effekte. Text über Lokalisierungsschlüssel, Sprecher, Stimmung (für Porträt und später Sprachausgabe).
- **Auswahl des Einstiegs:** Ein NPC hat mehrere Einstiege mit Priorität und Bedingungen (Mission aktiv, Tageszeit, Ruf, Beziehung, frühere Entscheidung). Der passendste gewinnt. Darunter liegt ein Pool von „Bark"-Zeilen, damit sich Begrüßungen nicht wiederholen.
- **UI:** Name, Porträt, Untertitel, Antwortoptionen (nicht verfügbare Optionen optional grau mit Grund), Dialoghistorie im Smartphone.
- **Autorenwerkzeug:** In Stufe 3 wird Dialog direkt als JSON geschrieben, mit Schema und Linter. In Stufe 5 kommt ein grafischer Editor (Godot-Editor-Plugin oder Browser-Tool).

## 9. Missionssystem

- **Mission = Daten:** `id`, `titel`, `beschreibung`, `start` (Bedingungen + Auslöser: NPC, Ort, Anruf, Nachricht), `phasen[]` mit `ziele[]`, `zeitlimit`, `erfolg`, `fehlschlag`, `belohnung`, `konsequenzen`, `speicherstatus`.
- **Zieltypen** (je eine Klasse, erweiterbar): `reach_place`, `talk_to`, `use_vehicle`, `find_item`, `deliver_item`, `escort`, `race`, `survive_time`, `choose`, `investigate_area`, `buy`, `wait_until`.
- **Laufzeit:** `MissionDirector` hält aktive Missionen, prüft Ziele ereignisgesteuert (nicht in jedem Frame), setzt Marker, speichert den Fortschritt pro Phase.
- **Zufallsereignisse:** `EventDirector` mit Budget, Abklingzeiten, Ortsfiltern und Uhrzeit-Gewichtung. Ein „großes" Ereignis tritt höchstens etwa alle 10–15 Spielminuten auf, kleine Ereignisse häufiger. Alle Werte sind einstellbar.
- **Editor:** Ab Stufe 5 ein grafischer Missionseditor, der dieselben JSON-Dateien schreibt.

## 10. Fahrzeuge und Verkehr

| Modul | Aufgabe |
|---|---|
| `VehicleController` | Raycast-Fahrzeugmodell (Federung, Reifenkräfte mit vereinfachtem Pacejka-Modell, Getriebe, Bremsen) für Pkw, Transporter, Lkw. Eigenes Modell für Motorrad und Fahrrad. Daten pro Modell: Masse, Leistung, Übersetzung, Lenkwinkel, Schadenszonen |
| `VehicleDamage` | Zonenschaden (Verformung über Mesh-Deformation oder Ersatzteile), Funktionsschäden (Lenkung, Motor, Reifen), Lichter |
| `VehicleOwnership` | Besitz, Kauf und Verkauf, Tuning, Reparatur, Stellplatz, Abschleppen und Wiederfinden |
| `TrafficSim` | Agenten auf dem Spurgraph aus den Geodaten. Folgemodell IDM (Intelligent Driver Model), Spurwechsel nach MOBIL, Ampelsteuerung mit Umläufen pro Kreuzung, Vorfahrt, Parkvorgänge, Lieferverkehr in Ladezonen. Nah am Spieler mit Physik, weiter weg kinematisch, sehr weit weg nur statistisch |
| `TransitSim` (später) | Busse auf echten Linienwegen mit Fahrplan, U- und S-Bahn als Zeitplan mit begehbaren Stationen |

Alle Marken und Modelle sind fiktiv.

## 11. Polizei und Fahndung

Die Polizei ist nicht allwissend. Ablauf:

1. `CrimeEvent` (Art, Schwere, Ort, Zeit, Täterbeschreibung aus Kleidung/Fahrzeug)
2. **Wahrnehmung:** NPCs und Polizisten in Sicht- oder Hörweite werden Zeugen (Sichtlinie, Entfernung, Licht, Wetter)
3. **Meldung:** Zeugen melden mit Verzögerung und Wahrscheinlichkeit (abhängig von Persönlichkeit und Beziehung zum Spieler). Die Meldung enthält, was der Zeuge wahrgenommen hat
4. **Polizeiwissen:** letzte bekannte Position, Beschreibung, Fahrzeug, Zeitpunkt. Daraus entsteht ein Suchgebiet, das mit der Zeit wächst und an Gewissheit verliert
5. **Fahndungsstufe 0–5** aus Schwere × Gewissheit. Sie steuert Anzahl und Art der Einheiten, Kontrollpunkte und Absperrungen
6. **Abbruch:** Ohne Sichtkontakt und neue Hinweise läuft die Fahndung aus. Ein Kleidungs- oder Fahrzeugwechsel senkt die Wiedererkennung
7. **Folgen:** Festnahme (Geldstrafe, Gegenstände beschlagnahmt, Zeit vergeht), Ermittlungen bei schweren Taten (spätere Konsequenzen über `WorldState`)

## 12. Wirtschaft, Immobilien, Geschäfte

| Modul | Aufgabe |
|---|---|
| `Ledger` | jede Geldbewegung ist eine Buchung zwischen Konten (Bargeld, Girokonto, Geschäftskonten, NPC-/Systemkonten). Daraus entstehen Kontoauszug, Finanzübersicht und Rechnungen. Keine Geldmenge entsteht ohne Buchung |
| `Pricing` | Grundpreise aus Daten, Modifikatoren nach Ort, Beziehung, Ruf und Tageszeit |
| `PropertySystem` | Immobilien sind an Gebäude- bzw. Wohnungs-IDs der Geodaten gebunden. Miete, Kauf, Verkauf, Renovierung, Möblierung mit Raster und Freiplatzierung, Garagen |
| `BusinessSim` | Geschäfte als Simulation pro Spieltag: Öffnungszeiten, Kunden aus der Bevölkerungsdichte, Bestand, Personal (NPCs Stufe B), Reputation, Ausgaben. Gilt für NPC-Geschäfte genauso wie für Geschäfte des Spielers |
| `Jobs` | wiederholbare Tätigkeiten mit eigener Mechanik (Lieferfahrten, Kellnern, Taxi, Werkstatt) |

## 13. Aktivitäten, Kampf, Inventar, Smartphone

- **`Activity`-Schnittstelle:** `can_start(ctx)`, `start()`, `tick(dt)`, `end(result)`, Belohnung über Effekte. Jede Aktivität (Boxen, Billard, Fitness, Rennen, Essen bestellen) ist ein eigenes Paket mit eigener Mechanik.
- **Kampf:** Nahkampf mit Schlag, Tritt, Block, Ausweichen, Konter, Griff und Losreißen über Zeitfenster und Animationsereignisse. Eine spätere Waffenmodul-Erweiterung bleibt getrennt (eigenes Modul, gemeinsames Schadensereignis). Konflikte lassen sich auch über Dialog, Flucht oder Bezahlung auflösen.
- **Inventar:** Gegenstände als Daten (Name, Beschreibung, Kategorie, Icon, Volumen, Gewicht, Verwendung als Effekte, Kauf- und Verkaufswert). Behälter: Taschen, Wohnungslager, Kofferraum.
- **Smartphone:** App-Rahmen. Jede App ist eine Szene und registriert sich selbst: Karte, Kontakte, Nachrichten, Anrufe, Missionen, Bank, Fahrzeuge, Immobilien, Kalender, Kamera, Einstellungen, Aktivitäten, Jobs, Statistiken. Eine App erscheint erst im Spiel, wenn ihr System funktioniert, damit es keine leeren Menüs gibt.

## 14. Speichern

```
save_<slot>.json
├── meta: version, spielzeit, ort, screenshot, zeitstempel
├── world_state      (Flags, Ruf, Zeit, Wetter)
├── player           (Position in UTM, Vitals, Aussehen)
├── inventory
├── ledger
├── vehicles
├── properties
├── missions
├── npcs             (nur Abweichungen vom Datenstand: Beziehung, Erinnerungen, Status)
├── businesses
└── districts        (freigeschaltete Gebiete)
```

Gespeichert werden nur Abweichungen von den Inhaltsdaten. Jede Slice hat eine Versionsnummer und Migrationsfunktionen. Autosave bei Missionsschritten, beim Betreten der Home Base und in festen Zeitabständen. Manuell speichern geht an der Home Base und an weiteren Speicherpunkten. Später ist ein Wechsel auf ein komprimiertes Binärformat möglich, ohne die Struktur zu ändern.

## 15. Projektstruktur (Godot)

```
project-berlin/
├── game/                       Godot-Projekt
│   ├── project.godot
│   ├── core/                   EventBus, DataRegistry, WorldState, Conditions, Clock, Save
│   ├── world/                  Streamer, FloatingOrigin, Interiors, Places, TimeOfDay, Weather
│   ├── player/
│   ├── npc/
│   ├── dialogue/
│   ├── missions/
│   ├── vehicles/  traffic/  police/  economy/  property/  activities/
│   ├── ui/                     HUD, Smartphone, Dialog, Menüs
│   ├── assets/                 Hand-Assets (Blender-Quellen in Git LFS)
│   └── tests/                  gdUnit4
├── content/                    JSON-Inhalte + Schemas
│   ├── schemas/
│   ├── items/  npcs/  dialogues/  missions/  vehicles/  businesses/
│   └── districts/charlottenburg/
├── world/                      Pipeline-Ausgabe (generiert, nicht von Hand bearbeiten)
│   ├── anchor.json
│   ├── tiles/<tile_id>/
│   └── overrides/<tile_id>/    Handarbeit, überlebt Pipeline-Läufe
├── tools/
│   ├── geopipeline/            Python
│   └── content-lint/           Schema- und Referenzprüfung
├── data/                       Rohdaten (nicht im Git, nur sources.lock.json + LICENSES.md)
└── docs/
```

Versionskontrolle: Git, Binärassets (glTF-Binaries, Texturen, Audio, `.blend`) über **Git LFS**. CI über GitHub Actions: Content-Lint, Pipeline-Tests, Godot-Headless-Tests, Screenshot-Regression.
