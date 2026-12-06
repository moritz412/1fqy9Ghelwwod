# C. Geografische Rekonstruktionsstrategie

Status: IMPLEMENTIERT (Strategie) · Datenimport: NICHT BEGONNEN (Geodaten-Hosts in der Entwicklungsumgebung gesperrt)

## 1. Grundsatz

Straßenverlauf, Kreuzungen, Gebäudegrundrisse und Höhen werden **aus Daten abgeleitet, nicht nachgebaut**. Handarbeit kommt dort dazu, wo Daten nicht reichen (Fassaden, Details, Innenräume), und verändert nie Lage oder Maßstab.

Alle Koordinaten in diesem Dokument sind **Planungswerte** und werden in Stufe 0 gegen die Quelldaten geprüft. Die genaue Lage von Kantstraße 103 bestimmt die Pipeline über die amtliche Hausnummer (ALKIS) bzw. die OSM-Adresse. Sie wird nicht geschätzt: In Berlin sind ältere Straßen oft in Hufeisennummerierung durchgezählt, daher lässt sich die Position einer Hausnummer nicht aus dem Straßenanfang ableiten.

## 2. Datenquellen und Lizenzen

Jede Lizenz wird vor dem ersten Import am konkreten Datensatz geprüft. Das Ergebnis kommt in `data/LICENSES.md`. Was dort nicht steht, wird nicht verwendet.

| Quelle | Inhalt | Lizenz (zu bestätigen) | Verwendung |
|---|---|---|---|
| OpenStreetMap (Geofabrik-Extrakt Berlin, `.osm.pbf`) | Straßen, Fahrspuren, Abbiegespuren, Ampeln, Überwege, Gehwege, Radwege, Parkstreifen, Adressen, Gebäudeteile, Nutzung (Geschäfte, Gastronomie), ÖPNV-Haltestellen | ODbL 1.0, Namensnennung „© OpenStreetMap-Mitwirkende" | Straßennetz, Spurgraph, Nutzungen, Adressen |
| Geoportal Berlin: ALKIS-Gebäude | amtliche Gebäudegrundrisse, Hausnummern, Geschosszahl | Datenlizenz Deutschland – Namensnennung 2.0 (dl-de/by-2-0) | Grundrisse und Adressen (Primärquelle) |
| Geoportal Berlin: 3D-Gebäudemodelle LoD2 (CityGML) | Grundriss, Traufhöhe, Firsthöhe, Dachform | dl-de/by-2-0 | Gebäudekubaturen und Dächer |
| Geoportal Berlin: DGM1 | Geländemodell 1-m-Raster | dl-de/by-2-0 | Gelände (Charlottenburg ist flach, kleine Höhenunterschiede zählen trotzdem für Rampen und Kanten) |
| Geoportal Berlin: Orthophotos (DOP) | Luftbilder | dl-de/by-2-0 | Referenz für Gehwegbreiten, Baumstandorte, Dachflächen; nicht als Textur ausliefern, solange die Lizenz nicht geklärt ist |
| Berlin Open Data: Straßenbaumkataster | Standort, Art, Kronendurchmesser | dl-de/by-2-0 / CC-BY (prüfen) | Straßenbäume an echter Position und mit echter Art |
| Umweltatlas Berlin: Gebäudealter, Nutzung | Baualtersklassen | dl-de/by-2-0 (prüfen) | Auswahl des Fassadenstils (Gründerzeit, Nachkrieg, Neubau) |
| Mapillary | Straßenbilder | CC BY-SA 4.0 | Nur Referenz für Modellierer, keine Texturübernahme |
| **Eigene Fotos vor Ort** | Fassaden, Materialien, Stadtmöbel, Schilder | eigene Rechte; Panoramafreiheit (§ 59 UrhG) für Ansichten von öffentlichem Straßenland | Fassadentexturen, Referenz für Hand-Assets |
| Google Street View / Google Maps | – | Nutzungsbedingungen verbieten Ableitung | **wird nicht verwendet** |

### Rechtliche Punkte, die vor einer Veröffentlichung juristisch geprüft werden müssen

1. **ODbL Share-Alike:** Ein Spiel ist ein „Produced Work" (Namensnennung genügt). Liefert das Spiel aber OSM-abgeleitete Rohdaten als Datei aus (z. B. Kachel-JSON), kann das als „Derivative Database" gelten. Die müsste dann ebenfalls unter ODbL angeboten werden. Vorschlag: abgeleitete Geodaten offen unter ODbL anbieten, Spielcode und Assets bleiben getrennt.
2. **Marken:** Reale Geschäfte, Gastronomie, Kaufhäuser und Marken (z. B. das Kaufhaus am Wittenbergplatz) erscheinen im Spiel unter **fiktiven Namen und eigenem Design**. Gebäude und Sehenswürdigkeiten dürfen dargestellt werden (Panoramafreiheit), ohne fremde Logos.
3. **Privatsphäre Home Base:** Kantstraße 103 ist ein reales Wohnhaus. Klingelschilder, Briefkästen und Bewohner bekommen **ausschließlich fiktive Namen**. Innenräume sind komplett erfunden (wie im Auftrag festgelegt). Auf Fotos vor Ort werden Gesichter und Kennzeichen nicht erfasst oder unkenntlich gemacht.

