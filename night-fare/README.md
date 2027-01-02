# Night Fare

Taxispiel im Browser: ein klassisches New Yorker Taxi, eine verregnete Nacht. Fahrgast abholen, ans Ziel bringen, die Uhr läuft. Eine Einzelfahrt, eine Nachtschicht mit fünf Fahrten oder endlos.

## Starten

Kein Build-Schritt. Den Ordner über einen Webserver ausliefern, zum Beispiel:

    cd night-fare && python3 -m http.server 8000

Dann `http://localhost:8000` in Chrome, Edge, Firefox oder Safari mit WebGL 2 öffnen. Direkt per `file://` laden Browser keine Module.

## Steuerung

| Taste | Funktion |
| --- | --- |
| W A S D / Pfeile | Gas, Bremse, Lenken (Automatik, im Stand rückwärts mit S) |
| Leertaste | Handbremse |
| C | Kamera: innen, außen, außen weiter weg |
| V | Regen an oder aus (die Straße bleibt nass) |
| N | Radiosender (zu Beginn läuft Jazz, danach der zuletzt gewählte) |
| H | Hupe |
| T | Zurück auf die Straße |
| R | Neustart |
| Esc | Pause |

Gamepads mit Standardbelegung funktionieren ebenfalls.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `js/main.js` | Start, Ablauf, Eingabe, Kamera, Hauptschleife |
| `js/game.js`, `js/nav.js`, `js/ui.js` | Taxischicht, Navigation, Menüs und HUD |
| `js/marquee.js` | Neonschrift auf dem Startbildschirm |
| `js/real.js` | Fotografierte Oberflächen, Ladeninnenräume, Personen und Straßenobjekte laden |
| `js/physics.js` | Fahrphysik auf Rapier: Federung, Reifen, Pfützen, Bremsen |
| `js/driver.js` | Fahrer mit Skelett, Hände am Lenkrad |
| `js/ruts.js` | Reifenspuren im Wasserfilm |
| `js/cab.js`, `js/cabin.js`, `js/vehicles.js` | Taxi, Dachaufbau des Taxis in einer Fläche, Verkehrsfahrzeuge |
| `js/lod.js` | Vereinfachte Formen und Stückzahlen je nach Blick: Windschutzscheibe, Spiegel, Lackspiegelung, Schatten |
| `js/traffic.js`, `js/peds.js` | Verkehr, Fußgänger |
| `js/layout.js`, `js/city.js`, `js/citymat.js`, `js/textures.js` | Straßennetz, Stadt, Materialien |
| `js/gfx.js`, `js/post.js`, `js/fx.js` | Licht, Nachbearbeitung, Partikel |
| `js/sky.js`, `js/atmos.js` | Regennacht: Atmosphäre und Wolken |
| `js/detail.js` | Fassadenrelief, Dachaufbauten, ferne Skyline |
| `js/audio.js`, `js/radio.js` | Motor, Umgebung, sechs Radiosender: Hip-Hop, Block Party, Late Night, Jazz, Soul, Disco |

## Leistung

Was Rechenzeit spart, ohne das Bild zu verändern:

- Gezeichnet wird nur, was die jeweilige Ansicht sieht (Frontscheibe, jeder Spiegel, jede Seite der Lackspiegelung einzeln). Vor dem Hauptbild läuft ein reiner Tiefendurchgang, damit verdeckte Fassaden nie berechnet werden.
- Spiegel werden so fein gezeichnet, wie sie auf dem Bildschirm erscheinen (mit Faktor 1,2 als Reserve), nicht feiner.
- Neue Häuserblöcke entstehen in kleinen Schritten mit einem Zeitbudget von etwa 2 ms je Bild, ein Haus nach dem anderen; die Arbeitsspeicher dafür werden wiederverwendet. Die ferne Skyline wird Stück für Stück zur Grafikkarte geschickt und dann auf einmal getauscht.
- Lampen, die eine Fläche von hinten treffen, und Mondlicht unter der Sichtbarkeitsgrenze werden übersprungen. Rauschen kommt aus einer Tabelle statt aus Rechenschritten.
- Autos werden mit der Entfernung einfacher gezeichnet, in Spiegeln und Lackspiegelung in drei Stufen. Müllsäcke, Kartons und Hydranten außerhalb der Ansicht entfallen.
- Die Tiefenunschärfe prüft zuerst in Blöcken von 8 × 8 Pixeln, ob dort überhaupt etwas unscharf wird, und rechnet nur dann. Das Ergebnis ist Pixel für Pixel gleich.
- Lackspiegelung und Instrumente behalten auf Bildschirmen mit mehr als 60 Hz ihren Takt, statt mit der Bildrate teurer zu werden.
- Die Physik rechnet in festen Schritten, das Bild läuft im Takt des Bildschirms (60, 120 Hz oder mehr).

Engpass bleibt die Grafikkarte: Der größte Teil der Zeit steckt im Hauptbild, dort vor allem in Fassaden und nasser Straße.

## Lizenzen

- three.js (MIT), Rapier (Apache 2.0).
- `assets/real`: Oberflächen, Ladenpanoramen und Straßenobjekte von Poly Haven (CC0); Fahrer und Fußgänger aus Microsoft Rocketbox (MIT, © Microsoft Corporation), für das Spiel verkleinert und umgerechnet.
- Barlow Condensed und Overpass (SIL Open Font License 1.1).
- Radio (`assets/radio`): eigens geschriebene Stücke, gespielt mit FluidR3 und MuseScore General (MIT; Frank Wen, Michael Cowgill, S. Christian Collins). Noten und Mischung liegen in `tools/radio`.
- Geräusche (`assets/sound`): Stadt, Straße, Regen, Donner, Sirene, U-Bahn und Wischer aus sounds-for-focus (MIT, @planetabhi); Türen, Reifen und Aufprall aus CC0-Sammlungen, überwiegend Kenney. Motor, Hupen, Knarzen, Relais und Fahrwerk sind synthetisch erzeugt. Lizenztexte: `assets/sound/LICENSE.txt`.
- Alle gezeigten Marken sind erfunden.
