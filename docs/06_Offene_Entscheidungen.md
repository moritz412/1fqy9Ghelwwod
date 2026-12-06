# Offene Entscheidungen vor Stufe 0

> **Überholt (06.12.2026):** Die Projektleitung hat entschieden: Webspiel für das iPad, freie Engine-Wahl. Umgesetzt mit three.js, siehe `07_Umsetzungsstand.md`.

Diese Punkte entscheidet die Projektleitung. Ohne sie beginnt keine Implementierung.

| # | Entscheidung | Empfehlung | Warum es wichtig ist |
|---|---|---|---|
| 1 | **Engine** | Godot 4 mit engine-unabhängiger Daten- und Geodatenschicht (`01_Technische_Bewertung.md` §4) | UE5 hätte die höhere visuelle Obergrenze, ist aber in der Entwicklungsumgebung von Claude weder bau- noch testbar. Bei UE5 müsste jeder Test auf dem Rechner der Projektleitung laufen |
| 2 | **Zielplattform und Zielhardware** | PC (Windows, zusätzlich Linux). Referenz: 6 Kerne, 16 GB RAM, GPU der Klasse RTX 3060, 1080p/60 FPS „Hoch" | Grundlage aller Performance-Budgets (Auftrag §25: „Entwickle nicht blind für eine Hardware, die noch nicht definiert ist"). Bitte die tatsächliche GPU/CPU des Testrechners nennen |
| 3 | **Art-Direction** | „Stilisierter Realismus": reale Proportionen und Materialien, Qualität über Licht, Atmosphäre und Dichte | Legt fest, wie das Asset-Budget verwendet wird |
| 4 | **Netzwerkfreigabe der Cloud-Umgebung** | Freigabe für `download.geofabrik.de`, `overpass-api.de`, `nominatim.openstreetmap.org`, `gdi.berlin.de`, `fbinter.stadt-berlin.de`, `daten.berlin.de` sowie `github.com` (Godot-Binaries, gdUnit4) | Ohne diese Freigabe kann die Geodatenpipeline keine realen Daten laden und Godot nicht installiert werden. Alternative: Rohdaten selbst herunterladen und ins Repo bzw. als Upload bereitstellen |
| 5 | **Asset-Strategie** | Prozedurale Gebäude + eigenes Fassaden-Kit, Hand-Assets in Blender, nur Asset-Bibliotheken mit geprüfter Lizenz (z. B. CC0). KI-generierte Vorlagen nur mit dokumentierter Lizenz | Bestimmt die visuelle Qualität ab Stufe 1 |
| 6 | **Ortsfotos Zone A** | Wenn möglich ein Fotoprotokoll nach `02_Geografische_Strategie.md` §8 | Die beste und rechtlich sauberste Quelle für eine echte Kantstraße |
| 7 | **Sprache und Lokalisierung** | Deutsch als Quellsprache, Englisch ab Stufe 5 | Bestimmt, ab wann Texte über Lokalisierungsschlüssel laufen (Empfehlung: von Anfang an) |
| 8 | **Repository-Sichtbarkeit und Veröffentlichung** | Privat während der Entwicklung | Betrifft ODbL-Pflichten und Marken- und Privatsphäre-Fragen erst bei einer Veröffentlichung, sollte aber früh bedacht werden |
