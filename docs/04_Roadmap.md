# E. Entwicklungs-Roadmap Stufe 0–9

Status: IMPLEMENTIERT (Plan) · alle Stufen: NICHT BEGONNEN

Regeln: Es wird immer nur **eine Stufe** aktiv bearbeitet. Eine Stufe gilt als abgeschlossen, wenn ihre Abnahmekriterien erfüllt sind **und** die Projektleitung sie abgenommen hat. Jedes Arbeitspaket (AP) durchläuft Implementierung, technischen Test, Gameplay-Test, Fehlerbehebung, Dokumentation und Statusmeldung.

Zu den Aufwandsangaben: Sie sind relativ (S/M/L/XL) und keine Zeitzusagen. Wie viel pro Sitzung entsteht, hängt davon ab, wie schnell Abnahmen und Rückmeldungen von der Zielhardware kommen.

---

## Stufe 0 – Technisches Fundament

**Arbeitspakete**
| AP | Inhalt | Aufwand |
|---|---|---|
| 0.1 | Engine-Entscheidung, Zielplattform und Performance-Budget verbindlich festlegen (`06_Offene_Entscheidungen.md`) | S |
| 0.2 | Repository-Struktur, Git LFS, `.gitignore`, Lizenzdatei, Beitragsregeln | S |
| 0.3 | Godot-Projekt anlegen, Autoloads für Kernmodule (leer, aber getestet ladbar) | S |
| 0.4 | CI: Godot headless, gdUnit4, Content-Lint, Python-Tests | M |
| 0.5 | Kernmodule: EventBus, DataRegistry mit JSON-Schema-Validierung, WorldState, Conditions/Effects (Grundsatz), GameClock, SaveSystem (Rahmen + Migrationen) | L |
| 0.6 | Geodatenpipeline-Gerüst: fetch mit Lock-Datei, Transformation nach EPSG:25833, Kachelung, Lizenzregister | M |
| 0.7 | Geocoding Kantstraße 103 → `world/anchor.json`, Bestimmung des Gesamtgebiets A–C | S |
| 0.8 | Debug-Konsole, UTM-Anzeige, Streckenmessung | S |
| 0.9 | Entwicklungsdokumentation: Architektur, Coding-Standards, Inhaltsformat | S |

**Abhängigkeiten:** Entscheidungen 1–4 aus `06_Offene_Entscheidungen.md`. Netzwerkfreigabe für die Geodaten-Hosts.
**Assets:** keine.
**Ergebnis:** leeres, aber lauffähiges Projekt; CI grün; Pipeline lädt reale Rohdaten für Zone A und kachelt sie.
**Abnahmekriterien:** CI läuft bei jedem Push; ein Speichern-Laden-Rundlauf eines Test-Weltzustands ist bitgenau; Anker Kantstraße 103 stimmt mit der ALKIS-Hausnummer überein; das Lizenzregister ist für jede geladene Quelle ausgefüllt.
**Risiken:** Geodaten-Hosts bleiben gesperrt (Gegenmaßnahme: Rohdaten von der Projektleitung hochladen lassen); Lizenzbedingungen einzelner Datensätze sind restriktiver als erwartet.
**Tests:** Unit-Tests aller Kernmodule; Schema-Tests; Pipeline-Test mit einer festen Testkachel (Golden File).

---

## Stufe 1 – Kantstraße 103 und die erste Spielwelt (= Vertical Slice, siehe `05_Vertical_Slice.md`)

**Arbeitspakete**
| AP | Inhalt | Aufwand |
|---|---|---|
| 1.1 | Pipeline derive/build für Zone A: Fahrbahn, Gehweg, Bordsteine, Gebäudekubaturen aus LoD2, Bäume, Laternen | L |
| 1.2 | Fassaden-Kit v1: Gründerzeit-Altbau (EG-Ladenzone, Regelgeschoss, Traufgesims, Dachgeschoss), Nachkriegsbau | L |
| 1.3 | Handmodell Kantstraße 103 (Fassade nach Fotos/Referenz, Hauseingang, Klingelanlage mit fiktiven Namen, Briefkästen) | M |
| 1.4 | Innenräume: Treppenhaus, Wohnung der Home Base (fiktiv), ein Geschäft (fiktiver Späti) | L |
| 1.5 | CharacterController (Gehen, Rennen, Sprinten, Springen, Ducken, Treppen, Türen) und Third-Person-Kamera | L |
| 1.6 | Interaktionssystem: Türen, Klingel, Briefkasten, Lichtschalter, Bett (Schlafen = Zeitsprung + Speichern) | M |
| 1.7 | Tageszeit mit Sonnenstand, Straßen- und Fensterbeleuchtung nachts | M |
| 1.8 | Erste NPCs: Bevölkerung Stufe C (Gehwegverkehr) und zwei NPCs Stufe B mit Tagesablauf und Dialog (Dialogsystem v1) | L |
| 1.9 | Inventar v1, Bargeld (Ledger v1), Einkauf im Späti | M |
| 1.10 | Speichern/Laden, Autosave an der Home Base | S |

