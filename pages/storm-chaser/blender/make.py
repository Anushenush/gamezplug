"""Models of Storm Chaser, made in Blender and packed for the game.

    pip install bpy        (Blender as a Python module; 5.3 was used)
    python blender/make.py [--render]

Builds every model with Blender's modifiers, bakes soft contact shade (ambient occlusion) into the points, and writes
src/models/models.bin.gz, which src/js/models.js reads. --render also saves a picture of each model in /tmp/storm-models.
Blender's axes: x to the right, z up, and the front of a vehicle towards -y. In the game that front is +z.
"""
import json, math, os, random, struct, sys
import bpy, bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
# Material numbers; src/js/models.js gives each its colour, roughness and metal.
M = {n: i for i, n in enumerate(["paint", "armour", "rubber", "glass", "steel", "head", "tail", "amber", "black", "orange", "barnred", "white", "tin", "wood", "oldwood", "roof", "bark", "leaf", "brick", "straw", "green", "yellow", "lamp", "window", "coat", "skin", "lens", "strip"])}

class Model:
    """Parts gathered into one mesh. Each part is a loose piece, which is what the game tears a building into."""
    def __init__(self): self.v, self.f, self.m, self.s = [], [], [], []
    def add(self, bm, mat, at=None, smooth=False):
        if at is not None: bmesh.ops.transform(bm, matrix=at, verts=bm.verts)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        o = len(self.v); bm.verts.index_update()
        self.v += [v.co.copy() for v in bm.verts]
        for f in bm.faces: self.f.append([o + v.index for v in f.verts]); self.m.append(M[mat]); self.s.append(smooth)
        bm.free()
    def box(self, c, d, mat, bevel=0.0, rot=(0, 0, 0), seg=1, taper=None):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            v.co = Vector((v.co.x * d[0], v.co.y * d[1], v.co.z * d[2]))
            if taper and v.co.z > 0: v.co.x *= taper[0]; v.co.y *= taper[1]
        if bevel: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(d) * 0.45), segments=seg, affect="EDGES", profile=0.6)
        self.add(bm, mat, Matrix.Translation(c) @ euler(rot))
    def cyl(self, a, b, r, mat, n=10, r2=None, caps=True, smooth=True):
        a, b = Vector(a), Vector(b); d = b - a; bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=caps, segments=n, radius1=r, radius2=r if r2 is None else max(r2, 1e-4), depth=d.length)
        q = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        self.add(bm, mat, Matrix.Translation((a + b) / 2) @ q, smooth)
    def tube(self, pts, r, mat, n=6):
        for a, b in zip(pts, pts[1:]): self.cyl(a, b, r, mat, n, caps=False)
    def loft(self, rings, mat, caps=True, bevel=0.0, smooth=False):
        bm = bmesh.new(); vs = [[bm.verts.new(p) for p in r] for r in rings]; n = len(rings[0])
        for a, b in zip(vs, vs[1:]):
            for i in range(n):
                q = [a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]]
                if len({v.co.to_tuple(5) for v in q}) > 2: bm.faces.new(q)
        if caps: bm.faces.new(vs[0][::-1]); bm.faces.new(vs[-1])
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        if bevel:
            sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.3]
            bmesh.ops.bevel(bm, geom=sharp, offset=bevel, segments=2, affect="EDGES", profile=0.6)
        self.add(bm, mat, None, smooth)
    def plate(self, pts, thick, mat, bevel=0.0):
        """A flat plate through the points, `thick` deep along its normal."""
        p = [Vector(x) for x in pts]; nrm = (p[1] - p[0]).cross(p[2] - p[0]).normalized() * thick
        self.loft([p, [x + nrm for x in p]], mat, True, bevel)
    def lathe(self, prof, mat, n=24, axis="x", at=(0, 0, 0), smooth=True):
        rings = []
        for i in range(n):
            a = i / n * math.tau
            rings.append([(x, r * math.cos(a), r * math.sin(a)) if axis == "x" else (r * math.cos(a), r * math.sin(a), x) for x, r in prof])
        bm = bmesh.new(); vs = [[bm.verts.new(p) for p in r] for r in rings]
        for i in range(n):
            for k in range(len(prof) - 1): bm.faces.new([vs[i][k], vs[(i + 1) % n][k], vs[(i + 1) % n][k + 1], vs[i][k + 1]])
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        self.add(bm, mat, Matrix.Translation(at), smooth)

def euler(r): return Matrix.Rotation(r[2], 4, "Z") @ Matrix.Rotation(r[1], 4, "Y") @ Matrix.Rotation(r[0], 4, "X")

