# Desk Card

Lovelace-Karte für Home Assistant, die einen höhenverstellbaren Schreibtisch visualisiert:
animierte Seitenansicht mit Live-Höhe, Lineal, Hoch/Stopp/Runter und Memory-Tasten.


> **Hinweis zur Entwicklung mit KI:** Diese Karte entwickle ich mit Unterstützung von
> [Claude](https://www.anthropic.com/claude), einem KI-Assistenten von Anthropic. Code und Dokumentation
> entstehen zu großen Teilen im Dialog mit Claude. Ich entscheide über jede Änderung und bin als Maintainer
> dafür verantwortlich. Fehler oder Auffälligkeiten bitte als [Issue](https://github.com/Jo-Benk/desk-card/issues) melden.
>
> *This card is developed with the help of Claude, an AI assistant by Anthropic. I review every change and remain responsible as maintainer.*

## Funktionen
- Tischplatte, Monitor und Lampe fahren animiert mit der aktuellen Höhe mit
- Lineal mit Höhenmarker in cm
- Statusanzeige „Sitzen“ / „Stehen“ bzw. „fährt hoch“ / „fährt runter“
- Hoch / Stopp / Runter über eine `cover`-Entität
- Beliebig viele Positionstasten (`button`-Entitäten) und eine Memory-Taste zum Speichern
- Klick auf Titel oder Grafik öffnet den Info-Dialog der Entität

## Installation

### HACS
1. HACS → ⋮ → **Benutzerdefinierte Repositories**
2. `https://github.com/Jo-Benk/desk-card` mit Typ **Dashboard** hinzufügen
3. „Desk Card“ installieren und den Browser neu laden (Strg+F5)

### Manuell
1. `dist/desk-card.js` nach `/config/www/` kopieren
2. Einstellungen → Dashboards → ⋮ → **Ressourcen** → `/local/desk-card.js` als **JavaScript-Modul** hinzufügen

## Konfiguration

### Grafischer Editor
Karte im Dashboard hinzufügen → „Desk Card“ wählen. Alle Entitäten lassen sich dort per
Auswahlfeld frei wählen: Schreibtisch-Cover, Höhensensor, bis zu 4 Positionstasten mit
Beschriftung und die Memory-Taste. Beim Hinzufügen schlägt die Karte automatisch ein Cover
und einen Sensor in cm vor.

### YAML

```yaml
type: custom:desk-card
name: Schreibtisch
cover: cover.schreibtisch
height_sensor: sensor.schreibtisch_hoehe
min_height: 62
max_height: 128
sit_threshold: 95
animation_duration: 0.5
memory: button.schreibtisch_memory
presets:
  - entity: button.schreibtisch_position_1
    name: "1"
  - entity: button.schreibtisch_position_2
    name: "2"
  - entity: button.schreibtisch_position_3
    name: "3"
```

| Option | Typ | Beschreibung |
|---|---|---|
| `name` | Text | Titel der Karte |
| `cover` | Entität | `cover`-Entität für Hoch/Stopp/Runter |
| `height_sensor` | Entität | Sensor mit der aktuellen Höhe in cm |
| `min_height` | Zahl | Unterste Tischhöhe in cm |
| `max_height` | Zahl | Oberste Tischhöhe in cm |
| `sit_threshold` | Zahl | Ab dieser Höhe (cm) wird „Stehen“ angezeigt (Standard 95) |
| `memory` | Entität | `button`-Entität der Memory-Taste (optional) |
| `presets` | Liste | Beliebig viele Positionstasten, je mit `entity` und optional `name` (Standard: 1, 2, 3 …) |
| `show_controls` | bool | Tasten anzeigen (Standard `true`) |
| `animation_duration` | Zahl | Dauer der Höhenanimation in Sekunden, 0–3 (Standard 1, 0 = ohne Animation) |

Mindestens `cover` oder `height_sensor` muss angegeben werden; alle anderen Entitäten sind optional.
Als Positions- und Memory-Tasten funktionieren `button`-, `input_button`-, `script`- und `scene`-Entitäten.
Kurzform für Positionstasten: `presets: [button.pos_1, button.pos_2]`. Ohne Höhensensor wird die
Höhe aus der Cover-Position (0–100 %) zwischen `min_height` und `max_height` berechnet.

### Speichern einer Position
**M** drücken → die Positionstasten blinken 6 Sekunden → gewünschte Taste drücken.
Die Karte drückt dabei nur die jeweiligen `button`-Entitäten; das Speichern selbst übernimmt die Tischsteuerung.

## Farben anpassen
Über Theme oder card-mod mit diesen CSS-Variablen:
`--desk-top`, `--desk-top-edge`, `--desk-frame`, `--desk-frame-light`, `--desk-monitor`.
