# Braços em primeira pessoa do LUZ NEGRA (Blender 5.3 sem janela).
#
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --python scripts/art/build_bracos.py
#
# Gera public/models/bracos.glb com dois braços com esqueleto (ombro, cotovelo, pulso e 3 ossos por dedo).
# O código (src/world/bracos.js) encaixa a mão na arma e calcula o cotovelo (IK de 2 ossos), então os
# braços servem para as 4 armas. Os nomes e as posições dos ossos são os mesmos do modelo anterior.
#
# Bracos design 1 (Designer de Armas):
# - luva tática de couro preto sem a ponta dos dedos: protetor de borracha nos nós, almofadas no dorso e
#   nas falanges, palma de camurça, costura dupla tracejada, faixa de velcro no pulso com aba e rebite;
# - pontas dos dedos e do polegar de pele, com unha e dobras;
# - manga técnica preta com trama e hexágono discreto (rugosidade diferente no hexágono e no vão),
#   dobras, punho com aba de velcro e friso de costura;
# - placa fina no antebraço com chanfro, parafusos e um fio de neon menor que o anterior (4 cm, num canal).
# A forma aparece em luz forte por três rugosidades diferentes (couro, borracha, tecido) e pelo brilho de
# borda que o código põe no material.
#
# Pose de ligação (bind), em metros, eixo do Blender (Z para cima): ombro na origem, braço esticado para +Y
# (vira -Z no glTF, para a frente da tela), palma para baixo (-Z), dorso da mão em +Z. Lado esquerdo:
# polegar em +X. O direito é o espelho em X.
#
# Texturas CC0 (Poly Haven): Bi Stretch (manga) e Fabric Leather 02 (luva), preparadas por
# scripts/art/preparar_texturas_bracos.py; a pasta vem de LUZ_CC0_BRACOS. Ver docs/CREDITOS-ARTE.md.
import math
import os
import bpy
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, '..', '..'))
OUT = os.environ.get('LUZ_BRACOS_OUT', os.path.join(REPO_ROOT, 'public', 'models', 'bracos.glb'))
TEX_DIR = os.environ.get('LUZ_CC0_BRACOS', os.path.join(REPO_ROOT, '..', 'cc0', 'bracos'))

# --- Medidas do braço (m): iguais às do modelo anterior (as animações dependem delas) ---------------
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
THUMB_BASE = Vector((0.026, 0.572, -0.010))
THUMB_DIR = Vector((0.55, 0.78, -0.30)).normalized()
THUMB_LENS = (0.040, 0.030, 0.026)
THUMB_R = 0.0108

UP = Vector((0, 0, 1))
XAX = Vector((1, 0, 0))

(M_MANGA, M_LUVA, M_PLACA, M_NEON, M_SOLA, M_COSTURA, M_BORRACHA, M_PALMA, M_PELE, M_UNHA, M_METAL) = range(11)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def gauss(x, s):
    return math.exp(-(x / s) ** 2)


# --- Materiais --------------------------------------------------------------------------------------
def tex_node(nt, path, non_color=False):
    img = bpy.data.images.load(path, check_existing=True)
    img.colorspace_settings.name = 'Non-Color' if non_color else 'sRGB'
    n = nt.nodes.new('ShaderNodeTexImage')
    n.image = img
    return n


