# Gera o Rifle Cinético v5 (acabamento de FPS moderno + customização punk) no Blender 5.3 headless.
# - Base sóbria e realista em PBR: alumínio/metal anodizado grafite escuro com edge wear metálico,
#   aço usinado no cano canelado e parafusos, polímero texturizado com poros, borracha fosca,
#   cobre polido na bobina, lente translúcida real na mira holográfica.
# - Mapas PBR assados no Cycles: BaseColor 2048x2048 + Normal Map (Tangent) 1024x1024 (microdetalhes
#   de riscos, poros, ranhuras, vincos e chanfros suaves) + ORM 1024x1024 (AO + Roughness + Metallic).
# - Pinturas/grafites e adesivos por cima usando as peças ilustradas do Artista + adesivo "UV!".
# Uso: blender -b --python scripts/art/build_rifle.py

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
OUT_GLB = os.path.join(OUT_DIR, 'rifle.glb')

ART_DIR = r'C:\Users\patri\OpenBot\Shared\luz-negra\amostras-arte\pecas-webp'


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_smooth_polys(obj):
    mesh = obj.data
    n_polys = len(mesh.polygons)
    if n_polys:
        mesh.polygons.foreach_set('use_smooth', [True] * n_polys)
    mesh.update()


def add_bevel_mod(obj, width=0.0020, segments=2):
    mod = obj.modifiers.new(name='Bevel', type='BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(28.0)
    mod.use_clamp_overlap = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def make_mesh_obj(name, bm, mat, bevel=0.0020, bevel_segs=2):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel_mod(obj, width=bevel, segments=bevel_segs)
    set_smooth_polys(obj)
    return obj


def extrude_profile_yz(name, pts_yz, width_x, mat, x_offset=0.0, bevel=0.0022, bevel_segs=2):
    bm = bmesh.new()
    verts = [bm.verts.new((-width_x / 2.0 + x_offset, y, z)) for (y, z) in pts_yz]
    face = bm.faces.new(verts)
    geom = bmesh.ops.extrude_face_region(bm, geom=[face])
    extruded_verts = [e for e in geom['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=extruded_verts, vec=Vector((width_x, 0.0, 0.0)))
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=bevel_segs)


def make_box(name, size_xyz, loc_xyz, mat, rot_xyz=(0, 0, 0), bevel=0.0018, bevel_segs=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, verts=bm.verts, vec=Vector(size_xyz))
    obj = make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=bevel_segs)
    obj.location = Vector(loc_xyz)
    obj.rotation_euler = rot_xyz
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def make_cyl_axis(name, r1, r2, length, segs, loc_xyz, mat, axis='Y', bevel=0.0010):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r1,
        radius2=r2,
        depth=length,
    )
    if axis == 'Y':
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.radians(-90.0), 3, 'X'))
    elif axis == 'X':
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.radians(90.0), 3, 'Y'))
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(loc_xyz))
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=2)


def make_lathe_y(name, profile_ry, segs, loc_xyz, mat):
    bm = bmesh.new()
    rings = []
    for (r, y) in profile_ry:
        ring = []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            ring.append(bm.verts.new((math.cos(a) * r, y, math.sin(a) * r)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(loc_xyz))
    return make_mesh_obj(name, bm, mat, bevel=0.0)


def make_fluted_barrel(name, length, base_r, flute_depth, flutes, loc_xyz, mat):
    """Cano de aço usinado com canais longitudinais (fluted barrel) para reflexos realistas."""
    bm = bmesh.new()
    segs = flutes * 6
    y_steps = [0.0, 0.015, 0.025, length - 0.025, length - 0.015, length]
    rings = []
    for yi, y in enumerate(y_steps):
        in_flute = 2 <= yi <= 3
        ring = []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            # Onda suave criando canais longitudinais reais
            groove = max(0.0, math.cos(flutes * a) - 0.35) / 0.65 if in_flute else 0.0
            r = base_r - groove * flute_depth
            ring.append(bm.verts.new((math.cos(a) * r, y, math.sin(a) * r)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(loc_xyz))
    return make_mesh_obj(name, bm, mat, bevel=0.0)


def make_torus_y(name, major_r, minor_r, maj_segs, min_segs, loc_xyz, mat):
    bm = bmesh.new()
    rings = []
    for i in range(maj_segs):
        theta = 2.0 * math.pi * i / maj_segs
        ring = []
        for j in range(min_segs):
            phi = 2.0 * math.pi * j / min_segs
            rad = major_r + math.cos(phi) * minor_r
            x = math.cos(theta) * rad
            z = math.sin(theta) * rad
            y = math.sin(phi) * minor_r
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)
    for i in range(maj_segs):
        ni = (i + 1) % maj_segs
        for j in range(min_segs):
            nj = (j + 1) % min_segs
            bm.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(loc_xyz))
    return make_mesh_obj(name, bm, mat, bevel=0.0)


def make_tube_curve(name, pts, radius, mat, res=12, bev_res=4):
    curve = bpy.data.curves.new(name + '_curve', type='CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = radius
    curve.bevel_resolution = bev_res
    curve.use_fill_caps = True
    spline = curve.splines.new('NURBS')
    spline.points.add(len(pts) - 1)
    for i, (x, y, z) in enumerate(pts):
        spline.points[i].co = (x, y, z, 1.0)
    spline.use_endpoint_u = True
    spline.resolution_u = res
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target='MESH')
    obj.select_set(False)
    set_smooth_polys(obj)
    return obj


def make_socket_screw_x(name, loc_xyz, mat_steel, mat_bore, r_outer=0.0044, depth=0.0036):
    """Parafuso Allen / sextavado realista com miolo rebaixado escuro."""
    head = make_cyl_axis(name, r_outer, r_outer * 0.90, depth, 10, loc_xyz, mat_steel, axis='X', bevel=0.0005)
    # Cavidade hexagonal escura no centro do parafuso
    sx = loc_xyz[0] - depth * 0.45 if loc_xyz[0] < 0 else loc_xyz[0] + depth * 0.45
    socket = make_cyl_axis(name + '_hex', r_outer * 0.46, r_outer * 0.46, 0.0014, 6, (sx, loc_xyz[1], loc_xyz[2]), mat_bore, axis='X', bevel=0.0)
    return [head, socket]


# ============================================================================
# PEÇAS ILUSTRADAS DO ARTISTA + ADESIVO "UV!" (decalques PBR sobre o metal)
# ============================================================================
ART_CACHE = {}


def load_art_image(filename):
    if filename not in ART_CACHE:
        path = os.path.join(ART_DIR, filename)
        img = bpy.data.images.load(path, check_existing=True)
        img.colorspace_settings.name = 'sRGB'
        ART_CACHE[filename] = img
    return ART_CACHE[filename]


def get_uv_sticker_image():
    """Gera o adesivo vinil punk 'UV!' em alta resolução (256x128) com borda branca e leve desgaste."""
    if '__uv_sticker__' in ART_CACHE:
        return ART_CACHE['__uv_sticker__']
    w, h = 256, 128
    arr = np.zeros((h, w, 4), dtype=np.float32)
    yy, xx = np.mgrid[0:h, 0:w]
    # Fundo rosa choque vibrante + faixa diagonal escura
    arr[:, :, 0] = 0.98
    arr[:, :, 1] = 0.07
    arr[:, :, 2] = 0.62
    arr[:, :, 3] = 1.0
    # Cantos levemente arredondados (alpha=0 fora)
    cx = np.maximum(0, np.abs(xx - w / 2.0) - (w / 2.0 - 10))
    cy = np.maximum(0, np.abs(yy - h / 2.0) - (h / 2.0 - 10))
    outside = (cx * cx + cy * cy) > 100
    arr[outside, 3] = 0.0
    border = ((xx < 11) | (xx >= w - 11) | (yy < 11) | (yy >= h - 11)) & ~outside
    arr[border, :3] = [0.96, 0.96, 0.98]
    diag = (np.abs((yy - 64) + 0.18 * (xx - 128)) < 28) & ~border & ~outside
    arr[diag, :3] = [0.06, 0.05, 0.11]
    # Letras grossas "UV!" em amarelo-ciano vivo
    ink = np.zeros((h, w), dtype=bool)
    ink[(xx >= 38) & (xx <= 54) & (yy >= 32) & (yy <= 94)] = True
    ink[(xx >= 82) & (xx <= 98) & (yy >= 32) & (yy <= 94)] = True
    ink[(xx >= 38) & (xx <= 98) & (yy >= 32) & (yy <= 48)] = True
    for t in range(62):
        cy_i = 32 + t
        c1 = int(136 - t * 0.34)
        c2 = int(146 + t * 0.34)
        ink[(yy == cy_i) & (xx >= c1 - 8) & (xx <= c1 + 8)] = True
        ink[(yy == cy_i) & (xx >= c2 - 8) & (xx <= c2 + 8)] = True
    ink[(xx >= 198) & (xx <= 214) & (yy >= 54) & (yy <= 96)] = True
    ink[(xx >= 198) & (xx <= 214) & (yy >= 30) & (yy <= 44)] = True
    arr[ink & ~border & ~outside, :3] = [1.0, 0.92, 0.25]

    img = bpy.data.images.new('UVStickerDecal', width=w, height=h, alpha=True)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(arr.ravel())
    img.pack()
    ART_CACHE['__uv_sticker__'] = img
    return img


