# Gera o personagem Corredor Cyberpunk v2 (F5-08) no Blender 5.3 headless.
# - Medidas exatas da caixa de acerto (shared/constants.js): altura em pe 1.80 m (Z=0..1.80),
#   cabeca 1.45..1.80 m (olhos/visor em Z~1.60), largura dentro de +/-0.35 m.
# - Corpo modelado com superficies parametricas (secoes superelipticas e membros com quadros de
#   transporte paralelo), dobras de tecido como deslocamento, e paineis, faixas e circuitos que
#   seguem a curvatura do corpo (nada de caixas soltas).
# - Acabamento PBR com texturas CC0 da Poly Haven (denim_fabric_06, fabric_leather_02, metal_plate,
#   metal_plate_02) assado em UM atlas (BaseColor 2K, Normal 2K, ORM 1K), exportado em WebP.
# - Orcamento <= 25.000 triangulos totais (PBR + neon + contorno).
# - 4 partes com pivo de articulacao leve (Head, Upper, LegL, LegR), sem SkinnedMesh.
# Uso: blender -b --python scripts/art/build_runner.py

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, '..', '..'))
OUT_DIR = os.path.join(REPO_ROOT, 'public', 'models')
os.makedirs(OUT_DIR, exist_ok=True)
OUT_GLB = os.path.join(OUT_DIR, 'corredor.glb')
PREVIEW_DIR = os.path.join(REPO_ROOT, 'artifacts')
os.makedirs(PREVIEW_DIR, exist_ok=True)

CC0_DIR = os.path.abspath(os.path.join(REPO_ROOT, '..', 'cc0-textures'))
CC0_CACHE = {}
TAU = 2.0 * math.pi


def clear_scene():
    CC0_CACHE.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_cc0_image(asset_id, map_name, non_color=False):
    key = (asset_id, map_name, non_color)
    if key not in CC0_CACHE:
        path = None
        for res in ('2k', '1k'):
            for ext in ('jpg', 'png'):
                cand = os.path.join(CC0_DIR, asset_id, f'{asset_id}_{map_name}_{res}.{ext}')
                if os.path.exists(cand):
                    path = cand
                    break
            if path:
                break
        if not path:
            print(f'Aviso: textura CC0 nao encontrada: {asset_id}_{map_name}')
            CC0_CACHE[key] = None
            return None
        img = bpy.data.images.load(path, check_existing=True)
        img.colorspace_settings.name = 'Non-Color' if non_color else 'sRGB'
        CC0_CACHE[key] = img
    return CC0_CACHE[key]


def set_smooth_polys(obj):
    mesh = obj.data
    n_polys = len(mesh.polygons)
    if n_polys:
        mesh.polygons.foreach_set('use_smooth', [True] * n_polys)
    mesh.update()


def apply_mod(obj, mod):
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def add_bevel(obj, width=0.003, segments=1, angle=40.0):
    mod = obj.modifiers.new(name='Bevel', type='BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(angle)
    mod.use_clamp_overlap = True
    apply_mod(obj, mod)


def make_mesh_obj(name, bm, mat, bevel=0.0, bevel_segs=1, outline=False):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=bevel_segs)
    set_smooth_polys(obj)
    obj['outline'] = bool(outline)
    return obj


def mirror_obj(obj, name, dy=0.0):
    """Copia espelhada em X (lado esquerdo), com normais refeitas."""
    dup = obj.copy()
    dup.data = obj.data.copy()
    dup.name = name
    bpy.context.collection.objects.link(dup)
    bm = bmesh.new()
    bm.from_mesh(dup.data)
    for v in bm.verts:
        v.co.x = -v.co.x
        v.co.y += dy
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(dup.data)
    bm.free()
    dup.data.update()
    dup['outline'] = obj.get('outline', False)
    return dup


def shift_obj(obj, dy):
    for v in obj.data.vertices:
        v.co.y += dy
    obj.data.update()
    return obj