# ---- the interceptor: half of it (x >= 0), mirrored by the game ----
def truck():
    t = Model()
    # A section of the hull: half width at sill, belt and top, and their heights.
    def hull(y, ws, wb, wt, z0, zb, zt): return [(0, y, z0), (ws, y, z0), (wb, y, z0 + 0.12), (wb + 0.015, y, zb - 0.05), (wt, y, zt), (0, y, zt + 0.02)]
    # Nose and bonnet: a long flat bonnet that falls to a blunt nose.
    t.loft([hull(-2.86, .70, .80, .72, .74, 1.12, 1.20), hull(-2.72, .74, .86, .80, .70, 1.18, 1.29), hull(-2.0, .74, .90, .84, .66, 1.24, 1.37), hull(-1.22, .74, .93, .87, .62, 1.28, 1.43)], "paint", bevel=.018)
    # Cabin to the belt, then the bed.
    t.loft([hull(-1.215, .82, .955, .93, .56, 1.30, 1.42), hull(.92, .82, .965, .94, .56, 1.31, 1.44)], "paint", bevel=.016)
    t.loft([hull(.93, .80, .965, .94, .62, 1.33, 1.46), hull(2.62, .80, .945, .92, .70, 1.35, 1.48)], "paint", bevel=.018)
    # The greenhouse: pillars, glass set in, and a roof plate.
    A0, A1 = (.90, -1.16, 1.42), (.72, -.52, 2.02); B0, B1 = (.92, .90, 1.44), (.76, .74, 2.04)
    t.plate([(0, -1.14, 1.42), (.86, -1.10, 1.42), (.695, -.51, 2.0), (0, -.55, 2.0)], -.02, "glass")
    t.plate([(.895, -1.02, 1.44), (.915, .82, 1.45), (.757, .69, 2.01), (.722, -.42, 2.0)], -.02, "glass")
    t.plate([(0, .90, 1.46), (.86, .88, 1.46), (.71, .755, 2.0), (0, .775, 2.0)], .02, "glass")
    for a, b, r in ((A0, A1, .045), (B0, B1, .055), ((.915, -.10, 1.44), (.75, -.06, 2.02), .04)): t.cyl(a, b, r, "paint", 6, smooth=False)
    t.loft([[(0, y, z - .03), (w, y, z - .03), (w + .02, y, z + .01), (w - .05, y, z + .07), (0, y, z + .09)] for y, w, z in ((-.60, .70, 1.99), (-.45, .76, 2.02), (.72, .79, 2.04), (.86, .74, 2.01))], "paint", bevel=.01)
    # Armour bolted over the doors, sill and wings, with gaps between the plates.
    for y0, y1 in ((-1.12, -.12), (-.07, .86)):
        t.plate([(.965, y0, .70), (.965, y1, .70), (.985, y1, 1.24), (.985, y0, 1.24)], .035, "armour", .01)
        for y in (y0 + .07, (y0 + y1) / 2, y1 - .07):
            for z in (.75, 1.19): t.cyl((.99, y, z), (1.032, y, z), .016, "steel", 6)
        t.box((1.03, y1 - .16, 1.32), (.03, .17, .035), "black", .008)
    # Hinged skirts that drop to the ground when it anchors itself.
    for y0, y1 in ((-1.0, -.06), (-.02, .92)): t.plate([(.93, y0, .34), (.93, y1, .34), (.985, y1, .66), (.985, y0, .66)], .025, "armour", .006)
    # Wheel arches.
    for cy in (-1.95, 1.78):
        arc = [(cy + math.cos(a) * .60, .52 + math.sin(a) * .60) for a in [math.pi * k / 10 for k in range(11)]]
        t.loft([[(.72, y, z), (1.09, y, z), (1.09, cy + (y - cy) * 1.09, .52 + (z - .52) * 1.09), (.72, cy + (y - cy) * 1.09, .52 + (z - .52) * 1.09)] for y, z in arc], "black", bevel=.01)
        t.loft([[(.70, y, z), (.945, y, z), (.945, y, z - .015), (.70, y, z - .015)] for y, z in arc], "black")
        t.plate([(.78, cy + .67, .30), (1.07, cy + .67, .30), (1.07, cy + .66, .62), (.78, cy + .66, .62)], .02, "rubber")
    # Front: grille, lamps, winch bumper with a push bar.
    t.box((0, -2.90, .97), (1.05, .05, .26), "black", .01)
    for z in (.87, .94, 1.01, 1.08): t.box((.26, -2.935, z), (.53, .03, .022), "steel", .004)
    t.box((.66, -2.86, 1.0), (.27, .12, .22), "black", .02); t.cyl((.66, -2.90, 1.0), (.66, -2.945, 1.0), .085, "head", 14); t.box((.66, -2.92, .865), (.25, .05, .04), "amber", .008)
    t.loft([[(0, y, z0), (w, y, z0), (w, y, z1), (0, y, z1)] for y, w, z0, z1 in ((-3.20, .62, .50, .76), (-3.12, .86, .48, .80), (-2.86, 1.0, .50, .80))], "armour", bevel=.02)
    t.tube([(.40, -3.18, .52), (.40, -3.27, .80), (.40, -3.20, 1.20), (0, -3.20, 1.20)], .035, "black", 8); t.tube([(.40, -3.25, .92), (.84, -3.10, .92), (.84, -2.95, 1.10)], .028, "black", 7)
    t.cyl((.16, -3.23, .64), (.16, -3.30, .64), .05, "head", 10); t.box((.50, -3.225, .62), (.10, .05, .08), "steel", .01)
    # Bonnet: bulge, vents, and the snorkel up the pillar.
    t.loft([[(0, y, z), (w, y, z), (w - .05, y, z + .05), (0, y, z + .06)] for y, w, z in ((-2.55, .30, 1.31), (-2.4, .36, 1.335), (-1.4, .40, 1.415))], "paint", bevel=.01)
    for k in range(4): t.box((.60, -1.90 + k * .12, 1.392 + k * .008), (.22, .05, .02), "black", .004, (.05, 0, 0))
    t.tube([(.93, -1.55, 1.30), (.96, -1.22, 1.44), (.83, -.62, 2.02), (.83, -.58, 2.22)], .042, "black", 7); t.box((.83, -.62, 2.26), (.11, .15, .12), "black", .02)
    # Hail cage over the windscreen.
    for x in (.10, .32, .54, .74): t.cyl((x, -1.24, 1.47), (x * .86, -.60, 2.10), .012, "steel", 5)
    for k in (0.08, .36, .64, .92): t.cyl((0, -1.24 + .64 * k, 1.47 + .63 * k), (.80 - .13 * k, -1.24 + .64 * k, 1.47 + .63 * k), .012, "steel", 5)
    # Mirrors.
    t.tube([(.93, -.98, 1.46), (1.16, -1.02, 1.52)], .02, "black", 5); t.box((1.19, -1.02, 1.60), (.13, .08, .25), "black", .02)
    # Roof rack: light bar, camera turret, instruments, aerials.
    for y in (-.38, .1, .62): t.cyl((0, y, 2.18), (.72, y, 2.18), .018, "black", 6)
    t.tube([(.72, -.46, 2.18), (.72, .72, 2.18)], .02, "black", 6)
    for y in (-.38, .62): t.cyl((.70, y, 2.05), (.70, y, 2.19), .018, "black", 6)
    t.box((0, -.50, 2.22), (1.30, .09, .11), "black", .015)
    for k in range(5): t.box((.07 + k * .13, -.548, 2.22), (.105, .02, .07), "head", .005)
    t.box((.52, .10, 2.25), (.34, .13, .09), "amber", .02)
    t.cyl((0, .30, 2.10), (0, .30, 2.26), .19, "armour", 16); t.lathe([(2.26, .20), (2.34, .205), (2.43, .16), (2.48, .09), (2.50, 0)], "glass", 16, "z", (0, .30, 0)); t.box((0, .10, 2.36), (.13, .16, .13), "black", .015)
    t.cyl((.60, .74, 2.10), (.60, .74, 3.05), .012, "steel", 5); t.box((.60, .74, 3.05), (.36, .03, .03), "steel", .005)
    for x in (.44, .76): t.lathe([(3.03, 0), (3.04, .04), (3.09, .045), (3.11, 0)], "white", 7, "z", (x, .74, 0))
    t.cyl((.28, .80, 2.08), (.34, 1.20, 3.35), .009, "black", 4)
    # Bed: a hard cover with a hatch, roll hoop, toolboxes and a spare wheel's cover.
    t.loft([[(0, y, z), (w, y, z), (w - .06, y, z + h), (0, y, z + h + .02)] for y, w, z, h in ((.98, .90, 1.44, .20), (1.2, .91, 1.45, .30), (2.45, .90, 1.46, .27), (2.60, .86, 1.47, .10))], "armour", bevel=.015)
    t.box((.36, 1.55, 1.785), (.52, .5, .03), "paint", .01); t.box((.88, 1.75, 1.60), (.10, .7, .16), "black", .02)
    for y in (1.02, 2.50): t.tube([(.88, y, 1.46), (.80, y, 1.92), (0, y, 1.94)], .028, "black", 7)
    t.tube([(.80, 1.02, 1.92), (.80, 2.50, 1.92)], .024, "black", 6)
    # Rear: lamps, plate, bumper, hazard panels.
    t.box((.83, 2.625, 1.16), (.14, .05, .34), "tail", .015); t.box((.40, 2.635, 1.05), (.76, .03, .44), "armour", .01); t.box((.34, 2.655, 1.08), (.60, .012, .13), "orange", .003)
    t.box((0, 2.74, .66), (1.86, .20, .20), "armour", .025); t.box((.70, 2.85, .66), (.13, .02, .07), "tail", .005); t.cyl((0, 2.82, .60), (0, 3.02, .60), .035, "steel", 8)
    # Stripe along the armour, and what shows underneath.
    t.plate([(1.0245, -1.08, .93), (1.0245, -.16, .93), (1.0265, -.16, 1.04), (1.0265, -1.08, 1.04)], .004, "orange"); t.plate([(1.0245, -.03, .93), (1.0245, .82, .93), (1.0265, .82, 1.04), (1.0265, -.03, 1.04)], .004, "orange")
    t.box((0, 0, .48), (1.1, 5.2, .16), "black", .03)
    for y in (-1.95, 1.78): t.cyl((0, y, .50), (.86, y, .50), .07, "black", 8); t.lathe([(-.16, 0), (-.13, .13), (.13, .13), (.16, 0)], "black", 10, "x", (0, y, .50))
    return t