RIFLE_DECALS = [
    # Lado esquerdo (-X, hero side em primeira pessoa!):
    # 1. Grafite "RUSH" azul/ciano escorrendo pelo corpo anodizado escuro
    {
        'file': '04-rush-subway.webp',
        'side': 'left',
        'u_bounds': (0.112, -0.102),
        'v_bounds': (-0.036, 0.054),
        'kind': 'spray',
    },
    # 2. Tag "ZERO 99" laranja/rosa escorrendo pelo guarda-mão frontal
    {
        'file': '08-tag-zero-99.webp',
        'side': 'left',
        'u_bounds': (0.295, 0.125),
        'v_bounds': (-0.028, 0.048),
        'kind': 'spray',
    },
    # 3. Pantera neon como decalque principal na coronha tática
    {
        'file': '21-pantera-neon.webp',
        'side': 'left',
        'u_bounds': (-0.155, -0.252),
        'v_bounds': (-0.042, 0.046),
        'kind': 'sticker',
    },
    # 4. Coroa neon rosa/âmbar só na face externa esquerda da mira holográfica
    {
        'file': '13-coroa-neon.webp',
        'side': 'left',
        'u_bounds': (-0.072, -0.138),
        'v_bounds': (0.062, 0.114),
        'x_max': -0.016,
        'kind': 'spray',
    },
    # 5. Adesivo vinil "UV!" no poço do carregador (bem legível de perto e em FPS!)
    {
        'file': '__uv_sticker__',
        'side': 'left',
        'u_bounds': (0.095, 0.028),
        'v_bounds': (-0.050, -0.018),
        'kind': 'sticker',
    },
    # Topo (+Z): setas e raios ciano/verde-limão sobre o guarda-mão
    {
        'file': '15-setas-raios.webp',
        'side': 'top',
        'u_bounds': (0.130, 0.300),
        'v_bounds': (-0.036, 0.036),
        'kind': 'spray',
    },
    # Lado direito (+X): "VELOCIDADE" e "V1B3"
    {
        'file': '17-velocidade-wildstyle.webp',
        'side': 'right',
        'u_bounds': (-0.120, 0.115),
        'v_bounds': (-0.028, 0.048),
        'kind': 'spray',
    },
    {
        'file': '05-tag-v1b3.webp',
        'side': 'right',
        'u_bounds': (0.130, 0.285),
        'v_bounds': (-0.026, 0.046),
        'kind': 'spray',
    },
]


def add_decal_projection_nodes(nt, texcoord, geom, decal, base_col_sock, base_rough_sock, base_metal_sock, wear_mask_sock):
    """Projeta pintura/adesivo respeitando normal, alpha, PBR e deixando o desgaste das quinas aparecer levemente."""
    sep_pos = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(texcoord.outputs['Object'], sep_pos.inputs['Vector'])

    sep_nrm = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geom.outputs['Normal'], sep_nrm.inputs['Vector'])

    nrm_mask = nt.nodes.new('ShaderNodeMapRange')
    nrm_mask.clamp = True
    if decal['side'] == 'left':
        neg = nt.nodes.new('ShaderNodeMath')
        neg.operation = 'MULTIPLY'
        neg.inputs[1].default_value = -1.0
        nt.links.new(sep_nrm.outputs['X'], neg.inputs[0])
        nrm_mask.inputs['From Min'].default_value = 0.28
        nrm_mask.inputs['From Max'].default_value = 0.68
        nt.links.new(neg.outputs['Value'], nrm_mask.inputs['Value'])
        u_src, v_src = sep_pos.outputs['Y'], sep_pos.outputs['Z']
    elif decal['side'] == 'right':
        nrm_mask.inputs['From Min'].default_value = 0.28
        nrm_mask.inputs['From Max'].default_value = 0.68
        nt.links.new(sep_nrm.outputs['X'], nrm_mask.inputs['Value'])
        u_src, v_src = sep_pos.outputs['Y'], sep_pos.outputs['Z']
    else:
        nrm_mask.inputs['From Min'].default_value = 0.48
        nrm_mask.inputs['From Max'].default_value = 0.82
        nt.links.new(sep_nrm.outputs['Z'], nrm_mask.inputs['Value'])
        u_src, v_src = sep_pos.outputs['Y'], sep_pos.outputs['X']

    u_map = nt.nodes.new('ShaderNodeMapRange')
    u_map.clamp = False
    u_map.inputs['From Min'].default_value = decal['u_bounds'][0]
    u_map.inputs['From Max'].default_value = decal['u_bounds'][1]
    nt.links.new(u_src, u_map.inputs['Value'])

    v_map = nt.nodes.new('ShaderNodeMapRange')
    v_map.clamp = False
    v_map.inputs['From Min'].default_value = decal['v_bounds'][0]
    v_map.inputs['From Max'].default_value = decal['v_bounds'][1]
    nt.links.new(v_src, v_map.inputs['Value'])

    comb = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(u_map.outputs['Result'], comb.inputs['X'])
    nt.links.new(v_map.outputs['Result'], comb.inputs['Y'])

    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = get_uv_sticker_image() if decal['file'] == '__uv_sticker__' else load_art_image(decal['file'])
    tex.extension = 'CLIP'
    nt.links.new(comb.outputs['Vector'], tex.inputs['Vector'])

    alpha_mul = nt.nodes.new('ShaderNodeMath')
    alpha_mul.operation = 'MULTIPLY'
    nt.links.new(tex.outputs['Alpha'], alpha_mul.inputs[0])
    nt.links.new(nrm_mask.outputs['Result'], alpha_mul.inputs[1])
    alpha_sock = alpha_mul.outputs['Value']

    if 'x_max' in decal:
        x_lt = nt.nodes.new('ShaderNodeMath')
        x_lt.operation = 'LESS_THAN'
        x_lt.inputs[1].default_value = decal['x_max']
        nt.links.new(sep_pos.outputs['X'], x_lt.inputs[0])
        clip = nt.nodes.new('ShaderNodeMath')
        clip.operation = 'MULTIPLY'
        nt.links.new(alpha_sock, clip.inputs[0])
        nt.links.new(x_lt.outputs['Value'], clip.inputs[1])
        alpha_sock = clip.outputs['Value']

    # Tinta spray lasca levemente nas quinas gastas (mostrando o metal vivo embaixo!)
    if wear_mask_sock is not None and decal['kind'] == 'spray':
        inv_wear = nt.nodes.new('ShaderNodeMath')
        inv_wear.operation = 'SUBTRACT'
        inv_wear.inputs[0].default_value = 1.0
        nt.links.new(wear_mask_sock, inv_wear.inputs[1])
        chipped = nt.nodes.new('ShaderNodeMath')
        chipped.operation = 'MULTIPLY'
        nt.links.new(alpha_sock, chipped.inputs[0])
        nt.links.new(inv_wear.outputs['Value'], chipped.inputs[1])
        alpha_sock = chipped.outputs['Value']

    col_mix = nt.nodes.new('ShaderNodeMix')
    col_mix.data_type = 'RGBA'
    nt.links.new(alpha_sock, col_mix.inputs['Factor'])
    nt.links.new(base_col_sock, col_mix.inputs['A'])
    nt.links.new(tex.outputs['Color'], col_mix.inputs['B'])

    # Tinta spray é acetinada (rough 0.42), adesivo vinil é mais liso (rough 0.24), ambos não-metálicos
    target_rough = 0.24 if decal['kind'] == 'sticker' else 0.42
    rough_mix = nt.nodes.new('ShaderNodeMix')
    rough_mix.data_type = 'FLOAT'
    rough_mix.inputs['B'].default_value = target_rough
    nt.links.new(alpha_sock, rough_mix.inputs['Factor'])
    nt.links.new(base_rough_sock, rough_mix.inputs['A'])

    metal_mix = nt.nodes.new('ShaderNodeMix')
    metal_mix.data_type = 'FLOAT'
    metal_mix.inputs['B'].default_value = 0.04
    nt.links.new(alpha_sock, metal_mix.inputs['Factor'])
    nt.links.new(base_metal_sock, metal_mix.inputs['A'])

    return col_mix.outputs['Result'], rough_mix.outputs['Result'], metal_mix.outputs['Result']


