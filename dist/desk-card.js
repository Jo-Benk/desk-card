/*
 * Desktronik Desk Card – Home Assistant Lovelace Custom Card
 * Visualisiert einen höhenverstellbaren Schreibtisch mit animierter Höhe,
 * Auf/Stopp/Ab sowie Memory-Tasten 1–3 und M.
 */
const CARD_VERSION = "1.0.0";

const DEFAULTS = {
  name: "Schreibtisch",
  cover: "cover.esp32_desktronik_schreibtisch",
  height_sensor: "sensor.esp32_desktronik_schreibtisch_hohe",
  min_height: 63,
  max_height: 128.5,
  presets: [
    { entity: "button.modbus_esp32_lueftung_taste_1", name: "1" },
    { entity: "button.modbus_esp32_lueftung_taste_2", name: "2" },
    { entity: "button.modbus_esp32_lueftung_taste_3", name: "3" },
  ],
  memory: "button.esp32_lueftung_memory",
  sit_threshold: 95,
  show_controls: true,
};

// Zeichengeometrie (SVG-Koordinaten)
const FLOOR_Y = 250;
const PX_PER_CM = 1.45;

class DesktronikDeskCard extends HTMLElement {
  static getStubConfig() {
    return { ...DEFAULTS };
  }

  setConfig(config) {
    if (!config) throw new Error("Ungültige Konfiguration");
    this._config = { ...DEFAULTS, ...config };
    if (!this._config.cover && !this._config.height_sensor) {
      throw new Error("Bitte 'cover' oder 'height_sensor' angeben");
    }
    this._built = false;
    this._lastHeight = null;
    this._moving = 0;
    this._memoryMode = false;
    if (this.shadowRoot) this.shadowRoot.innerHTML = "";
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._built) this._build();
    this._update();
  }

  getCardSize() {
    return 6;
  }

  getGridOptions() {
    return { columns: 12, rows: 6, min_columns: 6, min_rows: 5 };
  }

  /* ---------- Hilfsfunktionen ---------- */

  _height() {
    const c = this._config;
    const s = c.height_sensor && this._hass.states[c.height_sensor];
    const v = s ? parseFloat(s.state) : NaN;
    if (!isNaN(v)) return v;
    // Fallback: aus Cover-Position berechnen
    const cov = c.cover && this._hass.states[c.cover];
    const p = cov ? cov.attributes.current_position : undefined;
    if (p !== undefined) return c.min_height + (p / 100) * (c.max_height - c.min_height);
    return null;
  }

  _press(entity) {
    if (!entity) return;
    this._hass.callService("button", "press", { entity_id: entity });
    this._haptic();
  }

  _cover(service) {
    if (!this._config.cover) return;
    this._hass.callService("cover", service, { entity_id: this._config.cover });
    this._haptic();
  }

  _haptic() {
    this.dispatchEvent(new CustomEvent("haptic", { detail: "light", bubbles: true, composed: true }));
  }

  _moreInfo(entityId) {
    if (!entityId) return;
    this.dispatchEvent(
      new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true })
    );
  }

  /* ---------- Aufbau ---------- */

  _build() {
    const c = this._config;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });

    const minY = FLOOR_Y - c.min_height * PX_PER_CM;
    const maxY = FLOOR_Y - c.max_height * PX_PER_CM;

    // Lineal-Ticks alle 10 cm
    let ticks = "";
    const startTick = Math.ceil(c.min_height / 10) * 10;
    for (let h = startTick; h <= c.max_height; h += 10) {
      const y = FLOOR_Y - h * PX_PER_CM;
      ticks += `<line x1="22" x2="32" y1="${y}" y2="${y}" class="tick"/>
                <text x="18" y="${y + 3.5}" class="tick-label">${h}</text>`;
    }
    for (let h = Math.ceil(c.min_height / 5) * 5; h <= c.max_height; h += 5) {
      if (h % 10 === 0) continue;
      const y = FLOOR_Y - h * PX_PER_CM;
      ticks += `<line x1="27" x2="32" y1="${y}" y2="${y}" class="tick minor"/>`;
    }

    const presets = (c.presets || [])
      .map(
        (p, i) => `<button class="key preset" data-preset="${i}" title="${p.title || "Position " + p.name}">
          <span>${p.name}</span></button>`
      )
      .join("");

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-card { padding: 16px; overflow: hidden; }
        .header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
        .title { font-size: 1.1rem; font-weight: 500; color: var(--primary-text-color); cursor: pointer; }
        .badge { font-size: .75rem; padding: 3px 10px; border-radius: 999px;
                 background: var(--secondary-background-color); color: var(--secondary-text-color);
                 display: inline-flex; align-items: center; gap: 4px; transition: background .3s, color .3s; }
        .badge.moving { background: var(--accent-color, #ff9800); color: #fff; }
        .badge.unavailable { background: var(--error-color, #db4437); color: #fff; }
        .stage { position: relative; }
        svg { width: 100%; height: auto; display: block; }
        .floor { stroke: var(--divider-color, #ccc); stroke-width: 2; }
        .tick { stroke: var(--secondary-text-color); stroke-width: 1; opacity: .6; }
        .tick.minor { opacity: .3; }
        .tick-label { font-size: 9px; fill: var(--secondary-text-color); text-anchor: end; font-family: var(--ha-font-family-body, sans-serif); }
        .range { stroke: var(--primary-color); stroke-width: 3; opacity: .15; stroke-linecap: round; }
        .leg-outer { fill: var(--desk-frame, #4a4f57); }
        .leg-inner { fill: var(--desk-frame-light, #8a919c); }
        .foot { fill: var(--desk-frame, #4a4f57); }
        .top { fill: var(--desk-top, #c49a6c); }
        .top-edge { fill: var(--desk-top-edge, #a37a4f); }
        .monitor { fill: var(--desk-monitor, #2b2f36); }
        .screen { fill: var(--primary-color); opacity: .85; }
        .lamp { fill: var(--desk-frame-light, #8a919c); }
        .lamp-light { fill: #ffd54f; opacity: .35; }
        .mover { transition: transform 1.1s cubic-bezier(.4,.0,.2,1); }
        .marker-line { stroke: var(--primary-color); stroke-width: 1.5; stroke-dasharray: 3 3; }
        .marker-bg { fill: var(--primary-color); }
        .marker-text { fill: var(--text-primary-color, #fff); font-size: 12px; font-weight: 600;
                       text-anchor: middle; font-family: var(--ha-font-family-body, sans-serif); }
        .arrow { fill: var(--accent-color, #ff9800); opacity: 0; transition: opacity .3s; }
        .arrow.on { opacity: 1; animation: pulse 0.8s ease-in-out infinite; }
        @keyframes pulse { 0%,100% { opacity: .35; } 50% { opacity: 1; } }
        .controls { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin-top: 10px; }
        .group { display: flex; gap: 6px; background: var(--secondary-background-color); padding: 6px; border-radius: 14px; }
        .key { border: none; cursor: pointer; min-width: 44px; height: 44px; border-radius: 10px;
               background: var(--card-background-color, #fff); color: var(--primary-text-color);
               font-size: 1rem; font-weight: 600; display: inline-flex; align-items: center; justify-content: center;
               box-shadow: 0 1px 2px rgba(0,0,0,.15); transition: transform .1s, background .2s, color .2s; padding: 0 10px; }
        .key:active { transform: scale(.93); }
        .key:hover { background: var(--primary-color); color: var(--text-primary-color, #fff); }
        .key ha-icon { --mdc-icon-size: 22px; }
        .key.memory { color: var(--accent-color, #ff9800); }
        .key.memory.armed { background: var(--accent-color, #ff9800); color: #fff; animation: blink 1s steps(2) infinite; }
        .preset.armed { outline: 2px dashed var(--accent-color, #ff9800); outline-offset: 2px; }
        @keyframes blink { 50% { opacity: .55; } }
        .hint { text-align: center; font-size: .8rem; color: var(--secondary-text-color); min-height: 1.1em; margin-top: 6px; }
      </style>
      <ha-card>
        <div class="header">
          <div class="title" id="title">${c.name}</div>
          <div class="badge" id="badge"><ha-icon icon="mdi:desk" style="--mdc-icon-size:14px"></ha-icon><span id="badgeText">–</span></div>
        </div>
        <div class="stage">
          <svg viewBox="0 -30 320 290" id="svg">
            <defs><clipPath id="floorclip"><rect x="0" y="-100" width="320" height="${FLOOR_Y - 6 + 100}"/></clipPath></defs>
            <!-- Lineal -->
            <line x1="32" x2="32" y1="${maxY}" y2="${minY}" class="range"/>
            ${ticks}
            <!-- Boden -->
            <line x1="40" x2="310" y1="${FLOOR_Y}" y2="${FLOOR_Y}" class="floor"/>

            <!-- Bewegliche Gruppe: Tischplatte, innere Säulen, Monitor -->
            <g clip-path="url(#floorclip)"><g class="mover" id="mover">
              <rect class="leg-inner" x="96"  y="8" width="14" height="230" rx="2"/>
              <rect class="leg-inner" x="250" y="8" width="14" height="230" rx="2"/>
              <!-- Tischplatte -->
              <rect class="top" x="70" y="-6" width="220" height="10" rx="3"/>
              <rect class="top-edge" x="70" y="2" width="220" height="3" rx="1.5"/>
              <!-- Monitor -->
              <rect class="monitor" x="167" y="-14" width="26" height="4" rx="2"/>
              <rect class="monitor" x="177" y="-34" width="6" height="22"/>
              <rect class="monitor" x="140" y="-80" width="80" height="50" rx="4"/>
              <rect class="screen"  x="144" y="-76" width="72" height="42" rx="2"/>
              <!-- Tastatur -->
              <rect class="monitor" x="150" y="-9" width="56" height="3" rx="1.5" opacity=".7"/>
              <!-- Lampe -->
              <rect class="lamp" x="262" y="-9" width="18" height="3" rx="1.5"/>
              <rect class="lamp" x="269" y="-40" width="3" height="32"/>
              <path class="lamp" d="M262 -46 h22 l-4 -8 h-14 z"/>
              <path class="lamp-light" d="M264 -40 h18 l10 30 h-38 z"/>
              <!-- Bewegungspfeile -->
              <path class="arrow" id="arrowUp"   d="M300 -40 l8 10 h-16 z"/>
              <path class="arrow" id="arrowDown" d="M300 -18 l8 -10 h-16 z"/>
            </g></g>

            <!-- Feste äußere Säulen + Füße (über den inneren gezeichnet) -->
            <rect class="leg-outer" x="93"  y="${FLOOR_Y - 92}" width="20" height="88" rx="3"/>
            <rect class="leg-outer" x="247" y="${FLOOR_Y - 92}" width="20" height="88" rx="3"/>
            <rect class="foot" x="70"  y="${FLOOR_Y - 8}" width="66" height="7" rx="3.5"/>
            <rect class="foot" x="224" y="${FLOOR_Y - 8}" width="66" height="7" rx="3.5"/>

            <!-- Höhenmarker am Lineal -->
            <g class="mover" id="marker">
              <line x1="34" x2="68" y1="0" y2="0" class="marker-line"/>
              <rect class="marker-bg" x="34" y="-11" width="52" height="20" rx="10"/>
              <text class="marker-text" id="markerText" x="60" y="4">–</text>
            </g>
          </svg>
        </div>
        ${
          c.show_controls
            ? `<div class="controls">
                <div class="group">
                  <button class="key" id="up" title="Hoch"><ha-icon icon="mdi:arrow-up-bold"></ha-icon></button>
                  <button class="key" id="stop" title="Stopp"><ha-icon icon="mdi:stop"></ha-icon></button>
                  <button class="key" id="down" title="Runter"><ha-icon icon="mdi:arrow-down-bold"></ha-icon></button>
                </div>
                <div class="group">
                  ${presets}
                  ${c.memory ? `<button class="key memory" id="mem" title="Memory: danach 1, 2 oder 3 zum Speichern"><span>M</span></button>` : ""}
                </div>
              </div>
              <div class="hint" id="hint"></div>`
            : ""
        }
      </ha-card>`;

    const $ = (id) => this.shadowRoot.getElementById(id);
    $("title").addEventListener("click", () => this._moreInfo(c.cover || c.height_sensor));
    $("svg").addEventListener("click", () => this._moreInfo(c.height_sensor || c.cover));

    if (c.show_controls) {
      $("up").addEventListener("click", () => this._cover("open_cover"));
      $("down").addEventListener("click", () => this._cover("close_cover"));
      $("stop").addEventListener("click", () => this._cover("stop_cover"));
      this.shadowRoot.querySelectorAll(".preset").forEach((btn) =>
        btn.addEventListener("click", () => {
          const p = c.presets[+btn.dataset.preset];
          this._press(p.entity);
          if (this._memoryMode) {
            this._setMemoryMode(false);
            this._flashHint(`Position ${p.name} gespeichert`);
          }
        })
      );
      const mem = $("mem");
      if (mem)
        mem.addEventListener("click", () => {
          this._press(c.memory);
          this._setMemoryMode(!this._memoryMode);
        });
    }
    this._built = true;
  }

  _setMemoryMode(on) {
    this._memoryMode = on;
    clearTimeout(this._memTimer);
    const sr = this.shadowRoot;
    sr.getElementById("mem")?.classList.toggle("armed", on);
    sr.querySelectorAll(".preset").forEach((b) => b.classList.toggle("armed", on));
    const hint = sr.getElementById("hint");
    if (hint) hint.textContent = on ? "Speichern: Taste 1, 2 oder 3 drücken" : "";
    if (on) this._memTimer = setTimeout(() => this._setMemoryMode(false), 6000);
  }

  _flashHint(text) {
    const hint = this.shadowRoot.getElementById("hint");
    if (!hint) return;
    hint.textContent = text;
    clearTimeout(this._hintTimer);
    this._hintTimer = setTimeout(() => {
      if (!this._memoryMode) hint.textContent = "";
    }, 2500);
  }

  /* ---------- Aktualisierung ---------- */

  _update() {
    if (!this._hass || !this.shadowRoot) return;
    const c = this._config;
    const sr = this.shadowRoot;
    const h = this._height();
    const badge = sr.getElementById("badge");
    const badgeText = sr.getElementById("badgeText");

    if (h === null) {
      badge.className = "badge unavailable";
      badgeText.textContent = "nicht verfügbar";
      return;
    }

    const clamped = Math.min(Math.max(h, c.min_height - 5), c.max_height + 5);
    const y = FLOOR_Y - clamped * PX_PER_CM;
    sr.getElementById("mover").style.transform = `translateY(${y}px)`;
    sr.getElementById("marker").style.transform = `translateY(${y}px)`;
    sr.getElementById("markerText").textContent = `${h.toFixed(1)}`;

    // Bewegung erkennen: Cover-State oder Höhenänderung
    const cov = c.cover && this._hass.states[c.cover];
    let dir = 0;
    if (cov && cov.state === "opening") dir = 1;
    else if (cov && cov.state === "closing") dir = -1;
    else if (this._lastHeight !== null && Math.abs(h - this._lastHeight) > 0.2) {
      dir = h > this._lastHeight ? 1 : -1;
    }
    if (this._lastHeight === null || h !== this._lastHeight) this._lastHeight = h;

    if (dir !== 0) {
      this._moving = dir;
      clearTimeout(this._moveTimer);
      this._moveTimer = setTimeout(() => {
        this._moving = 0;
        this._renderState(h);
      }, 2500);
    }
    this._renderState(h);
  }

  _renderState(h) {
    const sr = this.shadowRoot;
    const c = this._config;
    sr.getElementById("arrowUp").classList.toggle("on", this._moving === 1);
    sr.getElementById("arrowDown").classList.toggle("on", this._moving === -1);
    const badge = sr.getElementById("badge");
    const badgeText = sr.getElementById("badgeText");
    if (this._moving) {
      badge.className = "badge moving";
      badgeText.textContent = this._moving > 0 ? "fährt hoch" : "fährt runter";
    } else {
      badge.className = "badge";
      badgeText.textContent = h >= c.sit_threshold ? "Stehen" : "Sitzen";
    }
  }
}

customElements.define("desk-card", DesktronikDeskCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "desk-card",
  name: "Desk Card",
  description: "Animierter Schreibtisch mit Höhe, Auf/Ab und Memory-Tasten 1–3",
  preview: true,
});

console.info(
  `%c DESK-CARD %c v${CARD_VERSION} `,
  "color:#fff;background:#c49a6c;font-weight:700",
  "color:#c49a6c;background:#fff"
);