## 3. Koordinatensystem und Weltmaßstab

| Festlegung | Wert |
|---|---|
| Referenzsystem | **ETRS89 / UTM Zone 33N (EPSG:25833)**, das amtliche Berliner System. OSM-Daten (WGS84) werden per `pyproj` transformiert |
| Maßstab | **1 Engine-Einheit = 1 Meter**, keine Verzerrung, keine verkürzten Wege |
| Achsen in der Engine | X = Ost, Z = Süd (Godot: −Z = Nord), Y = Höhe über NHN |
| Weltursprung | fester UTM-Anker = Hauseingang Kantstraße 103 (nach Geocoding), gespeichert in `world/anchor.json` |
| Kachelraster | **200 m × 200 m**, ausgerichtet am UTM-Raster (Kachel-ID = `E{ost/200}_N{nord/200}`). Ganz Berlin ≈ 45 × 38 km ≈ 4 300 Kacheln |
| Genauigkeit | Mit 32-Bit-Float liegt die Auflösung bis ~8 km vom Ursprung unter 1 mm. Für ganz Berlin (±25 km) kommt ein **Floating-Origin-System** dazu: Ab 4 km Abstand wird die Welt um den Spieler neu zentriert. Das ist von Anfang an eingeplant, damit später kein Umbau nötig wird |

## 4. Pipeline (`tools/geopipeline/`, Python)

```
fetch ──► normalize ──► tile ──► derive ──► build ──► validate ──► export
OSM PBF    EPSG:25833    200m      roads, lane   glTF meshes  Lage-/Maß-   world/tiles/<id>/
ALKIS      bereinigen     Kacheln   graph, nav,   + JSON-Meta  Checks gegen   tile.glb
LoD2                                buildings,                  Quelle         tile.json
DGM1                                furniture                                  lanes.json
Bäume                                                                          nav.json
```

1. **fetch:** reproduzierbarer Download mit Prüfsumme und Datum, Quellen und Lizenzen in `data/sources.lock.json`.
2. **normalize:** Transformation nach EPSG:25833, Topologie bereinigen, Gebäude aus ALKIS/LoD2 und Nutzungen aus OSM über Adresse und Flächenüberlappung zusammenführen.
3. **tile:** Zuschnitt auf 200-m-Kacheln mit 20 m Überlappung für Nahtstellen.
4. **derive:**
   - **Straßenraum:** Fahrbahnflächen aus Mittellinie, Spuranzahl und Breite. Aus OSM übernommen werden `lanes`, `width`, `turn:lanes`, `parking:*`, `cycleway:*` und `sidewalk:*`. Bordsteine und Gehwege werden so geschnitten, dass Grundstücksgrenze und Gebäudekante passen. Wo OSM keine Breite angibt, liefern Orthophotos die Referenz und eine manuelle Korrekturdatei.
   - **Spurgraph für Verkehr:** Spuren, Verbindungen über Kreuzungen, Abbiegeregeln, Ampelstandorte, Vorfahrt (`priority_road`, `give_way`, Rechts-vor-links in Seitenstraßen).
   - **Fußgängergraph und NavMesh:** Gehwege, Überwege, Platzflächen, Hauseingänge.
   - **Gebäude:** Extrusion aus LoD2 inklusive Dachform. Je Fassadenkante kommen Fassadenmodule aus dem Kit nach Baualter, Geschosshöhe und Nutzung (Ladenzone im Erdgeschoss, wenn in OSM `shop`/`amenity` gesetzt ist).
   - **Stadtmöbel:** Bäume aus dem Baumkataster. Laternen, Ampeln und Haltestellen aus OSM. Wo keine Daten vorliegen (Poller, Fahrradbügel, Mülleimer), werden sie regelbasiert verteilt und als `generated` markiert.
5. **build:** glTF-2.0 mit LOD0–LOD2 je Kachel plus HLOD-Mesh (eine Draw-Call-Gruppe pro Kachel für die Fernsicht).
6. **validate:** automatische Prüfungen (siehe §7). Eine Kachel, die eine Prüfung nicht besteht, wird nicht exportiert.
7. **export:** Kachel-Dateien und ein Manifest. Der Import in die Engine erfolgt automatisch (Godot-Import-Plugin).

