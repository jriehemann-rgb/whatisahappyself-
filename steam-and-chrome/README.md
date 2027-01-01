# Steam & Chrome

Fahrspiel im Browser: ein klassisches New Yorker Taxi, eine verregnete Nacht, eine Fahrt auf Zeit. Dazu freies Fahren, Zeitrennen, Verkehrs-Challenge und Checkpoint-Rennen.

## Starten

Kein Build-Schritt. Den Ordner über einen Webserver ausliefern, zum Beispiel:

    cd steam-and-chrome && python3 -m http.server 8000

Dann `http://localhost:8000` in Chrome, Edge, Firefox oder Safari mit WebGL 2 öffnen. Direkt per `file://` laden Browser keine Module.

## Steuerung

| Taste | Funktion |
| --- | --- |
| W A S D / Pfeile | Gas, Bremse, Lenken |
| Leertaste | Handbremse |
| Shift / Strg (oder E / Q) | Hoch- / Runterschalten |
| C | Kamera |
| N | Radiosender |
| H | Hupe |
| T | Zurück auf die Straße |
| R | Neustart |
| Esc | Pause |

Gamepads mit Standardbelegung funktionieren ebenfalls. Außerhalb des Vollbilds schließt Strg+W den Browser-Tab, dort besser Q zum Runterschalten.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `js/main.js` | Start, Ablauf, Eingabe, Kamera, Hauptschleife |
| `js/modes.js`, `js/nav.js`, `js/ui.js` | Spielmodi, Navigation, Menüs und HUD |
| `js/physics.js` | Fahrphysik beider Autos auf Rapier |
| `js/cab.js`, `js/car.js`, `js/vehicles.js` | Taxi, Sportwagen, Verkehrsfahrzeuge |
| `js/traffic.js`, `js/peds.js` | Verkehr, Fußgänger |
| `js/layout.js`, `js/city.js`, `js/citymat.js`, `js/textures.js` | Straßennetz, Stadt, Materialien |
| `js/gfx.js`, `js/post.js`, `js/sky.js`, `js/fx.js` | Licht, Nachbearbeitung, Himmel und Wetter, Partikel |
| `js/audio.js`, `js/radio.js` | Motor, Umgebung, Radiosender |

## Lizenzen

- Sportwagen: „Car Concept“, © 2022 Darmstadt Graphics Group GmbH / Eric Chadwick, nach einem CC0-Entwurf von Unity Fan, aus den Khronos glTF Sample Assets, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), bearbeitet.
- three.js (MIT), Rapier (Apache 2.0), meshoptimizer (MIT).
- Barlow Condensed und Overpass (SIL Open Font License 1.1).
- Die Radiomusik ist für dieses Spiel geschrieben und wird im Browser erzeugt. Alle gezeigten Marken sind erfunden.