**Abhängigkeiten:** Stufe 0 abgeschlossen.
**Assets:** Fassaden-Kit, Gehwegmaterialien, Stadtmöbel v1 (Laterne, Baum, Poller, Fahrradbügel, Mülleimer, Straßenschild), Spielerfigur mit Grundanimationen, 6–10 Passanten-Varianten, 2 Charaktere für Stufe-B-NPCs, Innenraum-Set.
**Ergebnis:** Der Spieler wacht in der Wohnung auf, verlässt das Haus, erkundet die Kantstraße um Nr. 103, spricht mit NPCs, kauft im Späti ein und bewegt sich frei.
**Abnahmekriterien:** siehe `05_Vertical_Slice.md` §4.
**Risiken:** Animationsqualität ohne Motion Capture (Gegenmaßnahme: lizenzfreie Mocap-Bibliotheken mit geprüfter Lizenz, Retargeting); Fassadenqualität ohne Ortsfotos.
**Tests:** automatisierter Durchlauf (Bot spielt die Slice headless durch); Geometrie-Genauigkeitsprüfungen; manueller Gameplay-Test auf Zielhardware.

---

## Stufe 2 – Kantstraße und Ku'damm

**Arbeitspakete:** 2.1 WorldStreamer mit asynchronem Laden und HLOD (L) · 2.2 Pipeline für Zone B und C inklusive Nahtprüfung (L) · 2.3 Spurgraph, Ampelstandorte, Verkehrsschilder (M) · 2.4 Savignyplatz handgestaltet (M) · 2.5 Landmarken: Gedächtniskirche, Breitscheidplatz, markante Ku'damm-Bauten (XL) · 2.6 Fassaden-Kit v2 (Ku'damm-Geschäftshäuser, Nachkriegsmoderne, Glasfassaden) (L) · 2.7 Geschäfte und Gastronomie als betretbare Modul-Innenräume (5–8 Stück, fiktive Namen) (L) · 2.8 Floating Origin (M) · 2.9 Karte im Smartphone (erste App) (M)
**Abhängigkeiten:** Stufe 1; Streaming muss vor der Gebietserweiterung stehen.
**Assets:** Landmarkenmodelle, Fassaden-Kit v2, Ampeln, Haltestellen, Litfaßsäulen, U-Bahn-Eingänge, Platzgestaltung.
**Ergebnis:** zusammenhängendes, nahtlos begehbares Gebiet von der Wilmersdorfer Straße bis zum Wittenbergplatz.
**Abnahmekriterien:** Fußweg Kantstraße 103 → Breitscheidplatz ohne Ladebildschirm und Ruckler über dem Budget; alle Strecken innerhalb 1 % der Realdaten; keine Kachelnähte sichtbar; Speicherverbrauch im Budget.
**Risiken:** Landmarken-Modellierung ist aufwändig; Speicher- und Streaming-Spitzen.
**Tests:** automatisierte Streaming-Fahrt (Kamera fliegt definierte Route ab, Frame-Zeiten werden protokolliert); Nahtprüfung; Genauigkeitsprüfung.

---

## Stufe 3 – NPCs und lebendige Stadt