# ============================================================================
# MATERIAIS PBR DE FPS MODERNO (com microdetalhes no Normal Map + Edge Wear + AO)
# ============================================================================
def build_modern_pbr_material(
    name,
    base_color,
    edge_wear_color,
    metallic=0.88,
    roughness=0.34,
    edge_wear_strength=0.65,
    bump_kind='brushed_metal',
    bump_strength=0.32,
    receive_decals=False,
    tape_mode=None,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    texcoord = nt.nodes.new('ShaderNodeTexCoord')
    geom = nt.nodes.new('ShaderNodeNewGeometry')

    # --- 1. Microdetalhe procedural de superfície (para Cor, Rugosidade E Normal Map!) ---
    micro_map = nt.nodes.new('ShaderNodeMapping')
    if bump_kind == 'brushed_metal':
        micro_map.inputs['Scale'].default_value = (5.0, 0.55, 5.0)
        scale_val = 90.0
    elif bump_kind == 'polymer_stipple':
        micro_map.inputs['Scale'].default_value = (1.0, 1.0, 1.0)
        scale_val = 280.0
    elif bump_kind == 'rubber_rib':
        micro_map.inputs['Scale'].default_value = (1.0, 1.0, 4.0)
        scale_val = 190.0
    else:  # tape / copper
        micro_map.inputs['Scale'].default_value = (2.5, 0.8, 2.5)
        scale_val = 70.0
    nt.links.new(texcoord.outputs['Object'], micro_map.inputs['Vector'])

    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = scale_val
    noise.inputs['Detail'].default_value = 10.0
    noise.inputs['Roughness'].default_value = 0.68
    nt.links.new(micro_map.outputs['Vector'], noise.inputs['Vector'])

    # Riscos finos metálicos (arranhões direcionais)
    scratch_map = nt.nodes.new('ShaderNodeMapping')
    scratch_map.inputs['Scale'].default_value = (14.0, 1.4, 14.0)
    scratch_map.inputs['Rotation'].default_value = (0.25, 0.12, 0.35)
    nt.links.new(texcoord.outputs['Object'], scratch_map.inputs['Vector'])
    scratches = nt.nodes.new('ShaderNodeTexNoise')
    scratches.inputs['Scale'].default_value = 26.0
    scratches.inputs['Detail'].default_value = 6.0
    nt.links.new(scratch_map.outputs['Vector'], scratches.inputs['Vector'])

    scratch_ramp = nt.nodes.new('ShaderNodeValToRGB')
    scratch_ramp.color_ramp.elements[0].position = 0.68
    scratch_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    scratch_ramp.color_ramp.elements[1].position = 0.78
    scratch_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(scratches.outputs['Fac'], scratch_ramp.inputs['Fac'])

    # Cor base sóbria com microvariação de usinagem
    col_var = nt.nodes.new('ShaderNodeMix')
    col_var.data_type = 'RGBA'
    col_var.inputs['A'].default_value = (base_color[0] * 0.80, base_color[1] * 0.80, base_color[2] * 0.82, 1.0)
    col_var.inputs['B'].default_value = (min(1.0, base_color[0] * 1.24), min(1.0, base_color[1] * 1.24), min(1.0, base_color[2] * 1.26), 1.0)
    nt.links.new(noise.outputs['Fac'], col_var.inputs['Factor'])
    col_sock = col_var.outputs['Result']

    # Bump height source
    bump_height_sock = noise.outputs['Fac']
    if bump_kind == 'polymer_stipple':
        vor = nt.nodes.new('ShaderNodeTexVoronoi')
        vor.inputs['Scale'].default_value = 340.0
        nt.links.new(texcoord.outputs['Object'], vor.inputs['Vector'])
        bump_height_sock = vor.outputs['Distance']
    elif bump_kind == 'brushed_metal':
        comb_h = nt.nodes.new('ShaderNodeMix')
        comb_h.data_type = 'FLOAT'
        comb_h.inputs['Factor'].default_value = 0.45
        nt.links.new(noise.outputs['Fac'], comb_h.inputs['A'])
        nt.links.new(scratch_ramp.outputs['Color'], comb_h.inputs['B'])
        bump_height_sock = comb_h.outputs['Result']

    # Fita de perigo ou fita isolante com relevo real de voltas no Normal Map
    if tape_mode == 'hazard':
        tmap = nt.nodes.new('ShaderNodeMapping')
        tmap.inputs['Rotation'].default_value = (0.62, 0.0, 0.35)
        nt.links.new(texcoord.outputs['Object'], tmap.inputs['Vector'])
        wave = nt.nodes.new('ShaderNodeTexWave')
        wave.wave_type = 'BANDS'
        wave.bands_direction = 'DIAGONAL'
        wave.inputs['Scale'].default_value = 24.0
        wave.inputs['Distortion'].default_value = 0.7
        nt.links.new(tmap.outputs['Vector'], wave.inputs['Vector'])
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position = 0.46
        ramp.color_ramp.elements[0].color = (0.018, 0.018, 0.022, 1.0)
        ramp.color_ramp.elements[1].position = 0.52
        ramp.color_ramp.elements[1].color = (0.86, 0.55, 0.025, 1.0)
        nt.links.new(wave.outputs['Fac'], ramp.inputs['Fac'])
        col_sock = ramp.outputs['Color']

        wrap_wave = nt.nodes.new('ShaderNodeTexWave')
        wrap_wave.wave_type = 'BANDS'
        wrap_wave.bands_direction = 'Z'
        wrap_wave.inputs['Scale'].default_value = 42.0
        wrap_wave.inputs['Distortion'].default_value = 1.2
        nt.links.new(texcoord.outputs['Object'], wrap_wave.inputs['Vector'])
        bump_height_sock = wrap_wave.outputs['Fac']
    elif tape_mode == 'black_tape':
        wrap_wave = nt.nodes.new('ShaderNodeTexWave')
        wrap_wave.wave_type = 'BANDS'
        wrap_wave.bands_direction = 'Z'
        wrap_wave.inputs['Scale'].default_value = 45.0
        wrap_wave.inputs['Distortion'].default_value = 1.1
        nt.links.new(texcoord.outputs['Object'], wrap_wave.inputs['Vector'])
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position = 0.18
        ramp.color_ramp.elements[0].color = (0.014, 0.014, 0.018, 1.0)
        ramp.color_ramp.elements[1].position = 0.84
        ramp.color_ramp.elements[1].color = (0.042, 0.042, 0.050, 1.0)
        nt.links.new(wrap_wave.outputs['Fac'], ramp.inputs['Fac'])
        col_sock = ramp.outputs['Color']
        bump_height_sock = wrap_wave.outputs['Fac']

    # --- 2. Rugosidade e metalicidade variadas por microdesgaste ---
    rough_map = nt.nodes.new('ShaderNodeMapRange')
    rough_map.clamp = True
    rough_map.inputs['To Min'].default_value = max(0.12, roughness - 0.12)
    rough_map.inputs['To Max'].default_value = min(0.95, roughness + 0.14)
    nt.links.new(noise.outputs['Fac'], rough_map.inputs['Value'])
    rough_sock = rough_map.outputs['Result']

    metal_val = nt.nodes.new('ShaderNodeValue')
    metal_val.outputs[0].default_value = metallic
    metal_sock = metal_val.outputs[0]

    # --- 3. Edge Wear metálico realista nas bordas + chanfros suaves no Normal Map ---
    bevel_node = nt.nodes.new('ShaderNodeBevel')
    bevel_node.samples = 8
    bevel_node.inputs['Radius'].default_value = 0.0032

    wear_mask_sock = None
    if edge_wear_strength > 0.0:
        dot = nt.nodes.new('ShaderNodeVectorMath')
        dot.operation = 'DOT_PRODUCT'
        nt.links.new(bevel_node.outputs['Normal'], dot.inputs[0])
        nt.links.new(geom.outputs['Normal'], dot.inputs[1])

        inv = nt.nodes.new('ShaderNodeMath')
        inv.operation = 'SUBTRACT'
        inv.inputs[0].default_value = 1.0
        nt.links.new(dot.outputs['Value'], inv.inputs[1])

        wear_noise = nt.nodes.new('ShaderNodeTexNoise')
        wear_noise.inputs['Scale'].default_value = 95.0
        wear_noise.inputs['Detail'].default_value = 6.0
        nt.links.new(texcoord.outputs['Object'], wear_noise.inputs['Vector'])

        wear_mul = nt.nodes.new('ShaderNodeMath')
        wear_mul.operation = 'MULTIPLY'
        nt.links.new(inv.outputs['Value'], wear_mul.inputs[0])
        nt.links.new(wear_noise.outputs['Fac'], wear_mul.inputs[1])

        wear_ramp = nt.nodes.new('ShaderNodeValToRGB')
        wear_ramp.color_ramp.elements[0].position = 0.010
        wear_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        wear_ramp.color_ramp.elements[1].position = 0.055
        wear_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        nt.links.new(wear_mul.outputs['Value'], wear_ramp.inputs['Fac'])

        wear_scale = nt.nodes.new('ShaderNodeMath')
        wear_scale.operation = 'MULTIPLY'
        wear_scale.inputs[1].default_value = edge_wear_strength
        nt.links.new(wear_ramp.outputs['Color'], wear_scale.inputs[0])
        wear_mask_sock = wear_scale.outputs['Value']

        # Borda gasta revela alumínio/aço vivo brilhante
        wear_col = nt.nodes.new('ShaderNodeMix')
        wear_col.data_type = 'RGBA'
        wear_col.inputs['B'].default_value = edge_wear_color
        nt.links.new(wear_mask_sock, wear_col.inputs['Factor'])
        nt.links.new(col_sock, wear_col.inputs['A'])
        col_sock = wear_col.outputs['Result']

        wear_r = nt.nodes.new('ShaderNodeMix')
        wear_r.data_type = 'FLOAT'
        wear_r.inputs['B'].default_value = 0.18
        nt.links.new(wear_mask_sock, wear_r.inputs['Factor'])
        nt.links.new(rough_sock, wear_r.inputs['A'])
        rough_sock = wear_r.outputs['Result']

        wear_m = nt.nodes.new('ShaderNodeMix')
        wear_m.data_type = 'FLOAT'
        wear_m.inputs['B'].default_value = 0.96
        nt.links.new(wear_mask_sock, wear_m.inputs['Factor'])
        nt.links.new(metal_sock, wear_m.inputs['A'])
        metal_sock = wear_m.outputs['Result']

    # --- 4. Grafites, respingos e adesivos ("UV!" + peças do Artista) por cima ---
    if receive_decals:
        for decal in RIFLE_DECALS:
            col_sock, rough_sock, metal_sock = add_decal_projection_nodes(
                nt, texcoord, geom, decal, col_sock, rough_sock, metal_sock, wear_mask_sock
            )

    # --- 5. Normal Map combinando chanfro suave (Bevel) + micro-relevo (Bump) ---
    bump_node = nt.nodes.new('ShaderNodeBump')
    bump_node.inputs['Strength'].default_value = bump_strength
    bump_node.inputs['Distance'].default_value = 0.0018
    nt.links.new(bump_height_sock, bump_node.inputs['Height'])
    nt.links.new(bevel_node.outputs['Normal'], bump_node.inputs['Normal'])
    nt.links.new(bump_node.outputs['Normal'], bsdf.inputs['Normal'])

    # --- 6. Ambient Occlusion sutil no BaseColor (e também será assado separado no ORM Red!) ---
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 20
    ao.inputs['Distance'].default_value = 0.042
    ao_ramp = nt.nodes.new('ShaderNodeValToRGB')
    ao_ramp.color_ramp.elements[0].position = 0.12
    ao_ramp.color_ramp.elements[0].color = (0.36, 0.36, 0.40, 1.0)
    ao_ramp.color_ramp.elements[1].position = 0.88
    ao_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(ao.outputs['AO'], ao_ramp.inputs['Fac'])

    ao_col = nt.nodes.new('ShaderNodeMix')
    ao_col.data_type = 'RGBA'
    ao_col.blend_type = 'MULTIPLY'
    ao_col.inputs['Factor'].default_value = 0.65
    nt.links.new(col_sock, ao_col.inputs['A'])
    nt.links.new(ao_ramp.outputs['Color'], ao_col.inputs['B'])

    nt.links.new(ao_col.outputs['Result'], bsdf.inputs['Base Color'])
    nt.links.new(rough_sock, bsdf.inputs['Roughness'])
    nt.links.new(metal_sock, bsdf.inputs['Metallic'])
    return mat


def build_neon_material():
    mat = bpy.data.materials.new(name='NeonCharge')
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (0.04, 0.04, 0.05, 1.0)
        bsdf.inputs['Emission Color'].default_value = (0.0, 0.9, 1.0, 1.0)
        bsdf.inputs['Emission Strength'].default_value = 2.4
        bsdf.inputs['Roughness'].default_value = 0.25
    return mat


def build_optic_glass_material():
    mat = bpy.data.materials.new(name='OpticGlass')
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (0.08, 0.32, 0.48, 1.0)
        bsdf.inputs['Roughness'].default_value = 0.06
        bsdf.inputs['Metallic'].default_value = 0.15
        bsdf.inputs['Alpha'].default_value = 0.26
    return mat


# ============================================================================
# GEOMETRIA DE FPS MODERNO DO RIFLE CINÉTICO
# ============================================================================
def build_rifle_geometry():
    # Paleta sóbria com metal mais liso (rugosidade menor) para refletir bem as cores neon das zonas!
    m_gunmetal = build_modern_pbr_material(
        'AnodizedGraphite',
        base_color=(0.028, 0.030, 0.038, 1.0),
        edge_wear_color=(0.62, 0.65, 0.72, 1.0),
        metallic=0.92,
        roughness=0.23,
        edge_wear_strength=0.72,
        bump_kind='brushed_metal',
        bump_strength=0.24,
        receive_decals=True,
    )
    m_alloy = build_modern_pbr_material(
        'DarkTitaniumAlloy',
        base_color=(0.075, 0.080, 0.095, 1.0),
        edge_wear_color=(0.76, 0.79, 0.86, 1.0),
        metallic=0.94,
        roughness=0.19,
        edge_wear_strength=0.75,
        bump_kind='brushed_metal',
        bump_strength=0.22,
        receive_decals=True,
    )
    m_steel = build_modern_pbr_material(
        'MachinedSteel',
        base_color=(0.42, 0.45, 0.52, 1.0),
        edge_wear_color=(0.88, 0.90, 0.96, 1.0),
        metallic=0.98,
        roughness=0.15,
        edge_wear_strength=0.50,
        bump_kind='brushed_metal',
        bump_strength=0.18,
        receive_decals=False,
    )
    m_polymer = build_modern_pbr_material(
        'TexturedPolymer',
        base_color=(0.016, 0.017, 0.021, 1.0),
        edge_wear_color=(0.12, 0.12, 0.15, 1.0),
        metallic=0.04,
        roughness=0.78,
        edge_wear_strength=0.28,
        bump_kind='polymer_stipple',
        bump_strength=0.45,
        receive_decals=True,
    )
    m_rubber = build_modern_pbr_material(
        'GripRubber',
        base_color=(0.012, 0.012, 0.015, 1.0),
        edge_wear_color=(0.06, 0.06, 0.08, 1.0),
        metallic=0.02,
        roughness=0.88,
        edge_wear_strength=0.10,
        bump_kind='rubber_rib',
        bump_strength=0.42,
        receive_decals=False,
    )
    m_bore = build_modern_pbr_material(
        'BoreDark',
        base_color=(0.004, 0.004, 0.005, 1.0),
        edge_wear_color=(0.01, 0.01, 0.01, 1.0),
        metallic=0.2,
        roughness=0.94,
        edge_wear_strength=0.0,
        bump_strength=0.05,
    )
    m_copper = build_modern_pbr_material(
        'PolishedCopper',
        base_color=(0.78, 0.30, 0.08, 1.0),
        edge_wear_color=(1.0, 0.74, 0.40, 1.0),
        metallic=0.98,
        roughness=0.16,
        edge_wear_strength=0.40,
        bump_kind='copper',
        bump_strength=0.14,
    )
    m_brass = build_modern_pbr_material(
        'MachinedBrass',
        base_color=(0.74, 0.54, 0.14, 1.0),
        edge_wear_color=(0.98, 0.84, 0.42, 1.0),
        metallic=0.94,
        roughness=0.24,
        edge_wear_strength=0.35,
        bump_kind='brushed_metal',
        bump_strength=0.16,
    )
    m_hazard = build_modern_pbr_material(
        'HazardTape',
        base_color=(0.5, 0.5, 0.5, 1.0),
        edge_wear_color=(0.80, 0.68, 0.40, 1.0),
        metallic=0.04,
        roughness=0.50,
        edge_wear_strength=0.15,
        bump_strength=0.48,
        tape_mode='hazard',
    )
    m_black_tape = build_modern_pbr_material(
        'ElectricalTape',
        base_color=(0.02, 0.02, 0.025, 1.0),
        edge_wear_color=(0.12, 0.12, 0.15, 1.0),
        metallic=0.04,
        roughness=0.46,
        edge_wear_strength=0.15,
        bump_strength=0.52,
        tape_mode='black_tape',
    )
    m_glass = build_optic_glass_material()
    m_neon = build_neon_material()

    body_objs = []
    glass_objs = []
    neon_objs = []

    # --- 1. UPPER RECEIVER USINADO CNC (grafite anodizado escuro) ---
    body_objs.append(
        extrude_profile_yz(
            'UpperReceiver',
            [
                (-0.168, 0.002),
                (-0.154, 0.048),
                (-0.085, 0.056),
                (0.122, 0.054),
                (0.132, 0.040),
                (0.132, -0.008),
                (-0.150, -0.012),
            ],
            0.052,
            m_gunmetal,
            bevel=0.0024,
        )
    )
    # Alavanca traseira de manejo (T-handle) sob o trilho
    body_objs.append(make_box('RearChargingLatch', (0.036, 0.016, 0.010), (0.0, -0.162, 0.044), m_steel, bevel=0.0015))

    # --- 2. LOWER RECEIVER + POÇO DO CARREGADOR + PINOS E SELETOR ---
    body_objs.append(
        extrude_profile_yz(
            'LowerReceiver',
            [
                (-0.144, -0.008),
                (0.118, -0.006),
                (0.122, -0.034),
                (0.095, -0.055),
                (0.022, -0.053),
                (-0.004, -0.032),
                (-0.134, -0.032),
            ],
            0.046,
            m_alloy,
            bevel=0.0022,
        )
    )
    # Borda alargada (flared magwell lip) + trava do carregador
    body_objs.append(make_box('MagwellLip', (0.051, 0.078, 0.009), (0.0, 0.059, -0.053), m_gunmetal, bevel=0.0018))
    # Chapa lateral usinada esquerda (-X) com rebaixos — onde entra o grafite "RUSH"
    body_objs.append(
        extrude_profile_yz(
            'SideArmorPlateL',
            [
                (-0.126, -0.004),
                (-0.118, 0.044),
                (0.106, 0.042),
                (0.112, -0.010),
                (-0.096, -0.014),
            ],
            0.007,
            m_alloy,
            x_offset=-0.0285,
            bevel=0.0016,
        )
    )
    # Lado direito: janela de ejeção com ferrolho prateado interno + defletor + forward assist
    body_objs.append(make_box('EjectionRecess', (0.006, 0.070, 0.022), (0.025, -0.002, 0.022), m_bore, bevel=0.0008))
    body_objs.append(make_box('BoltCarrier', (0.004, 0.058, 0.016), (0.023, 0.002, 0.022), m_steel, bevel=0.001))
    body_objs.append(make_box('ShellDeflector', (0.013, 0.018, 0.022), (0.030, -0.050, 0.022), m_gunmetal, bevel=0.002))
    body_objs.append(make_cyl_axis('ForwardAssist', 0.007, 0.0085, 0.024, 12, (0.028, -0.095, 0.014), m_steel, axis='Y', bevel=0.001))

    # Pinos de desmontagem (takedown/pivot) + seletor de tiro + alavanca lateral esquerda
    body_objs.append(make_cyl_axis('PivotPinFront', 0.0052, 0.0052, 0.052, 12, (0.0, 0.098, -0.014), m_steel, axis='X', bevel=0.0008))
    body_objs.append(make_cyl_axis('TakedownPinRear', 0.0052, 0.0052, 0.052, 12, (0.0, -0.118, -0.014), m_steel, axis='X', bevel=0.0008))
    body_objs.append(make_box('FireSelector', (0.008, 0.020, 0.007), (-0.031, -0.074, -0.014), m_steel, rot_xyz=(0.42, 0.0, 0.0), bevel=0.0012))
    body_objs.append(make_box('SideChargingHandle', (0.028, 0.013, 0.010), (-0.038, 0.074, 0.032), m_steel, bevel=0.0016))

    # --- 3. GUARDA-MÃO TÁTICO M-LOK COM TUBO DE GÁS INTERNO VISÍVEL ---
    body_objs.append(
        extrude_profile_yz(
            'HandguardMain',
            [
                (0.116, -0.018),
                (0.122, 0.046),
                (0.304, 0.044),
                (0.324, 0.024),
                (0.308, -0.018),
                (0.222, -0.026),
                (0.126, -0.024),
            ],
            0.056,
            m_gunmetal,
            bevel=0.0024,
        )
    )
    # Rasgos M-LOK escuros + bloco e tubo de gás prateados aparecendo dentro dos rasgos
    for i in range(4):
        yy = 0.148 + i * 0.039
        body_objs.append(make_box(f'MLokSlot_{i}', (0.060, 0.023, 0.0085), (0.0, yy, 0.010), m_bore, bevel=0.0006))
    body_objs.append(make_cyl_axis('InnerGasTube', 0.0055, 0.0055, 0.21, 10, (0.0, 0.215, 0.030), m_steel, axis='Y', bevel=0.0))
    body_objs.append(
        extrude_profile_yz(
            'AngledHandstop',
            [(0.244, -0.024), (0.290, -0.024), (0.280, -0.048), (0.260, -0.048)],
            0.026,
            m_polymer,
            bevel=0.002,
        )
    )
    # Fita isolante preta enrolada firme na junção do guarda-mão
    body_objs.append(
        make_box('HandguardTape', (0.061, 0.028, 0.066), (0.0, 0.122, 0.012), m_black_tape, rot_xyz=(0.04, 0.03, 0.0), bevel=0.0026)
    )

    # --- 4. CANO DE AÇO CANELADO (FLUTED BARREL) + BLOCO DE GÁS + COMPENSADOR TÁTICO ---
    body_objs.append(make_fluted_barrel('FlutedBarrel', 0.165, 0.0145, 0.0026, 6, (0.0, 0.305, 0.014), m_steel))
    body_objs.append(make_cyl_axis('GasBlockCollar', 0.019, 0.019, 0.024, 16, (0.0, 0.335, 0.014), m_gunmetal, axis='Y', bevel=0.0012))
    body_objs.append(make_cyl_axis('MuzzleThreadCollar', 0.0165, 0.0165, 0.014, 16, (0.0, 0.464, 0.014), m_brass, axis='Y', bevel=0.0010))
    # Compensador CNC de 2 câmaras com rasgos laterais e topo perfurado
    body_objs.append(
        extrude_profile_yz(
            'MuzzleBrake',
            [
                (0.468, -0.004),
                (0.473, 0.032),
                (0.542, 0.030),
                (0.548, 0.020),
                (0.548, 0.006),
                (0.542, -0.002),
            ],
            0.035,
            m_gunmetal,
            bevel=0.0020,
        )
    )
    for py in (0.490, 0.518):
        body_objs.append(make_box(f'MuzzlePort_{py}', (0.039, 0.013, 0.015), (0.0, py, 0.014), m_bore, bevel=0.0006))
        body_objs.append(make_cyl_axis(f'MuzzleTopVent_{py}', 0.004, 0.004, 0.010, 8, (0.0, py, 0.030), m_bore, axis='Z', bevel=0.0))
    body_objs.append(make_cyl_axis('MuzzleBore', 0.010, 0.010, 0.024, 16, (0.0, 0.542, 0.014), m_bore, axis='Y', bevel=0.0))

    # --- 5. CORONHA TÁTICA COM APOIO DE BOCHECHA, TRAVA E SOLEIRA EMBORRACHADA ---
    body_objs.append(
        extrude_profile_yz(
            'TacticalStock',
            [
                (-0.152, 0.046),
                (-0.274, 0.042),
                (-0.292, -0.058),
                (-0.246, -0.062),
                (-0.232, -0.016),
                (-0.152, -0.008),
            ],
            0.044,
            m_polymer,
            bevel=0.0026,
        )
    )
    body_objs.append(make_box('CheekRiser', (0.046, 0.104, 0.013), (0.0, -0.212, 0.050), m_rubber, bevel=0.0026))
    body_objs.append(make_box('StockStrut', (0.024, 0.106, 0.015), (0.0, -0.198, -0.036), m_steel, rot_xyz=(0.24, 0.0, 0.0), bevel=0.0018))
    body_objs.append(make_box('StockLatch', (0.018, 0.042, 0.012), (0.0, -0.215, -0.048), m_alloy, rot_xyz=(0.24, 0.0, 0.0), bevel=0.0015))
    body_objs.append(make_box('RubberButtpad', (0.048, 0.018, 0.104), (0.0, -0.292, -0.009), m_rubber, bevel=0.0030))
    body_objs.append(make_box('StockTape', (0.049, 0.030, 0.052), (0.0, -0.268, 0.012), m_hazard, rot_xyz=(-0.06, 0.04, 0.0), bevel=0.0022))

    # --- 6. TRILHO PICATINNY CONTÍNUO + MIRA HOLOGRÁFICA REALISTA COM LENTE TRANSLÚCIDA ---
    body_objs.append(make_box('TopRailBase', (0.024, 0.436, 0.007), (0.0, 0.082, 0.057), m_gunmetal, bevel=0.0010))
    for i in range(22):
        yy = -0.128 + i * 0.0195
        body_objs.append(make_box(f'PicTooth_{i}', (0.027, 0.0095, 0.0055), (0.0, yy, 0.062), m_gunmetal, bevel=0.0007))

    # Mira holográfica com capuz chanfrado, torres de ajuste de aço/latão e trava rápida QD
    body_objs.append(make_box('OpticMount', (0.038, 0.088, 0.012), (0.0, -0.104, 0.068), m_alloy, bevel=0.0018))
    body_objs.append(make_box('OpticQDLever', (0.007, 0.028, 0.009), (-0.022, -0.104, 0.067), m_steel, bevel=0.0012))
    body_objs.append(make_box('OpticHoodL', (0.007, 0.068, 0.042), (-0.020, -0.106, 0.092), m_gunmetal, rot_xyz=(0.0, 0.07, 0.0), bevel=0.0016))
    body_objs.append(make_box('OpticHoodR', (0.007, 0.068, 0.042), (0.020, -0.106, 0.092), m_gunmetal, rot_xyz=(0.0, -0.07, 0.0), bevel=0.0016))
    body_objs.append(make_box('OpticHoodTop', (0.040, 0.064, 0.007), (0.0, -0.106, 0.114), m_alloy, bevel=0.0016))
    # Torres de ajuste na lateral direita e topo
    body_objs.append(make_cyl_axis('OpticDialTop', 0.0065, 0.0065, 0.007, 12, (0.0, -0.095, 0.120), m_brass, axis='Z', bevel=0.0008))
    body_objs.append(make_cyl_axis('OpticDialSide', 0.0065, 0.0065, 0.007, 12, (0.025, -0.095, 0.090), m_brass, axis='X', bevel=0.0008))
    # Lente de vidro translúcido separada (material OpticGlass)
    glass_objs.append(make_box('OpticGlassLens', (0.032, 0.0025, 0.032), (0.0, -0.104, 0.092), m_glass, bevel=0.0))

    # --- 7. BOBINA DE COBRE POLIDO + NÚCLEO + CONECTORES DE LATÃO + CABO TRANÇADO ---
    body_objs.append(make_box('CoilCradle', (0.038, 0.088, 0.013), (0.0, -0.002, 0.064), m_alloy, bevel=0.0018))
    body_objs.append(make_cyl_axis('CoilInnerCore', 0.0095, 0.0095, 0.082, 14, (0.0, -0.002, 0.076), m_gunmetal, axis='Y', bevel=0.001))
    for i in range(6):
        body_objs.append(make_torus_y(f'CopperCoil_{i}', 0.0145, 0.0040, 20, 10, (0.0, -0.032 + i * 0.0118, 0.076), m_copper))
    # Terminais de latão + cabo grosso de borracha entrando na lateral esquerda
    body_objs.append(make_cyl_axis('CableFittingA', 0.007, 0.007, 0.012, 8, (-0.018, -0.028, 0.075), m_brass, axis='X', bevel=0.0008))
    body_objs.append(make_cyl_axis('CableFittingB', 0.007, 0.007, 0.012, 8, (-0.032, 0.080, 0.038), m_brass, axis='X', bevel=0.0008))
    body_objs.append(
        make_tube_curve(
            'PowerCable',
            [
                (-0.018, -0.028, 0.075),
                (-0.041, -0.012, 0.064),
                (-0.043, 0.038, 0.036),
                (-0.032, 0.080, 0.038),
            ],
            0.0046,
            m_rubber,
        )
    )
    body_objs.append(make_box('NeonClampRear', (0.026, 0.016, 0.022), (0.0, 0.072, 0.071), m_steel, bevel=0.0018))
    body_objs.append(make_box('NeonClampFront', (0.026, 0.016, 0.022), (0.0, 0.280, 0.069), m_steel, bevel=0.0018))

    # --- 8. CARREGADOR CURVO COM NERVURAS + EMPUNHADURA ERGONÔMICA + GUARDA-MATO ---
    body_objs.append(
        extrude_profile_yz(
            'CurvedMag',
            [
                (0.032, -0.040),
                (0.090, -0.040),
                (0.112, -0.152),
                (0.052, -0.162),
            ],
            0.032,
            m_polymer,
            bevel=0.0024,
        )
    )
    # Nervuras horizontais reais no carregador
    for i in range(3):
        rz = -0.070 - i * 0.024
        ry = 0.066 + i * 0.005
        body_objs.append(make_box(f'MagRib_{i}', (0.035, 0.056, 0.0055), (0.0, ry, rz), m_polymer, rot_xyz=(-0.18, 0.0, 0.0), bevel=0.0012))
    body_objs.append(make_box('MagTape', (0.037, 0.064, 0.028), (0.0, 0.078, -0.118), m_hazard, rot_xyz=(-0.18, 0.0, 0.0), bevel=0.0022))
    body_objs.append(make_box('MagFloorplate', (0.038, 0.066, 0.011), (0.0, 0.084, -0.157), m_alloy, rot_xyz=(-0.15, 0.0, 0.0), bevel=0.0018))

    # Empunhadura tática + lombada emborrachada traseira
    body_objs.append(
        extrude_profile_yz(
            'PistolGrip',
            [
                (-0.064, -0.024),
                (-0.106, -0.024),
                (-0.136, -0.142),
                (-0.094, -0.148),
                (-0.072, -0.066),
            ],
            0.036,
            m_polymer,
            bevel=0.0032,
        )
    )
    body_objs.append(make_box('GripBackstrap', (0.032, 0.012, 0.095), (0.0, -0.123, -0.084), m_rubber, rot_xyz=(-0.22, 0.0, 0.0), bevel=0.0024))
    body_objs.append(make_box('GripTape', (0.041, 0.044, 0.034), (0.0, -0.104, -0.088), m_hazard, rot_xyz=(-0.22, 0.0, 0.0), bevel=0.0025))
    body_objs.append(
        make_tube_curve(
            'TriggerGuard',
            [
                (0.0, -0.068, -0.028),
                (0.0, -0.058, -0.066),
                (0.0, -0.004, -0.068),
                (0.0, 0.016, -0.032),
            ],
            0.0035,
            m_alloy,
        )
    )
    body_objs.append(make_box('Trigger', (0.007, 0.008, 0.024), (0.0, -0.036, -0.045), m_steel, rot_xyz=(0.28, 0.0, 0.0), bevel=0.0012))

    # --- 9. PARAFUSOS ALLEN METÁLICOS REAIS COM MIOLO VAZADO ---
    screw_locs = [
        (-0.033, -0.114, 0.036),
        (-0.033, -0.114, -0.004),
        (-0.033, 0.096, 0.036),
        (-0.033, 0.096, -0.004),
        (-0.030, 0.160, 0.038),
        (-0.030, 0.278, 0.036),
        (-0.028, -0.146, 0.036),
        (-0.028, -0.146, 0.002),
    ]
    for idx, loc in enumerate(screw_locs):
        body_objs.extend(make_socket_screw_x(f'AllenScrew_{idx}', loc, m_steel, m_bore))

    # --- 10. PEÇAS NEON CIANO (material separado NeonCharge, acende com a Carga!) ---
    neon_objs.append(make_cyl_axis('NeonTopTube', 0.0080, 0.0080, 0.244, 14, (0.0, 0.176, 0.077), m_neon, axis='Y', bevel=0.0014))
    neon_objs.append(make_box('NeonSideStripL', (0.006, 0.162, 0.007), (-0.0305, 0.208, 0.036), m_neon, bevel=0.0014))
    neon_objs.append(make_box('NeonSideStripR', (0.006, 0.162, 0.007), (0.0305, 0.208, 0.036), m_neon, bevel=0.0014))
    neon_objs.append(make_box('NeonSightBar', (0.020, 0.006, 0.0055), (0.0, -0.142, 0.074), m_neon, bevel=0.0010))
    neon_objs.append(make_box('NeonReticleDot', (0.0036, 0.0036, 0.0036), (0.0, -0.104, 0.092), m_neon, bevel=0.0006))

    return body_objs, glass_objs, neon_objs


# ============================================================================
# MÃOS E ANTEBRAÇOS CYBERPUNK NEON (jaqueta técnica refletiva, placas metálicas
# cibernéticas no antebraço, juntas mecânicas no punho, faixas de LED, luvas
# táticas blindadas com costuras luminosas e dedos anatômicos bem modelados)
# ============================================================================
def make_limb_segment(name, p0, p1, r0, r1, segs, mat, squash_x=1.0, squash_z=1.0):
    """Segmento anatômico suave entre dois pontos 3D com extremidades arredondadas."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    dv = v1 - v0
    length = max(1e-5, dv.length)
    bm = bmesh.new()
    rings_spec = [
        (0.0, r0 * 0.35),
        (0.08, r0 * 0.90),
        (0.24, r0),
        (0.76, r1),
        (0.92, r1 * 0.90),
        (1.0, r1 * 0.35),
    ]
    rings = []
    for (t, r) in rings_spec:
        y = t * length
        ring = []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            ring.append(bm.verts.new((math.cos(a) * r * squash_x, y, math.sin(a) * r * squash_z)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        ra, rb = rings[k], rings[k + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((ra[i], ra[ni], rb[ni], rb[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

    quat = Vector((0, 1, 0)).rotation_difference(dv.normalized())
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=quat.to_matrix())
    bmesh.ops.translate(bm, verts=bm.verts, vec=v0)
    return make_mesh_obj(name, bm, mat, bevel=0.0)


def make_oriented_plate(name, p0, p1, offset_local, size_xyz, mat, bevel=0.0018):
    """Placa metálica ou tira de LED alinhada exatamente ao eixo do antebraço/punho."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    dv = v1 - v0
    mid = (v0 + v1) * 0.5
    quat = Vector((0, 1, 0)).rotation_difference(dv.normalized())
    rot_m = quat.to_matrix()

    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, verts=bm.verts, vec=Vector(size_xyz))
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(offset_local))
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=rot_m)
    bmesh.ops.translate(bm, verts=bm.verts, vec=mid)
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=2)