def wheel():
    w = Model()
    w.lathe([(-.15, .30), (-.165, .36), (-.155, .47), (-.12, .505), (.12, .505), (.155, .47), (.165, .36), (.15, .30)], "rubber", 28)
    for i in range(28):
        a = i / 28 * math.tau; s = 1 if i % 2 else -1
        w.box((s * .085, math.cos(a) * .507, math.sin(a) * .507), (.135, .062, .028), "rubber", 0, (a - math.pi / 2, 0, 0))
    w.lathe([(.145, .305), (.165, .29), (.13, .25), (.06, .22), (.05, .10), (.10, .085), (.11, 0)], "steel", 20)
    for i in range(8): a = i / 8 * math.tau; w.box((.10, math.cos(a) * .16, math.sin(a) * .16), (.05, .05, .15), "black", .008, (a - math.pi / 2, 0, 0))
    for i in range(6): a = i / 6 * math.tau + .3; w.cyl((.08, math.cos(a) * .06, math.sin(a) * .06), (.125, math.cos(a) * .06, math.sin(a) * .06), .012, "steel", 5)
    w.lathe([(-.145, .30), (-.10, .24), (-.05, 0)], "black", 14)
    return w

# ---- the farm: each made of loose boards and sheets, so that it comes apart as one ----
def barn():
    b = Model(); r = random.Random(4); W, L, H, K, T = 5.2, 8.0, 4.6, 7.4, 9.0   # half width, half length, eaves, knee and ridge heights
    KX = 3.3
    def top(x):
        x = abs(x); return H + (K - H) * (W - x) / (W - KX) if x > KX else K + (T - K) * (KX - x) / KX
    n = 18
    for s in (-1, 1):     # gable ends in upright boards, with a door and a hay loft
        for i in range(n):
            x0, x1 = -W + 2 * W * i / n + .02, -W + 2 * W * (i + 1) / n - .02; xm = (x0 + x1) / 2; z0 = r.uniform(.05, .22)
            if s < 0 and abs(xm) < 1.9: z0 = 3.7
            y = s * (L + r.uniform(-.02, .02)); lo = [(x0, z0), (x1, z0), (x1, top(x1)), (x0, top(x0))]
            b.loft([[(x, y - .03, z) for x, z in lo], [(x, y + .03, z) for x, z in lo]], "barnred")
        for sx in (-1, 1): b.box((sx * W, s * (L + .03), H / 2), (.2, .16, H), "white")
    for s in (-1, 1):
        x = s * .98; b.box((x, -L - .05, 1.85), (1.86, .06, 3.5), "barnred"); 
        for z in (.2, 1.85, 3.5): b.box((x, -L - .10, z), (1.86, .05, .18), "white")
        for d in (-1, 1): b.box((x, -L - .10, 1.02 if d < 0 else 2.67), (.16, .04, 2.3), "white", 0, (0, d * .82, 0))
    b.box((0, -L - .06, 5.7), (1.7, .06, 1.6), "white"); b.box((0, -L - .09, 5.7), (1.45, .06, 1.35), "black")
    m = 14
    for s in (-1, 1):     # long walls and the roof's sheets of tin
        for i in range(m):
            y0 = -L + 2 * L * i / m; ym = y0 + L / m; b.box((s * (W - .02 + r.uniform(-.02, .02)), ym, H / 2 + .1), (.06, 2 * L / m - .04, H - .1), "barnred")
        for i in range(3): b.box((s * (W + .03), -L + 2 * L * (i + .5) / 3, 2.6), (.08, 1.1, 1.1), "white"); b.box((s * (W + .05), -L + 2 * L * (i + .5) / 3, 2.6), (.08, .9, .9), "window")
        for (xa, za), (xb, zb), k in (((W + .45, H - .45), (KX, K + .05), 9), ((KX + .05, K), (0, T + .06), 9)):
            for i in range(k):
                y0 = -L - .4 + (2 * L + .8) * i / k; y1 = y0 + (2 * L + .8) / k + .06; dz = r.uniform(0, .03)
                b.plate([(s * xa, y0, za + dz), (s * xa, y1, za + dz), (s * xb, y1, zb + dz), (s * xb, y0, zb + dz)], .04 * s, "tin")
    for y in (-3.2, 3.2):
        b.box((0, y, T + .5), (.9, .9, .9), "white"); b.loft([[(-.6, y - .6, T + .95), (.6, y - .6, T + .95), (.6, y + .6, T + .95), (-.6, y + .6, T + .95)], [(-.02, y - .02, T + 1.6), (.02, y - .02, T + 1.6), (.02, y + .02, T + 1.6), (-.02, y + .02, T + 1.6)]], "roof")
    for y in range(-6, 7, 4):     # the frame inside, which shows as the skin goes
        for s in (-1, 1): b.box((s * (W - .3), y, H / 2), (.24, .24, H), "oldwood")
        b.box((0, y, H), (2 * W - .5, .22, .22), "oldwood")
    return b