# ============================================================================
# MATERIAIS PBR CC0 (assados em um unico atlas)
# ============================================================================
def build_pbr_mat(name, base_color, edge_color, metallic=0.05, roughness=0.65, edge_strength=0.35,
                  bump_strength=0.35, cc0_set=None, cc0_scale=5.0, seam_lines=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')

    tex_coord = nt.nodes.new('ShaderNodeTexCoord')
    mapping = nt.nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (cc0_scale, cc0_scale, cc0_scale)
    nt.links.new(tex_coord.outputs['Object'], mapping.inputs['Vector'])

    # Desgaste nas quinas (Pointiness so existe no Cycles: perfeito para assar).
    geom = nt.nodes.new('ShaderNodeNewGeometry')
    ramp_edge = nt.nodes.new('ShaderNodeValToRGB')
    ramp_edge.color_ramp.elements[0].position = 0.52
    ramp_edge.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_edge.color_ramp.elements[1].position = 0.60
    ramp_edge.color_ramp.elements[1].color = (edge_strength, edge_strength, edge_strength, 1.0)
    nt.links.new(geom.outputs['Pointiness'], ramp_edge.inputs['Fac'])

    # Sujeira suave em baixa frequencia (quebra o aspecto de plastico liso).
    grime = nt.nodes.new('ShaderNodeTexNoise')
    grime.inputs['Scale'].default_value = 3.2
    grime.inputs['Detail'].default_value = 4.0
    nt.links.new(tex_coord.outputs['Object'], grime.inputs['Vector'])
    grime_ramp = nt.nodes.new('ShaderNodeValToRGB')
    grime_ramp.color_ramp.elements[0].position = 0.38
    grime_ramp.color_ramp.elements[0].color = (0.80, 0.80, 0.80, 1.0)
    grime_ramp.color_ramp.elements[1].position = 0.70
    grime_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(grime.outputs['Fac'], grime_ramp.inputs['Fac'])

    base_col_sock = None
    img_d = load_cc0_image(cc0_set, 'diff') if cc0_set else None
    if img_d:
        td = nt.nodes.new('ShaderNodeTexImage')
        td.image = img_d
        td.projection = 'BOX'
        td.projection_blend = 0.25
        nt.links.new(mapping.outputs['Vector'], td.inputs['Vector'])
        hsv = nt.nodes.new('ShaderNodeHueSaturation')
        hsv.inputs['Saturation'].default_value = 0.25
        hsv.inputs['Value'].default_value = 0.95
        nt.links.new(td.outputs['Color'], hsv.inputs['Color'])
        # Luminancia da textura modula a cor base (mantem o grao do tecido/couro visivel).
        bw = nt.nodes.new('ShaderNodeRGBToBW')
        nt.links.new(hsv.outputs['Color'], bw.inputs['Color'])
        mr = nt.nodes.new('ShaderNodeMapRange')
        mr.inputs['From Min'].default_value = 0.05
        mr.inputs['From Max'].default_value = 0.65
        mr.inputs['To Min'].default_value = 0.62
        mr.inputs['To Max'].default_value = 1.18
        nt.links.new(bw.outputs['Val'], mr.inputs['Value'])
        mul = nt.nodes.new('ShaderNodeMix')
        mul.data_type = 'RGBA'
        mul.blend_type = 'MULTIPLY'
        mul.inputs['Factor'].default_value = 1.0
        mul.inputs['A'].default_value = base_color
        nt.links.new(mr.outputs['Result'], mul.inputs['B'])
        base_col_sock = mul.outputs['Result']

    mix_grime = nt.nodes.new('ShaderNodeMix')
    mix_grime.data_type = 'RGBA'
    mix_grime.blend_type = 'MULTIPLY'
    mix_grime.inputs['Factor'].default_value = 1.0
    if base_col_sock is not None:
        nt.links.new(base_col_sock, mix_grime.inputs['A'])
    else:
        mix_grime.inputs['A'].default_value = base_color
    nt.links.new(grime_ramp.outputs['Color'], mix_grime.inputs['B'])

    mix_wear = nt.nodes.new('ShaderNodeMix')
    mix_wear.data_type = 'RGBA'
    nt.links.new(ramp_edge.outputs['Color'], mix_wear.inputs['Factor'])
    nt.links.new(mix_grime.outputs['Result'], mix_wear.inputs['A'])
    mix_wear.inputs['B'].default_value = edge_color
    nt.links.new(mix_wear.outputs['Result'], bsdf.inputs['Base Color'])

    img_r = load_cc0_image(cc0_set, 'rough', non_color=True) if cc0_set else None
    if img_r:
        tr = nt.nodes.new('ShaderNodeTexImage')
        tr.image = img_r
        tr.projection = 'BOX'
        tr.projection_blend = 0.25
        nt.links.new(mapping.outputs['Vector'], tr.inputs['Vector'])
        mr = nt.nodes.new('ShaderNodeMapRange')
        mr.inputs['To Min'].default_value = max(0.10, roughness - 0.14)
        mr.inputs['To Max'].default_value = min(0.95, roughness + 0.14)
        nt.links.new(tr.outputs['Color'], mr.inputs['Value'])
        nt.links.new(mr.outputs['Result'], bsdf.inputs['Roughness'])
    else:
        bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic

    # Relevo: textura CC0 + costuras/nervuras opcionais (linhas de pesponto do tecido tecnico).
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = bump_strength
    bump.inputs['Distance'].default_value = 0.004
    height = None
    img_n = load_cc0_image(cc0_set, 'nor_gl', non_color=True) if cc0_set else None
    if img_n:
        tn = nt.nodes.new('ShaderNodeTexImage')
        tn.image = img_n
        tn.projection = 'BOX'
        tn.projection_blend = 0.25
        nt.links.new(mapping.outputs['Vector'], tn.inputs['Vector'])
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(tn.outputs['Color'], sep.inputs['Color'])
        height = sep.outputs['Red']
    if seam_lines > 0.0:
        wave = nt.nodes.new('ShaderNodeTexWave')
        wave.wave_type = 'BANDS'
        wave.bands_direction = 'Z'
        wave.inputs['Scale'].default_value = 9.0
        wave.inputs['Distortion'].default_value = 0.6
        nt.links.new(tex_coord.outputs['Object'], wave.inputs['Vector'])
        wr = nt.nodes.new('ShaderNodeValToRGB')
        wr.color_ramp.elements[0].position = 0.0
        wr.color_ramp.elements[1].position = 0.10
        nt.links.new(wave.outputs['Fac'], wr.inputs['Fac'])
        mixh = nt.nodes.new('ShaderNodeMath')
        mixh.operation = 'MULTIPLY_ADD'
        nt.links.new(wr.outputs['Color'], mixh.inputs[0])
        mixh.inputs[1].default_value = seam_lines
        if height is not None:
            nt.links.new(height, mixh.inputs[2])
        else:
            mixh.inputs[2].default_value = 0.0
        height = mixh.outputs['Value']
    if height is not None:
        nt.links.new(height, bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def build_flat_mat(name, color, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = color
    bsdf.inputs['Roughness'].default_value = 0.3
    if emission > 0:
        bsdf.inputs['Emission Color'].default_value = color
        bsdf.inputs['Emission Strength'].default_value = emission
    return mat


# ============================================================================
# SUPERFICIES PARAMETRICAS
# ============================================================================
def lerp(a, b, t):
    return a + (b - a) * t


def gauss(x, mu, sigma):
    d = (x - mu) / sigma
    return math.exp(-0.5 * d * d)


def cr_scalar(vals, s):
    n = len(vals) - 1
    s = max(0.0, min(float(n), s))
    i = min(int(s), n - 1)
    f = s - i
    p0 = vals[max(0, i - 1)]
    p1 = vals[i]
    p2 = vals[min(n, i + 1)]
    p3 = vals[min(n, i + 2)]
    return 0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f)


def catmull_rom(pts, t):
    n = len(pts) - 1
    u = max(0.0, min(1.0, t)) * n
    i = min(int(u), n - 1)
    f = u - i
    p0 = pts[max(0, i - 1)]
    p1 = pts[i]
    p2 = pts[min(n, i + 1)]
    p3 = pts[min(n, i + 2)]
    f2, f3 = f * f, f * f * f
    return 0.5 * ((2.0 * p1) + (-p0 + p2) * f + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * f2 + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * f3)


def spow(c, p):
    return math.copysign(abs(c) ** p, c)


class Surface:
    nsign = 1.0

    def point(self, u, v):
        raise NotImplementedError

    def uv(self, a, b):
        raise NotImplementedError

    def normal(self, u, v):
        e = 1e-3
        pu = self.point(u + e, v) - self.point(u - e, v)
        v0, v1 = max(0.0, v - e), min(1.0, v + e)
        pv = self.point(u, v1) - self.point(u, v0)
        n = pu.cross(pv) * self.nsign
        if n.length < 1e-9:
            return Vector((0, 0, 1))
        return n.normalized()

    def at(self, u, v, off=0.0):
        p = self.point(u, v)
        if off != 0.0:
            p = p + self.normal(u, v) * off
        return p


class RadialLoft(Surface):
    """Secoes superelipticas ao longo de um eixo. u: angulo (0=+X, pi/2=frente +Y), v: 0..1.
    Secao: (z, cx, cy, meia-largura, profundidade frente, profundidade costas, expoente)."""

    def __init__(self, sections, disp=None, xform=None):
        self.secs = sections
        self.cols = list(zip(*sections))
        self.disp = disp
        self.xform = xform

    def _sec(self, v):
        n = len(self.secs) - 1
        s = max(0.0, min(1.0, v)) * n
        i = min(int(s), n - 1)
        f = s - i
        z = lerp(self.secs[i][0], self.secs[i + 1][0], f)
        return z, [cr_scalar(self.cols[k], s) for k in range(1, 7)]

    def z_of(self, v):
        return self._sec(v)[0]

    def v_at_z(self, z):
        zs = self.cols[0]
        n = len(zs) - 1
        if z <= zs[0]:
            return 0.0
        for i in range(n):
            if zs[i] <= z <= zs[i + 1]:
                return (i + (z - zs[i]) / max(1e-6, zs[i + 1] - zs[i])) / n
        return 1.0

    def uv(self, a_deg, z):
        return math.radians(a_deg), self.v_at_z(z)

    def point(self, u, v):
        z, (cx, cy, hw, df, db, n) = self._sec(v)
        c, s = math.cos(u), math.sin(u)
        p = 2.0 / max(1.2, n)
        d = df if s >= 0 else db
        x = cx + spow(c, p) * hw
        y = cy + spow(s, p) * d
        if self.disp:
            r = self.disp(u, v, z)
            if r != 0.0:
                nx, ny = c / max(hw, 1e-4), s / max(d, 1e-4)
                ln = math.hypot(nx, ny) or 1.0
                x += nx / ln * r
                y += ny / ln * r
        pt = Vector((x, y, z))
        return self.xform(pt) if self.xform else pt


class LimbSurface(Surface):
    """Tubo organico ao longo de uma curva, com quadros de transporte paralelo (sem torcao).
    u: angulo (0=lado 'right' inicial, 90=frente/alto), v=t: 0..1."""
    nsign = -1.0

    def __init__(self, pts, radii, squash=(1.0, 1.0), disp=None, samples=200, right0=None):
        self.pts = [Vector(p) for p in pts]
        self.radii = radii
        self.squash = squash
        self.disp = disp
        self.N = samples
        self.P, self.T, self.R, self.U = [], [], [], []
        prev_r = None
        for k in range(samples + 1):
            t = k / samples
            p = catmull_rom(self.pts, t)
            a = catmull_rom(self.pts, max(0.0, t - 0.004))
            b = catmull_rom(self.pts, min(1.0, t + 0.004))
            tan = (b - a).normalized()
            if prev_r is None:
                if right0 is not None:
                    r = Vector(right0)
                    r = (r - tan * r.dot(tan)).normalized()
                else:
                    hint = Vector((0, 1, 0)) if abs(tan.y) < 0.9 else Vector((0, 0, 1))
                    r = tan.cross(hint).normalized()
            else:
                r = (prev_r - tan * prev_r.dot(tan)).normalized()
            up = r.cross(tan).normalized()
            prev_r = r
            self.P.append(p)
            self.T.append(tan)
            self.R.append(r)
            self.U.append(up)

    def frame(self, t):
        s = max(0.0, min(1.0, t)) * self.N
        i = min(int(s), self.N - 1)
        f = s - i
        p = self.P[i].lerp(self.P[i + 1], f)
        tan = self.T[i].lerp(self.T[i + 1], f).normalized()
        r = self.R[i].lerp(self.R[i + 1], f).normalized()
        up = self.U[i].lerp(self.U[i + 1], f).normalized()
        return p, tan, r, up

    def radius(self, t):
        return cr_scalar(self.radii, max(0.0, min(1.0, t)) * (len(self.radii) - 1))

    def uv(self, a_deg, t):
        return math.radians(a_deg), t

    def point(self, u, v):
        p, _, r, up = self.frame(v)
        rad = self.radius(v)
        if self.disp:
            rad += self.disp(u, v)
        return p + r * (math.cos(u) * rad * self.squash[0]) + up * (math.sin(u) * rad * self.squash[1])


def surface_mesh(name, surf, mat, nu, nv, v0=0.0, v1=1.0, cap0=True, cap1=True, outline=False, bevel=0.0):
    bm = bmesh.new()
    rings = []
    for j in range(nv + 1):
        v = lerp(v0, v1, j / nv)
        rings.append([bm.verts.new(surf.point(TAU * i / nu, v)) for i in range(nu)])
    for j in range(nv):
        r0, r1 = rings[j], rings[j + 1]
        for i in range(nu):
            ni = (i + 1) % nu
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    if cap0:
        bm.faces.new(list(reversed(rings[0])))
    if cap1:
        bm.faces.new(rings[-1])
    return make_mesh_obj(name, bm, mat, bevel=bevel, outline=outline)


def shell(name, surf, mat, a0, a1, b0, b1, off, thick, nu=6, nv=6, bevel=0.0025, outline=False, inset=0.0):
    """Placa curva que segue a superficie (painel de armadura, bolso, mochila...)."""
    u0, v0 = surf.uv(a0, b0)
    u1, v1 = surf.uv(a1, b1)
    bm = bmesh.new()
    inner, outer = [], []
    for j in range(nv + 1):
        fv = j / nv
        v = lerp(v0, v1, fv)
        ri, ro = [], []
        for i in range(nu + 1):
            fu = i / nu
            u = lerp(u0, u1, fu)
            p = surf.point(u, v)
            n = surf.normal(u, v)
            # Borda externa levemente recolhida: perfil chanfrado de placa real.
            edge = min(fu, 1 - fu, fv, 1 - fv)
            t_here = thick if (inset <= 0 or edge > 0.0) else thick * (1.0 - inset)
            ri.append(bm.verts.new(p + n * off))
            ro.append(bm.verts.new(p + n * (off + t_here)))
        inner.append(ri)
        outer.append(ro)
    for j in range(nv):
        for i in range(nu):
            bm.faces.new((outer[j][i], outer[j][i + 1], outer[j + 1][i + 1], outer[j + 1][i]))
            bm.faces.new((inner[j][i + 1], inner[j][i], inner[j + 1][i], inner[j + 1][i + 1]))
    for j in range(nv):
        bm.faces.new((inner[j][0], outer[j][0], outer[j + 1][0], inner[j + 1][0]))
        bm.faces.new((outer[j][-1], inner[j][-1], inner[j + 1][-1], outer[j + 1][-1]))
    for i in range(nu):
        bm.faces.new((inner[0][i], inner[0][i + 1], outer[0][i + 1], outer[0][i]))
        bm.faces.new((outer[-1][i], outer[-1][i + 1], inner[-1][i + 1], inner[-1][i]))
    return make_mesh_obj(name, bm, mat, bevel=bevel, outline=outline)


def ribbon(name, surf, mat, path, width, off, thick, steps=4, closed=False):
    """Faixa de secao retangular colada na superficie (LED, circuito, alca, costura)."""
    uvs = [surf.uv(a, b) for (a, b) in path]
    if closed:
        uvs.append(uvs[0])
    samples = []
    for k in range(len(uvs) - 1):
        for s in range(steps):
            f = s / steps
            samples.append((lerp(uvs[k][0], uvs[k + 1][0], f), lerp(uvs[k][1], uvs[k + 1][1], f)))
    if not closed:
        samples.append(uvs[-1])
    pts = [surf.point(u, v) for (u, v) in samples]
    nrms = [surf.normal(u, v) for (u, v) in samples]
    n_s = len(pts)
    bm = bmesh.new()
    rings = []
    for i in range(n_s):
        if closed:
            tan = pts[(i + 1) % n_s] - pts[(i - 1) % n_s]
        else:
            tan = pts[min(n_s - 1, i + 1)] - pts[max(0, i - 1)]
        tan.normalize()
        n = nrms[i]
        side = n.cross(tan).normalized() * (width * 0.5)
        base = pts[i] + n * off
        top = pts[i] + n * (off + thick)
        rings.append([
            bm.verts.new(base - side), bm.verts.new(base + side),
            bm.verts.new(top + side * 0.86), bm.verts.new(top - side * 0.86),
        ])
    seg = n_s if closed else n_s - 1
    for k in range(seg):
        r0, r1 = rings[k], rings[(k + 1) % n_s]
        for j in range(4):
            nj = (j + 1) % 4
            bm.faces.new((r0[j], r0[nj], r1[nj], r1[j]))
    if not closed:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    return make_mesh_obj(name, bm, mat)


def make_tube(name, pts, radius, mat, segs=6, steps_per_seg=2, outline=False):
    vec_pts = [Vector(p) for p in pts]
    sampled = []
    total = (len(vec_pts) - 1) * steps_per_seg
    for k in range(total + 1):
        sampled.append(catmull_rom(vec_pts, k / float(total)))
    bm = bmesh.new()
    rings = []
    n_s = len(sampled)
    prev_u = None
    for i, p in enumerate(sampled):
        tan = (sampled[min(n_s - 1, i + 1)] - sampled[max(0, i - 1)]).normalized()
        if prev_u is None:
            hint = Vector((0, 0, 1)) if abs(tan.z) < 0.9 else Vector((1, 0, 0))
            u = tan.cross(hint).normalized()
        else:
            u = (prev_u - tan * prev_u.dot(tan)).normalized()
        prev_u = u
        v = tan.cross(u).normalized()
        rings.append([bm.verts.new(p + (u * math.cos(TAU * j / segs) + v * math.sin(TAU * j / segs)) * radius) for j in range(segs)])
    for k in range(n_s - 1):
        r0, r1 = rings[k], rings[k + 1]
        for j in range(segs):
            nj = (j + 1) % segs
            bm.faces.new((r0[j], r0[nj], r1[nj], r1[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return make_mesh_obj(name, bm, mat, outline=outline)


def make_ring_collar(name, center, axis_vec, r_out, r_in, length, segs, mat, bevel=0.0):
    bm = bmesh.new()
    axis = Vector(axis_vec).normalized()
    hint = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
    u = axis.cross(hint).normalized()
    v = axis.cross(u).normalized()
    c = Vector(center)
    h = length * 0.5
    oa, ob, ia, ib = [], [], [], []
    for i in range(segs):
        a = TAU * i / segs
        d = u * math.cos(a) + v * math.sin(a)
        oa.append(bm.verts.new(c - axis * h + d * r_out))
        ob.append(bm.verts.new(c + axis * h + d * r_out))
        ia.append(bm.verts.new(c - axis * h + d * r_in))
        ib.append(bm.verts.new(c + axis * h + d * r_in))
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((oa[i], oa[ni], ob[ni], ob[i]))
        bm.faces.new((ib[i], ib[ni], ia[ni], ia[i]))
        bm.faces.new((ob[i], ob[ni], ib[ni], ib[i]))
        bm.faces.new((ia[i], ia[ni], oa[ni], oa[i]))
    return make_mesh_obj(name, bm, mat, bevel=bevel)


def make_disc(name, center, axis_vec, radius, length, segs, mat, bevel=0.0):
    """Cilindro curto fechado (filtro, botao, conector)."""
    bm = bmesh.new()
    axis = Vector(axis_vec).normalized()
    hint = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
    u = axis.cross(hint).normalized()
    v = axis.cross(u).normalized()
    c = Vector(center)
    h = length * 0.5
    a_ring = [bm.verts.new(c - axis * h + (u * math.cos(TAU * i / segs) + v * math.sin(TAU * i / segs)) * radius) for i in range(segs)]
    b_ring = [bm.verts.new(c + axis * h + (u * math.cos(TAU * i / segs) + v * math.sin(TAU * i / segs)) * radius) for i in range(segs)]
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((a_ring[i], a_ring[ni], b_ring[ni], b_ring[i]))
    bm.faces.new(list(reversed(a_ring)))
    bm.faces.new(b_ring)
    return make_mesh_obj(name, bm, mat, bevel=bevel)


# ============================================================================
# CORREDOR CYBERPUNK v2 (Z=0..1.80, +Y frente, +X direita)
# ============================================================================
def build_runner_parts():
    # Tecido da jaqueta/capacete assado CLARO e neutro: o jogo tinge de grafite + um toque da cor do jogador.
    m_jacket = build_pbr_mat('TechJacketFabric', (0.70, 0.72, 0.78, 1.0), (0.95, 0.96, 1.0, 1.0),
                             metallic=0.04, roughness=0.72, edge_strength=0.30, bump_strength=0.60,
                             cc0_set='denim_fabric_06', cc0_scale=7.0, seam_lines=0.35)
    m_shell = build_pbr_mat('HelmetShell', (0.62, 0.64, 0.70, 1.0), (0.98, 0.98, 1.0, 1.0),
                            metallic=0.35, roughness=0.34, edge_strength=0.55, bump_strength=0.18,
                            cc0_set='metal_plate_02', cc0_scale=5.0)
    m_pants = build_pbr_mat('UtilityPantsFabric', (0.15, 0.16, 0.20, 1.0), (0.34, 0.37, 0.46, 1.0),
                            metallic=0.04, roughness=0.78, edge_strength=0.35, bump_strength=0.55,
                            cc0_set='denim_fabric_06', cc0_scale=7.5, seam_lines=0.30)
    m_leather = build_pbr_mat('CyberLeather', (0.085, 0.088, 0.11, 1.0), (0.30, 0.32, 0.40, 1.0),
                              metallic=0.10, roughness=0.42, edge_strength=0.45, bump_strength=0.55,
                              cc0_set='fabric_leather_02', cc0_scale=9.0)
    m_armor = build_pbr_mat('CyberArmorPlate', (0.22, 0.24, 0.30, 1.0), (0.80, 0.83, 0.92, 1.0),
                            metallic=0.85, roughness=0.30, edge_strength=0.65, bump_strength=0.28,
                            cc0_set='metal_plate_02', cc0_scale=5.0)
    m_metal = build_pbr_mat('CyberMetalTrim', (0.12, 0.13, 0.17, 1.0), (0.66, 0.70, 0.80, 1.0),
                            metallic=0.92, roughness=0.26, edge_strength=0.55, bump_strength=0.20,
                            cc0_set='metal_plate', cc0_scale=6.0)
    m_rubber = build_pbr_mat('BootRubber', (0.050, 0.052, 0.065, 1.0), (0.18, 0.19, 0.24, 1.0),
                             metallic=0.02, roughness=0.82, edge_strength=0.25, bump_strength=0.45,
                             cc0_set='fabric_leather_02', cc0_scale=14.0)
    m_neon = build_flat_mat('RunnerNeon', (1.0, 0.17, 0.84, 1.0), emission=6.0)

    head_pbr, head_jacket, head_neon = [], [], []
    upper_pbr, upper_jacket, upper_neon = [], [], []
    leg_pbr, leg_neon = [], []

    # ------------------------------------------------------------------------
    # 1. CAPACETE COM VISOR PANORAMICO, RESPIRADOR E COMUNICADORES (Z=1.47..1.80)
    # ------------------------------------------------------------------------
    helmet = RadialLoft([
        (1.470, 0.0, -0.004, 0.058, 0.060, 0.058, 2.0),
        (1.500, 0.0, 0.004, 0.080, 0.088, 0.072, 2.1),
        (1.540, 0.0, 0.006, 0.094, 0.104, 0.090, 2.2),
        (1.590, 0.0, 0.004, 0.102, 0.110, 0.104, 2.3),
        (1.640, 0.0, 0.000, 0.104, 0.108, 0.110, 2.3),
        (1.690, 0.0, -0.006, 0.104, 0.100, 0.110, 2.3),
        (1.735, 0.0, -0.012, 0.094, 0.088, 0.100, 2.2),
        (1.770, 0.0, -0.016, 0.074, 0.068, 0.080, 2.1),
        (1.792, 0.0, -0.018, 0.042, 0.038, 0.046, 2.0),
        (1.800, 0.0, -0.018, 0.004, 0.004, 0.004, 2.0),
    ])
    head_jacket.append(surface_mesh('HelmetShell', helmet, m_shell, 30, 16, outline=True))
    # Visor: moldura metalica + lamina emissiva larga (olhos em Z~1.61).
    head_pbr.append(shell('VisorFrame', helmet, m_metal, 8, 172, 1.552, 1.668, 0.001, 0.010, nu=14, nv=2))
    head_neon.append(shell('VisorGlow', helmet, m_neon, 13, 167, 1.562, 1.658, 0.010, 0.008, nu=14, nv=2, bevel=0.0))
    # Respirador (filtros laterais com funcao: ar filtrado na fumaca da cidade).
    head_pbr.append(shell('Respirator', helmet, m_leather, 48, 132, 1.488, 1.562, 0.002, 0.018, nu=8, nv=3))
    head_pbr.append(shell('RespiratorGrill', helmet, m_metal, 70, 110, 1.500, 1.548, 0.020, 0.006, nu=4, nv=2))
    for sx in (-1, 1):
        head_pbr.append(make_disc(f'Filter_{sx}', (sx * 0.068, 0.090, 1.515), (sx * 0.75, 0.6, -0.15), 0.022, 0.030, 12, m_armor, bevel=0.002))
        head_pbr.append(make_disc(f'EarComm_{sx}', (sx * 0.106, -0.004, 1.612), (sx, 0, 0), 0.034, 0.022, 14, m_armor, bevel=0.003))
        head_neon.append(make_ring_collar(f'EarCommLED_{sx}', (sx * 0.119, -0.004, 1.612), (sx, 0, 0), 0.026, 0.019, 0.006, 14, m_neon))
    # Antena curta do comunicador (lado direito) e luz traseira (leitura por tras).
    head_pbr.append(make_tube('Antenna', [(0.112, -0.030, 1.640), (0.104, -0.062, 1.715), (0.094, -0.082, 1.765)], 0.0045, m_metal, segs=5, steps_per_seg=2))
    head_neon.append(make_disc('AntennaTip', (0.094, -0.082, 1.768), (0, -0.4, 1), 0.007, 0.010, 8, m_neon))
    head_neon.append(ribbon('HelmetBrowLED', helmet, m_neon, [(22, 1.690), (56, 1.700), (90, 1.704), (124, 1.700), (158, 1.690)], 0.020, 0.0, 0.005, steps=3))
    head_neon.append(ribbon('HelmetRearLight', helmet, m_neon, [(222, 1.612), (270, 1.612), (318, 1.612)], 0.016, 0.0, 0.006, steps=8))
    # Crista central de metal (protecao e trilho de luz sobre o capacete).
    head_pbr.append(ribbon('HelmetRidge', helmet, m_metal, [(90, 1.655), (90, 1.735), (90, 1.775)], 0.026, 0.0, 0.008, steps=3))
    head_neon.append(ribbon('HelmetRidgeLED', helmet, m_neon, [(90, 1.660), (90, 1.735), (90, 1.772)], 0.010, 0.008, 0.004, steps=3))
    head_pbr.append(ribbon('HelmetRidgeBack', helmet, m_metal, [(270, 1.772), (270, 1.70), (270, 1.645)], 0.026, 0.0, 0.008, steps=3))

    # ------------------------------------------------------------------------
    # 2. TORSO: JAQUETA TECNICA, PEITORAL, CINTO, MOCHILA-BATERIA E CABOS
    # ------------------------------------------------------------------------
    def torso_disp(u, v, z):
        side = abs(math.cos(u))
        d = 0.0
        # Dobras de compressao na cintura (mais fortes nas laterais).
        d += 0.0045 * gauss(z, 1.01, 0.05) * math.sin((z - 0.95) * TAU / 0.036) * (0.35 + 0.65 * side)
        # Dobras diagonais de tensao saindo da axila para o peito.
        d += 0.0030 * gauss(z, 1.30, 0.05) * gauss(side, 0.75, 0.15) * math.sin(u * 9.0 + z * 40.0)
        # Vinco do ziper no centro da frente.
        da = abs(((u - math.pi / 2) + math.pi) % TAU - math.pi)
        d -= 0.0035 * gauss(da, 0.0, 0.035)
        return d

    torso = RadialLoft([
        (0.835, 0.0, -0.004, 0.176, 0.120, 0.128, 2.4),
        (0.880, 0.0, -0.004, 0.170, 0.115, 0.122, 2.4),
        (0.930, 0.0, -0.004, 0.164, 0.110, 0.116, 2.4),
        (0.990, 0.0, -0.002, 0.150, 0.104, 0.106, 2.5),
        (1.060, 0.0, 0.000, 0.156, 0.110, 0.104, 2.5),
        (1.140, 0.0, 0.002, 0.172, 0.122, 0.108, 2.5),
        (1.220, 0.0, 0.004, 0.188, 0.132, 0.114, 2.5),
        (1.290, 0.0, 0.004, 0.198, 0.134, 0.118, 2.5),
        (1.350, 0.0, 0.000, 0.204, 0.124, 0.118, 2.5),
        (1.400, 0.0, -0.006, 0.194, 0.104, 0.110, 2.4),
        (1.436, 0.0, -0.008, 0.148, 0.086, 0.094, 2.2),
        (1.462, 0.0, -0.006, 0.092, 0.074, 0.078, 2.0),
        (1.505, 0.0, -0.004, 0.076, 0.072, 0.070, 2.0),
    ], disp=torso_disp)
    upper_jacket.append(surface_mesh('TechJacketTorso', torso, m_jacket, 32, 31, cap0=True, cap1=False, outline=True))

    # Gola alta com borda de couro e LED (le de frente e de lado).
    upper_pbr.append(ribbon('CollarRim', torso, m_leather, [(a, 1.498) for a in range(0, 360, 30)], 0.016, 0.0, 0.008, steps=3, closed=True))
    upper_neon.append(ribbon('CollarLED', torso, m_neon, [(a, 1.482) for a in range(0, 360, 30)], 0.016, 0.002, 0.004, steps=3, closed=True))

    # Quadril interno (calca) para nao haver vao entre as coxas.
    pelvis = RadialLoft([
        (0.790, 0.0, -0.006, 0.050, 0.044, 0.050, 2.0),
        (0.840, 0.0, -0.006, 0.128, 0.090, 0.106, 2.2),
        (0.890, 0.0, -0.006, 0.152, 0.104, 0.118, 2.3),
        (0.935, 0.0, -0.006, 0.158, 0.106, 0.118, 2.3),
    ])
    upper_pbr.append(surface_mesh('PelvisUnder', pelvis, m_pants, 24, 4, cap0=True, cap1=False))

    # Ziper metalico central (aparece abaixo do peitoral).
    upper_pbr.append(ribbon('JacketZipper', torso, m_metal, [(90, 0.890), (90, 1.050), (90, 1.170)], 0.012, 0.0, 0.004, steps=4))

    # Peitoral blindado sobre o esterno com chevrons neon (faixa grossa no peito, legivel a 20 m).
    upper_pbr.append(shell('ChestPlate', torso, m_armor, 46, 134, 1.168, 1.372, 0.003, 0.016, nu=10, nv=6, outline=True))
    upper_neon.append(ribbon('ChestChevron', torso, m_neon, [(54, 1.352), (72, 1.318), (90, 1.282), (108, 1.318), (126, 1.352)], 0.064, 0.019, 0.006, steps=3))
    upper_neon.append(ribbon('ChestChevronLow', torso, m_neon, [(60, 1.282), (75, 1.250), (90, 1.222), (105, 1.250), (120, 1.282)], 0.050, 0.019, 0.005, steps=3))
    upper_neon.append(shell('ChestGlow', torso, m_neon, 70, 110, 1.200, 1.262, 0.019, 0.004, nu=6, nv=2, bevel=0.0))
    upper_neon.append(make_disc('ChestCore', torso.at(*torso.uv(90, 1.195), off=0.020), (0, 1, -0.05), 0.026, 0.008, 14, m_neon))

    # Circuitos neon finos no tecido: levam energia do peitoral ao cinto (com funcao, nao enfeite).
    for sx in (-1, 1):
        def A(a):
            return 90 - sx * (90 - a)
        upper_neon.append(ribbon(f'CircuitFront_{sx}', torso, m_neon,
                                 [(A(64), 1.165), (A(64), 1.110), (A(54), 1.070), (A(54), 0.995)], 0.009, 0.002, 0.003, steps=3))
        upper_neon.append(ribbon(f'CircuitSide_{sx}', torso, m_neon,
                                 [(A(24), 1.300), (A(24), 1.150), (A(32), 1.090), (A(32), 0.995)], 0.009, 0.002, 0.003, steps=3))
        upper_neon.append(ribbon(f'SidePanel_{sx}', torso, m_neon, [(A(30), 1.030), (A(28), 1.170), (A(26), 1.300)], 0.050, 0.002, 0.004, steps=3))
        upper_neon.append(ribbon(f'CircuitBack_{sx}', torso, m_neon,
                                 [(A(-112), 1.070), (A(-112), 1.030), (A(-124), 1.000)], 0.009, 0.002, 0.003, steps=3))

    # Cinto utilitario, fivela e bolsas de carga.
    upper_pbr.append(shell('UtilityBelt', torso, m_leather, 0, 360, 0.938, 0.976, 0.004, 0.010, nu=24, nv=1, bevel=0.002))
    upper_pbr.append(shell('BeltBuckle', torso, m_metal, 80, 100, 0.934, 0.980, 0.014, 0.008, nu=4, nv=1))
    upper_neon.append(ribbon('BuckleLED', torso, m_neon, [(84, 0.957), (96, 0.957)], 0.010, 0.022, 0.003, steps=2))
    upper_neon.append(ribbon('BeltLED', torso, m_neon, [(a, 0.957) for a in range(0, 360, 20)], 0.016, 0.014, 0.004, steps=2, closed=True))
    for a0, a1, nm in ((14, 40, 'R'), (140, 166, 'L'), (300, 330, 'BR')):
        upper_pbr.append(shell(f'BeltPouch_{nm}', torso, m_leather, a0, a1, 0.890, 0.985, 0.014, 0.030, nu=4, nv=3))
        upper_pbr.append(shell(f'BeltPouchFlap_{nm}', torso, m_leather, a0 - 1, a1 + 1, 0.955, 0.990, 0.044, 0.005, nu=4, nv=1))

    # Mochila-bateria nas costas: celulas neon mostram a carga (leitura forte por tras).
    upper_pbr.append(shell('BackBattery', torso, m_armor, 232, 308, 1.070, 1.385, 0.004, 0.052, nu=8, nv=6, outline=True, bevel=0.004))
    upper_pbr.append(shell('BackBatteryCap', torso, m_metal, 236, 304, 1.355, 1.395, 0.056, 0.010, nu=6, nv=1))
    upper_pbr.append(shell('BackBatteryWindow', torso, m_metal, 252, 288, 1.110, 1.330, 0.056, 0.004, nu=4, nv=4))
    for k, zc in enumerate((1.140, 1.188, 1.236, 1.284)):
        upper_neon.append(ribbon(f'BatteryCell_{k}', torso, m_neon, [(256, zc), (270, zc), (284, zc)], 0.050, 0.060, 0.005, steps=2))
    for a in (242, 298):
        upper_neon.append(ribbon(f'BatteryRail_{a}', torso, m_neon, [(a, 1.100), (a, 1.240), (a, 1.360)], 0.014, 0.056, 0.005, steps=3))
    upper_neon.append(ribbon('SpineLED', torso, m_neon, [(270, 1.062), (270, 1.010), (270, 0.985)], 0.020, 0.002, 0.004, steps=2))

    # Alcas do arnes (sustentam a bateria) e cabos de energia da bateria ao peitoral.
    for sx in (-1, 1):
        def A(a):
            return 90 - sx * (90 - a)
        upper_pbr.append(ribbon(f'HarnessStrap_{sx}', torso, m_leather,
                                [(A(56), 1.330), (A(44), 1.392), (A(22), 1.430), (A(-10), 1.436), (A(-38), 1.405), (A(-52), 1.360)],
                                0.036, 0.0, 0.006, steps=3))
        upper_pbr.append(make_tube(f'PowerCable_{sx}', [
            (sx * 0.092, -0.176, 1.360), (sx * 0.118, -0.110, 1.442), (sx * 0.128, 0.000, 1.452),
            (sx * 0.118, 0.090, 1.410), (sx * 0.100, 0.140, 1.350),
        ], 0.0085, m_rubber, segs=7, steps_per_seg=3))

    # Capuz abaixado, enrolado atras do pescoco (silhueta de corredor de rua).
    hood = LimbSurface([
        (-0.090, 0.070, 1.468), (-0.118, -0.010, 1.470), (-0.090, -0.090, 1.462), (0.000, -0.122, 1.455),
        (0.090, -0.090, 1.462), (0.118, -0.010, 1.470), (0.090, 0.070, 1.468),
    ], [0.014, 0.030, 0.040, 0.046, 0.040, 0.030, 0.014], squash=(1.25, 0.95),
        disp=lambda u, t: 0.004 * math.sin(t * 38.0 + u * 2.0) * math.sin(t * math.pi))
    upper_jacket.append(surface_mesh('HoodRolled', hood, m_jacket, 10, 20, outline=True))

    # ------------------------------------------------------------------------
    # 3. BRACOS (lado direito, espelhado): manga com dobras, ombreira, bracadeira, luva em punho
    # ------------------------------------------------------------------------
    def sleeve_disp(u, t):
        d = 0.0055 * gauss(t, 0.57, 0.07) * math.sin(t * 68.0 + math.cos(u) * 2.2)
        d += 0.004 * gauss(t, 0.30, 0.10) * max(0.0, math.cos(u - 0.6))
        d += 0.003 * gauss(t, 0.90, 0.04) * math.sin(u * 5.0)
        return d

    arm = LimbSurface([
        (0.140, -0.004, 1.418), (0.205, -0.008, 1.372), (0.240, -0.014, 1.300), (0.254, -0.022, 1.220),
        (0.258, -0.028, 1.140), (0.248, 0.040, 1.086), (0.228, 0.112, 1.056), (0.208, 0.166, 1.042),
    ], [0.056, 0.066, 0.062, 0.055, 0.047, 0.046, 0.041, 0.035], disp=sleeve_disp, right0=(1, 0, 0))
    r_arm_jacket, r_arm_pbr, r_arm_neon = [], [], []
    r_arm_jacket.append(surface_mesh('R_Sleeve', arm, m_jacket, 14, 28, outline=True))
    # Ombreira articulada (2 laminas) com faixa neon na borda (ombros legiveis a 20 m).
    r_arm_pbr.append(shell('R_Pauldron', arm, m_armor, -70, 120, 0.06, 0.26, 0.006, 0.014, nu=10, nv=3, outline=True))
    r_arm_pbr.append(shell('R_PauldronLow', arm, m_armor, -60, 110, 0.24, 0.34, 0.010, 0.010, nu=8, nv=2))
    r_arm_neon.append(ribbon('R_PauldronLED', arm, m_neon, [(-55, 0.248), (0, 0.250), (55, 0.248), (100, 0.244)], 0.026, 0.020, 0.005, steps=3))
    # Tampa neon preenchida no alto da ombreira (ombro cheio de cor a 10-20 m).
    r_arm_neon.append(shell('R_PauldronGlow', arm, m_neon, -50, 110, 0.08, 0.22, 0.020, 0.004, nu=8, nv=2, bevel=0.0))
    # Bracadeira do antebraco (controle do traje) com 2 trilhos neon, como as armas do Armeiro.
    r_arm_pbr.append(shell('R_Bracer', arm, m_armor, -40, 120, 0.64, 0.93, 0.004, 0.011, nu=8, nv=4))
    for a in (10, 70):
        r_arm_neon.append(ribbon(f'R_BracerLED_{a}', arm, m_neon, [(a, 0.67), (a, 0.79), (a, 0.90)], 0.028, 0.015, 0.004, steps=3))
    # Faixa neon larga no biceps (le de lado e de frente).
    r_arm_neon.append(shell('R_BracerGlow', arm, m_neon, 5, 85, 0.70, 0.90, 0.015, 0.004, nu=4, nv=4, bevel=0.0))
    r_arm_neon.append(shell('R_BicepBand', arm, m_neon, -40, 110, 0.36, 0.43, 0.004, 0.004, nu=8, nv=1, bevel=0.0))
    r_arm_pbr.append(shell('R_WristCuff', arm, m_metal, 0, 360, 0.95, 1.0, 0.002, 0.008, nu=12, nv=1, bevel=0.0015))
    # Luva em punho fechado.
    w_pos, w_tan, w_r, w_up = arm.frame(1.0)
    palm = LimbSurface([w_pos - w_tan * 0.006, w_pos + w_tan * 0.040, w_pos + w_tan * 0.082],
                       [0.034, 0.041, 0.035], squash=(0.74, 1.14), right0=w_r)
    r_arm_pbr.append(surface_mesh('R_GlovePalm', palm, m_leather, 12, 6, outline=True))
    r_arm_pbr.append(shell('R_KnuckleGuard', palm, m_armor, -10, 120, 0.50, 1.0, 0.002, 0.008, nu=6, nv=3, bevel=0.0015))
    p_end = w_pos + w_tan * 0.078
    for fi, dz in enumerate((-0.026, -0.009, 0.008, 0.025)):
        f0 = p_end + w_up * dz + w_r * 0.004
        f1 = f0 + w_tan * 0.022 - w_r * 0.010
        f2 = f1 - w_r * 0.022 - w_tan * 0.006
        f3 = f2 - w_r * 0.010 - w_tan * 0.018
        r_arm_pbr.append(make_tube(f'R_Finger_{fi}', [f0, f1, f2, f3], 0.0092 - abs(dz) * 0.06, m_leather, segs=6, steps_per_seg=1))
    t0 = w_pos + w_tan * 0.026 - w_r * 0.020 + w_up * 0.020
    r_arm_pbr.append(make_tube('R_Thumb', [t0, t0 + w_tan * 0.026 - w_r * 0.010 + w_up * 0.010, t0 + w_tan * 0.046 - w_r * 0.018 - w_up * 0.004], 0.0098, m_leather, segs=6, steps_per_seg=2))

    for o in r_arm_jacket:
        upper_jacket.extend([o, mirror_obj(o, o.name.replace('R_', 'L_'))])
    for o in r_arm_pbr:
        upper_pbr.extend([o, mirror_obj(o, o.name.replace('R_', 'L_'))])
    for o in r_arm_neon:
        upper_neon.extend([o, mirror_obj(o, o.name.replace('R_', 'L_'))])

    # ------------------------------------------------------------------------
    # 4. PERNA (lado direito, espelhada): calca utilitaria, joelheira, bolso cargo, bota com sola LED
    # ------------------------------------------------------------------------
    def pant_disp(u, t):
        s = math.sin(u)
        d = 0.0
        d += 0.009 * gauss(t, 0.24, 0.11) * max(0.0, s)              # quadriceps
        d += 0.011 * gauss(t, 0.64, 0.09) * max(0.0, -s)             # panturrilha
        d += 0.0045 * gauss(t, 0.50, 0.05) * math.sin(t * 80.0 + u * 2.0)   # dobras atras do joelho
        d += 0.0055 * gauss(t, 0.90, 0.045) * math.sin(t * 120.0 + u * 3.0)  # tecido empilhado sobre a bota
        d += 0.0030 * gauss(t, 0.14, 0.06) * math.sin(u * 3.0 + t * 30.0)    # repuxado do quadril
        return d

    leg = LimbSurface([
        (0.102, -0.006, 0.952), (0.108, 0.004, 0.800), (0.112, 0.012, 0.670), (0.115, 0.032, 0.520),
        (0.117, 0.010, 0.400), (0.118, -0.004, 0.280), (0.118, -0.010, 0.170),
    ], [0.098, 0.092, 0.080, 0.064, 0.064, 0.056, 0.052], squash=(0.94, 1.05), disp=pant_disp, right0=(1, 0, 0))
    leg_pbr.append(surface_mesh('R_UtilityPant', leg, m_pants, 16, 31, outline=True))
    # Joelheira (impacto no deslize) com fenda neon.
    leg_pbr.append(shell('R_KneePad', leg, m_armor, 40, 140, 0.43, 0.58, 0.006, 0.014, nu=8, nv=4, outline=True))
    leg_neon.append(ribbon('R_KneeLED', leg, m_neon, [(58, 0.505), (90, 0.500), (122, 0.505)], 0.034, 0.021, 0.004, steps=3))
    # Bolso cargo com aba na coxa externa.
    leg_pbr.append(shell('R_CargoPocket', leg, m_pants, -14, 34, 0.22, 0.37, 0.004, 0.014, nu=4, nv=3))
    leg_pbr.append(shell('R_CargoFlap', leg, m_pants, -16, 36, 0.215, 0.250, 0.018, 0.005, nu=4, nv=1))
    # Faixa neon lateral larga na perna (le de lado e de frente a 20 m).
    leg_neon.append(ribbon('R_LegSideLED', leg, m_neon, [(8, 0.05), (8, 0.18), (4, 0.40), (0, 0.62), (0, 0.84)], 0.050, 0.003, 0.005, steps=4))
    # Painel neon na frente da coxa (pernas cheias de cor de frente).
    leg_neon.append(shell('R_ThighGlow', leg, m_neon, 40, 140, 0.10, 0.36, 0.004, 0.004, nu=4, nv=6, bevel=0.0))
    leg_neon.append(shell('R_ShinGlow', leg, m_neon, 58, 122, 0.62, 0.86, 0.003, 0.004, nu=4, nv=5, bevel=0.0))
    # Circuitos finos sobre as placas da coxa e da canela: de perto a cor fica nas trilhas, nao na placa.
    leg_neon.append(ribbon('R_ThighTrace_A', leg, m_neon, [(62, 0.11), (62, 0.20), (74, 0.26), (74, 0.35)], 0.008, 0.009, 0.003, steps=3))
    leg_neon.append(ribbon('R_ThighTrace_B', leg, m_neon, [(118, 0.11), (118, 0.17), (104, 0.23), (104, 0.35)], 0.008, 0.009, 0.003, steps=3))
    leg_neon.append(ribbon('R_ThighTrace_C', leg, m_neon, [(74, 0.26), (104, 0.26)], 0.007, 0.009, 0.003, steps=3))
    leg_neon.append(ribbon('R_ShinTrace', leg, m_neon, [(90, 0.63), (90, 0.72), (78, 0.78), (78, 0.85)], 0.008, 0.008, 0.003, steps=3))

    # Cano da bota (amortece e prende a calca).
    boot_cy = -0.014
    shaft = RadialLoft([
        (0.070, 0.118, boot_cy + 0.006, 0.060, 0.072, 0.066, 2.4),
        (0.120, 0.118, boot_cy, 0.058, 0.064, 0.062, 2.4),
        (0.185, 0.118, boot_cy, 0.056, 0.058, 0.060, 2.3),
        (0.250, 0.118, boot_cy, 0.060, 0.062, 0.064, 2.3),
    ])
    leg_pbr.append(surface_mesh('R_BootShaft', shaft, m_leather, 20, 6, cap0=False, cap1=True, outline=True))
    leg_pbr.append(shell('R_BootStrapTop', shaft, m_metal, 0, 360, 0.212, 0.236, 0.002, 0.007, nu=20, nv=1, bevel=0.0015))
    leg_pbr.append(shell('R_BootStrapMid', shaft, m_leather, 0, 360, 0.140, 0.168, 0.002, 0.006, nu=20, nv=1, bevel=0.0015))

    # Pe da bota: loft ao longo do comprimento (calcanhar -> bico), girado para +Y.
    def along_y(p):
        return Vector((p.x, p.z, -p.y))

    def foot_secs(rows, dx, grow=0.0):
        out = []
        for (yw, zc, hw, htop, hbot, n) in rows:
            out.append((yw, 0.118 + dx, -zc, hw + grow, hbot + grow, htop + grow, n))
        return out

    foot_rows = [
        (-0.084, 0.064, 0.036, 0.040, 0.044, 2.6),
        (-0.064, 0.070, 0.052, 0.058, 0.050, 2.8),
        (-0.020, 0.072, 0.057, 0.064, 0.054, 2.8),
        (0.040, 0.064, 0.058, 0.050, 0.046, 2.8),
        (0.100, 0.054, 0.056, 0.036, 0.036, 2.8),
        (0.150, 0.048, 0.050, 0.026, 0.030, 2.8),
        (0.186, 0.044, 0.040, 0.018, 0.026, 2.6),
        (0.206, 0.040, 0.020, 0.009, 0.018, 2.2),
    ]
    foot = RadialLoft(foot_secs(foot_rows, 0.0), xform=along_y)
    leg_pbr.append(surface_mesh('R_BootFoot', foot, m_leather, 18, 10, outline=True))
    # Biqueira de metal e tiras magneticas (fecham a bota sem cadarco).
    leg_pbr.append(shell('R_ToeCap', foot, m_armor, 200, 340, 0.120, 0.200, 0.002, 0.008, nu=6, nv=3))
    for k, yw in enumerate((0.020, 0.064)):
        leg_pbr.append(shell(f'R_BootStrap_{k}', foot, m_metal, 196, 344, yw, yw + 0.022, 0.002, 0.006, nu=8, nv=1, bevel=0.0015))
    # Sola de borracha tratorada + entressola LED na cor do jogador.
    sole_rows = [(yw, 0.0, hw + 0.006, 0.0, 0.0, 3.4) for (yw, _, hw, _, _, _) in foot_rows]
    sole_rows[0] = (-0.090, 0.0, 0.040, 0.0, 0.0, 3.4)
    sole_rows[-1] = (0.214, 0.0, 0.028, 0.0, 0.0, 3.4)
    rubber = RadialLoft([(yw, 0.118, -0.012, hw, 0.012, 0.011, n) for (yw, _, hw, _, _, n) in sole_rows], xform=along_y)
    leg_pbr.append(surface_mesh('R_BootSole', rubber, m_rubber, 18, 7, outline=True))
    led = RadialLoft([(yw, 0.118, -0.0285, hw + 0.003, 0.0065, 0.0065, n) for (yw, _, hw, _, _, n) in sole_rows], xform=along_y)
    leg_neon.append(surface_mesh('R_SoleLED', led, m_neon, 16, 7))
    # Calcanhar com luz (aparece correndo por tras).
    leg_neon.append(make_disc('R_HeelLight', (0.118, -0.092, 0.075), (0, -1, 0.1), 0.014, 0.008, 10, m_neon))

    leg_r_pbr, leg_r_neon, leg_l_pbr, leg_l_neon = [], [], [], []
    for o in leg_pbr:
        leg_l_pbr.append(mirror_obj(o, o.name.replace('R_', 'L_'), dy=0.024))
        leg_r_pbr.append(shift_obj(o, -0.016))
    for o in leg_neon:
        leg_l_neon.append(mirror_obj(o, o.name.replace('R_', 'L_'), dy=0.024))
        leg_r_neon.append(shift_obj(o, -0.016))

    return {
        'Head': (head_pbr, head_jacket, head_neon, Vector((0.0, 0.0, 1.46))),
        'Upper': (upper_pbr, upper_jacket, upper_neon, Vector((0.0, 0.0, 0.96))),
        'LegL': (leg_l_pbr, [], leg_l_neon, Vector((-0.105, 0.0, 0.94))),
        'LegR': (leg_r_pbr, [], leg_r_neon, Vector((0.105, 0.0, 0.94))),
    }


# ============================================================================
# JUNCAO, ATLAS PBR UNICO (CYCLES BAKE), SEPARACAO POR PIVO E CASCA DE CONTORNO
# ============================================================================
def join_list(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    res = bpy.context.active_object
    res.name = name
    return res


def configure_cycles_bake(samples=10, margin=8):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.render.bake.margin = margin
    scene.render.bake.margin_type = 'EXTEND'
    scene.view_settings.view_transform = 'Standard'


def attach_bake_target(obj, img):
    nodes = []
    for slot in obj.material_slots:
        nt = slot.material.node_tree
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        tex.select = True
        nt.nodes.active = tex
        nodes.append((nt, tex))
    return nodes


def detach_bake_target(nodes):
    for (nt, tex) in nodes:
        nt.nodes.remove(tex)


def bake_socket_to_image(obj, img, socket_name, color_space='sRGB', samples=8):
    saved = []
    for slot in obj.material_slots:
        nt = slot.material.node_tree
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        emit = nt.nodes.new('ShaderNodeEmission')
        inp = bsdf.inputs[socket_name]
        if inp.is_linked:
            nt.links.new(inp.links[0].from_socket, emit.inputs['Color'])
        else:
            v = inp.default_value
            emit.inputs['Color'].default_value = (v, v, v, 1.0) if isinstance(v, (float, int)) else tuple(v)
        nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        tex.select = True
        nt.nodes.active = tex
        saved.append((nt, out, bsdf, emit, tex))
    configure_cycles_bake(samples=samples)
    img.colorspace_settings.name = color_space
    bpy.ops.object.bake(type='EMIT')
    for (nt, out, bsdf, emit, tex) in saved:
        nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
        nt.nodes.remove(emit)
        nt.nodes.remove(tex)


def read_pixels(img, size):
    buf = np.empty(size * size * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    return buf.reshape((size, size, 4))


def resample(arr, size):
    if arr.shape[0] == size:
        return arr
    step = arr.shape[0] // size
    return arr.reshape(size, step, size, step, -1).mean(axis=(1, 3))


def bake_shared_atlas(pbr_parts, col_size=2048, nrm_size=2048, orm_size=1024):
    part_names = list(pbr_parts.keys())
    joined_parts = []
    for pname in part_names:
        obj = join_list(pbr_parts[pname], f'Tmp_{pname}')
        vg = obj.vertex_groups.new(name=f'PART_{pname}')
        vg.add(list(range(len(obj.data.vertices))), 1.0, 'REPLACE')
        joined_parts.append(obj)
    combined = join_list(joined_parts, 'RunnerPBR_Combined')

    bpy.ops.object.select_all(action='DESELECT')
    combined.select_set(True)
    bpy.context.view_layer.objects.active = combined
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60.0), island_margin=0.004, area_weight=0.6)
    bpy.ops.object.mode_set(mode='OBJECT')

    img_col = bpy.data.images.new('RunnerBaseColor', width=col_size, height=col_size, alpha=False)
    print(f'Assando cor {col_size}...')
    bake_socket_to_image(combined, img_col, 'Base Color', color_space='sRGB', samples=12)

    img_nrm = bpy.data.images.new('RunnerNormal', width=nrm_size, height=nrm_size, alpha=False)
    img_nrm.colorspace_settings.name = 'Non-Color'
    print(f'Assando normal {nrm_size}...')
    configure_cycles_bake(samples=10)
    bpy.context.scene.render.bake.normal_space = 'TANGENT'
    n_nodes = attach_bake_target(combined, img_nrm)
    bpy.ops.object.bake(type='NORMAL')
    detach_bake_target(n_nodes)
    img_nrm.pack()

    img_ao = bpy.data.images.new('RunnerTmpAO', width=col_size, height=col_size, alpha=False)
    img_ao.colorspace_settings.name = 'Non-Color'
    print('Assando AO...')
    configure_cycles_bake(samples=16)
    bpy.context.scene.world = bpy.data.worlds.new('BakeWorld') if bpy.context.scene.world is None else bpy.context.scene.world
    ao_nodes = attach_bake_target(combined, img_ao)
    bpy.ops.object.bake(type='AO')
    detach_bake_target(ao_nodes)

    img_r = bpy.data.images.new('RunnerTmpRough', width=orm_size, height=orm_size, alpha=False)
    img_m = bpy.data.images.new('RunnerTmpMetal', width=orm_size, height=orm_size, alpha=False)
    print('Assando rugosidade/metal...')
    bake_socket_to_image(combined, img_r, 'Roughness', color_space='Non-Color', samples=6)
    bake_socket_to_image(combined, img_m, 'Metallic', color_space='Non-Color', samples=6)

    # AO multiplicado na cor (os detalhes leem mesmo sem luz indireta no jogo).
    col = read_pixels(img_col, col_size)
    ao = read_pixels(img_ao, col_size)
    ao_f = np.clip(ao[:, :, 0], 0.0, 1.0)
    col[:, :, :3] *= (0.42 + 0.58 * ao_f)[:, :, None]
    img_col.pixels.foreach_set(col.ravel())
    img_col.pack()

    ar = read_pixels(img_r, orm_size)
    am = read_pixels(img_m, orm_size)
    ao_small = resample(ao, orm_size)
    orm = np.ones((orm_size, orm_size, 4), dtype=np.float32)
    orm[:, :, 0] = np.clip(ao_small[:, :, 0], 0.3, 1.0)
    orm[:, :, 1] = np.clip(ar[:, :, 0], 0.14, 0.94)
    orm[:, :, 2] = np.clip(am[:, :, 0], 0.0, 1.0)
    img_orm = bpy.data.images.new('RunnerORM', width=orm_size, height=orm_size, alpha=False)
    img_orm.colorspace_settings.name = 'Non-Color'
    img_orm.pixels.foreach_set(orm.ravel())
    img_orm.pack()

    final_mat = bpy.data.materials.new('RunnerPBR')
    final_mat.use_nodes = True
    nt = final_mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex_c = nt.nodes.new('ShaderNodeTexImage')
    tex_c.image = img_col
    nt.links.new(tex_c.outputs['Color'], bsdf.inputs['Base Color'])
    tex_orm = nt.nodes.new('ShaderNodeTexImage')
    tex_orm.image = img_orm
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex_orm.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    gltf_group = bpy.data.node_groups.get('glTF Settings')
    if gltf_group is None:
        gltf_group = bpy.data.node_groups.new('glTF Settings', 'ShaderNodeTree')
        gltf_group.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gltf_node = nt.nodes.new('ShaderNodeGroup')
    gltf_node.node_tree = gltf_group
    nt.links.new(sep.outputs['Red'], gltf_node.inputs['Occlusion'])
    tex_n = nt.nodes.new('ShaderNodeTexImage')
    tex_n.image = img_nrm
    nrm_node = nt.nodes.new('ShaderNodeNormalMap')
    nrm_node.inputs['Strength'].default_value = 1.0
    nt.links.new(tex_n.outputs['Color'], nrm_node.inputs['Color'])
    nt.links.new(nrm_node.outputs['Normal'], bsdf.inputs['Normal'])

    combined.data.materials.clear()
    combined.data.materials.append(final_mat)

    split_result = {}
    for pname in part_names:
        vg_idx = combined.vertex_groups[f'PART_{pname}'].index
        dup = combined.copy()
        dup.data = combined.data.copy()
        dup.name = f'Runner{pname}'
        bpy.context.collection.objects.link(dup)
        bm = bmesh.new()
        bm.from_mesh(dup.data)
        dl = bm.verts.layers.deform.active
        to_del = [v for v in bm.verts if vg_idx not in v[dl] or v[dl][vg_idx] < 0.5]
        if to_del:
            bmesh.ops.delete(bm, geom=to_del, context='VERTS')
        bm.to_mesh(dup.data)
        bm.free()
        dup.vertex_groups.clear()
        set_smooth_polys(dup)
        split_result[pname] = dup
    bpy.data.objects.remove(combined, do_unlink=True)
    return split_result


def make_outline_shell(src_objs, name, mat_outline, inflate=0.016, decimate_ratio=0.30):
    copies = []
    for o in src_objs:
        d = o.copy()
        d.data = o.data.copy()
        bpy.context.collection.objects.link(d)
        copies.append(d)
    dup = join_list(copies, name)
    dup.data.materials.clear()
    dup.data.materials.append(mat_outline)
    while len(dup.data.uv_layers) > 0:
        dup.data.uv_layers.remove(dup.data.uv_layers[0])
    if decimate_ratio < 0.99:
        dec = dup.modifiers.new(name='Decimate', type='DECIMATE')
        dec.ratio = decimate_ratio
        apply_mod(dup, dec)
    bm = bmesh.new()
    bm.from_mesh(dup.data)
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * inflate
    bm.to_mesh(dup.data)
    bm.free()
    dup.data.validate(verbose=False)
    set_smooth_polys(dup)
    return dup


def recenter_to_pivot(obj, pivot):
    for v in obj.data.vertices:
        v.co -= pivot
    obj.data.update()
    obj.location = pivot


def tri_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def render_preview(out_path, jacket_objs):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 900
    scene.render.resolution_y = 1000
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = out_path
    scene.view_settings.view_transform = 'AgX'

    # Simula no preview o tingimento do jogo (grafite com toque da cor) para a jaqueta e o capacete.
    for o in jacket_objs:
        mat = o.data.materials[0].copy()
        nt = mat.node_tree
        bsdf = nt.nodes.get('Principled BSDF')
        link = bsdf.inputs['Base Color'].links[0]
        mul = nt.nodes.new('ShaderNodeMix')
        mul.data_type = 'RGBA'
        mul.blend_type = 'MULTIPLY'
        mul.inputs['Factor'].default_value = 1.0
        mul.inputs['B'].default_value = (0.12, 0.07, 0.13, 1.0)
        nt.links.new(link.from_socket, mul.inputs['A'])
        nt.links.new(mul.outputs['Result'], bsdf.inputs['Base Color'])
        o.data.materials[0] = mat

    world = bpy.data.worlds.new('PreviewWorld')
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (0.03, 0.028, 0.05, 1.0)
    bg.inputs['Strength'].default_value = 0.6
    scene.world = world

    def add_light(name, loc, energy, color, size=1.2):
        ld = bpy.data.lights.new(name, type='AREA')
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = (Vector((0.0, 0.0, 1.0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(lo)

    add_light('Key', (1.4, 2.2, 2.2), 160, (0.92, 0.94, 1.0), 1.4)
    add_light('RimPink', (-1.8, -1.6, 1.8), 220, (1.0, 0.18, 0.84), 1.0)
    add_light('FillCyan', (1.8, -1.2, 1.2), 120, (0.14, 0.92, 1.0), 1.2)

    cam_d = bpy.data.cameras.new('PreviewCam')
    cam_d.lens = 50
    cam_o = bpy.data.objects.new('PreviewCam', cam_d)
    bpy.context.collection.objects.link(cam_o)
    scene.camera = cam_o
    for tag, loc, look in (('frente', (0.95, 2.75, 1.10), 0.92), ('costas', (-1.10, -2.65, 1.15), 0.92), ('rosto', (0.32, 0.85, 1.62), 1.52)):
        cam_o.location = loc
        cam_o.rotation_euler = (Vector((0.0, 0.0, look)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = out_path.replace('.png', f'-{tag}.png')
        bpy.ops.render.render(write_still=True)


def export_glb(objs, out_path):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_image_format='WEBP',
        export_image_quality=86,
        export_meshopt_compression_enable=True,
        export_materials='EXPORT',
    )


GLOW_PANELS = ('ChestGlow', 'PauldronGlow', 'BracerGlow', 'BicepBand', 'ThighGlow', 'ShinGlow', 'SidePanel')


def is_glow_panel(name):
    """Placas neon largas (o visor continua neon puro)."""
    return any(k in name for k in GLOW_PANELS)


def main():
    clear_scene()
    parts = build_runner_parts()
    mat_outline = build_flat_mat('RunnerOutline', (0.02, 0.015, 0.03, 1.0))

    # Fontes da casca de contorno (so as formas grandes do corpo, nao os detalhes).
    outline_src = {}
    for k, (pbr_l, jack_l, _, _) in parts.items():
        outline_src[k] = [o for o in pbr_l + jack_l if o.get('outline')]
    outline_objs = {}
    for k, srcs in outline_src.items():
        outline_objs[k] = make_outline_shell(srcs, f'Runner{k}Outline', mat_outline, inflate=0.016, decimate_ratio=0.14)

    big = sorted(((tri_count(o), o.name) for (a, b, n_, _) in parts.values() for o in a + b + n_), reverse=True)[:14]
    print('Maiores:', big)
    atlas_inputs = {}
    for k, (pbr_l, jack_l, _, _) in parts.items():
        atlas_inputs[k] = pbr_l
        if jack_l:
            atlas_inputs[f'{k}Jacket'] = jack_l
    baked = bake_shared_atlas(atlas_inputs)

    export_objs = []
    tris = {'pbr': 0, 'jaqueta': 0, 'neon': 0, 'contorno': 0}
    jacket_objs = []
    for pname in ('Head', 'Upper', 'LegL', 'LegR'):
        _, _, neon_l, pivot = parts[pname]
        pbr_obj = baked[pname]
        jack_obj = baked.get(f'{pname}Jacket')
        # Placas largas (peito, ombro, braco, coxa, canela) viram malha propria RunnerXGlow: de perto sao
        # placas foscas escuras com as trilhas neon por cima; de longe acendem e enchem a silhueta.
        glow_l = [o for o in neon_l if is_glow_panel(o.name)]
        trace_l = [o for o in neon_l if not is_glow_panel(o.name)]
        neon_obj = join_list(trace_l, f'Runner{pname}Neon')
        glow_obj = join_list(glow_l, f'Runner{pname}Glow') if glow_l else None
        for o in (neon_obj, glow_obj):
            if o is None:
                continue
            while len(o.data.uv_layers) > 0:
                o.data.uv_layers.remove(o.data.uv_layers[0])
        if glow_obj is not None:
            tris['neon'] += tri_count(glow_obj)
        out_obj = outline_objs[pname]
        for o in (pbr_obj, neon_obj, out_obj, jack_obj, glow_obj):
            if o is not None:
                recenter_to_pivot(o, pivot)
                export_objs.append(o)
        tris['pbr'] += tri_count(pbr_obj)
        tris['neon'] += tri_count(neon_obj)
        tris['contorno'] += tri_count(out_obj)
        if jack_obj is not None:
            tris['jaqueta'] += tri_count(jack_obj)
            jacket_objs.append(jack_obj)

    total = sum(tris.values())
    print(f'Corredor Cyberpunk v2: {total} triangulos totais {tris}')
    xs, ys, zs = [], [], []
    for o in export_objs:
        if 'Outline' in o.name:
            continue
        for v in o.data.vertices:
            xs.append(o.location.x + v.co.x)
            ys.append(o.location.y + v.co.y)
            zs.append(o.location.z + v.co.z)
    print(f'Dimensoes: X=[{min(xs):.3f}, {max(xs):.3f}], Y=[{min(ys):.3f}, {max(ys):.3f}], Z=[{min(zs):.3f}, {max(zs):.3f}]')

    export_glb(export_objs, OUT_GLB)
    print(f'GLB exportado em {OUT_GLB} ({os.path.getsize(OUT_GLB) / 1024.0:.1f} KB)')

    if os.environ.get('RUNNER_PREVIEW', '1') == '1':
        for o in outline_objs.values():
            o.hide_render = True
        render_preview(os.path.join(PREVIEW_DIR, 'preview-corredor-v2.png'), jacket_objs)
        print('Preview salvo em artifacts/')


if __name__ == '__main__':
    main()