def make_oriented_collar(name, center, axis_vec, r_out, r_in, length, segs, mat, bevel=0.0012):
    """Colar/anel mecânico chanfrado (junta cibernética no punho ou anel LED) alinhado ao braço."""
    bm = bmesh.new()
    half = length * 0.5
    outer_a, outer_b, inner_a, inner_b = [], [], [], []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        outer_a.append(bm.verts.new((ca * r_out, -half, sa * r_out)))
        outer_b.append(bm.verts.new((ca * r_out, half, sa * r_out)))
        inner_a.append(bm.verts.new((ca * r_in, -half, sa * r_in)))
        inner_b.append(bm.verts.new((ca * r_in, half, sa * r_in)))
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((outer_a[i], outer_a[ni], outer_b[ni], outer_b[i]))
        bm.faces.new((inner_b[i], inner_b[ni], inner_a[ni], inner_a[i]))
        bm.faces.new((outer_b[i], outer_b[ni], inner_b[ni], inner_b[i]))
        bm.faces.new((inner_a[i], inner_a[ni], outer_a[ni], outer_a[i]))

    quat = Vector((0, 1, 0)).rotation_difference(Vector(axis_vec).normalized())
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=quat.to_matrix())
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(center))
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=1)


def make_anatomical_phalanx(name, p0, p1, r0, r1, mat, is_tip=False, segs=12):
    """Falange anatômica com seção ovalada, leve volume articular e ponta afilada (nada de boneco)."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    dv = v1 - v0
    length = max(1e-5, dv.length)
    bm = bmesh.new()
    if is_tip:
        rings_spec = [
            (0.0, r0 * 0.45, 1.05, 0.84),
            (0.12, r0 * 1.02, 1.08, 0.84),  # leve volume na articulação distal
            (0.45, (r0 + r1) * 0.50, 1.06, 0.80),
            (0.80, r1 * 0.92, 1.02, 0.74),  # ponta achatada realista
            (0.95, r1 * 0.62, 0.94, 0.62),
            (1.0, r1 * 0.22, 0.85, 0.55),
        ]
    else:
        rings_spec = [
            (0.0, r0 * 0.42, 1.06, 0.86),
            (0.14, r0 * 1.04, 1.08, 0.86),  # nó da junta proximal
            (0.50, (r0 + r1) * 0.48, 1.04, 0.82),  # leve afinamento no meio da falange
            (0.86, r1 * 1.03, 1.08, 0.84),  # nó da junta seguinte
            (1.0, r1 * 0.42, 1.02, 0.82),
        ]
    rings = []
    for (t, r, sx, sz) in rings_spec:
        y = t * length
        ring = []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            ring.append(bm.verts.new((math.cos(a) * r * sx, y, math.sin(a) * r * sz)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        ra, rb = rings[k], rings[k + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((ra[i], ra[ni], rb[ni], rb[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

    quat = Vector((0, 1, 0)).rotation_difference(dv.normalized())
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=quat.to_matrix())
    bmesh.ops.translate(bm, verts=bm.verts, vec=v0)
    return make_mesh_obj(name, bm, mat, bevel=0.0)


def add_cyber_finger(objs, prefix, joints, radii, m_glove, m_armor, m_skin, armor_dir=(0, 0, 1)):
    """Dedo anatômico articulado: 1ª falange com luva + placa blindada dorsal, 2ª e ponta em pele modelada."""
    for i in range(len(joints) - 1):
        is_tip = (i == len(joints) - 2)
        mat = m_glove if i == 0 else m_skin
        objs.append(make_anatomical_phalanx(f'{prefix}_ph{i}', joints[i], joints[i + 1], radii[i], radii[i + 1], mat, is_tip=is_tip))
        # Placa dorsal blindada chanfrada na primeira falange da luva tática
        if i == 0:
            v0, v1 = Vector(joints[0]), Vector(joints[1])
            seg_len = (v1 - v0).length
            off = Vector(armor_dir).normalized() * (radii[0] * 0.78)
            objs.append(
                make_oriented_plate(
                    f'{prefix}_plate',
                    v0 + off,
                    v1 + off,
                    (0, 0, 0),
                    (radii[0] * 1.45, seg_len * 0.72, radii[0] * 0.45),
                    m_armor,
                    bevel=0.0010,
                )
            )


def make_jacket_sleeve(name, p0, p1, r0, r1, segs, mat, wrinkles=4):
    """Manga de jaqueta técnica cyberpunk com painéis marcados e dobras naturais de tecido."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    dv = v1 - v0
    length = max(1e-5, dv.length)
    bm = bmesh.new()
    steps = 16
    rings = []
    for k in range(steps + 1):
        t = k / float(steps)
        base_r = r0 * (1.0 - t) + r1 * t
        fold = 0.0
        if 0.35 < t < 0.96:
            env = math.sin((t - 0.35) / 0.61 * math.pi)
            fold = math.sin(t * wrinkles * math.pi * 2.0) * 0.0024 * env
        ring = []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            asym = 1.0 + 0.045 * math.cos(a * 2.0 + t * 4.5)
            rx = (base_r + fold) * asym * 1.04
            rz = (base_r + fold) * (2.0 - asym) * 0.94
            ring.append(bm.verts.new((math.cos(a) * rx, t * length, math.sin(a) * rz)))
        rings.append(ring)
    for k in range(steps):
        ra, rb = rings[k], rings[k + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((ra[i], ra[ni], rb[ni], rb[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

    quat = Vector((0, 1, 0)).rotation_difference(dv.normalized())
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=quat.to_matrix())
    bmesh.ops.translate(bm, verts=bm.verts, vec=v0)
    return make_mesh_obj(name, bm, mat, bevel=0.0)


def build_cyber_led_material():
    mat = bpy.data.materials.new(name='CyberArmLED')
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (0.04, 0.05, 0.06, 1.0)
        bsdf.inputs['Emission Color'].default_value = (0.12, 0.92, 1.0, 1.0)
        bsdf.inputs['Emission Strength'].default_value = 2.6
        bsdf.inputs['Roughness'].default_value = 0.20
    return mat


def build_fps_hands():
    """Constrói braços/mãos cyberpunk neon: jaqueta técnica refletiva, placas cibernéticas, juntas no punho e LEDs."""
    m_tech_jacket = build_modern_pbr_material(
        'CyberTechJacket',
        base_color=(0.022, 0.024, 0.032, 1.0),
        edge_wear_color=(0.14, 0.16, 0.22, 1.0),
        metallic=0.14,
        roughness=0.68,
        edge_wear_strength=0.25,
        bump_kind='polymer_stipple',
        bump_strength=0.45,
    )
    m_reflective = build_modern_pbr_material(
        'TechReflectiveTrim',
        base_color=(0.55, 0.58, 0.66, 1.0),
        edge_wear_color=(0.94, 0.96, 1.0, 1.0),
        metallic=0.92,
        roughness=0.16,
        edge_wear_strength=0.35,
        bump_kind='brushed_metal',
        bump_strength=0.16,
    )
    m_cyber_plate = build_modern_pbr_material(
        'CyberTitaniumPlate',
        base_color=(0.068, 0.074, 0.092, 1.0),
        edge_wear_color=(0.76, 0.80, 0.88, 1.0),
        metallic=0.95,
        roughness=0.18,
        edge_wear_strength=0.72,
        bump_kind='brushed_metal',
        bump_strength=0.22,
    )
    m_chrome = build_modern_pbr_material(
        'CyberChromeJoint',
        base_color=(0.48, 0.52, 0.60, 1.0),
        edge_wear_color=(0.92, 0.95, 1.0, 1.0),
        metallic=0.98,
        roughness=0.14,
        edge_wear_strength=0.40,
        bump_kind='brushed_metal',
        bump_strength=0.14,
    )
    m_brass_pin = build_modern_pbr_material(
        'CyberBrassPin',
        base_color=(0.78, 0.54, 0.14, 1.0),
        edge_wear_color=(1.0, 0.84, 0.42, 1.0),
        metallic=0.96,
        roughness=0.18,
        edge_wear_strength=0.35,
        bump_kind='brushed_metal',
        bump_strength=0.14,
    )
    m_glove = build_modern_pbr_material(
        'CyberGloveLeather',
        base_color=(0.018, 0.019, 0.025, 1.0),
        edge_wear_color=(0.16, 0.17, 0.22, 1.0),
        metallic=0.12,
        roughness=0.48,
        edge_wear_strength=0.38,
        bump_kind='polymer_stipple',
        bump_strength=0.38,
    )
    m_skin = build_modern_pbr_material(
        'HandSkinNatural',
        base_color=(0.46, 0.27, 0.18, 1.0),
        edge_wear_color=(0.58, 0.36, 0.25, 1.0),
        metallic=0.0,
        roughness=0.62,
        edge_wear_strength=0.06,
        bump_kind='polymer_stipple',
        bump_strength=0.14,
    )
    m_bore = build_modern_pbr_material(
        'CyberRecessDark',
        base_color=(0.005, 0.005, 0.008, 1.0),
        edge_wear_color=(0.02, 0.02, 0.03, 1.0),
        metallic=0.3,
        roughness=0.88,
        edge_wear_strength=0.0,
        bump_strength=0.05,
    )
    m_arm_led = build_cyber_led_material()

    objs = []
    led_objs = []

    # ========================================================================
    # BRAÇO E MÃO ESQUERDA (PROTAGONISTA NO CANTO INFERIOR ESQUERDO DA TELA!)
    # ========================================================================
    L_p0 = Vector((-0.28, -0.22, -0.27))
    L_p1 = Vector((-0.066, 0.148, -0.074))
    L_dir = (L_p1 - L_p0).normalized()

    # Manga técnica cyberpunk com dobras naturais
    objs.append(make_jacket_sleeve('L_TechSleeve', L_p0, L_p1, 0.049, 0.034, 18, m_tech_jacket, wrinkles=4))
    # Faixas refletivas técnicas percorrendo o antebraço esquerdo (refletem forte o rosa e o ciano!)
    objs.append(make_oriented_plate('L_ReflectiveStripA', L_p0.lerp(L_p1, 0.18), L_p0.lerp(L_p1, 0.72), (-0.014, 0.0, 0.038), (0.007, 0.22, 0.004), m_reflective, bevel=0.0008))
    objs.append(make_oriented_plate('L_ReflectiveStripB', L_p0.lerp(L_p1, 0.20), L_p0.lerp(L_p1, 0.74), (0.016, 0.0, 0.038), (0.006, 0.21, 0.004), m_reflective, bevel=0.0008))
    # Braçadeira técnica no meio do antebraço com fecho cromado
    objs.append(make_oriented_collar('L_ForearmStrap', L_p0.lerp(L_p1, 0.44), L_dir, 0.045, 0.038, 0.024, 18, m_cyber_plate, bevel=0.0014))
    objs.append(make_oriented_plate('L_StrapBuckle', L_p0.lerp(L_p1, 0.41), L_p0.lerp(L_p1, 0.47), (-0.002, 0.0, 0.046), (0.024, 0.028, 0.008), m_chrome, bevel=0.0014))

    # Placa cibernética blindada no antebraço esquerdo (titânio escuro + pistões cromados + tubos LED!)
    plate_a = L_p0.lerp(L_p1, 0.56)
    plate_b = L_p0.lerp(L_p1, 0.94)
    objs.append(make_oriented_plate('L_CyberForearmShell', plate_a, plate_b, (0.0, 0.0, 0.035), (0.044, 0.145, 0.011), m_cyber_plate, bevel=0.0024))
    objs.append(make_oriented_plate('L_CyberForearmCore', plate_a, plate_b, (0.0, 0.0, 0.041), (0.022, 0.125, 0.007), m_chrome, bevel=0.0015))
    # Hastes / micro-pistões hidráulicos cromados correndo nas laterais da placa cibernética
    for sx in (-0.026, 0.026):
        pa = plate_a + Vector((0, 0, 0.025))
        pb = plate_b + Vector((0, 0, 0.025))
        objs.append(make_oriented_plate(f'L_PistonRod_{sx}', pa, pb, (sx, 0.0, 0.006), (0.0055, 0.132, 0.0055), m_chrome, bevel=0.0012))
    # Parafusos metálicos prendendo a placa cibernética
    for t_s in (0.62, 0.88):
        for sx in (-0.016, 0.016):
            objs.append(make_oriented_plate(f'L_PlateBolt_{t_s}_{sx}', L_p0.lerp(L_p1, t_s - 0.01), L_p0.lerp(L_p1, t_s + 0.01), (sx, 0.0, 0.043), (0.005, 0.005, 0.004), m_brass_pin, bevel=0.0008))

    # Dois tubos / faixas de LED neon percorrendo a placa cibernética do antebraço esquerdo!
    led_objs.append(make_oriented_plate('L_ArmLED_Left', plate_a, plate_b, (-0.015, 0.0, 0.042), (0.0042, 0.118, 0.0042), m_arm_led, bevel=0.0008))
    led_objs.append(make_oriented_plate('L_ArmLED_Right', plate_a, plate_b, (0.015, 0.0, 0.042), (0.0042, 0.118, 0.0042), m_arm_led, bevel=0.0008))

    # Junta mecânica cibernética no punho esquerdo (colar usinado + anel cromado + anel LED neon!)
    L_wrist_c = L_p1 + L_dir * 0.014
    objs.append(make_oriented_collar('L_WristMechBase', L_wrist_c, L_dir, 0.036, 0.027, 0.026, 20, m_cyber_plate, bevel=0.0014))
    objs.append(make_oriented_collar('L_WristChromeRing', L_wrist_c + L_dir * 0.010, L_dir, 0.0375, 0.030, 0.008, 20, m_chrome, bevel=0.0010))
    led_objs.append(make_oriented_collar('L_WristLEDRing', L_wrist_c - L_dir * 0.004, L_dir, 0.0372, 0.032, 0.005, 20, m_arm_led, bevel=0.0006))
    # Base do punho conectando à luva
    objs.append(make_limb_segment('L_WristInner', L_p1, (-0.034, 0.194, -0.042), 0.029, 0.026, 14, m_glove))

    # Palma e dorso esculpidos da mão esquerda (com placa blindada dorsal + costura luminosa!)
    objs.append(make_limb_segment('L_PalmMain', (-0.032, 0.192, -0.042), (-0.008, 0.228, -0.032), 0.030, 0.029, 16, m_glove, squash_x=1.18, squash_z=0.64))
    objs.append(make_box('L_DorsalArmor', (0.010, 0.048, 0.020), (-0.037, 0.214, -0.031), m_cyber_plate, rot_xyz=(0.0, 0.34, 0.14), bevel=0.0022))
    # Costura luminosa neon na luva esquerda + 4 placas individuais de juntas em cromo
    led_objs.append(make_box('L_GloveLEDSeam', (0.0045, 0.042, 0.004), (-0.042, 0.214, -0.026), m_arm_led, rot_xyz=(0.0, 0.34, 0.14), bevel=0.0008))
    for ky in (0.195, 0.209, 0.223, 0.237):
        objs.append(make_box(f'L_KnucklePlate_{ky}', (0.008, 0.011, 0.010), (-0.040, ky, -0.035), m_chrome, rot_xyz=(0.0, 0.25, 0.12), bevel=0.0014))

    # Polegar esquerdo anatômico (esguio, bem modelado, apoiado no guarda-mão sem tapar o ZERO 99)
    add_cyber_finger(
        objs, 'L_Thumb',
        [(-0.031, 0.197, -0.022), (-0.035, 0.222, -0.008), (-0.034, 0.246, 0.000), (-0.032, 0.264, 0.003)],
        [0.0102, 0.0090, 0.0080, 0.0068], m_glove, m_cyber_plate, m_skin, armor_dir=(-1, 0, 0.4)
    )
    # 4 dedos esquerdos anatômicos envolvendo a parte inferior e direita do guarda-mão
    finger_specs_l = [
        ('L_Index', 0.242, [0.0084, 0.0076, 0.0068, 0.0058]),
        ('L_Middle', 0.224, [0.0088, 0.0079, 0.0070, 0.0060]),
        ('L_Ring', 0.206, [0.0082, 0.0074, 0.0066, 0.0056]),
        ('L_Pinky', 0.189, [0.0074, 0.0066, 0.0058, 0.0050]),
    ]
    for fname, fy, frad in finger_specs_l:
        add_cyber_finger(
            objs, fname,
            [(-0.006, fy, -0.035), (0.021, fy, -0.031), (0.034, fy, -0.013), (0.032, fy, 0.007)],
            frad, m_glove, m_cyber_plate, m_skin, armor_dir=(0, 0, -1)
        )

    # ========================================================================
    # BRAÇO E MÃO DIREITA (NO CABO E GATILHO, MESMO ACABAMENTO CYBERPUNK)
    # ========================================================================
    R_p0 = Vector((0.20, -0.44, -0.24))
    R_p1 = Vector((0.054, -0.172, -0.094))
    R_dir = (R_p1 - R_p0).normalized()

    objs.append(make_jacket_sleeve('R_TechSleeve', R_p0, R_p1, 0.049, 0.034, 18, m_tech_jacket, wrinkles=3))
    objs.append(make_oriented_plate('R_ReflectiveStrip', R_p0.lerp(R_p1, 0.25), R_p0.lerp(R_p1, 0.80), (0.0, 0.0, 0.038), (0.008, 0.18, 0.004), m_reflective, bevel=0.0008))
    # Placa cibernética + LED no antebraço direito
    r_pa = R_p0.lerp(R_p1, 0.62)
    r_pb = R_p0.lerp(R_p1, 0.95)
    objs.append(make_oriented_plate('R_CyberForearmShell', r_pa, r_pb, (0.0, 0.0, 0.034), (0.040, 0.115, 0.010), m_cyber_plate, bevel=0.0022))
    led_objs.append(make_oriented_plate('R_ArmLED', r_pa, r_pb, (-0.012, 0.0, 0.040), (0.0042, 0.095, 0.0042), m_arm_led, bevel=0.0008))

    # Junta mecânica cibernética no punho direito + anel LED
    R_wrist_c = R_p1 + R_dir * 0.012
    objs.append(make_oriented_collar('R_WristMechBase', R_wrist_c, R_dir, 0.0355, 0.027, 0.024, 20, m_cyber_plate, bevel=0.0014))
    objs.append(make_oriented_collar('R_WristChromeRing', R_wrist_c + R_dir * 0.009, R_dir, 0.037, 0.030, 0.0075, 20, m_chrome, bevel=0.0010))
    led_objs.append(make_oriented_collar('R_WristLEDRing', R_wrist_c - R_dir * 0.004, R_dir, 0.0368, 0.032, 0.0048, 20, m_arm_led, bevel=0.0006))
    objs.append(make_limb_segment('R_WristInner', R_p1, (0.030, -0.124, -0.072), 0.029, 0.027, 14, m_glove))

    # Palma/dorso blindado da mão direita + costura luminosa + 4 placas de juntas cromadas
    objs.append(make_limb_segment('R_PalmMain', (0.031, -0.126, -0.074), (0.024, -0.078, -0.078), 0.030, 0.028, 16, m_glove, squash_x=0.64, squash_z=1.18))
    objs.append(make_box('R_DorsalArmor', (0.010, 0.028, 0.052), (0.036, -0.090, -0.078), m_cyber_plate, rot_xyz=(0.20, 0.0, 0.0), bevel=0.0022))
    led_objs.append(make_box('R_GloveLEDSeam', (0.004, 0.0045, 0.044), (0.041, -0.094, -0.078), m_arm_led, rot_xyz=(0.20, 0.0, 0.0), bevel=0.0008))
    for kz in (-0.058, -0.073, -0.088, -0.102):
        objs.append(make_box(f'R_KnucklePlate_{kz}', (0.008, 0.011, 0.010), (0.037, -0.080, kz), m_chrome, rot_xyz=(0.20, 0.0, 0.0), bevel=0.0014))

    # Dedo indicador direito anatômico estendido no gatilho
    add_cyber_finger(
        objs, 'R_Index',
        [(0.027, -0.080, -0.052), (0.023, -0.055, -0.046), (0.013, -0.039, -0.045), (0.002, -0.036, -0.045)],
        [0.0084, 0.0076, 0.0068, 0.0058], m_glove, m_cyber_plate, m_skin, armor_dir=(1, 0, 0.2)
    )
    # Dedos médio, anelar e mínimo anatômicos curvados no cabo
    add_cyber_finger(
        objs, 'R_Middle',
        [(0.025, -0.082, -0.070), (0.019, -0.064, -0.073), (-0.002, -0.064, -0.076), (-0.019, -0.074, -0.078)],
        [0.0086, 0.0078, 0.0070, 0.0060], m_glove, m_cyber_plate, m_skin, armor_dir=(0, 1, 0)
    )
    add_cyber_finger(
        objs, 'R_Ring',
        [(0.025, -0.088, -0.087), (0.019, -0.070, -0.090), (-0.002, -0.070, -0.093), (-0.019, -0.080, -0.095)],
        [0.0082, 0.0074, 0.0066, 0.0056], m_glove, m_cyber_plate, m_skin, armor_dir=(0, 1, 0)
    )
    add_cyber_finger(
        objs, 'R_Pinky',
        [(0.024, -0.094, -0.103), (0.018, -0.078, -0.106), (0.000, -0.078, -0.109), (-0.016, -0.087, -0.111)],
        [0.0074, 0.0066, 0.0058, 0.0050], m_glove, m_cyber_plate, m_skin, armor_dir=(0, 1, 0)
    )
    # Polegar direito anatômico abraçando a esquerda do cabo (perto do seletor de tiro)
    add_cyber_finger(
        objs, 'R_Thumb',
        [(0.014, -0.115, -0.056), (-0.016, -0.105, -0.048), (-0.028, -0.084, -0.038), (-0.030, -0.068, -0.030)],
        [0.0102, 0.0090, 0.0080, 0.0068], m_glove, m_cyber_plate, m_skin, armor_dir=(-0.6, 0, 1)
    )

    return objs, led_objs


# ============================================================================
# JUNÇÃO, SMART UV E BAKE PBR COMPLETO (BaseColor 2K + Normal 1K + ORM 1K)
# ============================================================================
def join_objects(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    return joined


def configure_cycles_bake(samples=16, margin=6):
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


def bake_socket_to_image(obj, img, socket_name, color_space='sRGB', samples=16):
    saved = []
    for slot in obj.material_slots:
        mat = slot.material
        nt = mat.node_tree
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


def bake_pbr_package(target_obj, prefix, col_size=2048, map_size=1024, ao_samples=20):
    bpy.ops.object.select_all(action='DESELECT')
    target_obj.select_set(True)
    bpy.context.view_layer.objects.active = target_obj
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(52.0), island_margin=0.006, area_weight=0.65)
    bpy.ops.object.mode_set(mode='OBJECT')

    img_col = bpy.data.images.new(f'{prefix}BaseColor', width=col_size, height=col_size, alpha=False)
    print(f'Assando {prefix} BaseColor {col_size}x{col_size}...')
    bake_socket_to_image(target_obj, img_col, 'Base Color', color_space='sRGB', samples=14)
    img_col.pack()

    img_nrm = bpy.data.images.new(f'{prefix}Normal', width=map_size, height=map_size, alpha=False)
    img_nrm.colorspace_settings.name = 'Non-Color'
    print(f'Assando {prefix} Normal Map (Tangent) {map_size}x{map_size}...')
    configure_cycles_bake(samples=14)
    bpy.context.scene.render.bake.normal_space = 'TANGENT'
    nrm_targets = attach_bake_target(target_obj, img_nrm)
    bpy.ops.object.bake(type='NORMAL')
    detach_bake_target(nrm_targets)
    img_nrm.pack()

    img_ao = bpy.data.images.new(f'{prefix}TmpAO', width=map_size, height=map_size, alpha=False)
    img_ao.colorspace_settings.name = 'Non-Color'
    print(f'Assando {prefix} Ambient Occlusion {map_size}x{map_size}...')
    configure_cycles_bake(samples=ao_samples)
    ao_targets = attach_bake_target(target_obj, img_ao)
    bpy.ops.object.bake(type='AO')
    detach_bake_target(ao_targets)

    img_r = bpy.data.images.new(f'{prefix}TmpRough', width=map_size, height=map_size, alpha=False)
    img_m = bpy.data.images.new(f'{prefix}TmpMetal', width=map_size, height=map_size, alpha=False)
    print(f'Assando {prefix} Roughness e Metallic {map_size}x{map_size}...')
    bake_socket_to_image(target_obj, img_r, 'Roughness', color_space='Non-Color', samples=10)
    bake_socket_to_image(target_obj, img_m, 'Metallic', color_space='Non-Color', samples=10)

    pao = np.empty(map_size * map_size * 4, dtype=np.float32)
    pr = np.empty(map_size * map_size * 4, dtype=np.float32)
    pm = np.empty(map_size * map_size * 4, dtype=np.float32)
    img_ao.pixels.foreach_get(pao)
    img_r.pixels.foreach_get(pr)
    img_m.pixels.foreach_get(pm)

    aao = pao.reshape((map_size, map_size, 4))
    ar = pr.reshape((map_size, map_size, 4))
    am = pm.reshape((map_size, map_size, 4))

    orm = np.ones((map_size, map_size, 4), dtype=np.float32)
    orm[:, :, 0] = np.clip(aao[:, :, 0], 0.15, 1.0)
    orm[:, :, 1] = np.clip(ar[:, :, 0], 0.08, 0.96)
    orm[:, :, 2] = np.clip(am[:, :, 0], 0.0, 1.0)

    img_orm = bpy.data.images.new(f'{prefix}ORM', width=map_size, height=map_size, alpha=False)
    img_orm.colorspace_settings.name = 'Non-Color'
    img_orm.pixels.foreach_set(orm.ravel())
    img_orm.pack()

    final_mat = bpy.data.materials.new(f'{prefix}ModernPBR')
    final_mat.use_nodes = True
    nt = final_mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')

    tex_c = nt.nodes.new('ShaderNodeTexImage')
    tex_c.image = img_col
    nt.links.new(tex_c.outputs['Color'], bsdf.inputs['Base Color'])

    tex_orm = nt.nodes.new('ShaderNodeTexImage')
    tex_orm.image = img_orm
    sep_orm = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex_orm.outputs['Color'], sep_orm.inputs['Color'])
    nt.links.new(sep_orm.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep_orm.outputs['Blue'], bsdf.inputs['Metallic'])

    gltf_group = bpy.data.node_groups.get('glTF Settings')
    if gltf_group is None:
        gltf_group = bpy.data.node_groups.new('glTF Settings', 'ShaderNodeTree')
        gltf_group.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gltf_node = nt.nodes.new('ShaderNodeGroup')
    gltf_node.node_tree = gltf_group
    nt.links.new(sep_orm.outputs['Red'], gltf_node.inputs['Occlusion'])

    tex_n = nt.nodes.new('ShaderNodeTexImage')
    tex_n.image = img_nrm
    nrm_node = nt.nodes.new('ShaderNodeNormalMap')
    nrm_node.inputs['Strength'].default_value = 0.85
    nt.links.new(tex_n.outputs['Color'], nrm_node.inputs['Color'])
    nt.links.new(nrm_node.outputs['Normal'], bsdf.inputs['Normal'])

    target_obj.data.materials.clear()
    target_obj.data.materials.append(final_mat)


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
        export_apply=True,
        export_image_format='WEBP',
        export_image_quality=56,
        export_materials='EXPORT',
    )


def main():
    clear_scene()
    body_objs, glass_objs, neon_objs = build_rifle_geometry()
    hand_objs, hand_led_objs = build_fps_hands()

    body_mesh = join_objects(body_objs, 'RifleBody')
    hands_mesh = join_objects(hand_objs, 'RifleHands')
    glass_mesh = join_objects(glass_objs, 'RifleGlass')
    arm_led_mesh = join_objects(hand_led_objs, 'CyberArmLED')
    neon_mesh = join_objects(neon_objs, 'RifleNeon')

    tri_count = sum(len(p.vertices) - 2 for o in (body_mesh, hands_mesh, glass_mesh, arm_led_mesh, neon_mesh) for p in o.data.polygons)
    print(f'Rifle v6 + Mãos Cyberpunk modelado: {tri_count} triângulos')

    # Rifle: BaseColor 1024 + Normal/ORM 512; Mãos Cyberpunk: BaseColor 512 + Normal/ORM 512 (total <= ~1 MB!)
    bake_pbr_package(body_mesh, 'Rifle', col_size=1024, map_size=512, ao_samples=20)
    bake_pbr_package(hands_mesh, 'Hands', col_size=512, map_size=512, ao_samples=16)

    # Exporta neon_mesh POR ÚLTIMO para manter a ordem esperada pelo teste da arma na tela.
    export_glb([body_mesh, hands_mesh, glass_mesh, arm_led_mesh, neon_mesh], OUT_GLB)
    size_kb = os.path.getsize(OUT_GLB) / 1024.0
    print(f'GLB PBR v6 (Rifle + Mãos Cyberpunk) exportado em {OUT_GLB} ({size_kb:.1f} KB)')


if __name__ == '__main__':
    main()
