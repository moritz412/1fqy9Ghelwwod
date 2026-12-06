# A. Bestandsaufnahme

Stand: 2026-12-06 · Status: GETESTET

## 1. Repository

| Prüfpunkt | Ergebnis |
|---|---|
| Branches | `claude/project-berlin-game-dev-8fx7q0` (Arbeitsbranch), `claude/happy-euler-1k2hm5` |
| Commits | genau einer: `727e53c Remove Schrankscan experiment` (beide Branches gleich) |
| Dateien | keine (Repository vor dieser Planung vollständig leer) |
| Engine-Projekt (`.uproject`, `ProjectSettings/`, `project.godot`, `package.json` …) | nicht vorhanden |
| Szenen, Assets, Scripts, Konfigurationen | nicht vorhanden |
| Abhängigkeiten | keine |

**Folgerung:** Es gibt keinen Bestand, den man weiterverwenden oder schützen müsste (Regel 2 und 10 sind hier noch nicht berührt). Die Technologieentscheidung ist frei. Deshalb kommt laut Abschnitt 3 des Auftrags zuerst eine technische Empfehlung (`01_Technische_Bewertung.md`).

## 2. Entwicklungsumgebung (Cloud-Container, in dem Claude arbeitet)

Diese Punkte bestimmen, was ich selbst bauen **und testen** kann. Wegen Qualitätsregel 9 („keine ungetesteten Systeme als fertig bezeichnen") sind sie entscheidend.

| Prüfpunkt | Ergebnis | Bedeutung |
|---|---|---|
| Betriebssystem | Linux, 4 CPU-Kerne, 15 GB RAM | ausreichend für Datenpipeline und Headless-Tests |
| GPU | **keine** (`/dev/dri` fehlt, kein Vulkan, kein NVIDIA) | Rendering nur in Software (llvmpipe/SwiftShader) möglich; keine Aussage über echte Performance |
| Node.js / npm | v22, npm-Registry erreichbar | Web-Tooling möglich |
| Python / PyPI | 3.13, PyPI erreichbar | Geodatenpipeline (osmium, shapely, pyproj, trimesh) möglich |
| Chromium + Playwright | vorinstalliert | automatisierte Browser-Tests und Screenshots möglich |
| `overpass-api.de`, `nominatim.openstreetmap.org` | **gesperrt (Proxy 403)** | OSM-Daten aktuell nicht abrufbar |
| `download.geofabrik.de` | **nicht erreichbar** | OSM-Extrakt Berlin aktuell nicht abrufbar |
| `gdi.berlin.de`, `fbinter.stadt-berlin.de` (Geoportal Berlin) | **nicht erreichbar** | amtliche Gebäude-, 3D- und Geländedaten aktuell nicht abrufbar |
| `github.com` Release-Downloads | **gesperrt (403)** | Engine-Binaries (z. B. Godot) nicht direkt ladbar |
| Unreal Engine 5 / Unity Editor | nicht installierbar (Lizenz-Login, Größe, GPU) | in dieser Umgebung weder bau- noch testbar |

**Blocker für Stufe 0/1:** Bevor die Geodatenpipeline laufen kann, muss die Netzwerkfreigabe der Umgebung um die Geodaten-Hosts erweitert werden (siehe `06_Offene_Entscheidungen.md`, Punkt 4).

## 3. Konsequenzen für das Projekt

1. Es gibt keinen Altbestand. Architektur und Engine werden neu festgelegt.
2. Alles, was Claude liefert, muss sich **headless** bauen und testen lassen. Sonst kann es nicht über `IMPLEMENTIERT` hinauskommen.
3. Visuelle Qualität und echte Framerates lassen sich nur auf der Zielhardware der Projektleitung beurteilen. Diese Abnahme kann ich nicht ersetzen.
4. Der realistische Rahmen: Abschnitt 1 beschreibt eine Ausbaustufe, für die AAA-Studios mehrere hundert Personenjahre brauchen. Dieses Projekt baut ein **skalierbares Fundament** und arbeitet die Stufen schrittweise ab. Jede Stufe liefert ein ehrlich bewertetes, spielbares Ergebnis. Eine „GTA-6-Qualität" wird nicht behauptet.