def house():
    h = Model(); r = random.Random(9); W, L, H, T = 3.6, 5.0, 5.4, 8.2
    h.box((0, 0, .2), (2 * W + .1, 2 * L + .1, .5), "brick")
    for s in (-1, 1):
        for i in range(12):  # clapboard
            z = .45 + i * .415
            h.box((s * W, 0, z + .2), (.07, 2 * L, .435), "white", 0, (0, -s * .10, 0)); h.box((0, s * L, z + .2), (2 * W, .07, .435), "white", 0, (s * .10, 0, 0))
        for i in range(6):
            z = H + i * .44; w = W * (T - z - .42) / (T - H); h.box((0, s * L, z + .2), (2 * w, .07, .45), "white", 0, (s * .10, 0, 0))
        for i in range(7):   # roof in strips of shingle
            y0 = -L - .5 + (2 * L + 1) * i / 7
            for a, b in ((0, .5), (.5, 1)):
                x0, x1 = (W + .5) * (1 - a), (W + .5) * (1 - b); z0, z1 = H - .4 + (T - H + .5) * a, H - .4 + (T - H + .5) * b
                h.plate([(s * x0, y0, z0), (s * x0, y0 + 11 / 7, z0), (s * x1, y0 + 11 / 7, z1), (s * x1, y0, z1)], .08 * s, "roof")
        for y in (-3.1, 0, 3.1):
            for z in (1.8, 4.1): win(h, (s * (W + .08), y, z), "x")
        for x in (-2, 2):
            for z in ((4.1,) if s < 0 else (1.8, 4.1)): win(h, (x, s * (L + .08), z), "y")
    # Porch across the front, chimney, door.
    h.box((0, -L - 1.1, .35), (2 * W, 2.2, .14), "wood"); h.plate([(-W - .2, -L - 2.5, 2.9), (W + .2, -L - 2.5, 2.9), (W + .2, -L, 3.5), (-W - .2, -L, 3.5)], .1, "roof")
    for x in (-3.4, -1.2, 1.2, 3.4): h.box((x, -L - 2.1, 1.65), (.15, .15, 2.55), "white")
    for x0, x1 in ((-3.4, -1.2), (1.2, 3.4)):
        h.box(((x0 + x1) / 2, -L - 2.1, 1.25), (x1 - x0, .06, .07), "white")
        for k in range(6): h.box((x0 + (x1 - x0) * (k + .5) / 6, -L - 2.1, .8), (.05, .05, .85), "white")
    h.box((0, -L - .07, 1.5), (1.0, .1, 2.15), "barnred"); h.box((1.6, 1.4, 8.1), (.75, .75, 2.4), "brick"); h.box((1.6, 1.4, 9.35), (.9, .9, .15), "brick")
    return h

def win(m, c, ax):
    d = lambda w, z, t: (t, w, z) if ax == "x" else (w, t, z)
    m.box(c, d(1.05, 1.5, .10), "white"); s = 1 if (c[0] if ax == "x" else c[1]) > 0 else -1
    o = (c[0] + s * .03, c[1], c[2]) if ax == "x" else (c[0], c[1] + s * .03, c[2])
    for z in (-.34, .34): m.box((o[0], o[1], o[2] + z), d(.85, .60, .10), "window")

