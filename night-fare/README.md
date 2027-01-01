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
| V | Wetter wechseln: Regennacht, klare Nacht, klarer Tag, bedeckt, Sonnenuntergang, Gewitter |
| N | Radiosender (beim Wetterwechsel stellt sich der passende von selbst ein) |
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
| `js/life.js` | Tauben, Flugzeug am Nachthimmel |
| `js/traffic.js`, `js/peds.js` | Verkehr, Fußgänger |
| `js/layout.js`, `js/city.js`, `js/citymat.js`, `js/textures.js` | Straßennetz, Stadt, Materialien |
| `js/gfx.js`, `js/post.js`, `js/fx.js` | Licht, Nachbearbeitung, Partikel |
| `js/sky.js`, `js/atmos.js` | Wetter und Tageszeit; Atmosphäre und Wolken |
| `js/detail.js` | Fassadenrelief, Dachaufbauten, ferne Skyline |
| `js/audio.js`, `js/radio.js` | Motor, Umgebung, sechs Radiosender: Hip-Hop, Block Party, Late Night, Jazz, Soul, Disco |

## Lizenzen

- three.js (MIT), Rapier (Apache 2.0).
- `assets/real`: Oberflächen, Ladenpanoramen und Straßenobjekte von Poly Haven (CC0); Fahrer und Fußgänger aus Microsoft Rocketbox (MIT, © Microsoft Corporation), für das Spiel verkleinert und umgerechnet.
- Barlow Condensed und Overpass (SIL Open Font License 1.1).
- Radio (`assets/radio`): eigens geschriebene Stücke, gespielt mit FluidR3 und MuseScore General (MIT; Frank Wen, Michael Cowgill, S. Christian Collins). Noten und Mischung liegen in `tools/radio`.
- Geräusche (`assets/sound`): Stadt, Straße, Regen, Donner, Sirene, U-Bahn und Wischer aus sounds-for-focus (MIT, @planetabhi); Türen, Reifen und Aufprall aus CC0-Sammlungen, überwiegend Kenney. Motor, Hupen, Knarzen, Relais und Fahrwerk sind synthetisch erzeugt. Lizenztexte: `assets/sound/LICENSE.txt`.
- Alle gezeigten Marken sind erfunden.