def material(name, rgb=None, metallic=0.0, roughness=0.5, cor=None, orm=None, nor=None, normal_strength=1.0, emissive=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    if cor:
        c = tex_node(nt, os.path.join(TEX_DIR, cor))
        nt.links.new(c.outputs['Color'], bsdf.inputs['Base Color'])
    elif rgb:
        bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    if orm:
        o = tex_node(nt, os.path.join(TEX_DIR, orm), True)
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(o.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
        nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    else:
        bsdf.inputs['Metallic'].default_value = metallic
        bsdf.inputs['Roughness'].default_value = roughness
    if nor:
        n = tex_node(nt, os.path.join(TEX_DIR, nor), True)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = normal_strength
        nt.links.new(n.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    if emissive:
        bsdf.inputs['Emission Color'].default_value = (*emissive, 1)
        bsdf.inputs['Emission Strength'].default_value = 1.0
    return m


def build_materials():
    return [
        material('BracoManga', cor='manga_cor.png', orm='manga_orm.png', nor='manga_nor.png', normal_strength=1.4),
        # Luva 2: três rugosidades bem separadas (couro liso ~0,4, tecido ~0,75, borracha e camurça ~0,9)
        # e relevo mais forte nos reforços, para a luva preta mostrar a forma sob neon forte.
        material('BracoLuva', cor='luva_cor.png', orm='luva_orm.png', nor='luva_nor.png', normal_strength=2.0),
        material('BracoPlaca', (0.030, 0.032, 0.038), 0.55, 0.36),
        material('CyberArmLED', (0.0, 0.3, 0.35), 0.0, 0.4, emissive=(0.0, 0.85, 0.95)),
        material('BracoSola', (0.03, 0.03, 0.033), 0.0, 0.76, nor='manga_nor.png', normal_strength=1.2),
        material('BracoCostura', (0.16, 0.16, 0.17), 0.0, 0.48),
        material('BracoBorracha', (0.042, 0.042, 0.045), 0.0, 1.0, orm='borracha_orm.png', nor='borracha_nor.png', normal_strength=1.6),
        material('BracoPalma', (0.055, 0.052, 0.052), 0.0, 1.0, orm='palma_orm.png', nor='palma_nor.png', normal_strength=2.0),
        material('BracoPele', (0.25, 0.15, 0.105), 0.0, 0.55),
        material('BracoUnha', (0.36, 0.25, 0.21), 0.0, 0.35),
        material('BracoMetal', (0.40, 0.40, 0.42), 1.0, 0.3),
    ]


# --- Malha (vértices, faces, UV, pesos e AO por vértice) --------------------------------------------
class Builder:
    def __init__(self, side):
        self.side = side  # +1 esquerdo, -1 direito (espelho em X)
        self.verts = []
        self.uvs_face = []
        self.faces = []
        self.mats = []
        self.weights = []
        self.ao = []

    def v(self, p, w, ao=1.0):
        self.verts.append(Vector((p.x * self.side, p.y, p.z)))
        self.weights.append(w)
        self.ao.append(max(0.0, min(1.0, ao)))
        return len(self.verts) - 1

    def face(self, idx, uv, mat):
        # idx em ordem anti-horária vista de fora (lado esquerdo); o espelho inverte.
        if self.side < 0:
            idx = list(reversed(idx))
            uv = list(reversed(uv))
        self.faces.append(idx)
        self.uvs_face.append(uv)
        self.mats.append(mat)

    def grid(self, pts, ws, aos, uvs, mat, closed_u=False):
        """pts[i][j] (i ao longo de u, j ao longo de v): faces com normal = du x dv."""
        nu = len(pts)
        nv = len(pts[0])
        idx = [[self.v(pts[i][j], ws[i][j], aos[i][j]) for j in range(nv)] for i in range(nu)]
        rng = range(nu) if closed_u else range(nu - 1)
        for i in rng:
            i2 = (i + 1) % nu
            for j in range(nv - 1):
                a, b, c, d = idx[i][j], idx[i2][j], idx[i2][j + 1], idx[i][j + 1]
                ua = uvs[i][j]
                ub = uvs[i2][j] if i2 else (uvs[i][j][0] + (uvs[i][j][0] - uvs[i - 1][j][0]), uvs[i][j][1])
                uc = uvs[i2][j + 1] if i2 else (ub[0], uvs[i][j + 1][1])
                ud = uvs[i][j + 1]
                self.face([a, b, c, d], [ua, ub, uc, ud], mat)
        return idx

    def cap(self, ring_idx, center, w, mat, outward_sign):
        ci = self.v(center, w, 0.5)
        n = len(ring_idx)
        for i in range(n):
            j = (i + 1) % n
            # outward_sign > 0: tampa do começo do tubo (normal para -y); < 0: tampa do fim.
            tri = [ring_idx[j], ring_idx[i], ci] if outward_sign > 0 else [ring_idx[i], ring_idx[j], ci]
            self.face(tri, [(0, 0), (0.02, 0), (0.01, 0.02)], mat)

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


def tube(b, n_seg, ys, ring_fn, mat, weight_fn, ao_fn=None, uv_around=1.0, uv_scale=6.0):
    """Tubo ao longo de ys. ring_fn(y, th) -> ponto. Faces para fora (du = ao longo do anel, dv = +y)."""
    pts, ws, aos, uvs = [], [], [], []
    vlen = [0.0]
    for k in range(1, len(ys)):
        vlen.append(vlen[-1] + (ring_fn(ys[k], 0.0) - ring_fn(ys[k - 1], 0.0)).length)
    for i in range(n_seg):
        th = 2 * math.pi * i / n_seg
        col_p, col_w, col_a, col_uv = [], [], [], []
        for k, y in enumerate(ys):
            p = ring_fn(y, th)
            col_p.append(p)
            col_w.append(weight_fn(p, y))
            col_a.append(ao_fn(th, y) if ao_fn else 1.0)
            col_uv.append((i / n_seg * uv_around, vlen[k] * uv_scale))
        pts.append(col_p)
        ws.append(col_w)
        aos.append(col_a)
        uvs.append(col_uv)
    # du = +th (anti-horário em volta de +y visto de +y), dv = +y: du x dv aponta para fora se th gira de X para Z?
    # X->Z em volta de Y é horário visto de +Y; (dZ) x (dY) = -X -> para dentro. Inverte a ordem dos anéis.
    pts = pts[::-1]
    ws = ws[::-1]
    aos = aos[::-1]
    uvs = [[(uv_around - u, v) for (u, v) in col] for col in uvs[::-1]]
    return b.grid(pts, ws, aos, uvs, mat, closed_u=True)


def norm_weights(w):
    s = sum(w.values())
    return {k: v / s for k, v in w.items() if v > 1e-4} if s > 0 else w


def body_weight(P):
    def wf(p, y):
        e = smooth((y - (ELBOW_Y - 0.035)) / 0.07)
        h = smooth((y - (WRIST_Y - 0.018)) / 0.036)
        return norm_weights({P + 'Braco': 1 - e, P + 'Antebraco': e * (1 - h), P + 'Mao': h})
    return wf


# --- Superfície da mão (luva) -----------------------------------------------------------------------
# (y, meia largura, meia espessura em cima, meia espessura embaixo)
HAND_PROF = [
    (0.476, 0.0345, 0.0285, 0.0285),
    (0.500, 0.0338, 0.0272, 0.0272),
    (0.522, 0.0312, 0.0242, 0.0242),
    (0.541, 0.0287, 0.0212, 0.0214),
    (0.556, 0.0300, 0.0200, 0.0212),
    (0.572, 0.0345, 0.0193, 0.0208),
    (0.592, 0.0390, 0.0181, 0.0192),
    (0.612, 0.0415, 0.0170, 0.0174),
    (0.628, 0.0425, 0.0162, 0.0158),
    (0.640, 0.0425, 0.0156, 0.0142),
    (0.648, 0.0405, 0.0137, 0.0122),
    (0.654, 0.0370, 0.0108, 0.0096),
    (0.657, 0.0300, 0.0072, 0.0066),
]
HAND_C = Vector((0.002, 0.0, 0.001))


def hand_prof(y):
    pr = HAND_PROF
    if y <= pr[0][0]:
        return pr[0][1:]
    for a, c in zip(pr, pr[1:]):
        if a[0] <= y <= c[0]:
            t = (y - a[0]) / (c[0] - a[0])
            return tuple(lerp(a[i], c[i], t) for i in (1, 2, 3))
    return pr[-1][1:]


def hand_extra(x, y, top):
    """Relevo da mão: nós dos dedos em cima; eminências do polegar e do mínimo embaixo, palma côncava."""
    if top:
        d = 0.0
        for _, fx, _, r, _ in FINGERS:
            d += 0.0026 * gauss(x - fx, 0.0072) * gauss(y - 0.640, 0.0085)
        d += 0.0012 * gauss(x - 0.006, 0.02) * gauss(y - 0.59, 0.03)  # dorso abaulado
        return d
    d = 0.0042 * gauss(x - 0.023, 0.012) * gauss(y - 0.585, 0.018)
    d += 0.0026 * gauss(x + 0.026, 0.011) * gauss(y - 0.595, 0.02)
    d -= 0.0022 * gauss(x - 0.0, 0.014) * gauss(y - 0.607, 0.014)
    d += 0.0014 * gauss(y - 0.636, 0.006)  # calo embaixo dos dedos
    return d


def hand_point(y, th):
    ru, rvt, rvb = hand_prof(y)
    c, s = math.cos(th), math.sin(th)
    x = ru * c
    top = s >= 0
    rv = (rvt if top else rvb) + hand_extra(x + HAND_C.x, y, top)
    return Vector((HAND_C.x + x, y, HAND_C.z + rv * s))


def hand_surface(x, y, top=True):
    """Ponto da luva em (x, y), em cima (dorso) ou embaixo (palma), e a normal."""
    def p_at(xx, yy):
        ru, _, _ = hand_prof(yy)
        cth = max(-0.999, min(0.999, (xx - HAND_C.x) / ru))
        th = math.acos(cth)
        if not top:
            th = -th
        return hand_point(yy, th)
    p = p_at(x, y)
    e = 0.0008
    dx = p_at(x + e, y) - p_at(x - e, y)
    dy = p_at(x, y + e) - p_at(x, y - e)
    n = dx.cross(dy).normalized()
    if (n.z < 0) == top:
        n = -n
    return p, n


# --- Peças sobre uma superfície (almofadas, abas, palma) -------------------------------------------
def pillow(b, surf, x0, x1, y0, y1, nx, ny, thick, bevel, mat, wf, corner=0.004, relief=None, uv_scale=40.0,
           ao_edge=0.65, bottom=False, sink=0.0007, xs=1.0):
    """Almofada em grade sobre surf(x, y) -> (p, n): borda arredondada que encosta na superfície.
    xs: metros por unidade de x (quando x é um ângulo). corner, bevel e thick em metros."""
    pts, ws, aos, uvs = [], [], [], []
    for i in range(nx + 1):
        x = lerp(x0, x1, i / nx)
        cp, cw, ca, cu = [], [], [], []
        for j in range(ny + 1):
            y = lerp(y0, y1, j / ny)
            # distância à borda do retângulo arredondado
            dx = min(x - x0, x1 - x) * xs
            dy = min(y - y0, y1 - y)
            if dx < corner and dy < corner:
                de = corner - math.hypot(corner - dx, corner - dy)
            else:
                de = min(dx, dy)
            k = smooth(de / bevel) if bevel > 0 else 1.0
            k = math.sin(k * math.pi * 0.5)
            h = -sink + (thick + sink) * k
            if relief:
                h += relief(x, y) * k
            p, n = surf(x, y)
            cp.append(p + n * h)
            cw.append(wf(p, y))
            ca.append(lerp(ao_edge, 1.0, k))
            cu.append((x * xs * uv_scale, y * uv_scale))
        pts.append(cp)
        ws.append(cw)
        aos.append(ca)
        uvs.append(cu)
    if bottom:
        pts, ws, aos, uvs = pts[::-1], ws[::-1], aos[::-1], uvs[::-1]
    return b.grid(pts, ws, aos, uvs, mat)


# --- Costura tracejada ------------------------------------------------------------------------------
def stitches(b, path, wf, period=0.0034, dash=0.0019, width=0.00062, height=0.00042, lift=0.0002):
    """path: lista de (ponto, normal) densa. Pontos de costura curtos ao longo do caminho."""
    if len(path) < 2:
        return
    acc = [0.0]
    for (p0, _), (p1, _) in zip(path, path[1:]):
        acc.append(acc[-1] + (p1 - p0).length)
    total = acc[-1]
    s = period * 0.5
    k = 0
    while s < total - period * 0.3:
        while k < len(acc) - 2 and acc[k + 1] < s:
            k += 1
        t = (s - acc[k]) / max(1e-9, acc[k + 1] - acc[k])
        p = path[k][0].lerp(path[k + 1][0], t)
        n = path[k][1].lerp(path[k + 1][1], t).normalized()
        tg = (path[k + 1][0] - path[k][0])
        tg = (tg - n * tg.dot(n)).normalized()
        bn = n.cross(tg)
        w = wf(p, p.y)
        hl, hw = dash * 0.5, width * 0.5
        base = p + n * (lift - 0.0003)
        top = p + n * (lift + height)
        v = [
            b.v(base - tg * hl - bn * hw, w, 0.7), b.v(base + tg * hl - bn * hw, w, 0.7),
            b.v(base + tg * hl + bn * hw, w, 0.7), b.v(base - tg * hl + bn * hw, w, 0.7),
            b.v(top - tg * hl * 0.8 - bn * hw * 0.6, w, 1.0), b.v(top + tg * hl * 0.8 - bn * hw * 0.6, w, 1.0),
            b.v(top + tg * hl * 0.8 + bn * hw * 0.6, w, 1.0), b.v(top - tg * hl * 0.8 + bn * hw * 0.6, w, 1.0),
        ]
        uv = [(0, 0), (0.01, 0), (0.01, 0.01), (0, 0.01)]
        b.face([v[4], v[5], v[6], v[7]], uv, M_COSTURA)
        b.face([v[0], v[1], v[5], v[4]], uv, M_COSTURA)
        b.face([v[2], v[3], v[7], v[6]], uv, M_COSTURA)
        s += period


def rect_path(surf, x0, x1, y0, y1, inset, corner=0.004, step=0.0015, h=0.0):
    """Contorno de um retângulo arredondado sobre surf, recuado `inset`, a uma altura h."""
    x0, x1, y0, y1 = x0 + inset, x1 - inset, y0 + inset, y1 - inset
    r = max(0.0005, corner - inset * 0.5)
    pts2 = []
    segs = [((x0 + r, y0), (x1 - r, y0)), ((x1, y0 + r), (x1, y1 - r)), ((x1 - r, y1), (x0 + r, y1)), ((x0, y1 - r), (x0, y0 + r))]
    corners = [(x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)]
    for (a, c), (cx, cy, a0) in zip(segs, corners):
        L = math.hypot(c[0] - a[0], c[1] - a[1])
        n = max(2, int(L / step))
        for i in range(n):
            t = i / n
            pts2.append((lerp(a[0], c[0], t), lerp(a[1], c[1], t)))
        for i in range(4):
            ang = math.radians(a0 + 90 * i / 4)
            pts2.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    pts2.append(pts2[0])
    out = []
    for x, y in pts2:
        p, n = surf(x, y)
        out.append((p + n * h, n))
    return out


# --- Dedos ------------------------------------------------------------------------------------------
def finger_parts(b, P, name, x, y0, r, lens):
    joints = [y0, y0 + lens[0], y0 + lens[0] + lens[1], y0 + sum(lens)]
    base_y = y0 - 0.012
    tip_y = joints[3]
    bones = [P + name + str(i + 1) for i in range(3)]

    def fw(p, y):
        w = {P + 'Mao': 1 - smooth((y - (joints[0] - 0.006)) / 0.010)}
        for i in range(3):
            start = smooth((y - (joints[i] - 0.005)) / 0.010) if i > 0 else smooth((y - (joints[0] - 0.006)) / 0.010)
            end = smooth((y - (joints[i + 1] - 0.005)) / 0.010) if i < 2 else 0.0
            w[bones[i]] = max(0.0, start - end)
        return norm_weights(w)

    def zc(y):
        return -0.002 - 0.0015 * (y - base_y) / (tip_y - base_y)

    def skin_r(y):
        t = (y - base_y) / (tip_y - base_y)
        rr = r * lerp(1.0, 0.84, t)
        rr += 0.0009 * gauss(y - joints[1], 0.0045) + 0.0007 * gauss(y - joints[2], 0.004)
        tip = tip_y - y
        if tip < r * 0.95:
            rr *= math.sqrt(max(0.0, 1 - ((r * 0.95 - tip) / (r * 0.95)) ** 2)) * 0.97 + 0.03
        return rr

    def skin_pt(y, th):
        rr = skin_r(y)
        s = math.sin(th)
        rv = rr * 0.9
        if s < 0:
            # polpa do dedo: achata embaixo, mais cheia na ponta
            rv *= 1.0 - 0.1 * (-s) ** 2 + 0.08 * gauss(y - (tip_y - 0.009), 0.006)
        return Vector((x + rr * 1.04 * math.cos(th), y, zc(y) + rv * s))

    cut = joints[1] + lens[1] * 0.38
    # Pele: só a parte que sai da luva.
    ys = [cut - 0.004 + (tip_y - (cut - 0.004)) * (k / 16) ** 0.92 for k in range(17)]

    def skin_ao(th, y):
        crease = 1.0 - 0.35 * gauss(y - joints[2], 0.0016) * (1 if math.sin(th) > -0.2 else 0.6)
        return crease * (0.75 + 0.25 * smooth((y - cut) / 0.006))
    idx = tube(b, 16, ys, skin_pt, M_PELE, fw, skin_ao, uv_around=1.0, uv_scale=20.0)
    b.cap([col[-1] for col in idx], Vector((x, tip_y, zc(tip_y))), fw(Vector((x, tip_y, 0)), tip_y), M_PELE, -1)

    # Unha (falange distal, em cima).
    ny0, ny1 = joints[2] + lens[2] * 0.36, tip_y - 0.0016

    def nail_surf(u, y):
        rr = skin_r(y)
        th = math.pi * 0.5 + u * 1.05
        p = skin_pt(y, th)
        n = Vector((math.cos(th) / 1.04, 0, math.sin(th) / 0.9)).normalized()
        return p, n
    pillow(b, nail_surf, -0.6, 0.6, ny0, ny1, 4, 5, 0.00035, 0.0012, M_UNHA, fw, corner=0.0024, uv_scale=10, ao_edge=0.8,
           sink=0.0001, bottom=True, xs=1.05 * skin_r(ny0) * 1.04)

    # Luva do dedo: da base até o corte, com almofada na falange proximal e bainha no fim.
    def glove_pt(y, th):
        rr = skin_r(min(y, cut)) + 0.0012
        s = math.sin(th)
        pad = 0.0016 * smooth((y - (joints[0] + 0.004)) / 0.004) * (1 - smooth((y - (joints[1] - 0.0065)) / 0.004))
        pad *= smooth((s - 0.25) / 0.45)
        hem = 0.0006 * gauss(y - (cut - 0.0014), 0.0012)
        rv = rr * 0.9 + pad + hem
        ru = rr * 1.04 + hem
        if y > cut - 0.0002:
            k = smooth((y - (cut - 0.0002)) / 0.0012)
            ru = lerp(ru, skin_r(cut) * 1.04 - 0.0002, k)
            rv = lerp(rv, skin_r(cut) * 0.9 - 0.0002, k)
        return Vector((x + ru * math.cos(th), y, zc(y) + rv * s))
    gys = [lerp(base_y, joints[1] - 0.006, k / 7) for k in range(8)]
    gys += [lerp(joints[1] - 0.006, cut - 0.0028, (k + 1) / 4) for k in range(4)]
    gys += [cut - 0.0018, cut - 0.0010, cut - 0.0002, cut + 0.0006, cut + 0.0010]

    def glove_ao(th, y):
        a = 0.62 + 0.38 * smooth((y - base_y) / 0.012)
        pad_edge = gauss(y - (joints[0] + 0.004), 0.0016) + gauss(y - (joints[1] - 0.0065), 0.0016)
        a *= 1.0 - 0.3 * pad_edge * (1 if math.sin(th) > 0.2 else 0)
        a *= 0.85 if math.sin(th) < -0.3 else 1.0
        return a
    idx = tube(b, 16, gys, glove_pt, M_LUVA, fw, glove_ao, uv_around=1.2, uv_scale=14.0)
    b.cap([col[0] for col in idx], Vector((x, base_y, zc(base_y))), fw(Vector((x, base_y, 0)), base_y), M_LUVA, 1)

    # Costuras dos lados do dedo (onde o couro de cima encontra o de baixo) e em volta da bainha.
    for th in (0.22, math.pi - 0.22):
        path = []
        for k in range(14):
            y = lerp(joints[0] - 0.002, cut - 0.004, k / 13)
            p = glove_pt(y, th)
            n = Vector((math.cos(th), 0, math.sin(th)))
            path.append((p, n))
        stitches(b, path, fw, period=0.0032)
    return fw


def thumb_parts(b, P):
    tb = [P + 'Polegar' + str(i + 1) for i in range(3)]
    tlen = sum(THUMB_LENS)
    side_ax = THUMB_DIR.cross(UP).normalized()
    up_ax = side_ax.cross(THUMB_DIR).normalized()
    j = [0.0, THUMB_LENS[0], THUMB_LENS[0] + THUMB_LENS[1], tlen]

    def tw(p, s_unused=None):
        s = (p - THUMB_BASE).dot(THUMB_DIR)
        w = {P + 'Mao': 1 - smooth((s + 0.004) / 0.012)}
        for i in range(3):
            si = j[i]
            start = smooth((s - si + (0.004 if i == 0 else 0.005)) / (0.012 if i == 0 else 0.010))
            end = smooth((s - j[i + 1] + 0.005) / 0.010) if i < 2 else 0.0
            w[tb[i]] = max(0.0, start - end)
        return norm_weights(w)

    def wf(p, y):
        return tw(p)

    def skin_r(s):
        t = s / tlen
        rr = THUMB_R * lerp(1.25, 0.84, t) + 0.0008 * gauss(s - j[2], 0.005)
        tip = tlen - s
        R = THUMB_R * 0.9
        if tip < R:
            rr *= math.sqrt(max(0.0, 1 - ((R - tip) / R) ** 2)) * 0.97 + 0.03
        return rr

    def pt(s, th, rr, rvk=0.88):
        return THUMB_BASE + THUMB_DIR * s + side_ax * (math.cos(th) * rr) + up_ax * (math.sin(th) * rr * rvk)

    cut = j[1] + THUMB_LENS[1] * 0.62
    # Pele.
    ss = [cut - 0.004 + (tlen - (cut - 0.004)) * (k / 16) ** 0.92 for k in range(17)]

    def skin_pt(s, th):
        return pt(s, th, skin_r(s))

    def ring_fn_skin(y, th):
        return skin_pt(y, th)
    idx = tube(b, 16, ss, ring_fn_skin, M_PELE, lambda p, y: tw(p),
               lambda th, s: (1.0 - 0.3 * gauss(s - j[2], 0.0016)) * (0.75 + 0.25 * smooth((s - cut) / 0.006)), uv_scale=20.0)
    b.cap([col[-1] for col in idx], THUMB_BASE + THUMB_DIR * tlen, tw(THUMB_BASE + THUMB_DIR * tlen), M_PELE, -1)
    # Unha: virada para fora e para cima.
    a_n = 0.55

    def nail_surf(u, s):
        th = math.pi * 0.5 - a_n + u * 1.0
        rr = skin_r(s)
        p = pt(s, th, rr)
        n = (side_ax * math.cos(th) + up_ax * (math.sin(th) / 0.88)).normalized()
        return p, n
    pillow(b, nail_surf, -0.6, 0.6, j[2] + THUMB_LENS[2] * 0.35, tlen - 0.0018, 4, 5, 0.00035, 0.0012, M_UNHA, wf, corner=0.0026,
           uv_scale=10, ao_edge=0.8, sink=0.0001, bottom=True, xs=skin_r(j[2] + 0.01))

    # Luva do polegar.
    def glove_pt(s, th):
        rr = skin_r(min(s, cut)) + 0.0012
        hem = 0.0006 * gauss(s - (cut - 0.0014), 0.0012)
        rr += hem
        if s > cut - 0.0002:
            k = smooth((s - (cut - 0.0002)) / 0.0012)
            rr = lerp(rr, skin_r(cut) - 0.0002, k)
        return pt(s, th, rr)
    gs = [lerp(-0.004, cut - 0.0028, k / 11) for k in range(12)]
    gs += [cut - 0.0018, cut - 0.0010, cut - 0.0002, cut + 0.0006, cut + 0.0010]
    idx = tube(b, 18, gs, glove_pt, M_LUVA, lambda p, y: tw(p), lambda th, s: 0.6 + 0.4 * smooth((s + 0.004) / 0.02), uv_around=1.2, uv_scale=14.0)
    b.cap([col[0] for col in idx], THUMB_BASE - THUMB_DIR * 0.004, tw(THUMB_BASE), M_LUVA, 1)
    for th in (0.2, math.pi - 0.2):
        path = [(glove_pt(lerp(0.012, cut - 0.004, k / 13), th), (side_ax * math.cos(th) + up_ax * math.sin(th)).normalized()) for k in range(14)]
        stitches(b, path, wf)


# --- Braço inteiro ----------------------------------------------------------------------------------
SLEEVE_END = 0.492


def sleeve_r(y):
    if y <= ELBOW_Y:
        t = y / ELBOW_Y
        return lerp(0.067, 0.057, t), lerp(0.063, 0.054, t)
    t = (y - ELBOW_Y) / (SLEEVE_END - ELBOW_Y)
    return lerp(0.057, 0.040, smooth(t) * 0.8 + t * 0.2), lerp(0.052, 0.034, t)


def sleeve_fold(y, th):
    fe = math.exp(-((y - ELBOW_Y) / 0.04) ** 2)
    fw = smooth((y - 0.42) / 0.06)  # tecido acumulado perto do punho
    inner = 0.6 + 0.4 * max(0.0, math.sin(th))
    amp = (0.06 + 0.1 * fe + 0.09 * fw) * inner
    d = 0.5 * math.sin(4 * th + y * 55.0) + 0.35 * math.sin(7 * th - y * 80.0 + 1.3) + 0.15 * math.sin(2 * th + y * 31.0)
    # anéis de compressão perto do punho
    d += 0.5 * fw * math.sin(y * 260.0 + 0.8 * math.sin(3 * th))
    return d, amp


def sleeve_pt(y, th):
    ru, rv = sleeve_r(y)
    d, amp = sleeve_fold(y, th)
    k = 1.0 + d * amp
    fe = math.exp(-((y - ELBOW_Y) / 0.04) ** 2)
    c = Vector((0, y, 0)) + Vector((-0.6, 0, -0.8)).normalized() * 0.006 * fe
    return c + XAX * (math.cos(th) * ru * k) + UP * (math.sin(th) * rv * k)


def build_arm(P, side, mats):
    b = Builder(side)
    wf = body_weight(P)

    # Manga.
    # anéis mais espaçados no braço (fora da tela) e mais juntos no cotovelo e no antebraço
    ys = [0.2 * k / 8 for k in range(8)] + [lerp(0.2, SLEEVE_END, k / 36) for k in range(37)]

    def manga_ao(th, y):
        d, _ = sleeve_fold(y, th)
        return 1.0 - 0.5 * max(0.0, -d) - 0.25 * smooth((y - (SLEEVE_END - 0.03)) / 0.03)
    idx = tube(b, 36, ys, sleeve_pt, M_MANGA, wf, manga_ao, uv_around=4.0, uv_scale=11.0)
    b.cap([col[0] for col in idx], Vector((0, 0, 0)), wf(Vector((0, 0, 0)), 0.0), M_MANGA, 1)

    # Friso de costura (debrum) ao longo da manga, do lado de baixo e de fora.
    th_seam = math.radians(-115)

    def seam_pt(y, th):
        ru, rv = sleeve_r(y)
        c0 = sleeve_pt(y, th_seam)
        nrm = Vector((math.cos(th_seam) / ru, 0, math.sin(th_seam) / rv)).normalized()
        t2 = Vector((0, 1, 0)).cross(nrm).normalized()
        return c0 + nrm * 0.0004 + t2 * (math.cos(th) * 0.0013) + nrm * (math.sin(th) * 0.0011)
    tube(b, 6, [lerp(0.06, SLEEVE_END - 0.03, k / 30) for k in range(31)], seam_pt, M_SOLA, wf, None, uv_scale=10.0)

    # Punho da manga: faixa larga com aba de velcro e costura.
    def cuff_pt(y, th):
        ru, rv = sleeve_r(SLEEVE_END)
        t = (y - (SLEEVE_END - 0.028)) / 0.03
        bulge = 0.0022 * math.sin(math.pi * max(0.0, min(1.0, t))) ** 0.5
        roll = -0.004 * smooth((y - SLEEVE_END) / 0.0025)
        return Vector((math.cos(th) * (ru + 0.0016 + bulge + roll), y, math.sin(th) * (rv + 0.0016 + bulge + roll)))
    cys = [SLEEVE_END - 0.030, SLEEVE_END - 0.028, SLEEVE_END - 0.026] + [lerp(SLEEVE_END - 0.024, SLEEVE_END - 0.001, k / 8) for k in range(9)] + [SLEEVE_END + 0.0012, SLEEVE_END + 0.0025]
    tube(b, 36, cys, cuff_pt, M_MANGA, wf, lambda th, y: 0.55 + 0.45 * math.sin(math.pi * max(0.0, min(1.0, (y - (SLEEVE_END - 0.03)) / 0.032))), uv_around=4.0, uv_scale=11.0)
    for yy in (SLEEVE_END - 0.004,):
        path = []
        for k in range(81):
            th = 2 * math.pi * k / 80
            p = cuff_pt(yy, th)
            path.append((p, Vector((math.cos(th), 0, math.sin(th)))))
        stitches(b, path, wf, period=0.0034)

    # Aba de velcro do punho (lado de fora, em cima).
    def cuff_surf(u, y):
        th = u
        p = cuff_pt(y, th)
        n = Vector((math.cos(th), 0, math.sin(th)))
        return p, n
    th0, th1 = math.radians(100), math.radians(160)
    pillow(b, cuff_surf, th0, th1, SLEEVE_END - 0.022, SLEEVE_END - 0.004, 10, 6, 0.0018, 0.0015, M_SOLA, wf,
           corner=0.004, uv_scale=8.0, sink=0.0004, bottom=True, xs=0.044)

    # Luva: corpo da mão.
    hys = [p[0] for p in HAND_PROF]
    fine = []
    for a, c in zip(hys, hys[1:]):
        n = max(1, int(round((c - a) / 0.007)))
        for k in range(n):
            fine.append(lerp(a, c, k / n))
    fine.append(hys[-1])

    def luva_ao(th, y):
        s = math.sin(th)
        palm = 0.85 if s < -0.3 else 1.0
        sleeve = 0.5 + 0.5 * smooth((y - 0.50) / 0.03)
        return palm * sleeve
    idx = tube(b, 40, fine, hand_point, M_LUVA, wf, luva_ao, uv_around=3.0, uv_scale=10.0)
    b.cap([col[0] for col in idx], Vector((HAND_C.x, fine[0], HAND_C.z)), wf(Vector((0, fine[0], 0)), fine[0]), M_LUVA, 1)
    b.cap([col[-1] for col in idx], Vector((HAND_C.x, fine[-1], HAND_C.z)), wf(Vector((0, fine[-1], 0)), fine[-1]), M_LUVA, -1)

    top = lambda x, y: hand_surface(x, y, True)
    bot = lambda x, y: hand_surface(x, y, False)

    # Protetor de borracha dos nós dos dedos: uma costela sobre cada nó.
    def knuckle_relief(x, y):
        r = 0.0
        for _, fx, _, rr, _ in FINGERS:
            r += 0.0011 * gauss(x - fx, 0.0058)
        return r - 0.0005 + 0.0004 * gauss(y - 0.627, 0.008)
    KX0, KX1, KY0, KY1 = -0.0355, 0.0395, 0.6115, 0.6445
    pillow(b, top, KX0, KX1, KY0, KY1, 30, 12, 0.0026, 0.0035, M_BORRACHA, wf, corner=0.006, relief=knuckle_relief, uv_scale=30.0)
    stitches(b, rect_path(top, KX0, KX1, KY0, KY1, 0.0016, corner=0.006, h=0.0024), wf, period=0.0032)

    # Almofada do dorso (couro), separada do protetor por um vão.
    BX0, BX1, BY0, BY1 = -0.029, 0.033, 0.567, 0.6045
    pillow(b, top, BX0, BX1, BY0, BY1, 20, 12, 0.0017, 0.004, M_LUVA, wf, corner=0.007,
           relief=lambda x, y: 0.0007 * gauss(x - 0.002, 0.016) - 0.0006 * gauss(x - 0.002, 0.0012), uv_scale=10.0)
    stitches(b, rect_path(top, BX0, BX1, BY0, BY1, 0.0018, corner=0.007, h=0.0015), wf, period=0.0032)

    # Palma de camurça reforçada.
    PX0, PX1, PY0, PY1 = -0.033, 0.037, 0.562, 0.633
    pillow(b, bot, PX0, PX1, PY0, PY1, 22, 16, 0.0012, 0.004, M_PALMA, wf, corner=0.01, uv_scale=10.0, bottom=True)
    stitches(b, rect_path(bot, PX0, PX1, PY0, PY1, 0.0018, corner=0.01, h=0.0011)[::-1], wf, period=0.0032)

    # Faixa do pulso com velcro, aba e rebite.
    def strap_pt(y, th):
        ru, rvt, rvb = hand_prof(y)
        t = (y - 0.511) / 0.024
        e = math.sin(math.pi * max(0.0, min(1.0, t))) ** 0.35
        add = 0.0026 * e - 0.0004
        s = math.sin(th)
        rv = (rvt if s >= 0 else rvb)
        return Vector((HAND_C.x + math.cos(th) * (ru + add), y, HAND_C.z + s * (rv + add)))
    sys_ = [0.511, 0.5115, 0.5125, 0.514, 0.518, 0.523, 0.528, 0.532, 0.5335, 0.5345, 0.535]
    tube(b, 40, sys_, strap_pt, M_SOLA, wf, lambda th, y: 0.6 + 0.4 * math.sin(math.pi * (y - 0.511) / 0.024), uv_around=3.0, uv_scale=10.0)
    for yy in (0.5145, 0.5315):
        path = [(strap_pt(yy, 2 * math.pi * k / 72) , Vector((math.cos(2 * math.pi * k / 72), 0, math.sin(2 * math.pi * k / 72)))) for k in range(73)]
        stitches(b, path, wf, period=0.0032)

    def strap_surf(u, y):
        p = strap_pt(y, u)
        return p, Vector((math.cos(u), 0, math.sin(u)))
    tA, tB = math.radians(40), math.radians(150)
    pillow(b, strap_surf, tA, tB, 0.5135, 0.5325, 16, 6, 0.0016, 0.0012, M_SOLA, wf, corner=0.004, uv_scale=8.0, bottom=True, sink=0.0003, xs=0.032)
    # Puxador de borracha na ponta da aba.
    pillow(b, strap_surf, math.radians(138), math.radians(160), 0.5165, 0.5295, 5, 5, 0.0032, 0.0011, M_BORRACHA, wf, corner=0.002, uv_scale=8.0, bottom=True, sink=0.0003, xs=0.032)
    # Rebite / plaqueta de metal na aba.
    pillow(b, strap_surf, math.radians(95), math.radians(113), 0.5185, 0.5275, 6, 6, 0.0027, 0.0012, M_METAL, wf, corner=0.0025, uv_scale=8.0, bottom=True, sink=0.0, xs=0.032)

    # Dedos e polegar.
    for name, x, y0, r, lens in FINGERS:
        finger_parts(b, P, name, x, y0, r, lens)
    thumb_parts(b, P)

    # Costuras do dorso: do protetor de nós até os vãos dos dedos (entre os dedos).
    for xs in (-0.018, 0.0, 0.019):
        path = []
        for k in range(8):
            y = lerp(0.6455, 0.6535, k / 7)
            p, n = hand_surface(xs, y, True)
            path.append((p + n * 0.0002, n))
        stitches(b, path, wf, period=0.0032)

    # Placa fina no antebraço com chanfro, vinco, parafusos e o friso de neon.
    a0, a1 = math.radians(160), math.radians(280)
    PY0_, PY1_ = 0.345, 0.452

    def plate_base(u, y):
        ru, rv = sleeve_r(y)
        ru, rv = ru * 1.03 + 0.003, rv * 1.03 + 0.003
        p = Vector((math.cos(u) * ru, y, math.sin(u) * rv))
        n = Vector((math.cos(u) / ru, 0, math.sin(u) / rv)).normalized()
        return p, n

    def plate_relief(u, y):
        groove = -0.0011 * gauss(y - 0.398, 0.0012)
        # canal do friso de neon, no meio da placa
        chan = -0.0009 * gauss((u - (a0 + a1) * 0.5) * 0.045, 0.0018) * smooth((y - 0.376) / 0.003) * (1 - smooth((y - 0.424) / 0.003))
        return groove + chan
    pillow(b, plate_base, a0, a1, PY0_, PY1_, 16, 20, 0.0026, 0.0018, M_PLACA, wf, corner=0.004, relief=plate_relief, uv_scale=10.0,
           bottom=True, sink=0.002, ao_edge=0.5, xs=0.045)
    # Parafusos.
    for uu, yy in ((a0 + 0.17, PY0_ + 0.008), (a1 - 0.17, PY0_ + 0.008), (a0 + 0.17, PY1_ - 0.008), (a1 - 0.17, PY1_ - 0.008)):
        def screw_surf(u, y, uu=uu, yy=yy):
            p, n = plate_base(uu + u, y)
            return p + n * 0.0026, n
        pillow(b, screw_surf, -0.035, 0.035, yy - 0.0022, yy + 0.0022, 4, 4, 0.0007, 0.0009, M_METAL, wf, corner=0.0016, uv_scale=8.0,
               bottom=True, sink=0.0003, xs=0.047)
    # Friso de neon pequeno (4 cm, mais curto e fino que o anterior), embutido num canal da placa.
    thn = (a0 + a1) * 0.5

    def neon_pt(y, th):
        p, n = plate_base(thn, y)
        t2 = Vector((0, 1, 0)).cross(n).normalized()
        return p + n * 0.0017 + t2 * (math.cos(th) * 0.0007) + n * (math.sin(th) * 0.0006)
    nys = [lerp(0.380, 0.420, k / 8) for k in range(9)]
    idx = tube(b, 8, nys, neon_pt, M_NEON, wf, None, uv_scale=1.0)
    b.cap([col[0] for col in idx], plate_base(thn, nys[0])[0] + plate_base(thn, nys[0])[1] * 0.0017, wf(Vector(), nys[0]), M_NEON, 1)
    b.cap([col[-1] for col in idx], plate_base(thn, nys[-1])[0] + plate_base(thn, nys[-1])[1] * 0.0017, wf(Vector(), nys[-1]), M_NEON, -1)

    return b.build(P + 'Malha', mats)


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


def check_outward(obj):
    """Confere que as faces da manga apontam para fora (lado esquerdo)."""
    me = obj.data
    good = bad = 0
    for p in me.polygons:
        if p.material_index != M_MANGA:
            continue
        c = p.center
        rad = Vector((c.x - obj.location.x * 0, 0, c.z))
        if rad.length < 1e-6:
            continue
        if p.normal.dot(rad) > 0:
            good += 1
        else:
            bad += 1
    print('BRACOS normais da manga para fora', good, 'para dentro', bad)


def main():
    clear_scene()
    mats = build_materials()
    meshes = []
    for P, side in (('E_', 1), ('D_', -1)):
        rig = build_armature(P, side)
        mesh = build_arm(P, side, mats)
        if side > 0:
            check_outward(mesh)
        mesh.parent = rig
        mod = mesh.modifiers.new('Armature', 'ARMATURE')
        mod.object = rig
        rig.location.x = 0.25 * side
        meshes.append(mesh)
    for o in bpy.context.scene.objects:
        o.select_set(True)
    tris = 0
    for o in meshes:
        tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
    print('BRACOS triangulos', tris)
    if os.environ.get('LUZ_BRACOS_BLEND'):
        bpy.ops.wm.save_as_mainfile(filepath=os.environ['LUZ_BRACOS_BLEND'])
    bpy.ops.export_scene.gltf(
        filepath=OUT,
        export_format='GLB',
        export_yup=True,
        export_skins=True,
        export_vertex_color='ACTIVE',
        export_animations=False,
        export_image_format='WEBP',
        export_image_quality=84,
        export_meshopt_compression_enable=True,
        export_apply=False,
        use_selection=False,
    )
    print('BRACOS exportado', OUT, os.path.getsize(OUT))


main()