**Handarbeit (Override-Ebene):** `world/overrides/<tile>/` enthält einzeln modellierte Gebäude, korrigierte Querschnitte und Platzgestaltungen. Overrides ersetzen generierte Objekte über deren stabile ID (z. B. ALKIS-Gebäude-ID). Ein erneuter Pipeline-Lauf überschreibt Handarbeit nie.

## 5. Berliner Identität: was das Fassaden- und Stadtmöbel-Kit können muss

Vorgaben für Stufe 1/2 (Fotoabgleich vor Ort):

- **Gründerzeit-Altbau:** Berliner Traufhöhe ~22 m, 5 Vollgeschosse, hohe Erdgeschosse (~4 m) mit Ladenzonen, Stuckgesimse, Fensterverdachungen, Balkone und Erker, Durchfahrten zu Hinterhöfen, Seitenflügel und Quergebäude in der Blocktiefe.
- **Nachkriegsbauten:** Lückenschlüsse der 1950er–70er mit glatten Putzfassaden und Bandfenstern (in Charlottenburg zwischen Altbauten häufig).
- **Gehweg:** Berliner Gehwegaufbau mit Granitplatten-Mittelband und Kleinsteinpflaster, Baumscheiben, Gehwegvorstreckungen.
- **Stadtmöbel:** Litfaßsäulen, Gaslaternen in Seitenstraßen (Bestand prüfen), Mastleuchten an Hauptstraßen, Fahrradbügel, Poller, BVG-Haltestellen-Design (eigene, nicht markenrechtlich geschützte Gestaltung), Straßenschilder im Berliner Stil.
- **Infrastruktur, die das Bild prägt:** der Stadtbahn-Viadukt mit S-Bahnhof Savignyplatz, U-Bahn-Eingänge entlang des Ku'damms und der Wilmersdorfer Straße, Mittelstreifen und Platanen- bzw. Lindenreihen am Ku'damm.

## 6. Rekonstruktionsgebiete

| Zone | Gebiet | Kacheln (ca.) | Detailstufe |
|---|---|---|---|
| **A** | Kantstraße 103 mit Umfeld ~150 m: Nachbargebäude, nächste Kreuzungen, Hinterhof der Home Base | 2–4 | Höchste: Handmodellierte Fassade der Home Base und der direkten Nachbarn. Begehbares Treppenhaus, Wohnung und ein Geschäft |
| **B** | Kantstraße zwischen Wilmersdorfer Straße und Joachimsthaler Straße, Savignyplatz mit Umgebung, Seitenstraßen Leibniz-, Bleibtreu-, Knesebeck-, Uhland-, Fasanenstraße bis zum Ku'damm | ~30 | Hoch: generierte Gebäude mit Fassaden-Kit, Savignyplatz handgestaltet |
| **C** | Ku'damm von Adenauerplatz bis Breitscheidplatz, Olivaer Platz, Joachimsthaler Platz, Breitscheidplatz mit Gedächtniskirche, Tauentzienstraße bis Wittenbergplatz | ~35 | Hoch: Landmarken handmodelliert (Gedächtniskirche, markante Ku'damm-Bauten), Rest generiert |
| Rand | Ring aus HLOD-Kacheln um A–C | ~40 | Nur Fernsicht, nicht betretbar, keine Kollision |

Ungefähres Gesamtgebiet A–C: etwa 3 km Ost-West × 1,2 km Nord-Süd (Planungswert, wird in Stufe 0 aus den Daten bestimmt).

## 7. Abnahme der geografischen Genauigkeit (automatisch geprüft)

| Prüfung | Grenzwert |
|---|---|
| Abweichung Straßenmittellinie gegenüber Quelle | ≤ 0,5 m |
| Abweichung Gebäudegrundriss gegenüber ALKIS | ≤ 0,3 m |
| Abweichung Trauf- und Firsthöhe gegenüber LoD2 | ≤ 0,5 m |
| Gemessene Wegstrecke Kantstraße 103 → Savignyplatz, → Adenauerplatz, → Breitscheidplatz | ≤ 1 % Abweichung von der Routenlänge in den Quelldaten |
| Kachelnähte | keine Lücken > 2 cm, keine doppelten Objekte |
| Adressen | jede Hausnummer in Zone A–C am richtigen Gebäude |

Dazu kommt ein In-Game-Debugwerkzeug, das für jede Position UTM-Koordinaten und Kachel-ID anzeigt und Strecken misst.

## 8. Ortsbegehung (Aufgabe für die Projektleitung, optional, aber sehr wertvoll)

Fotoprotokoll für Zone A und B: frontale Fassadenaufnahmen je Gebäude bei bedecktem Himmel, Gehweg- und Fahrbahnmaterialien, Stadtmöbel, Schaufensterzonen ohne Logos, Hinterhof der Home Base (falls zugänglich und erlaubt), Tag und Nacht. Keine Personen, keine Kennzeichen. Daraus entstehen eigene Texturen, die Lizenzfragen gar nicht erst aufwerfen.
