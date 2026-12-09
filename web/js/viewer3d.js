// 3D showroom renderer: white studio environment + orbitable glTF cars with
// four independently tintable glass zones: windshield / front sides / rear sides /
// back window. Exposes window.VIEWER3D and fires 'viewer3d-ready' + 'viewer3d-car-loaded'.
// Model-agnostic: named glass zones when the model follows the naming contract
// (Windshield / WindowFront[LR] / WindowRear[LR] / RearWindow), or a world-space
// geometry splitter for single-glass-mesh models (steep front faces = windshield,
// steep rear = back window, near-vertical sides split at the windshield's rear edge).

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";

export const ZONES = ["windshield", "front", "rear", "back"];

// -------------------------------------------------------------------------
// Environments — full studio "sets": each is a real HDRI (image-based
// lighting + reflections) + a designed backdrop, floor, light rig, exposure
// and fog. Switch with VIEWER3D.setEnvironment(id).
// -------------------------------------------------------------------------
const ENVIRONMENTS = [
  {
    id: "gray", name: "Neutral Gray", swatch: "#a8acb0", hdri: "photo_studio_01.hdr",
    bg: { grad: ["#bcc0c4", "#94989d"] }, exposure: 0.92, studio: { dome: [[0.5, 0.51, 0.52], [0.36, 0.365, 0.37], [0.18, 0.18, 0.185]], top: 3.6, side: 2.8, rim: 2.2 },
    floor: { color: 0xa6aaae, roughness: 0.5, metalness: 0.0, env: 0.65 },
    rig: { key: [0xfff4ea, 1.25], fill: [0xe2e8f0, 0.4], rim: [0xffffff, 0.55] },
    fog: [0xaeb2b6, 12, 32], envInt: 0.9, cabin: 0.5,
  },
  {
    id: "graphite", name: "Graphite", swatch: "#26282c", hdri: "studio_small_03.hdr",
    bg: { grad: ["#2c2f33", "#151619"] }, exposure: 1.05, studio: { dome: [[0.09, 0.095, 0.1], [0.05, 0.052, 0.056], [0.02, 0.02, 0.022]], top: 4.2, side: 3.4, rim: 3.0 },
    floor: { color: 0x1b1d20, roughness: 0.55, metalness: 0.0, env: 0.42 },
    rig: { key: [0xfff6ee, 1.55], fill: [0x9fb2cc, 0.28], rim: [0xffffff, 0.85] },
    fog: [0x191b1e, 12, 34], envInt: 1.0, cabin: 0.22,
  },
  {
    // outdoor HDRI drives the reflections + light; a blended sky gradient is
    // the backdrop (the raw HDRI-as-background put a hard horizon seam across
    // the flat floor). Floor tone meets the gradient's lower stop, no seam.
    // A real outdoor scene, not a studio with sky reflections: the HDRI's sky
    // is the visible backdrop (softened — it's a 1k map), the car stands on an
    // asphalt lot that dissolves into the landscape, and the key light is the
    // HDRI's own sun (azimuth 216°, 48° up) throwing a firmer shadow.
    id: "sky", name: "Open Sky", swatch: "#8bb0d0", hdri: "kloofendal_48d_partly_cloudy.hdr",
    bg: { grad: ["#7ba6cf", "#cfd9e2"], hdri: true, blur: 0.045 }, exposure: 0.86, outdoor: true,
    floor: { color: 0xc2cad2, roughness: 0.5, metalness: 0.0, env: 0.55 },
    rig: { key: [0xfff0d8, 2.5], fill: [0xcfe0f5, 0.32], rim: [0xffffff, 0.0] },
    sun: [5.4, 7.4, 3.9], shadow: { radius: 3.2, opacity: 0.34 },
    fog: [0xc3d2e0, 34, 95], envInt: 1.0, cabin: 0.66,
  },
];

// Default fleet. app.js can override with window.CAR3D_FLEET before this module runs.
// ?car=proc → procedural sedan; ?car=<name> → lab model (contract mesh names).
const LAB_ZONES = {
  windshield: ["Windshield"],
  front: ["WindowFront"],
  rear: ["WindowRear"],
  back: ["RearWindow"],
};

// studio key: high and only slightly off-axis, so its soft shadow pools under
// the car instead of trailing off to one side
const KEY_POS = [2.2, 8.4, 2.6];

const CAR_PARAM = (new URLSearchParams(location.search).get("car") || "").replace(/[^a-z0-9_-]/gi, "");

// Credits: CC BY 4.0 requires author, license, source link, and a modification
// note (models are debadged/re-materialed/compressed) — title is optional in 4.0
// and deliberately omitted in the UI. Full titles + notices live in each model
// dir's LICENSE.txt.
const DEFAULT_FLEET = [
  {
    id: "sports",
    label: "Sports",
    urls: ["assets/models/corvette/car.glb?v=3"],
    mats: { Rim_Alloy: "alloy" },
    cabin: ["Interior"],
    credit: "Vehicle 3D model © Martin Trafas · CC BY 4.0 · modified",
    creditUrl: "https://sketchfab.com/3d-models/chevrolet-corvette-c7-2b509d1bce104224b147c81757f6f43a",
  },
  {
    id: "truck",
    label: "Truck",
    urls: ["assets/models/truck/truck.glb?v=5"], // bump ?v= when the model file changes
    mats: { Rim_Alloy: "alloy", Brake_Rotor: "rotor", Brake_Caliper: "caliperDark" },
    cabin: ["Color_M08"], // seats, dash, wheel
    credit: "Vehicle 3D model © David_Holiday · CC BY 4.0 · modified",
    creditUrl: "https://sketchfab.com/3d-models/2018-ford-f-150-lariat-super-crew-014ebfab735341248431da3d6447bbb5",
  },
  {
    id: "suv",
    label: "SUV",
    urls: ["assets/models/suv/suv.glb?v=7"],
    // X5 M Competition: Shadow Line window frames, B-pillars and grilles are
    // high-gloss black (the model shipped them flat gray)
    mats: { Color_M08: "pianoBlack", Grille1: "pianoBlack", Grille2: "pianoBlack", jean_blue: "pianoBlack" },
    cabin: ["Interior", "Interior1"],
    credit: "Vehicle 3D model © David_Holiday · CC BY 4.0 · modified",
    creditUrl: "https://sketchfab.com/3d-models/2020-bmw-x5-m-competition-9b211d525797457e988c903f67d0b753",
  },
];

const FLEET = window.CAR3D_FLEET || DEFAULT_FLEET;

// Hidden cars: not in the fleet tabs, only reachable by a typed code (app.js
// swaps one into the selected slot). `soft`: a failed load leaves the car on
// stage alone instead of dropping the whole viewer to the 2D fallback.
const HIDDEN_CARS = {
  supra: {
    id: "supra",
    label: "Supra",
    soft: true,
    urls: ["assets/models/supra/supra.glb?v=3"],
    mats: { Rim_Alloy: "alloy", Trim_Gloss: "pianoBlack" },
    // long hood and broad haunches face the top softbox square-on: at the
    // fleet's settings the paint floods with white sheen and reads washed out.
    // A little less room reflection and no white base-coat sheen: the clear
    // coat keeps the crisp highlights, colours stay deep, white stays white.
    paint: { envMapIntensity: 0.8, specularIntensity: 0 },
    cabin: ["Interior", "Interior_Accent"],
    ppfMirrors: false, // gloss-black caps
    credit: "Vehicle 3D model © Mpgs.studio3DModels · CC BY 4.0 · modified",
    creditUrl: "https://sketchfab.com/3d-models/toyota-supra-3d-model-free-41b83cfb912b4eab9af19a802bcf5ffc",
  },
};

const state = {
  renderer: null, scene: null, camera: null, controls: null,
  bodyMats: [], zoneMats: null, zoneMeshes: null,
  carRoot: null, carReady: false, container: null, loadingEl: null,
  resizeObserver: null, raycaster: new THREE.Raycaster(),
  loadGen: 0, visible: true, intersecting: true,
  // architectural mode
  buildingPrep: null, buildingView: "exterior", buildingFilm: null,
  persCam: null, orthoCam: null, orthoHeight: 6,
};

const GLASS_RE = /glass|window|windshield|vidrio|glas[s]?_/i;
const NOT_GLASS_RE = /border|cover|frame|trim|blinker|light|lamp|lens|gasket|wiper/i;
// Paint detection is a 3-tier ladder (see prepareCar):
//   1. the exact contract — a material named Body_Paint (all fleet models ship it)
//   2. per-MATERIAL name heuristic, with a not-paint guard (legacy/lab models)
//   3. largest-surface-area fallback
// Never match on MESH names: meshes like "CarBody 2_Chrome_0" would drag their
// chrome/interior/trim materials into the paint bucket (the "paints things it
// shouldn't" bug).
const PAINT_EXACT_RE = /^body[ _-]?paint$/i;
const BODY_RE = /body|paint|carpaint|carroceria|shell|exterior/i;
const NOT_PAINT_RE = /chrome|glass|interior|trim|tire|tyre|rim|wheel|light|lamp|caliper|grille|mirror|plate|leather|seat|shadow/i;

// How dark a tinted window LOOKS from outside. Tint works twice: it cuts the
// daylight getting into the cabin, then cuts your view of that cabin coming
// back out — which is why real 5% reads as black while 20% still shows shapes.
// A one-way multiply made 5% look like ~25%. So:
//   view through a pane  = its own transmission (slightly steepened: the far
//                          side of the car is seen through a second pane)
//                        × how lit the cabin is
//   cabin light          = daylight admitted by ALL the glass — the windshield
//                          carries ~30%, sides and back the rest — which also
//                          drives the interior's own glow (applyCabin)
const T = (vlt) => (vlt == null ? 1 : Math.max(0, Math.min(1, vlt / 100)));
function cabinLight(vlts) {
  const v = vlts || {};
  return 0.3 * T(v.windshield) + 0.7 * (T(v.front) + T(v.rear) + T(v.back)) / 3;
}
function tintScalar(vlt, light = 1) {
  return Math.pow(T(vlt), 1.35) * (0.35 + 0.65 * light);
}
// The cabin sits in the roof's shadow, so through clear glass it rendered as a
// dark hole and every shade looked alike. Give the interior the daylight a
// real cabin gets (a self-lit term on its own colour/texture), scaled by the
// studio set and by how much light the current tint lets in.
function applyCabin() {
  const k = (state.cabinEnv != null ? state.cabinEnv : 0.5) * (state.cabinLight != null ? state.cabinLight : 1);
  (state.cabinMats || []).forEach((m) => { m.emissiveIntensity = k * (state.cabinDim != null ? state.cabinDim : 1); });
}

function glassMat(name) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0.05, roughness: 0.06, transmission: 1.0,
  });
  m.name = name;
  return m;
}

// ---------------------------------------------------------------- glass splitting
// Single-glass-material models get their panes sorted into the four tint zones
// by geometry. The unit of decision is the PANE (a connected piece of glass),
// never the triangle — per-triangle sorting cut sunroofs in half and left
// zigzag "spikes" where long triangles straddled the cut. A pane is judged by
// which way it faces, not how much it tilts (an SUV hatch or a pickup's cab
// glass is nearly upright, a fastback's rear glass nearly flat):
//   side glass   faces sideways                → front / rear side windows
//   end glass    faces along the car           → windshield / back window
//   sunroof      flat glass with a windshield ahead of it AND a back window
//                behind it → its own fixed factory roof glass (no tint zone)
//   lamp lenses  glass sitting below the window line → clear, never tinted
// analyzeGlass() labels every triangle with its pane's zone over ALL glass
// meshes together (one shared frame); splitGlass() then just buckets a mesh.
const EXTRA_GLASS = ["roof", "lamp"];

function meshTris(mesh) {
  mesh.updateWorldMatrix(true, false);
  const mw = mesh.matrixWorld;
  const nMat = new THREE.Matrix3().getNormalMatrix(mw);
  const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const pos = geo.getAttribute("position");
  const norm = geo.getAttribute("normal");
  const uv = geo.getAttribute("uv");
  const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const tris = [];
  for (let i = 0; i < pos.count; i += 3) {
    const v = [0, 1, 2].map((k) => new THREE.Vector3(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)).applyMatrix4(mw));
    const an = new THREE.Vector3();
    for (let j = i; j < i + 3; j++) an.add(n.set(norm.getX(j), norm.getY(j), norm.getZ(j)).applyMatrix3(nMat).normalize());
    an.multiplyScalar(1 / 3);
    const area = e1.subVectors(v[1], v[0]).cross(e2.subVectors(v[2], v[0])).length() / 2;
    const cen = v[0].clone().add(v[1]).add(v[2]).multiplyScalar(1 / 3);
    tris.push({ i, v, cen, area, n: an, ny: Math.abs(an.y), zone: null });
  }
  return { tris, pos, norm, uv };
}

function analyzeGlass(meshes) {
  const bb = new THREE.Box3();
  const all = [];
  const perMesh = new Map();
  meshes.forEach((m) => {
    const data = meshTris(m);
    perMesh.set(m, data);
    data.tris.forEach((t) => { bb.expandByPoint(t.cen); all.push(t); });
  });
  const size = bb.getSize(new THREE.Vector3());
  const center = bb.getCenter(new THREE.Vector3());
  const axis = size.x > size.z ? "x" : "z";
  const lat = axis === "x" ? "z" : "x";
  const len = size[axis] || 1;
  // front: the end of the car whose steep glass (windshield) outweighs the other's
  let fwd = 0, bwd = 0;
  all.forEach((t) => { if (t.ny >= 0.6 && t.ny < 0.97) { if (t.cen[axis] >= center[axis]) fwd += t.area; else bwd += t.area; } });
  const frontSign = fwd >= bwd ? 1 : -1;
  const U = (p) => (p[axis] - center[axis]) * frontSign; // + = toward the nose

  // panes = connected components (triangles sharing a vertex position)
  const q = Math.max(size.x, size.y, size.z) * 2e-5 || 1e-6;
  const parent = all.map((_, k) => k);
  const find = (k) => { while (parent[k] !== k) { parent[k] = parent[parent[k]]; k = parent[k]; } return k; };
  const seen = new Map();
  all.forEach((t, k) => {
    t.v.forEach((p) => {
      const key = Math.round(p.x / q) + "," + Math.round(p.y / q) + "," + Math.round(p.z / q);
      const o = seen.get(key);
      if (o === undefined) seen.set(key, k); else parent[find(k)] = find(o);
    });
  });
  const panes = new Map();
  let total = 0;
  all.forEach((t, k) => {
    const r = find(k);
    let c = panes.get(r);
    if (!c) panes.set(r, c = { tris: [], area: 0, ny: 0, nl: 0, ng: 0, u: 0, y: 0, x: 0, uMin: Infinity, uMax: -Infinity, yMin: Infinity });
    c.tris.push(t);
    const a = t.area;
    c.area += a; total += a;
    c.ny += t.ny * a; c.nl += Math.abs(t.n[lat]) * a; c.ng += Math.abs(t.n[axis]) * a;
    c.u += U(t.cen) * a; c.y += t.cen.y * a; c.x += (t.cen[lat] - center[lat]) * a;
    t.v.forEach((p) => { const u = U(p); if (u < c.uMin) c.uMin = u; if (u > c.uMax) c.uMax = u; if (p.y < c.yMin) c.yMin = p.y; });
  });
  const list = [...panes.values()].filter((c) => c.area > 0);
  list.forEach((c) => { for (const k of ["ny", "nl", "ng", "u", "y", "x"]) c[k] /= c.area; });

  // the window line: the lowest edge of any real window (a "real" pane is one
  // carrying a few percent of all the glass); glass centred below it is a lamp lens
  const big = list.filter((c) => c.area >= total * 0.04);
  const belt = big.length ? Math.min(...big.map((c) => c.yMin)) : -Infinity;

  const windows = [];
  list.forEach((c) => {
    if (c.y < belt) { c.zone = "lamp"; return; }
    c.side = c.nl >= 0.55; // faces sideways
    windows.push(c);
  });
  const ends = windows.filter((c) => !c.side);
  const gap = len * 0.08, real = total * 0.02;
  ends.forEach((c) => {
    const flat = c.ny >= 0.93;
    const ahead = ends.some((o) => o !== c && o.area >= real && o.u > c.u + gap);
    const behind = ends.some((o) => o !== c && o.area >= real && o.u < c.u - gap);
    c.zone = flat && ahead && behind ? "roof" : null;
  });
  // windshield / back window: the remaining end glass, by which end it sits at
  // (split at the midpoint between the foremost and rearmost of them)
  const endGlass = ends.filter((c) => !c.zone);
  if (endGlass.length) {
    const us = endGlass.filter((c) => c.area >= real).map((c) => c.u);
    const mid = us.length ? (Math.max(...us) + Math.min(...us)) / 2 : 0;
    const one = us.length && Math.max(...us) - Math.min(...us) < gap; // only one end pane found
    endGlass.forEach((c) => { c.zone = (one ? c.u >= 0 : c.u >= mid) ? "windshield" : "back"; });
  }
  // side glass, per side of the car: the foremost real pane is the front door
  // glass (plus anything level with or ahead of it); everything behind is rear
  [1, -1].forEach((sgn) => {
    const sides = windows.filter((c) => c.side && (c.x >= 0 ? 1 : -1) === sgn);
    if (!sides.length) return;
    const top = Math.max(...sides.map((c) => c.area));
    const lead = sides.filter((c) => c.area >= top * 0.25).sort((a, b) => b.u - a.u)[0];
    const cut = lead.uMin + (lead.uMax - lead.uMin) * 0.12;
    sides.forEach((c) => { c.zone = c.u >= cut ? "front" : "rear"; });
  });
  list.forEach((c) => c.tris.forEach((t) => { t.zone = c.zone || "rear"; }));
  return { perMesh, axis, frontSign };
}

