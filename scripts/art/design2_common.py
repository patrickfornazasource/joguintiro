# Biblioteca do "design 2" das armas do LUZ NEGRA (Blender 5.3, modo -b --python).
# - Formas: perfis com cantos arredondados (fillet), lofts, tornos, cortes booleanos reais (bolsos,
#   rasgos M-LOK, janelas) e chanfros aplicados com normais endurecidas, para as quinas pegarem luz.
# - Material: camada de pintura (cerakote/polímero) sobre o metal, desgaste nas quinas mostrando o
#   alumínio/aço escovado, riscos, sujeira nas cavidades, grafites e adesivos projetados e assados
#   no próprio PBR (BaseColor + Normal + ORM em 2048x2048), sem malha de decalque separada.
# - Braços/mãos: reaproveitados do .glb atual (nós LeftArmPivot/RightArmPivot e filhos, intactos).
# - Exporta .glb com Meshopt + WebP.
import math
import os

import bpy
import bmesh
import numpy as np
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, '..', '..'))
OUT_DIR = os.path.join(REPO_ROOT, 'public', 'models')
# Peças de grafite do Artista (mesmas usadas no cenário) e texturas CC0 da Poly Haven.
ART_DIR = r'C:\Users\patri\OpenBot\Shared\luz-negra\amostras-arte\pecas-webp'
CC0_DIR = r'C:\Users\patri\OpenBot\Agents\agent-e5b751f6-b0d0-46d8-a269-78e8754193e1\cc0-textures'

# Texturas CC0 da ambientCG (metal escovado, marcas de uso), cópia compartilhada.
CC0_AMBIENT_DIR = r'C:\Users\patri\OpenBot\Shared\luz-negra\cc0-armas'

_IMG_CACHE = {}


# ============================================================================
# CENA E UTILIDADES
# ============================================================================
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _IMG_CACHE.clear()


def import_hands(glb_path):
    """Importa o .glb atual e mantém só os braços (LeftArmPivot/RightArmPivot e filhos), intactos."""
    if not os.path.exists(glb_path):
        raise RuntimeError(f'GLB base para os braços não encontrado: {glb_path}')
    bpy.ops.import_scene.gltf(filepath=glb_path)
    keep = set()
    pivots = []
    for o in bpy.data.objects:
        if o.name in ('LeftArmPivot', 'RightArmPivot'):
            pivots.append(o)
            keep.add(o)
            keep.update(o.children_recursive)
    if len(pivots) != 2:
        raise RuntimeError('O .glb base não tem LeftArmPivot e RightArmPivot.')
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    # Os braços já vêm prontos: não entram no bake nem na UV da arma.
    hands = sorted(keep, key=lambda o: o.name)
    return hands


def load_image(path, non_color=False):
    key = (path, non_color)
    if key not in _IMG_CACHE:
        img = bpy.data.images.load(path, check_existing=True)
        img.colorspace_settings.name = 'Non-Color' if non_color else 'sRGB'
        _IMG_CACHE[key] = img
    return _IMG_CACHE[key]


def art(name):
    return load_image(os.path.join(ART_DIR, name))


def acg(asset, map_name, non_color=True):
    """Textura CC0 da ambientCG (usada como máscara: metal escovado, marcas de uso)."""
    p = os.path.join(CC0_AMBIENT_DIR, asset, f'{asset}_2K-JPG_{map_name}.jpg')
    if not os.path.exists(p):
        raise RuntimeError(f'Textura CC0 não encontrada: {p}')
    return load_image(p, non_color)


def cc0(asset, map_name, non_color=False):
    for res in ('2k', '1k'):
        p = os.path.join(CC0_DIR, asset, f'{asset}_{map_name}_{res}.jpg')
        if os.path.exists(p):
            return load_image(p, non_color)
    return None


# ============================================================================
# GEOMETRIA
# ============================================================================
def fillet(pts, radii, segs=4):
    """Arredonda os cantos de um polígono 2D fechado. radii: número ou lista por vértice."""
    n = len(pts)
    out = []
    for i in range(n):
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        p = Vector(pts[i])
        a = Vector(pts[i - 1])
        c = Vector(pts[(i + 1) % n])
        if r <= 0:
            out.append((p.x, p.y))
            continue
        d1 = a - p
        d2 = c - p
        l1, l2 = d1.length, d2.length
        if l1 < 1e-9 or l2 < 1e-9:
            continue
        d1.normalize()
        d2.normalize()
        ang = math.acos(max(-1.0, min(1.0, d1.dot(d2))))
        if ang < 1e-3 or abs(ang - math.pi) < 1e-3:
            out.append((p.x, p.y))
            continue
        t = r / math.tan(ang / 2.0)
        t = min(t, l1 * 0.49, l2 * 0.49)
        r_eff = t * math.tan(ang / 2.0)
        p1 = p + d1 * t
        p2 = p + d2 * t
        bis = (d1 + d2).normalized()
        cc = p + bis * (r_eff / math.sin(ang / 2.0))
        a1 = math.atan2((p1 - cc).y, (p1 - cc).x)
        a2 = math.atan2((p2 - cc).y, (p2 - cc).x)
        da = a2 - a1
        while da > math.pi:
            da -= 2 * math.pi
        while da < -math.pi:
            da += 2 * math.pi
        for k in range(segs + 1):
            aa = a1 + da * k / segs
            out.append((cc.x + r_eff * math.cos(aa), cc.y + r_eff * math.sin(aa)))
    return out


def rrect(c0, c1, a0, a1, r, segs=4):
    """Retângulo arredondado 2D (c=primeiro eixo, a=segundo)."""
    return fillet([(c0, a0), (c1, a0), (c1, a1), (c0, a1)], r, segs)


def circle2d(cx, cy, r, segs=24):
    return [(cx + r * math.cos(2 * math.pi * i / segs), cy + r * math.sin(2 * math.pi * i / segs)) for i in range(segs)]


def _new_obj(name, bm, mat):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if mat is not None:
        ob.data.materials.append(mat)
    return ob


