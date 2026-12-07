# Braços em primeira pessoa do LUZ NEGRA (Blender 5.3 sem janela).
#
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --python scripts/art/build_bracos.py
#
# Gera public/models/bracos.glb com dois braços com esqueleto (ombro, cotovelo, pulso e 3 ossos por dedo):
# manga de tecido técnico com afunilamento natural até o pulso, placa fina no antebraço com um fio de neon
# pequeno, luva de couro com punho e placa nos nós dos dedos. O código (src/world/bracos.js) encaixa a mão
# na arma e calcula o cotovelo (IK de 2 ossos), então os braços servem para as 4 armas.
#
# Pose de ligação (bind), em metros, eixo do Blender (Z para cima): ombro na origem, braço esticado para +Y
# (vira -Z no glTF, para a frente da tela), palma para baixo. Lado esquerdo: polegar em +X. O direito é o
# espelho em X.
#
# Texturas CC0 (Poly Haven, 2K): Bi Stretch (manga) e Fabric Leather 02 (luva), escurecidas para o neon
# (manga_cor.jpg, luva_cor.jpg e mapas de rugosidade empacotados, feitos por
# scripts/art/preparar_texturas_bracos.py; a pasta vem de LUZ_CC0_BRACOS). Ver docs/CREDITOS-ARTE.md.
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, '..', '..'))
OUT = os.path.join(REPO_ROOT, 'public', 'models', 'bracos.glb')
TEX_DIR = os.environ.get('LUZ_CC0_BRACOS', r'C:\Users\patri\OpenBot\Agents\agent-5bf9cc79-5205-4bf4-aad3-ebc3208a714e\cc0')

# --- Medidas do braço (m) -------------------------------------------------------------------------
ELBOW_Y = 0.29
WRIST_Y = 0.555
KNUCKLE_Y = 0.645
# Dedos: (nome, x da junta, y da junta, raio, comprimentos das 3 falanges)
FINGERS = [
    ('Indicador', 0.0285, 0.645, 0.0094, (0.043, 0.026, 0.022)),
    ('Medio', 0.0095, 0.649, 0.0097, (0.047, 0.029, 0.023)),
    ('Anelar', -0.0095, 0.645, 0.0091, (0.044, 0.027, 0.022)),
    ('Minimo', -0.0270, 0.636, 0.0080, (0.035, 0.021, 0.019)),
]
# Polegar: base (encaixe no metacarpo), direção e comprimentos.
THUMB_BASE = Vector((0.026, 0.572, -0.010))
THUMB_DIR = Vector((0.55, 0.78, -0.30)).normalized()
THUMB_LENS = (0.040, 0.030, 0.026)
THUMB_R = 0.0108


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


# --- Materiais --------------------------------------------------------------------------------------
def tex_node(nt, path, non_color=False):
    img = bpy.data.images.load(path, check_existing=True)
    img.colorspace_settings.name = 'Non-Color' if non_color else 'sRGB'
    n = nt.nodes.new('ShaderNodeTexImage')
    n.image = img
    return n