def silo():
    s = Model(); R = 2.3
    for k in range(6):
        for i in range(8):
            a0, a1 = i / 8 * math.tau, (i + 1) / 8 * math.tau; z0, z1 = k * 1.9, k * 1.9 + 1.88
            arc = [a0 + (a1 - a0) * j / 3 for j in range(4)]
            s.loft([[(math.cos(a) * R, math.sin(a) * R, z0), (math.cos(a) * R, math.sin(a) * R, z1), (math.cos(a) * (R - .05), math.sin(a) * (R - .05), z1), (math.cos(a) * (R - .05), math.sin(a) * (R - .05), z0)] for a in arc], "tin", smooth=False)
    for i in range(12):
        a0, a1 = i / 12 * math.tau, (i + 1) / 12 * math.tau; P = lambda a, r, z: (math.cos(a) * r, math.sin(a) * r, z)
        s.loft([[P(a0, R + .1, 11.4), P(a1, R + .1, 11.4), P(a1, R + .1, 11.36), P(a0, R + .1, 11.36)], [P(a0, 1.5, 12.5), P(a1, 1.5, 12.5), P(a1, 1.5, 12.46), P(a0, 1.5, 12.46)], [P(a0, .3, 13.1), P(a1, .3, 13.1), P(a1, .3, 13.06), P(a0, .3, 13.06)]], "tin")
    s.cyl((0, 0, 13), (0, 0, 13.4), .32, "tin", 10)
    for y in (-.22, .22): s.cyl((R + .16, y, 0), (R + .16, y, 11.6), .025, "steel", 4)
    for k in range(12): s.cyl((R + .16, -.22, .6 + k * .95), (R + .16, .22, .6 + k * .95), .018, "steel", 4)
    return s

def windpump():
    p = Model(); H = 10
    leg = lambda s, t, z: (s * (1.3 - 1.1 * z / H), t * (1.3 - 1.1 * z / H), z)
    for s in (-1, 1):
        for t in (-1, 1): p.cyl(leg(s, t, 0), leg(s, t, H), .05, "steel", 4)
    for k in range(5):
        z = k * 2.0; c = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        for i in range(4):
            a, b = c[i], c[(i + 1) % 4]; p.cyl(leg(*a, z + 1.9), leg(*b, z + 1.9), .025, "steel", 4); p.cyl(leg(*a, z), leg(*b, z + 1.9), .016, "steel", 3)
    p.box((0, .1, H + .25), (.3, .7, .35), "steel"); p.plate([(-.01, .5, H + .2), (-.01, 2.0, H - .1), (-.01, 2.0, H + .85), (-.01, .5, H + .4)], .03, "tin")
    for i in range(16):
        a = i / 16 * math.tau; q = lambda r, da, y: (math.cos(a + da) * r, -.42 + y, H + .25 + math.sin(a + da) * r)
        p.plate([q(.35, -.12, 0), q(1.45, -.13, -.06), q(1.45, .10, .10), q(.35, .10, .04)], .015, "tin")
    return p

def pole():
    p = Model(); p.cyl((0, 0, -.3), (0, 0, 9.6), .16, "oldwood", 8, .11)
    p.box((0, -.16, 8.9), (2.5, .1, .13), "oldwood"); p.box((0, -.16, 8.0), (1.9, .1, .12), "oldwood")
    for x in (-1.12, -.45, .45, 1.12): p.lathe([(8.96, 0), (8.97, .05), (9.05, .06), (9.09, .035), (9.14, .05), (9.17, 0)], "white", 6, "z", (x, -.16, 0))
    for s in (-1, 1): p.cyl((s * .8, -.18, 8.86), (0, -.17, 8.2), .02, "steel", 4)
    p.cyl((.33, 0, 6.6), (.33, 0, 7.5), .22, "steel", 10); p.cyl((.33, 0, 7.5), (.33, 0, 7.72), .04, "white", 6)
    return p

def tractor():
    t = Model()
    t.loft([[(-w, y, z0), (w, y, z0), (w, y, z1 - .1), (w - .1, y, z1), (-w + .1, y, z1), (-w, y, z1 - .1)] for y, w, z0, z1 in ((-2.1, .32, .9, 1.6), (-1.9, .36, .8, 1.72), (-.3, .42, .8, 1.85))], "green", bevel=.02)
    t.box((0, .5, 1.05), (.9, 1.7, .5), "green", .05); t.box((0, -2.13, 1.2), (.5, .05, .5), "black", .01)
    for s in (-1, 1):
        for y in (-.2, 1.2): t.cyl((s * .68, y, 1.3), (s * .66, y * .9 + .05, 2.75), .04, "black", 5)
        t.lathe([(-.22, .45), (-.25, .6), (-.22, .86), (.22, .86), (.25, .6), (.22, .45)], "rubber", 18, "x", (s * .95, .85, .86)); t.lathe([(-.1, 0), (-.12, .46), (.12, .46), (.1, 0)], "yellow", 14, "x", (s * .97, .85, .86))
        t.lathe([(-.13, .24), (-.14, .4), (-.1, .46), (.1, .46), (.14, .4), (.13, .24)], "rubber", 14, "x", (s * .78, -1.55, .46)); t.lathe([(-.06, 0), (-.08, .25), (.08, .25), (.06, 0)], "yellow", 12, "x", (s * .80, -1.55, .46))
        for k in range(14): a = k / 14 * math.tau; t.box((s * .95, .85 + math.cos(a) * .88, .86 + math.sin(a) * .88), (.42, .07, .07), "rubber", 0, (a, 0, .3 * s))
        t.plate([(s * .60, .1, 1.55), (s * .60, 1.7, 1.55), (s * 1.2, 1.7, 1.78), (s * 1.2, .1, 1.78)], .05 * s, "green"); t.box((s * .24, -2.12, 1.5), (.16, .05, .1), "lamp")
    t.box((0, .55, 2.8), (1.6, 1.75, .12), "green", .05); t.box((0, .9, 1.6), (.5, .5, .5), "black", .05); t.box((0, 1.15, 2.0), (.5, .1, .5), "black", .03)
    t.cyl((.18, -1.2, 1.8), (.18, -1.2, 2.7), .05, "black", 7); t.cyl((0, -.1, 1.8), (0, .15, 2.1), .02, "black", 5); t.lathe([(-.02, .17), (0, .2), (.02, .17), (0, .15), (-.02, .17)], "black", 10, "z", (0, .17, 2.1))
    return t