def _prism(name, pts2d, to3d, d0, d1, mat):
    bm = bmesh.new()
    va = [bm.verts.new(to3d(p, d0)) for p in pts2d]
    vb = [bm.verts.new(to3d(p, d1)) for p in pts2d]
    n = len(pts2d)
    bm.faces.new(va)
    bm.faces.new(list(reversed(vb)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((va[i], va[j], vb[j], vb[i]))
    return _new_obj(name, bm, mat)


def prism_x(name, pts_yz, x0, x1, mat):
    """Perfil lateral (Y,Z) extrudado em X de x0 a x1."""
    return _prism(name, pts_yz, lambda p, d: (d, p[0], p[1]), x0, x1, mat)


def prism_y(name, pts_xz, y0, y1, mat):
    """Seção (X,Z) extrudada em Y de y0 a y1."""
    return _prism(name, pts_xz, lambda p, d: (p[0], d, p[1]), y0, y1, mat)


def prism_z(name, pts_xy, z0, z1, mat):
    """Planta (X,Y) extrudada em Z de z0 a z1."""
    return _prism(name, pts_xy, lambda p, d: (p[0], p[1], d), z0, z1, mat)


def loft_y(name, sections, mat):
    """sections: [(y, [(x,z), ...]), ...] todas com o mesmo número de pontos."""
    bm = bmesh.new()
    rings = [[bm.verts.new((x, y, z)) for (x, z) in pts] for (y, pts) in sections]
    n = len(rings[0])
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    for r0, r1 in zip(rings[:-1], rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    return _new_obj(name, bm, mat)


def lathe(name, prof, segs, center, mat, axis='Y'):
    """Torno: prof = [(raio, posição no eixo), ...] do começo ao fim; tampas quando raio 0 não é usado."""
    cx, cy, cz = center
    bm = bmesh.new()
    rings = []
    for (r, t) in prof:
        ring = []
        for i in range(segs):
            a = 2 * math.pi * i / segs
            u, v = r * math.cos(a), r * math.sin(a)
            if axis == 'Y':
                co = (cx + u, cy + t, cz + v)
            elif axis == 'X':
                co = (cx + t, cy + u, cz + v)
            else:
                co = (cx + u, cy + v, cz + t)
            ring.append(bm.verts.new(co))
        rings.append(ring)
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    for r0, r1 in zip(rings[:-1], rings[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    return _new_obj(name, bm, mat)


def revolve(name, poly_rt, segs, center, mat, axis='Y'):
    """Gira um perfil 2D fechado (raio, posição no eixo) em volta do eixo: anéis, porcas, cintas."""
    cx, cy, cz = center
    bm = bmesh.new()
    rings = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for (r, t) in poly_rt:
            u, v = r * ca, r * sa
            if axis == 'Y':
                co = (cx + u, cy + t, cz + v)
            elif axis == 'X':
                co = (cx + t, cy + u, cz + v)
            else:
                co = (cx + u, cy + v, cz + t)
            ring.append(bm.verts.new(co))
        rings.append(ring)
    m = len(poly_rt)
    for i in range(segs):
        j = (i + 1) % segs
        for k in range(m):
            l = (k + 1) % m
            bm.faces.new((rings[i][k], rings[i][l], rings[j][l], rings[j][k]))
    return _new_obj(name, bm, mat)


def fluted(name, r, depth, flutes, y0, y1, cx, cz, mat, segs=72):
    """Cano canelado: sulcos arredondados entre trechos lisos nas pontas."""
    bm = bmesh.new()
    ys = [(y0, False), (y0 + 0.010, False), (y0 + 0.018, True), (y1 - 0.018, True), (y1 - 0.010, False), (y1, False)]
    rings = []
    for (y, fl) in ys:
        ring = []
        for i in range(segs):
            a = 2 * math.pi * i / segs
            rr = r - (depth * max(0.0, math.cos(flutes * a)) ** 2 if fl else 0.0)
            ring.append(bm.verts.new((cx + rr * math.cos(a), y, cz + rr * math.sin(a))))
        rings.append(ring)
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    for r0, r1 in zip(rings[:-1], rings[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    return _new_obj(name, bm, mat)


def cyl(name, r, length, center, mat, axis='Y', segs=32, r2=None):
    h = length / 2.0
    return lathe(name, [(r, -h), (r2 if r2 is not None else r, h)], segs, center, mat, axis)


def box(name, size, center, mat, rot=None):
    sx, sy, sz = (s / 2.0 for s in size)
    ob = prism_y(name, [(-sx, -sz), (sx, -sz), (sx, sz), (-sx, sz)], -sy, sy, mat)
    if rot:
        ob.rotation_euler = rot
    ob.location = center
    apply_tf(ob)
    return ob


def tube(name, pts, radius, mat, res=12, bev_res=4):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = bev_res
    cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(pts) - 1)
    for bp, p in zip(sp.bezier_points, pts):
        bp.co = p
        bp.handle_left_type = 'AUTO'
        bp.handle_right_type = 'AUTO'
    cu.resolution_u = res
    ob = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.ops.object.convert(target='MESH')
    ob = bpy.context.view_layer.objects.active
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    smooth(ob)
    return ob


def apply_tf(ob):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def _apply_mod(ob, mod):
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=mod.name)


def cut(ob, cutters, solver='EXACT'):
    """Diferença booleana real (bolsos, rasgos, furos). Os cortadores são apagados."""
    if not isinstance(cutters, (list, tuple)):
        cutters = [cutters]
    if not cutters:
        return ob
    c = join(cutters, ob.name + '_cut') if len(cutters) > 1 else cutters[0]
    # As faces do corte herdam o material do cortador: usa o mesmo da peça.
    c.data.materials.clear()
    if ob.data.materials:
        c.data.materials.append(ob.data.materials[0])
    m = ob.modifiers.new('Cut', 'BOOLEAN')
    m.material_mode = 'TRANSFER'
    m.use_self = True  # cortadores sobrepostos (ex.: aletas cruzadas) sem apagar a peça
    m.operation = 'DIFFERENCE'
    m.solver = solver
    m.object = c
    _apply_mod(ob, m)
    bpy.data.objects.remove(c, do_unlink=True)
    return ob


def union(ob, others):
    if not isinstance(others, (list, tuple)):
        others = [others]
    for o in others:
        m = ob.modifiers.new('Union', 'BOOLEAN')
        m.operation = 'UNION'
        m.solver = 'EXACT'
        m.object = o
        _apply_mod(ob, m)
        bpy.data.objects.remove(o, do_unlink=True)
    return ob


def smooth(ob):
    me = ob.data
    if len(me.polygons):
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update()


def finish(ob, bevel=0.0012, segs=2, angle=32.0, harden=True):
    """Chanfro aplicado nas quinas (pega a luz neon) + normais endurecidas."""
    smooth(ob)
    if bevel > 0:
        m = ob.modifiers.new('Bevel', 'BEVEL')
        m.width = bevel
        m.segments = segs
        m.limit_method = 'ANGLE'
        m.angle_limit = math.radians(angle)
        m.use_clamp_overlap = True
        m.harden_normals = harden
        m.miter_outer = 'MITER_ARC'
        _apply_mod(ob, m)
    else:
        ob.data.set_sharp_from_angle(angle=math.radians(angle))
    return ob


def sharp_smooth(ob, angle=40.0):
    smooth(ob)
    ob.data.set_sharp_from_angle(angle=math.radians(angle))
    return ob


def join(objs, name):
    objs = [o for o in objs if o is not None]
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def tri_count(objs):
    t = 0
    for o in objs:
        if o.type == 'MESH':
            o.data.calc_loop_triangles()
            t += len(o.data.loop_triangles)
    return t


# ============================================================================
# MATERIAIS (camada de tinta sobre metal, desgaste, riscos, sujeira, grafites)
# ============================================================================
class NB:
    """Atalhos para montar nós de shader."""

    def __init__(self, mat):
        self.nt = mat.node_tree

    def node(self, t, **kw):
        nd = self.nt.nodes.new(t)
        for k, v in kw.items():
            if k.startswith('p_'):
                setattr(nd, k[2:], v)
            else:
                self.set(nd.inputs[k], v)
        return nd

    def set(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.nt.links.new(v, sock)
        else:
            sock.default_value = v

    def math(self, op, a, b=0.0, c=None, clamp=False):
        nd = self.nt.nodes.new('ShaderNodeMath')
        nd.operation = op
        nd.use_clamp = clamp
        self.set(nd.inputs[0], a)
        self.set(nd.inputs[1], b)
        if c is not None:
            self.set(nd.inputs[2], c)
        return nd.outputs[0]

    def lerp(self, f, a, b):
        # a + (b - a) * f
        d = self.math('SUBTRACT', b, a)
        return self.math('MULTIPLY_ADD', d, f, a)

    def remap(self, v, a0, a1, b0=0.0, b1=1.0, smooth=False):
        nd = self.nt.nodes.new('ShaderNodeMapRange')
        nd.clamp = True
        if smooth:
            nd.interpolation_type = 'SMOOTHSTEP'
        self.set(nd.inputs['Value'], v)
        nd.inputs['From Min'].default_value = a0
        nd.inputs['From Max'].default_value = a1
        nd.inputs['To Min'].default_value = b0
        nd.inputs['To Max'].default_value = b1
        return nd.outputs['Result']

    def mixc(self, f, a, b, blend='MIX'):
        nd = self.nt.nodes.new('ShaderNodeMix')
        nd.data_type = 'RGBA'
        nd.blend_type = blend
        nd.clamp_factor = True
        ins = {s.identifier: s for s in nd.inputs}
        self.set(ins['Factor_Float'], f)
        self.set(ins['A_Color'], a)
        self.set(ins['B_Color'], b)
        outs = {s.identifier: s for s in nd.outputs}
        return outs['Result_Color']

    def sep(self, v):
        nd = self.nt.nodes.new('ShaderNodeSeparateXYZ')
        self.set(nd.inputs[0], v)
        return nd.outputs['X'], nd.outputs['Y'], nd.outputs['Z']

    def comb(self, x, y, z):
        nd = self.nt.nodes.new('ShaderNodeCombineXYZ')
        self.set(nd.inputs['X'], x)
        self.set(nd.inputs['Y'], y)
        self.set(nd.inputs['Z'], z)
        return nd.outputs[0]

    def mapping(self, v, scale=(1, 1, 1), rot=(0, 0, 0), loc=(0, 0, 0)):
        nd = self.nt.nodes.new('ShaderNodeMapping')
        self.set(nd.inputs['Vector'], v)
        nd.inputs['Scale'].default_value = scale
        nd.inputs['Rotation'].default_value = rot
        nd.inputs['Location'].default_value = loc
        return nd.outputs[0]

    def noise(self, v, scale, detail=4.0, rough=0.55, dist=0.0):
        nd = self.node('ShaderNodeTexNoise', Vector=v, Scale=scale, Detail=detail, Roughness=rough, Distortion=dist)
        return nd.outputs['Fac']

    def bw(self, c):
        nd = self.nt.nodes.new('ShaderNodeRGBToBW')
        self.set(nd.inputs[0], c)
        return nd.outputs[0]


# Pintura da arma (definida por arma antes de criar os materiais):
#   decals: dict(img, side='L'|'R'|'T', c=(centro u, centro v), size=(w,h), rot=graus,
#                x=(xmin,xmax) faixa de profundidade, opacity, kind='spray'|'sticker', tint=(r,g,b), sat)
#   fades:  dict(color, axis='Y', a0, a1 (início/fim da transição), noise, opacity)
PAINT = {'decals': [], 'fades': []}


def _decal_layer(b, P, N, wear, scratch, col, rough, metal, groups):
    """Grafites/adesivos projetados no espaço do objeto e camadas de spray (fades)."""
    X, Y, Z = b.sep(P)
    NX, NY, NZ = b.sep(N)
    engr = None
    for f in PAINT['fades']:
        if f.get('group') not in groups:
            continue
        ax = {'X': X, 'Y': Y, 'Z': Z}[f.get('axis', 'Y')]
        nz = b.noise(b.mapping(P, (1, 1, 1)), f.get('noise_scale', 55.0), 6.0, 0.62)
        speck = b.noise(P, 900.0, 2.0, 0.5)
        t = b.remap(ax, f['a0'], f['a1'], 0.0, 1.0, smooth=True)
        t = b.math('ADD', t, b.math('MULTIPLY', b.math('SUBTRACT', nz, 0.5), f.get('noise', 0.55)))
        t = b.math('ADD', t, b.math('MULTIPLY', b.math('SUBTRACT', speck, 0.5), 0.35))
        m = b.remap(t, 0.42, 0.62, 0.0, 1.0)
        m = b.math('MULTIPLY', m, f.get('opacity', 1.0))
        m = b.math('MULTIPLY', m, b.math('SUBTRACT', 1.0, b.math('MULTIPLY', wear, 0.95)), clamp=True)
        m = b.math('MULTIPLY', m, b.math('SUBTRACT', 1.0, b.math('MULTIPLY', scratch, 0.85)), clamp=True)
        pc = f['color']
        col = b.mixc(m, col, (pc[0], pc[1], pc[2], 1.0))
        rough = b.lerp(m, rough, f.get('rough', 0.46))
        metal = b.lerp(m, metal, 0.0)
    for d in PAINT['decals']:
        if d.get('group') not in groups:
            continue
        side = d['side']
        cu, cv = d['c']
        w, h = d['size']
        rot = math.radians(d.get('rot', 0.0))
        if side == 'L':      # vista de -X: direita da imagem = -Y
            pu, pv, depth, face = b.math('MULTIPLY', Y, -1.0), Z, X, b.math('MULTIPLY', NX, -1.0)
            cu = -cu
        elif side == 'R':    # vista de +X: direita da imagem = +Y
            pu, pv, depth, face = Y, Z, X, NX
        else:                # topo, vista de +Z: direita = +Y, cima = -X
            pu, pv, depth, face = Y, b.math('MULTIPLY', X, -1.0), Z, NZ
            cv = -cv
        du = b.math('SUBTRACT', pu, cu)
        dv = b.math('SUBTRACT', pv, cv)
        cr, sr = math.cos(rot), math.sin(rot)
        ru = b.math('SUBTRACT', b.math('MULTIPLY', du, cr), b.math('MULTIPLY', dv, -sr))
        rv = b.math('ADD', b.math('MULTIPLY', du, -sr), b.math('MULTIPLY', dv, cr))
        u = b.math('ADD', b.math('DIVIDE', ru, w), 0.5)
        v = b.math('ADD', b.math('DIVIDE', rv, h), 0.5)
        tex = b.node('ShaderNodeTexImage', Vector=b.comb(u, v, 0.0), p_image=d['img'], p_extension='CLIP', p_interpolation='Cubic')
        dc = tex.outputs['Color']
        if 'sat' in d or 'val' in d:
            hs = b.node('ShaderNodeHueSaturation', Color=dc, Saturation=d.get('sat', 1.0), Value=d.get('val', 1.0))
            dc = hs.outputs['Color']
        a = tex.outputs['Alpha']
        a = b.math('MULTIPLY', a, b.remap(face, 0.25, 0.55))
        x0, x1 = d.get('x', (-1.0, 1.0))
        a = b.math('MULTIPLY', a, b.math('MULTIPLY', b.math('GREATER_THAN', depth, x0), b.math('LESS_THAN', depth, x1)))
        kind = d.get('kind', 'spray')
        if kind == 'engrave':
            # gravação a laser: traço fino cinza-claro, fosco e levemente fundo; some só no desgaste forte
            a = b.math('MULTIPLY', a, b.math('SUBTRACT', 1.0, b.math('MULTIPLY', wear, 0.6)), clamp=True)
            a = b.math('MULTIPLY', a, d.get('opacity', 0.8))
            ec = d.get('tint', (0.30, 0.30, 0.32))
            col = b.mixc(a, col, (ec[0], ec[1], ec[2], 1.0))
            rough = b.lerp(a, rough, 0.62)
            metal = b.lerp(a, metal, 0.0)
            engr = a if engr is None else b.math('MAXIMUM', engr, a)
            continue
        if kind == 'spray':
            # tinta spray: falha nas quinas gastas e nos riscos, leve granulado nas bordas
            grain = b.noise(P, 1400.0, 2.0, 0.5)
            a = b.math('MULTIPLY', a, b.remap(b.math('ADD', a, b.math('MULTIPLY', b.math('SUBTRACT', grain, 0.5), 0.5)), 0.25, 0.6))
            a = b.math('MULTIPLY', a, b.math('SUBTRACT', 1.0, b.math('MULTIPLY', wear, 1.0)), clamp=True)
            a = b.math('MULTIPLY', a, b.math('SUBTRACT', 1.0, b.math('MULTIPLY', scratch, 0.9)), clamp=True)
            pr = 0.5
        else:
            # adesivo vinil: borda limpa, só descasca nas quinas mais gastas
            a = b.math('GREATER_THAN', a, 0.5)
            a = b.math('MULTIPLY', a, b.math('SUBTRACT', 1.0, b.math('MULTIPLY', wear, 0.8)), clamp=True)
            a = b.math('MULTIPLY', a, b.math('SUBTRACT', 1.0, b.math('MULTIPLY', scratch, 0.5)), clamp=True)
            pr = 0.3
        a = b.math('MULTIPLY', a, d.get('opacity', 1.0))
        col = b.mixc(a, col, dc)
        rough = b.lerp(a, rough, pr)
        metal = b.lerp(a, metal, 0.0)
    return col, rough, metal, engr


def surface_mat(name, base, rough=0.5, metal=0.0, sub=(0.62, 0.63, 0.66), sub_rough=0.30, sub_metal=1.0,
                wear=1.0, edge_r=0.0028, micro='paint', micro_amt=0.25, scratches=0.6, grime=0.55,
                groups=(), heat=False, brushed_sub=True, cc0_set=True):
    """Material de superfície da arma (é assado depois para BaseColor/Normal/ORM).
    base: cor da camada de cima (tinta/anodizado/polímero); sub: o que aparece no desgaste."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    b = NB(mat)
    out = b.node('ShaderNodeOutputMaterial')
    bsdf = b.node('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs[0], out.inputs['Surface'])
    tc = b.node('ShaderNodeTexCoord')
    geo = b.node('ShaderNodeNewGeometry')
    P = tc.outputs['Object']
    N = geo.outputs['Normal']

    # --- Máscara de quina (chanfro do shader vs normal real) quebrada por ruído: lascas de tinta ---
    bev = b.node('ShaderNodeBevel', Radius=edge_r, p_samples=8)
    dot = b.node('ShaderNodeVectorMath', p_operation='DOT_PRODUCT')
    b.set(dot.inputs[0], bev.outputs['Normal'])
    b.set(dot.inputs[1], N)
    edge = b.remap(b.math('SUBTRACT', 1.0, dot.outputs['Value']), 0.004, 0.06)
    wn = b.noise(P, 85.0, 8.0, 0.66)
    wn2 = b.noise(P, 18.0, 4.0, 0.5)
    w = b.math('MULTIPLY', edge, b.math('ADD', b.math('MULTIPLY', wn, 1.1), b.math('MULTIPLY', wn2, 0.5)))
    wear_m = b.remap(w, 0.55, 0.68)
    wear_m = b.math('MULTIPLY', wear_m, wear)

    # --- Riscos finos (bordas de Voronoi esticadas) em poucas regiões ---
    sp = b.mapping(P, (60.0, 3.0, 60.0), (0.3, 0.1, 0.25))
    vor = b.node('ShaderNodeTexVoronoi', Vector=sp, Scale=6.0, p_feature='DISTANCE_TO_EDGE')
    lines = b.remap(vor.outputs['Distance'], 0.0, 0.010, 1.0, 0.0)
    zone = b.remap(b.noise(P, 9.0, 3.0, 0.5), 0.56, 0.68)
    scratch = b.math('MULTIPLY', b.math('MULTIPLY', lines, zone), scratches)

    # --- Microdetalhe da camada de cima ---
    if micro == 'stipple':
        v2 = b.node('ShaderNodeTexVoronoi', Vector=P, Scale=520.0)
        micro_h = b.remap(v2.outputs['Distance'], 0.0, 0.6)
    elif micro == 'rubber':
        micro_h = b.noise(P, 420.0, 3.0, 0.6)
    elif micro == 'brushed':
        micro_h = b.noise(b.mapping(P, (700.0, 5.0, 700.0)), 1.0, 3.0, 0.6)
    elif micro == 'cast':
        micro_h = b.noise(P, 260.0, 6.0, 0.7)
    else:  # tinta cerakote: casca de laranja suave
        micro_h = b.noise(P, 180.0, 3.0, 0.5)
    # Metal escovado CC0 (ambientCG Metal009): riscos finos no sentido do cano (eixo Y)
    tb = b.node('ShaderNodeTexImage', Vector=b.mapping(P, (5.0, 5.0, 5.0)), p_image=acg('Metal009', 'Roughness'),
                p_projection='BOX', p_projection_blend=0.25)
    brushed_tex = b.remap(tb.outputs['Color'], 0.25, 0.75)
    if micro == 'brushed':
        micro_h = b.lerp(0.6, micro_h, brushed_tex)
    sub_brush = brushed_tex if brushed_sub else b.noise(P, 300.0, 3.0, 0.5)

    # --- Cor da camada de cima com variação suave e manchas de uso (CC0 Poly Haven) ---
    var = b.noise(P, 6.0, 4.0, 0.55)
    bc_dark = (base[0] * 0.78, base[1] * 0.78, base[2] * 0.80, 1.0)
    bc_light = (min(1, base[0] * 1.22 + 0.004), min(1, base[1] * 1.22 + 0.004), min(1, base[2] * 1.22 + 0.005), 1.0)
    col = b.mixc(var, bc_dark, bc_light)
    r_top = b.math('ADD', rough, b.math('MULTIPLY', b.math('SUBTRACT', var, 0.5), 0.12))
    if cc0_set:
        # Marcas de uso e manchas CC0 (ambientCG SurfaceImperfections003), só na rugosidade
        mp = b.mapping(P, (2.6, 2.6, 2.6), (0.0, 0.0, 0.4))
        tr = b.node('ShaderNodeTexImage', Vector=mp, p_image=acg('SurfaceImperfections003', 'Color'),
                    p_projection='BOX', p_projection_blend=0.3)
        smudge = b.remap(tr.outputs['Color'], 0.05, 0.6, -0.08, 0.14)
        r_top = b.math('ADD', r_top, smudge)
    col = b.mixc(b.math('MULTIPLY', micro_h, 0.25), col, bc_light)

    metal_top = metal
    engr = None
    # Pinturas/grafites ficam por cima da camada de cima e por baixo do desgaste
    if groups:
        col, r_top, metal_top, engr = _decal_layer(b, P, N, wear_m, scratch, col, r_top, metal, groups)

    # Aquecimento do cano/freio (tons palha → azul) para aço queimado
    if heat:
        _, Yc, _ = b.sep(P)
        hcol = b.node('ShaderNodeValToRGB')
        cr = hcol.color_ramp
        cr.elements[0].position = 0.0
        cr.elements[0].color = (1, 1, 1, 1)
        cr.elements[1].position = 0.55
        cr.elements[1].color = (0.95, 0.72, 0.42, 1)
        e3 = cr.elements.new(0.8)
        e3.color = (0.45, 0.42, 0.95, 1)
        e4 = cr.elements.new(1.0)
        e4.color = (0.62, 0.55, 0.9, 1)
        b.set(hcol.inputs['Fac'], b.remap(Yc, heat[0], heat[1]))
        col = b.mixc(0.65, col, hcol.outputs['Color'], blend='MULTIPLY')

    # --- Metal por baixo (alumínio/aço escovado) nas quinas gastas e nos riscos ---
    sc = (sub[0], sub[1], sub[2], 1.0)
    sc_d = (sub[0] * 0.75, sub[1] * 0.75, sub[2] * 0.76, 1.0)
    subc = b.mixc(sub_brush, sc_d, sc)
    reveal = b.math('MAXIMUM', wear_m, b.math('MULTIPLY', scratch, 0.85))
    col = b.mixc(reveal, col, subc)
    rr = b.lerp(reveal, r_top, b.math('ADD', sub_rough, b.math('MULTIPLY', b.math('SUBTRACT', sub_brush, 0.5), 0.12)))
    mm = b.lerp(reveal, metal_top, sub_metal)

    # --- Sujeira nas cavidades (AO curto): escurece e deixa mais fosco ---
    ao = b.node('ShaderNodeAmbientOcclusion', Distance=0.010, p_samples=16, p_only_local=True)
    cav = b.math('MULTIPLY', b.remap(ao.outputs['AO'], 0.35, 1.0, 1.0, 0.0), grime)
    col = b.mixc(cav, col, (0.012, 0.011, 0.010, 1.0))
    rr = b.lerp(b.math('MULTIPLY', cav, 0.6), rr, 0.9)

    # --- Relevo: chanfro do shader + micro + riscos levemente fundos + borda da tinta ---
    hgt = b.math('MULTIPLY', micro_h, micro_amt)
    hgt = b.math('SUBTRACT', hgt, b.math('MULTIPLY', reveal, 0.35))
    if engr is not None:
        hgt = b.math('SUBTRACT', hgt, b.math('MULTIPLY', engr, 0.55))
    bump = b.node('ShaderNodeBump', Strength=0.35, Distance=0.0006, Height=hgt)
    b.set(bump.inputs['Normal'], bev.outputs['Normal'])

    b.set(bsdf.inputs['Base Color'], col)
    b.set(bsdf.inputs['Roughness'], b.math('MAXIMUM', b.math('MINIMUM', rr, 0.95), 0.06))
    b.set(bsdf.inputs['Metallic'], mm)
    b.set(bsdf.inputs['Normal'], bump.outputs['Normal'])
    return mat


def standard_materials(neon_rgb, heat=None):
    """Família de materiais das armas (defina PAINT antes: grafites/sprays entram em 'body', 'poly' e 'tank')."""
    alu = (0.60, 0.61, 0.64)
    m = {}
    # Preto fosco (referência do dono): cerakote quase preto, sem brilho de plástico
    m['coat'] = surface_mat('AnodizedGraphite', (0.072, 0.072, 0.080), rough=0.36, metal=0.0, sub=alu,
                            sub_rough=0.30, wear=1.0, micro='paint', micro_amt=0.20, groups=('body', 'all'))
    m['coat_plain'] = surface_mat('AnodizedPlain', (0.078, 0.078, 0.086), rough=0.34, metal=0.0, sub=alu,
                                  sub_rough=0.30, wear=0.8, micro='paint', micro_amt=0.20, groups=('plain', 'all'))
    m['poly'] = surface_mat('Polymer', (0.060, 0.060, 0.066), rough=0.48, metal=0.0, sub=(0.13, 0.13, 0.14),
                            sub_rough=0.5, sub_metal=0.0, wear=0.55, micro='stipple', micro_amt=0.55,
                            scratches=0.35, groups=('poly', 'all'), brushed_sub=False)
    m['rubber'] = surface_mat('Rubber', (0.016, 0.016, 0.018), rough=0.86, metal=0.0, sub=(0.05, 0.05, 0.055),
                              sub_rough=0.8, sub_metal=0.0, wear=0.25, micro='rubber', micro_amt=0.5,
                              scratches=0.1, brushed_sub=False, cc0_set=None)
    m['steel'] = surface_mat('NitrideSteel', (0.16, 0.162, 0.17), rough=0.32, metal=1.0, sub=(0.74, 0.74, 0.76),
                             sub_rough=0.2, wear=0.7, micro='brushed', micro_amt=0.3)
    m['bright'] = surface_mat('BrightSteel', (0.52, 0.53, 0.55), rough=0.24, metal=1.0, sub=(0.80, 0.80, 0.82),
                              sub_rough=0.16, wear=0.4, micro='brushed', micro_amt=0.3)
    m['burnt'] = surface_mat('BurntSteel', (0.20, 0.20, 0.21), rough=0.34, metal=1.0, sub=(0.70, 0.70, 0.72),
                             sub_rough=0.22, wear=0.6, micro='brushed', micro_amt=0.3, heat=heat)
    m['brass'] = surface_mat('Brass', (0.62, 0.44, 0.16), rough=0.30, metal=1.0, sub=(0.88, 0.70, 0.36),
                             sub_rough=0.18, wear=0.5, micro='brushed', micro_amt=0.25)
    m['alu'] = surface_mat('BrushedAluminum', (0.50, 0.51, 0.53), rough=0.30, metal=1.0, sub=(0.78, 0.78, 0.80),
                           sub_rough=0.18, wear=0.5, micro='brushed', micro_amt=0.35, groups=('tank', 'all'))
    m['bore'] = surface_mat('Bore', (0.010, 0.010, 0.011), rough=0.85, metal=0.3, wear=0.0, scratches=0.0,
                            micro='cast', micro_amt=0.1, grime=0.0, cc0_set=None)
    m['glass'] = glass_mat()
    m['neon'] = neon_mat(neon_rgb, 2.0)
    return m


NEON_TINTAS = {
    'magenta': (1.00, 0.12, 0.62), 'ciano': (0.05, 0.86, 1.00), 'acido': (0.62, 1.00, 0.06),
    'amarelo': (1.00, 0.84, 0.06), 'laranja': (1.00, 0.45, 0.04), 'violeta': (0.62, 0.30, 1.00),
}


def splat_image(name, tinta, seed, size=512, drips=3):
    """Respingo de tinta limpo: mancha central, gotas ao redor e escorridos para baixo (bordas nítidas)."""
    rng = np.random.default_rng(seed)
    ss = 3
    S = size * ss
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S   # 0..1, linha 0 = topo
    m = np.zeros((S, S), bool)

    def disk(cx, cy, r):
        return (xx - cx) ** 2 + (yy - cy) ** 2 < r * r

    cx, cy = 0.5 + rng.uniform(-0.04, 0.04), 0.40 + rng.uniform(-0.04, 0.04)
    ang = np.arctan2(yy - cy, xx - cx)
    rad = 0.17 + 0.035 * np.sin(ang * 5 + rng.uniform(0, 6)) + 0.02 * np.sin(ang * 11 + rng.uniform(0, 6))
    m |= np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) < rad
    for _ in range(rng.integers(14, 24)):
        a = rng.uniform(0, 2 * np.pi)
        d = rng.uniform(0.20, 0.40)
        r = max(0.006, 0.05 * (0.42 - d) / 0.22 * rng.uniform(0.3, 1.0))
        m |= disk(cx + np.cos(a) * d, cy + np.sin(a) * d * 0.9, r)
    for _ in range(drips):
        dx = cx + rng.uniform(-0.12, 0.12)
        w = rng.uniform(0.012, 0.024)
        y1 = cy + rng.uniform(0.22, 0.46)
        m |= (np.abs(xx - dx) < w) & (yy > cy) & (yy < y1)
        m |= disk(dx, y1, w * 1.35)
    a = m.reshape(size, ss, size, ss).mean(axis=(1, 3))
    rgb = NEON_TINTAS[tinta] if isinstance(tinta, str) else tinta
    img = np.zeros((size, size, 4), np.float32)
    for k in range(3):
        img[..., k] = rgb[k]
    img[..., 3] = a
    return np_image(name, img[::-1].copy())


def splat(tinta, seed, c, size, side='L', x=(-0.060, -0.010), rot=0.0, group='all'):
    return dict(img=splat_image(f'Splat_{tinta}_{seed}', tinta, seed), side=side, c=c, size=(size, size), rot=rot,
                x=x, kind='sticker', group=group)


def graf(name, c, size, side='L', x=(-0.060, -0.010), rot=0.0, kind='spray', group='all', **kw):
    """Peça de grafite do Artista pintada por cima (spray) ou colada (sticker)."""
    d = dict(img=art(name), side=side, c=c, size=(size, size), rot=rot, x=x, kind=kind, group=group)
    d.update(kw)
    return d


def np_image(name, rgba):
    """Imagem do Blender a partir de um array (altura, largura, 4) em 0..1 (linha 0 = embaixo)."""
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.pixels.foreach_set(np.ascontiguousarray(rgba, dtype=np.float32).ravel())
    img.pack()
    return img


def gauge_image(size=512, accent=(1.0, 0.25, 0.85)):
    """Mostrador de manômetro desenhado (fundo creme, marcas, faixa vermelha, ponteiro)."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    c = (size - 1) / 2.0
    dx, dy = (xx - c) / c, (yy - c) / c
    r = np.sqrt(dx * dx + dy * dy)
    ang = np.arctan2(dy, dx)
    img = np.zeros((size, size, 4), np.float32)
    face = r < 0.97
    img[face] = (0.86, 0.84, 0.78, 1.0)
    # arco de escala de 225° a -45° (sentido horário), marcas a cada 15°
    a_deg = (np.degrees(ang) + 360.0) % 360.0
    in_scale = (a_deg <= 225.0) | (a_deg >= 315.0)
    rel = ((225.0 - a_deg) % 360.0)
    tick = (np.abs((rel + 7.5) % 15.0 - 7.5) < 1.1) & (r > 0.72) & (r < 0.88) & in_scale
    tick_big = (np.abs((rel + 22.5) % 45.0 - 22.5) < 1.6) & (r > 0.62) & (r < 0.88) & in_scale
    red = (rel > 200.0) & (rel <= 270.0) & (r > 0.80) & (r < 0.88)
    img[tick | tick_big] = (0.05, 0.05, 0.06, 1.0)
    img[red] = (0.85, 0.08, 0.06, 1.0)
    acc = (rel > 150.0) & (rel <= 200.0) & (r > 0.80) & (r < 0.88)
    img[acc] = (accent[0], accent[1], accent[2], 1.0)
    # ponteiro apontando para 70% da escala
    pa = math.radians(225.0 - 0.70 * 270.0)
    px, py = math.cos(pa), math.sin(pa)
    t = dx * px + dy * py
    d = np.abs(dx * py - dy * px)
    needle = (t > -0.12) & (t < 0.78) & (d < 0.035 * (1.0 - np.clip(t, 0, 1) * 0.7))
    img[needle] = (0.9, 0.1, 0.08, 1.0)
    img[r < 0.09] = (0.12, 0.12, 0.13, 1.0)
    img[(r >= 0.97)] = (0, 0, 0, 0)
    return np_image('GaugeDial', img)


# ----------------------------------------------------------------------------
# Letreiros próprios (fonte matricial 5x7 desenhada aqui, sem fonte de terceiros):
# marcações gravadas a laser no metal e o mostrador holográfico.
# ----------------------------------------------------------------------------
_F = {
    'A': '01110 10001 10001 11111 10001 10001 10001', 'B': '11110 10001 10001 11110 10001 10001 11110',
    'C': '01110 10001 10000 10000 10000 10001 01110', 'D': '11110 10001 10001 10001 10001 10001 11110',
    'E': '11111 10000 10000 11110 10000 10000 11111', 'F': '11111 10000 10000 11110 10000 10000 10000',
    'G': '01110 10001 10000 10111 10001 10001 01111', 'H': '10001 10001 10001 11111 10001 10001 10001',
    'I': '01110 00100 00100 00100 00100 00100 01110', 'J': '00111 00010 00010 00010 00010 10010 01100',
    'K': '10001 10010 10100 11000 10100 10010 10001', 'L': '10000 10000 10000 10000 10000 10000 11111',
    'M': '10001 11011 10101 10101 10001 10001 10001', 'N': '10001 10001 11001 10101 10011 10001 10001',
    'O': '01110 10001 10001 10001 10001 10001 01110', 'P': '11110 10001 10001 11110 10000 10000 10000',
    'Q': '01110 10001 10001 10001 10101 10010 01101', 'R': '11110 10001 10001 11110 10100 10010 10001',
    'S': '01111 10000 10000 01110 00001 00001 11110', 'T': '11111 00100 00100 00100 00100 00100 00100',
    'U': '10001 10001 10001 10001 10001 10001 01110', 'V': '10001 10001 10001 10001 10001 01010 00100',
    'W': '10001 10001 10001 10101 10101 10101 01010', 'X': '10001 10001 01010 00100 01010 10001 10001',
    'Y': '10001 10001 01010 00100 00100 00100 00100', 'Z': '11111 00001 00010 00100 01000 10000 11111',
    '0': '01110 10001 10011 10101 11001 10001 01110', '1': '00100 01100 00100 00100 00100 00100 01110',
    '2': '01110 10001 00001 00010 00100 01000 11111', '3': '11111 00010 00100 00010 00001 10001 01110',
    '4': '00010 00110 01010 10010 11111 00010 00010', '5': '11111 10000 11110 00001 00001 10001 01110',
    '6': '00110 01000 10000 11110 10001 10001 01110', '7': '11111 00001 00010 00100 01000 01000 01000',
    '8': '01110 10001 10001 01110 10001 10001 01110', '9': '01110 10001 10001 01111 00001 00010 01100',
    '-': '00000 00000 00000 11111 00000 00000 00000', '.': '00000 00000 00000 00000 00000 01100 01100',
    '/': '00001 00001 00010 00100 01000 10000 10000', ':': '00000 01100 01100 00000 01100 01100 00000',
    '+': '00000 00100 00100 11111 00100 00100 00000', ' ': '00000 00000 00000 00000 00000 00000 00000',
    '>': '01000 00100 00010 00001 00010 00100 01000', '<': '00010 00100 01000 10000 01000 00100 00010',
    '!': '00100 00100 00100 00100 00100 00000 00100', '#': '01010 01010 11111 01010 11111 01010 01010',
}


def _blit_text(canvas, text, x, y, px):
    """Escreve texto (maiúsculas) com pontos de px pixels; (x, y) = canto superior esquerdo."""
    for ch in text.upper():
        g = _F.get(ch, _F[' '])
        for r, row in enumerate(g.split()):
            for c, bit in enumerate(row):
                if bit == '1':
                    canvas[y + r * px:y + (r + 1) * px, x + c * px:x + (c + 1) * px] = 1.0
        x += 6 * px
    return x


def text_width(text, px):
    return len(text) * 6 * px - px


def _ss_to_image(name, mask, rgb, ss):
    """Reduz a máscara (supersample ss) e gera a imagem RGBA com alfa suave."""
    h, w = mask.shape
    m = mask.reshape(h // ss, ss, w // ss, ss).mean(axis=(1, 3))
    img = np.zeros((h // ss, w // ss, 4), np.float32)
    img[..., 0], img[..., 1], img[..., 2] = rgb
    img[..., 3] = m
    return np_image(name, img[::-1].copy())


def marking_image(name, w, h, items, ss=4):
    """Marcações gravadas: items = ('t', texto, x, y, px) | ('r', x0, y0, x1, y1) (linha/retângulo cheio)
    | ('b', x0, y0, x1, y1, esp) (moldura). Coordenadas em pixels da imagem final (origem em cima)."""
    cv = np.zeros((h * ss, w * ss), np.float32)
    for it in items:
        if it[0] == 't':
            _, t, x, y, px = it
            _blit_text(cv, t, int(x * ss), int(y * ss), max(1, int(px * ss)))
        elif it[0] == 'r':
            _, x0, y0, x1, y1 = it
            cv[int(y0 * ss):int(y1 * ss), int(x0 * ss):int(x1 * ss)] = 1.0
        elif it[0] == 'b':
            _, x0, y0, x1, y1, e = it
            x0, y0, x1, y1, e = (int(v * ss) for v in (x0, y0, x1, y1, e))
            cv[y0:y1, x0:x0 + e] = 1.0
            cv[y0:y1, x1 - e:x1] = 1.0
            cv[y0:y0 + e, x0:x1] = 1.0
            cv[y1 - e:y1, x0:x1] = 1.0
    return _ss_to_image(name, cv, (1.0, 1.0, 1.0), ss)


def holo_image(name, label, segs, lit, rgb, w=256, h=160, ss=3):
    """Tela do mostrador holográfico: rótulo, barra segmentada de carga, retícula e cantos da moldura.
    Cores contidas (nada perto do branco) para o neon não estourar."""
    W, H = w * ss, h * ss
    lum = np.zeros((H, W), np.float32)   # intensidade 0..1 do brilho
    s = ss
    # cantos da moldura
    for (x0, y0, dx, dy) in ((5, 5, 1, 1), (w - 5, 5, -1, 1), (5, h - 5, 1, -1), (w - 5, h - 5, -1, -1)):
        xa, xb = sorted((x0, x0 + dx * 22))
        ya, yb = sorted((y0, y0 + dy * 22))
        ta, tb = sorted((y0, y0 + dy * 3))
        la, lb = sorted((x0, x0 + dx * 3))
        lum[ta * s:tb * s, xa * s:xb * s] = 0.85
        lum[ya * s:yb * s, la * s:lb * s] = 0.85
    # rótulo
    cv = np.zeros((H, W), np.float32)
    _blit_text(cv, label, 16 * s, 16 * s, 3 * s)
    lum = np.maximum(lum, cv * 0.9)
    # barra segmentada
    bx0, bx1, by0, by1 = 16, w - 16, 62, 112
    gap = 5
    sw = (bx1 - bx0 - gap * (segs - 1)) / segs
    for i in range(segs):
        xa = int((bx0 + i * (sw + gap)) * s)
        xb = int((bx0 + i * (sw + gap) + sw) * s)
        if i < lit:
            lum[by0 * s:by1 * s, xa:xb] = 0.95
        else:
            lum[by0 * s:by1 * s, xa:xb] = 0.16
            lum[(by0 + 3) * s:(by1 - 3) * s, xa + 3 * s:xb - 3 * s] = 0.05
    # retícula pequena à direita do rótulo
    cx, cy, r = w - 34, 32, 12
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32) / s
    d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    ring = (np.abs(d - r) < 1.6)
    cross = ((np.abs(xx - cx) < 1.2) & (np.abs(yy - cy) > 4) & (np.abs(yy - cy) < r + 4)) | \
            ((np.abs(yy - cy) < 1.2) & (np.abs(xx - cx) > 4) & (np.abs(xx - cx) < r + 4))
    lum[ring | cross] = 0.9
    # régua fina embaixo
    for i in range(0, 41):
        x = int((16 + i * (w - 32) / 40.0) * s)
        tall = 10 if i % 10 == 0 else (6 if i % 5 == 0 else 3)
        lum[(h - 16 - tall) * s:(h - 16) * s, x:x + 2 * s] = 0.55
    lum = lum.reshape(h, s, w, s).mean(axis=(1, 3))
    # linhas de varredura bem sutis
    lum *= np.where((np.arange(h) % 3) == 0, 0.78, 1.0)[:, None]
    img = np.zeros((h, w, 4), np.float32)
    for k in range(3):
        img[..., k] = 0.012 + lum * rgb[k]
    img[..., 3] = 1.0
    return np_image(name, img[::-1].copy())


class Plate:
    """Ajuda a desenhar uma plaqueta de gravação do lado esquerdo (side 'L') em coordenadas da arma:
    c=(y, z) centro, size=(w, h) em metros, ppm = pixels por metro. Na vista de -X a imagem tem o
    cano (+Y) à esquerda."""

    def __init__(self, c, size, ppm=16000):
        self.c, self.size = c, size
        self.ppm = ppm
        self.W, self.H = int(size[0] * ppm), int(size[1] * ppm)
        self.items = []

    def px(self, y, z):
        return ((self.c[0] + self.size[0] / 2 - y) * self.ppm, (self.c[1] + self.size[1] / 2 - z) * self.ppm)

    def text(self, t, y, z, h, anchor='c'):
        """Texto com altura h (m) centrado (anchor 'c'), ou começando ('l') no ponto (y, z)."""
        px = max(1.0, h * self.ppm / 7.0)
        x, yy = self.px(y, z)
        tw = text_width(t, px)
        if anchor == 'c':
            x -= tw / 2
        self.items.append(('t', t, x, yy - 3.5 * px, px))

    def line(self, y0, z0, y1, z1, e=0.00045):
        xa, ya = self.px(y0, z0)
        xb, yb = self.px(y1, z1)
        hw = e * self.ppm / 2
        self.items.append(('r', min(xa, xb) - hw, min(ya, yb) - hw, max(xa, xb) + hw, max(ya, yb) + hw))

    def frame(self, y0, z0, y1, z1, e=0.00045):
        xa, ya = self.px(y0, z0)
        xb, yb = self.px(y1, z1)
        self.items.append(('b', min(xa, xb), min(ya, yb), max(xa, xb), max(ya, yb), e * self.ppm))

    def decal(self, name, x=(-0.040, -0.016), group='body', opacity=0.8, tint=(0.30, 0.30, 0.32)):
        img = marking_image(name, self.W, self.H, self.items)
        return dict(img=img, side='L', c=self.c, size=self.size, x=x, kind='engrave', group=group,
                    opacity=opacity, tint=tint)


def holo_mat(name, img, strength=1.0):
    """Material da tela (fica no .glb: o jogo mantém materiais sem 'Neon'/'Glass' no nome)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bs = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = _to_webp(img)
    bs.inputs['Base Color'].default_value = (0.006, 0.008, 0.010, 1)
    bs.inputs['Roughness'].default_value = 0.30
    bs.inputs['Metallic'].default_value = 0.0
    nt.links.new(tex.outputs['Color'], bs.inputs['Emission Color'])
    bs.inputs['Emission Strength'].default_value = strength
    return mat


def holo_display(prefix, center, size, normal, m, screen_mat):
    """Mostrador holográfico pequeno: caixa chanfrada de alumínio anodizado + tela inclinada para o jogador.
    normal: direção para onde a tela olha (no espaço da arma). Retorna (peças da caixa, objeto da tela)."""
    w, h = size
    n = Vector(normal).normalized()
    # base ortonormal da tela: u = direita da imagem, v = cima da imagem
    up = Vector((0, 0, 1))
    u = up.cross(n).normalized() if abs(n.z) < 0.98 else Vector((1, 0, 0))
    v = n.cross(u).normalized()
    c = Vector(center)
    d = 0.0050
    rot = np.array([[u.x, v.x, n.x], [u.y, v.y, n.y], [u.z, v.z, n.z]])

    def frame_pts(ww, hh, r):
        return fillet([(-ww, -hh), (ww, -hh), (ww, hh), (-ww, hh)], r, 4)

    bm = bmesh.new()
    outer = frame_pts(w / 2 + 0.0022, h / 2 + 0.0022, 0.0018)
    back = [bm.verts.new(c + Vector(rot @ np.array([x, y, -d]))) for x, y in outer]
    front = [bm.verts.new(c + Vector(rot @ np.array([x, y, 0.0]))) for x, y in outer]
    bm.faces.new(back[::-1])
    k = len(outer)
    for i in range(k):
        bm.faces.new((back[i], back[(i + 1) % k], front[(i + 1) % k], front[i]))
    # moldura (anel) na frente e degrau até a tela
    inner = frame_pts(w / 2, h / 2, 0.0008)
    lip = [bm.verts.new(c + Vector(rot @ np.array([x, y, 0.0]))) for x, y in inner]
    sunk = [bm.verts.new(c + Vector(rot @ np.array([x, y, -0.0008]))) for x, y in inner]
    for i in range(k):
        bm.faces.new((front[i], front[(i + 1) % k], lip[(i + 1) % k], lip[i]))
        bm.faces.new((lip[i], lip[(i + 1) % k], sunk[(i + 1) % k], sunk[i]))
    bm.faces.new(sunk)
    housing = _new_obj(f'{prefix}HoloHousing', bm, m['coat_plain'])
    finish(housing, 0.0004, 1, angle=30)
    # tela: quadrado com UV 0..1, um tiquinho à frente do fundo do rebaixo
    me = bpy.data.meshes.new(f'{prefix}HoloScreen')
    sw, sh = w / 2 - 0.0004, h / 2 - 0.0004
    corners = [(-sw, -sh), (sw, -sh), (sw, sh), (-sw, sh)]
    verts = [tuple(c + Vector(rot @ np.array([x, y, -0.0006]))) for x, y in corners]
    me.from_pydata(verts, [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(name='UVMap')
    for li, (uu, vv) in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[li].uv = (uu, vv)
    scr = bpy.data.objects.new(f'{prefix}HoloScreen', me)
    bpy.context.collection.objects.link(scr)
    scr.data.materials.append(screen_mat)
    return housing, scr


def screw(name, x, y, z, side, m, r=0.0032):
    """Parafuso Allen com sextavado vazado de verdade, saindo da face lateral (side=-1 esquerda, +1 direita)."""
    h = 0.0016
    cx = x + side * h / 2
    head = lathe(name, [(r, -h / 2), (r, h / 2 - 0.0005), (r - 0.0006, h / 2)] if side > 0 else
                 [(r - 0.0006, -h / 2), (r, -h / 2 + 0.0005), (r, h / 2)], 20, (cx, y, z), m['bright'], axis='X')
    hexc = cyl(name + 'Hex', r * 0.48, 0.004, (x + side * h, y, z), None, axis='X', segs=6)
    cut(head, hexc)
    return finish(head, 0.0003, 1)


def pic_rail(name, y0, y1, zb, mat):
    """Trilho Picatinny com rasgos de verdade (passo de 10 mm) apoiado em zb."""
    prof = [(-0.0080, 0.0), (0.0080, 0.0), (0.0080, 0.0025), (0.0106, 0.0048), (0.0106, 0.0073),
            (0.0094, 0.0090), (-0.0094, 0.0090), (-0.0106, 0.0073), (-0.0106, 0.0048), (-0.0080, 0.0025)]
    rail = prism_y(name, [(x, z + zb) for x, z in prof], y0, y1, mat)
    slots = []
    y = y0 + 0.008
    while y < y1 - 0.006:
        slots.append(box(f'{name}s{y:.3f}', (0.030, 0.0052, 0.006), (0.0, y, zb + 0.0102), None))
        y += 0.010
    cut(rail, slots)
    return finish(rail, 0.0005, 1)


GRIP_PTS = [(-0.062, -0.024), (-0.106, -0.024), (-0.116, -0.048), (-0.125, -0.078), (-0.133, -0.112), (-0.140, -0.144),
            (-0.096, -0.150), (-0.089, -0.126), (-0.083, -0.114), (-0.085, -0.098), (-0.077, -0.084), (-0.079, -0.068), (-0.070, -0.050)]
GRIP_R = [0.0, 0.004, 0.010, 0.012, 0.010, 0.006, 0.006, 0.010, 0.004, 0.006, 0.004, 0.006, 0.008]


def grip_group(m, dy=0.0, dz=0.0, guard_front=(0.018, -0.034)):
    """Empunhadura de polímero (mesma pegada da mão direita), gatilho e guarda-mato."""
    out = []
    pts = [(y + dy, z + dz) for y, z in GRIP_PTS]
    out.append(finish(prism_x('PistolGrip', fillet(pts, GRIP_R, 4), -0.0165, 0.0165, m['poly']), 0.0030, 3))
    tp = [(-0.032, -0.027), (-0.026, -0.027), (-0.031, -0.042), (-0.030, -0.056), (-0.036, -0.058), (-0.039, -0.043)]
    out.append(finish(prism_x('Trigger', fillet([(y + dy, z + dz) for y, z in tp], [0.0, 0.0, 0.004, 0.002, 0.002, 0.006]),
                              -0.0028, 0.0028, m['bright']), 0.0004, 1))
    gp = [(-0.066, -0.028), (-0.060, -0.064), (-0.030, -0.070), (0.004, -0.064), guard_front]
    out.append(tube('TriggerGuard', [(0.0, y + dy, z + dz) for y, z in gp], 0.0034, m['coat'], res=16, bev_res=3))
    return out


def neon_mat(rgb=(0.0, 0.9, 1.0), strength=3.0):
    """Peças de neon (o jogo troca este material pelo neon da arma; o nome precisa conter 'Neon')."""
    m = bpy.data.materials.new('NeonCharge')
    m.use_nodes = True
    bs = m.node_tree.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (0.03, 0.05, 0.06, 1)
    bs.inputs['Emission Color'].default_value = (rgb[0], rgb[1], rgb[2], 1)
    bs.inputs['Emission Strength'].default_value = strength
    bs.inputs['Roughness'].default_value = 0.2
    return m


def glass_mat():
    """Vidro (o jogo troca por vidro translúcido; o nome precisa conter 'Glass')."""
    m = bpy.data.materials.new('OpticGlass')
    m.use_nodes = True
    bs = m.node_tree.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (0.10, 0.30, 0.42, 1)
    bs.inputs['Roughness'].default_value = 0.04
    bs.inputs['Alpha'].default_value = 0.25
    bs.inputs['Transmission Weight'].default_value = 0.6
    return m


# ============================================================================
# BAKE PBR 2K (BaseColor + Normal + ORM)
# ============================================================================
def _cycles(samples):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'OPTIX'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        sc.cycles.device = 'GPU'
    except Exception:
        sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.use_denoising = False
    sc.render.bake.margin = 8
    sc.render.bake.margin_type = 'EXTEND'
    sc.view_settings.view_transform = 'Standard'
    if sc.world is None:
        sc.world = bpy.data.worlds.new('BakeWorld')
    sc.world.light_settings.distance = 0.03


def unwrap(ob, margin=0.0025):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60.0), island_margin=margin, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(rotate=True, margin=margin)
    bpy.ops.object.mode_set(mode='OBJECT')


def _bake_emit(ob, img, socket, samples):
    saved = []
    for slot in ob.material_slots:
        nt = slot.material.node_tree
        outn = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        em = nt.nodes.new('ShaderNodeEmission')
        inp = bs.inputs[socket]
        if inp.is_linked:
            nt.links.new(inp.links[0].from_socket, em.inputs['Color'])
        else:
            v = inp.default_value
            em.inputs['Color'].default_value = (v, v, v, 1.0) if isinstance(v, float) else tuple(v)
        nt.links.new(em.outputs[0], outn.inputs['Surface'])
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        nt.nodes.active = tex
        saved.append((nt, outn, bs, em, tex))
    _cycles(samples)
    bpy.ops.object.bake(type='EMIT')
    for (nt, outn, bs, em, tex) in saved:
        nt.links.new(bs.outputs[0], outn.inputs['Surface'])
        nt.nodes.remove(em)
        nt.nodes.remove(tex)


def _bake_type(ob, img, kind, samples):
    added = []
    for slot in ob.material_slots:
        nt = slot.material.node_tree
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        nt.nodes.active = tex
        added.append((nt, tex))
    _cycles(samples)
    if kind == 'NORMAL':
        bpy.context.scene.render.bake.normal_space = 'TANGENT'
    bpy.ops.object.bake(type=kind)
    for nt, tex in added:
        nt.nodes.remove(tex)


def _px(img):
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape((img.size[1], img.size[0], 4))


WEBP_QUALITY = 88


def _to_webp(img):
    """Grava a textura assada em WebP e recarrega empacotada: o .glb leva esses bytes como estão."""
    import tempfile
    d = tempfile.mkdtemp(prefix='luznegra_')
    path = os.path.join(d, img.name + '.webp')
    cs = img.colorspace_settings.name
    img.filepath_raw = path
    img.file_format = 'WEBP'
    img.save(filepath=path, quality=WEBP_QUALITY)
    name = img.name
    bpy.data.images.remove(img)
    new = bpy.data.images.load(path)
    new.name = name
    new.colorspace_settings.name = cs
    new.pack()
    return new


def bake_pbr(ob, prefix, size=2048, color_samples=24):
    """Assa a arma em BaseColor + Normal + ORM (AO, Roughness, Metallic) e troca o material."""
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    img_c = bpy.data.images.new(f'{prefix}BaseColor', size, size, alpha=False)
    print(f'[bake] {prefix} cor {size}', flush=True)
    _bake_emit(ob, img_c, 'Base Color', color_samples)
    img_n = bpy.data.images.new(f'{prefix}Normal', size, size, alpha=False)
    img_n.colorspace_settings.name = 'Non-Color'
    print(f'[bake] {prefix} normal', flush=True)
    _bake_type(ob, img_n, 'NORMAL', 16)
    img_ao = bpy.data.images.new(f'{prefix}AO', size, size, alpha=False)
    img_ao.colorspace_settings.name = 'Non-Color'
    print(f'[bake] {prefix} AO', flush=True)
    _bake_type(ob, img_ao, 'AO', 64)
    img_r = bpy.data.images.new(f'{prefix}R', size, size, alpha=False)
    img_r.colorspace_settings.name = 'Non-Color'
    img_m = bpy.data.images.new(f'{prefix}M', size, size, alpha=False)
    img_m.colorspace_settings.name = 'Non-Color'
    print(f'[bake] {prefix} rugosidade/metal', flush=True)
    _bake_emit(ob, img_r, 'Roughness', 8)
    _bake_emit(ob, img_m, 'Metallic', 8)
    orm = np.ones((size, size, 4), dtype=np.float32)
    orm[:, :, 0] = np.clip(0.35 + 0.65 * _px(img_ao)[:, :, 0], 0.0, 1.0)
    orm[:, :, 1] = np.clip(_px(img_r)[:, :, 0], 0.06, 0.96)
    orm[:, :, 2] = np.clip(_px(img_m)[:, :, 0], 0.0, 1.0)
    img_orm = bpy.data.images.new(f'{prefix}ORM', size, size, alpha=False)
    img_orm.colorspace_settings.name = 'Non-Color'
    img_orm.pixels.foreach_set(orm.ravel())
    for im in (img_ao, img_r, img_m):
        bpy.data.images.remove(im)
    img_c, img_n, img_orm = (_to_webp(im) for im in (img_c, img_n, img_orm))

    fm = bpy.data.materials.new(f'{prefix}ModernPBR')
    fm.use_nodes = True
    nt = fm.node_tree
    bs = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexImage')
    tc.image = img_c
    nt.links.new(tc.outputs['Color'], bs.inputs['Base Color'])
    to = nt.nodes.new('ShaderNodeTexImage')
    to.image = img_orm
    sp = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(to.outputs['Color'], sp.inputs['Color'])
    nt.links.new(sp.outputs['Green'], bs.inputs['Roughness'])
    nt.links.new(sp.outputs['Blue'], bs.inputs['Metallic'])
    grp = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.get('glTF Settings')
    if grp is None:
        grp = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        grp.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gn = nt.nodes.new('ShaderNodeGroup')
    gn.node_tree = grp
    nt.links.new(sp.outputs['Red'], gn.inputs['Occlusion'])
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = img_n
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
    ob.data.materials.clear()
    ob.data.materials.append(fm)
    return fm


def studio_render(objs, out, view='q34', res=(1600, 900), samples=96, lens=70.0, dist=2.0):
    """Render limpo de estúdio escuro com luzes neon (ciano/magenta) para conferir a arma."""
    sc = bpy.context.scene
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, w))
            mx = Vector(map(max, mx, w))
    ctr = (mn + mx) / 2
    size = (mx - mn).length
    _cycles(samples)
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    w = bpy.data.worlds.new('Studio')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.012, 0.010, 0.020, 1)
    added = []

    def area(nm, loc, col, power, size_l=0.4):
        lt = bpy.data.lights.new(nm, 'AREA')
        lt.color = col
        lt.energy = power
        lt.size = size_l
        ob = bpy.data.objects.new(nm, lt)
        sc.collection.objects.link(ob)
        ob.location = ctr + Vector(loc)
        ob.rotation_euler = (ctr - ob.location).to_track_quat('-Z', 'Y').to_euler()
        added.append(ob)

    area('Key', (-0.6, -0.3, 0.7), (1.0, 0.95, 0.9), 22)
    area('Cyan', (-0.5, 0.6, -0.1), (0.1, 0.85, 1.0), 20)
    area('Mag', (0.4, -0.6, 0.3), (1.0, 0.15, 0.7), 18)
    area('Rim', (0.3, 0.2, 0.6), (0.6, 0.5, 1.0), 15)
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = lens
    dirs = {
        'side': Vector((-1, 0, 0.08)), 'q34': Vector((-1, 0.55, 0.35)), 'top': Vector((-0.3, 0.1, 1)),
        'q34b': Vector((-1, -0.7, 0.3)), 'right': Vector((1, 0.2, 0.15)), 'fps': Vector((-0.55, -1.0, 0.55)),
    }
    dv = dirs.get(view, dirs['q34']).normalized()
    cam.location = ctr + dv * size * dist
    cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
    me = bpy.data.meshes.new('Floor')
    bm = bmesh.new()
    s = 3.0
    z0 = mn.z - 0.02
    bm.faces.new([bm.verts.new((ctr.x + a, ctr.y + b2, z0)) for a, b2 in ((-s, -s), (s, -s), (s, s), (-s, s))])
    bm.to_mesh(me)
    bm.free()
    fl = bpy.data.objects.new('Floor', me)
    sc.collection.objects.link(fl)
    fm = bpy.data.materials.new('FloorMat')
    fm.use_nodes = True
    fb = fm.node_tree.nodes['Principled BSDF']
    fb.inputs['Base Color'].default_value = (0.004, 0.004, 0.005, 1)
    fb.inputs['Roughness'].default_value = 0.3
    me.materials.append(fm)
    added += [cam, fl]
    sc.render.filepath = out
    bpy.ops.render.render(write_still=True)
    for o in added:
        bpy.data.objects.remove(o, do_unlink=True)
    print(f'[render] {out}', flush=True)


def run_weapon(prefix, glb_name, make_materials, build):
    """Fluxo comum: braços do .glb atual + arma nova assada em 2K + exportação.
    Argumentos depois de '--': --preview arquivo.png [vista] | --out arquivo.glb"""
    import sys
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    glb_path = os.path.join(OUT_DIR, glb_name)
    out = argv[argv.index('--out') + 1] if '--out' in argv else glb_path
    preview = argv[argv.index('--preview') + 1] if '--preview' in argv else None
    clear_scene()
    hands = [] if preview else import_hands(glb_path)
    m = make_materials()
    res = build(m)
    parts, glass, neon = res[:3]
    # extra: peças exportadas com o material próprio, sem assar (a tela do mostrador holográfico)
    extra = list(res[3]) if len(res) > 3 else []
    if preview:
        i = argv.index('--preview')
        view = argv[i + 2] if len(argv) > i + 2 and not argv[i + 2].startswith('--') else 'q34'
        studio_render(parts + glass + neon + extra, preview, view=view, samples=48)
        print('triangulos arma:', tri_count(parts + glass + neon + extra))
        return
    body = join(parts, f'{prefix}Body')
    objs = [body]
    if glass:
        objs.append(join(glass, f'{prefix}Glass'))
    if neon:
        objs.append(join(neon, f'{prefix}Neon'))
    objs += extra
    print('triangulos arma:', tri_count(objs), 'bracos:', tri_count(hands), flush=True)
    unwrap(body)
    bake_pbr(body, prefix, 2048)
    export_glb(objs + hands, out)


def export_glb(objs, path, quality=86):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        # AUTO: as imagens já são WebP (braços originais e mapas assados); nada é recomprimido.
        export_image_format='AUTO',
        export_image_quality=quality,
        export_meshopt_compression_enable=True,
        export_materials='EXPORT',
    )
    print(f'[glb] {path} {os.path.getsize(path) / 1e6:.2f} MB', flush=True)