**Arbeitspakete:** 3.1 Bevölkerungssimulation Stufe C mit Dichte nach Ort, Zeit und Wetter (L) · 3.2 Tagesabläufe Stufe B, abstrakte Fortführung außer Sicht (L) · 3.3 Verkehr: IDM/MOBIL, Ampelumläufe, Vorfahrt, Parken, Lieferverkehr (XL) · 3.4 Wahrnehmung und Reaktionen (Lärm, Gewalt, Unfall) (M) · 3.5 Dialogsystem v2: Einstiege, Bark-Pools, Erinnerungen, Beziehung (L) · 3.6 Animationsset Alltag (Sitzen, Telefonieren, Rauchen, Gespräch, Warten) (L) · 3.7 Ambience-Audio nach Ort und Uhrzeit (M) · 3.8 Archetypen pro Ort und Zeit, Aussehensvariation (M)
**Abhängigkeiten:** Stufe 2 (Spurgraph, Navigation über Kacheln).
**Assets:** modulare Charaktere (Körper, Köpfe, Kleidung), Fahrzeuge (6–10 fiktive Modelle), Animationen, Ambience-Aufnahmen.
**Ergebnis:** Die Stadt funktioniert ohne Spieler. Ein Zeitraffer über 24 Spielstunden zeigt sichtbar unterschiedliche Tagesphasen.
**Abnahmekriterien:** 30 Minuten Zuschauen ohne Fahrzeuge, die sich durchdringen oder auf Gehwegen stehen; 0 hängende Agenten nach 24-h-Simulation; NPCs Stufe B sind zur Planzeit am Planort; kein doppeltes Erscheinungsbild im Sichtfeld.
**Risiken:** Verkehrs-KI ist erfahrungsgemäß das fehleranfälligste System; Performance bei Agentenzahlen.
**Tests:** Langzeitsimulation headless (24 h im Zeitraffer, Kennzahlen: Staus, Kollisionen, Deadlocks); Szenariotests für Kreuzungen.

---

## Stufe 4 – Spielmechaniken und Aktivitäten

**Arbeitspakete:** 4.1 Inventar v2, Läden, Gastronomie mit Bestellung (M) · 4.2 Smartphone-Rahmen und Apps Kontakte, Nachrichten, Anrufe, Bank, Einstellungen (L) · 4.3 Fahrzeugsteuerung, Schaden, Ein- und Aussteigen (XL) · 4.4 Fahrrad, Motorrad (L) · 4.5 Fahrzeugbesitz v1 (M) · 4.6 Jobs: Lieferfahrer, Kellnern (L) · 4.7 Nahkampf (L) · 4.8 Polizei und Fahndung nach §11 der Architektur (XL) · 4.9 Vitals vollständig (M) · 4.10 Aktivitäten: Fitness, Boxtraining, Billard (L) · 4.11 Speichern v2 mit allen Modulen (M)
**Abhängigkeiten:** Stufe 3 (Zeugen, Verkehr).
**Ergebnis:** Ein Grundspiel, in dem man arbeiten, einkaufen, fahren, trainieren und mit der Polizei in Konflikt geraten kann.
**Abnahmekriterien:** jede sichtbare App funktioniert; Fahndung entsteht nur bei wahrgenommenen Taten (Test: Tat ohne Zeugen → Stufe 0); Fahndung läuft ohne Sichtkontakt nachvollziehbar aus; Speicherstand stellt alle Systeme wieder her.
**Risiken:** Fahrphysik-Feintuning, Kampfanimationen.
**Tests:** Szenariotests Polizei (Zeugen ja/nein, Licht, Kleidungswechsel); Fahrphysik-Teststrecke mit Messwerten (0–100 km/h, Bremsweg); Rundlauftests Speichern.

---

## Stufe 5 – Story und Missionen

**Arbeitspakete:** 5.1 Story-Bibel: Figuren, Antagonisten, Konflikte, Akte, Enden (M) · 5.2 MissionDirector, alle Zieltypen (L) · 5.3 Missions- und Dialogeditor (L) · 5.4 Akt 1: 8–12 Hauptmissionen rund um Kantstraße und Ku'damm (XL) · 5.5 10 Nebenmissionen (L) · 5.6 EventDirector mit 10 Zufallsereignissen (L) · 5.7 Entscheidungen und Konsequenzen über WorldState (M)
**Abhängigkeiten:** Stufe 4.
**Ergebnis:** spielbarer erster Akt mit mehreren Ausgängen.
**Abnahmekriterien:** jede Mission von Anfang bis Ende spielbar, auch nach Laden mitten in der Mission; Fehlschlag- und Erfolgspfade getestet; keine Sackgassen (automatische Prüfung des Story-Graphen auf Erreichbarkeit).
**Risiken:** Schreibqualität und Tonfall (authentisch berlinisch statt Klischee). Gegenmaßnahme: Review der Dialoge durch Berliner Muttersprachler.
**Tests:** automatisierte Missionsdurchläufe per Bot; Graph-Analyse; Spieltests.

