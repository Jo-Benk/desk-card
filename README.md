# Desk Card

Lovelace-Karte für Home Assistant: animierter Schreibtisch (Seitenansicht) mit Live-Höhe,
Lineal, Hoch/Stopp/Runter und Memory-Tasten 1–3 + M.

## Installation (HACS)
1. Dieses Repo auf GitHub pushen.
2. HACS → ⋮ → Benutzerdefinierte Repositories → `https://github.com/Jo-Benk/desk-card`, Typ **Dashboard**.
3. „Desk Card" installieren, Browser neu laden (Strg+F5).

Manuell: `dist/desk-card.js` nach `/config/www/` kopieren und als Ressource
`/local/desk-card.js` (JavaScript-Modul) hinzufügen.

## Konfiguration
```yaml
type: custom:desk-card
name: Schreibtisch
cover: cover.esp32_desktronik_schreibtisch
height_sensor: sensor.esp32_desktronik_schreibtisch_hohe
min_height: 63        # cm, unterste Position
max_height: 128.5     # cm, oberste Position
sit_threshold: 95     # ab hier "Stehen"
memory: button.esp32_lueftung_memory
presets:
  - entity: button.modbus_esp32_lueftung_taste_1
    name: "1"
  - entity: button.modbus_esp32_lueftung_taste_2
    name: "2"
  - entity: button.modbus_esp32_lueftung_taste_3
    name: "3"
```
Alle Werte sind Standard – `type: custom:desk-card` allein reicht.

**Memory:** M drücken → Tasten 1–3 blinken 6 s → gewünschte Taste drücken = Position gespeichert.

Farben per Theme/card-mod anpassbar: `--desk-top`, `--desk-top-edge`, `--desk-frame`,
`--desk-frame-light`, `--desk-monitor`.