def bale():
    b = Model(); b.lathe([(-.62, 0), (-.60, .55), (-.55, .75), (.55, .75), (.60, .55), (.62, 0)], "straw", 16, "x", (0, 0, .74)); return b

def tree(seed, H=9.0, lean=.0):
    """A cottonwood: a branching trunk, and cards for its clumps of leaves (the game paints leaves on them)."""
    t = Model(); r = random.Random(seed); cards = []
    def grow(p, d, l, rad, lv):
        q = p + d * l; t.cyl(p, q, rad, "bark", 6 if lv < 1 else 4 if lv < 2 else 3, rad * .68, caps=False)
        if lv >= 2: cards.append((q, d)); cards.append((p + d * l * .45, d))
        elif lv == 1: cards.append((q, d))
        if lv == 3: return
        for i in range(3 if lv < 2 else 2):
            a = i * 2.4 + r.uniform(-.5, .5) + lv; side = Vector((math.cos(a), math.sin(a), 0)); nd = (d * r.uniform(.6, .95) + side * r.uniform(.45, .85) + Vector((0, 0, .12))).normalized()
            grow(p + d * l * r.uniform(.72, 1), nd, l * r.uniform(.72, .98), rad * .58, lv + 1)
    grow(Vector((0, 0, -.2)), Vector((lean, 0, 1)).normalized(), H * .27, H * .034, 0)
    for p, d in cards:
        s = H * r.uniform(.11, .20); a = r.uniform(0, math.tau); tilt = r.uniform(-.7, .7); q = euler((tilt, r.uniform(-.5, .5), a))
        bm = bmesh.new(); c = [bm.verts.new(p + (q @ Vector((x * s, 0, z * s)))) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; bm.faces.new(c); t.add(bm, "leaf")
    return t

# ---- the reporter: a body, and a head of its own that nods while it talks ----
def limb(t, pts, rad, mat, n=10, folds=0.0, seed=0, caps=True):
    """A smooth tube through the points, each with its half width and half depth; `folds` creases it like cloth."""
    P = [Vector(p) for p in pts]; rings = []
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized(); side = Vector((1, 0, 0)) - d * d.x
        side = side.normalized() if side.length > .2 else Vector((0, 0, 1)).cross(d).normalized(); back = d.cross(side); w, h = rad[i] if isinstance(rad[i], tuple) else (rad[i], rad[i]); ring = []
        for k in range(n):
            a = k / n * math.tau; f = 1 + folds * (math.sin(a * 3 + i * 2.1 + seed) * .6 + math.sin(a * 5 - i * 1.3 + seed) * .4); ring.append(p + side * (math.cos(a) * w * f) + back * (math.sin(a) * h * f))
        rings.append(ring)
    t.loft(rings, mat, caps, smooth=True)

def ball(t, c, r, mat, u=12, v=8, cut=None, thick=0.0):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1)
    if cut: bmesh.ops.delete(bm, geom=[f for f in bm.faces if cut(f.calc_center_median())], context="FACES")
    for q in bm.verts: q.co = Vector((q.co.x * r[0], q.co.y * r[1], q.co.z * r[2]))
    if thick: bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=thick)
    t.add(bm, mat, Matrix.Translation(c), True)

def reporter():
    t = Model()
    for s in (-1, 1): # boots and trousers
        limb(t, [(s * .12, .02, .5), (s * .12, .01, .3), (s * .125, .02, .16)], [.085, .078, .082], "armour", 8, .05, s)
        limb(t, [(s * .125, .02, .24), (s * .125, .02, .1), (s * .13, 0, .05), (s * .13, 0, 0)], [.075, .07, (.062, .12), (.062, .13)], "rubber", 8); ball(t, (s * .135, -.09, .045), (.058, .11, .055), "rubber", 8, 6)
    # The raincoat, blown to one side at the hem.
    limb(t, [(.05, .05, .42), (.03, .03, .62), (.01, .01, .85), (0, 0, 1.02), (0, 0, 1.2), (0, .005, 1.34), (0, .01, 1.43), (0, .012, 1.485), (0, .01, 1.55)], [(.29, .21), (.262, .19), (.232, .165), (.212, .15), (.226, .152), (.228, .142), (.196, .118), (.125, .098), (.082, .085)], "coat", 20, .075, 1)
    limb(t, [(.0, .0, 1.115), (.0, .0, 1.165)], [(.232, .162), (.234, .163)], "strip", 20, .055, 5.3, False)
    t.box((.012, -.158, .98), (.05, .012, .72), "coat", .004, (math.radians(-1.5), 0, 0)); t.box((.1, -.155, 1.27), (.09, .012, .055), "black", .003, (.05, 0, .28))
    for x in (-.13, .13): t.box((x, -.15, .88), (.12, .022, .13), "coat", .008, (.02, 0, x * 1.6))
    # The right arm holds the microphone up, the left one points back at the storm.
    limb(t, [(-.17, .01, 1.42), (-.235, -.01, 1.34), (-.275, -.02, 1.2), (-.285, -.05, 1.1), (-.24, -.16, 1.13), (-.17, -.245, 1.25), (-.13, -.265, 1.33)], [.075, .078, .07, .068, .062, .054, .052], "coat", 10, .07, 2)
    limb(t, [(-.158, -.254, 1.28), (-.148, -.26, 1.305)], [.06, .06], "strip", 10, .05, 2, False)
    limb(t, [(.17, .01, 1.42), (.25, .02, 1.36), (.34, .055, 1.24), (.395, .085, 1.17), (.43, .102, 1.165), (.5, .13, 1.2), (.6, .17, 1.3), (.64, .185, 1.34)], [.075, .078, .07, .067, .065, .061, .054, .052], "coat", 10, .07, 4)
    limb(t, [(.565, .157, 1.265), (.59, .166, 1.29)], [.062, .062], "strip", 10, .05, 4, False)
    ball(t, (-.112, -.28, 1.375), (.04, .042, .05), "black", 8, 6); limb(t, [(-.135, -.262, 1.29), (-.095, -.272, 1.47)], [.013, .017], "steel", 8); ball(t, (-.09, -.273, 1.505), (.034, .034, .042), "black", 10, 7)
    t.box((-.1, -.272, 1.445), (.075, .075, .055), "tail", .006, (-.05, .2, .35))
    ball(t, (.675, .195, 1.37), (.042, .035, .05), "black", 8, 6); limb(t, [(.69, .2, 1.39), (.735, .215, 1.44)], [.014, .011], "black", 6)
    return t

