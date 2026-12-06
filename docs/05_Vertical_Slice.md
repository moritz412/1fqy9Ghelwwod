# F. Erster spielbarer Prototyp: „Ankommen in der Kantstraße"

Status: definiert · Umsetzung: NICHT BEGONNEN (entspricht Roadmap Stufe 1)

## 1. Ziel

Ein kleines, aber hochwertiges Spielerlebnis von 15–20 Minuten, das tatsächlich funktioniert und die Grundsysteme (Welt, Spieler, NPC, Dialog, Inventar, Geld, Speichern) an echten Inhalten beweist. Das Gebiet ist bewusst klein. Es soll stimmen, nicht groß sein.

## 2. Umfang

**Welt (Zone A)**
- Kantstraße 103 mit beiden Nachbargebäuden je Seite, der gegenüberliegenden Straßenseite und dem Straßenraum bis zur nächsten Kreuzung in beiden Richtungen (Länge laut Daten, voraussichtlich 150–300 m)
- Fahrbahn, Gehwege, Bordsteine, Bäume aus dem Baumkataster, Laternen, Fahrradbügel, Poller, ein Straßenschild je Kreuzung
- Fahrzeuge in Stufe 1 nur **geparkt** (fiktive Modelle), kein fließender Verkehr. Die Fahrbahn ist für Fußgänger trotzdem gefährlich markiert. Fließender Verkehr kommt in Stufe 3 dazu, damit er nicht als halbfertiges System auftaucht
- Tageszeit mit Sonnenstand, Nachtbeleuchtung (Laternen, Fenster, Schaufenster)

**Innenräume (alle fiktiv)**
- Treppenhaus Kantstraße 103 (Erdgeschoss bis Wohnungsetage)
- Wohnung des Spielers: Flur, Wohnzimmer, Schlafzimmer, Küche, Bad. Bett (Schlafen = Zeitsprung + Speichern), Kleiderschrank (2 Outfits), Kühlschrank (Lager)
- Ein Geschäft: fiktiver Späti „Kantkiosk" im Erdgeschoss eines Nachbargebäudes oder gegenüber, je nachdem, wo die Daten eine Ladenzone zeigen

**Figuren**
- Spielfigur (eine Grundfigur, Anpassung erst in Stufe 4)
- **Hanne Kowalski** (Stufe B), 71, Nachbarin aus dem 2. OG, wohnt seit den Siebzigern im Haus, morgens Einkauf, nachmittags am Fenster, abends zu Hause. Kennt alle und erzählt gern. Fiktiv.
- **Murat Aydın** (Stufe B), 44, Inhaber des Kantkiosk, 7–23 Uhr im Laden, trocken-freundlich. Fiktiv.
- 8–12 Passanten (Stufe C) mit einfachen Zielen (Eingang ↔ Kreuzung ↔ Späti), dichter tagsüber, dünner nachts

**Systeme (alle echt, keine Attrappen)**
- Bewegung: Gehen, Rennen, Sprinten, Springen, Ducken, Treppen, Türen
- Interaktion: Haustür (mit Schlüssel im Inventar), Wohnungstür, Klingel (fiktive Namen, Klingeln bei Hanne löst Dialog über die Gegensprechanlage aus, wenn sie zu Hause ist), Briefkasten (enthält ein Willkommensschreiben = erster Story-Hook), Lichtschalter, Bett, Kühlschrank, Ladentheke
- Dialogsystem v1 mit Auswahl, Bedingungen (Uhrzeit, Beziehung, bereits gesprochen), Effekten (Beziehung, Flag, Gegenstand)
- Inventar v1 (Schlüssel, Brief, Lebensmittel, Getränke), Bargeld (Ledger v1), Einkauf beim Kantkiosk zu Datenpreisen
- Hunger/Durst rudimentär: Essen und Trinken haben eine Wirkung, ohne Strafsystem
- HUD: Uhrzeit, Bargeld, Interaktionshinweis, Zielhinweis
- Speichern/Laden: Autosave beim Verlassen und Betreten der Wohnung, manuelles Speichern am Bett, Ladevorgang aus dem Hauptmenü

## 3. Spielablauf

