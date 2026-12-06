# B. Technische Bewertung und Engine-Empfehlung

> **Überholt (06.12.2026):** Die Projektleitung hat entschieden: Webspiel für das iPad, freie Engine-Wahl. Umgesetzt mit three.js, siehe `07_Umsetzungsstand.md`.

Status: IMPLEMENTIERT · **Entscheidung offen** (siehe `06_Offene_Entscheidungen.md`)

## 1. Bewertungskriterien

Gewichtet nach den Anforderungen aus dem Auftrag:

| Kriterium | Gewicht | Begründung |
|---|---|---|
| Testbarkeit durch das Entwicklungsteam (Claude, headless) | hoch | Qualitätsregel 9, Regel 4 „keine Fake-Funktionalität" |
| Skalierbarkeit auf große Welt (Streaming, LOD, Instancing) | hoch | Ziel: ganz Berlin ohne Architekturumbau |
| Visuelle Obergrenze | hoch | Regel 5 und Abschnitt 18 |
| Lizenz und Kosten | mittel | Open Data, eigenständiges Produkt |
| Iterationsgeschwindigkeit | mittel | kleine, abgeschlossene Pakete (Regel 3) |
| Plattformen | mittel | Zielplattform noch nicht festgelegt |

## 2. Kandidaten

### Unreal Engine 5 (C++ / Blueprints)

- **Stärken:** beste visuelle Obergrenze (Nanite, Lumen, Virtual Shadow Maps). World Partition, HLOD und Data Layers sind eingebaut. Mass Entity/Mass AI für Menschenmengen, Chaos Vehicles, ZoneGraph für Verkehr. Die Engine ist erprobt für Open Worlds dieser Art.
- **Schwächen:** Editor und Build brauchen Windows/Linux mit leistungsfähiger GPU, über 100 GB Speicher und einen Epic-Account. **In der Umgebung, in der Claude arbeitet, weder bau- noch testbar.** Der C++-Code entstünde ungetestet, und jeder Testlauf müsste auf dem PC der Projektleitung stattfinden. Lizenz: 5 % Umsatzbeteiligung ab 1 Mio. USD.
- **Urteil:** Technisch das stärkste Fundament. Passt aber nur, wenn ein Mensch mit UE5-Arbeitsplatz baut und testet und Claude zuliefert.

### Unity 6 (C#)

- **Stärken:** solide Toolchain, Entities/DOTS für große Agentenzahlen, viel Asset-Store-Material.
- **Schwächen:** Open-World-Streaming muss weitgehend selbst gebaut werden. Der Editor braucht eine Lizenzanmeldung. Headless-Builds sind nur mit Lizenzaktivierung möglich, die hier nicht verfügbar ist. Die Lizenzpolitik ist in den letzten Jahren instabil gewesen.
- **Urteil:** Kein Vorteil gegenüber UE5 oder Godot für dieses Projekt.

### Godot 4.x (GDScript, C++ über GDExtension)

- **Stärken:** Open Source (MIT), keine Lizenzkosten. Läuft vollständig **headless** unter Linux, damit sind Unit-, Integrations- und Szenentests in CI möglich. Screenshots per Software-Rendering. Kleine Binaries. Szenen und Ressourcen sind Text (`.tscn`/`.tres`) und deshalb gut versionierbar und von Claude bearbeitbar. Seit 4.4 Jolt-Physik, automatische Mesh-LODs, Occlusion Culling, MultiMesh-Instancing, Navigation-Server. Large-World-Coordinates sind als Double-Precision-Build verfügbar.
- **Schwächen:** Es gibt kein World Partition; Streaming wird selbst gebaut (Chunk-Streaming mit Hintergrund-Laden ist gut machbar, Umfang siehe Roadmap Stufe 2). Die visuelle Obergrenze liegt unter UE5: SDFGI/VoxelGI statt Lumen, kein Nanite. Für Menschenmengen braucht es eigenes LOD und Simulation.
- **Urteil:** Bestes Verhältnis aus Qualität, Skalierbarkeit und **Testbarkeit durch das Entwicklungsteam**.

### Web (TypeScript + Three.js/WebGPU)

- **Stärken:** hier sofort bau- und testbar, läuft im Browser auf jedem Gerät.
- **Schwächen:** keine Editor-Toolchain. Physik, Animation, Streaming und Audio müssen aus Bibliotheken zusammengesetzt werden. Die Obergrenze für eine große, dichte Stadt mit Hunderten Agenten liegt deutlich unter Godot und UE5.
- **Urteil:** Gut für Werkzeuge (Karten-Viewer, Missionseditor im Browser). Nicht als Spiel-Engine.

## 3. Bewertungsmatrix (1 = schwach, 5 = stark)

| | UE5 | Unity 6 | Godot 4 | Web |
|---|---|---|---|---|
| Testbarkeit durch Claude | 1 | 1 | **5** | 5 |
| Skalierbarkeit Welt | **5** | 3 | 3 | 2 |
| Visuelle Obergrenze | **5** | 4 | 3 | 2 |
| Lizenz/Kosten | 3 | 2 | **5** | 5 |
| Iteration | 2 | 3 | **4** | 4 |
| Plattformen (PC/Konsole) | 5 | 5 | 4 | 2 |