def face():
    """The head, about the top of the neck (0, 0, 0)."""
    t = Model(); limb(t, [(0, .01, -.1), (0, .005, .06)], [.052, .05], "skin", 10)
    ball(t, (0, -.005, .115), (.074, .092, .112), "skin", 16, 12); ball(t, (0, -.045, .043), (.047, .046, .034), "skin", 12, 8); ball(t, (0, -.1, .1), (.014, .022, .024), "skin", 8, 6)
    ball(t, (0, -.0885, .056), (.025, .008, .008), "barnred", 8, 6) # lips
    ball(t, (0, .012, .165), (.08, .092, .078), "bark", 14, 8, lambda c: c.z < -.1)
    # Goggles: a dark frame, and the lens that stands out of it in front.
    ball(t, (0, -.016, .138), (.088, .094, .041), "black", 16, 8); ball(t, (0, -.03, .138), (.072, .096, .032), "lens", 14, 8)
    # The hood, from the rim to the back of the head, with its lining.
    oval = lambda y, w, h, z: [(math.cos(k / 18 * math.tau) * w, y + math.sin(k / 18 * math.tau) * -.028, z + math.sin(k / 18 * math.tau) * h) for k in range(18)]
    t.loft([oval(*o) for o in ((.02, .092, .13, .1), (-.07, .094, .138, .1), (-.095, .102, .148, .1), (-.085, .112, .158, .1), (-.02, .122, .165, .1), (.06, .118, .155, .095), (.115, .092, .12, .085), (.145, .045, .06, .07))], "coat", False, smooth=True)
    limb(t, [(0, .02, -.12), (0, .012, -.075), (0, .0, -.03), (0, -.01, .005)], [(.15, .125), (.125, .125), (.112, .13), (.108, .125)], "coat", 18, .03, 3, False)
    return t

MODELS = {"wheel": wheel, "truck": truck, "barn": barn, "house": house, "silo": silo, "windpump": windpump, "pole": pole, "tractor": tractor, "bale": bale, "tree1": lambda: tree(3), "tree2": lambda: tree(12, 7.4, .12), "reporter": reporter, "face": face}
HALF = {"truck"}

def finish(name, mod):
    """A Blender mesh with split normals and shade in its points: (point, normal, material, shade) and triangles."""
    me = bpy.data.meshes.new(name); me.from_pydata([v[:] for v in mod.v], [], mod.f); me.update()
    for i, p in enumerate(me.polygons): p.use_smooth = mod.s[i]; p.material_index = 0
    me.set_sharp_from_angle(angle=math.radians(38)); me.calc_loop_triangles()
    vs, fs = [v.co.copy() for v in me.vertices], [list(p.vertices) for p in me.polygons]
    leaf = M["leaf"]; solid = [f for i, f in enumerate(fs) if mod.m[i] != leaf]
    if name in HALF: n = len(vs); vs2 = vs + [Vector((-v.x, v.y, v.z)) for v in vs]; solid = solid + [[k + n for k in f][::-1] for f in solid]
    else: vs2 = list(vs)
    g = len(vs2); vs2 += [Vector((x, y, -.02)) for x, y in ((-30, -30), (30, -30), (30, 30), (-30, 30))]; tree_ = BVHTree.FromPolygons(vs2, solid + [[g, g + 1, g + 2, g + 3]])
    size = max(max(abs(c) for c in v) for v in vs); reach = min(3.0, size * .5); rays = []
    for i in range(72): z = 1 - (i + .5) / 72; a = i * 2.39996; k = math.sqrt(1 - z * z); rays.append(Vector((k * math.cos(a), k * math.sin(a), z)))
    def shade(p, n):
        q = n.to_track_quat("Z", "Y"); hit = tot = 0
        for d in rays:
            w = d.z; tot += w; r = tree_.ray_cast(p + n * .006, q @ d, reach)
            if r[0] is not None: hit += w * (1 - (r[3] / reach) ** .5 * .8)
        return 1 - hit / tot
    out, ids, tris = [], {}, []
    for t in me.loop_triangles:
        tri = []
        for k in range(3):
            v = t.vertices[k]; n = Vector(t.split_normals[k]); mt = mod.m[t.polygon_index]; key = (v, round(n.x, 2), round(n.y, 2), round(n.z, 2), mt)
            if key not in ids: ids[key] = len(out); out.append((me.vertices[v].co.copy(), n, mt, 1.0 if mt == leaf else shade(me.vertices[v].co, n)))
            tri.append(ids[key])
        tris.append(tri)
    return me, out, tris

