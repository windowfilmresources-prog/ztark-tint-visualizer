"""Wheel pass for a shipped car GLB: give the wheels real depth.

Silver rims rendered flat (Nathan: "matte chrome"): the viewer's image-based
light has no occlusion, so the barrel, pockets and brakes behind the spokes
lit exactly as bright as the spoke faces. This bakes ambient occlusion into a
vertex colour (exported as COLOR_0, which three.js multiplies into the base
colour, reflections included) for the wheel materials only. Optionally it also
splits parts that share one material with the rim (the F-150's brake disc is
"Chrome" like its spokes) into their own materials so the viewer can finish
them separately.

  Blender --background --disable-autoexec --python wheel_ao.py -- in.glb out.glb '<json cfg>'

cfg:
  tyre:   tyre material name (finds the four wheels)
  ao:     materials whose faces keep the baked AO (everything else stays 1.0)
  split:  [{from, to, rmax?, dmin?}] - islands of `from` inside a wheel move to
          material `to`; rmax / dmin (fractions of the tyre radius) limit it to
          islands that stay within that radius / start at least that deep
          behind the tyre's outer face. Rules apply in order, first match wins.
  dist:   AO distance as a fraction of the tyre radius (default 0.3)
  floor:  darkest AO value kept (default 0.18); gamma: AO curve (default 1.0)
  samples: Cycles samples (default 96)
"""
import bpy, bmesh, sys, json, math
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
SRC, DST, CFG = argv[0], argv[1], json.loads(argv[2])

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
mnames = lambda o: [s.material.name if s.material else "" for s in o.material_slots]

# ---- the four wheels, from the tyre faces
pts = []
for o in objs:
    names = mnames(o)
    if CFG["tyre"] not in names:
        continue
    slots = {i for i, n in enumerate(names) if n == CFG["tyre"]}
    mw = o.matrix_world
    for p in o.data.polygons:
        if p.material_index in slots:
            pts.extend(mw @ o.data.vertices[v].co for v in p.vertices)
assert pts, "no tyre faces"
ctr = sum(pts, Vector()) / len(pts)
groups = {}
for p in pts:
    groups.setdefault((p.x > ctr.x, p.y > ctr.y), []).append(p)
WHEELS = []
for g in groups.values():
    lo = Vector((min(p.x for p in g), min(p.y for p in g), min(p.z for p in g)))
    hi = Vector((max(p.x for p in g), max(p.y for p in g), max(p.z for p in g)))
    c = (lo + hi) / 2
    ext = hi - lo
    ax = 0 if ext.x < ext.y else 1               # the thin horizontal extent is the axle
    R = ext.z / 2
    out_sign = 1 if c[ax] > ctr[ax] else -1      # outboard side
    outer = hi[ax] if out_sign > 0 else lo[ax]
    WHEELS.append(dict(c=c, R=R, ax=ax, s=out_sign, outer=outer, width=ext[ax]))
    print("wheel c=%s R=%.3f axle=%s" % (tuple(round(v, 3) for v in c), R, "xy"[ax]))
R0 = sum(w["R"] for w in WHEELS) / len(WHEELS)


def wheel_of(p, pad=0.06):
    """(wheel, radius fraction, depth fraction behind the outer face) or None."""
    for w in WHEELS:
        ax = w["ax"]
        o1, o2 = [i for i in range(3) if i != ax]
        r = math.hypot(p[o1] - w["c"][o1], p[o2] - w["c"][o2]) / w["R"]
        d = (w["outer"] - p[ax]) * w["s"] / w["R"]
        if r < 1.0 and -pad < d < w["width"] / w["R"] + 0.6:
            return w, r, d
    return None


def material(name, like):
    m = bpy.data.materials.get(name)
    if m is None:
        m = like.copy()
        m.name = name
    return m