1. **Start, 8:30 Uhr, Wohnung.** Kurze Einblendung mit Ort und Datum. Der Spieler steht im Schlafzimmer. Ziel: „Geh einkaufen."
2. Im Flur liegen Schlüssel und Portemonnaie (20 € Bargeld). Ohne Schlüssel lässt sich die Haustür von außen nicht mehr öffnen. Das wird erklärt, nicht erzwungen.
3. **Treppenhaus.** Begegnung mit Hanne (wenn ihr Tagesablauf es zulässt: morgens auf dem Weg zum Einkauf). Dialog:
   > Hanne: „Ach, Sie sind doch der Neue aus dem Dritten. Na, schon eingelebt?"
   > 1. „Ich bin noch dabei. Ganz schön was los hier auf der Kantstraße."
   > 2. „Kennen Sie hier jemanden, der Arbeit zu vergeben hat?"
   > 3. „Wer wohnt denn sonst so im Haus?"
   > 4. „Ich muss los, schönen Tag noch."

   Option 2 setzt das Flag `hint.job_murat` (Hanne empfiehlt Murat). Option 3 erhöht die Beziehung, und Hanne erzählt mehr über das Haus. Option 4 ist neutral.
4. **Briefkasten im Hausflur.** Das Willkommensschreiben der Hausverwaltung wird als Gegenstand gelesen und abgelegt.
5. **Kantstraße.** Freie Bewegung, Passanten, Licht und Geräusche der Straße.
6. **Kantkiosk.** Murat begrüßt den Spieler. Einkauf (Brötchen, Kaffee, Getränk) über den Dialog und die Ladenliste. Geld wird abgebucht, die Ware landet im Inventar. Mit dem Flag `hint.job_murat` gibt es eine zusätzliche Option: Murat bietet für morgen eine Aushilfe an (setzt ein Flag für Stufe 4/5, kein toter Missionsauftrag).
7. **Freies Spiel.** Ziel erfüllt. Der Spieler kann bleiben, die Nacht abwarten (Laternen und Fenster gehen an, weniger Passanten, Murat schließt um 23 Uhr), nach Hause gehen, schlafen und speichern.
8. **Wiederkehr.** Nach dem Laden kennen Hanne und Murat den Spieler: Sie begrüßen ihn anders und erinnern sich an Einkauf und Gespräch.

## 4. Abnahmekriterien

| # | Kriterium | Prüfung |
|---|---|---|
| 1 | Ablauf 1–8 ohne Fehler, Sackgasse oder Neustart spielbar | Bot-Durchlauf headless + manueller Test |
| 2 | Straßenraum, Gebäudegrundrisse und Höhen in Zone A innerhalb der Grenzwerte aus `02_Geografische_Strategie.md` §7 | automatische Prüfung |
| 3 | Kantstraße 103 steht an der amtlichen Adresse, der Eingang an der richtigen Fassadenseite | Abgleich mit ALKIS |
| 4 | Kein Durchlaufen von Wänden, Fallen durch Boden oder Hängenbleiben an Bordsteinen/Treppen | Kollisionstest (Bot läuft Gitter ab) + manuell |
| 5 | NPCs Stufe B sind zur Planzeit am Planort, auch nach einem Zeitsprung | Unit- und Szenentest |
| 6 | Dialogoptionen haben die beschriebenen Folgen und werden gespeichert | Unit-Test + Rundlauf Speichern/Laden |
| 7 | Bargeld und Inventar sind nach jedem Einkauf konsistent (Ledger ausgeglichen) | Unit-Test |
| 8 | Speicherstand stellt Position, Uhrzeit, Inventar, Geld, Flags, Beziehungen und NPC-Erinnerungen vollständig wieder her | Rundlauftest |
| 9 | Tag-Nacht-Wechsel sichtbar, Beleuchtung schaltet nach Sonnenstand | Screenshot-Test 8:30 / 21:30 Uhr |
| 10 | Kein Button, kein Menüpunkt und kein Interaktionshinweis ohne Funktion | Checkliste |
| 11 | Performance im Budget auf Zielhardware | Messung durch Projektleitung (kann Claude nicht selbst prüfen) |
| 12 | Gesamteindruck „das ist die Kantstraße" | Abnahme durch Projektleitung |

## 5. Bewusst nicht enthalten (kommt in späteren Stufen)

Fließender Verkehr, Fahrzeuge fahren, Polizei, Kampf, Smartphone, Charakteranpassung, weitere Gebiete, Wetter, Missionen über den Story-Hook hinaus. So bleibt die Slice klein genug, um wirklich fertig zu werden.