function splitGlass(mesh, frame) {
  const { tris, pos, norm, uv } = frame.perMesh.get(mesh);
  const buckets = Object.fromEntries([...ZONES, ...EXTRA_GLASS].map((z) => [z, []]));
  tris.forEach((t) => buckets[t.zone].push(t.i));
  const build = (idxs) => {
    if (!idxs.length) return null;
    const p = [], nn = [], u = [];
    idxs.forEach((i) => {
      for (let j = i; j < i + 3; j++) {
        p.push(pos.getX(j), pos.getY(j), pos.getZ(j));
        nn.push(norm.getX(j), norm.getY(j), norm.getZ(j));
        if (uv) u.push(uv.getX(j), uv.getY(j));
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nn, 3));
    if (uv && u.length) g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2));
    return g;
  };
  return Object.fromEntries(Object.keys(buckets).map((z) => [z, build(buckets[z])]));
}

// ---------------------------------------------------------------- building preparation
// Architectural dioramas: locked isometric ortho camera + a furnished-interior
// view. All Glass_* meshes share one physical material driven by setBuildingFilm.
// ---------------------------------------------------------------- organic shaders
// Procedural grass / foliage / bark detail, injected into the standard
// material via onBeforeCompile — no texture assets, world-space noise so no
// UV dependence, and it inherits all scene lighting (sun, film dimming).
const ORGANIC_NOISE_GLSL = `
varying vec3 vOrganicWP;
varying float vOrganicNy;
float zh21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float zh31(vec3 p){ p = fract(p * vec3(127.1, 311.7, 74.7)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float zvn2(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(zh21(i), zh21(i + vec2(1.0, 0.0)), f.x),
             mix(zh21(i + vec2(0.0, 1.0)), zh21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float zvn3(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float c00 = mix(zh31(i), zh31(i + vec3(1.0, 0.0, 0.0)), f.x);
  float c10 = mix(zh31(i + vec3(0.0, 1.0, 0.0)), zh31(i + vec3(1.0, 1.0, 0.0)), f.x);
  float c01 = mix(zh31(i + vec3(0.0, 0.0, 1.0)), zh31(i + vec3(1.0, 0.0, 1.0)), f.x);
  float c11 = mix(zh31(i + vec3(0.0, 1.0, 1.0)), zh31(i + vec3(1.0, 1.0, 1.0)), f.x);
  return mix(mix(c00, c10, f.y), mix(c01, c11, f.y), f.z);
}
`;
const ORGANIC_FRAG = {
  lawn: `
    diffuseColor.rgb *= vec3(1.35, 1.42, 1.05);   // bright stylized ground under the blades
    float zpatch = zvn2(vOrganicWP.xz * 2.4) + 0.5 * zvn2(vOrganicWP.xz * 5.1);
    vec3 zdry = diffuseColor.rgb * vec3(1.30, 1.18, 0.62);
    diffuseColor.rgb = mix(diffuseColor.rgb, zdry, smoothstep(0.55, 1.15, zpatch) * 0.55);
    float zblade = zh21(floor(vOrganicWP.xz * 140.0));
    float zrow = zvn2(vOrganicWP.xz * vec2(34.0, 9.0));
    diffuseColor.rgb *= (0.80 + 0.34 * zblade) * (0.92 + 0.16 * zrow);
  `,
  foliage: `
    diffuseColor.rgb *= vec3(1.18, 1.30, 1.02);   // vivid friendly canopy
    // sun-kissed tops, shaded undersides — the clump cluster reads as one crown
    diffuseColor.rgb *= 0.86 + 0.30 * clamp(vOrganicNy, 0.0, 1.0);
    float zclump = zvn3(vOrganicWP * 7.0) + 0.5 * zvn3(vOrganicWP * 16.0);
    diffuseColor.rgb *= 0.68 + 0.45 * zclump;
    float zleaf = zh31(floor(vOrganicWP * 55.0));
    diffuseColor.rgb *= 0.90 + 0.20 * zleaf;
    diffuseColor.g *= 1.0 + 0.10 * (zclump - 0.75);
  `,
  bark: `
    float zgrain = zvn2(vec2(vOrganicWP.x * 14.0 + vOrganicWP.z * 14.0, vOrganicWP.y * 2.2));
    diffuseColor.rgb *= 0.78 + 0.4 * zgrain;
  `,
};

function patchOrganicMaterial(mat, kind) {
  if (!mat || mat.userData.organicKind === kind) return;
  mat.userData.organicKind = kind;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vOrganicWP;\nvarying float vOrganicNy;")
      .replace("#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvOrganicWP = (modelMatrix * vec4(transformed, 1.0)).xyz;" +
        "\nvOrganicNy = normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz).y;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + ORGANIC_NOISE_GLSL)
      .replace("#include <color_fragment>", "#include <color_fragment>\n" + ORGANIC_FRAG[kind]);
  };
  mat.customProgramCacheKey = () => "organic_" + kind;
  mat.needsUpdate = true;
}

const ORGANIC_MATS = [
  [/^Lawn$/i, "lawn"],
  [/^Grass_Blade/i, "lawn"],
  [/^Foliage/i, "foliage"],
  [/^Trunk$/i, "bark"],
];

function patchBuildingOrganics(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
      if (!m || !m.name) return;
      for (const [re, kind] of ORGANIC_MATS) {
        if (re.test(m.name)) { patchOrganicMaterial(m, kind); break; }
      }
    });
  });
}

// ---------------------------------------------------------------- instanced grass
// Indie-game turf: one curved blade drawn tens of thousands of times via
// InstancedMesh (single draw call). Per-instance height/rotation/lean/tint,
// root-to-tip gradient and wind sway in the shader. Standard-material base
// so it inherits the sun, shadows, and the film's interior dimming.
const GRASS_DENSITY = 3800;   // blades per world m² of lawn
const GRASS_MAX = 60000;      // hard cap across all lawns