def oct_(n):
    s = abs(n[0]) + abs(n[1]) + abs(n[2]); x, y, z = n[0] / s, n[1] / s, n[2] / s
    if z < 0: x, y = (1 - abs(y)) * (1 if x >= 0 else -1), (1 - abs(x)) * (1 if y >= 0 else -1)
    return max(0, min(254, round((x * .5 + .5) * 254))), max(0, min(254, round((y * .5 + .5) * 254)))

def pack(all_):
    """Header (JSON) and byte planes: each number as the step from the one before, which is what gzip likes."""
    head, planes = {}, []
    def delta(vals, wide):
        last, lo, hi = 0, bytearray(), bytearray()
        for v in vals: d = (v - last) & 0xffff if wide else (v - last) & 0xff; last = v; d2 = ((d << 1) ^ (0xffff if d & 0x8000 else 0)) & 0xffff if wide else d; lo.append(d2 & 255); hi.append(d2 >> 8)
        return bytes(lo) + (bytes(hi) if wide else b"")
    for name, (out, tris) in all_.items():
        P = [(o[0].x, o[0].z, -o[0].y) for o in out]; N = [oct_((o[1].x, o[1].z, -o[1].y)) for o in out]
        size = max(max(abs(c) for c in p) for p in P); step = max(size / 4095, .002)
        head[name] = [len(out), len(tris), round(step, 7)]
        for k in range(3): planes.append(delta([round(p[k] / step) & 0xffff for p in P], True))
        for k in range(2): planes.append(delta([n[k] >> 1 << 1 for n in N], False))
        planes.append(delta([o[2] for o in out], False)); planes.append(delta([round(o[3] * 15) * 2 for o in out], False))
        planes.append(delta([i for t in tris for i in t], True))
    h = json.dumps(head, separators=(",", ":")).encode(); return struct.pack("<I", len(h)) + h + b"".join(planes)

def picture(name, me, mod):
    """A quick look at one model, for the person at Blender."""
    sc = bpy.context.scene
    for o in list(sc.objects): bpy.data.objects.remove(o)
    COL = dict(paint=(.72, .72, .68), armour=(.09, .1, .11), rubber=(.02, .02, .02), glass=(.02, .03, .04), steel=(.35, .35, .36), head=(1, 1, .9), tail=(.6, .02, .01), amber=(.9, .35, .02), black=(.02, .02, .022), orange=(.85, .25, .03), barnred=(.32, .05, .03), white=(.7, .69, .64), tin=(.42, .43, .43), wood=(.3, .2, .12), oldwood=(.17, .13, .1), roof=(.09, .085, .08), bark=(.12, .09, .07), leaf=(.08, .13, .03), brick=(.3, .13, .09), straw=(.55, .4, .16), green=(.05, .2, .05), yellow=(.7, .5, .03), lamp=(1, 1, .9), window=(.02, .03, .035), coat=(.8, .5, .03), skin=(.6, .36, .26), lens=(.5, .16, .03), strip=(.75, .77, .78))
    if not me.materials:
        for n in M: mt = bpy.data.materials.get(n) or bpy.data.materials.new(n); mt.use_nodes = True; b = mt.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*COL[n], 1); b.inputs["Roughness"].default_value = .15 if n in ("glass", "window") else .5; me.materials.append(mt)
        for i, p in enumerate(me.polygons): p.material_index = mod.m[i]
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    if name in HALF: k = o.modifiers.new("m", "MIRROR"); k.use_axis[0] = True
    if name == "truck":
        wm = bpy.data.meshes.get("wheel")
        for x in (-.88, .88):
            for y in (-1.95, 1.78):
                if wm: w = bpy.data.objects.new("w", wm); w.location = (x, y, .5); w.rotation_euler[2] = 0 if x > 0 else math.pi; sc.collection.objects.link(w)
    size = max(max(abs(c) for c in v.co) for v in me.vertices); d = size * 2.7
    cd = bpy.data.cameras.new("c"); cd.lens = 50; cam = bpy.data.objects.new("c", cd); cam.location = (d * .62, -d * .72, size * .95); sc.collection.objects.link(cam); sc.camera = cam
    cam.rotation_euler = (Vector((0, 0, size * .42 if name != "truck" else 1.1)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    ld = bpy.data.lights.new("s", "SUN"); ld.energy = 3; ld.angle = .3; l = bpy.data.objects.new("s", ld); l.rotation_euler = (.8, .2, .5); sc.collection.objects.link(l)
    w = bpy.data.worlds.get("W") or bpy.data.worlds.new("W"); w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.45, .5, .56, 1); sc.world = w
    sc.render.engine = "CYCLES"; sc.cycles.samples = 24; sc.cycles.use_denoising = False; sc.render.resolution_x, sc.render.resolution_y = 800, 560; sc.render.filepath = f"/tmp/storm-models/{name}.png"; bpy.ops.render.render(write_still=True)

if __name__ == "__main__":
    done, look = {}, {}
    for name, make in MODELS.items():
        mod = make(); me, out, tris = finish(name, mod); done[name] = (out, tris); look[name] = (me, mod); print(f"{name:9} {len(out):6} points {len(tris):6} triangles")
    data = pack(done); path = os.path.join(HERE, "../src/models/models.bin.gz"); import gzip; packed = gzip.compress(data, 9, mtime=0); open(path, "wb").write(packed)
    print("models.bin.gz", len(packed), "bytes,", len(data), "unpacked")
    if "--render" in sys.argv:
        only = [a for a in sys.argv[1:] if a in MODELS]
        for name, (me, mod) in look.items():
            if not only or name in only: picture(name, me, mod)
