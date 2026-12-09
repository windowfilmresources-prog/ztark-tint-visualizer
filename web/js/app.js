// Tint visualizer engine. Brand personality (theme vars, fonts, logo, products, copy)
// comes entirely from brands.js — this file is brand-agnostic.
// URL: index.html?brand=huper|autobahn|edge (default huper)
//
// Four independent tint zones: windshield / front sides / rear sides / back window.
// Zones are picked either from the zone bar or by clicking the glass on the 3D car.
// "All windows" applies to front+rear+back (the windshield is a deliberate opt-in —
// most windshield film is near-clear product like Klar 85 / Clear Comfort).

(function () {
  const qs = new URLSearchParams(location.search);
  const brandId = (qs.get("brand") || "huper").toLowerCase();
  const BRAND = window.BRANDS[brandId] || window.BRANDS.huper;
  document.documentElement.classList.add("brand-" + (window.BRANDS[brandId] ? brandId : "huper")); // brand-specific CSS

  // engagement beacons → the locators /track collector (same origin in prod).
  // Fire-and-forget: staging/static hosts have no collector and that's fine.
  const TRACK_OK = !/onrender\.com|localhost|127\.0\.0\.1/.test(location.hostname);
  function track(type, detail, market) {
    if (!TRACK_OK || !navigator.sendBeacon) return;
    try {
      navigator.sendBeacon("/track", JSON.stringify({
        type, brand: brandId,
        detail: (detail || "").slice(0, 120) || undefined,
        market: market || undefined,
      }));
    } catch { /* never let analytics break the app */ }
  }

  const ZONES = ["windshield", "front", "rear", "back"];
  const ZONE_LABELS = {
    windshield: "Windshield",
    front: "Front sides",
    rear: "Rear sides",
    back: "Back window",
  };
  // the on-car selector's narrow columns use one-word labels
  const ZONE_SHORT = { all: "All", windshield: "Windshield", front: "Front", rear: "Rear", back: "Back" };

  // ---------- theme ----------
  const root = document.documentElement;
  Object.entries(BRAND.theme).forEach(([k, v]) => root.style.setProperty(k, v));
  // Accent as TEXT (card headings, tech pills, meters) must read on the panel:
  // a deep brand red on near-black panels doesn't. Dark themes get the accent
  // lifted toward white until it clears 4.5:1; buttons keep the true accent.
  (function accentInk() {
    const hex = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec((h || "").trim()); if (!m) return null;
      const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
    const lum = (c) => { const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
      return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
    const ac = hex(BRAND.theme["--accent"]), bg = hex(BRAND.theme["--panel-bg"]);
    if (!ac || !bg || lum(bg) > 0.2) return; // light panels keep the brand accent as is
    // lift lightness (keeping the hue and a strong saturation) so a brand red
    // stays red, not salmon
    const toHsl = ([r, g, b]) => { r /= 255; g /= 255; b /= 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
      if (!d) return [0, 0, l];
      const s = d / (1 - Math.abs(2 * l - 1));
      const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return [(h * 60 + 360) % 360, s, l]; };
    const toRgb = ([h, s, l]) => { const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
      const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
      return [r, g, b].map((v) => Math.round((v + m) * 255)); };
    const [h, sat, l0] = toHsl(ac);
    let c = ac;
    for (let l = l0; (lum(c) + 0.05) / (lum(bg) + 0.05) < 4.5 && l < 0.97; l += 0.01) c = toRgb([h, Math.max(sat, 0.78), l]);
    root.style.setProperty("--accent-ink", `rgb(${c.join(",")})`);
  })();
  // on-render controls are glass panels in the brand's own panel colours
  (function hudTheme() {
    const rgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec((hex || "").trim()); if (!m) return null;
      const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
    const bg = rgb(BRAND.theme["--panel-bg"]) || [255, 255, 255], tx = rgb(BRAND.theme["--panel-text"]) || [40, 40, 40];
    const dark = bg[0] + bg[1] + bg[2] < 300;
    root.style.setProperty("--hud-bg", `rgba(${bg.join(",")},${dark ? 0.68 : 0.78})`);
    root.style.setProperty("--hud-text", `rgb(${(dark ? tx : tx.map((c) => Math.max(0, c - 40))).join(",")})`);
    root.style.setProperty("--hud-muted", `rgba(${tx.join(",")},.62)`);
    root.style.setProperty("--hud-line", `rgba(${tx.join(",")},.18)`);
  })();
  window.PLATE_STYLE = BRAND.plate || null; // branded license plates in the 3D viewer
  (BRAND.fontLinks || []).forEach((href) => {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href;
    document.head.appendChild(l);
  });
  document.title = `${BRAND.name} — Window Tint Visualizer`;
  if (BRAND.favicon) {
    const f = document.createElement("link");
    f.rel = "icon"; f.href = BRAND.favicon;
    document.head.appendChild(f);
  }

  const logoEl = document.getElementById("brandLogo");
  if (BRAND.logoImg) {
    logoEl.innerHTML = `<img class="logo" src="${BRAND.logoImg}" alt="${BRAND.name}">`;
  } else {
    logoEl.innerHTML = `<span class="logo-text">${(BRAND.logoText || BRAND.name).replace("™", "<sup>™</sup>")}</span>`;
  }
  document.getElementById("pageTitle").textContent = BRAND.pageTitle || "Tint Visualizer";
  const hero = BRAND.hero || {};
  document.getElementById("heroEyebrow").textContent = hero.eyebrow || "";
  // "Pick your|Shade." — the part after | is set in outline type (brands that use it)
  (function heroTitle() {
    const el = document.getElementById("heroTitle"), [solid, outline] = (hero.title || "").split("|");
    el.textContent = solid;
    if (outline) { const o = document.createElement("span"); o.className = "outline"; o.textContent = outline; el.append(" ", o); }
  })();
  document.getElementById("heroSub").textContent = hero.sub || "";
  // (the Find-a-Dealer card was removed from the page; brand pages carry their own)
  if (document.getElementById("ctaTagline")) document.getElementById("ctaTagline").textContent = BRAND.ctaTagline || "";
  if (document.getElementById("dealerBtn")) {
    document.getElementById("dealerBtn").href = BRAND.dealerUrl || "#";
    document.getElementById("dealerBtn").textContent = BRAND.dealerCta || "Find an Installer";
  }
  // lead enrichment: carry the shopper's vehicle (from the savings card) on the
  // dealer link so downstream pages/forms can pick it up
  function updateDealerLink() {
    const base = BRAND.dealerUrl || "#";
    const v = S.sv && S.sv.vehicle;
    if (!document.getElementById("dealerBtn")) return; // (card removed; kept for a brand that brings it back)
    document.getElementById("dealerBtn").href =
      v ? base + (base.includes("?") ? "&" : "?") + "vehicle=" + encodeURIComponent(v) : base;
  }

  // ---------- state ----------
  const S = {
    vehicle: null,                   // fleet id (3D) or legacy vehicle id (fallback modes)
    paint: BRAND.defaultPaint || "#16181a",
    series: 0,                       // index into BRAND.products
    zoneMode: "all",                 // all | windshield | front | rear | back
    shades: { windshield: null, front: null, rear: null, back: null },
    usState: "",
    comparing: false,
    space: "vehicles",               // vehicles | residential | commercial
    env: BRAND.defaultEnv || "gray", // 3D studio environment (viewer3d ENVIRONMENTS); brands may pick their own
    mode: "tint",                    // tint | ppf (paint protection film — vehicles, 3D, brands with a PPF line)
    ppf: { film: 0, coverage: "front" },
    b: {                             // per-space architectural film selection
      residential: { series: 0, shade: null, view: "exterior" },
      commercial: { series: 0, shade: null, view: "exterior" },
    },
  };

  // Architectural mode exists only for brands with a flat-glass catalog (Hüper, Edge)
  const BCAT = (window.BUILDINGS && window.BUILDINGS.catalogs[brandId]) || null;
  const BSCENES = (window.BUILDINGS && window.BUILDINGS.scenes) || {};

  // [name, colour, finish] — finish = viewer3d PAINT_FINISH (solid / metallic / classic)
  const PAINTS = [
    ["White",  "#dfe2e5", "solid"], ["Silver", "#b7bcc2", "metallic"], ["Gray", "#686d73", "metallic"],
    ["Black",  "#1a1c1f", "classic"], ["Red",  "#8e1c24", "solid"],    ["Blue", "#24406e", "metallic"],
  ];
  // a brand default that isn't a swatch takes the finish of the nearest swatch
  function paintFinish(hex) {
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const a = rgb(hex || "#000000");
    let best = PAINTS[0], bd = Infinity;
    PAINTS.forEach((p) => { const b = rgb(p[1]); const d = a.reduce((t, v, i) => t + (v - b[i]) ** 2, 0); if (d < bd) { bd = d; best = p; } });
    return best[2];
  }
  const setViewerPaint = () => window.VIEWER3D.setPaint(S.paint, paintFinish(S.paint));

  function tintOpacity(vlt) {
    if (vlt == null) return 0.06;
    return Math.min(0.94, 1 - Math.pow(vlt / 100, 0.62));
  }

  const $ = (id) => document.getElementById(id);

  // innerHTML rebuilds destroy keyboard focus; call before the rebuild, invoke
  // the returned fn after wiring to land focus on the now-active button
  function keepFocus(el) {
    const had = el && el.contains(document.activeElement);
    return () => {
      if (!had) return;
      const t = el.querySelector(".active") || el.querySelector("button");
      if (t) t.focus();
    };
  }

  // Renderer priority: 3D showroom → traced photos → vector art.
  let MODE_3D = true;
  let PHOTO_MODE, FLEET2D;
  function computeModes() {
    PHOTO_MODE = !MODE_3D && !!(window.PHOTO_CARS && window.PHOTO_CARS.length);
    FLEET2D = PHOTO_MODE ? window.PHOTO_CARS : window.VEHICLES;
  }
  computeModes();

  function abandon3D() {
    if (!MODE_3D) return;
    MODE_3D = false;
    $("stage").classList.remove("cine"); // reveal never played; chrome must show
    computeModes();
    // photo-mode building scenes don't need WebGL — only kick back to
    // vehicles if the current space would have required the 3D diorama
    if (S.space !== "vehicles" && !(BSCENES[S.space] && (BSCENES[S.space].tiers || BSCENES[S.space].stills || BSCENES[S.space].photo))) enterSpace("vehicles");
    S.vehicle = FLEET2D[0].id;
    renderStageTools();
    renderVehicle();
    renderZoneBar();
    renderShades();
    renderMode(); // the PPF simulator needs the 3D car
  }
  document.addEventListener("viewer3d-unavailable", (e) => {
    if (e.detail && e.detail.building) return; // diorama failed; the car showroom is fine
    abandon3D();
  });
  setTimeout(() => { if (MODE_3D && !window.VIEWER3D) abandon3D(); }, 8000);

  // ---------- stage / vehicle ----------
  function fleet3D() {
    return (window.VIEWER3D && window.VIEWER3D.fleet) || [];
  }

  // ---------- hidden car ----------
  // Typing the code swaps the selected vehicle slot for the hidden car, with
  // the showroom reveal replayed on it; typing it again on that slot brings
  // the slot's own car back. The other tabs keep their cars.
  const HIDDEN = { code: "supra", id: "supra" };
  let hiddenSlot = null;     // fleet id whose slot holds the hidden car
  let hiddenReveal = false;  // the next car to arrive plays the reveal
  function hiddenCar() {
    return (window.VIEWER3D && window.VIEWER3D.hiddenCars && window.VIEWER3D.hiddenCars[HIDDEN.id]) || null;
  }
  // what the 3D stage should be showing for the selected tab
  function stagedCar() { return hiddenSlot && hiddenSlot === S.vehicle ? HIDDEN.id : S.vehicle; }

  function toggleHiddenCar() {
    const v3 = window.VIEWER3D;
    if (!MODE_3D || S.space !== "vehicles" || !v3 || !v3.carReady || !hiddenCar() || qs.get("car")) return;
    if (hiddenSlot === S.vehicle) {
      hiddenSlot = null;
      v3.loadCar(S.vehicle);
      renderStageTools();
      return;
    }
    hiddenSlot = S.vehicle;
    const calm = qs.get("noreveal") || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (!calm && v3.armReveal) {
      hiddenReveal = true;
      v3.armReveal({ hideCar: true }); // lights out the moment the code lands
      $("stage").classList.add("cine");
    }
    v3.loadCar(HIDDEN.id);
    renderStageTools();
  }

  let typedCode = "";
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !e.key || e.key.length !== 1) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ""))) return;
    typedCode = (typedCode + e.key.toLowerCase()).slice(-HIDDEN.code.length);
    if (typedCode === HIDDEN.code) { typedCode = ""; toggleHiddenCar(); }
  });

  // the hidden car's file didn't load: put the slot (and the lights) back
  document.addEventListener("viewer3d-car-failed", () => {
    hiddenSlot = null;
    hiddenReveal = false;
    if (window.VIEWER3D && window.VIEWER3D.disarmReveal) window.VIEWER3D.disarmReveal();
    $("stage").classList.remove("cine");
    renderStageTools();
  });

  // ---------- architectural (building) stage ----------
  function bSel() { return S.b[S.space]; }
  function bSeries() { return BCAT.products[bSel().series]; }

  function bShade() {
    const sel = bSel().shade;
    return sel && sel.seriesIdx === bSel().series ? sel : null;
  }

  function bFilm() {
    const sel = bShade();
    return sel ? { vlt: sel.vlt, refl: sel.refl || 0, tone: sel.tone || null } : null;
  }

  function renderBuilding() {
    const scene = BSCENES[S.space];
    const flat = scene.tiers || scene.stills || scene.photo;  // rendered tiers preferred
    if (flat) {
      // flat mode: a rendered interior (bright/filmed/mask trio) or a traced
      // photo — no 3D boot, instant, works everywhere. Film blends the room
      // light and tints the glass view.
      $("stage").innerHTML = `<div class="badge-vlt" id="vltBadge"></div>
        <div id="photoviz"></div>
        <div class="stage-hint" id="stageHint">Pick a film to see the glare cut and the room calm</div>
        <div class="photo-credit">${flat.credit || ""}</div>`;
      window.PHOTOVIZ.mount(document.getElementById("photoviz"));
      const cfg = scene.tiers ? { tiers: scene.tiers, credit: flat.credit }
        : scene.stills ? { stills: scene.stills, credit: flat.credit } : scene.photo;
      window.PHOTOVIZ.load(cfg).then(() => window.PHOTOVIZ.setFilm(bFilm()));
      renderBadge();
      return;
    }
    $("stage").innerHTML = `<div class="badge-vlt" id="vltBadge"></div>
      <div id="viewer3d"></div>
      <div class="stage-hint" id="stageHint">${(bSel().view || "exterior") === "interior"
        ? "Interior view — pick a film to see the difference"
        : "Isometric view — switch to Interior to look out through the glass"}</div>
      <div class="photo-credit" id="modelCredit"></div>`;
    const boot = () => {
      if (S.space === "vehicles") return; // user already left the space
      const el = document.getElementById("viewer3d");
      if (!el || !window.VIEWER3D) return;
      window.VIEWER3D.mount(el);
      window.VIEWER3D.setBuildingView(bSel().view || "exterior");
      window.VIEWER3D.loadBuilding({ urls: [scene.glb], credit: scene.credit, isoDir: scene.isoDir });
      window.VIEWER3D.setBuildingFilm(bFilm());
    };
    const start = () => {
      if (window.VIEWER3D) boot();
      else document.addEventListener("viewer3d-ready", boot, { once: true });
    };
    // brand opener playing (?space= deep-link lands here at boot): hold the
    // GPU-heavy viewer boot until it dismisses, same as the vehicle path
    if (window.__INTRO_DONE) window.__INTRO_DONE.then(start);
    else start();
    renderBadge();
  }

  function updateBuildingFilm() {
    const scene = BSCENES[S.space];
    if (scene && (scene.tiers || scene.stills || scene.photo) && window.PHOTOVIZ && window.PHOTOVIZ.active) {
      window.PHOTOVIZ.setFilm(S.comparing ? null : bFilm());
    } else if (window.VIEWER3D) {
      window.VIEWER3D.setBuildingFilm(S.comparing ? null : bFilm());
    }
    renderBadge();
    renderBSavings();
  }

  function renderVehicle() {
    if (S.space !== "vehicles") { renderBuilding(); return; }
    if (MODE_3D) {
      $("stage").innerHTML = `<div class="badge-vlt" id="vltBadge"></div>
        <div id="viewer3d"></div>
        <div class="stage-hint" id="stageHint">Drag to rotate · Click a window to select it</div>
        <div class="photo-credit" id="modelCredit"></div>`;
      const boot = () => {
        if (!MODE_3D) return; // abandon3D may have fired while the module loaded
        if (S.space !== "vehicles") return; // ?space= deep-link or user switched
                                            // to a building while we were queued
        const el = document.getElementById("viewer3d");
        if (!el) return;
        if (S.env) window.VIEWER3D.setEnvironment(S.env); // before mount: the first frame is already the right studio
        window.VIEWER3D.mount(el);
        if (wantReveal && !bootedOnce && window.VIEWER3D.armReveal) {
          window.VIEWER3D.armReveal();
          $("stage").classList.add("cine"); // stage chrome sits out the cinematic
        }
        if (window.VIEWER3D.isBuilding) {
          // a building space replaced the car in the scene — reload the car
          window.VIEWER3D.loadCar(stagedCar());
        } else if (window.VIEWER3D.credit) {
          // car still loaded: no car-loaded event will fire — re-run its
          // listener so credit/tabs re-render
          document.dispatchEvent(new Event("viewer3d-car-loaded"));
        }
        setViewerPaint();
        wireStagePicking();
        applyTint();
      };
      const bootWhenReady = () => {
        if (window.VIEWER3D) boot();
        else document.addEventListener("viewer3d-ready", boot, { once: true });
      };
      const wantReveal = !!(BRAND.intro) && !qs.get("noreveal") &&
        !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      if (window.__INTRO_DONE) {
        // brand opener playing: hold the GPU-heavy viewer boot (context, PMREM,
        // shader compiles) until it dismisses; meanwhile warm the model bytes —
        // a plain fetch costs network only and makes the real load near-instant
        const warm = () => {
          if (S.space !== "vehicles") return; // Hüper/Edge open on buildings: don't fetch a car nobody sees
          const f = window.VIEWER3D && window.VIEWER3D.fleet && window.VIEWER3D.fleet[0];
          if (f && f.urls) fetch(f.urls[0]).catch(() => {});
        };
        if (window.VIEWER3D) warm();
        else document.addEventListener("viewer3d-ready", warm, { once: true });
        window.__INTRO_DONE.then(bootWhenReady);
      } else {
        bootWhenReady();
      }
      return;
    }
    const v = FLEET2D.find((x) => x.id === S.vehicle) || FLEET2D[0];
    S.vehicle = v.id;
    if (PHOTO_MODE) {
      const polys = v.zones.map((z) =>
        `<polygon class="tint" data-zone="${z.zone}" points="${z.points}" fill="#000105"
           style="mix-blend-mode:multiply" opacity="0"/>`).join("");
      const mask = `mask-image:url('${v.img}');-webkit-mask-image:url('${v.img}');` +
                   `mask-size:100% 100%;-webkit-mask-size:100% 100%;`;
      $("stage").innerHTML = `<div class="badge-vlt" id="vltBadge"></div>
        <div class="photo-stage">
          <div class="photo-frame">
            <img src="${v.img}" alt="${v.label} side profile">
            <svg viewBox="0 0 ${v.w} ${v.h}" preserveAspectRatio="none" style="${mask}">${polys}</svg>
          </div>
        </div>
        ${v.credit ? `<div class="photo-credit">${v.credit}</div>` : ""}`;
    } else {
      $("stage").innerHTML = `<div class="badge-vlt" id="vltBadge"></div>` + v.svg;
      $("stage").querySelector("svg").style.setProperty("--paint", S.paint);
    }
    applyTint();
  }

  let bootedOnce = false;

  // every car load (including fleet swaps) re-applies paint, tint, and credit;
  // also (re)renders the vehicle tabs — the fleet isn't known until the module loads
  document.addEventListener("viewer3d-car-loaded", () => {
    if (!MODE_3D || !window.VIEWER3D) return;
    if (!bootedOnce || hiddenReveal) {
      bootedOnce = true;
      hiddenReveal = false;
      if (window.VIEWER3D.playReveal)
        window.VIEWER3D.playReveal().then(() => $("stage").classList.remove("cine"));
      else $("stage").classList.remove("cine");
    }
    const fleet = fleet3D();
    if (fleet.length && !fleet.some((f) => f.id === S.vehicle)) S.vehicle = fleet[0].id;
    renderStageTools();
    renderSavings(); // body style follows the staged vehicle until manually chosen
    setViewerPaint();
    const cr = document.getElementById("modelCredit");
    if (cr) {
      const txt = window.VIEWER3D.credit || "";
      const url = window.VIEWER3D.creditUrl || "";
      cr.textContent = "";
      if (txt && url) {
        // linked credit per the source platform's attribution guidance
        const a = document.createElement("a");
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener license";
        a.textContent = txt;
        cr.appendChild(a);
      } else {
        cr.textContent = txt;
      }
      cr.style.display = txt ? "" : "none";
    }
    applyTint();
    applyPPFView(true);
  });

  // click (not drag) on the canvas selects the glass zone under the pointer
  function wireStagePicking() {
    const el = document.getElementById("viewer3d");
    if (!el) return;
    let downAt = null;
    el.addEventListener("pointerdown", (e) => { downAt = [e.clientX, e.clientY]; });
    el.addEventListener("pointercancel", () => { downAt = null; });
    el.addEventListener("pointerup", (e) => {
      if (!downAt) return;
      const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]);
      downAt = null;
      if (moved > 10 || !window.VIEWER3D || !window.VIEWER3D.carReady) return;
      if (ppfOn()) return; // window picking belongs to tint mode
      const zone = window.VIEWER3D.pickZone(e.clientX, e.clientY);
      if (!zone) return;
      S.zoneMode = zone;
      window.VIEWER3D.flashZone(zone);
      renderZoneBar();
      renderShades();
      renderSpecs();
    });
  }

  function applyTint() {
    if (S.space !== "vehicles") { updateBuildingFilm(); return; }
    if (MODE_3D) {
      if (window.VIEWER3D && window.VIEWER3D.carReady) {
        const v = {};
        ZONES.forEach((z) => {
          const sel = S.shades[z];
          v[z] = S.comparing ? null : sel ? sel.vlt : null;
        });
        window.VIEWER3D.setTint(v);
      }
    } else {
      const svg = $("stage") && $("stage").querySelector("svg");
      if (svg) {
        svg.querySelectorAll(".tint").forEach((p) => {
          // 2D fallbacks only model front/rear side glass
          const zone = p.dataset.zone === "rear" ? "rear" : "front";
          const sel = S.shades[zone];
          const vlt = S.comparing ? null : sel ? sel.vlt : null;
          const o = PHOTO_MODE && vlt == null ? 0 : tintOpacity(vlt);
          p.setAttribute("opacity", o.toFixed(3));
        });
      }
    }
    renderBadge();
    renderLaw();
    renderZoneBar();
  }

  function renderBadge() {
    const el = $("vltBadge");
    if (!el) return;
    if (S.space !== "vehicles") {
      if (S.comparing) { el.textContent = "Bare glass (comparing)"; return; }
      const sel = bShade();
      el.textContent = sel
        ? `${bSeries().name} · ${sel.name || (sel.sku ?? sel.vlt) + "%"}`
        : "Bare glass — pick a film";
      return;
    }
    if (ppfOn()) {
      const label = `${ppfFilm().name} · ${PPF_COVER[S.ppf.coverage].name}`;
      el.textContent = S.comparing ? "Bare paint (comparing)" : label;
      return;
    }
    if (S.comparing) { el.textContent = "Factory glass (comparing)"; return; }
    const abbr = { windshield: "WS", front: "F", rear: "R", back: "B" };
    const parts = ZONES.filter((z) => S.shades[z])
      .map((z) => `${abbr[z]} ${S.shades[z].sku ?? S.shades[z].vlt}%`);
    el.textContent = parts.length ? parts.join(" · ") : "Factory glass — pick a shade";
  }

  // ---------- paint protection film (PPF simulator) ----------
  // A second mode beside window tint: pick a film and a coverage package and
  // the 3D car shows exactly what is covered — clear films as a light wash
  // with a crisp film-edge line, matte and color films as the finish itself.
  const PPF_COVER = {
    partial: { name: "Partial Front", desc: "Front bumper, the leading edge of the hood and fenders, and the mirror caps." },
    front: { name: "Full Front", desc: "The entire hood and fenders, front bumper and mirror caps." },
    track: { name: "Track Pack", desc: "Full front plus the rocker panels and lower doors, where the tires throw debris." },
    vehicle: { name: "Full Vehicle", desc: "Every painted panel, nose to tail." },
    accents: { name: "Hood, Roof & Mirrors", desc: "Accent panels in the film's own finish." },
  };
  const PPF_COLOR = ["blak", "matteblak", "gunmetal", "carbon"];
  function ppfOn() { return S.mode === "ppf" && S.space === "vehicles" && MODE_3D && !!BRAND.ppf; }
  function ppfFilm() { return BRAND.ppf.films[S.ppf.film] || BRAND.ppf.films[0]; }
  function ppfCoverList() { return PPF_COLOR.includes(ppfFilm().finish) ? ["accents", "vehicle"] : ["partial", "front", "track", "vehicle"]; }

  // clear films are invisible once installed, so the car shows its real look and
  // the hold button highlights what is covered; colour films hold to bare paint
  function ppfIsColor() { return PPF_COLOR.includes(ppfFilm().finish); }
  function applyPPFView(quiet) {
    if (!MODE_3D || !window.VIEWER3D || !window.VIEWER3D.setPPF || !window.VIEWER3D.carReady) return;
    const on = ppfOn() && !S.comparing;
    window.VIEWER3D.setPPF(on ? { coverage: S.ppf.coverage, finish: ppfFilm().finish, accent: BRAND.ppf.accent,
      highlight: !ppfIsColor() } : null, quiet);
  }
  function renderHold() {
    const hold = $("holdCompare");
    if (!hold || S.space !== "vehicles") return;
    const ppf = ppfOn();
    const txt = ppf ? "Hold: bare paint" : "Hold: factory glass";
    hold.innerHTML = '<svg class="hold-ico" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.25"/><path d="M10 2.75a7.25 7.25 0 0 1 0 14.5z"/></svg>' +
      `<span class="hold-txt">${txt}</span><span class="hold-short">Before</span>`;
    // name from content: "Hold: factory glass" in the panel, "… Before" on the car,
    // so voice control's "tap Before" finds it (.hold-short is display:none off the car)
    hold.title = ppf ? "Press and hold to see the car without film" : "Press and hold to see factory glass";
    hold.removeAttribute("aria-label");
  }

  function renderPPF() {
    if (!BRAND.ppf) return;
    const film = ppfFilm();
    const list = ppfCoverList();
    if (!list.includes(S.ppf.coverage)) S.ppf.coverage = list.includes("front") ? "front" : "vehicle";
    const tabs = $("ppfTabs");
    const refocus = keepFocus(tabs);
    tabs.innerHTML = BRAND.ppf.films.map((f, i) =>
      `<button class="series-tab ${i === S.ppf.film ? "active" : ""}" aria-pressed="${i === S.ppf.film}" data-i="${i}">${f.name}</button>`).join("");
    tabs.querySelectorAll("button").forEach((b) =>
      b.addEventListener("click", () => {
        S.ppf.film = +b.dataset.i;
        renderPPF();
        applyPPFView();
        renderBadge();
        track("viz_ppf", ppfFilm().name + " | " + S.ppf.coverage);
      }));
    refocus();
    $("ppfDesc").textContent = film.tagline || "";
    $("ppfKind").textContent = film.kind || "";
    $("ppfKind").style.display = film.kind ? "inline-block" : "none";
    const cov = $("ppfCover");
    const refocusC = keepFocus(cov);
    cov.innerHTML = list.map((id) =>
      `<button type="button" class="${id === S.ppf.coverage ? "active" : ""}" aria-pressed="${id === S.ppf.coverage}" data-c="${id}">` +
      `<b>${PPF_COVER[id].name}</b><span>${PPF_COVER[id].desc}</span></button>`).join("");
    cov.querySelectorAll("button").forEach((b) =>
      b.addEventListener("click", () => {
        S.ppf.coverage = b.dataset.c;
        renderPPF();
        applyPPFView();
        renderBadge();
        track("viz_ppf", ppfFilm().name + " | " + S.ppf.coverage);
      }));
    refocusC();
    // a black film on black paint shows nothing — say so rather than look broken
    const pc = parseInt((S.paint || "#000").slice(1), 16);
    const lum = (0.299 * (pc >> 16 & 255) + 0.587 * (pc >> 8 & 255) + 0.114 * (pc & 255)) / 255;
    const lowContrast = ["blak", "matteblak", "carbon"].includes(film.finish) && lum < 0.2;
    $("ppfCoverNote").textContent = PPF_COLOR.includes(film.finish)
      ? "Color films change the look of every panel they cover." + (lowContrast ? " Pick a lighter paint color to see the contrast." : "")
      : film.finish === "matte"
        ? "Clear matte film turns the covered paint satin — same color, no shine. The highlight shows where it goes."
        : "Clear film is invisible once installed — the highlight shows exactly what it covers. " +
          (hudOn ? "Hold “Before” on the car to compare." : "Hold “Bare paint” to compare.");
    $("ppfSpecs").innerHTML = (film.specs || []).map(([v, l]) => specCell(v, l, "", ppfTipKey(v, l))).join("");
    $("ppfNote").textContent = film.note || "";
    renderHold();
  }

  // the Tint | Paint Protection switch (hidden where there is nothing to switch to)
  function renderMode() {
    const sw = $("modeSwitch");
    if (!sw) return;
    const can = !!BRAND.ppf && MODE_3D && S.space === "vehicles";
    sw.hidden = !can;
    const ppf = ppfOn();
    document.body.classList.toggle("mode-ppf", ppf);
    sw.querySelectorAll("button").forEach((b) => {
      const on = (b.dataset.m === "ppf") === ppf;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on);
    });
    const hint = $("stageHint");
    if (hint && S.space === "vehicles" && MODE_3D) hint.textContent = ppf ? "Drag to rotate" : "Drag to rotate · Click a window to select it";
    renderHold();
    if (hudOn) requestAnimationFrame(hudDecor); // the dock changes height with the mode
  }
  function setMode(m) {
    if (m === S.mode) return;
    S.mode = m;
    track("viz_mode", m);
    renderMode();
    renderPPF();
    applyPPFView();
    renderBadge();
  }
  if ($("modeSwitch")) $("modeSwitch").querySelectorAll("button").forEach((b) =>
    b.addEventListener("click", () => setMode(b.dataset.m)));

  // ---------- space switcher ----------
  function enterSpace(space) {
    if (S.space === space) return;
    S.space = space;
    track("viz_space", space);
    syncHud(); // controls back home (or onto the render) before this space edits their cards
    const auto = space === "vehicles";
    // cards that only make sense for vehicles
    // the shade chips live in the same card as the zone bar — hide only the
    // vehicle-specific rows, never the card (or buildings lose the film picker)
    const zoneCard = $("zoneBar") && $("zoneBar").closest(".card");
    if ($("zoneBar")) $("zoneBar").style.display = auto ? "" : "none";
    if ($("zoneNote")) $("zoneNote").style.display = auto ? "" : "none";
    if (zoneCard) {
      const h2 = zoneCard.querySelector("h2");
      if (h2) h2.textContent = auto ? "Windows & Shade" : "Film Shade";
    }
    const lawCard = $("lawSelect") && $("lawSelect").closest(".card");
    if (lawCard) lawCard.style.display = auto ? "" : "none";
    if ($("savingsCard")) $("savingsCard").style.display = auto && BRAND.savings ? "" : "none";
    if ($("bsCard")) $("bsCard").style.display = !auto && BCAT ? "" : "none";
    syncBsInputs();
    const sub = $("heroSub");
    if (sub) sub.textContent = auto ? (BRAND.hero.sub || "") : (BCAT.heroSub || BRAND.hero.sub || "");
    const pt = $("pageTitle");
    if (pt && BRAND.pageTitle) pt.textContent = auto ? BRAND.pageTitle : "Architectural Film Viewer";
    $("disclaimer").textContent = auto ? VEHICLE_DISCLAIMER : BUILDING_DISCLAIMER;
    renderStageTools();
    renderVehicle();
    renderSeries();
    renderShades();
    renderSpecs();
    renderMode();
  }

  function renderSpaceTabs() {
    let el = $("spaceTabs");
    const photoSpaces = Object.values(BSCENES).some((s) => s.tiers || s.stills || s.photo);
    if (!BCAT || (!MODE_3D && !photoSpaces)) { if (el) el.parentElement.style.display = "none"; return; }
    if (!el) {
      const group = document.createElement("div");
      group.className = "group";
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", "Space");
      group.innerHTML = `<span class="group-label" aria-hidden="true">Space</span><span id="spaceTabs" class="group"></span>`;
      const tools = document.querySelector(".stage-tools");
      tools.insertBefore(group, tools.firstChild);
      el = $("spaceTabs");
    }
    const spaces = [["vehicles", "Vehicles"], ["residential", "Residential"], ["commercial", "Commercial"]];
    const refocus = keepFocus(el);
    el.innerHTML = spaces.map(([id, label]) =>
      `<button class="veh-btn ${S.space === id ? "active" : ""}" aria-pressed="${S.space === id}" data-s="${id}">${label}</button>`).join("");
    el.querySelectorAll("button").forEach((b) =>
      b.addEventListener("click", () => enterSpace(b.dataset.s)));
    refocus();
  }

  function renderViewTabs(show) {
    let el = $("viewTabs");
    // photo mode has a single fixed view — no Exterior/Interior toggle
    if (show && S.space !== "vehicles" && BSCENES[S.space] && (BSCENES[S.space].tiers || BSCENES[S.space].stills || BSCENES[S.space].photo)) show = false;
    if (!show) { if (el) el.parentElement.style.display = "none"; return; }
    if (!el) {
      const group = document.createElement("div");
      group.className = "group";
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", "View");
      group.innerHTML = `<span class="group-label" aria-hidden="true">View</span><span id="viewTabs" class="group"></span>`;
      const spaceGroup = $("spaceTabs").parentElement;
      spaceGroup.parentElement.insertBefore(group, spaceGroup.nextSibling);
      el = $("viewTabs");
    }
    el.parentElement.style.display = "";
    const cur = bSel().view || "exterior";
    const refocus = keepFocus(el);
    el.innerHTML = [["exterior", "Exterior"], ["interior", "Interior"]].map(([id, label]) =>
      `<button class="veh-btn ${cur === id ? "active" : ""}" aria-pressed="${cur === id}" data-view="${id}">${label}</button>`).join("");
    el.querySelectorAll("button").forEach((b) =>
      b.addEventListener("click", () => {
        bSel().view = b.dataset.view;
        if (window.VIEWER3D) window.VIEWER3D.setBuildingView(b.dataset.view);
        const hint = $("stageHint");
        if (hint) hint.textContent = b.dataset.view === "interior"
          ? "Interior view — pick a film to see the difference"
          : "Isometric view — switch to Interior to look out through the glass";
        renderViewTabs(true);
      }));
    refocus();
  }

  // ---------- stage tools ----------
  function renderStageTools() {
    renderSpaceTabs();
    // controls first go where this space wants them (on the render, or home in
    // the tool rows) — the show/hide below must act on their final parents, or
    // a control moved home afterwards reappears in a space that hid it
    syncHud();
    const building = S.space !== "vehicles";
    $("vehTabs").parentElement.style.display = building ? "none" : "";
    $("paints").parentElement.style.display = building ? "none" : "";
    if ($("envTabs")) $("envTabs").parentElement.style.display = building ? "none" : "";
    $("holdCompare").style.display = ""; // hold-to-compare works in every space
    renderViewTabs(building);
    if (building) return;
    const fleet = MODE_3D ? fleet3D() : FLEET2D;
    const tabs = $("vehTabs");
    const carOverride = !!qs.get("car"); // ?car= lab/proc previews aren't part of the fleet
    if (MODE_3D && (fleet.length < 2 || carOverride)) {
      tabs.parentElement.style.display = "none";
    } else {
      tabs.parentElement.style.display = "";
      const refocusVeh = keepFocus(tabs);
      tabs.innerHTML = fleet.map((v) =>
        `<button class="veh-btn ${v.id === S.vehicle ? "active" : ""}" aria-pressed="${v.id === S.vehicle}" data-v="${v.id}">${v.id === hiddenSlot && hiddenCar() ? hiddenCar().label : v.label}</button>`).join("");
      tabs.querySelectorAll("button").forEach((b) =>
        b.addEventListener("click", () => {
          if (b.dataset.v === S.vehicle) return; // already showing this vehicle
          S.vehicle = b.dataset.v;
          if (MODE_3D) { window.VIEWER3D.loadCar(stagedCar()); renderStageTools(); }
          else { renderStageTools(); renderVehicle(); }
        }));
      refocusVeh();
    }

    $("paints").parentElement.style.display = PHOTO_MODE ? "none" : "";
    $("paints").innerHTML = PAINTS.map(([n, c]) =>
      `<button type="button" class="swatch ${c === S.paint ? "active" : ""}" aria-pressed="${c === S.paint}" title="${n}" aria-label="Paint: ${n}" data-c="${c}" style="background:${c}"></button>`).join("");
    $("paints").querySelectorAll(".swatch").forEach((s) =>
      s.addEventListener("click", () => {
        S.paint = s.dataset.c;
        renderStageTools();
        if (ppfOn()) renderPPF();
        if (MODE_3D) { if (window.VIEWER3D) setViewerPaint(); }
        else if (!PHOTO_MODE) $("stage").querySelector("svg").style.setProperty("--paint", S.paint);
      }));

    // studio environment picker (3D car mode only)
    const envGroup = $("envTabs").parentElement;
    const envs = (MODE_3D && window.VIEWER3D && window.VIEWER3D.environments) || [];
    if (PHOTO_MODE || !envs.length) { envGroup.style.display = "none"; }
    else {
      envGroup.style.display = "";
      const cur = S.env || (window.VIEWER3D && window.VIEWER3D.environment); // the user's pick is the truth; the viewer swaps after a fade
      const refocusEnv = keepFocus($("envTabs"));
      $("envTabs").innerHTML = envs.map((e) =>
        `<button class="veh-btn env-btn ${e.id === cur ? "active" : ""}" aria-pressed="${e.id === cur}" data-e="${e.id}">` +
        `<span class="env-dot" style="background:${e.swatch || "#ccc"}"></span>${e.name}</button>`).join("");
      $("envTabs").querySelectorAll("button").forEach((b) =>
        b.addEventListener("click", () => {
          S.env = b.dataset.e;
          if (window.VIEWER3D) window.VIEWER3D.setEnvironment(S.env);
          renderStageTools();
        }));
      refocusEnv();
      if (!document.documentElement.dataset.envWarm) { // fetch the other backgrounds only once someone heads for the picker
        document.documentElement.dataset.envWarm = "1";
        const warmEnv = () => { if (window.VIEWER3D && window.VIEWER3D.preloadEnvironments) window.VIEWER3D.preloadEnvironments(); };
        document.addEventListener("pointerover", (e) => { if (e.target.closest && e.target.closest("#envTabs, .hud-studio")) warmEnv(); });
        document.addEventListener("focusin", (e) => { if (e.target.closest && e.target.closest("#envTabs, .hud-studio")) warmEnv(); });
      }
    }
    if (hudOn) hudDecor();
  }

  const hold = $("holdCompare");
  const setCompare = (on) => { S.comparing = on; applyTint(); applyPPFView(true); };
  ["mousedown", "touchstart"].forEach((e) => hold.addEventListener(e, (ev) => { ev.preventDefault(); setCompare(true); }));
  ["mouseup", "mouseleave", "touchend", "touchcancel", "blur"].forEach((e) => hold.addEventListener(e, () => setCompare(false)));
  hold.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); setCompare(true); } });
  hold.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") setCompare(false); });

  // ---------- products ----------
  function series() { return BRAND.products[S.series]; }
  function curSeries() { return S.space === "vehicles" ? series() : bSeries(); }

  function renderSeries() {
    const building = S.space !== "vehicles";
    const products = building ? BCAT.products : BRAND.products;
    const active = building ? bSel().series : S.series;
    const refocus = keepFocus($("seriesTabs"));
    $("seriesTabs").innerHTML = products.map((p, i) =>
      `<button class="series-tab ${i === active ? "active" : ""}" aria-pressed="${i === active}" data-i="${i}">${p.name}</button>`).join("");
    $("seriesTabs").querySelectorAll("button").forEach((b) =>
      b.addEventListener("click", () => {
        if (building) bSel().series = +b.dataset.i;
        else S.series = +b.dataset.i;
        renderSeries(); renderShades(); renderSpecs();
        if (building) updateBuildingFilm(); // stale-series shade no longer applies
      }));
    refocus();
    $("seriesDesc").textContent = curSeries().tagline || "";
    $("seriesTech").textContent = curSeries().tech || "";
    $("seriesTech").style.display = curSeries().tech ? "inline-block" : "none";
  }

  function activeZones() {
    return S.zoneMode === "all" ? ["front", "rear", "back"] : [S.zoneMode];
  }

  function activeShadeVlt() {
    const zone = S.zoneMode === "all" ? "front" : S.zoneMode;
    const sel = S.shades[zone];
    return sel && sel.seriesIdx === S.series ? sel.vlt : null;
  }

  function renderShades() {
    if (S.space !== "vehicles") return renderBuildingShades();
    const cur = activeShadeVlt();
    const anySet = activeZones().some((z) => S.shades[z]);
    const refocus = keepFocus($("shadeChips"));
    $("shadeChips").innerHTML =
      `<button class="shade-chip factory ${!anySet ? "active" : ""}" aria-pressed="${!anySet}" data-factory="1">
        <div class="dot" style="--dot:hsl(205,15%,88%)"></div>
        <div class="pct">—</div><div class="sub">Factory</div>
      </button>` +
      series().shades.map((s) => {
        const l = Math.round(14 + s.vlt * 0.72);
        return `<button class="shade-chip ${s.vlt === cur ? "active" : ""}" aria-pressed="${s.vlt === cur}" data-vlt="${s.vlt}" data-sku="${s.sku ?? s.vlt}">
          <div class="dot" style="--dot:hsl(208,10%,${l}%)"></div>
          <div class="pct">${s.sku ?? s.vlt}%</div><div class="sub">Shade</div>
        </button>`;
      }).join("");
    $("shadeChips").querySelectorAll(".shade-chip").forEach((b) =>
      b.addEventListener("click", () => {
        if (b.dataset.factory) {
          activeZones().forEach((z) => { S.shades[z] = null; });
        } else {
          const sel = { vlt: +b.dataset.vlt, sku: +b.dataset.sku, seriesIdx: S.series };
          activeZones().forEach((z) => { S.shades[z] = { ...sel }; });
          track("viz_shade", `vehicles: ${series().name} ${sel.sku}`, S.usState);
        }
        renderShades(); renderSpecs(); applyTint();
      }));
    refocus();
    fitShadeRow();
  }
  // on the render / in the phone sheet the chips sit in a grid: a single row
  // when they fit the room, otherwise two even rows (Hüper Ceramic has 11)
  function fitShadeRow() {
    const el = $("shadeChips");
    if (!el) return;
    const n = el.children.length;
    if (!hudOn || !n) { el.style.removeProperty("--cols"); return; }
    const frameW = $("stageFrame").clientWidth;
    const room = hudMode === "full" ? frameW - 150 - 26 : el.parentElement.clientWidth || frameW - 20;
    const min = hudMode === "full" ? 46 : 34, gap = 4;
    el.style.setProperty("--cols", n * min + (n - 1) * gap <= room ? n : Math.ceil(n / 2));
  }

  function renderBuildingShades() {
    const b = bSel();
    const cur = bShade();
    const refocus = keepFocus($("shadeChips"));
    $("shadeChips").innerHTML =
      `<button class="shade-chip factory ${!cur ? "active" : ""}" aria-pressed="${!cur}" data-factory="1">
        <div class="dot" style="--dot:hsl(205,15%,88%)"></div>
        <div class="pct">—</div><div class="sub">Bare</div>
      </button>` +
      bSeries().shades.map((s, i) => {
        const l = Math.round(14 + s.vlt * 0.72);
        return `<button class="shade-chip ${cur && cur.vlt === s.vlt && cur.sku === s.sku ? "active" : ""}" aria-pressed="${!!(cur && cur.vlt === s.vlt && cur.sku === s.sku)}" data-i="${i}">
          <div class="dot" style="--dot:hsl(${s.tone === "warm" ? "28,30%" : "208,10%"},${l}%)"></div>
          <div class="pct">${s.sku}%</div><div class="sub">${s.name ? "Film" : "Shade"}</div>
        </button>`;
      }).join("");
    $("shadeChips").querySelectorAll(".shade-chip").forEach((btn) =>
      btn.addEventListener("click", () => {
        b.shade = btn.dataset.factory ? null : { ...bSeries().shades[+btn.dataset.i], seriesIdx: b.series };
        if (b.shade) track("viz_shade", `${S.space}: ${bSeries().name} ${b.shade.sku}`, S.bs && S.bs.usState);
        renderBuildingShades(); renderSpecs(); updateBuildingFilm();
      }));
    refocus();
  }

  function shadeMini(sel) {
    if (!sel) return "—";
    return `${sel.sku ?? sel.vlt}%`;
  }

  function renderZoneBar() {
    const el = $("zoneBar");
    if (!el) return;
    // 2D fallback art only models side glass — offer only the zones that do something
    const zoneIds = MODE_3D ? ZONES : ["front", "rear"];
    if (!MODE_3D && !zoneIds.includes(S.zoneMode) && S.zoneMode !== "all") S.zoneMode = "all";
    const zones = [["all", "All windows"], ...zoneIds.map((z) => [z, ZONE_LABELS[z]])];
    const refocus = keepFocus(el);
    el.innerHTML = zones.map(([z, label]) => {
      const mini = z === "all"
        ? ""
        : `<span class="zone-mini">${shadeMini(S.shades[z])}</span>`;
      return `<button class="zone-tab ${S.zoneMode === z ? "active" : ""}" aria-pressed="${S.zoneMode === z}" data-z="${z}">
        <span class="zl-long">${label}</span><span class="zl-short" aria-hidden="true">${ZONE_SHORT[z] || label}</span>${mini}</button>`;
    }).join("");
    el.querySelectorAll("button").forEach((b) =>
      b.addEventListener("click", () => {
        S.zoneMode = b.dataset.z;
        if (MODE_3D && window.VIEWER3D && b.dataset.z !== "all") window.VIEWER3D.flashZone(b.dataset.z);
        renderZoneBar(); renderShades(); renderSpecs();
      }));
    refocus();
    const note = $("zoneNote");
    if (note) {
      note.textContent = S.zoneMode === "all"
        ? "Applies to front sides, rear sides and back window. Select the windshield separately — most windshield films are near-clear."
        : S.zoneMode === "windshield"
          ? "Windshield film is typically a near-clear heat-rejection layer (70%+ VLT). Darker shades are restricted in most states."
          : `Applying to the ${ZONE_LABELS[S.zoneMode].toLowerCase()} only. Tip: click any window on the car to select it.`;
    }
  }

  // ---------- spec tiles ----------
  // Big number, a meter for percentages, plain-language label + the trade
  // abbreviation, and an info tip (hover, keyboard focus or tap) saying what
  // the number means.
  const SPEC_TIPS = {
    vlt: "Visible light transmission — how much daylight passes through the film. Lower means darker and more private: 5% is limo-dark, 70% is nearly clear.",
    tser: "Total solar energy rejected — the share of the sun's energy (visible light, infrared and UV together) the film keeps out. The best single measure of how much cooler it stays inside.",
    irr: "Infrared rejection — how much of the sun's infrared, the heat you feel on your skin, the film blocks. It is measured on the infrared band only, so it runs higher than TSER.",
    uv: "Ultraviolet rejection — UV fades upholstery and dashboards and damages skin. Quality films block 99% or more.",
    glare: "Glare reduction — how much the film cuts the glare of bright sun and reflections compared with bare glass.",
    thickness: "Film thickness in mils (thousandths of an inch). A thicker film absorbs more of a rock chip's impact.",
    gloss: "Gloss, in gloss units (GU) — the higher the number, the shinier and clearer the finish looks over the paint.",
    heal: "Light swirls and fine scratches in the top coat disappear on their own with warmth from the sun or warm water.",
    hydro: "Water beads up and rolls off, taking dirt with it, so the film stays cleaner between washes.",
    finish: "How the covered paint looks once the film is on.",
    edge: "The film's edges are finished so they disappear into the paint.",
    warranty: "Warranty coverage for the film when installed and registered by an authorized dealer.",
  };
  function ppfTipKey(v, l) {
    const t = (v + " " + l).toLowerCase();
    if (/self-?heal/.test(t)) return "heal";
    if (/hydrophobic/.test(t)) return "hydro";
    if (/warranty/.test(t)) return "warranty";
    if (/thickness|\bmil\b/.test(t)) return "thickness";
    if (/\bgu\b|^gloss$/.test(l.toLowerCase()) || /\bgu\b/.test(t)) return "gloss";
    if (/edge/.test(t)) return "edge";
    if (/finish/.test(t)) return "finish";
    return null;
  }
  function specCell(val, label, abbr, tipKey) {
    const m = /^(-?\d+(?:\.\d+)?)%$/.exec(String(val).trim());
    const num = m ? +m[1] : null;
    const valHTML = m ? `${m[1]}<span class="u">%</span>` : String(val);
    const tip = tipKey && SPEC_TIPS[tipKey];
    return `<div class="spec${tip ? " has-tip" : ""}"${tip ? ` tabindex="0" data-tip="${tip.replace(/"/g, "&quot;")}"` : ""}>
      <div class="val${m ? "" : " txt"}">${valHTML}</div>
      ${num != null ? `<div class="meter" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, num))}%"></i></div>` : ""}
      <div class="lbl">${label}</div>
      ${abbr ? `<div class="abbr">${abbr}</div>` : ""}
      ${tip ? `<span class="i" aria-hidden="true">i</span><span class="sr">${tip}</span>` : ""}
    </div>`;
  }
  // one shared tip element, placed above the tile (below it near the top edge)
  (function wireSpecTips() {
    const tipEl = $("specTip");
    if (!tipEl) return;
    let cur = null;
    const show = (t) => {
      cur = t;
      tipEl.textContent = t.dataset.tip;
      tipEl.hidden = false;
      const r = t.getBoundingClientRect(), w = Math.min(280, window.innerWidth - 16);
      tipEl.style.width = w + "px";
      const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
      const h = tipEl.offsetHeight;
      const above = r.top - h - 10 >= 4;
      tipEl.style.left = left + "px";
      tipEl.style.top = (above ? r.top - h - 10 : r.bottom + 10) + "px";
      tipEl.style.setProperty("--ax", (r.left + r.width / 2 - left) + "px");
      tipEl.classList.toggle("below", !above);
    };
    const hide = (t) => { if (!t || t === cur) { tipEl.hidden = true; cur = null; } };
    document.addEventListener("pointerover", (e) => { const t = e.target.closest && e.target.closest(".spec.has-tip"); if (t && e.pointerType !== "touch") show(t); });
    document.addEventListener("pointerout", (e) => { const t = e.target.closest && e.target.closest(".spec.has-tip"); if (t && !t.contains(e.relatedTarget) && document.activeElement !== t) hide(t); });
    document.addEventListener("focusin", (e) => { const t = e.target.closest && e.target.closest(".spec.has-tip"); if (t) show(t); });
    document.addEventListener("focusout", (e) => { const t = e.target.closest && e.target.closest(".spec.has-tip"); if (t) hide(t); });
    document.addEventListener("click", (e) => { const t = e.target.closest && e.target.closest(".spec.has-tip"); if (t) { if (cur === t && e.detail) { t.blur(); hide(); } else { t.focus(); show(t); } } });
    window.addEventListener("scroll", () => hide(), true);
    window.addEventListener("resize", () => hide());
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
  })();

  function renderSpecs() {
    let sh, warranty;
    if (S.space !== "vehicles") {
      sh = bShade() || bSeries().shades[0];
      warranty = bSeries().warranty;
      $("specs").innerHTML = [
        specCell(sh.vlt + "%", "Light through", "VLT", "vlt"),
        specCell(sh.tser != null ? sh.tser + "%" : "—", "Heat rejected", "TSER", "tser"),
        specCell(sh.glare != null ? sh.glare + "%" : "—", "Glare cut", "", "glare"),
        specCell(sh.uv != null ? sh.uv + "%" : "—", "UV blocked", "UV", "uv"),
      ].join("");
      $("specsNote").textContent = warranty || "";
      return;
    }
    const vlt = activeShadeVlt();
    sh = series().shades.find((s) => s.vlt === vlt) || series().shades[0];
    // a shade can carry its own technology line (e.g. the light nano-ceramic
    // shades inside a series whose darker shades are built differently)
    const tech = sh.tech || series().tech || "";
    $("seriesTech").textContent = tech;
    $("seriesTech").style.display = tech ? "inline-block" : "none";
    $("specs").innerHTML = [
      specCell(sh.vlt + "%", "Light through", "VLT", "vlt"),
      specCell(sh.tser != null ? sh.tser + "%" : "—", "Heat rejected", "TSER", "tser"),
      specCell(sh.ir != null ? sh.ir + "%" : "—", "Infrared blocked", "IRR", "irr"),
      specCell(sh.uv != null ? sh.uv + "%" : "—", "UV blocked", "UV", "uv"),
    ].join("");
    $("specsNote").textContent = series().warranty || "";
    renderSavings();
  }

  // ---------- fuel & energy savings ----------
  function activeShadeSpec() {
    const vlt = activeShadeVlt();
    return series().shades.find((s) => s.vlt === vlt) || series().shades[0];
  }

  // the 3D fleet's staged vehicle seeds the calculator's body style
  function stagedBodyStyle() {
    const id = (stagedCar() || "").toLowerCase();
    if (id.includes("truck")) return "truck";
    if (id.includes("suv")) return "suv";
    return "sedan";
  }

  function setupSavings() {
    if (!BRAND.savings || !window.SAVINGS || !$("savingsCard")) return;
    $("savingsCard").hidden = false;
    // always on: the headline shows at once, the inputs sit behind "Adjust"
    S.sv = { on: true, mode: "gas", body: stagedBodyStyle(), miles: 13500, price: null }; // price null = mode default
    const bodySeg = $("svBody2");
    bodySeg.innerHTML = Object.entries(window.SAVINGS.BODY).map(([id, b]) =>
      `<button type="button" data-b="${id}" class="${id === S.sv.body ? "on" : ""}">${b.label}</button>`).join("");
    bodySeg.querySelectorAll("button").forEach((b) =>
      b.addEventListener("click", () => {
        S.sv.body = b.dataset.b;
        S.sv.bodyTouched = true; // user's explicit choice wins over the staged vehicle
        bodySeg.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
        renderSavings();
      }));
    $("svAdjust").addEventListener("toggle", () => { if ($("svAdjust").open) track("viz_savings", "vehicles", S.usState); });
    $("svMode").querySelectorAll("button").forEach((b) =>
      b.addEventListener("click", () => {
        S.sv.mode = b.dataset.m;
        S.sv.price = null; // fall back to the new mode's default price
        $("svMode").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
        const ev = S.sv.mode === "ev";
        $("svPriceField").firstChild.textContent = ev ? "Electricity $ / kWh" : "Fuel $ / gal";
        $("svPrice").value = ev ? window.SAVINGS.DEFAULT_KWH_PRICE : window.SAVINGS.DEFAULT_GAS_PRICE;
        $("svPrice").step = ev ? "0.01" : "0.05";
        renderSavings();
      }));
    $("svMiles").addEventListener("input", () => { S.sv.miles = +$("svMiles").value || 13500; renderSavings(); });
    $("svPrice").addEventListener("input", () => { S.sv.price = +$("svPrice").value || null; renderSavings(); });
    // climate: the same state as the legal card (either picker sets both)
    const states = Object.entries(window.TINT_LAWS.states).sort((a, b) => a[1].name.localeCompare(b[1].name));
    $("svState").innerHTML = `<option value="">U.S. average</option>` +
      states.map(([code, st]) => `<option value="${code}">${st.name}</option>`).join("");
    $("svState").addEventListener("change", () => {
      S.usState = $("svState").value;
      if ($("lawSelect")) $("lawSelect").value = S.usState;
      renderLaw(); renderSavings();
    });
  }

  function svMoney(x) { return x < 1 ? "under $1" : "$" + (x >= 10 ? Math.round(x) : x.toFixed(x >= 1 ? 0 : 2)); }
  function renderSavings() {
    if (!BRAND.savings || !window.SAVINGS || !S.sv || !S.sv.on) return;
    if (S.space !== "vehicles") return;
    const sh = activeShadeSpec();
    // follow the staged vehicle until the user picks a body style themselves
    if (!S.sv.bodyTouched) {
      const auto = stagedBodyStyle();
      if (auto !== S.sv.body) {
        S.sv.body = auto;
        $("svBody2").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x.dataset.b === auto));
      }
    }
    if ($("svState") && $("svState").value !== (S.usState || "")) $("svState").value = S.usState || "";
    const r = window.SAVINGS.compute({
      tser: sh.tser, mode: S.sv.mode, body: S.sv.body, miles: S.sv.miles,
      price: S.sv.price, usState: S.usState || null,
    });
    const qty = r.ev ? Math.round(r.qty) + " kWh" : r.qty.toFixed(1) + " gal";
    $("svHero").innerHTML = `
      <div class="sv-heat">
        <div class="sv-num">${r.solarCut}<small>%</small></div>
        <div class="sv-cap">less sun heat through the tinted glass<span>compared with factory glass</span></div>
      </div>
      <div class="sv-stats">
        <div class="sv-stat"><b>${svMoney(r.money)}</b><span>a year in ${r.ev ? "charging" : "fuel"}</span></div>
        <div class="sv-stat"><b>${qty}</b><span>${r.ev ? "less battery a year" : "less fuel a year"}</span></div>
      </div>`;
    const st = S.usState && window.TINT_LAWS.states[S.usState];
    const mode = { gas: "Gas", hybrid: "Hybrid", ev: "EV" }[S.sv.mode];
    $("svBasis").textContent = `${series().name} ${sh.sku ?? sh.vlt}% · ${window.SAVINGS.BODY[S.sv.body].label} · ${mode} · ` +
      `${(+S.sv.miles).toLocaleString("en-US")} mi · ${st ? st.name : "U.S. average"} climate`;
    const unit = r.unit, pct = (x) => Math.round(x * 100) + "%";
    const rows = [
      ["Your A/C use", `${r.ev ? Math.round(r.acUse) : r.acUse.toFixed(1)} ${unit} a year`, "NREL average · climate + miles"],
      ["Caused by sun through the glass", pct(r.solarShare), "NREL"],
      ["Through side & rear glass", pct(r.filmedShare), "windshield excluded"],
      ["Body style glass area", "×" + r.glaze.toFixed(2), window.SAVINGS.BODY[S.sv.body].label],
      ["Film cuts that sun heat by", r.solarCut + "%", `film vs factory glass (~${r.factoryTser}% rejected)` + (r.privacy ? "; rear privacy glass credited" : "")],
    ];
    $("svNote").innerHTML = `<div class="mtable">` +
      rows.map(([l, v, src]) => `<div class="mrow"><span class="mlab">${l}</span><span class="mval">${v}</span><span class="msrc">${src}</span></div>`).join("") +
      `<div class="mrow tot"><span class="mlab">Saved</span><span class="mval">${qty} · ${svMoney(r.money)} a year</span><span class="msrc">at $${(+r.price).toFixed(2)} / ${unit}</span></div></div>` +
      `<p class="mhead">Directional estimate from U.S. DOE / NREL vehicle air-conditioning research — real savings vary with parking, driving and the vehicle. ` +
      `The comfort difference (a cooler cabin, faster cool-down) comes either way.</p>`;
  }

  // ---------- cooling cost savings (buildings) ----------
  function setupBSavings() {
    if (!window.BSAVINGS || !BCAT || !$("bsCard")) return;
    $("bsCard").hidden = false;
    $("bsCard").style.display = "none"; // vehicles space at boot; enterSpace reveals
    S.bs = { on: false, zip: "", usState: null, sqft: {}, cost: {}, floor: {},
             sun: {}, glass: {}, sqftManual: {} };
    const sel = $("bsState");
    sel.innerHTML = `<option value="">Select your state…</option>` +
      Object.entries(window.BSAVINGS.STATES)
        .sort((a, b) => a[1].name.localeCompare(b[1].name))
        .map(([code, s]) => `<option value="${code}">${s.name}</option>`).join("");
    $("bsToggle").addEventListener("click", () => {
      S.bs.on = !S.bs.on;
      if (S.bs.on) track("viz_savings", S.space, S.bs.usState);
      $("bsToggle").setAttribute("aria-checked", String(S.bs.on));
      $("bsBody").hidden = !S.bs.on;
      renderBSavings();
    });
    $("bsZip").addEventListener("input", () => {
      S.bs.zip = $("bsZip").value;
      const st = window.BSAVINGS.zipToState(S.bs.zip);
      if (st) { S.bs.usState = st; sel.value = st; }
      renderBSavings();
    });
    sel.addEventListener("change", () => {
      S.bs.usState = sel.value || null;
      if (S.bs.usState) track("viz_savings", S.space + " state", S.bs.usState);
      renderBSavings();
    });
    $("bsFloor").addEventListener("input", () => {
      S.bs.floor[S.space] = +$("bsFloor").value || null;
      // re-estimate glass area from floor size unless the user set it by hand
      if (!S.bs.sqftManual[S.space]) {
        const g = window.BSAVINGS.deriveGlass(S.bs.floor[S.space], S.space);
        if (g) { S.bs.sqft[S.space] = g; $("bsSqft").value = g; }
      }
      renderBSavings();
    });
    $("bsSqft").addEventListener("input", () => {
      S.bs.sqft[S.space] = +$("bsSqft").value || null;
      S.bs.sqftManual[S.space] = true; // user override wins over the estimate
      renderBSavings();
    });
    $("bsSun").addEventListener("change", () => { S.bs.sun[S.space] = $("bsSun").value; renderBSavings(); });
    $("bsGlass").addEventListener("change", () => { S.bs.glass[S.space] = $("bsGlass").value; renderBSavings(); });
    $("bsCost").addEventListener("input", () => { S.bs.cost[S.space] = +$("bsCost").value || null; renderBSavings(); });
    syncBsInputs();
  }

  // reflect the current space's defaults into the inputs (user edits win)
  function syncBsInputs() {
    if (!S.bs || !$("bsSqft") || S.space === "vehicles") return;
    const com = S.space === "commercial";
    const d = window.BSAVINGS.defaults(S.space);
    if ($("bsFloorField")) $("bsFloorField").childNodes[0].nodeValue =
      com ? "Building floor area (sq ft) " : "Home size (sq ft) ";
    $("bsFloor").value = S.bs.floor[S.space] ?? d.floor;
    $("bsSqft").value = S.bs.sqft[S.space] ?? d.sqft;
    $("bsCost").value = S.bs.cost[S.space] ?? d.cost;
    $("bsSun").value = S.bs.sun[S.space] || "med";
    $("bsGlass").value = S.bs.glass[S.space] || "dual";
    renderBSavings();
  }

  function renderBSavings() {
    if (!S.bs || !S.bs.on || S.space === "vehicles" || !window.BSAVINGS) return;
    const sh = bShade();
    if (!sh) {
      $("bsResults").innerHTML =
        `<div class="sv-note">Pick a film shade above to see what it saves.</div>`;
      $("bsNote").innerHTML = "";
      return;
    }
    const d = window.BSAVINGS.defaults(S.space);
    const floorSet = S.bs.floor[S.space] ?? d.floor;
    const glassManual = !!S.bs.sqftManual[S.space];
    const r = window.BSAVINGS.compute({
      sqft: S.bs.sqft[S.space] ?? d.sqft,
      tser: sh.tser,
      usState: S.bs.usState,
      commercial: S.space === "commercial",
      costPerSqft: S.bs.cost[S.space] ?? d.cost,
      sunFactor: window.BSAVINGS.sunFactor(S.bs.sun[S.space]),
      glassFactor: window.BSAVINGS.glassFactor(S.bs.glass[S.space]),
      filmName: (bSeries().name || "") + " " + (sh.sku != null ? sh.sku : ""),
      floorSqft: glassManual ? null : floorSet,   // show derivation only when auto
      sunLabel: S.bs.sun[S.space] || "med",
    });
    $("bsResults").innerHTML = r.tiles.map(([v, l]) =>
      `<div class="spec"><div class="val">${v}</div><div class="lbl">${l}</div></div>`).join("");
    const tag = { you: "your info", src: "sourced", est: "ZTARK estimate", calc: "math", tot: "" };
    const rows = r.steps.map((st) =>
      `<div class="mrow ${st.k}"><div class="mlab">${st.t}</div><div class="mval">${st.d}</div>` +
      (st.src ? `<div class="msrc kind-${st.k}">${st.src}</div>` : `<div class="msrc"></div>`) + `</div>`).join("");
    $("bsNote").innerHTML =
      r.note +
      `<details class="sv-math"><summary>Show the math</summary>` +
      `<div class="mhead">Every number below, and where it comes from — <b>your info</b>, a <b>published source</b>, or a labeled <b>ZTARK estimate</b>.</div>` +
      `<div class="mtable">${rows}</div>` +
      `<ul class="msrclist">${r.sources.filter(Boolean).map((x) => `<li>${x}</li>`).join("")}</ul>` +
      `</details>`;
  }

  // ---------- tint law ----------
  function renderLawSelect() {
    const opts = Object.entries(window.TINT_LAWS.states)
      .sort((a, b) => a[1].name.localeCompare(b[1].name))
      .map(([code, s]) => `<option value="${code}">${s.name}</option>`).join("");
    $("lawSelect").innerHTML = `<option value="">Select your state…</option>` + opts;
    $("lawSelect").addEventListener("change", () => {
      S.usState = $("lawSelect").value;
      if ($("svState")) $("svState").value = S.usState;
      renderLaw(); renderSavings();
    });
  }

  function windshieldRow(st) {
    const sel = S.shades.windshield;
    if (!sel) {
      return `<div class="law-row"><span class="pos">Windshield</span><span class="rule">${st.windshield}</span><span class="law-badge info">Info</span></div>`;
    }
    const stateForbids = /no tint/i.test(st.windshield); // e.g. MN, NJ: no windshield tint at all
    const nearClear = sel.vlt >= 70;
    let badge, rule;
    if (stateForbids) {
      badge = `<span class="law-badge bad">Not permitted</span>`;
      rule = `${st.windshield} — this state does not permit windshield film`;
    } else if (nearClear) {
      badge = `<span class="law-badge ok">Near-clear</span>`;
      rule = `${st.windshield} — clear film generally allowed, verify locally`;
    } else {
      badge = `<span class="law-badge bad">Restricted</span>`;
      rule = `${st.windshield} — shaded film not permitted in most states`;
    }
    return `<div class="law-row"><span class="pos">Windshield</span><span class="rule">${rule}</span>${badge}</div>`;
  }

  function renderLaw() {
    const box = $("lawRows");
    if (!box) return;
    if (!S.usState) { box.innerHTML = `<div class="law-note law-hint">Choose a state to check your selected shades against local tint law.</div>`; $("lawNote").textContent = ""; return; }
    const st = window.TINT_LAWS.states[S.usState];
    const vltOf = (z) => S.shades[z] ? S.shades[z].vlt : 100;
    const rows = [
      ["Front sides", st.front, vltOf("front")],
      ["Back sides", st.back, vltOf("rear")],
      ["Rear window", st.rear, vltOf("back")],
    ].map(([pos, rule, vlt]) => {
      const res = window.TINT_LAWS.check(rule, vlt);
      const badge = `<span class="law-badge ${res.ok ? "ok" : "bad"}">${res.ok ? "Legal" : res.badge}</span>`;
      return `<div class="law-row"><span class="pos">${pos}</span><span class="rule">${res.label}</span>${badge}</div>`;
    });
    rows.push(windshieldRow(st));
    box.innerHTML = rows.join("");
    $("lawNote").textContent = (st.note ? st.note + " " : "") + "Informational only — verify current law locally.";
  }

  // ---------- footer ----------
  const VEHICLE_DISCLAIMER =
    "Visual renderings are for illustrative purposes only; actual appearance of windows treated with film will vary with vehicle, glass, and lighting. " +
    window.TINT_LAWS.meta.disclaimer + ` Tint-law data last reviewed ${window.TINT_LAWS.meta.lastReviewed}.`;
  const BUILDING_DISCLAIMER =
    "Visual renderings are concept illustrations for demonstration only — not your building. Actual film appearance and performance vary with glass type, orientation, and installation; confirm specifications with your dealer.";
  $("disclaimer").textContent = VEHICLE_DISCLAIMER;
  // embedded: the page itself doesn't scroll, so the fine print rides at the
  // end of the control column instead of below it
  if (document.documentElement.classList.contains("embed")) {
    document.querySelector(".panel").appendChild($("disclaimer"));
    fitEmbed();
    window.addEventListener("resize", fitEmbed);
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => fitEmbed());
      ro.observe(document.querySelector(".panel"));
      ro.observe(document.querySelector(".stage-tools"));
    }
  }

  // Embedded layout, re-decided whenever the frame or the content changes:
  // side by side in a screen-shaped frame; stacked otherwise, with the stage
  // taking whatever height the controls leave free (between a 16:9-ish band
  // and a cap, so a 1650px frame doesn't turn into a 1600px-tall car), pinned
  // to the top of the frame when the content has to scroll past it.
  // Auto-height: the tool tells the page around it how tall it is
  // ({type: "ztark-tint:height", height}). A brand page that listens sizes the
  // frame to fit and answers {type: "ztark-tint:auto-height"}: no blank band
  // under the tool, no scroll inside the frame. From then on the layout sizes
  // from the width and the screen, not the frame's height (that would feed back).
  var autoHost = false, sentH = 0; // var: fitEmbed first runs before this line
  window.addEventListener("message", (e) => {
    if (e.source === window.parent && e.data && e.data.type === "ztark-tint:auto-height" && !autoHost) { autoHost = true; fitEmbed(); }
  });
  function postEmbedHeight() {
    if (window.parent === window) return;
    const main = document.querySelector("main"), panel = document.querySelector(".panel");
    const h = Math.ceil(panel.getBoundingClientRect().bottom - main.getBoundingClientRect().top + main.scrollTop +
      parseFloat(getComputedStyle(main).paddingBottom));
    if (!(h > 0) || Math.abs(h - sentH) < 2) return;
    sentH = h;
    window.parent.postMessage({ type: "ztark-tint:height", height: h }, "*");
  }
  function fitEmbed() {
    const root = document.documentElement, W = window.innerWidth, H = autoHost ? Infinity : window.innerHeight;
    const stack = !(W >= 760 && H <= W * 1.1);
    root.classList.toggle("embed-stack", stack);
    // A frame taller than the screen (a brand page that fixes it at 1650px)
    // is scrolled past the visitor by the host page, so pinning the car to the
    // frame's top would only slide the cards up under it.
    const tallFrame = H > (screen.availHeight || screen.height || Infinity) * 0.95;
    const stage = $("stageFrame"), panel = document.querySelector(".panel");
    if (!stack) { root.style.removeProperty("--stage-h"); stage.classList.remove("pin"); return; }
    root.style.setProperty("--cols", W < 700 ? 1 : W < 1400 ? 2 : 3);
    const main = document.querySelector("main"), cs = getComputedStyle(main);
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const rest = panel.getBoundingClientRect().bottom - stage.getBoundingClientRect().bottom + pad;
    // with the controls on the render the stage carries more of the tool: let
    // it grow (a phone-width stage also holds the pills + paint rail)
    const compact = hudMode === "compact";
    let minH = Math.round(compact ? Math.min(W * 0.84, H * 0.56) : Math.min(W * 0.6, H * 0.5));
    // (a frame far taller than the tool — a brand page that fixes it at 1650px
    // — lets the car take the spare height, up to a square stage)
    let maxH = Math.round(compact ? Math.min(W * 0.9, H * 0.56) : hudOn ? Math.min(W * (H > W * 1.6 ? 1.0 : 0.95), H * 0.64) : Math.min(W * 0.78, H * 0.6));
    // ...but in a frame taller than the screen the car and its selector must
    // still fit one browser window (Autobahn's 2026 page frames it 1178x1650)
    if (tallFrame && !compact) { maxH = Math.min(maxH, Math.max(420, Math.round((screen.availHeight || H) - 150))); minH = Math.min(minH, maxH); }
    const h = Math.max(minH, Math.min(maxH, Math.floor(H - rest)));
    if (stage.offsetHeight !== h) root.style.setProperty("--stage-h", h + "px");
    stage.classList.toggle("pin", !tallFrame && rest + h > H + 1 && h <= H * 0.5);
    requestAnimationFrame(postEmbedHeight);
  }

  // ---------- on-render controls (HUD) ----------
  // The controls you use while watching the car live on the render. Wide
  // stages ("full"): vehicle pills, Tint|PPF, paint rail + studio, and a dock
  // with windows + shades / coverage. Narrow stages — phones ("compact"): the
  // pills, paint rail and studio stay on the car; Tint|PPF, windows + shades /
  // coverage and compare move to a sheet right under it, sized for thumbs.
  // The live elements are MOVED (handlers, ids and render functions untouched)
  // and put back exactly where they were. ?hud=0 turns it off.
  const HUD_DEFAULT = true;
  const HUD_WANTED = qs.get("hud") === "1" || (HUD_DEFAULT && qs.get("hud") !== "0");
  const HUD_FULL_W = 620;
  const HUD_PARTS = [["vehTabs", "vehicles"], ["modeSwitch", "mode"], ["paints", "paints"], ["envTabs", "studio"],
    ["zoneBar", "zones"], ["shadeChips", "shades"], ["ppfCover", "cover"], ["holdCompare", "hold"]];
  const SHEET_PARTS = new Set(["mode", "zones", "shades", "cover"]); // compare stays on the car, bottom-right
  const hudHome = new Map(); // element -> placeholder at its normal spot
  const hudNotePh = document.createComment("hud:ppfCoverNote");
  var hudOn = false;   // var: fitEmbed reads these before this block runs
  var hudMode = "";    // "" | "full" | "compact"
  function hudSlot(name, mode) {
    return mode === "compact" && SHEET_PARTS.has(name)
      ? $("hudSheet").querySelector(`[data-sheet="${name}"]`)
      : $("hud").querySelector(`[data-slot="${name}"]`);
  }
  function hudPut(mode) {
    const emptied = new Set();
    HUD_PARTS.forEach(([id, slot]) => {
      const el = $(id);
      if (!el) return;
      if (mode) {
        if (!hudHome.has(el)) {
          const ph = document.createComment("hud:" + id);
          el.before(ph);
          hudHome.set(el, ph);
        }
        hudSlot(slot, mode).appendChild(el);
        const ph = hudHome.get(el);
        emptied.add(ph.parentNode.closest(".card") || ph.parentNode.closest(".group") || ph.parentNode);
      } else {
        const ph = hudHome.get(el);
        if (ph) { ph.after(el); ph.remove(); hudHome.delete(el); }
      }
    });
    // the cards / tool groups those controls came from have nothing left to show
    document.querySelectorAll(".hud-emptied").forEach((n) => n.classList.remove("hud-emptied"));
    emptied.forEach((n) => { if (n && !n.classList.contains("panel")) n.classList.add("hud-emptied"); });
    // the coverage note still explains the film: it moves to the film card
    const note = $("ppfCoverNote");
    if (note) {
      if (mode && !hudNotePh.parentNode) { note.before(hudNotePh); $("ppfKind").after(note); note.classList.add("hud-note"); }
      else if (!mode && hudNotePh.parentNode) { hudNotePh.after(note); hudNotePh.remove(); note.classList.remove("hud-note"); }
    }
  }
  function syncHud() {
    const frame = $("stageFrame"), hud = $("hud"), sheet = $("hudSheet");
    if (!frame || !hud || !sheet) return;
    const on = HUD_WANTED && MODE_3D && S.space === "vehicles";
    const mode = !on ? "" : frame.clientWidth >= HUD_FULL_W ? "full" : "compact";
    if (mode !== hudMode) {
      hudMode = mode;
      hudOn = !!mode;
      document.body.classList.toggle("hud-on", hudOn);
      document.body.classList.toggle("hud-full", mode === "full");
      document.body.classList.toggle("hud-compact", mode === "compact");
      hud.hidden = !hudOn;
      sheet.hidden = mode !== "compact";
      hudPut(mode);
      const tools = document.querySelector(".stage-tools");
      tools.classList.toggle("hud-emptied", hudOn && ![...tools.children].some((g) => !g.classList.contains("hud-emptied") && g.style.display !== "none"));
      closeStudio();
      if (document.documentElement.classList.contains("embed")) fitEmbed();
    }
    if (hudOn) hudDecor();
    else if (window.VIEWER3D && window.VIEWER3D.setViewShift) window.VIEWER3D.setViewShift(0, 0);
    fitShadeRow();
    fitHudTop();
  }
  // the top-left pills (vehicles + Background) wrap before they reach the
  // mode switch in the top-right — budget from its real width, which varies
  // by brand type (Autobahn's tracked caps run ~320px, not the ~240 default)
  function fitHudTop() {
    const hud = $("hud"), mode = hud && hud.querySelector(".hud-mode");
    if (!hud || !mode) return;
    const w = mode.offsetWidth; // 0 while the switch is hidden (no PPF) or in the sheet
    hud.style.setProperty("--hud-tl-max", "calc(100% - " + (w ? w + 36 : 36) + "px)");
    fitHudSide();
  }
  // compact: the rail + Before column starts below any top pill that reaches
  // over the right edge (the Background pill sits there once the row fits)
  function fitHudSide() {
    const hud = $("hud"), side = hud && hud.querySelector(".hud-side");
    if (!side) return;
    let top = 0;
    if (hudMode === "compact") {
      const sl = side.getBoundingClientRect().left, ht = hud.getBoundingClientRect().top;
      hud.querySelectorAll(".hud-tl > *").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width && r.right > sl - 4) top = Math.max(top, r.bottom - ht + 6);
      });
    }
    hud.style.setProperty("--hud-side-top", top ? top + "px" : "10px");
    // a short frame (a landscape phone, a short dealer iframe) can't hold rail +
    // Before in one column: Before moves beside the rail, then the swatches
    // shrink, then the column gives up the pill clearance — never onto the sheet
    side.classList.remove("tight", "tighter", "tightest");
    const spills = () => side.scrollHeight > side.clientHeight + 1;
    if (hudMode === "compact" && spills()) {
      side.classList.add("tight");
      if (spills()) side.classList.add("tighter");
      if (spills()) side.classList.add("tightest");
      if (spills()) hud.style.setProperty("--hud-side-top", "10px"); // (a stage this short is barely usable anyway)
    }
  }
  // pill widths change when the brand webfonts land (and fonts.ready can resolve
  // before they even start loading): re-fit whenever the pill row or the switch resizes
  if (window.ResizeObserver && $("hud")) {
    const ro = new ResizeObserver(() => { if (hudOn) fitHudTop(); });
    $("hud").querySelectorAll(".hud-tl, .hud-tl > *, .hud-mode").forEach((el) => ro.observe(el));
  }
  // keep the car clear of the controls: up for the dock, left for the side
  // column (and down a touch under the top pills on a compact stage)
  function hudDecor() {
    const envs = (window.VIEWER3D && window.VIEWER3D.environments) || [];
    const cur = envs.find((e) => e.id === (S.env || (window.VIEWER3D && window.VIEWER3D.environment)));
    if ($("hudStudioDot")) $("hudStudioDot").style.background = (cur && cur.swatch) || "#ccc";
    if ($("hudStudioName")) $("hudStudioName").textContent = (cur && cur.name) || "";
    if ($("hudStudioBtn")) $("hudStudioBtn").setAttribute("aria-label", "Background: " + ((cur && cur.name) || "") + " — change");
    const H = $("stageFrame").clientHeight, side = $("hud").querySelector(".hud-side");
    // (a compact stage frames the car smaller, so it already clears the rail)
    let up = -14, left = 0;
    if (hudMode === "full") {
      const dock = $("hud").querySelector(".hud-dock");
      up = Math.max(0, Math.min(H * 0.12, (dock.offsetHeight - 30) / 2));
      left = (side.offsetWidth + 12) / 2;
    }
    if (window.VIEWER3D && window.VIEWER3D.setViewShift)
      window.VIEWER3D.setViewShift(Math.round(up), Math.round(left));
  }
  function closeStudio() {
    const m = $("hudStudioMenu"), b = $("hudStudioBtn");
    if (m) m.hidden = true;
    if (b) b.setAttribute("aria-expanded", "false");
  }
  if ($("hudStudioBtn")) {
    $("hudStudioBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      const m = $("hudStudioMenu"), open = m.hidden;
      m.hidden = !open;
      $("hudStudioBtn").setAttribute("aria-expanded", String(open));
    });
    $("hudStudioMenu").addEventListener("click", (e) => { e.stopPropagation(); if (e.target.closest(".veh-btn")) setTimeout(closeStudio, 120); });
    document.addEventListener("click", closeStudio);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeStudio(); });
  }
  if (window.ResizeObserver && $("stageFrame")) new ResizeObserver(() => syncHud()).observe($("stageFrame"));

  // ---------- boot ----------
  const def = BRAND.defaultShade; // {seriesIdx, vlt, sku} optional
  if (def) {
    S.series = def.seriesIdx;
    ["front", "rear", "back"].forEach((z) => { S.shades[z] = { ...def }; });
  }
  const bootFleet = fleet3D();
  S.vehicle = MODE_3D && bootFleet.length ? bootFleet[0].id : "sedan";
  renderStageTools();
  renderVehicle();
  renderSeries();
  renderZoneBar();
  renderShades();
  setupSavings();
  setupBSavings();
  track("viz_view", brandId);
  if (document.getElementById("dealerBtn")) document.getElementById("dealerBtn").addEventListener("click", () =>
    track("viz_dealer_click", S.space, (S.bs && S.bs.usState) || S.usState));
  renderSpecs();
  renderLawSelect();
  renderLaw();
  // ?mode=ppf deep-links straight into the PPF simulator (brands with a PPF line)
  if ((qs.get("mode") || "").toLowerCase() === "ppf" && BRAND.ppf) S.mode = "ppf";
  renderPPF();
  renderMode();

  // Hüper and Edge are architectural-film brands first, so they land on the
  // building scenes; Autobahn has no flat-glass catalog and stays on vehicles.
  // ?space=vehicles|residential|commercial deep-links override the default.
  // Runs after setupBSavings (which hides the building card for the vehicle
  // boot); the queued vehicle boot bails once S.space has moved, so no car loads.
  const SPACES = ["vehicles", "residential", "commercial"];
  const askedSpace = (qs.get("space") || "").toLowerCase();
  const bootSpace = SPACES.includes(askedSpace) ? askedSpace
    : (S.mode === "ppf" ? "vehicles" : (BCAT ? "residential" : "vehicles")); // PPF lives on the car
  if (bootSpace !== "vehicles" && BCAT && BSCENES[bootSpace]) enterSpace(bootSpace);
})();