# ---- split rules (islands found on a welded copy, mapped back by face index)
for rule in CFG.get("split", []):
    moved = 0
    for o in objs:
        names = mnames(o)
        if rule["from"] not in names:
            continue
        src_slots = {i for i, n in enumerate(names) if n == rule["from"]}
        bm = bmesh.new()
        bm.from_mesh(o.data)
        lay = bm.faces.layers.int.new("fid")
        for f in bm.faces:
            f[lay] = f.index
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=R0 * 0.002)
        bm.faces.ensure_lookup_table()
        mw = o.matrix_world
        seen, hits = set(), []
        for f in bm.faces:
            if f.index in seen or f.material_index not in src_slots:
                continue
            stack, comp = [f], []
            seen.add(f.index)
            while stack:
                g = stack.pop()
                comp.append(g)
                for e in g.edges:
                    for h in e.link_faces:
                        if h.index not in seen and h.material_index in src_slots:
                            seen.add(h.index)
                            stack.append(h)
            cs = [mw @ g.calc_center_median() for g in comp]
            cen = sum(cs, Vector()) / len(cs)
            hit = wheel_of(cen)
            if not hit:
                continue
            w = hit[0]
            stats = [wheel_of(p, 1.0) for p in cs]
            rs = [s[1] for s in stats if s and s[0] is w]
            ds = [s[2] for s in stats if s and s[0] is w]
            if not rs:
                continue
            if "rmax" in rule and max(rs) > rule["rmax"]:
                continue
            if "dmin" in rule and min(ds) < rule["dmin"]:
                continue
            hits.extend(g[lay] for g in comp)
        bm.free()
        if not hits:
            continue
        like = bpy.data.materials[rule["from"]]
        m = material(rule["to"], like)
        if m.name not in mnames(o):
            o.data.materials.append(m)
        slot = mnames(o).index(m.name)
        for i in hits:
            o.data.polygons[i].material_index = slot
        moved += len(hits)
    print("split %s -> %s: %d faces" % (rule["from"], rule["to"], moved))

# ---- AO bake into a point colour attribute on every mesh carrying a wheel material
AO = set(CFG["ao"])
targets = [o for o in objs if AO & set(mnames(o))]
print("AO targets:", len(targets), sorted(AO))
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = int(CFG.get("samples", 96))
if sc.world is None:
    sc.world = bpy.data.worlds.new("w")
sc.world.light_settings.distance = R0 * float(CFG.get("dist", 0.3))
for o in targets:
    me = o.data
    if "WheelAO" in me.color_attributes:
        me.color_attributes.remove(me.color_attributes["WheelAO"])
    a = me.color_attributes.new("WheelAO", "FLOAT_COLOR", "POINT")
    me.color_attributes.active_color = a
bpy.ops.object.select_all(action="DESELECT")
for o in targets:
    o.select_set(True)
bpy.context.view_layer.objects.active = targets[0]
bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")

floor, gamma = float(CFG.get("floor", 0.18)), float(CFG.get("gamma", 1.0))
for o in targets:
    me = o.data
    names = mnames(o)
    keep = {i for i, n in enumerate(names) if n in AO}
    inwheel = set()
    for p in me.polygons:
        if p.material_index in keep:
            inwheel.update(p.vertices)
    col = me.color_attributes["WheelAO"]
    raw = [col.data[i].color[0] for i in inwheel]
    if raw:
        hist = [0] * 10
        for v in raw:
            hist[min(9, max(0, int(v * 10)))] += 1
        print("raw AO %-16s %s" % (o.name, " ".join("%d" % (100 * h // len(raw)) for h in hist)))
    lo = 1.0
    for i, d in enumerate(col.data):
        v = d.color[0] if i in inwheel else 1.0
        v = floor + (1 - floor) * (max(0.0, min(1.0, v)) ** gamma) if i in inwheel else 1.0
        lo = min(lo, v)
        d.color = (v, v, v, 1.0)
    print("baked %-16s verts=%d wheel=%d min=%.2f" % (o.name, len(me.vertices), len(inwheel), lo))

bpy.ops.export_scene.gltf(
    filepath=DST, export_format="GLB",
    export_vertex_color="NAME", export_vertex_color_name="WheelAO",
    export_image_format="AUTO",
)
print("wrote", DST)