def pbr_material(name, cor, orm, nor, normal_strength=1.0, metallic=None, roughness=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    if cor:
        c = tex_node(nt, os.path.join(TEX_DIR, cor))
        nt.links.new(c.outputs['Color'], bsdf.inputs['Base Color'])
    if orm:
        o = tex_node(nt, os.path.join(TEX_DIR, orm), True)
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(o.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
        nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    if nor:
        n = tex_node(nt, os.path.join(TEX_DIR, nor), True)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = normal_strength
        nt.links.new(n.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    if metallic is not None:
        bsdf.inputs['Metallic'].default_value = metallic
    if roughness is not None:
        bsdf.inputs['Roughness'].default_value = roughness
    return m


def flat_material(name, rgb, metallic, roughness, emissive=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    if emissive:
        bsdf.inputs['Emission Color'].default_value = (*emissive, 1)
        bsdf.inputs['Emission Strength'].default_value = 1.0
    return m


# --- Malha por anéis (loft) -------------------------------------------------------------------------
class Builder:
    """Junta anéis em uma malha só, com UV em metros e grupos de pesos por osso."""

    def __init__(self, side):
        self.side = side  # +1 esquerdo, -1 direito (espelho em X)
        self.verts = []
        self.uvs_face = []
        self.faces = []
        self.mats = []
        self.weights = []  # por vértice: dict osso -> peso
        self.ao = []  # oclusão de ambiente assada por vértice (0 escuro .. 1 aberto)

    def v(self, p, w, ao=1.0):
        self.verts.append(Vector((p.x * self.side, p.y, p.z)))
        self.weights.append(w)
        self.ao.append(max(0.0, min(1.0, ao)))
        return len(self.verts) - 1

    def face(self, idx, uv, mat):
        if self.side < 0:
            idx = list(reversed(idx))
            uv = list(reversed(uv))
        self.faces.append(idx)
        self.uvs_face.append(uv)
        self.mats.append(mat)

    def loft(self, rings, mat, weight_fn, uv_around=1.0, uv_scale=6.0, cap_start=False, cap_end=False, ao_fn=None):
        """rings: lista de (centro, eixoU, eixoV, função raio(theta)->(ru, rv)), em ordem ao longo do membro."""
        n = len(rings[0][4]) if len(rings[0]) > 4 else 32
        seg = n
        idx = []
        vlen = 0.0
        vcoords = []
        prev = None
        for ri, (c, u, w, rfn, *_rest) in enumerate(rings):
            if prev is not None:
                vlen += (c - prev).length
            prev = c
            vcoords.append(vlen * uv_scale)
            row = []
            for i in range(seg):
                th = 2 * math.pi * i / seg
                ru, rv = rfn(th)
                p = c + u * (math.cos(th) * ru) + w * (math.sin(th) * rv)
                ao = ao_fn(th, ri / max(1, len(rings) - 1), c) if ao_fn else 1.0
                row.append(self.v(p, weight_fn(p, c), ao))
            idx.append(row)
        for r in range(len(idx) - 1):
            for i in range(seg):
                j = (i + 1) % seg
                a, b, cc, d = idx[r][i], idx[r][j], idx[r + 1][j], idx[r + 1][i]
                u0 = i / seg * uv_around
                u1 = (i + 1) / seg * uv_around
                self.face([a, b, cc, d], [(u0, vcoords[r]), (u1, vcoords[r]), (u1, vcoords[r + 1]), (u0, vcoords[r + 1])], mat)
        for flag, r, sgn in ((cap_start, 0, -1), (cap_end, len(idx) - 1, 1)):
            if not flag:
                continue
            c = rings[r][0]
            ci = self.v(c, weight_fn(c, c), 0.5)
            for i in range(seg):
                j = (i + 1) % seg
                tri = [idx[r][i], idx[r][j], ci] if sgn > 0 else [idx[r][j], idx[r][i], ci]
                self.face(tri, [(0, 0), (0.05, 0), (0.025, 0.05)], mat)

    def build(self, name, materials):
        me = bpy.data.meshes.new(name)
        bm = bmesh.new()
        bv = [bm.verts.new(p) for p in self.verts]
        bm.verts.ensure_lookup_table()
        uvl = bm.loops.layers.uv.new('UVMap')
        for f_idx, uv, mi in zip(self.faces, self.uvs_face, self.mats):
            try:
                f = bm.faces.new([bv[i] for i in f_idx])
            except ValueError:
                continue
            f.material_index = mi
            f.smooth = True
            for loop, t in zip(f.loops, uv):
                loop[uvl].uv = t
        bm.to_mesh(me)
        bm.free()
        col = me.color_attributes.new('AO', 'BYTE_COLOR', 'POINT')
        for i, a in enumerate(self.ao):
            col.data[i].color = (a, a, a, 1.0)
        me.color_attributes.active_color = col
        me.color_attributes.render_color_index = 0
        for m in materials:
            me.materials.append(m)
        obj = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(obj)
        groups = {}
        for vi, w in enumerate(self.weights):
            for bone, val in w.items():
                if val <= 1e-4:
                    continue
                g = groups.get(bone)
                if g is None:
                    g = obj.vertex_groups.new(name=bone)
                    groups[bone] = g
                g.add([vi], val, 'REPLACE')
        return obj


def ell(ru, rv, folds=0, famp=0.0, phase=0.0, flat_bottom=0.0):
    """Seção elíptica com dobras de tecido opcionais e leve achatamento embaixo."""
    def f(th):
        k = 1.0 + (famp * math.sin(folds * th + phase) if folds else 0.0)
        s = math.sin(th)
        kb = 1.0 - flat_bottom * max(0.0, -s) ** 2
        return ru * k, rv * k * kb
    return f


def norm_weights(w):
    s = sum(w.values())
    return {k: v / s for k, v in w.items() if v > 1e-4} if s > 0 else w


def body_weight(P):
    """Pesos do braço/antebraço/mão pela posição ao longo do membro (Y da pose de ligação)."""
    def wf(p, c):
        y = c.y
        e = smooth((y - (ELBOW_Y - 0.035)) / 0.07)
        h = smooth((y - (WRIST_Y - 0.018)) / 0.036)
        w = {P + 'Braco': 1 - e, P + 'Antebraco': e * (1 - h), P + 'Mao': h}
        return norm_weights(w)
    return wf


def build_arm(P, side, mats):
    M_MANGA, M_LUVA, M_PLACA, M_NEON, M_SOLA, M_COSTURA = range(6)
    b = Builder(side)
    up = Vector((0, 0, 1))
    xax = Vector((1, 0, 0))
    wf = body_weight(P)

    # Manga (ombro -> punho da manga), com afunilamento natural, dobras diagonais no cotovelo e acúmulo no punho.
    SLEEVE_END = 0.492

    def sleeve_r(y):
        if y <= ELBOW_Y:
            t = y / ELBOW_Y
            return lerp(0.067, 0.057, t), lerp(0.063, 0.054, t)
        t = (y - ELBOW_Y) / (SLEEVE_END - ELBOW_Y)
        # Antebraço: mais largo perto do cotovelo (músculos), afunila e achata até o punho.
        return lerp(0.057, 0.040, smooth(t) * 0.8 + t * 0.2), lerp(0.052, 0.033, t)

    def folds(y):
        fe = math.exp(-((y - ELBOW_Y) / 0.04) ** 2)
        fw = smooth((y - 0.43) / 0.06)

        def f(th):
            return 1.0 + fold_d(th) * fold_a(th)

        def fold_a(th):
            inner = 0.6 + 0.4 * max(0.0, math.sin(th))
            return (0.075 + 0.1 * fe + 0.08 * fw) * inner

        def fold_d(th):
            # Duas famílias de dobras em espiral (tecido torcido), mais fundas do lado de dentro do cotovelo.
            return 0.55 * math.sin(4 * th + y * 55.0) + 0.45 * math.sin(7 * th - y * 80.0 + 1.3)
        f.d = fold_d
        return f, fe

    rings = []
    n = 46
    for k in range(n + 1):
        y = SLEEVE_END * k / n
        ru, rv = sleeve_r(y)
        ff, fe = folds(y)
        c = Vector((0, y, 0)) + Vector((-0.6, 0, -0.8)).normalized() * 0.006 * fe

        def rf(th, ru=ru, rv=rv, ff=ff):
            k2 = ff(th)
            return ru * k2, rv * k2
        rings.append((c, xax, up, rf))
    ring_ys = [SLEEVE_END * k / n for k in range(n + 1)]

    def manga_ao(th, t, c):
        d = folds(c.y)[0].d(th)
        # Vale da dobra escurece; o fim da manga (sobre a luva) também.
        return 1.0 - 0.45 * max(0.0, -d) - 0.25 * smooth((c.y - (SLEEVE_END - 0.03)) / 0.03)
    b.loft(rings, M_MANGA, wf, uv_around=4.0, uv_scale=8.0, cap_start=True, ao_fn=manga_ao)

    # Punho elástico da manga (canelado).
    ru, rv = sleeve_r(SLEEVE_END)
    rings = []
    for k, (dy, dr) in enumerate(((-0.012, -0.001), (-0.006, 0.0015), (0.0, 0.002), (0.012, 0.001), (0.016, -0.002), (0.017, -0.007))):
        def rf(th, ru=ru + dr, rv=rv + dr):
            k2 = 1.0 + 0.012 * math.sin(28 * th)
            return ru * k2, rv * k2
        rings.append((Vector((0, SLEEVE_END + dy, 0)), xax, up, rf))
    b.loft(rings, M_SOLA, wf, uv_around=6.0, uv_scale=10.0, ao_fn=lambda th, t, c: 0.55 + 0.45 * math.sin(math.pi * t))

    # Luva: cano (punho) por baixo da manga, pulso, dorso e palma.
    rings = []
    prof = [
        (0.480, 0.033, 0.027),
        (0.505, 0.033, 0.026),
        (0.528, 0.031, 0.024),
        (0.546, 0.0285, 0.0212),  # pulso
        (0.560, 0.0305, 0.0205),
        (0.575, 0.035, 0.0195),
        (0.595, 0.039, 0.0175),
        (0.615, 0.041, 0.0160),
        (0.632, 0.042, 0.0150),
        (0.642, 0.0415, 0.0140),
        (0.650, 0.039, 0.0125),
    ]
    for y, ru, rv in prof:
        # Palma levemente côncava e mais grossa do lado do polegar.
        def rf(th, ru=ru, rv=rv, y=y):
            s = math.sin(th)
            cth = math.cos(th)
            rvv = rv * (1.0 + 0.12 * max(0.0, cth))
            if s < 0:
                rvv *= 1.0 - 0.18 * (1 - abs(cth)) * smooth((y - 0.575) / 0.03)
            return ru, rvv
        rings.append((Vector((0.002, y, 0.001)), xax, up, rf))

    def luva_ao(th, t, c):
        # Palma (embaixo) e o trecho dentro da manga mais escuros; nós dos dedos com sombra entre eles.
        palm = 0.82 if math.sin(th) < -0.3 else 1.0
        sleeve = 0.55 + 0.45 * smooth((c.y - 0.50) / 0.03)
        return palm * sleeve
    b.loft(rings, M_LUVA, wf, uv_around=3.0, uv_scale=8.0, cap_start=True, cap_end=True, ao_fn=luva_ao)

    # Tira de velcro do punho da luva.
    rings = [(Vector((0.002, y, 0.001)), xax, up, ell(r, r * 0.8)) for y, r in ((0.516, 0.0306), (0.5175, 0.0322), (0.530, 0.0318), (0.5315, 0.0302))]
    b.loft(rings, M_SOLA, wf, uv_around=2.0, uv_scale=5.0, ao_fn=lambda th, t, c: 0.7 + 0.3 * math.sin(math.pi * t))

    # Costuras da luva: três linhas no dorso (do pulso aos vãos dos dedos) e uma em volta do punho.
    def glove_top(y):
        for (y0, ru0, rv0), (y1, ru1, rv1) in zip(prof, prof[1:]):
            if y0 <= y <= y1:
                t = (y - y0) / (y1 - y0)
                return lerp(rv0, rv1, t)
        return prof[-1][2]
    for xs in (-0.019, 0.0, 0.019):
        rings = []
        for k in range(9):
            y = lerp(0.566, 0.640, k / 8)
            rv = glove_top(y) * 1.0
            ru = 0.035
            z = rv * math.sqrt(max(0.0, 1 - (xs / (ru * 1.2)) ** 2)) * 1.02 + 0.0012
            rings.append((Vector((xs + 0.002, y, z)), xax, up, ell(0.0007, 0.0007), [0] * 6))
        b.loft(rings, M_COSTURA, wf, uv_around=1.0, uv_scale=1.0)

    # Dedos: tubo contínuo com nós levemente mais grossos e ponta arredondada.
    for name, x, y0, r, lens in FINGERS:
        base = Vector((x * 1.0, y0 - 0.012, -0.002))
        joints = [base + Vector((0, 0.012, 0))]
        for L in lens:
            joints.append(joints[-1] + Vector((0, L, 0)))
        total = sum(lens) + 0.012
        bones = [P + name + str(i + 1) for i in range(3)]

        def fw(p, c, joints=joints, bones=bones):
            y = c.y
            w = {P + 'Mao': 1 - smooth((y - (joints[0].y - 0.006)) / 0.010)}
            for i in range(3):
                start = smooth((y - (joints[i].y - 0.005)) / 0.010) if i > 0 else smooth((y - (joints[0].y - 0.006)) / 0.010)
                end = smooth((y - (joints[i + 1].y - 0.005)) / 0.010) if i < 2 else 0.0
                w[bones[i]] = max(0.0, start - end)
            return norm_weights(w)
        rings = []
        steps = 22
        for k in range(steps + 1):
            t = k / steps
            y = base.y + total * t
            rr = r
            # Junta mais grossa, falange afina.
            for j in joints[:3]:
                rr += 0.0011 * math.exp(-((y - j.y) / 0.006) ** 2)
            rr *= lerp(1.0, 0.86, t)
            # Ponta arredondada.
            tip = total - (y - base.y)
            if tip < r:
                rr *= math.sqrt(max(0.0, 1 - ((r - tip) / r) ** 2)) * 0.98 + 0.02
            rings.append((Vector((x, y, -0.002 - 0.0015 * t)), xax, up, ell(rr * 1.04, rr * 0.92, flat_bottom=0.12)))
        b.loft(rings, M_LUVA, fw, uv_around=1.5, uv_scale=10.0, cap_start=True, cap_end=False,
               ao_fn=lambda th, t, c: (0.6 + 0.4 * smooth(t / 0.25)) * (0.8 if math.sin(th) < -0.3 else 1.0))

    # Polegar.
    tb = [P + 'Polegar' + str(i + 1) for i in range(3)]
    tj = [THUMB_BASE.copy()]
    for L in THUMB_LENS:
        tj.append(tj[-1] + THUMB_DIR * L)
    tlen = sum(THUMB_LENS)
    side_ax = THUMB_DIR.cross(up).normalized()
    up_ax = side_ax.cross(THUMB_DIR).normalized()

    def tw(p, c):
        s = (c - THUMB_BASE).dot(THUMB_DIR)
        w = {P + 'Mao': 1 - smooth((s + 0.004) / 0.012)}
        for i in range(3):
            si = sum(THUMB_LENS[:i])
            start = smooth((s - si + (0.004 if i == 0 else 0.005)) / (0.012 if i == 0 else 0.010))
            end = smooth((s - sum(THUMB_LENS[:i + 1]) + 0.005) / 0.010) if i < 2 else 0.0
            w[tb[i]] = max(0.0, start - end)
        return norm_weights(w)
    rings = []
    steps = 22
    for k in range(steps + 1):
        t = k / steps
        s = tlen * t
        rr = THUMB_R * lerp(1.25, 0.82, t)
        tip = tlen - s
        if tip < THUMB_R * 0.9:
            rr *= math.sqrt(max(0.0, 1 - ((THUMB_R * 0.9 - tip) / (THUMB_R * 0.9)) ** 2)) * 0.98 + 0.02
        rings.append((THUMB_BASE + THUMB_DIR * s, side_ax, up_ax, ell(rr, rr * 0.88)))
    b.loft(rings, M_LUVA, tw, uv_around=1.5, uv_scale=10.0, cap_start=True, ao_fn=lambda th, t, c: 0.6 + 0.4 * smooth(t / 0.3))

    # Placa fina no antebraço (dorso) e fio de neon na borda externa.
    rings = []
    for k in range(13):
        t = k / 12
        y = lerp(0.345, 0.452, t)
        ru, rv = sleeve_r(y)
        rings.append((y, ru * 1.03 + 0.004, rv * 1.03 + 0.004))
    # casca de polímero: arco do lado que a câmera vê, espessura 2,5 mm
    a0, a1 = math.radians(160), math.radians(280)
    na = 12
    rows_out, rows_in = [], []
    for (y, ru, rv) in rings:
        ro, ri = [], []
        for i in range(na + 1):
            th = lerp(a0, a1, i / na)
            po = Vector((math.cos(th) * (ru + 0.0025), y, math.sin(th) * (rv + 0.0025)))
            pi_ = Vector((math.cos(th) * ru, y, math.sin(th) * rv))
            edge = min(i, na - i) / 2.0
            ao = 0.75 + 0.25 * min(1.0, edge)
            ro.append(b.v(po, wf(po, Vector((0, y, 0))), ao))
            ri.append(b.v(pi_, wf(pi_, Vector((0, y, 0))), 0.5))
        rows_out.append(ro)
        rows_in.append(ri)
    for r in range(len(rings) - 1):
        for i in range(na):
            uv = [(i / na, r / 12), ((i + 1) / na, r / 12), ((i + 1) / na, (r + 1) / 12), (i / na, (r + 1) / 12)]
            b.face([rows_out[r][i], rows_out[r + 1][i], rows_out[r + 1][i + 1], rows_out[r][i + 1]], uv, M_PLACA)
    for r in range(len(rings) - 1):
        for i in (0, na):
            o0, o1, i0, i1 = rows_out[r][i], rows_out[r + 1][i], rows_in[r][i], rows_in[r + 1][i]
            if i == 0:
                b.face([o0, i0, i1, o1], [(0, 0), (0, 0.1), (0.1, 0.1), (0.1, 0)], M_PLACA)
            else:
                b.face([o0, o1, i1, i0], [(0, 0), (0, 0.1), (0.1, 0.1), (0.1, 0)], M_PLACA)
    for r in (0, len(rings) - 1):
        for i in range(na):
            o0, o1, i0, i1 = rows_out[r][i], rows_out[r][i + 1], rows_in[r][i], rows_in[r][i + 1]
            if r == 0:
                b.face([o0, o1, i1, i0], [(0, 0), (0.1, 0), (0.1, 0.1), (0, 0.1)], M_PLACA)
            else:
                b.face([o0, i0, i1, o1], [(0, 0), (0, 0.1), (0.1, 0.1), (0.1, 0)], M_PLACA)
    # Friso de neon pequeno no meio da placa (visto de frente), meio embutido.
    rings = []
    for k in range(13):
        y = lerp(0.356, 0.441, k / 12)
        ru, rv = sleeve_r(y)
        ru, rv = ru * 1.03 + 0.0062, rv * 1.03 + 0.0062
        th = (a0 + a1) * 0.5
        c = Vector((math.cos(th) * ru, y, math.sin(th) * rv))
        rings.append((c, xax, up, ell(0.0016, 0.0016), [0] * 10))
    b.loft(rings, M_NEON, wf, uv_around=1.0, uv_scale=1.0, cap_start=True, cap_end=True)

    obj = b.build(P + 'Malha', mats)
    return obj


def build_armature(P, side):
    arm = bpy.data.armatures.new(P + 'Esqueleto')
    ob = bpy.data.objects.new(P + 'Rig', arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.edit_bones

    def X(v):
        return Vector((v.x * side, v.y, v.z))

    def bone(name, head, tail, parent=None, roll=0.0):
        bn = eb.new(name)
        bn.head = X(head)
        bn.tail = X(tail)
        bn.roll = roll
        if parent:
            bn.parent = eb[parent]
            bn.use_connect = False
        return bn
    bone(P + 'Braco', Vector((0, 0, 0)), Vector((0, ELBOW_Y, 0)))
    bone(P + 'Antebraco', Vector((0, ELBOW_Y, 0)), Vector((0, WRIST_Y, 0)), P + 'Braco')
    bone(P + 'Mao', Vector((0, WRIST_Y, 0)), Vector((0, KNUCKLE_Y - 0.006, 0)), P + 'Antebraco')
    for name, x, y0, r, lens in FINGERS:
        j = Vector((x, y0, -0.002))
        parent = P + 'Mao'
        for i, L in enumerate(lens):
            nb = P + name + str(i + 1)
            bone(nb, j, j + Vector((0, L, 0)), parent)
            parent = nb
            j = j + Vector((0, L, 0))
    j = THUMB_BASE.copy()
    parent = P + 'Mao'
    for i, L in enumerate(THUMB_LENS):
        nb = P + 'Polegar' + str(i + 1)
        bone(nb, j, j + THUMB_DIR * L, parent)
        parent = nb
        j = j + THUMB_DIR * L
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def main():
    clear_scene()
    mats = [
        pbr_material('BracoManga', 'manga_cor.jpg', 'manga_orm.jpg', 'bi_stretch_nor_gl_2k.jpg', 1.6),
        pbr_material('BracoLuva', 'luva_cor.jpg', 'luva_orm.jpg', 'fabric_leather_02_nor_gl_2k.jpg', 1.3),
        flat_material('BracoPlaca', (0.028, 0.030, 0.036), 0.15, 0.5),
        flat_material('CyberArmLED', (0.0, 0.3, 0.35), 0.0, 0.4, emissive=(0.0, 0.85, 0.95)),
        flat_material('BracoSola', (0.018, 0.018, 0.02), 0.0, 0.75),
        flat_material('BracoCostura', (0.09, 0.09, 0.095), 0.0, 0.8),
    ]
    for P, side in (('E_', 1), ('D_', -1)):
        rig = build_armature(P, side)
        mesh = build_arm(P, side, mats)
        mesh.parent = rig
        mod = mesh.modifiers.new('Armature', 'ARMATURE')
        mod.object = rig
        # Afasta os dois braços na pose de ligação (o código posiciona cada um).
        rig.location.x = 0.25 * side
    for o in bpy.context.scene.objects:
        o.select_set(True)
    tris = 0
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
    print('BRACOS triangulos', tris)
    bpy.ops.export_scene.gltf(
        filepath=OUT,
        export_format='GLB',
        export_yup=True,
        export_skins=True,
        export_vertex_color='ACTIVE',
        export_animations=False,
        export_image_format='WEBP',
        export_image_quality=86,
        export_apply=False,
        use_selection=False,
    )
    print('BRACOS exportado', OUT, os.path.getsize(OUT))


main()