function makeBladeGeometry() {
  // tapered 4-segment strip, height 1 (instance scale sets real height),
  // gentle forward bend so blades read curved, not razor-flat
  const widths = [1.0, 0.82, 0.55, 0.28, 0.0];
  const bend = [0, 0.06, 0.18, 0.34, 0.52];
  const pos = [], norm = [], idx = [];
  widths.forEach((w, i) => {
    const y = i / (widths.length - 1);
    const half = 0.5 * w;
    pos.push(-half, y, bend[i], half, y, bend[i]);
    norm.push(0, 0.25, 1, 0, 0.25, 1);
  });
  for (let i = 0; i < widths.length - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
  g.setIndex(idx);
  return g;
}

function grassMaterial() {
  if (!state.grassTime) state.grassTime = { value: 0 };
  const m = new THREE.MeshStandardMaterial({
    color: 0x63a226, roughness: 0.85, side: THREE.DoubleSide, name: "Grass_Instanced",
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uGrassTime = state.grassTime;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        uniform float uGrassTime;
        varying float vBladeH;
        varying float vBladeTint;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vBladeH = position.y;
        vec2 iPos = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        vBladeTint = fract(sin(dot(iPos, vec2(12.9898, 78.233))) * 43758.5453);
        float sway = sin(uGrassTime * 1.9 + iPos.x * 5.1 + iPos.y * 3.7) * 0.5
                   + sin(uGrassTime * 3.1 + iPos.y * 8.3) * 0.25;
        transformed.x += vBladeH * vBladeH * sway * 0.09;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying float vBladeH;
        varying float vBladeTint;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        diffuseColor.rgb *= 0.74 + 0.36 * vBladeH;               // soft roots, lit tips
        diffuseColor.rgb *= 0.82 + 0.36 * vBladeTint;            // per-blade variation
        diffuseColor.g *= 1.0 + 0.14 * (vBladeTint - 0.5);       // subtle hue drift
        diffuseColor.rgb = mix(diffuseColor.rgb,
          diffuseColor.rgb * vec3(1.18, 1.08, 0.62), smoothstep(0.75, 1.0, vBladeTint) * 0.5);`);
  };
  m.customProgramCacheKey = () => "grass_instanced";
  return m;
}

function buildInstancedGrass(root) {
  root.updateMatrixWorld(true);
  const lawns = [], blockers = [];
  const BLOCK_RE = /Pool_|Deck|Lounger|Umbrella|SideTable|Bloom|Bed_Soil|Hedge|Bench|Planter|Path|Trunk|Stepper|Stone/i;
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (/^Lawn/.test(o.name)) lawns.push(new THREE.Box3().setFromObject(o));
    else if (BLOCK_RE.test(o.name)) blockers.push(new THREE.Box3().setFromObject(o));
  });
  if (!lawns.length) return;

  let total = 0;
  const areas = lawns.map((b) => {
    const a = Math.max(0, (b.max.x - b.min.x) * (b.max.z - b.min.z));
    total += a;
    return a;
  });
  const budget = Math.min(GRASS_MAX, Math.round(total * GRASS_DENSITY));

  const mesh = new THREE.InstancedMesh(makeBladeGeometry(), grassMaterial(), budget);
  mesh.name = "Grass_Blades";
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const M = new THREE.Matrix4(), P = new THREE.Vector3();
  const Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler();
  let n = 0;
  lawns.forEach((b, li) => {
    const count = Math.round(budget * areas[li] / total);
    const topY = b.max.y + 0.001;
    for (let i = 0; i < count && n < budget; i++) {
      const x = b.min.x + Math.random() * (b.max.x - b.min.x);
      const z = b.min.z + Math.random() * (b.max.z - b.min.z);
      let blocked = false;
      for (const k of blockers) {
        if (x >= k.min.x && x <= k.max.x && z >= k.min.z && z <= k.max.z &&
            topY >= k.min.y - 0.15 && topY <= k.max.y + 0.6) { blocked = true; break; }
      }
      if (blocked) continue;
      P.set(x, topY, z);
      E.set((Math.random() - 0.5) * 0.22, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.22);
      Q.setFromEuler(E);
      const h = 0.024 + Math.random() * 0.028;               // world-space blade height (manicured)
      S.set(0.011 + Math.random() * 0.008, h, h);            // bend curve scales with height
      M.compose(P, Q, S);
      mesh.setMatrixAt(n++, M);
    }
  });
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  root.add(mesh);   // child of the diorama root: unloads with it automatically
  // world-space placement must not be re-transformed by the root's scale
  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(root.matrixWorld).invert();
  mesh.matrixWorldNeedsUpdate = true;
}

function prepareBuilding(root) {
  patchBuildingOrganics(root);
  const glassMeshes = [];
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0.0, roughness: 0.06, transmission: 1.0,
  });
  glass.name = "Building_Glass_Live";
  root.traverse((o) => {
    if (!o.isMesh) return;
    const matNames = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => m && m.name || "").join(" ");
    if (GLASS_RE.test(o.name) || GLASS_RE.test(matNames)) {
      o.material = glass;
      o.castShadow = false;
      glassMeshes.push(o);
    } else {
      o.castShadow = true;
      o.receiveShadow = true;  // building self-shadowing: sunlight raking a
    }                          // room/facade is what makes it read as real
  });
  // fit the diorama into the studio (shadow rig covers ~±4.5m)
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const scale = 5.2 / Math.max(size.x, size.z);
  root.scale.setScalar(scale);
  const box2 = new THREE.Box3().setFromObject(root);
  const center = box2.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= box2.min.y;
  buildInstancedGrass(root);   // after scale/center: scatter uses world-space lawns
  return {
    building: true,
    buildingGlass: glass,
    glassMeshes,
    camNode: root.getObjectByName("InteriorCam") || null,
    targetNode: root.getObjectByName("InteriorTarget") || null,
    bodyMats: [], zoneMats: null,
    zoneMeshes: Object.fromEntries(ZONES.map((z) => [z, []])),
    hasBakedShadow: false,
  };
}

// Vertical daylight-sky gradient shown behind the glass in interior view —
// gives the outside world depth and makes the film's darkening readable.
function buildingSky() {
  if (state.buildingSkyTex) return state.buildingSkyTex;
  const c = document.createElement("canvas");
  c.width = 2; c.height = 512;
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, "#8fbede");
  g.addColorStop(0.45, "#cde3f0");
  g.addColorStop(0.62, "#e9f1f2");
  g.addColorStop(1, "#eef2ec");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 2, 512);
  state.buildingSkyTex = new THREE.CanvasTexture(c);
  state.buildingSkyTex.colorSpace = THREE.SRGBColorSpace;
  return state.buildingSkyTex;
}

// dial the studio env map's contribution on all building materials — full
// strength outside (diorama sparkle), dimmed inside so the sun reads
function setBuildingEnvIntensity(v) {
  if (!state.carRoot) return;
  state.carRoot.traverse((o) => {
    if (o.isMesh && o.material && o.material.envMapIntensity != null &&
        o.material !== (state.buildingPrep && state.buildingPrep.buildingGlass)) {
      o.material.envMapIntensity = v;
      o.material.needsUpdate = false;
    }
  });
}

function applyBuildingView(view) {
  if (!state.buildingPrep || !state.carRoot) return;
  state.buildingView = view;
  state.carRoot.updateMatrixWorld(true);
  // The car-studio rig lights from above/sides, so building interiors are
  // shadowed cavities — downward faces (ceilings) read as black voids without
  // a hemisphere bounce.
  if (!state.buildingHemi) {
    // groundColor is what ceilings (downward faces) receive — keep it near-
    // white with only a hint of warmth or plaster ceilings render taupe
    state.buildingHemi = new THREE.HemisphereLight(0xffffff, 0xeae5dc, 0.5);
    state.scene.add(state.buildingHemi);
  }
  state.buildingHemi.visible = true;
  if (state.renderer) state.renderer.toneMappingExposure = 1.12; // bright stylized look
  // soft interior fill: warms the room without the specular blowout a strong
  // near-camera point light causes
  if (!state.interiorFill) {
    state.interiorFill = new THREE.PointLight(0xfff2e0, 6, 12, 1.9);
    state.interiorFill.visible = false;
    state.scene.add(state.interiorFill);
  }
  if (view === "interior" && state.buildingPrep.camNode) {
    // enough ambient that shadows stay soft, low enough that they exist
    state.buildingHemi.intensity = 0.46;
    state.scene.background = buildingSky();
    const cam = state.persCam;
    cam.fov = 58;
    cam.near = 0.05;
    state.buildingPrep.camNode.getWorldPosition(cam.position);
    const tgt = new THREE.Vector3();
    if (state.buildingPrep.targetNode) state.buildingPrep.targetNode.getWorldPosition(tgt);
    cam.lookAt(tgt);
    cam.updateProjectionMatrix();
    state.camera = cam;
    // sun: key light outside beyond the glass, high and off-axis, raking INTO
    // the room so furniture throws real shadows across the floor
    if (state.keyLight) {
      const out = tgt.clone().sub(cam.position);
      out.y = 0;
      out.normalize();
      const side = new THREE.Vector3(-out.z, 0, out.x); // lateral offset -> diagonal rake
      // LOW sun (≈20° elevation): any higher and the roof shadow-caster blocks
      // it — direct light must slip under the eave through the glass wall
      state.keyLight.position.copy(tgt)
        .addScaledVector(out, 5.5)
        .addScaledVector(side, 2.5)
        .add(new THREE.Vector3(0, 2.3, 0));
      state.keyLight.target.position.copy(cam.position).setY(0);
      state.keyLight.target.updateMatrixWorld();
      // the room is near-white from env+ambient already: the sun needs real
      // headroom to read as light, and the flat studio env must yield to it
      state.keyLight.intensity = 3.0;
      state.keyLight.shadow.radius = 4;   // crisper sun shadows indoors
      if (state.renderer) state.renderer.shadowMap.needsUpdate = true;
    }
    setBuildingEnvIntensity(0.45);
    state.interiorFill.intensity = 2;
    state.interiorFill.position.copy(cam.position).add(new THREE.Vector3(0, 0.5, 0));
    state.interiorFill.visible = true;
    interiorDaylight(); // the selected film scales the rig from these baselines
  } else {
    state.buildingHemi.intensity = 0.62;
    state.scene.background = new THREE.Color(0xf2f3f5);
    if (state.keyLight) {
      state.keyLight.intensity = 1.35;
      state.keyLight.shadow.radius = 9;
    }
    setBuildingEnvIntensity(1.0);
    state.interiorFill.visible = false;
    const box = new THREE.Box3().setFromObject(state.carRoot);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const cam = state.orthoCam;
    const d = state.buildingIsoDir || [1, 0.62, -1];
    const dir = new THREE.Vector3(d[0], d[1], d[2]).normalize();
    // key light fronts the shown facades (cars restore it in restoreCarCamera)
    if (state.keyLight) {
      state.keyLight.position.set(Math.sign(d[0]) * 5, 7, Math.sign(d[2]) * 4);
      state.keyLight.target.position.set(0, 0, 0);
      state.keyLight.target.updateMatrixWorld();
    }
    if (state.renderer) state.renderer.shadowMap.needsUpdate = true; // key moved
    cam.position.copy(center).addScaledVector(dir, 16);
    cam.lookAt(center.x, center.y * 0.92, center.z);
    state.orthoHeight = Math.max(size.y * 1.3, Math.max(size.x, size.z) * 0.95);
    state.orthoWidth = Math.max(size.x, size.z) * 1.04;
    cam.near = 0.1; cam.far = 60;
    state.camera = cam;
  }
  resize();
}

function restoreCarCamera() {
  if (state.interiorFill) state.interiorFill.visible = false;
  if (state.buildingHemi) state.buildingHemi.visible = false;
  if (state.scene && !state.scene.fog) state.scene.fog = new THREE.Fog(0xf2f3f5, 10, 26);
  if (state.keyLight) {
    state.keyLight.shadow.radius = 9;
    state.keyLight.position.set(KEY_POS[0], KEY_POS[1], KEY_POS[2]);
    state.keyLight.target.position.set(0, 0, 0);
    state.keyLight.target.updateMatrixWorld();
  }
  applyEnvironment(state.envId || "gray"); // restore the chosen studio set (bg/fog/exposure/rig)
  if (state.renderer) state.renderer.shadowMap.needsUpdate = true; // key moved
  const cam = state.persCam;
  cam.fov = 38;
  cam.near = 0.1;
  cam.position.set(-5.0, 1.35, 2.2);
  cam.updateProjectionMatrix();
  state.camera = cam;
  if (state.controls) {
    state.controls.object = cam;
    state.controls.enabled = true;
    state.controls.target.set(0, 0.6, 0);
    state.controls.update();
  }
  resize();
}

// ---------------------------------------------------------------- car preparation
function prepareCar(root, cfg) {
  if (cfg && cfg.building) return prepareBuilding(root);
  const zoneMats = Object.fromEntries(ZONES.map((z) => [z, glassMat("Glass_" + z)]));
  const zoneMeshes = Object.fromEntries(ZONES.map((z) => [z, []]));
  const bodyMats = [];
  const exactPaintMats = [];
  const heuristicPaintMats = [];
  const glassMeshes = [];
  let hasBakedShadow = false;

  let carAxis = { axis: "z", frontSign: 1 }; // refined by the glass analysis when it runs
  const zones = cfg.glassZones;
  const zoneOf = (o) => {
    if (!zones) return null;
    const names = [o.name, o.parent && o.parent.name].filter(Boolean);
    for (const [zone, list] of Object.entries(zones)) {
      if (names.some((nm) => list.some((z) => nm === z || nm.startsWith(z)))) return zone;
    }
    return null;
  };

  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const matNames = mats.map((m) => m && m.name || "").join(" ");
    if (/shadow/i.test(o.name) || /shadow/i.test(matNames)) { hasBakedShadow = true; return; }
    const zone = zoneOf(o);
    if (zone && zoneMats[zone]) {
      o.material = zoneMats[zone];
      zoneMeshes[zone].push(o);
      return;
    }
    if (!zones && (GLASS_RE.test(o.name) || GLASS_RE.test(matNames))
        && !(NOT_GLASS_RE.test(o.name) || NOT_GLASS_RE.test(matNames))) { glassMeshes.push(o); return; }
    mats.forEach((m) => {
      if (!m || !m.color || bodyMats.includes(m)) return;
      const nm = m.name || "";
      if (PAINT_EXACT_RE.test(nm)) exactPaintMats.push(m);
      else if (BODY_RE.test(nm) && !NOT_PAINT_RE.test(nm)) heuristicPaintMats.push(m);
    });
  });

  // bodywork casts the studio key-light shadow; glass panes don't (a full
  // glasshouse shadow reads as a solid block on the floor)
  const glassSet = new Set([...glassMeshes, ...Object.values(zoneMeshes).flat()]);
  root.traverse((o) => {
    if (o.isMesh) o.castShadow = !glassSet.has(o);
  });

  // tier 1 beats tier 2: when the model ships the Body_Paint contract, ONLY it
  // is paintable — heuristic name-matches (e.g. "Car_Paint_2" roof accents)
  // stay their factory color.
  for (const m of (exactPaintMats.length ? exactPaintMats : heuristicPaintMats)) {
    bodyMats.push(adoptPaint(root, m));
  }
  if (cfg && cfg.paint) bodyMats.forEach((m) => Object.assign(m, cfg.paint)); // per-car paint tuning

  // Paint fallback: no material name matched — take the largest-surface-area
  // colored materials (the body shell dominates every car's exterior area).
  if (!bodyMats.length) {
    const area = new Map();
    const pa = new THREE.Vector3(), pb = new THREE.Vector3(), pc = new THREE.Vector3();
    root.traverse((o) => {
      if (!o.isMesh || glassMeshes.includes(o)) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const m = mats[0];
      if (!m || !m.color) return;
      const g = o.geometry;
      const pos = g.getAttribute("position");
      if (!pos) return;
      let a = 0;
      const idx = g.index;
      const count = idx ? idx.count : pos.count;
      const step = Math.max(3, Math.floor(count / 3000) * 3); // sample large meshes
      for (let i = 0; i + 2 < count; i += step) {
        const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
        pa.fromBufferAttribute(pos, i0); pb.fromBufferAttribute(pos, i1); pc.fromBufferAttribute(pos, i2);
        pb.sub(pa); pc.sub(pa);
        a += pb.cross(pc).length() / 2 * (step / 3);
      }
      area.set(m, (area.get(m) || 0) + a);
    });
    const ranked = [...area.entries()].sort((x, y) => y[1] - x[1]);
    if (ranked.length) {
      const top = ranked[0][1];
      ranked.filter(([, a]) => a > top * 0.5).slice(0, 2).forEach(([m]) => {
        bodyMats.push(adoptPaint(root, m));
      });
    }
  }

  // No named zones: split generic glass meshes into the four zones by geometry,
  // classified against ONE shared frame computed over all glass together.
  if (glassMeshes.length) {
    // a panoramic roof is dark factory privacy glass; lamp lenses stay clear
    const extraGlass = { roof: glassMat("Glass_roof"), lamp: glassMat("Glass_lamp") };
    extraGlass.roof.color.setRGB(0.2, 0.21, 0.22);
    const frame = analyzeGlass(glassMeshes);
    carAxis = { axis: frame.axis, frontSign: frame.frontSign };
    glassMeshes.forEach((glass) => {
      const parts = splitGlass(glass, frame);
      const parent = glass.parent;
      [...ZONES, ...EXTRA_GLASS].forEach((z) => {
        const g = parts[z];
        if (!g) return;
        const mesh = new THREE.Mesh(g, zoneMats[z] || extraGlass[z]);
        mesh.position.copy(glass.position); mesh.rotation.copy(glass.rotation); mesh.scale.copy(glass.scale);
        parent.add(mesh);
        if (zoneMeshes[z]) zoneMeshes[z].push(mesh); // roof / lamp glass isn't a tint zone
      });
      parent.remove(glass);
    });
  }

  applyFinishes(root, cfg, bodyMats);
  // interior materials: declared per model, else by name
  const cabinMats = [];
  const cabinNames = cfg && cfg.cabin;
  root.traverse((o) => {
    if (!o.isMesh) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
      if (!m || !m.emissive || cabinMats.includes(m) || bodyMats.includes(m)) return;
      const nm = m.name || "";
      if (cabinNames ? !cabinNames.includes(nm) : !/interior|seat|dashboard|upholst|leather|cabin/i.test(nm)) return;
      if (m.map) { m.emissiveMap = m.map; m.emissive.setScalar(1); } else m.emissive.copy(m.color);
      m.userData.cabin = true;
      m.needsUpdate = true;
      cabinMats.push(m);
    });
  });
  normalizeCar(root);
  bodyMats.forEach(installPPF);
  const ppfFrame = measureForPPF(root, bodyMats, zoneMeshes, carAxis);
  // unpainted mirror caps: nothing to film there, and on a wide-hipped body the
  // mirror rule would catch the door's shoulder instead
  if (ppfFrame && cfg && cfg.ppfMirrors === false) ppfFrame.mirror = 99;
  return { bodyMats, zoneMats, zoneMeshes, hasBakedShadow, cabinMats, ppfFrame };
}

// ---------------------------------------------------------------- brand plates
// Branded license plates: canvas-drawn from window.PLATE_STYLE (set by app.js
// from the active brand config), mounted by raycasting the bumper/tailgate at
// per-car heights. Plates live in state.plateGroup (world space), rebuilt on
// every car load.
function plateTexture(style) {
  const c = document.createElement("canvas");
  c.width = 640; c.height = 320;
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  let img = null;
  if (style.logo) { img = new Image(); img.src = style.logo; }
  const draw = () => {
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, 640, 320);
    const r = 34;
    ctx.beginPath();
    ctx.roundRect(4, 4, 632, 312, r);
    ctx.fillStyle = style.bg;
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = style.border;
    ctx.beginPath();
    ctx.roundRect(18, 18, 604, 284, r - 12);
    ctx.stroke();
    // mounting bolts
    ctx.fillStyle = "rgba(0,0,0,.28)";
    for (const bx of [96, 544]) { ctx.beginPath(); ctx.arc(bx, 46, 9, 0, 7); ctx.fill(); }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (img && img.complete && img.naturalWidth) {
      // real brand mark, contained; tagline below
      const bw = 480, bh = style.sub ? 140 : 190, by = style.sub ? 62 : 66;
      const s = Math.min(bw / img.naturalWidth, bh / img.naturalHeight);
      const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
      ctx.drawImage(img, 320 - dw / 2, by + (bh - dh) / 2, dw, dh);
    } else {
      // fallback: brand text, shrunk to fit
      ctx.fillStyle = style.fg;
      let px = 118;
      do {
        ctx.font = `700 ${px}px ${style.font}`;
        if (ctx.measureText(style.text).width <= 540) break;
        px -= 6;
      } while (px > 40);
      ctx.fillText(style.text, 320, style.sub ? 150 : 164);
    }
    if (style.sub) {
      ctx.fillStyle = style.fg;
      ctx.font = `600 30px ${style.font}`;
      ctx.globalAlpha = 0.72;
      ctx.fillText(style.sub, 320, 252);
      ctx.globalAlpha = 1;
    }
    tex.needsUpdate = true;
  };
  draw();
  if (img) { img.onload = draw; }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw); // redraw once webfonts land
  return tex;
}

function clearPlates() {
  const g = state.plateGroup;
  if (!g) return;
  [...g.children].forEach((m) => {
    g.remove(m);
    m.geometry && m.geometry.dispose();
    if (m.material) { m.material.map && m.material.map.dispose(); m.material.dispose(); }
  });
}

function addPlates(cfg, prep) {
  clearPlates();
  const style = window.PLATE_STYLE;
  window.__plateDebug = { style: !!style, cfgPlates: !!cfg.plates, group: !!state.plateGroup, root: !!state.carRoot, hits: [] };
  if (!style || !cfg.plates || !state.plateGroup || !state.carRoot) return;
  state.carRoot.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(state.carRoot);
  const size = box.getSize(new THREE.Vector3());
  const L = size.x >= size.z ? "x" : "z";
  const centroid = (meshes) => {
    if (!meshes || !meshes.length) return null;
    const b = new THREE.Box3();
    meshes.forEach((m) => b.expandByObject(m));
    return b.getCenter(new THREE.Vector3());
  };
  const ws = centroid(prep.zoneMeshes.windshield);
  const bk = centroid(prep.zoneMeshes.back);
  const frontSign = ws && bk ? (Math.sign(ws[L] - bk[L]) || 1) : 1;

  const bodyTargets = [];
  state.carRoot.traverse((o) => { if (o.isMesh) bodyTargets.push(o); });

  for (const side of ["front", "rear"]) {
    const spec = cfg.plates[side];
    if (!spec) continue;
    const dir = side === "front" ? frontSign : -frontSign;
    const origin = new THREE.Vector3(0, spec.y, 0);
    origin[L] = dir * 3.4;
    const rayDir = new THREE.Vector3(0, 0, 0);
    rayDir[L] = -dir;
    state.raycaster.set(origin, rayDir);
    const hit = state.raycaster.intersectObjects(bodyTargets, false)[0];
    window.__plateDebug.hits.push({ side, L, dir, origin: origin.toArray().map((v) => +v.toFixed(2)), hit: hit ? hit.point.toArray().map((v) => +v.toFixed(2)) : null });
    if (!hit) continue;
    let n = hit.face
      ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
      : rayDir.clone().negate();
    if (n.dot(rayDir) > 0) n.negate();
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(spec.w, spec.w / 2),
      new THREE.MeshStandardMaterial({
        map: plateTexture(style), roughness: 0.5, metalness: 0.1,
        transparent: true, alphaTest: 0.5,
      })
    );
    mesh.position.copy(hit.point).addScaledVector(n, 0.013);
    mesh.up.set(0, 1, 0);
    mesh.lookAt(mesh.position.clone().add(n)); // +Z to the surface normal, world-up kept (no mirror/roll)
    mesh.name = "Plate_" + side;
    state.plateGroup.add(mesh);
  }
}

function normalizeCar(root) {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const scale = 4.5 / Math.max(size.x, size.z);
  root.scale.setScalar(scale);
  const box2 = new THREE.Box3().setFromObject(root);
  const center = box2.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= box2.min.y;
}

function disposeRoot(root) {
  if (!root) return;
  state.scene.remove(root);
  const disposedMats = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry && o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      if (!m || disposedMats.has(m)) return;
      disposedMats.add(m);
      // dispose every texture slot the material holds
      Object.values(m).forEach((v) => { if (v && v.isTexture) v.dispose(); });
      m.dispose();
    });
  });
}

function disposeCar() {
  if (!state.carRoot) return;
  disposeRoot(state.carRoot);
  state.carRoot = null;
  state.carReady = false;
}

// Real automotive paint is two layers: a pigmented (lightly metallic) base
// and a glossy clear coat on top that carries the crisp studio reflections.
// The single satin layer read as plastic. Swap every paint material for a
// physical one (same colour/maps) everywhere the model uses it.
function adoptPaint(root, src) {
  const m = new THREE.MeshPhysicalMaterial({
    color: src.color ? src.color.clone() : new THREE.Color(0x222222),
    metalness: 0.3, roughness: 0.44,
    clearcoat: 1.0, clearcoatRoughness: 0.06,
    envMapIntensity: 1.0,
  });
  m.name = src.name;
  if (src.normalMap) { m.normalMap = src.normalMap; m.normalScale.copy(src.normalScale); }
  if (src.aoMap) { m.aoMap = src.aoMap; m.aoMapIntensity = src.aoMapIntensity; }
  m.side = src.side;
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) o.material = o.material.map((x) => (x === src ? m : x));
    else if (o.material === src) o.material = m;
  });
  src.dispose();
  return m;
}

// Paint finishes, per swatch. A solid colour is pigment under a clear coat:
// the base has no sheen of its own (specularIntensity 0), so the colour stays
// deep and the clear coat alone carries the reflections — a satin sheen on the
// base read as a milky veil over reds and blues. Metallics reflect through the
// colour (metalness tints the reflection) for the flop of real metallic paint.
// "classic" is the original lightly-metallic setup, kept for black.
const PAINT_FINISH = {
  solid:    { metalness: 0,    roughness: 0.5,  specularIntensity: 0 },
  metallic: { metalness: 0.65, roughness: 0.38, specularIntensity: 0 },
  classic:  { metalness: 0.3,  roughness: 0.44, specularIntensity: 1 },
};
function applyPaint() {
  const p = state.paint;
  if (!p) return;
  const f = PAINT_FINISH[p.finish] || PAINT_FINISH.classic;
  state.bodyMats.forEach((m) => {
    m.color.set(p.hex);
    Object.assign(m, f);
    if (state.carPaint) Object.assign(m, state.carPaint); // per-car tuning wins
  });
}

// Finishes the models get wrong. Untextured tyres are near-black satin
// rubber (mid-gray reads as plastic), chrome is a true mirror, painted alloy
// wheels carry a clear coat, Shadow Line trim is piano black. Textured parts
// (e.g. the X5's rims/tyres) are left alone — their maps already read right.
const FINISH = {
  tire: { color: 0x141416, metalness: 0, roughness: 0.8, envMapIntensity: 0.7 },
  chrome: { color: 0xeef0f3, metalness: 1, roughness: 0.04, envMapIntensity: 1 },
  alloy: { physical: true, color: 0xcfd2d7, metalness: 1, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04 },
  pianoBlack: { physical: true, color: 0x0a0b0c, metalness: 0, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03 },
  // brakes split out of the truck's chrome wheel (modeling/wheel_ao.py): a
  // machined iron disc and a black caliper read as separate parts behind the spokes
  rotor: { color: 0x75787c, metalness: 0.85, roughness: 0.42, envMapIntensity: 0.8 },
  caliperDark: { color: 0x1c1d20, metalness: 0.15, roughness: 0.5 },
};
function applyFinish(root, src, key) {
  const f = FINISH[key];
  if (!f) return;
  let m = src;
  if (f.physical && !src.isMeshPhysicalMaterial) {
    m = new THREE.MeshPhysicalMaterial();
    m.name = src.name;
    if (src.normalMap) { m.normalMap = src.normalMap; m.normalScale.copy(src.normalScale); }
    if (src.aoMap) m.aoMap = src.aoMap;
    m.vertexColors = src.vertexColors; // baked wheel occlusion (COLOR_0)
    m.side = src.side;
    root.traverse((o) => {
      if (!o.isMesh) return;
      if (Array.isArray(o.material)) o.material = o.material.map((x) => (x === src ? m : x));
      else if (o.material === src) o.material = m;
    });
  }
  m.map = null;
  m.metalnessMap = null;
  m.roughnessMap = null;
  for (const k of ["metalness", "roughness", "envMapIntensity", "clearcoat", "clearcoatRoughness"]) if (k in f) m[k] = f[k];
  m.color.setHex(f.color);
  m.needsUpdate = true;
}
function applyFinishes(root, cfg, bodyMats) {
  const seen = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m && !bodyMats.includes(m)) seen.add(m); });
  });
  const explicit = (cfg && cfg.mats) || {};
  seen.forEach((m) => {
    const nm = m.name || "";
    let key = explicit[nm];
    if (!key && !m.map && /tire|tyre/i.test(nm)) key = "tire";
    else if (!key && !m.map && /chrome/i.test(nm) && m.metalness > 0.8) key = "chrome";
    if (key) applyFinish(root, m, key);
  });
}

// ---------------------------------------------------------------- paint protection film
// PPF simulator: the paint shader itself decides, per pixel, whether a film
// covers that spot (so coverage edges are clean lines, not jagged triangles)
// and renders the film's finish there — clear gloss, satin matte, or a colour
// film (piano black, satin black, gunmetal, carbon weave). Coverage packages
// are the trade's own: partial front, full front, track pack, full vehicle,
// plus hood/roof/mirror accents for the color films. All masks are measured
// from the car's own geometry (measureForPPF), never hard-coded per model.
const PPF_MODES = { partial: 1, front: 2, track: 3, vehicle: 4, accents: 5 };
const PPF_FINISH = {
  // rough / metal < 0 = keep the paint's own; cc = clear-coat amount, ccr = its roughness;
  // spec = base-coat specular scale (< 0 keeps the paint's): colour films carry their
  // gloss in the top coat — a white base sheen turned piano black into dark gray.
  // rest = coverage wash left on after the selection flash: none — the car shows
  // what it will really look like (clear film is invisible; hold-to-highlight shows it)
  gloss:     { rough: -1, metal: -1, cc: 1.0, ccr: 0.03, spec: -1, color: null, rest: 0 },
  matte:     { rough: 0.6, metal: -1, cc: 0.14, ccr: 0.55, spec: -1, color: null, rest: 0 },
  blak:      { rough: 0.12, metal: 0.0, cc: 1.0, ccr: 0.03, spec: 0, color: 0x030304, rest: 0 },
  matteblak: { rough: 0.72, metal: 0.0, cc: 0.08, ccr: 0.6, spec: 0.35, color: 0x0b0b0c, rest: 0 },
  gunmetal:  { rough: 0.5, metal: 0.3, cc: 0.12, ccr: 0.5, spec: 0.6, color: 0x50555b, rest: 0 },
  carbon:    { rough: 0.34, metal: 0.15, cc: 1.0, ccr: 0.04, spec: 0.2, color: 0x0e0e0f, rest: 0, pattern: 1 },
};
// Clear films: a coverage highlight stays on so the shopper sees exactly where
// the film goes (the film itself is invisible). It is a clean, flat highlight
// layer in the highlight colour with a crisp boundary — no pattern, no edge
// line. Colour films show their own finish instead. (The shader also has a
// glancing-angle term and hatch / honeycomb / dot textures, all off.)
let PPF_HIGHLIGHT = 0.2;   // layer opacity
let PPF_FRES = 0;          // 0 = flat layer, 1 = all at glancing angles
let PPF_TEX = 0, PPF_TEX_K = 0; // texture style (3 hatch, 1 honeycomb, 2 dots) and its strength
const ppfU = {
  ppfMode: { value: 0 },
  ppfA: { value: new THREE.Vector4(0, 1, 1.4, 0.6) },       // axis is x?, front sign, partial edge, door edge
  ppfB: { value: new THREE.Vector4(0.3, 0.9, 1.2, 0.95) },  // rocker top, beltline, roof line, mirror reach
  ppfFin: { value: new THREE.Vector4(-1, -1, 1, 0.03) },
  ppfCol: { value: new THREE.Vector4(0, 0, 0, 0) },
  ppfAccent: { value: new THREE.Color(0x35b6ff) },
  ppfHL: { value: 0 },
  ppfEdge: { value: 0 },
  ppfPattern: { value: 0 },
  ppfC2: { value: new THREE.Vector4(0.7, -1, 0, 0) },       // hood half-width, base specular scale, fresnel, texture strength
  ppfPx: { value: 1 },                                        // device pixel ratio (screen-space hatch)
};
const PPF_FRAG_HEAD = `
varying vec3 vPpfP; varying vec3 vPpfN;
uniform float ppfMode; uniform vec4 ppfA; uniform vec4 ppfB; uniform vec4 ppfFin; uniform vec4 ppfCol;
uniform vec3 ppfAccent; uniform float ppfHL; uniform float ppfEdge; uniform float ppfPattern; uniform vec4 ppfC2; uniform float ppfPx;
float ppfC = 0.0; float ppfE = 0.0;
void ppfCover() {
  if (ppfMode < 0.5) return;
  vec3 P = vPpfP; vec3 N = normalize(vPpfN);
  float u = (ppfA.x > 0.5 ? P.x : P.z) * ppfA.y;      // along the car, + toward the nose
  float lat = abs(ppfA.x > 0.5 ? P.z : P.x);
  float aa = 0.004, ln = 0.011;
  // mirror caps: beyond the door skin, at beltline height, just behind the A-pillar base
  float mir = smoothstep(ppfB.w, ppfB.w + aa, lat) * step(ppfB.y - 0.1, P.y) * step(P.y, ppfB.y + 0.34)
            * step(ppfA.w - 0.8, u) * step(u, ppfA.w + 0.3);
  float part = smoothstep(ppfA.z - aa, ppfA.z + aa, u);
  float front = smoothstep(ppfA.w - aa, ppfA.w + aa, u);
  float rock = 1.0 - smoothstep(ppfB.x - aa, ppfB.x + aa, P.y);
  float eP = 1.0 - smoothstep(0.0, ln, abs(u - ppfA.z));
  float eF = 1.0 - smoothstep(0.0, ln, abs(u - ppfA.w));
  float eR = 1.0 - smoothstep(0.0, ln, abs(P.y - ppfB.x));
  if (ppfMode < 1.5) { ppfC = max(part, mir); ppfE = eP; }
  else if (ppfMode < 2.5) { ppfC = max(front, mir); ppfE = eF; }
  else if (ppfMode < 3.5) { ppfC = max(max(front, mir), rock); ppfE = max(eF * step(ppfB.x, P.y), eR * step(u, ppfA.w)); }
  else if (ppfMode < 4.5) { ppfC = 1.0; }
  else {
    float hood = front * smoothstep(0.42, 0.6, N.y) * (1.0 - smoothstep(ppfC2.x - aa, ppfC2.x + aa, lat));   // the hood panel, not the fender tops
    float roof = smoothstep(ppfB.z - aa, ppfB.z + aa, P.y) * smoothstep(0.3, 0.5, N.y);
    ppfC = max(max(hood, roof), mir);
  }
}
// coverage texture for clear films. Style 3 = diagonal hatch in screen space —
// the familiar "this area is selected" stripe, the same width and angle at any
// zoom. Styles 1 (honeycomb) and 2 (dot grid) live in the car's own space
// (triplanar by the dominant normal), faded out before they can moire.
float ppfTexture(float style) {
  if (style < 0.5) return 0.0;
  if (style > 2.5) {
    float c = (gl_FragCoord.x + gl_FragCoord.y) / (ppfPx * 12.0);
    float f = abs(fract(c) - 0.5);                 // 0 mid-stripe, 0.5 mid-gap
    float fw = fwidth(c);
    return 1.0 - smoothstep(0.17 - fw, 0.17 + fw, f);
  }
  vec3 an = abs(normalize(vPpfN));
  vec2 q = (an.y > 0.6 ? vPpfP.xz : (an.x > an.z ? vPpfP.zy : vPpfP.xy)) * 16.0;
  float v;
  if (style < 1.5) {
    vec2 r = vec2(1.0, 1.7320508), h = r * 0.5;
    vec2 a = mod(q, r) - h, b = mod(q - h, r) - h;
    vec2 g = dot(a, a) < dot(b, b) ? a : b;
    vec2 k = abs(g);
    float d = 0.5 - max(dot(k, vec2(0.5, 0.8660254)), k.x);   // 0 on the cell edge
    float fw = fwidth(d);
    v = 1.0 - smoothstep(fw * 0.6, fw * 1.8, d);
    v *= clamp(1.6 - fw * 9.0, 0.0, 1.0);
  } else {
    vec2 g = fract(q) - 0.5;
    float d = length(g) - 0.13;
    float fw = fwidth(d);
    v = 1.0 - smoothstep(-fw, fw, d);
    v *= clamp(1.6 - fw * 6.0, 0.0, 1.0);
  }
  return v;
}
vec3 ppfFilmColor() {
  vec3 fc = ppfCol.rgb;
  if (ppfPattern > 0.5 && ppfPattern < 1.5) {          // 2x2 twill carbon weave, in the car's own space
    vec3 an = abs(normalize(vPpfN));
    vec2 q = (an.y > 0.6 ? vPpfP.xz : (an.x > an.z ? vPpfP.zy : vPpfP.xy)) * 150.0;
    float fw = max(fwidth(q.x), fwidth(q.y));
    float tow = mod(floor(q.x) - floor(q.y), 4.0) < 2.0 ? 1.0 : 0.0;
    vec2 f = fract(q);
    float sh = tow > 0.5 ? sin(f.x * 3.14159) : sin(f.y * 3.14159) * 0.55;
    float vis = clamp(1.3 - fw * 1.5, 0.0, 1.0);        // fade the weave out before it can moire
    fc = mix(vec3(0.03), mix(vec3(0.012), vec3(0.075), sh), vis);
  }
  return fc;
}
`;
function installPPF(m) {
  if (!m || m.userData.ppf) return;
  m.userData.ppf = true;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, ppfU);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPpfP; varying vec3 vPpfN;")
      .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nvPpfN = mat3(modelMatrix) * objectNormal;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPpfP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\n" + PPF_FRAG_HEAD)
      .replace("#include <color_fragment>", "#include <color_fragment>\nppfCover();\nif (ppfCol.a > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, ppfFilmColor(), ppfC);")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, ppfFin.x < 0.0 ? roughnessFactor : ppfFin.x, ppfC);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, ppfFin.y < 0.0 ? metalnessFactor : ppfFin.y, ppfC);")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n" +
        // a colour film hides the paint, finish included: rebuild the specular basis the
        // films were tuned on (F0 0.04, F90 1) — solid/metallic paints zero theirs
        "if (ppfCol.a > 0.5) { material.specularColor = mix(material.specularColor, mix(vec3(0.04), diffuseColor.rgb, metalnessFactor), ppfC); material.specularF90 = mix(material.specularF90, 1.0, ppfC); }\n" +
        "if (ppfC2.y >= 0.0) material.specularColor *= mix(1.0, ppfC2.y, ppfC);\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat = mix(material.clearcoat, ppfFin.z, ppfC);\nmaterial.clearcoatRoughness = mix(material.clearcoatRoughness, max(ppfFin.w, 0.0525), ppfC);\n#endif")
      .replace("#include <opaque_fragment>", "#include <opaque_fragment>\n{ float ppfFr = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.0);\n" +
        "float pk = clamp(ppfC * ppfHL * (mix(1.0, 2.6 * ppfFr, ppfC2.z) + ppfC2.w * ppfTexture(ppfPattern > 1.5 ? ppfPattern - 1.0 : 0.0)) + ppfE * ppfEdge, 0.0, 0.9);\n" +
        // mix in display (gamma) space: a linear-light mix swamps dark paint — 11% read as a repaint
        "if (pk > 0.0) gl_FragColor.rgb = pow(mix(pow(max(gl_FragColor.rgb, 0.0), vec3(0.4545)), pow(ppfAccent, vec3(0.4545)), pk), vec3(2.2)); }");
  };
  m.customProgramCacheKey = () => "ppf-v7";
  m.needsUpdate = true;
}
// Where the film edges fall on THIS car, measured from its geometry (world
// space after normalizeCar: metres-ish, wheels on y=0, centred).
function measureForPPF(root, bodyMats, zoneMeshes, carAxis) {
  const ax = carAxis.axis, lat = ax === "x" ? "z" : "x", fs = carAxis.frontSign;
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let uMin = Infinity, uMax = -Infinity, H = 0;
  const bodyVerts = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    if (!ms.some((m) => bodyMats.includes(m))) return;
    const pos = o.geometry.getAttribute("position");
    const step = Math.max(1, Math.floor(pos.count / 6000));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      const u = v[ax] * fs;
      if (u < uMin) uMin = u; if (u > uMax) uMax = u; if (v.y > H) H = v.y;
      bodyVerts.push(u, v.y);
    }
  });
  if (!isFinite(uMin)) return null;
  const len = uMax - uMin, mid = (uMax + uMin) / 2;
  let sill = Infinity;                                  // lowest paint between the wheels
  for (let i = 0; i < bodyVerts.length; i += 2) if (Math.abs(bodyVerts[i] - mid) < len * 0.12 && bodyVerts[i + 1] < sill) sill = bodyVerts[i + 1];
  const scan = (list, fn) => (list || []).forEach((m) => {
    const pos = m.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) fn(v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
  });
  // door leading edge ≈ under the A-pillar base = the windshield's lower outer corners
  let wsLat = 0, door = -Infinity;
  scan(zoneMeshes.windshield, (p) => { const l = Math.abs(p[lat]); if (l > wsLat) wsLat = l; });
  scan(zoneMeshes.windshield, (p) => { if (Math.abs(p[lat]) > wsLat * 0.8 && p[ax] * fs > door) door = p[ax] * fs; });
  let belt = Infinity, top = 0, gLat = 0;
  scan([...(zoneMeshes.front || []), ...(zoneMeshes.rear || [])], (p) => {
    if (p.y < belt) belt = p.y; if (p.y > top) top = p.y; const l = Math.abs(p[lat]); if (l > gLat) gLat = l;
  });
  if (!isFinite(door)) door = uMin + len * 0.62;
  if (!isFinite(belt)) { belt = H * 0.62; top = H * 0.95; gLat = 0.8; }
  return {
    axisX: ax === "x" ? 1 : 0, front: fs,
    partial: uMax - Math.min(0.85, len * 0.2),         // bumper + roughly the first 50–60cm of hood and fenders
    door: door - 0.03,
    rocker: (isFinite(sill) ? sill : 0.2) + 0.17,       // sills and the lower doors
    belt, roof: top - 0.02, mirror: gLat + 0.11, hood: gLat * 0.9,
  };
}
function applyPPF() {
  const cfg = state.ppf, f = state.ppfFrame;
  if (state.renderer) ppfU.ppfPx.value = state.renderer.getPixelRatio();
  if (!cfg || !f || !PPF_MODES[cfg.coverage]) { ppfU.ppfMode.value = 0; return; }
  const fin = PPF_FINISH[cfg.finish] || PPF_FINISH.gloss;
  ppfU.ppfMode.value = PPF_MODES[cfg.coverage];
  ppfU.ppfA.value.set(f.axisX, f.front, f.partial, f.door);
  ppfU.ppfB.value.set(f.rocker, f.belt, f.roof, f.mirror);
  ppfU.ppfC2.value.set(f.hood, fin.spec != null ? fin.spec : -1, PPF_FRES, PPF_TEX_K);
  ppfU.ppfFin.value.set(fin.rough, fin.metal, fin.cc, fin.ccr);
  if (fin.color != null) { const c = new THREE.Color(fin.color); ppfU.ppfCol.value.set(c.r, c.g, c.b, 1); } else ppfU.ppfCol.value.w = 0;
  ppfU.ppfPattern.value = fin.pattern ? 1 : cfg.highlight && PPF_TEX ? 1 + PPF_TEX : 0;
  if (cfg.accent) ppfU.ppfAccent.value.set(cfg.accent);
}
// A coverage change flashes the covered area in the accent colour, then
// settles: clear films keep a light wash + a crisp edge line (they are
// invisible by design — the wash IS the visualisation); colour films need none.
let _ppfAnim = 0;
function ppfRest(cfg) {
  if (!cfg) return 0;
  return cfg.highlight ? PPF_HIGHLIGHT : (PPF_FINISH[cfg.finish] || PPF_FINISH.gloss).rest;
}
function pulsePPF() {
  const cfg = state.ppf;
  const rest = ppfRest(cfg), edge = 0;
  const from = cfg ? Math.max(0.62, rest) : 0, t0 = performance.now(), gen = ++_ppfAnim;
  const tick = (now) => {
    if (gen !== _ppfAnim) return;
    const k = Math.min(1, (now - t0) / 1100), e = 1 - Math.pow(1 - k, 3);
    ppfU.ppfHL.value = from + (rest - from) * e;
    ppfU.ppfEdge.value = edge;
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  setTimeout(() => { if (gen === _ppfAnim) { ppfU.ppfHL.value = rest; ppfU.ppfEdge.value = edge; } }, 1300); // rAF can be throttled
}

// Grounding: a contact shadow baked from the car's own shape (depth from
// below the floor, blurred) — dark where the tyres meet the ground, fading
// up the sills. Baked once per car load; nothing it depends on moves.
const CS = { size: 7.6, res: 512, height: 1.15, darkness: 1.5, opacity: 0.94 };
const BLUR_VS = "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";
const BLUR_FS = "uniform sampler2D tDiffuse;uniform vec2 dir;varying vec2 vUv;void main(){vec4 s=vec4(0.);" +
  "s+=texture2D(tDiffuse,vUv-4.*dir)*.0162;s+=texture2D(tDiffuse,vUv-3.*dir)*.0540;s+=texture2D(tDiffuse,vUv-2.*dir)*.1216;" +
  "s+=texture2D(tDiffuse,vUv-dir)*.1945;s+=texture2D(tDiffuse,vUv)*.2270;s+=texture2D(tDiffuse,vUv+dir)*.1945;" +
  "s+=texture2D(tDiffuse,vUv+2.*dir)*.1216;s+=texture2D(tDiffuse,vUv+3.*dir)*.0540;s+=texture2D(tDiffuse,vUv+4.*dir)*.0162;gl_FragColor=s;}";
function bakeContactShadow(root) {
  const r = state.renderer;
  if (!r) return;
  if (!state.cs) {
    const mk = () => { const t = new THREE.WebGLRenderTarget(CS.res, CS.res); t.texture.generateMipmaps = false; return t; };
    const rt = mk(), rtB = mk();
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(CS.size, CS.size).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: rt.texture, transparent: true, depthWrite: false, opacity: CS.opacity }));
    plane.scale.y = -1;
    plane.position.y = 0.012;
    plane.renderOrder = 2;
    plane.name = "ContactShadow";
    const cam = new THREE.OrthographicCamera(-CS.size / 2, CS.size / 2, CS.size / 2, -CS.size / 2, 0, CS.height);
    cam.rotation.x = Math.PI / 2; // from the floor, looking up at the underside
    const depthMat = new THREE.MeshDepthMaterial();
    depthMat.onBeforeCompile = (sh) => {
      sh.uniforms.darkness = { value: CS.darkness };
      sh.fragmentShader = "uniform float darkness;\n" + sh.fragmentShader.replace(
        "gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );",
        "gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * darkness );");
    };
    depthMat.depthTest = false;
    depthMat.depthWrite = false;
    const blurMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, dir: { value: new THREE.Vector2() } },
      vertexShader: BLUR_VS, fragmentShader: BLUR_FS, depthTest: false, depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMat);
    quad.frustumCulled = false;
    const quadScene = new THREE.Scene();
    quadScene.add(quad);
    state.cs = { rt, rtB, plane, cam, depthMat, blurMat, quadScene, quadCam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
    state.scene.add(plane);
  }
  const cs = state.cs;
  const tmp = new THREE.Scene();
  tmp.overrideMaterial = cs.depthMat;
  const parent = root.parent;
  tmp.add(root);
  // glass doesn't occlude light the way bodywork does
  const hidden = [];
  root.traverse((o) => { if (o.isMesh && o.visible && o.material && o.material.transmission > 0) { hidden.push(o); o.visible = false; } });
  const prevRT = r.getRenderTarget(), prevClear = r.getClearColor(new THREE.Color()), prevAlpha = r.getClearAlpha();
  r.setRenderTarget(cs.rt);
  r.setClearColor(0x000000, 0);
  r.clear();
  r.render(tmp, cs.cam);
  const blur = (px) => {
    cs.blurMat.uniforms.tDiffuse.value = cs.rt.texture;
    cs.blurMat.uniforms.dir.value.set(px / CS.res, 0);
    r.setRenderTarget(cs.rtB); r.render(cs.quadScene, cs.quadCam);
    cs.blurMat.uniforms.tDiffuse.value = cs.rtB.texture;
    cs.blurMat.uniforms.dir.value.set(0, px / CS.res);
    r.setRenderTarget(cs.rt); r.render(cs.quadScene, cs.quadCam);
  };
  blur(2.2); blur(0.9);
  r.setRenderTarget(prevRT);
  r.setClearColor(prevClear, prevAlpha);
  hidden.forEach((o) => { o.visible = true; });
  tmp.remove(root);
  if (parent) parent.add(root);
  cs.plane.visible = true;
}

// Seamless studio sweep: the floor curves up into the walls like a photo
// cyclorama, so there's no horizon line where floor met backdrop. One
// continuous surface in the floor's own material (a separate wall finish
// always shows a seam). Car mode only — the architectural diorama keeps the
// big flat floor and its far ortho camera.
function makeCyc(mat) {
  // gentle cove (radius 8): the eye can't find where floor becomes wall
  const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(6, 0)];
  for (let i = 1; i <= 24; i++) {
    const a = (i / 24) * Math.PI / 2;
    pts.push(new THREE.Vector2(6 + 8 * Math.sin(a), 8 - 8 * Math.cos(a)));
  }
  pts.push(new THREE.Vector2(14, 18));
  const cyc = new THREE.Mesh(new THREE.LatheGeometry(pts, 96), mat);
  cyc.name = "StudioCyc";
  return cyc;
}

// Open Sky's ground: an asphalt lot. Speckled aggregate (procedural, tiled)
// for scale, and a radial fade so its far edge dissolves into the HDRI's
// landscape instead of ending in a line.
let _outdoorGround = null;
function outdoorGround() {
  if (_outdoorGround) return _outdoorGround;
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const x = c.getContext("2d");
  x.fillStyle = "#5c5f62"; x.fillRect(0, 0, 512, 512);   // fine aggregate only — any larger feature would show the tiling
  let seed = 9;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 26000; i++) {           // aggregate: light and dark flecks
    const v = rnd(), g = v < 0.5 ? 40 + rnd() * 30 : 105 + rnd() * 60;
    x.fillStyle = `rgba(${g},${g},${g + 3},${0.25 + rnd() * 0.45})`;
    const r = 0.5 + rnd() * 1.3;
    x.fillRect(rnd() * 512, rnd() * 512, r, r);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(46, 46);
  if (state.renderer) map.anisotropy = state.renderer.capabilities.getMaxAnisotropy();
  const a = document.createElement("canvas");
  a.width = a.height = 256;
  const ax = a.getContext("2d");
  const g = ax.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, "#fff"); g.addColorStop(0.42, "#fff"); g.addColorStop(0.96, "#000"); g.addColorStop(1, "#000");
  ax.fillStyle = g; ax.fillRect(0, 0, 256, 256);
  _outdoorGround = new THREE.MeshStandardMaterial({
    map, alphaMap: new THREE.CanvasTexture(a), transparent: true, roughness: 0.93, metalness: 0, envMapIntensity: 0.5,
  });
  return _outdoorGround;
}

// Which ground the car stands on: the studio sweep, the outdoor lot, or (for
// the architectural dioramas) the plain flat floor.
function applySetGeometry() {
  const e = ENVIRONMENTS.find((x) => x.id === state.envId) || ENVIRONMENTS[0];
  const building = !!state.buildingPrep, outdoor = !building && !!e.outdoor;
  if (state.cyc) state.cyc.visible = !building && !outdoor;
  if (state.floor) {
    state.floor.visible = building || outdoor;
    state.floor.material = outdoor ? outdoorGround() : state.floorMat;
    state.floor.scale.setScalar(outdoor ? 1.6 : 1);
    state.floor.renderOrder = outdoor ? -1 : 0;
  }
}

// Studio reflections: car photography lives on long softbox / strip-light
// highlights running down the body, over a clean neutral studio. (The studio
// HDRIs were photos of real rooms — their brown walls and gear reflected in
// the clear coat as smudges.) So each set's reflection map = a neutral
// gradient dome in the set's tones + real light panels — a big overhead
// softbox, side strips, a rear rim — prefiltered once and cached.
const _studioEnv = {};
function studioEnvMap(e) {
  if (_studioEnv[e.id]) return _studioEnv[e.id];
  const st = e.studio;
  const sc = new THREE.Scene();
  const geo = new THREE.SphereGeometry(30, 48, 32);
  const pos = geo.getAttribute("position"), cols = [];
  const top = new THREE.Color().fromArray(st.dome[0]), mid = new THREE.Color().fromArray(st.dome[1]), low = new THREE.Color().fromArray(st.dome[2]);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 30; // -1 floor .. 1 zenith
    if (y >= 0) c.copy(mid).lerp(top, Math.pow(y, 0.7)); else c.copy(mid).lerp(low, Math.min(1, -y * 2.2));
    // black flag band just under the horizon: chrome needs something dark to
    // reflect (else it greys out), and paint gets the crisp studio horizon line
    const flag = THREE.MathUtils.smoothstep(y, -0.2, -0.09) * (1 - THREE.MathUtils.smoothstep(y, -0.01, 0.05));
    c.multiplyScalar(1 - 0.8 * flag);
    cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  sc.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const panel = (w, h, pos, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k * 0.99, k * 0.97), side: THREE.DoubleSide }));
    m.position.set(pos[0], pos[1], pos[2]);
    m.lookAt(0, 0.6, 0);
    sc.add(m);
  };
  panel(10, 4, [0, 9, 0], st.top);               // overhead softbox
  panel(1.1, 6.5, [-9, 3.2, 1.5], st.side);      // left strip
  panel(1.1, 6.5, [9, 3.2, -1.5], st.side);      // right strip
  panel(8, 1.1, [0, 3.0, -10], st.rim);          // rear rim strip
  panel(7, 1.0, [1.5, 3.4, 10], st.rim * 0.7);   // front kicker
  const rt = state.pmrem.fromScene(sc, 0.02);
  geo.dispose();
  _studioEnv[e.id] = rt.texture;
  return rt.texture;
}

function contactShadow() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 126);
  grad.addColorStop(0, "rgba(0,0,0,.28)");
  grad.addColorStop(0.6, "rgba(0,0,0,.11)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(6.2, 3.4),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.01;
  mesh.renderOrder = 1;
  mesh.name = "FallbackShadow";
  return mesh;
}

// ---------------------------------------------------------------- car loading
function setLoading(text, spinning = true) {
  const el = state.loadingEl;
  if (!el) return;
  el.classList.toggle("done", text === null);
  if (text !== null) {
    el.querySelector(".pct").textContent = text;
    const sp = el.querySelector(".spin");
    if (sp) sp.style.display = spinning ? "" : "none";
  }
}

// One shared Draco decoder for the app's lifetime (a new one per load leaks worker pools).
let _draco = null;
function dracoLoader() {
  if (!_draco) _draco = new DRACOLoader().setDecoderPath("vendor/draco/");
  return _draco;
}

function loadCar(cfg) {
  // Generation token: only the most recent request may touch the scene/state.
  // The old car stays visible until its replacement has actually arrived.
  const gen = ++state.loadGen;
  setLoading("LOADING");

  const isStale = () => gen !== state.loadGen;

  const done = (root, prep) => {
    if (isStale()) { disposeRoot(root); return; }
    disposeCar(); // swap: remove the outgoing car only now
    if (state.revealHid) { // a swap-reveal hid the outgoing car's stage dressing
      if (state.plateGroup) state.plateGroup.visible = true;
      state.revealHid = null;
    }
    const fb = state.scene.getObjectByName("FallbackShadow");
    if (fb) fb.visible = false;
    if (!prep.building) bakeContactShadow(root);
    else if (state.cs) state.cs.plane.visible = false;
    state.scene.add(root);
    state.renderer.shadowMap.needsUpdate = true; // new shadow caster in the scene
    Object.assign(state, {
      carRoot: root, bodyMats: prep.bodyMats, cabinMats: prep.cabinMats || [], ppfFrame: prep.ppfFrame || null,
      zoneMats: prep.zoneMats, zoneMeshes: prep.zoneMeshes, carPaint: (cfg && cfg.paint) || null,
    });
    applyPaint(); // the picked colour + its finish carry over to the new body
    state.carReady = true;
    invalidate(800);
    applyCabin(); // the new car's interior takes the current studio + tint light
    applyPPF();   // ...and its film edges are re-measured for this body
    setTimeout(preloadEnvironments, 1200); // warm all HDRIs so picker swaps don't stall
    if (prep.building) {
      state.buildingPrep = prep;
      state.buildingIsoDir = cfg.isoDir || [1, 0.62, -1];
      state.scene.fog = null; // car-tuned fog (10..26) would haze the diorama at ortho distance 16
      clearPlates(); // the outgoing car's license plates must not float in the diorama
      if (state.controls) state.controls.enabled = false; // locked isometric view
      applySetGeometry();
      applyBuildingView(state.buildingView || "exterior");
      applyBuildingFilm(state.buildingFilm);
    } else {
      const wasBuilding = !!state.buildingPrep;
      state.buildingPrep = null;
      applySetGeometry();
      if (wasBuilding) restoreCarCamera();
      addPlates(cfg, prep);
    }
    setLoading(null);
    window.VIEWER3D.credit = cfg.credit || "";
    window.VIEWER3D.creditUrl = cfg.creditUrl || "";
    document.dispatchEvent(new Event("viewer3d-car-loaded"));
  };

  const fail = (msg) => {
    if (isStale()) return; // a stale failure must not nuke a working view
    if (cfg.soft) {
      setLoading(null);
      document.dispatchEvent(new CustomEvent("viewer3d-car-failed", { detail: { id: cfg.id } }));
      return;
    }
    setLoading(msg, false);
    document.dispatchEvent(new CustomEvent("viewer3d-unavailable",
      { detail: { building: !!(cfg && cfg.building) } }));
  };

  if (cfg.proc) {
    import(`./procar.js?ts=${Date.now()}`).then(({ buildCar }) => {
      if (isStale()) return;
      const built = buildCar();
      // adapt procar's 3-mat contract to 4 zones (its fixed glass = windshield; no back split)
      const root = built.group;
      const zoneMats = {
        windshield: built.fixedGlassMat,
        front: built.frontGlassMat,
        rear: built.rearGlassMat,
        back: built.rearGlassMat,
      };
      normalizeCar(root);
      done(root, { bodyMats: built.bodyMats, zoneMats, zoneMeshes: { windshield: [], front: [], rear: [], back: [] }, hasBakedShadow: false });
    }).catch(() => fail("Couldn't build the 3D model"));
    return;
  }

  const loader = new GLTFLoader().setDRACOLoader(dracoLoader());
  const urls = cfg.urls || [cfg.url];
  const tryLoad = (i) => loader.load(
    urls[i],
    (gltf) => {
      if (isStale()) { disposeRoot(gltf.scene); return; }
      const prep = prepareCar(gltf.scene, cfg);
      done(gltf.scene, prep);
    },
    (xhr) => {
      if (!isStale() && xhr.total) setLoading(`LOADING ${Math.round((xhr.loaded / xhr.total) * 100)}%`);
    },
    () => {
      if (isStale()) return;
      if (i + 1 < urls.length) { tryLoad(i + 1); return; }
      fail("Couldn't load the 3D model");
    }
  );
  tryLoad(0);
}

// ---------------------------------------------------------------- mount / render
function mount(container) {
  dracoLoader().preload(); // decoder (wasm) downloads while the model does, not after it
  if (state.renderer) {
    container.appendChild(state.renderer.domElement);
    if (state.loadingEl) container.appendChild(state.loadingEl);
    state.container = container;
    if (state.resizeObserver) { state.resizeObserver.disconnect(); state.resizeObserver.observe(container); }
    resize();
    return;
  }
  state.container = container;

  // crossfade overlay for smooth environment swaps (no choppy snap)
  const envFade = document.createElement("div");
  envFade.style.cssText = "position:absolute;inset:0;opacity:0;pointer-events:none;transition:opacity .16s ease;z-index:2;background:#cfd3d7;";
  container.appendChild(envFade);
  state.envFadeEl = envFade;

  container.insertAdjacentHTML("beforeend",
    `<div class="viewer-loading" id="viewerLoading"><div class="spin"></div><div class="pct">LOADING</div></div>`);
  state.loadingEl = container.querySelector("#viewerLoading");

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  } catch (e) {
    setLoading("3D not supported on this device", false);
    document.dispatchEvent(new Event("viewer3d-unavailable"));
    return;
  }
  // Supersample the render: 1x / low-DPR desktops otherwise show jagged
  // tint-glass edges (MSAA 4x alone isn't enough at native res). Floor the
  // effective pixel ratio at 1.8 and cap at 2 — the car scene is light
  // (baked shadows, on-demand renders) so the extra pixels are affordable.
  renderer.setPixelRatio(Math.min(2, Math.max(window.devicePixelRatio || 1, 1.8)));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Khronos PBR Neutral: built for product renders — paint swatches, calipers
  // and tint shades come out true instead of ACES's hue shifts/desaturation
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap; // soft, blurry studio shadow
  // Nothing shadow-relevant moves frame-to-frame (camera orbits, lights ramp
  // intensity only), yet VSM re-renders + double-blurs its 2048px map every
  // frame. Bake on demand instead: flagged on car/building load and key moves.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf2f3f5);
  scene.fog = new THREE.Fog(0xf2f3f5, 10, 26);

  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 100);
  camera.position.set(-5.0, 1.35, 2.2);
  state.persCam = camera;
  state.orthoCam = new THREE.OrthographicCamera(-4, 4, 2.25, -2.25, 0.1, 60);

  state.pmrem = new THREE.PMREMGenerator(renderer);
  state.pmrem.compileEquirectangularShader();
  // initial neutral env until the chosen HDRI environment loads
  scene.environment = state.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(40, 64),
    new THREE.MeshStandardMaterial({ color: 0xf2f3f5, roughness: 1, metalness: 0 })
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  state.floorMat = floor.material;
  state.floor = floor;
  floor.material.side = THREE.DoubleSide;
  state.cyc = makeCyc(floor.material);
  scene.add(state.cyc);
  floor.visible = false; // the sweep is the floor in car mode

  // Studio rig: the env map alone lit everything flat and shadowless. A warm
  // key (with a real soft shadow), a cool fill, and a rear rim give the paint
  // highlight gradients and ground the car.
  const key = new THREE.DirectionalLight(0xfff4e8, 1.35);
  key.position.set(KEY_POS[0], KEY_POS[1], KEY_POS[2]);
  state.keyLight = key;
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = key.shadow.camera.bottom = -4.5;
  key.shadow.camera.right = key.shadow.camera.top = 4.5;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 18;
  key.shadow.radius = 9;
  key.shadow.blurSamples = 12;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.025;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.4);
  fill.position.set(-5.5, 3.5, -2.0);
  scene.add(fill);
  state.fillLight = fill;
  const rim = new THREE.DirectionalLight(0xffffff, 0.55);
  rim.position.set(-2.0, 5.0, -6.0);
  scene.add(rim);
  state.rimLight = rim;

  // shadow catcher: keeps the studio color while receiving the key's shadow
  const catcher = new THREE.Mesh(
    new THREE.CircleGeometry(10, 48),
    new THREE.ShadowMaterial({ opacity: 0.17 })
  );
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.y = 0.005;
  catcher.receiveShadow = true;
  scene.add(catcher);
  state.catcher = catcher;
  scene.add(contactShadow()); // faint blob kept underneath for contact darkening

  state.plateGroup = new THREE.Group();
  state.plateGroup.name = "BrandPlates";
  scene.add(state.plateGroup);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.6, 0);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2.06;
  controls.minDistance = 3.4;
  controls.maxDistance = 10;
  controls.enablePan = false;
  renderer.domElement.style.touchAction = "pan-y";
  // The stage usually sits inside a brand page: a plain wheel / two-finger
  // swipe over the car must scroll the page, not zoom the car (in a tall
  // iframe that trapped visitors). Pinch (ctrlKey) or Cmd/Ctrl + wheel zooms;
  // touch pinch is unaffected. Capture runs before OrbitControls' handler.
  renderer.domElement.addEventListener("wheel", (e) => { controls.enableZoom = e.ctrlKey || e.metaKey; },
    { capture: true, passive: true });
  renderer.domElement.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") controls.enableZoom = true; },
    { capture: true, passive: true });

  Object.assign(state, { renderer, scene, camera, controls });
  applyEnvironment(state.envId || "gray");  // designed studio set (HDRI + rig)

  state.resizeObserver = new ResizeObserver(resize);
  state.resizeObserver.observe(container);
  window.addEventListener("resize", resize);
  resize();

  // render only while BOTH the tab is visible AND the stage is on screen
  // live refs, not the mount-time closure: building mode swaps state.camera
  // (ortho iso / interior), and a disabled OrbitControls must not keep driving
  // the camera back to its orbit position every frame
  // Draw on demand: a still scene isn't redrawn 60x a second. A frame is drawn
  // when the camera moves (incl. its damped glide), within a window after any
  // API call / input / load (invalidate(ms) — covers the zone flash and PPF
  // pulse, which animate on their own rAF), while the reveal or building grass
  // animates, and at least once a second as a safety net.
  const loop = (t) => {
    if (state.revealWarming) return; // hold the last dark frame while shaders compile
    if (state.revealTick) state.revealTick(t); // camera+lights update, then render, same frame
    if (state.grassTime) state.grassTime.value = (t % 1e6) / 1000; // wind sway clock
    const moved = state.controls && state.controls.enabled ? state.controls.update() : false;
    const now = performance.now();
    if (!(moved || state.dirty || now < state.drawUntil || state.revealTick || state.grassTime || now - (state.lastDraw || 0) > 1000)) return;
    if (PERF_ON) (window.__FRAMES || (window.__FRAMES = [])).push(t);
    state.dirty = false; state.lastDraw = now;
    state.renderer.render(state.scene, state.camera);
  };
  const applyRunning = () => { invalidate(300); renderer.setAnimationLoop(state.visible && state.intersecting ? loop : null); };
  ["pointerdown", "pointermove", "wheel", "touchstart", "touchmove", "keydown"].forEach((ev) =>
    renderer.domElement.addEventListener(ev, () => invalidate(700), { passive: true }));
  THREE.DefaultLoadingManager.onLoad = () => invalidate(500);
  applyRunning();
  // observe the CANVAS, not the container: the stage div is rebuilt on every
  // space switch and a detached target latches isIntersecting=false forever
  new IntersectionObserver((entries) => {
    state.intersecting = entries[0].isIntersecting;
    applyRunning();
  }).observe(renderer.domElement);
  document.addEventListener("visibilitychange", () => {
    state.visible = !document.hidden;
    applyRunning();
  });

  // initial car
  const initial =
    CAR_PARAM === "proc" ? { proc: true, credit: "" } :
    CAR_PARAM ? { urls: [`assets/models/lab/${CAR_PARAM}.glb`], credit: "", glassZones: LAB_ZONES } :
    FLEET[0];
  loadCar(initial);
}

// ---------------------------------------------------------------- cinematic reveal
// Dark-studio entrance in three beats: a held low-light headlight close-up
// (armReveal poses it before the car's first frame), then the studio lights
// sweep up WHILE the camera arcs back, landing on the standard three-quarter
// just after full brightness. The tick runs inside the render loop (update
// then render, same frame) and the clock starts only after shaders/textures
// are warmed, so the sweep never eats a compile stall. Skippable on any
// input; a timeout guarantees the end state if rAF is throttled.
const REVEAL = {
  dur: 3400,
  hold: 0.16,               // dark beat: camera micro push-in only
  lightLag: 0.06, lightSpan: 0.66, // light ramp start/width within the sweep
  fromFov: 44, toFov: 38, // wide-to-tele compression release across the sweep
  fromPos: [-1.15, 0.58, 3.05], fromTgt: [-0.45, 0.52, 2.0],
  ctrl: [-3.7, 0.85, 3.3],
  toPos: [-5.0, 1.35, 2.2], toTgt: [0, 0.6, 0],
  fromExposure: 0.16, toExposure: 1.0,
};
let revealArmed = false, revealPlaying = false;
const REVEAL_DEBUG = (new URLSearchParams(location.search)).get("revealDebug");
const PERF_ON = (new URLSearchParams(location.search)).has("perf");

const REVEAL_DARK = new THREE.Color(0x0b0b0d);
const REVEAL_LIGHT = new THREE.Color(0xf2f3f5);

// Everything env-lit stays bright even at exposure 0.16, so the dark beat has
// to dim the env map (per-material uniform) and the fill/rim rig too, not just
// key + exposure. Bases are captured here and restored exactly at finish.
// The car's lamps do the opposite: emissive lamp materials get driven UP for
// the dark beat (headlights on) with two beam spotlights pooling on the floor,
// all dying off as the studio brightens.
const HEADLAMP_ON = 5.5;   // emissive intensity while the studio is dark
const HEADBEAM_ON = 8.5;   // spotlight intensity for the floor pools
function ensureRevealRig() {
  if (state.revealRig) return state.revealRig;
  const mats = new Set();
  if (state.scene) state.scene.traverse((o) => {
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) if ("envMapIntensity" in m) mats.add(m);
  });
  // glowing lamp materials + a combined front-lamp bbox (lamp meshes span the
  // car's full width on some models, so per-side centers collapse to x=0 —
  // derive the two beam origins from the union box's extents instead)
  const lampSet = new Set();
  const frontBox = new THREE.Box3();
  if (state.carRoot) state.carRoot.traverse((o) => {
    if (!o.isMesh) return;
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) {
      if (!m.emissive || m.emissiveIntensity <= 0 || m.userData.cabin) continue;
      if (m.emissive.r + m.emissive.g + m.emissive.b < 0.05) continue;
      lampSet.add(m);
      const b = new THREE.Box3().setFromObject(o);
      if (b.getCenter(new THREE.Vector3()).z > 0.5) frontBox.union(b);
    }
  });
  const spots = [];
  if (!frontBox.isEmpty()) {
    const c = frontBox.getCenter(new THREE.Vector3());
    const halfW = (frontBox.max.x - frontBox.min.x) / 2;
    for (const sx of [-1, 1]) {
      const x = c.x + sx * Math.max(0.45, halfW * 0.62);
      // aimed down like low beams: the pool lands just ahead of the bumper,
      // inside the dark-beat framing (a far throw would pool behind the camera)
      const s = new THREE.SpotLight(0xe8f0ff, 0, 12, 0.55, 0.8, 1.0);
      s.position.set(x, c.y + 0.04, frontBox.max.z + 0.06);
      s.target.position.set(x * 1.1, 0, frontBox.max.z + 0.55);
      s.visible = false;
      state.scene.add(s, s.target);
      spots.push(s);
    }
  }
  state.revealRig = {
    env: [...mats].map((m) => [m, m.envMapIntensity]),
    lamps: [...lampSet].map((m) => [m, m.emissiveIntensity]),
    spots,
  };
  return state.revealRig;
}
function releaseRevealRig(restore) {
  const rig = state.revealRig;
  if (rig) {
    if (restore) {
      for (const [m, v] of rig.env) m.envMapIntensity = v;
      for (const [m, v] of rig.lamps) m.emissiveIntensity = v;
    }
    for (const s of rig.spots) { state.scene.remove(s.target); state.scene.remove(s); s.dispose(); }
  }
  state.cabinDim = 1;
  applyCabin();
  state.revealRig = null;
}

function revealLights(le) {
  const s3 = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  state.renderer.toneMappingExposure = REVEAL.fromExposure + (REVEAL.toExposure - REVEAL.fromExposure) * le;
  if (state.keyLight) state.keyLight.intensity = 0.12 + (1.35 - 0.12) * le;
  // 0.4 / 0.55 mirror the studio rig's fill/rim intensities set at mount
  if (state.fillLight) state.fillLight.intensity = 0.4 * (0.05 + 0.95 * le);
  if (state.rimLight) state.rimLight.intensity = 0.55 * (0.08 + 0.92 * le);
  state.cabinDim = 0.05 + 0.95 * le; // the cabin comes up with the room, it isn't a lamp
  applyCabin();
  if (state.revealRig) {
    for (const [m, base] of state.revealRig.env) m.envMapIntensity = base * (0.05 + 0.95 * le);
    // headlights burn through the dark beat, then switch off as the room brightens
    const on = 1 - s3(Math.min(1, Math.max(0, (le - 0.22) / 0.5)));
    for (const [m, base] of state.revealRig.lamps)
      m.emissiveIntensity = base + Math.max(0, HEADLAMP_ON - base) * on;
    for (const s of state.revealRig.spots) {
      s.intensity = HEADBEAM_ON * on;
      s.visible = on > 0.02;
    }
  }
  const bg = state.scene && state.scene.background;
  if (bg && bg.isColor) {
    bg.lerpColors(REVEAL_DARK, REVEAL_LIGHT, le);
    if (state.scene.fog) state.scene.fog.color.copy(bg);
  } else if (bg && state.revealSky) {
    // outdoor set: the real sky stays up and comes up with the lights
    const k = 0.02 + 0.98 * le;
    state.scene.backgroundIntensity = k;
    if (state.scene.fog) state.scene.fog.color.copy(state.revealSky).multiplyScalar(k);
  }
  // floor keeps its real albedo: with env/fill/rim dimmed it goes dark on its
  // own, and a black-painted floor would swallow the headlight pools entirely
}

// hideCar: a replay for a car swap — the outgoing car leaves the stage now, so
// the frames held while the new one loads and warms show an empty dark studio
function armReveal(opts) {
  if (!state.persCam || !state.renderer) return;
  revealArmed = true;
  if (opts && opts.hideCar && state.carRoot) {
    state.revealHid = [state.carRoot, state.cs && state.cs.plane, state.plateGroup].filter((o) => o && o.visible);
    state.revealHid.forEach((o) => { o.visible = false; });
    state.renderer.shadowMap.needsUpdate = true;
  }
  const c = state.persCam;
  c.fov = REVEAL.fromFov;
  c.position.set(REVEAL.fromPos[0], REVEAL.fromPos[1], REVEAL.fromPos[2]);
  c.lookAt(REVEAL.fromTgt[0], REVEAL.fromTgt[1], REVEAL.fromTgt[2]);
  c.updateProjectionMatrix();
  if (state.controls) state.controls.enabled = false;
  ensureRevealRig(); // pre-car: floor etc.; rebuilt with the car's materials in playReveal
  // the dark-beat + DRL glow needs a COLOR background to lerp; env backdrops
  // are textures, so swap in the reveal color now — finish() -> restoreCarCamera
  // re-applies the chosen studio set (bg/fog/rig) at the end.
  const env = ENVIRONMENTS.find((x) => x.id === state.envId);
  state.revealSky = null;
  if (state.scene && env && env.outdoor && state.scene.background && state.scene.background.isTexture) {
    // (a replay under the open sky keeps its backdrop: a flat color there
    // would pop back to clouds at the end — it is dimmed in place instead)
    state.revealSky = new THREE.Color(env.fog[0]);
  } else if (state.scene) {
    state.scene.background = REVEAL_DARK.clone();
    if (state.scene.fog) state.scene.fog.color.copy(state.scene.background);
  }
  revealLights(0);
  if (state.loadingEl) {
    state.loadingEl.style.background = "#0a0a0b"; // keep the black continuity from the opener
    state.loadingEl.classList.add("cine"); // dark spinner variant + instant (no-fade) dismissal
  }
}

// armed, but the car it was armed for never arrived (a soft load failed):
// bring the studio back up exactly as a finished reveal would
function disarmReveal() {
  if (!revealArmed || revealPlaying) return;
  revealArmed = false;
  (state.revealHid || []).forEach((o) => { o.visible = true; });
  state.revealHid = null;
  revealLights(1);
  releaseRevealRig(true);
  restoreCarCamera();
  if (state.loadingEl) {
    state.loadingEl.style.background = "";
    state.loadingEl.classList.remove("cine");
  }
}

function revealApply(u) {
  const s3 = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  const c = state.persCam;
  const sweep = u <= REVEAL.hold ? 0 : (u - REVEAL.hold) / (1 - REVEAL.hold);
  const e = s3(sweep);
  const it = 1 - e;
  // slow push-in toward the lamp during the hold, fading out as the arc takes over
  const push = 0.06 * s3(Math.min(1, u / REVEAL.hold)) * it;
  // quadratic bezier through a side arc
  for (let i = 0; i < 3; i++) {
    const a = REVEAL.fromPos[i], b = REVEAL.toPos[i], q = REVEAL.ctrl[i];
    c.position.setComponent(i, it * it * a + 2 * it * e * q + e * e * b
      + (REVEAL.fromTgt[i] - REVEAL.fromPos[i]) * push);
  }
  const tx = REVEAL.fromTgt[0] + (REVEAL.toTgt[0] - REVEAL.fromTgt[0]) * e;
  const ty = REVEAL.fromTgt[1] + (REVEAL.toTgt[1] - REVEAL.fromTgt[1]) * e;
  const tz = REVEAL.fromTgt[2] + (REVEAL.toTgt[2] - REVEAL.fromTgt[2]) * e;
  c.lookAt(tx, ty, tz);
  c.fov = REVEAL.fromFov + (REVEAL.toFov - REVEAL.fromFov) * e;
  c.updateProjectionMatrix();
  // the lights-up event rides the heart of the sweep and completes just
  // before the camera lands, so the settle happens in full studio light
  const le = 0.03 + 0.97 * s3(Math.min(1, Math.max(0, (sweep - REVEAL.lightLag) / REVEAL.lightSpan)));
  revealLights(le);
}

function playReveal() {
  if (!revealArmed || revealPlaying || !state.carReady) return Promise.resolve();
  revealPlaying = true;
  revealArmed = false;
  // rebuild the rig now that the car's materials exist (arm-time dims restored first)
  releaseRevealRig(true);
  ensureRevealRig();
  if (REVEAL_DEBUG) { revealApply(Math.min(1, (+REVEAL_DEBUG) / REVEAL.dur)); return new Promise(() => {}); }
  return new Promise((resolve) => {
    let ended = false, t0 = null, fallbackId = null;
    const skipTap = () => {
      // the tap that skips the reveal must not also pick a glass zone
      state.suppressPickUntil = performance.now() + 500;
      finish();
    };
    const finish = () => {
      if (ended) return;
      ended = true;
      window.removeEventListener("pointerdown", skipTap);
      window.removeEventListener("keydown", finish);
      clearTimeout(fallbackId);
      state.revealTick = null;
      state.revealWarming = false;
      revealApply(1);
      releaseRevealRig(true);
      restoreCarCamera();
      if (state.loadingEl) {
        state.loadingEl.style.background = "";
        state.loadingEl.classList.remove("cine");
      }
      revealPlaying = false;
      if (PERF_ON) window.__REVEAL_T1 = performance.now();
      resolve();
    };
    window.addEventListener("pointerdown", skipTap);
    window.addEventListener("keydown", finish);
    const start = () => {
      state.revealWarming = false;
      if (ended) return;
      state.revealTick = (now) => {
        if (t0 === null) { t0 = now; if (PERF_ON) window.__REVEAL_T0 = t0; }
        const u = (now - t0) / REVEAL.dur;
        if (u >= 1) { finish(); return; }
        revealApply(u);
      };
      fallbackId = setTimeout(finish, REVEAL.dur + 600); // hidden-tab rAF throttle guarantee
    };
    // Warm the whole pipeline before the clock starts: parallel-compile every
    // shader, upload every texture, then draw one dark frame (allocates the
    // transmission target and shadow map). The render loop holds the previous
    // dark frame meanwhile, so nothing bright or half-compiled is presented.
    state.revealWarming = true;
    const warm = async () => {
      if (ended) return; // skipped while waiting — finish() already restored the studio
      try {
        if (state.renderer.compileAsync)
          await Promise.race([
            state.renderer.compileAsync(state.scene, state.camera),
            new Promise((r) => setTimeout(r, 1600)), // don't let a slow driver stall the show
          ]);
        else state.renderer.compile(state.scene, state.camera);
      } catch (_) { /* warm-up is best-effort */ }
      if (ended) return;
      try {
        state.scene.traverse((o) => {
          const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
          for (const m of ms) for (const k in m) {
            const v = m[k];
            if (v && v.isTexture) state.renderer.initTexture(v);
          }
        });
        revealApply(0);
        state.renderer.render(state.scene, state.camera);
      } catch (_) { /* warm-up is best-effort */ }
    };
    // A hidden tab would burn the whole reveal unseen (rAF is parked, so the
    // fallback timer would just skip to the end) — wait for first visibility.
    const whenVisible = () => new Promise((r) => {
      if (!document.hidden) return r();
      const on = () => { if (!document.hidden) { document.removeEventListener("visibilitychange", on); r(); } };
      document.addEventListener("visibilitychange", on);
    });
    whenVisible().then(warm).then(start, start);
  });
}

// vertical two-stop gradient backdrop as a CanvasTexture (clean, controllable
// cyclorama look independent of the HDRI, which lights + reflects the car)
function gradientTexture(top, bottom) {
  const c = document.createElement("canvas");
  c.width = 8; c.height = 512;
  const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, top); g.addColorStop(1, bottom);
  x.fillStyle = g; x.fillRect(0, 0, 8, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// load an HDRI as a prefiltered PMREM env map (cached), + the raw equirect for
// use as a sky background
const _envCache = {};
function loadHDRI(file, cb) {
  if (_envCache[file]) { cb(_envCache[file]); return; }
  new RGBELoader().setPath("assets/env/").load(file, (tex) => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    const pm = state.pmrem.fromEquirectangular(tex).texture;
    _envCache[file] = { pmrem: pm, equirect: tex };
    cb(_envCache[file]);
  });
}

function applyEnvironment(id) {
  const e = ENVIRONMENTS.find((x) => x.id === id) || ENVIRONMENTS[0];
  if (!state.renderer) { state.envId = e.id; return; }
  state.envId = e.id;
  const sc = state.scene;
  // backdrop: gradient cyclorama or the HDRI sky
  if (e.bg.grad) {
    const bg = gradientTexture(e.bg.grad[0], e.bg.grad[1]);
    sc.background = bg;
    if (sc.fog) sc.fog.color.set(e.fog[0]);
  }
  if (sc.fog) { sc.fog.color.set(e.fog[0]); sc.fog.near = e.fog[1]; sc.fog.far = e.fog[2]; }
  state.renderer.toneMappingExposure = e.exposure;
  state.cabinEnv = e.cabin;
  applyCabin();
  // floor
  if (state.floorMat) {
    state.floorMat.color.set(e.floor.color);
    state.floorMat.roughness = e.floor.roughness;
    state.floorMat.metalness = e.floor.metalness;
    state.floorMat.envMapIntensity = e.floor.env;
    state.floorMat.needsUpdate = true;

  }
  // light rig
  const setL = (l, cfg) => { if (l) { l.color.set(cfg[0]); l.intensity = cfg[1]; } };
  setL(state.keyLight, e.rig.key);
  setL(state.fillLight, e.rig.fill);
  setL(state.rimLight, e.rig.rim);
  if (!state.buildingPrep) {
    // studio key overhead; outdoors the key is the sun where the sky has it
    const kp = e.sun || KEY_POS;
    if (state.keyLight) { state.keyLight.position.set(kp[0], kp[1], kp[2]); state.keyLight.shadow.radius = e.shadow ? e.shadow.radius : 9; }
    if (state.catcher) state.catcher.material.opacity = e.shadow ? e.shadow.opacity : 0.17;
  }
  sc.backgroundBlurriness = 0;
  applySetGeometry();
  // studio sets: the neutral softbox studio (synchronous, cached); outdoor:
  // the real HDRI env map (async) — reflections + image-based light
  if (e.studio) {
    sc.environment = studioEnvMap(e);
    state.envBackground = sc.background;
    if (state.renderer) { state.renderer.shadowMap.needsUpdate = true; state.renderer.render(state.scene, state.camera); }
    return;
  }
  loadHDRI(e.hdri, (env) => {
    if (state.envId !== e.id) return; // switched again mid-load
    sc.environment = env.pmrem;
    if (e.bg.hdri) { sc.background = env.equirect; sc.backgroundBlurriness = e.bg.blur || 0; }
    state.envBackground = sc.background;
    if (state.renderer) { state.renderer.shadowMap.needsUpdate = true; state.renderer.render(state.scene, state.camera); }
  });
  state.envBackground = sc.background;
  if (state.renderer) { state.renderer.shadowMap.needsUpdate = true; state.renderer.render(state.scene, state.camera); }
}

// warm the environments' PMREMs once (idle, after the first car) so picker
// swaps are instant instead of stalling on prefilter. HDRIs that cost a
// download (Open Sky, 1.6 MB) warm only when the visitor heads for the
// background picker (app.js calls VIEWER3D.preloadEnvironments()).
let _envPreloaded = false, _envNetPreloaded = false;
function preloadEnvironments(withDownloads = false) {
  if (!state.pmrem || (withDownloads ? _envNetPreloaded : _envPreloaded)) return;
  if (withDownloads) _envNetPreloaded = true; else _envPreloaded = true;
  let i = 0;
  const next = () => {
    if (i >= ENVIRONMENTS.length) return;
    const e = ENVIRONMENTS[i++];
    if (e.studio) { if (!withDownloads) studioEnvMap(e); setTimeout(next, 120); return; } // no HDRI needed
    if (!withDownloads) { next(); return; }
    loadHDRI(e.hdri, () => setTimeout(next, 120)); // stagger so we don't hitch
  };
  next();
}

function invalidate(ms = 0) {
  state.dirty = true;
  if (ms) state.drawUntil = Math.max(state.drawUntil || 0, performance.now() + ms);
}
function resize() {
  invalidate(200);
  if (!state.renderer || !state.container) return;
  const w = state.container.clientWidth || 800;
  const h = state.container.clientHeight || Math.round(w * 9 / 16);
  state.renderer.setSize(w, h);
  const aspect = w / h;
  if (state.camera.isOrthographicCamera) {
    const fitH = Math.max(state.orthoHeight, (state.orthoWidth || 0) / aspect);
    const hh = fitH / 2;
    state.camera.top = hh; state.camera.bottom = -hh;
    state.camera.left = -hh * aspect; state.camera.right = hh * aspect;
  } else {
    state.camera.aspect = aspect;
    // shots are framed for a 16:9 stage; a taller one (the fitted iframe
    // layout, phones) widens the view instead of cropping the car's ends
    // (eased: a little of the extra height still goes to a closer car)
    state.camera.zoom = Math.min(1, Math.pow(aspect / (16 / 9), 0.75));
    // on-render controls: the dock covers the floor, so the shot rides higher
    if (state.viewShift || state.viewShiftX) state.camera.setViewOffset(w, h, state.viewShiftX || 0, state.viewShift || 0, w, h);
    else if (state.camera.view) state.camera.clearViewOffset();
  }
  state.camera.updateProjectionMatrix();
}

// film: {vlt, refl, tone} or null for bare glass
// The film doesn't just darken the view — it changes the LIGHT IN THE ROOM.
// Scale the interior daylight rig (sun, sky bounce, fill) by the film's
// transmission so picking a shade visibly calms the space; hold-to-compare
// (film=null) snaps back to full sun. Floors keep the scene from dying at 5%.
function interiorDaylight() {
  if (state.buildingView !== "interior" || !state.buildingPrep) return;
  const film = state.buildingFilm;
  // interior daylight tracks the film's ACTUAL transmission (VLT), not the
  // softened visual curve — a 20% film passes 20% of the light, and the room
  // should show it. Small floors keep a 5% film from blacking out the scene.
  const v = film ? Math.max(0, Math.min(1, film.vlt / 100)) : 1.0;
  if (state.keyLight) {
    state.keyLight.intensity = 3.0 * (0.05 + 0.95 * v);
    // warm films warm the sunlight they pass
    state.keyLight.color.setHex(film && film.tone === "warm" ? 0xffe6c4 : 0xfff4e8);
  }
  if (state.buildingHemi) state.buildingHemi.intensity = 0.46 * (0.3 + 0.7 * v);
  if (state.interiorFill) state.interiorFill.intensity = 2 * (0.45 + 0.55 * v);
  // the env map is a big constant light source — it must dim too or it keeps
  // the room bright no matter what film is on the glass
  setBuildingEnvIntensity(0.45 * (0.3 + 0.7 * v));
}

function applyBuildingFilm(film) {
  const prep = state.buildingPrep;
  if (!prep || !prep.buildingGlass) return;
  const m = prep.buildingGlass;
  interiorDaylight();
  if (!film) {
    m.color.setScalar(1);
    m.envMapIntensity = 1;
    m.metalness = 0;
    return;
  }
  const s = tintScalar(film.vlt);
  m.color.setScalar(s);
  if (film.tone === "warm") { m.color.g *= 0.84; m.color.b *= 0.64; }
  const r = (film.refl || 0) / 100;
  m.envMapIntensity = 1 + r * 3.2;
  m.metalness = r * 0.4;
}

// ---------------------------------------------------------------- public API
window.VIEWER3D = {
  mount,
  fleet: FLEET,
  credit: "",
  zones: ZONES,
  environments: ENVIRONMENTS.map((e) => ({ id: e.id, name: e.name, swatch: e.swatch })),
  // the set the viewer is showing OR already fading to — the swap lands after
  // a short cross-fade, and a caller asking "what's selected?" right after
  // setEnvironment must get the new answer, not the outgoing set
  get environment() { return state.envTarget || state.envId; },
  setEnvironment(id) {
    const e = ENVIRONMENTS.find((x) => x.id === id);
    if (!e) return;
    const from = state.envTarget || state.envId;
    state.envTarget = id; // latest request wins, whatever is still mid-fade
    if (state.envFadeEl && from !== id) {
      // fade toward the new set's tone, swap while covered, fade back — smooth
      state.envFadeEl.style.background = e.swatch || "#cfd3d7";
      state.envFadeEl.style.opacity = "0.92";
      setTimeout(() => {
        if (state.envTarget !== id) return; // superseded by a later pick
        applyEnvironment(id);
        if (state.renderer) state.renderer.render(state.scene, state.camera);
        requestAnimationFrame(() => { state.envFadeEl.style.opacity = "0"; });
      }, 170);
    } else if (state.envId !== id) applyEnvironment(id);
  },
  get carReady() { return state.carReady; },
  preloadEnvironments() { preloadEnvironments(true); },
  // px the car is raised in frame (room for the on-render control dock)
  setViewShift(up, left) {
    if ((state.viewShift || 0) === (up || 0) && (state.viewShiftX || 0) === (left || 0)) return;
    state.viewShift = up || 0; state.viewShiftX = left || 0; resize();
  },
  hiddenCars: HIDDEN_CARS,
  loadCar(idOrCfg) {
    const cfg = typeof idOrCfg === "string" ? (FLEET.find((f) => f.id === idOrCfg) || HIDDEN_CARS[idOrCfg]) : idOrCfg;
    if (cfg) loadCar(cfg);
  },
  setPaint(hex, finish) { state.paint = { hex, finish }; applyPaint(); },
  // Paint protection film: null = bare paint, else
  // { coverage: partial|front|track|vehicle|accents, finish: gloss|matte|blak|matteblak|gunmetal|carbon, accent }
  setPPF(cfg, quiet) {
    state.ppf = cfg || null;
    applyPPF();
    // { highlight: true }: keep the coverage highlight on after the selection flash
    if (quiet) { _ppfAnim++; ppfU.ppfHL.value = ppfRest(cfg); ppfU.ppfEdge.value = 0; }
    else pulsePPF();
  },
  get ppfFinishes() { return Object.keys(PPF_FINISH); },
  // vlts: {windshield, front, rear, back} — null/undefined = factory glass
  setTint(vlts) {
    if (!state.zoneMats) return;
    const light = cabinLight(vlts);
    state.cabinLight = light;
    ZONES.forEach((z) => {
      const m = state.zoneMats[z];
      if (m) m.color.setScalar(tintScalar(vlts && vlts[z] != null ? vlts[z] : null, light));
    });
    applyCabin();
  },
  // cinematic reveal (armed by the app before the first car shows)
  armReveal,
  playReveal,
  disarmReveal,
  revealScrub: (ms) => { ensureRevealRig(); revealApply(Math.min(1, ms / REVEAL.dur)); }, // frame-stepping for visual QA (use with ?revealDebug)
  revealRigInfo() { // QA: what the reveal rig collected
    const r = state.revealRig;
    return r && {
      lamps: r.lamps.map(([m, b]) => [m.name, b, m.emissiveIntensity]),
      spots: r.spots.map((s) => ({ pos: s.position.toArray().map((v) => +v.toFixed(2)), int: +s.intensity.toFixed(2), vis: s.visible })),
    };
  },
  renderBench(n = 30) { // wall-clock for n back-to-back renders; QA-only
    const s = performance.now();
    for (let i = 0; i < n; i++) state.renderer.render(state.scene, state.camera);
    return +(performance.now() - s).toFixed(1);
  },
  // architectural mode
  loadBuilding(cfg) { loadCar({ ...cfg, building: true }); },
  get isBuilding() { return !!state.buildingPrep; },
  setBuildingFilm(film) { state.buildingFilm = film || null; applyBuildingFilm(state.buildingFilm); },
  setBuildingView(view) { state.buildingView = view === "interior" ? "interior" : "exterior"; applyBuildingView(state.buildingView); },
  get buildingView() { return state.buildingView; },
  // returns the zone name under the pointer, or null
  pickZone(clientX, clientY) {
    if (!state.renderer || !state.zoneMeshes || state.buildingPrep) return null;
    if (state.suppressPickUntil && performance.now() < state.suppressPickUntil) return null; // reveal skip-tap
    const r = state.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - r.left) / r.width) * 2 - 1,
      -((clientY - r.top) / r.height) * 2 + 1
    );
    state.camera.updateMatrixWorld();           // render loop may be paused (background tab)
    state.scene.updateMatrixWorld(true);
    state.raycaster.setFromCamera(ndc, state.camera);
    // raycast the whole car so opaque bodywork occludes glass behind it —
    // clicking a door must not select the window on the far side
    if (!state.carRoot) return null;
    const hits = state.raycaster.intersectObject(state.carRoot, true);
    if (!hits.length) return null;
    const hitMesh = hits[0].object;
    for (const z of ZONES) {
      if (state.zoneMeshes[z].includes(hitMesh)) return z;
    }
    return null;
  },
  // soft emissive pulse on a zone so picking feels tactile: instant on (no lag,
  // and background-tab-proof), eased fade-out, gentle color + intensity so the
  // geometry-split zone edges don't read as a hard painted slab
  flashZone(zone) {
    const m = state.zoneMats && state.zoneMats[zone];
    if (!m || !m.emissive) return;
    state.flashGen = (state.flashGen || 0) + 1;
    const gen = state.flashGen;
    ZONES.forEach((z) => {                       // clear any superseded pulse
      const zm = state.zoneMats[z];
      if (zm) zm.emissiveIntensity = 0;
    });
    m.emissive.setHex(0x5e93cf);
    const PEAK = 0.6, HOLD = 140, DOWN = 420;
    m.emissiveIntensity = PEAK;                  // synchronous — immediate feedback
    const t0 = performance.now();
    const smooth = (u) => u * u * (3 - 2 * u);
    const tick = (now) => {
      if (gen !== state.flashGen) return;
      const t = now - t0;
      if (t < HOLD) { requestAnimationFrame(tick); return; }
      if (t < HOLD + DOWN) {
        m.emissiveIntensity = PEAK * (1 - smooth((t - HOLD) / DOWN));
        requestAnimationFrame(tick);
        return;
      }
      m.emissiveIntensity = 0;
    };
    requestAnimationFrame(tick);
    setTimeout(() => {                           // rAF can be throttled in hidden tabs
      if (gen === state.flashGen) m.emissiveIntensity = 0;
    }, HOLD + DOWN + 150);
  },
  setView(x, y, z) { if (state.camera) { state.camera.position.set(x, y, z); state.controls.update(); } },
  snapshot(w = 900, q = 0.82) {
    if (!state.renderer) return null;
    state.renderer.render(state.scene, state.camera);
    const src = state.renderer.domElement;
    const c = document.createElement("canvas");
    c.width = w; c.height = Math.round(w * src.height / src.width);
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", q);
  },
  // TEST-ONLY: force a render pixel ratio to reproduce low-DPR jaggedness and
  // A/B the supersampling fix. Returns the resulting render-buffer size.
  qualityProbe(pr) {
    if (!state.renderer) return null;
    state.renderer.setPixelRatio(pr);
    resize();
    state.renderer.render(state.scene, state.camera);
    const cv = state.renderer.domElement;
    return { pr, buffer: [cv.width, cv.height] };
  },
  debugPick(clientX, clientY) {
    const r = state.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - r.left) / r.width) * 2 - 1,
      -((clientY - r.top) / r.height) * 2 + 1
    );
    state.camera.updateMatrixWorld();
    state.scene.updateMatrixWorld(true);
    state.raycaster.setFromCamera(ndc, state.camera);
    const sceneHits = state.raycaster.intersectObjects(state.scene.children, true)
      .slice(0, 4).map((h) => (h.object.material && h.object.material.name) || h.object.name);
    return {
      rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      ndc: [+ndc.x.toFixed(2), +ndc.y.toFixed(2)],
      zoneCounts: Object.fromEntries(ZONES.map((z) => [z, state.zoneMeshes ? state.zoneMeshes[z].length : -1])),
      sceneHits,
    };
  },
  debugGlass() {
    const g = (z) => state.zoneMats && state.zoneMats[z] ? state.zoneMats[z].color.getHexString() : null;
    return Object.fromEntries(ZONES.map((z) => [z, g(z)]));
  },
  // QA: flood one material (by material name, or by a mesh that uses it) in a
  // loud colour to see which parts of the model it paints
  debugHL(which, hex = "#ff00ff") {
    if (!state.carRoot) return 0;
    let n = 0;
    state.carRoot.traverse((o) => {
      if (!o.isMesh) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach((m) => {
        if (!m || !(m.name === which || o.name === which)) return;
        if (m.color) m.color.set(hex);
        if (m.emissive) { m.emissive.set(hex); m.emissiveIntensity = 0.6; }
        m.map = null; m.needsUpdate = true; n++;
      });
    });
    return n;
  },
  // QA: per glass zone, where its triangles sit (z bands), how they tilt, and
  // whether their winding faces the way their normals say
  debugGlassTris() {
    const out = {};
    if (!state.zoneMeshes) return out;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), fn = new THREE.Vector3();
    ZONES.forEach((z) => {
      const bands = {};
      (state.zoneMeshes[z] || []).forEach((m) => {
        m.updateWorldMatrix(true, false);
        const pos = m.geometry.getAttribute("position"), nor = m.geometry.getAttribute("normal");
        const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
        for (let i = 0; i < pos.count; i += 3) {
          a.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          b.fromBufferAttribute(pos, i + 1).applyMatrix4(m.matrixWorld);
          c.fromBufferAttribute(pos, i + 2).applyMatrix4(m.matrixWorld);
          n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
          fn.copy(b).sub(a).cross(c.clone().sub(a));
          const area = fn.length() / 2; fn.normalize();
          const cz = (a.z + b.z + c.z) / 3, cy = (a.y + b.y + c.y) / 3, cx = (a.x + b.x + c.x) / 3;
          const key = (Math.round(cz * 2) / 2).toFixed(1);
          const r = bands[key] || (bands[key] = { n: 0, area: 0, ny: 0, y: 0, flipped: 0, inward: 0 });
          r.n++; r.area += area; r.ny += Math.abs(n.y) * area; r.y += cy * area;
          if (fn.dot(n) < 0) r.flipped++;
          // does the geometric face normal point away from the cabin centre (0, 1, z)?
          if (fn.x * cx + fn.y * (cy - 1.0) + fn.z * (cz < -1 ? -1 : cz > 1 ? 1 : 0) < 0) r.inward++;
        }
      });
      Object.values(bands).forEach((r) => { r.ny = +(r.ny / r.area).toFixed(2); r.y = +(r.y / r.area).toFixed(2); r.area = +r.area.toFixed(2); });
      out[z] = bands;
    });
    return out;
  },
  // QA: meshes with world centre + size (find parts by where they sit)
  debugMeshes() {
    const out = [];
    if (!state.carRoot) return out;
    state.carRoot.updateMatrixWorld(true);
    state.carRoot.traverse((o) => {
      if (!o.isMesh) return;
      const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3());
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      out.push({ mesh: o.name, mat: m && m.name, map: !!(m && m.map), metal: m && m.metalness, rough: m && m.roughness,
        c: [c.x, c.y, c.z].map((v) => +v.toFixed(2)), s: [z.x, z.y, z.z].map((v) => +v.toFixed(2)) });
    });
    return out;
  },
  // QA: every car material with its look-defining properties + where it sits
  // QA: the PPF frame + paint islands near the A-pillar base (mirror caps)
  debugPPF() {
    const f = state.ppfFrame;
    if (!f || !state.carRoot) return null;
    const ax = f.axisX ? "x" : "z", lat = f.axisX ? "z" : "x", fs = f.front;
    const v = new THREE.Vector3(), out = [];
    state.carRoot.updateMatrixWorld(true);
    state.carRoot.traverse((o) => {
      if (!o.isMesh) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      if (!ms.some((m) => state.bodyMats.includes(m))) return;
      const g = o.geometry, pos = g.getAttribute("position"), idx = g.index;
      if (!idx) return;
      // union-find over welded positions
      const key = new Map(), parent = new Int32Array(pos.count).map((_, i) => i);
      const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
      for (let i = 0; i < pos.count; i++) {
        const k = pos.getX(i).toFixed(5) + "," + pos.getY(i).toFixed(5) + "," + pos.getZ(i).toFixed(5);
        const j = key.get(k); if (j === undefined) key.set(k, i); else parent[find(i)] = find(j);
      }
      for (let t = 0; t < idx.count; t += 3) {
        const a = find(idx.getX(t)), b = find(idx.getX(t + 1)), c = find(idx.getX(t + 2));
        parent[b] = a; parent[find(c)] = a;
      }
      const boxes = new Map();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        const r = find(i); let bx = boxes.get(r);
        if (!bx) { bx = { n: 0, u0: 1e9, u1: -1e9, y0: 1e9, y1: -1e9, l0: 1e9, l1: -1e9 }; boxes.set(r, bx); }
        const u = v[ax] * fs, l = Math.abs(v[lat]);
        bx.n++; bx.u0 = Math.min(bx.u0, u); bx.u1 = Math.max(bx.u1, u); bx.y0 = Math.min(bx.y0, v.y); bx.y1 = Math.max(bx.y1, v.y); bx.l0 = Math.min(bx.l0, l); bx.l1 = Math.max(bx.l1, l);
      }
      boxes.forEach((b) => {
        if (b.u1 < f.door - 1.0 || b.u0 > f.door + 0.6 || b.y1 < f.belt - 0.25 || b.y0 > f.belt + 0.5) return;
        const r = (x) => +x.toFixed(3);
        out.push({ mesh: o.name, n: b.n, u: [r(b.u0), r(b.u1)], y: [r(b.y0), r(b.y1)], lat: [r(b.l0), r(b.l1)] });
      });
    });
    return { frame: f, islands: out.sort((a, b) => b.lat[1] - a.lat[1]).slice(0, 12) };
  },
  debugPPFLook(hl, fres, tex, texK) { PPF_HIGHLIGHT = hl; PPF_FRES = fres; PPF_TEX = tex || 0; PPF_TEX_K = texK || 0; applyPPF(); if (state.ppf) { _ppfAnim++; ppfU.ppfHL.value = ppfRest(state.ppf); } },
  debugMatInfo() {
    const out = new Map();
    if (!state.carRoot) return [];
    state.carRoot.updateMatrixWorld(true);
    state.carRoot.traverse((o) => {
      if (!o.isMesh) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
      ms.forEach((m) => {
        if (!m) return;
        let r = out.get(m);
        if (!r) {
          r = { name: m.name, type: m.type, color: m.color ? "#" + m.color.getHexString() : null,
            metal: m.metalness, rough: m.roughness, env: m.envMapIntensity, cc: m.clearcoat,
            map: !!m.map, normal: !!m.normalMap, mr: !!m.metalnessMap || !!m.roughnessMap, ao: !!m.aoMap,
            emissive: m.emissive ? "#" + m.emissive.getHexString() : null, opacity: m.opacity, transparent: m.transparent,
            meshes: 0, ys: [], names: [] };
          out.set(m, r);
        }
        r.meshes++;
        if (r.ys.length < 4) r.ys.push(+c.y.toFixed(2));
        if (r.names.length < 3) r.names.push(o.name);
      });
    });
    return [...out.values()];
  },
  // QA: live material / lighting experiments (fn gets the internals, then re-render)
  debugTune(fn) {
    const r = fn({ state, THREE, FINISH, ENVIRONMENTS, studioEnvMap, studioCache: _studioEnv });
    if (state.renderer) { state.renderer.shadowMap.needsUpdate = true; state.renderer.render(state.scene, state.camera); }
    return r;
  },
  debugMats() {
    const out = [];
    state.scene && state.scene.traverse((o) => {
      if (o.isMesh) out.push({ mesh: o.name, parent: o.parent && o.parent.name, mat: Array.isArray(o.material) ? o.material.map(m => m.name).join("|") : o.material.name });
    });
    return out;
  },
  debugPlates() {
    return {
      group: !!state.plateGroup,
      plates: state.plateGroup ? state.plateGroup.children.map((m) => ({
        name: m.name, pos: m.position.toArray().map((v) => +v.toFixed(2)),
      })) : [],
      lastRun: window.__plateDebug || null,
    };
  },
};
// any call that can change what's on screen keeps frames coming for a moment
// (async loads, eased fades and pulses included); readers are harmless extras
Object.keys(window.VIEWER3D).forEach((k) => {
  const d = Object.getOwnPropertyDescriptor(window.VIEWER3D, k);
  if (!d || typeof d.value !== "function" || k === "mount") return;
  const f = d.value;
  window.VIEWER3D[k] = function (...a) { const r = f.apply(this, a); invalidate(1500); return r; };
});
document.dispatchEvent(new Event("viewer3d-ready"));
