/*
 * Desk Card – Home Assistant Lovelace Custom Card
 * Visualisiert einen höhenverstellbaren Schreibtisch mit animierter Höhe,
 * Hoch/Stopp/Runter sowie frei wählbaren Positions- und Memory-Tasten.
 */
const CARD_VERSION = "1.5.0";

const DEFAULTS = {
  name: "Schreibtisch",
  min_height: 62,
  max_height: 128,
  sit_threshold: 95,
  presets: [],
  show_controls: true,
  animation_duration: 1.0,
};

const MAX_PRESETS = 4;

// Zeichengeometrie (SVG-Koordinaten)
const FLOOR_Y = 250;
const PX_PER_CM = 1.0;

class DeskCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement("desk-card-editor");
  }

  // Vorschlag beim Hinzufügen: erstes Cover und erster Höhensensor in cm
  static getStubConfig(hass) {
    const ids = Object.keys(hass?.states || {});
    const cover = ids.find((e) => e.startsWith("cover.") && /desk|tisch/i.test(e)) || ids.find((e) => e.startsWith("cover."));
    const sensor =
      ids.find((e) => e.startsWith("sensor.") && hass.states[e].attributes.unit_of_measurement === "cm" && /desk|tisch/i.test(e)) ||
      ids.find((e) => e.startsWith("sensor.") && hass.states[e].attributes.unit_of_measurement === "cm");
    const cfg = { name: "Schreibtisch" };
    if (cover) cfg.cover = cover;
    if (sensor) cfg.height_sensor = sensor;
    return cfg;
  }

  setConfig(config) {
    if (!config) throw new Error("Ungültige Konfiguration");
    if (!config.cover && !config.height_sensor) {
      throw new Error("Bitte mindestens 'cover' oder 'height_sensor' angeben");
    }
    const presets = (config.presets || [])
      .map((p, i) => (typeof p === "string" ? { entity: p } : p))
      .filter((p) => p && p.entity)
      .map((p, i) => ({ ...p, name: p.name != null && p.name !== "" ? String(p.name) : String(i + 1) }));
    this._config = { ...DEFAULTS, ...config, presets };
    this._config.min_height = Number(this._config.min_height);
    this._config.max_height = Number(this._config.max_height);
    this._config.sit_threshold = Number(this._config.sit_threshold);
    const dur = Number(this._config.animation_duration);
    this._config.animation_duration = isNaN(dur) ? DEFAULTS.animation_duration : Math.min(Math.max(dur, 0), 5);
    if (!(this._config.max_height > this._config.min_height)) {
      throw new Error("'max_height' muss größer als 'min_height' sein");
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
    return 4;
  }

  // Keine feste Zeilenzahl: Höhe ergibt sich aus dem Inhalt (verhindert Überlappung)
  getGridOptions() {
    return { columns: 12, min_columns: 4, rows: "auto" };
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
    const domain = entity.split(".")[0];
    const [svcDomain, svc] =
      domain === "script" ? ["script", "turn_on"] :
      domain === "scene" ? ["scene", "turn_on"] :
      domain === "input_button" ? ["input_button", "press"] : ["button", "press"];
    this._hass.callService(svcDomain, svc, { entity_id: entity });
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
    const vbTop = Math.floor(maxY - 84); // Platz für Monitor bei max. Höhe
    const outerTop = Math.min(minY + 14, FLOOR_Y - 40);

    // Lineal-Ticks alle 10 cm
    let ticks = "";
    const startTick = Math.ceil(c.min_height / 10) * 10;
    for (let h = startTick; h <= c.max_height; h += 10) {
      const y = FLOOR_Y - h * PX_PER_CM;
      ticks += `<line x1="${h % 20 === 0 ? 22 : 27}" x2="32" y1="${y}" y2="${y}" class="tick"/>` +
        (h % 20 === 0 ? `<text x="18" y="${y + 3.5}" class="tick-label">${h}</text>` : "");
    }

    const presets = (c.presets || [])
      .map(
        (p, i) => `<button class="key preset" data-preset="${i}" title="${p.title || "Position " + p.name}">
          <span>${p.name}</span></button>`
      )
      .join("");

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; height: 100%;
          --desk-soft: color-mix(in srgb, var(--primary-text-color, #212121) 8%, transparent);
          --desk-key: color-mix(in srgb, var(--primary-text-color, #212121) 10%, transparent);
          --desk-key-hover: color-mix(in srgb, var(--primary-text-color, #212121) 18%, transparent); }
        ha-card { padding: 12px 12px 10px; overflow: hidden; height: 100%; box-sizing: border-box;
                  display: flex; flex-direction: column; }
        .body { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; justify-content: center; gap: 6px; }
        .header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; min-width: 0; }
        .title { font-size: 1rem; font-weight: 500; color: var(--primary-text-color); cursor: pointer;
                 white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
        .badge { font-size: .72rem; padding: 2px 8px; border-radius: 999px;
                 background: var(--desk-soft); color: var(--secondary-text-color);
                 display: inline-flex; align-items: center; gap: 4px; transition: background .3s, color .3s; white-space: nowrap; flex-shrink: 0; }
        .badge.moving { background: var(--accent-color, #ff9800); color: #fff; }
        .badge.unavailable { background: var(--error-color, #db4437); color: #fff; }
        .stage { position: relative; flex: 0 1 auto; min-height: 60px; min-width: 0; display: block; }
        svg { width: 100%; height: 100%; max-height: var(--desk-graphic-height, 180px); display: block; }
        .floor { stroke: var(--divider-color, #ccc); stroke-width: 2; }
        .tick { stroke: var(--secondary-text-color); stroke-width: 1; opacity: .6; }
        .tick.minor { opacity: .3; }
        .tick-label { font-size: 9px; fill: var(--secondary-text-color); text-anchor: end; font-family: var(--ha-font-family-body, sans-serif); }
        .range { stroke: var(--primary-color); stroke-width: 3; opacity: .15; stroke-linecap: round; }
        .leg-outer { fill: var(--desk-frame, color-mix(in srgb, var(--primary-text-color, #212121) 65%, var(--card-background-color, #fff))); }
        .leg-inner { fill: var(--desk-frame-light, color-mix(in srgb, var(--primary-text-color, #212121) 40%, var(--card-background-color, #fff))); }
        .foot { fill: var(--desk-frame, color-mix(in srgb, var(--primary-text-color, #212121) 65%, var(--card-background-color, #fff))); }
        .top { fill: var(--desk-top, #c49a6c); }
        .top-edge { fill: var(--desk-top-edge, #a37a4f); }
        .monitor { fill: var(--desk-monitor, #2b2f36); }
        .screen { fill: var(--primary-color); opacity: .85; }
        .lamp { fill: var(--desk-frame-light, color-mix(in srgb, var(--primary-text-color, #212121) 40%, var(--card-background-color, #fff))); }
        .lamp-light { fill: #ffd54f; opacity: .35; }
        .mover { transition: transform var(--desk-anim, 1s) cubic-bezier(.4,.0,.2,1); }
        .marker-line { stroke: var(--primary-color); stroke-width: 1.5; stroke-dasharray: 3 3; }
        .marker-bg { fill: var(--primary-color); }
        .marker-text { fill: var(--text-primary-color, #fff); font-size: 12px; font-weight: 600;
                       text-anchor: middle; font-family: var(--ha-font-family-body, sans-serif); }
        .arrow { fill: var(--accent-color, #ff9800); opacity: 0; transition: opacity .3s; }
        .arrow.on { opacity: 1; animation: pulse 0.8s ease-in-out infinite; }
        @keyframes pulse { 0%,100% { opacity: .35; } 50% { opacity: 1; } }
        .controls { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; flex: 0 0 auto; }
        .group { display: flex; gap: 6px; }
        .key { border: none; cursor: pointer; min-width: 36px; height: 38px; border-radius: 12px; flex: 1 1 0; box-sizing: border-box;
               background: var(--desk-key); color: var(--primary-text-color);
               font-size: .95rem; font-weight: 600; display: inline-flex; align-items: center; justify-content: center;
               transition: transform .1s, background .2s, color .2s; padding: 0 8px; }
        .key:active { transform: scale(.93); }
        @media (hover: hover) { .key:hover { background: var(--desk-key-hover); } }
        .key:active { background: var(--primary-color); color: var(--text-primary-color, #fff); }
        .key ha-icon { --mdc-icon-size: 20px; }
        .key.memory { color: var(--accent-color, #ff9800); }
        .key.memory.armed { background: var(--accent-color, #ff9800); color: #fff; animation: blink 1s steps(2) infinite; }
        .preset.armed { outline: 2px dashed var(--accent-color, #ff9800); outline-offset: 2px; }
        @keyframes blink { 50% { opacity: .55; } }
        .hint { text-align: center; font-size: .78rem; color: var(--secondary-text-color); margin-top: 4px; }
        .hint:empty { display: none; }

        /* ---- Schmal (< 300 px) ---- */
        ha-card.s { padding: 10px 10px 8px; }
        ha-card.s .title { font-size: .92rem; }
        ha-card.s .badge ha-icon { display: none; }
        ha-card.s .ruler { display: none; }
        ha-card.s { --desk-graphic-height: 140px; }
        ha-card.s .controls { flex-direction: column; align-items: stretch; }
        ha-card.s .group { width: 100%; box-sizing: border-box; }
        ha-card.s .key { min-width: 0; height: 34px; padding: 0 4px; }

        /* ---- Normal (300–479 px) ---- */
        ha-card.m .group { flex: 0 1 auto; }

        /* ---- Breit (>= 480 px): Grafik links, Tasten rechts ---- */
        ha-card.l .body { flex-direction: row; align-items: center; gap: 12px; }
        ha-card.l .stage { flex: 1 1 auto; align-self: stretch; display: flex; align-items: center; }
        ha-card.l { --desk-graphic-height: 210px; }
        ha-card.l .controls { flex: 0 0 auto; flex-direction: column; flex-wrap: nowrap; justify-content: center; align-items: stretch; width: 184px; }
        ha-card.l .group { flex: 0 0 auto; flex-wrap: nowrap; }
        ha-card.l .key { height: 40px; min-width: 0; padding: 0 4px; }
      </style>
      <ha-card>
        <div class="header">
          <div class="title" id="title">${c.name}</div>
          <div class="badge" id="badge"><ha-icon icon="mdi:desk" style="--mdc-icon-size:14px"></ha-icon><span id="badgeText">–</span></div>
        </div>
        <div class="body">
        <div class="stage">
          <svg viewBox="0 ${vbTop} 320 ${FLOOR_Y + 1 - vbTop}" preserveAspectRatio="xMidYMax meet" id="svg">
            <!-- Lineal -->
            <g class="ruler">
              <line x1="32" x2="32" y1="${maxY}" y2="${minY}" class="range"/>
              ${ticks}
            </g>
            <!-- Boden -->
            <line x1="40" x2="310" y1="${FLOOR_Y}" y2="${FLOOR_Y}" class="floor"/>

            <!-- Bewegliche Gruppe: Tischplatte, innere Säulen, Monitor -->
            <g class="mover" id="mover">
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
            </g>

            <!-- Feste äußere Säulen + Füße (über den inneren gezeichnet) -->
            <rect class="leg-outer" x="93"  y="${outerTop}" width="20" height="${FLOOR_Y - 4 - outerTop}" rx="3"/>
            <rect class="leg-outer" x="247" y="${outerTop}" width="20" height="${FLOOR_Y - 4 - outerTop}" rx="3"/>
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
                ${presets || c.memory ? `<div class="group">
                  ${presets}
                  ${c.memory ? `<button class="key memory" id="mem" title="Memory: danach Positionstaste zum Speichern"><span>M</span></button>` : ""}
                </div>` : ""}
              </div>
              `
            : ""
        }
        </div>
        <div class="hint" id="hint"></div>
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
    this.style.setProperty("--desk-anim", `${c.animation_duration}s`);
    this._built = true;
    this._observeSize();
  }

  // Layout an die Kachelbreite anpassen
  _observeSize() {
    const card = this.shadowRoot.querySelector("ha-card");
    const apply = (w) => {
      if (!w) return;
      const size = w < 300 ? "s" : w < 480 ? "m" : "l";
      if (card.dataset.size !== size) {
        card.classList.remove("s", "m", "l");
        card.classList.add(size);
        card.dataset.size = size;
      }
    };
    this._ro?.disconnect();
    this._ro = new ResizeObserver((entries) => apply(entries[0].contentRect.width));
    this._ro.observe(this);
    apply(this.getBoundingClientRect().width || 360);
  }

  connectedCallback() {
    if (this._built) this._observeSize();
  }

  disconnectedCallback() {
    this._ro?.disconnect();
  }

  _setMemoryMode(on) {
    this._memoryMode = on;
    clearTimeout(this._memTimer);
    const sr = this.shadowRoot;
    sr.getElementById("mem")?.classList.toggle("armed", on);
    sr.querySelectorAll(".preset").forEach((b) => b.classList.toggle("armed", on));
    const hint = sr.getElementById("hint");
    if (hint) hint.textContent = on ? "Speichern: Positionstaste drücken" : "";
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

customElements.define("desk-card", DeskCard);

/* ---------- Grafischer Editor ---------- */

class DeskCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = { ...config };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._form) this._form.hass = hass;
    else this._render();
  }

  _schema() {
    const presetFields = [];
    for (let i = 1; i <= MAX_PRESETS; i++) {
      presetFields.push({
        type: "grid",
        name: "",
        schema: [
          { name: `preset_${i}`, selector: { entity: { domain: ["button", "input_button", "script", "scene"] } } },
          { name: `preset_${i}_name`, selector: { text: {} } },
        ],
      });
    }
    return [
      { name: "name", selector: { text: {} } },
      { name: "cover", selector: { entity: { domain: "cover" } } },
      { name: "height_sensor", selector: { entity: { domain: ["sensor", "number", "input_number"] } } },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "min_height", selector: { number: { min: 0, max: 250, step: 0.5, mode: "box", unit_of_measurement: "cm" } } },
          { name: "max_height", selector: { number: { min: 0, max: 250, step: 0.5, mode: "box", unit_of_measurement: "cm" } } },
          { name: "sit_threshold", selector: { number: { min: 0, max: 250, step: 0.5, mode: "box", unit_of_measurement: "cm" } } },
        ],
      },
      {
        name: "animation_duration",
        selector: { number: { min: 0, max: 3, step: 0.1, mode: "slider", unit_of_measurement: "s" } },
      },
      {
        type: "expandable",
        name: "",
        title: "Tasten",
        icon: "mdi:numeric",
        schema: [
          { name: "show_controls", selector: { boolean: {} } },
          ...presetFields,
          { name: "memory", selector: { entity: { domain: ["button", "input_button", "script"] } } },
        ],
      },
    ];
  }

  _labels = {
    name: "Name",
    cover: "Schreibtisch-Entität (Cover, für Hoch/Stopp/Runter)",
    height_sensor: "Höhensensor (cm)",
    min_height: "Min. Höhe",
    max_height: "Max. Höhe",
    sit_threshold: "Stehen ab",
    animation_duration: "Animationsdauer (0 = sofort)",
    show_controls: "Tasten anzeigen",
    memory: "Memory-Taste (optional)",
  };

  _toForm() {
    const c = { ...DEFAULTS, ...this._config };
    const data = { ...c };
    delete data.presets;
    (c.presets || []).slice(0, MAX_PRESETS).forEach((p, i) => {
      const e = typeof p === "string" ? { entity: p } : p;
      data[`preset_${i + 1}`] = e.entity;
      data[`preset_${i + 1}_name`] = e.name ?? "";
    });
    return data;
  }

  _fromForm(data) {
    const cfg = { type: this._config.type };
    for (const k of ["name", "cover", "height_sensor", "min_height", "max_height", "sit_threshold", "animation_duration", "show_controls", "memory"]) {
      if (data[k] !== undefined && data[k] !== "" && data[k] !== null) cfg[k] = data[k];
    }
    const presets = [];
    for (let i = 1; i <= MAX_PRESETS; i++) {
      const entity = data[`preset_${i}`];
      if (!entity) continue;
      const name = data[`preset_${i}_name`];
      presets.push({ entity, name: name ? String(name) : String(presets.length + 1) });
    }
    if (presets.length) cfg.presets = presets;
    return cfg;
  }

  _render() {
    if (!this._hass || !this._config) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) => {
        if (this._labels[s.name]) return this._labels[s.name];
        const m = /^preset_(\d)(_name)?$/.exec(s.name);
        if (m) return m[2] ? `Beschriftung ${m[1]}` : `Positionstaste ${m[1]}`;
        return s.name;
      };
      this._form.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        this._config = this._fromForm(ev.detail.value);
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = this._schema();
    this._form.data = this._toForm();
  }
}

customElements.define("desk-card-editor", DeskCardEditor);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "desk-card",
  name: "Desk Card",
  description: "Animierter höhenverstellbarer Schreibtisch mit Hoch/Runter, Positions- und Memory-Tasten",
  preview: true,
});

console.info(
  `%c DESK-CARD %c v${CARD_VERSION} `,
  "color:#fff;background:#c49a6c;font-weight:700",
  "color:#c49a6c;background:#fff"
);