---

## Stufe 6 – Immobilien und Wirtschaft

**Arbeitspakete:** 6.1 Immobilien mieten und kaufen, an Gebäude-IDs gebunden (L) · 6.2 Möblierung (L) · 6.3 BusinessSim für NPC- und Spielergeschäfte (XL) · 6.4 Personal, Warenwirtschaft (L) · 6.5 Bank: Überweisungen, Geldautomaten, Rechnungen, Daueraufträge (M) · 6.6 Fahrzeughandel, Garagen (M) · 6.7 Rufsystem (M)
**Ergebnis:** Der Spieler kann eine wirtschaftliche Laufbahn vom Mieter zum Unternehmer durchlaufen.
**Abnahmekriterien:** Ledger ist zu jedem Zeitpunkt ausgeglichen (automatische Prüfung); Simulation über 100 Spieltage ohne Inflation oder Absturz ins Bodenlose; jedes Geschäft hat sichtbare Kunden aus der Bevölkerungssimulation.
**Tests:** Wirtschafts-Langzeitsimulation headless mit Kennzahlen; Balancing-Tabellen.

---

## Stufe 7 – AAA-Immersion (Qualitätsschub)

**Arbeitspakete:** individuelle Gebäude in Zone A–C · Charaktermodelle v2 · Animationen v2 (Motion Matching, wenn die Engine es zulässt) · Fahrphysik v2 · Wettersystem (Regen, Starkregen, Nebel, nasse Straßen, Pfützen, Reflexionen) · Jahreszeiten · Soundkulisse v2 mit Radiosendern (eigene Musik) · NPC-KI v2 · erweiterte Innenräume · Weltinteraktion (Schaufenster, Mülltonnen, Straßenobjekte) · Optimierungsrunde
**Ergebnis:** spürbarer Qualitätssprung im bestehenden Gebiet, ohne neue Fläche.
**Abnahmekriterien:** Performance-Budget auf Zielhardware eingehalten; Blindvergleich von Vorher-/Nachher-Aufnahmen durch die Projektleitung.
**Risiken:** größter Asset-Bedarf des Projekts. Ohne zusätzliche Künstler oder Asset-Budget lässt sich die visuelle AAA-Qualität nicht erreichen.

---

## Stufe 8 – Charlottenburg vollständig

**Arbeitspakete:** Pipeline auf ganzen Bezirk (≈ 300 Kacheln) · Fassaden-Kit-Erweiterungen (Villen in Westend, Großsiedlungen, Industrie) · Schloss Charlottenburg und weitere Landmarken · Nahverkehr: Buslinien, U-Bahnhöfe U7/U2 begehbar · neue NPC-Gruppen, Missionen (Akt 2), Immobilien, Aktivitäten
**Abnahmekriterien:** ganzer Bezirk nahtlos befahrbar; Performance auf Zielhardware; Inhaltsdichte pro km² mindestens auf dem Niveau von Zone B.

---

## Stufe 9 – Ganz Berlin

**Arbeitspakete:** je Bezirk ein Inhaltspaket (Mitte, Kreuzberg, Friedrichshain, Neukölln, Schöneberg, Prenzlauer Berg, Wedding, Tiergarten, weitere) mit eigener Architektur, Atmosphäre, NPC-Gruppen, Aktivitäten, Missionen, Landmarken und Verkehrscharakter · S-Bahn-Ring und U-Bahn-Netz · Spree und Landwehrkanal (Wasser, Schwimmen, Boote)
**Abnahmekriterien pro Bezirk:** wie Stufe 8.
**Risiken:** Umfang. Diese Stufe ist realistisch nur mit einem Team zu schaffen. Die Architektur stellt sicher, dass dafür **kein Umbau** nötig ist: neue Bezirke sind neue Kacheln und neue Inhaltspakete.

---

## Abhängigkeitsübersicht

```
Stufe 0 ─► 1 ─► 2 ─► 3 ─► 4 ─► 5 ─► 6 ─► 7 ─► 8 ─► 9
           │         │    └──────────┐
           └ Dialog v1 ─► Dialog v2 ─┴► Missionen
```