## 4. Empfehlung

**Godot 4 (aktuelle stabile 4.x, Forward+-Renderer) mit einer engine-unabhängigen Daten- und Geodatenschicht.**

1. **Engine:** Godot 4. Gameplay in GDScript (statisch typisiert). Rechenintensive Systeme wie Verkehrssimulation und Crowd-LOD wandern bei Bedarf in C++ (GDExtension).
2. **Geodatenpipeline:** Python. Ausgabe sind glTF-2.0-Meshes und JSON-Metadaten je Kachel. glTF ist engine-neutral; ein späterer Wechsel des Renderers (z. B. Portierung nach UE5, falls das Projekt ein Studio-Team bekommt) verwirft die Weltdaten nicht.
3. **Spielinhalte** (NPCs, Dialoge, Missionen, Gegenstände, Fahrzeuge, Geschäfte, Immobilien) als **versionierte JSON-Daten mit JSON-Schema**. Sie sind engine-neutral, automatisch validierbar und ohne Engine-Umbau erweiterbar (Abschnitt 7.4).
4. **Tests:** gdUnit4 headless in CI, Schema-Validierung der Inhalte, Pipeline-Tests in Python, Screenshot-Regression per Software-Rendering. Performance-Abnahme auf der Zielhardware.

**Falls die Projektleitung UE5 vorzieht:** Die Architektur in `03_Spielarchitektur.md` lässt sich direkt auf UE5 übertragen (Module → UE-Plugins/Subsysteme, Chunk-Streaming → World Partition, Crowd → Mass). Dann gilt: Claude schreibt Code, Datenpipeline und Inhalte. Kompilieren, Testen und Abnehmen erfolgen auf dem UE5-Rechner der Projektleitung. Der Status kann dann ohne diese Rückmeldung nie über `IMPLEMENTIERT` hinausgehen.

## 5. Bewertung der Teilbereiche (für die empfohlene Variante)

| Bereich | Bewertung | Maßnahme |
|---|---|---|
| Rendering | Forward+ mit SDFGI für Außenbereiche, ReflectionProbes und baked Lightmaps für Innenräume, volumetrischer Nebel. Das reicht für eine glaubwürdige, stimmungsvolle Stadt, nicht für Fotorealismus auf UE5-Niveau. | Art-Direction auf „stilisierter Realismus" ausrichten, Qualität über Licht, Materialien und Dichte statt über Polygonzahl |
| Geodatenintegration | sauber trennbar: Pipeline außerhalb der Engine, Import über glTF und JSON | `tools/geopipeline/` (Stufe 0/1) |
| 3D-Pipeline | Prozedurale Gebäude aus Grundriss, Höhe und Dachform plus modulares Fassaden-Kit. Wichtige Gebäude werden einzeln in Blender modelliert. | Blender (Open Source) für Hand-Assets. Optional KI-gestützte Vorlagen, nur mit klarer Lizenzlage |
| Performance | Kachel-Streaming, HLOD, MultiMesh für Straßenmöbel und Bäume, Agenten-LOD, Occlusion Culling | Budgets siehe unten. Profiling auf Zielhardware |
| Erweiterbarkeit | Bezirke = Kachelmengen + Inhaltspakete; Missionen und NPCs = Daten | Inhaltspakete pro Bezirk (`content/districts/<id>/`) |
| KI-Systeme | Drei NPC-Stufen, zeitplanbasierte Simulation, Wahrnehmungsmodell für Polizei | siehe Architektur §5, §8 |
| Speicherarchitektur | modulare, versionierte Save-Slices mit Migrationen | siehe Architektur §13 |

## 6. Vorläufige Performance-Budgets

Gelten erst, wenn die Zielhardware festgelegt ist (`06_Offene_Entscheidungen.md`, Punkt 2). Vorschlag: Mittelklasse-PC (6 Kerne, 16 GB RAM, GPU der Klasse RTX 3060), 1080p, 60 FPS bei Einstellung „Hoch".

| Budget | Wert |
|---|---|
| Frame-Zeit gesamt | 16,6 ms |
| Draw Calls sichtbar | ≤ 3 000 |
| Dreiecke sichtbar | ≤ 6 Mio. |
| Voll simulierte NPCs (Stufe A/B nah) | ≤ 60 |
| Sichtbare Hintergrund-NPCs (vereinfacht) | ≤ 250 |
| Aktive Verkehrsfahrzeuge mit Physik | ≤ 30 (weitere kinematisch) |
| Geladene Kacheln | 5 × 5 à 200 m um den Spieler, außerhalb HLOD |
| RAM-Nutzung | ≤ 6 GB |
| VRAM | ≤ 5 GB |
| Ladezeit Kachel (Hintergrund) | ≤ 150 ms ohne Ruckler (≤ 2 ms Hauptthread pro Frame) |
