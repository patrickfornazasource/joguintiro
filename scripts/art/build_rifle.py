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
CC0_DIR = r'C:\Users\patri\OpenBot\Agents\agent-e5b751f6-b0d0-46d8-a269-78e8754193e1\cc0-textures'
CC0_CACHE = {}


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
            CC0_CACHE[key] = None
            return None
        img = bpy.data.images.load(path, check_existing=True)
        img.colorspace_settings.name = 'Non-Color' if non_color else 'sRGB'
        CC0_CACHE[key] = img
    return CC0_CACHE[key]


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_smooth_polys(obj):
    mesh = obj.data
    n_polys = len(mesh.polygons)
    if n_polys:
        mesh.polygons.foreach_set('use_smooth', [True] * n_polys)
    mesh.update()


def add_bevel_mod(obj, width=0.0022, segments=3):
    mod = obj.modifiers.new(name='Bevel', type='BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(26.0)
    mod.use_clamp_overlap = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def add_subsurf_mod(obj, levels=1):
    mod = obj.modifiers.new(name='Subsurf', type='SUBSURF')
    mod.levels = levels
    mod.render_levels = levels
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def add_weighted_normal(obj):
    mod = obj.modifiers.new(name='WeightedNormal', type='WEIGHTED_NORMAL')
    mod.weight = 60
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def make_mesh_obj(name, bm, mat, bevel=0.0020, bevel_segs=2, subsurf=0):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel_mod(obj, width=bevel, segments=bevel_segs)
    if subsurf > 0:
        add_subsurf_mod(obj, levels=subsurf)
    set_smooth_polys(obj)
    if bevel > 0 and subsurf == 0:
        add_weighted_normal(obj)
    return obj


def extrude_profile_yz(name, pts_yz, width_x, mat, x_offset=0.0, bevel=0.0024, bevel_segs=3, subsurf=0):
    bm = bmesh.new()
    verts = [bm.verts.new((-width_x / 2.0 + x_offset, y, z)) for (y, z) in pts_yz]
    face = bm.faces.new(verts)
    geom = bmesh.ops.extrude_face_region(bm, geom=[face])
    extruded_verts = [e for e in geom['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=extruded_verts, vec=Vector((width_x, 0.0, 0.0)))
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=bevel_segs, subsurf=subsurf)


def extrude_profile_xz(name, pts_xz, length_y, mat, y_offset=0.0, bevel=0.0018, bevel_segs=3):
    """Extruda uma seção transversal curva (X, Z) ao longo do eixo Y (ex.: arco da mira, guarda-mão chanfrado)."""
    bm = bmesh.new()
    verts = [bm.verts.new((x, -length_y / 2.0 + y_offset, z)) for (x, z) in pts_xz]
    face = bm.faces.new(verts)
    geom = bmesh.ops.extrude_face_region(bm, geom=[face])
    extruded_verts = [e for e in geom['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=extruded_verts, vec=Vector((0.0, length_y, 0.0)))
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=bevel_segs)


def make_loft_y(name, sections, mat, bevel=0.0014, bevel_segs=2):
    """Loft suave ao longo do eixo Y entre seções (y, [(x, z), ...]) com mesmo número de vértices."""
    bm = bmesh.new()
    rings = []
    for (y, pts_xz) in sections:
        rings.append([bm.verts.new((x, y, z)) for (x, z) in pts_xz])
    n = len(rings[0])
    for k in range(len(rings) - 1):
        ra, rb = rings[k], rings[k + 1]
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new((ra[i], ra[ni], rb[ni], rb[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=bevel_segs)


def make_box(name, size_xyz, loc_xyz, mat, rot_xyz=(0, 0, 0), bevel=0.0018, bevel_segs=2, subsurf=0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, verts=bm.verts, vec=Vector(size_xyz))
    obj = make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=bevel_segs, subsurf=subsurf)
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


def make_tube_curve(name, pts, radius, mat, res=18, bev_res=6):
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


def make_socket_screw_x(name, loc_xyz, mat_steel, mat_bore, r_outer=0.0044, depth=0.0038):
    """Parafuso Allen / sextavado usinado (16 lados) com arruela chanfrada e miolo hexagonal escuro."""
    head = make_cyl_axis(name, r_outer, r_outer * 0.88, depth, 16, loc_xyz, mat_steel, axis='X', bevel=0.0006)
    sx = loc_xyz[0] - depth * 0.45 if loc_xyz[0] < 0 else loc_xyz[0] + depth * 0.45
    socket = make_cyl_axis(name + '_hex', r_outer * 0.46, r_outer * 0.46, 0.0016, 6, (sx, loc_xyz[1], loc_xyz[2]), mat_bore, axis='X', bevel=0.0)
    return [head, socket]


def make_curved_connector(name, loc_xyz, mat_brass, mat_steel, axis='X'):
    """Conector cilíndrico usinado (colar + porca sextavada + luva de alívio) onde o cabo entra de verdade."""
    out = []
    out.append(make_cyl_axis(name + '_base', 0.0076, 0.0076, 0.008, 20, loc_xyz, mat_steel, axis=axis, bevel=0.0007))
    off = (-0.005, 0, 0) if (axis == 'X' and loc_xyz[0] < 0) else (0.005, 0, 0) if axis == 'X' else (0, 0, 0.005)
    p2 = (loc_xyz[0] + off[0], loc_xyz[1] + off[1], loc_xyz[2] + off[2])
    out.append(make_cyl_axis(name + '_hex', 0.0068, 0.0068, 0.006, 6, p2, mat_brass, axis=axis, bevel=0.0005))
    p3 = (loc_xyz[0] + off[0] * 1.85, loc_xyz[1] + off[1] * 1.85, loc_xyz[2] + off[2] * 1.85)
    out.append(make_cyl_axis(name + '_boot', 0.0052, 0.0044, 0.008, 20, p3, mat_steel, axis=axis, bevel=0.0004))
    return out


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
    cc0_set=None,
    cc0_scale=4.5,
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

    # --- 1. Microdetalhe PBR: usa textura real CC0 (Poly Haven) triplanar quando informada, somada ao procedural ---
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

    # Bump height source e roughness source
    rough_src_sock = noise.outputs['Fac']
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

    # Injeta texturas reais CC0 da Poly Haven (metal, couro, tecido) em projeção Box triplanar sem costuras!
    if cc0_set:
        cc0_diff = load_cc0_image(cc0_set, 'Diffuse', non_color=False)
        cc0_rough = load_cc0_image(cc0_set, 'Rough', non_color=True)
        cc0_map = nt.nodes.new('ShaderNodeMapping')
        cc0_map.inputs['Scale'].default_value = (cc0_scale, cc0_scale, cc0_scale)
        nt.links.new(texcoord.outputs['Object'], cc0_map.inputs['Vector'])

        if cc0_diff is not None:
            tex_d = nt.nodes.new('ShaderNodeTexImage')
            tex_d.image = cc0_diff
            tex_d.projection = 'BOX'
            tex_d.projection_blend = 0.22
            nt.links.new(cc0_map.outputs['Vector'], tex_d.inputs['Vector'])

            # Multiplica o grão real da textura CC0 pela paleta escura personalizada do jogo
            mul_d = nt.nodes.new('ShaderNodeMix')
            mul_d.data_type = 'RGBA'
            mul_d.blend_type = 'MULTIPLY'
            mul_d.inputs['Factor'].default_value = 0.65
            nt.links.new(col_sock, mul_d.inputs['A'])
            # Reescalona levemente o diffuse CC0 para não escurecer demais
            val_d = nt.nodes.new('ShaderNodeHueSaturation')
            val_d.inputs['Saturation'].default_value = 0.25
            val_d.inputs['Value'].default_value = 1.65
            nt.links.new(tex_d.outputs['Color'], val_d.inputs['Color'])
            nt.links.new(val_d.outputs['Color'], mul_d.inputs['B'])
            col_sock = mul_d.outputs['Result']

            # Usa o relevo real escaneado do diffuse/roughness CC0 no Bump para Normal Map ultra-nítido
            bw_d = nt.nodes.new('ShaderNodeRGBToBW')
            nt.links.new(tex_d.outputs['Color'], bw_d.inputs['Color'])
            mix_bh = nt.nodes.new('ShaderNodeMix')
            mix_bh.data_type = 'FLOAT'
            mix_bh.inputs['Factor'].default_value = 0.72
            nt.links.new(bump_height_sock, mix_bh.inputs['A'])
            nt.links.new(bw_d.outputs['Val'], mix_bh.inputs['B'])
            bump_height_sock = mix_bh.outputs['Result']

        if cc0_rough is not None:
            tex_r = nt.nodes.new('ShaderNodeTexImage')
            tex_r.image = cc0_rough
            tex_r.projection = 'BOX'
            tex_r.projection_blend = 0.22
            nt.links.new(cc0_map.outputs['Vector'], tex_r.inputs['Vector'])
            rough_src_sock = tex_r.outputs['Color']

    # Fita de perigo ou fita isolante com relevo real de voltas no Normal Map
    if tape_mode == 'hazard':
        tmap = nt.nodes.new('ShaderNodeMapping')
        tmap.inputs['Rotation'].default_value = (0.62, 0.0, 0.35)
        nt.links.new(texcoord.outputs['Object'], tmap.inputs['Vector'])
        wave = nt.nodes.new('ShaderNodeTexWave')
        wave.wave_type = 'BANDS'
        wave.bands_direction = 'DIAGONAL'
        wave.inputs['Scale'].default_value = 24.0
    # Fita de perigo nítida ou fita isolante com relevo real de voltas no Normal Map
    if tape_mode == 'hazard':
        tmap = nt.nodes.new('ShaderNodeMapping')
        tmap.inputs['Rotation'].default_value = (0.62, 0.0, 0.35)
        nt.links.new(texcoord.outputs['Object'], tmap.inputs['Vector'])
        wave = nt.nodes.new('ShaderNodeTexWave')
        wave.wave_type = 'BANDS'
        wave.bands_direction = 'DIAGONAL'
        wave.inputs['Scale'].default_value = 22.0
        wave.inputs['Distortion'].default_value = 0.14
        nt.links.new(tmap.outputs['Vector'], wave.inputs['Vector'])
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position = 0.485
        ramp.color_ramp.elements[0].color = (0.016, 0.016, 0.020, 1.0)
        ramp.color_ramp.elements[1].position = 0.505
        ramp.color_ramp.elements[1].color = (0.94, 0.62, 0.022, 1.0)
        nt.links.new(wave.outputs['Fac'], ramp.inputs['Fac'])
        col_sock = ramp.outputs['Color']

        wrap_wave = nt.nodes.new('ShaderNodeTexWave')
        wrap_wave.wave_type = 'BANDS'
        wrap_wave.bands_direction = 'Z'
        wrap_wave.inputs['Scale'].default_value = 42.0
        wrap_wave.inputs['Distortion'].default_value = 0.6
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

    # --- 2. Rugosidade rica (escovado liso refletindo neon + marcas de mão/desgaste fosco + riscos) ---
    smudge = nt.nodes.new('ShaderNodeTexNoise')
    smudge.inputs['Scale'].default_value = 7.5
    smudge.inputs['Detail'].default_value = 5.0
    smudge.inputs['Roughness'].default_value = 0.62
    nt.links.new(texcoord.outputs['Object'], smudge.inputs['Vector'])

    r_mix1 = nt.nodes.new('ShaderNodeMix')
    r_mix1.data_type = 'FLOAT'
    r_mix1.inputs['Factor'].default_value = 0.34
    nt.links.new(rough_src_sock, r_mix1.inputs['A'])
    nt.links.new(smudge.outputs['Fac'], r_mix1.inputs['B'])

    r_mix2 = nt.nodes.new('ShaderNodeMix')
    r_mix2.data_type = 'FLOAT'
    r_mix2.inputs['Factor'].default_value = 0.22 if metallic > 0.5 else 0.05
    nt.links.new(r_mix1.outputs['Result'], r_mix2.inputs['A'])
    nt.links.new(scratch_ramp.outputs['Color'], r_mix2.inputs['B'])

    rough_map = nt.nodes.new('ShaderNodeMapRange')
    rough_map.clamp = True
    if metallic > 0.5:
        rough_map.inputs['To Min'].default_value = max(0.08, roughness - 0.16)
        rough_map.inputs['To Max'].default_value = min(0.72, roughness + 0.26)
    else:
        rough_map.inputs['To Min'].default_value = max(0.14, roughness - 0.12)
        rough_map.inputs['To Max'].default_value = min(0.95, roughness + 0.16)
    nt.links.new(r_mix2.outputs['Result'], rough_map.inputs['Value'])
    rough_sock = rough_map.outputs['Result']

    metal_val = nt.nodes.new('ShaderNodeValue')
    metal_val.outputs[0].default_value = metallic
    metal_sock = metal_val.outputs[0]

    # --- 3. Edge Wear metálico nítido nas quinas revelando metal claro brilhante ---
    bevel_node = nt.nodes.new('ShaderNodeBevel')
    bevel_node.samples = 8
    bevel_node.inputs['Radius'].default_value = 0.0034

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
        wear_ramp.color_ramp.elements[0].position = 0.008
        wear_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        wear_ramp.color_ramp.elements[1].position = 0.048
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
        wear_r.inputs['B'].default_value = 0.12
        nt.links.new(wear_mask_sock, wear_r.inputs['Factor'])
        nt.links.new(rough_sock, wear_r.inputs['A'])
        rough_sock = wear_r.outputs['Result']

        wear_m = nt.nodes.new('ShaderNodeMix')
        wear_m.data_type = 'FLOAT'
        wear_m.inputs['B'].default_value = 0.98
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
    # Metais reais PBR com metalness alto (0,92 a 0,98), CC0 2K Poly Haven, rugosidade variada (riscos/uso) e edge wear claro!
    # Os grafites entram numa malha separada com atlas dedicado 2048x2048 sem borrao.
    m_gunmetal = build_modern_pbr_material(
        'AnodizedGraphite',
        base_color=(0.155, 0.172, 0.210, 1.0),
        edge_wear_color=(0.86, 0.90, 0.96, 1.0),
        metallic=0.92,
        roughness=0.28,
        edge_wear_strength=0.88,
        bump_kind='brushed_metal',
        bump_strength=0.30,
        receive_decals=False,
        cc0_set='metal_plate',
        cc0_scale=4.2,
    )
    m_alloy = build_modern_pbr_material(
        'DarkTitaniumAlloy',
        base_color=(0.245, 0.270, 0.320, 1.0),
        edge_wear_color=(0.92, 0.94, 0.98, 1.0),
        metallic=0.95,
        roughness=0.25,
        edge_wear_strength=0.90,
        bump_kind='brushed_metal',
        bump_strength=0.28,
        receive_decals=False,
        cc0_set='metal_plate_02',
        cc0_scale=4.8,
    )
    m_steel = build_modern_pbr_material(
        'MachinedSteel',
        base_color=(0.56, 0.60, 0.67, 1.0),
        edge_wear_color=(0.95, 0.97, 1.0, 1.0),
        metallic=0.98,
        roughness=0.16,
        edge_wear_strength=0.60,
        bump_kind='brushed_metal',
        bump_strength=0.22,
        receive_decals=False,
        cc0_set='metal_plate',
        cc0_scale=5.5,
    )
    m_polymer = build_modern_pbr_material(
        'TexturedPolymer',
        base_color=(0.022, 0.024, 0.030, 1.0),
        edge_wear_color=(0.16, 0.17, 0.21, 1.0),
        metallic=0.06,
        roughness=0.72,
        edge_wear_strength=0.32,
        bump_kind='polymer_stipple',
        bump_strength=0.45,
        receive_decals=False,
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

    # --- 1. UPPER RECEIVER CNC COM OMBROS CHANFRADOS E SILHUETA CURVA ---
    upper_sections = [
        (-0.168, [(-0.021, 0.002), (-0.024, 0.018), (-0.022, 0.036), (-0.014, 0.048), (0.014, 0.048), (0.022, 0.036), (0.024, 0.018), (0.021, 0.002)]),
        (-0.138, [(-0.025, -0.011), (-0.027, 0.018), (-0.025, 0.042), (-0.015, 0.055), (0.015, 0.055), (0.025, 0.042), (0.027, 0.018), (0.025, -0.011)]),
        (-0.020, [(-0.025, -0.010), (-0.027, 0.018), (-0.025, 0.043), (-0.015, 0.056), (0.015, 0.056), (0.025, 0.043), (0.027, 0.018), (0.025, -0.010)]),
        (0.118,  [(-0.024, -0.008), (-0.026, 0.018), (-0.024, 0.042), (-0.014, 0.054), (0.014, 0.054), (0.024, 0.042), (0.026, 0.018), (0.024, -0.008)]),
        (0.132,  [(-0.021, -0.006), (-0.023, 0.016), (-0.021, 0.036), (-0.013, 0.045), (0.013, 0.045), (0.021, 0.036), (0.023, 0.016), (0.021, -0.006)]),
    ]
    body_objs.append(make_loft_y('UpperReceiver', upper_sections, m_gunmetal, bevel=0.0018, bevel_segs=3))
    # Alavanca traseira de manejo ergonômica (T-handle curva) + botão trava do ferrolho + botão soltar carregador
    body_objs.append(make_box('RearChargingLatch', (0.040, 0.016, 0.010), (0.0, -0.163, 0.044), m_steel, bevel=0.0022, bevel_segs=3))
    body_objs.append(make_box('BoltCatchPaddle', (0.006, 0.018, 0.022), (-0.027, 0.012, -0.012), m_steel, rot_xyz=(0.0, 0.14, 0.0), bevel=0.0014, bevel_segs=3))
    body_objs.append(make_cyl_axis('MagReleaseBtn', 0.0065, 0.0062, 0.008, 24, (0.026, 0.042, -0.022), m_steel, axis='X', bevel=0.0010))
    body_objs.append(make_cyl_axis('MagReleaseLeft', 0.0055, 0.0055, 0.006, 24, (-0.026, 0.042, -0.022), m_steel, axis='X', bevel=0.0008))

    # --- 2. LOWER RECEIVER + POÇO ALARGADO + CHAPA LATERAL USINADA + CONTROLES ---
    body_objs.append(
        extrude_profile_yz(
            'LowerReceiver',
            [
                (-0.144, -0.008),
                (0.118, -0.006),
                (0.123, -0.024),
                (0.116, -0.042),
                (0.095, -0.056),
                (0.022, -0.054),
                (0.004, -0.036),
                (-0.010, -0.032),
                (-0.134, -0.032),
            ],
            0.046,
            m_alloy,
            bevel=0.0026,
            bevel_segs=3,
        )
    )
    body_objs.append(make_box('MagwellLip', (0.052, 0.078, 0.010), (0.0, 0.059, -0.053), m_gunmetal, bevel=0.0022, bevel_segs=3))
    # Chapa lateral usinada esquerda (-X) com recortes chanfrados (onde entra o grafite "RUSH")
    body_objs.append(
        extrude_profile_yz(
            'SideArmorPlateL',
            [
                (-0.126, -0.004),
                (-0.116, 0.042),
                (0.104, 0.040),
                (0.112, 0.024),
                (0.110, -0.008),
                (-0.096, -0.014),
            ],
            0.0075,
            m_alloy,
            x_offset=-0.0285,
            bevel=0.0018,
            bevel_segs=3,
        )
    )
    # Lado direito: janela de ejeção + ferrolho usinado + defletor curvo + forward assist 24 lados
    body_objs.append(make_box('EjectionRecess', (0.006, 0.070, 0.022), (0.025, -0.002, 0.022), m_bore, bevel=0.0010, bevel_segs=2))
    body_objs.append(make_box('BoltCarrier', (0.0045, 0.058, 0.016), (0.023, 0.002, 0.022), m_steel, bevel=0.0012, bevel_segs=2))
    body_objs.append(make_box('ShellDeflector', (0.014, 0.020, 0.022), (0.030, -0.050, 0.022), m_gunmetal, rot_xyz=(0.0, 0.0, -0.18), bevel=0.0024, bevel_segs=3))
    body_objs.append(make_cyl_axis('ForwardAssist', 0.0072, 0.0088, 0.026, 24, (0.028, -0.095, 0.014), m_steel, axis='Y', bevel=0.0012))

    # Pinos de desmontagem (24 lados) + seletor de tiro articulado + alavanca lateral ergonômica
    body_objs.append(make_cyl_axis('PivotPinFront', 0.0054, 0.0054, 0.054, 24, (0.0, 0.098, -0.014), m_steel, axis='X', bevel=0.0010))
    body_objs.append(make_cyl_axis('TakedownPinRear', 0.0054, 0.0054, 0.054, 24, (0.0, -0.118, -0.014), m_steel, axis='X', bevel=0.0010))
    body_objs.append(make_cyl_axis('FireSelectorHub', 0.0068, 0.0068, 0.007, 24, (-0.028, -0.074, -0.014), m_steel, axis='X', bevel=0.0008))
    body_objs.append(make_box('FireSelectorLever', (0.007, 0.022, 0.0065), (-0.032, -0.068, -0.011), m_steel, rot_xyz=(0.45, 0.0, 0.0), bevel=0.0014, bevel_segs=3))
    body_objs.append(make_cyl_axis('SideChargingStem', 0.0050, 0.0050, 0.022, 24, (-0.034, 0.074, 0.032), m_steel, axis='X', bevel=0.0008))
    body_objs.append(make_cyl_axis('SideChargingKnob', 0.0078, 0.0066, 0.012, 24, (-0.044, 0.074, 0.032), m_gunmetal, axis='X', bevel=0.0012))

    # --- 3. GUARDA-MÃO OCTOGONAL AFINANDO COM RECORTES DE VENTILAÇÃO + TUBO INTERNO ---
    hg_sections = [
        (0.116, [(-0.020, -0.024), (-0.029, -0.010), (-0.029, 0.032), (-0.018, 0.047), (0.018, 0.047), (0.029, 0.032), (0.029, -0.010), (0.020, -0.024)]),
        (0.215, [(-0.018, -0.025), (-0.027, -0.010), (-0.027, 0.031), (-0.016, 0.045), (0.016, 0.045), (0.027, 0.031), (0.027, -0.010), (0.018, -0.025)]),
        (0.304, [(-0.015, -0.020), (-0.024, -0.006), (-0.024, 0.029), (-0.014, 0.042), (0.014, 0.042), (0.024, 0.029), (0.024, -0.006), (0.015, -0.020)]),
        (0.326, [(-0.012, -0.012), (-0.020, 0.002),  (-0.020, 0.024), (-0.012, 0.035), (0.012, 0.035), (0.020, 0.024), (0.020, 0.002),  (0.012, -0.012)]),
    ]
    body_objs.append(make_loft_y('HandguardMain', hg_sections, m_gunmetal, bevel=0.0020, bevel_segs=3))
    # Rasgos M-LOK laterais + aberturas de ventilação inclinadas nos chanfros superiores
    for i in range(4):
        yy = 0.148 + i * 0.039
        body_objs.append(make_box(f'MLokSlot_{i}', (0.057, 0.024, 0.0085), (0.0, yy, 0.010), m_bore, bevel=0.0010, bevel_segs=2))
    for i in range(5):
        yy = 0.145 + i * 0.033
        for sx in (-1, 1):
            body_objs.append(
                make_box(
                    f'UpperVent_{i}_{sx}',
                    (0.006, 0.018, 0.007),
                    (sx * 0.0215, yy, 0.0365),
                    m_bore,
                    rot_xyz=(0.0, sx * 0.72, 0.0),
                    bevel=0.0008,
                    bevel_segs=2,
                )
            )
    body_objs.append(make_cyl_axis('InnerGasTube', 0.0056, 0.0056, 0.215, 24, (0.0, 0.218, 0.030), m_steel, axis='Y', bevel=0.0))
    body_objs.append(
        extrude_profile_yz(
            'AngledHandstop',
            [(0.242, -0.023), (0.292, -0.022), (0.285, -0.044), (0.272, -0.050), (0.258, -0.048), (0.250, -0.035)],
            0.025,
            m_polymer,
            bevel=0.0024,
            bevel_segs=3,
        )
    )
    # Fita isolante enrolada orgânica na junção do guarda-mão
    body_objs.append(
        make_box('HandguardTape', (0.059, 0.028, 0.068), (0.0, 0.122, 0.011), m_black_tape, rot_xyz=(0.04, 0.03, 0.0), bevel=0.0032, bevel_segs=3)
    )

    # --- 4. CANO CANELADO 32 LADOS + BLOCO DE GÁS + ROSCA USINADA + FREIO DE BOCA ESCULPIDO ---
    body_objs.append(make_fluted_barrel('FlutedBarrel', 0.168, 0.0148, 0.0028, 8, (0.0, 0.302, 0.014), m_steel))
    # Bloco de gás chanfrado com braçadeira e parafusos
    body_objs.append(make_cyl_axis('GasBlockCollar', 0.0195, 0.0188, 0.026, 28, (0.0, 0.336, 0.014), m_gunmetal, axis='Y', bevel=0.0014))
    body_objs.append(make_box('GasBlockLowerClamp', (0.022, 0.024, 0.016), (0.0, 0.336, -0.004), m_alloy, bevel=0.0020, bevel_segs=3))
    # Colar roscado usinado com anéis reais (make_lathe_y 32 lados!)
    thread_profile = [
        (0.0145, 0.000), (0.0178, 0.002), (0.0178, 0.005),
        (0.0156, 0.006), (0.0176, 0.008), (0.0156, 0.010),
        (0.0176, 0.012), (0.0156, 0.014), (0.0178, 0.016),
        (0.0178, 0.020), (0.0148, 0.022),
    ]
    body_objs.append(make_lathe_y('MuzzleThreadRings', thread_profile, 32, (0.0, 0.452, 0.014), m_brass))
    # Freio de boca CNC afilado octogonal com 2 câmaras + anel frontal coroado
    brake_sections = [
        (0.470, [(-0.013, -0.003), (-0.018, 0.004), (-0.018, 0.024), (-0.013, 0.031), (0.013, 0.031), (0.018, 0.024), (0.018, 0.004), (0.013, -0.003)]),
        (0.505, [(-0.014, -0.004), (-0.019, 0.004), (-0.019, 0.024), (-0.014, 0.032), (0.014, 0.032), (0.019, 0.024), (0.019, 0.004), (0.014, -0.004)]),
        (0.542, [(-0.012, -0.002), (-0.017, 0.005), (-0.017, 0.023), (-0.012, 0.030), (0.012, 0.030), (0.017, 0.023), (0.017, 0.005), (0.012, -0.002)]),
        (0.552, [(-0.010, 0.001),  (-0.014, 0.007), (-0.014, 0.021), (-0.010, 0.027), (0.010, 0.027), (0.014, 0.021), (0.014, 0.007), (0.010, 0.001)]),
    ]
    body_objs.append(make_loft_y('MuzzleBrake', brake_sections, m_gunmetal, bevel=0.0016, bevel_segs=3))
    for py in (0.491, 0.520):
        body_objs.append(make_box(f'MuzzlePort_{py}', (0.041, 0.014, 0.015), (0.0, py, 0.014), m_bore, bevel=0.0018, bevel_segs=2))
        body_objs.append(make_cyl_axis(f'MuzzleTopVent_{py}', 0.0042, 0.0042, 0.010, 24, (0.0, py, 0.030), m_bore, axis='Z', bevel=0.0))
    body_objs.append(make_cyl_axis('MuzzleCrownRing', 0.0138, 0.0128, 0.006, 28, (0.0, 0.553, 0.014), m_steel, axis='Y', bevel=0.0008))
    body_objs.append(make_cyl_axis('MuzzleBore', 0.0098, 0.0098, 0.026, 28, (0.0, 0.544, 0.014), m_bore, axis='Y', bevel=0.0))

    # --- 5. CORONHA ERGONÔMICA CURVA + APOIO DE BOCHECHA EM ARCO (SUBSURF) + SOLEIRA CONCAVA ---
    body_objs.append(
        extrude_profile_yz(
            'TacticalStock',
            [
                (-0.150, 0.044),
                (-0.185, 0.047),
                (-0.238, 0.045),
                (-0.276, 0.039),
                (-0.290, 0.014),
                (-0.294, -0.024),
                (-0.288, -0.056),
                (-0.258, -0.064),
                (-0.240, -0.044),
                (-0.230, -0.016),
                (-0.188, -0.010),
                (-0.150, -0.008),
            ],
            0.042,
            m_polymer,
            bevel=0.0034,
            bevel_segs=3,
        )
    )
    # Apoio de bochecha curvo ergonômico em arco (zero caixa!)
    cheek_arch = [
        (-0.024, 0.036), (-0.025, 0.047), (-0.018, 0.056), (-0.008, 0.059),
        (0.008, 0.059),  (0.018, 0.056),  (0.025, 0.047),  (0.024, 0.036),
        (0.018, 0.041),  (0.0, 0.046),    (-0.018, 0.041),
    ]
    body_objs.append(extrude_profile_xz('CheekRiser', cheek_arch, 0.106, m_rubber, y_offset=-0.214, bevel=0.0022, bevel_segs=3))
    # Tubo de apoio inferior curvo + trava ergonômica + anel QD de bandoleira
    body_objs.append(
        make_tube_curve(
            'StockStrutTube',
            [(0.0, -0.148, -0.018), (0.0, -0.185, -0.034), (0.0, -0.228, -0.045), (0.0, -0.255, -0.048)],
            0.0088,
            m_steel,
            res=16,
            bev_res=6,
        )
    )
    body_objs.append(make_box('StockLatch', (0.019, 0.044, 0.012), (0.0, -0.214, -0.052), m_alloy, rot_xyz=(0.24, 0.0, 0.0), bevel=0.0022, bevel_segs=3))
    body_objs.append(make_cyl_axis('StockQDSocket', 0.0075, 0.0075, 0.046, 24, (0.0, -0.256, 0.018), m_steel, axis='X', bevel=0.0010))
    # Soleira emborrachada curva côncava + fita hazard acompanhando o contorno
    body_objs.append(
        extrude_profile_yz(
            'RubberButtpad',
            [
                (-0.278, 0.039), (-0.296, 0.036), (-0.299, 0.006), (-0.298, -0.028),
                (-0.295, -0.060), (-0.282, -0.062), (-0.286, -0.022), (-0.284, 0.014),
            ],
            0.047,
            m_rubber,
            bevel=0.0032,
            bevel_segs=3,
        )
    )
    body_objs.append(make_box('StockTape', (0.047, 0.030, 0.052), (0.0, -0.264, 0.012), m_hazard, rot_xyz=(-0.06, 0.04, 0.0), bevel=0.0028, bevel_segs=3))

    # --- 6. TRILHO PICATINNY CONTÍNUO COM 24 DENTES REAIS + MIRA HOLOGRÁFICA EM ARCO CURVO ---
    rail_profile = [
        (-0.009, 0.053), (-0.012, 0.056), (-0.010, 0.059), (-0.013, 0.061),
        (0.013, 0.061),  (0.010, 0.059),  (0.012, 0.056),  (0.009, 0.053),
    ]
    body_objs.append(extrude_profile_xz('TopRailBase', rail_profile, 0.438, m_gunmetal, y_offset=0.082, bevel=0.0008, bevel_segs=2))
    for i in range(24):
        yy = -0.130 + i * 0.0182
        body_objs.append(make_box(f'PicTooth_{i}', (0.027, 0.0090, 0.0052), (0.0, yy, 0.0625), m_gunmetal, bevel=0.0009, bevel_segs=1))

    # Mira holográfica com capuz EM ARCO CURVO (zero retângulo reto!), torres serrilhadas 24 lados e trava QD
    body_objs.append(make_box('OpticMount', (0.039, 0.090, 0.012), (0.0, -0.104, 0.068), m_alloy, bevel=0.0022, bevel_segs=3))
    body_objs.append(make_box('OpticQDLever', (0.007, 0.030, 0.009), (-0.023, -0.104, 0.067), m_steel, rot_xyz=(0.0, 0.0, 0.08), bevel=0.0016, bevel_segs=3))
    optic_arch = [
        (-0.024, 0.072), (-0.026, 0.088), (-0.024, 0.106), (-0.017, 0.116), (-0.007, 0.119),
        (0.007, 0.119),  (0.017, 0.116),  (0.024, 0.106),  (0.026, 0.088),  (0.024, 0.072),
        (0.017, 0.072),  (0.019, 0.088),  (0.017, 0.104),  (0.011, 0.111),  (-0.011, 0.111),
        (-0.017, 0.104), (-0.019, 0.088), (-0.017, 0.072),
    ]
    body_objs.append(extrude_profile_xz('OpticHoodArch', optic_arch, 0.068, m_gunmetal, y_offset=-0.106, bevel=0.0018, bevel_segs=3))
    # Bateria frontal cilíndrica da mira + torres de ajuste usinadas (24 lados) + botão lateral
    body_objs.append(make_cyl_axis('OpticBatteryCap', 0.0095, 0.0095, 0.018, 24, (0.0, -0.066, 0.077), m_alloy, axis='Y', bevel=0.0012))
    body_objs.append(make_cyl_axis('OpticDialTop', 0.0068, 0.0064, 0.008, 24, (0.0, -0.096, 0.122), m_brass, axis='Z', bevel=0.0010))
    body_objs.append(make_cyl_axis('OpticDialSide', 0.0068, 0.0064, 0.008, 24, (0.027, -0.096, 0.092), m_brass, axis='X', bevel=0.0010))
    body_objs.append(make_cyl_axis('OpticPowerBtn', 0.0044, 0.0044, 0.006, 24, (-0.026, -0.086, 0.082), m_steel, axis='X', bevel=0.0008))
    # Lente de vidro translúcido separada (material OpticGlass)
    glass_objs.append(make_box('OpticGlassLens', (0.032, 0.0025, 0.032), (0.0, -0.104, 0.093), m_glass, bevel=0.0))

    # --- 7. BOBINA DE COBRE ALTA RESOLUÇÃO (32x16) + 2 CABOS CURVOS EM CONECTORES USINADOS ---
    body_objs.append(make_box('CoilCradle', (0.038, 0.092, 0.013), (0.0, -0.002, 0.064), m_alloy, bevel=0.0022, bevel_segs=3))
    body_objs.append(make_cyl_axis('CoilInnerCore', 0.0096, 0.0096, 0.088, 32, (0.0, -0.002, 0.077), m_gunmetal, axis='Y', bevel=0.0012))
    for i in range(7):
        body_objs.append(make_torus_y(f'CopperCoil_{i}', 0.0148, 0.0038, 28, 12, (0.0, -0.034 + i * 0.0112, 0.077), m_copper))
    # Conectores usinados (colar + porca hex + bota) e DOIS cabos trançados curvos entrando nos conectores!
    body_objs.extend(make_curved_connector('CableConnA', (-0.019, -0.028, 0.076), m_brass, m_steel, axis='X'))
    body_objs.extend(make_curved_connector('CableConnB', (-0.030, 0.082, 0.038), m_brass, m_steel, axis='X'))
    body_objs.append(
        make_tube_curve(
            'PowerCableMain',
            [
                (-0.026, -0.028, 0.076),
                (-0.044, -0.014, 0.066),
                (-0.047, 0.022, 0.046),
                (-0.044, 0.060, 0.035),
                (-0.037, 0.082, 0.038),
            ],
            0.0046,
            m_rubber,
            res=16,
            bev_res=4,
        )
    )
    # Segundo cabo menor saindo da frente da bobina para o guarda-mão (com conectores dedicados)
    body_objs.extend(make_curved_connector('CableConnC', (0.019, 0.026, 0.076), m_brass, m_steel, axis='X'))
    body_objs.extend(make_curved_connector('CableConnD', (0.028, 0.136, 0.034), m_brass, m_steel, axis='X'))
    body_objs.append(
        make_tube_curve(
            'PowerCableAux',
            [
                (0.026, 0.026, 0.076),
                (0.040, 0.056, 0.064),
                (0.042, 0.104, 0.044),
                (0.035, 0.136, 0.034),
            ],
            0.0036,
            m_rubber,
            res=14,
            bev_res=4,
        )
    )
    # Braçadeiras curvas segurando o tubo neon do topo
    body_objs.append(make_cyl_axis('NeonClampRear', 0.0135, 0.0135, 0.016, 24, (0.0, 0.072, 0.077), m_steel, axis='Y', bevel=0.0014))
    body_objs.append(make_cyl_axis('NeonClampFront', 0.0135, 0.0135, 0.016, 24, (0.0, 0.280, 0.077), m_steel, axis='Y', bevel=0.0014))
    body_objs.append(make_box('NeonClampRearFoot', (0.024, 0.016, 0.014), (0.0, 0.072, 0.065), m_alloy, bevel=0.0016, bevel_segs=3))
    body_objs.append(make_box('NeonClampFrontFoot', (0.024, 0.016, 0.014), (0.0, 0.280, 0.065), m_alloy, bevel=0.0016, bevel_segs=3))

    # --- 8. CARREGADOR BANANA REALMENTE CURVO + EMPUNHADURA COM SULCOS DE DEDOS + GATILHO CURVO ---
    body_objs.append(
        extrude_profile_yz(
            'CurvedMag',
            [
                (0.032, -0.040),
                (0.090, -0.040),
                (0.094, -0.072),
                (0.102, -0.106),
                (0.114, -0.140),
                (0.120, -0.156),
                (0.060, -0.168),
                (0.052, -0.144),
                (0.042, -0.110),
                (0.035, -0.074),
            ],
            0.032,
            m_polymer,
            bevel=0.0028,
            bevel_segs=3,
        )
    )
    for i in range(4):
        t_m = i / 3.0
        rz = -0.064 - t_m * 0.072
        ry = 0.064 + t_m * t_m * 0.020 + t_m * 0.006
        rot_x = -0.12 - t_m * 0.16
        body_objs.append(make_box(f'MagRib_{i}', (0.035, 0.058, 0.0055), (0.0, ry, rz), m_polymer, rot_xyz=(rot_x, 0.0, 0.0), bevel=0.0014, bevel_segs=2))
    body_objs.append(make_box('MagTape', (0.037, 0.064, 0.028), (0.0, 0.080, -0.120), m_hazard, rot_xyz=(-0.22, 0.0, 0.0), bevel=0.0026, bevel_segs=3))
    body_objs.append(make_box('MagFloorplate', (0.039, 0.068, 0.012), (0.0, 0.091, -0.162), m_alloy, rot_xyz=(-0.24, 0.0, 0.0), bevel=0.0024, bevel_segs=3))

    # Empunhadura tática ergonômica com curvas de dedos na frente + lombada traseira orgânica (Subsurf!)
    body_objs.append(
        extrude_profile_yz(
            'PistolGrip',
            [
                (-0.064, -0.024),
                (-0.106, -0.024),
                (-0.116, -0.048),
                (-0.125, -0.078),
                (-0.133, -0.112),
                (-0.140, -0.144),
                (-0.096, -0.150),
                (-0.089, -0.126),
                (-0.083, -0.114),
                (-0.085, -0.098),
                (-0.077, -0.084),
                (-0.079, -0.068),
                (-0.070, -0.050),
            ],
            0.035,
            m_polymer,
            bevel=0.0036,
            bevel_segs=3,
        )
    )
    body_objs.append(make_box('GripBackstrap', (0.031, 0.013, 0.096), (0.0, -0.124, -0.086), m_rubber, rot_xyz=(-0.24, 0.0, 0.0), bevel=0.0030, bevel_segs=2, subsurf=1))
    body_objs.append(make_box('GripTape', (0.040, 0.045, 0.034), (0.0, -0.105, -0.090), m_hazard, rot_xyz=(-0.24, 0.0, 0.0), bevel=0.0028, bevel_segs=3))
    body_objs.append(
        make_tube_curve(
            'TriggerGuard',
            [
                (0.0, -0.068, -0.028),
                (0.0, -0.060, -0.065),
                (0.0, -0.028, -0.071),
                (0.0, 0.004, -0.065),
                (0.0, 0.018, -0.032),
            ],
            0.0038,
            m_alloy,
            res=20,
            bev_res=6,
        )
    )
    # Gatilho curvo em crescente (zero bloco reto!)
    body_objs.append(
        extrude_profile_yz(
            'Trigger',
            [
                (-0.032, -0.028), (-0.027, -0.028), (-0.032, -0.042), (-0.031, -0.056),
                (-0.037, -0.057), (-0.039, -0.043),
            ],
            0.0065,
            m_steel,
            bevel=0.0012,
            bevel_segs=2,
        )
    )

    # --- 9. PARAFUSOS ALLEN METÁLICOS REAIS (24 LADOS) COM MIOLO HEXAGONAL VAZADO ---
    screw_locs = [
        (-0.033, -0.114, 0.034),
        (-0.033, -0.114, -0.004),
        (-0.033, 0.094, 0.034),
        (-0.033, 0.094, -0.004),
        (-0.029, 0.160, 0.032),
        (-0.028, 0.238, 0.030),
        (-0.026, 0.286, 0.028),
        (-0.027, -0.144, 0.034),
        (-0.027, -0.144, 0.002),
        (-0.020, -0.128, 0.068),
        (-0.020, -0.080, 0.068),
        (-0.012, 0.336, -0.004),
    ]
    for idx, loc in enumerate(screw_locs):
        body_objs.extend(make_socket_screw_x(f'AllenScrew_{idx}', loc, m_steel, m_bore))

    # --- 10. PEÇAS NEON CIANO (material separado NeonCharge, acende com a Carga!) ---
    neon_objs.append(make_cyl_axis('NeonTopTube', 0.0080, 0.0080, 0.244, 28, (0.0, 0.176, 0.077), m_neon, axis='Y', bevel=0.0014))
    neon_objs.append(make_box('NeonSideStripL', (0.006, 0.156, 0.007), (-0.0285, 0.208, 0.032), m_neon, bevel=0.0016, bevel_segs=2))
    neon_objs.append(make_box('NeonSideStripR', (0.006, 0.156, 0.007), (0.0285, 0.208, 0.032), m_neon, bevel=0.0016, bevel_segs=2))
    neon_objs.append(make_box('NeonSightBar', (0.020, 0.006, 0.0055), (0.0, -0.142, 0.074), m_neon, bevel=0.0012, bevel_segs=2))
    neon_objs.append(make_cyl_axis('NeonReticleDot', 0.0022, 0.0022, 0.0032, 24, (0.0, -0.104, 0.093), m_neon, axis='Y', bevel=0.0))

    return body_objs, glass_objs, neon_objs


# ============================================================================
# MÃOS E ANTEBRAÇOS CYBERPUNK NEON (jaqueta técnica refletiva, placas metálicas
# cibernéticas no antebraço, juntas mecânicas no punho, faixas de LED, luvas
# táticas blindadas com costuras luminosas e dedos anatômicos bem modelados)
# ============================================================================
def eval_bezier3(pts, t):
    p0, p1, p2, p3 = pts
    u = 1.0 - t
    return (u ** 3) * p0 + 3 * (u ** 2) * t * p1 + 3 * u * (t ** 2) * p2 + (t ** 3) * p3


def eval_bezier3_tan(pts, t):
    p0, p1, p2, p3 = pts
    u = 1.0 - t
    v = 3 * (u ** 2) * (p1 - p0) + 6 * u * t * (p2 - p1) + 3 * (t ** 2) * (p3 - p2)
    return v.normalized()


def curved_arm_frame(pts, t):
    """Referencial ortonormal (pos, tangent, right, up) ao longo da curva orgânica do antebraço."""
    pos = eval_bezier3(pts, t)
    tan = eval_bezier3_tan(pts, t)
    ref_up = Vector((0.0, 0.0, 1.0))
    right = tan.cross(ref_up)
    if right.length < 1e-4:
        right = Vector((1.0, 0.0, 0.0))
    else:
        right.normalize()
    up = right.cross(tan).normalized()
    return pos, tan, right, up


def make_curved_sleeve(name, ctrl_pts, r0, r1, segs, mat, steps=26, wrinkles=5):
    """Manga orgânica curva de jaqueta técnica (zero cilindro reto!) com anatomia do antebraço e dobras de tecido."""
    bm = bmesh.new()
    rings = []
    for k in range(steps + 1):
        t = k / float(steps)
        pos, tan, right, up = curved_arm_frame(ctrl_pts, t)
        # Contorno muscular anatômico suave do antebraço (leve volume no braquiorradial, afinando até o punho)
        muscle = math.sin(t * math.pi) * 0.0045 * (1.0 - 0.35 * t)
        base_r = r0 * (1.0 - t) + r1 * t + muscle
        # Dobras diagonais modeladas de tecido mais fortes perto do punho
        fold_env = math.sin(min(1.0, max(0.0, (t - 0.18) / 0.80)) * math.pi)
        ring = []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            diag_fold = math.sin(t * wrinkles * math.pi * 2.0 + a * 1.0) * 0.0028 * fold_env
            micro_fold = math.cos(t * (wrinkles * 2.3) * math.pi * 2.0 - a * 2.0) * 0.0011 * fold_env
            oval_x = 1.06 + 0.04 * math.cos(a * 2.0)
            oval_z = 0.92 + 0.04 * math.sin(a * 2.0)
            rad = base_r + diag_fold + micro_fold
            pt = pos + right * (math.cos(a) * rad * oval_x) + up * (math.sin(a) * rad * oval_z)
            ring.append(bm.verts.new(pt))
        rings.append(ring)
    for k in range(steps):
        ra, rb = rings[k], rings[k + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((ra[i], ra[ni], rb[ni], rb[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return make_mesh_obj(name, bm, mat, bevel=0.0)


def make_curved_arm_shell(name, ctrl_pts, t0, t1, r_base0, r_base1, thick, ang_deg0, ang_deg1, mat, t_steps=10, a_steps=12, bevel=0.0016):
    """Placa cibernética curva com espessura real e chanfro 3 segmentos abraçando organicamente o antebraço."""
    bm = bmesh.new()
    outer_grid = []
    inner_grid = []
    a0 = math.radians(ang_deg0)
    a1 = math.radians(ang_deg1)
    for kt in range(t_steps + 1):
        u = kt / float(t_steps)
        t = t0 + (t1 - t0) * u
        pos, tan, right, up = curved_arm_frame(ctrl_pts, t)
        muscle = math.sin(t * math.pi) * 0.0045 * (1.0 - 0.35 * t)
        r_in = (r_base0 * (1.0 - t) + r_base1 * t + muscle) * 0.99
        # Leve afinamento nas pontas longitudinais da placa para silhueta agressiva
        edge_taper = 0.86 + 0.14 * math.sin(u * math.pi)
        r_out = r_in + thick * edge_taper
        row_out = []
        row_in = []
        for ka in range(a_steps + 1):
            va = ka / float(a_steps)
            ang = a0 + (a1 - a0) * va
            ca, sa = math.cos(ang), math.sin(ang)
            pt_in = pos + right * (ca * r_in * 1.06) + up * (sa * r_in * 0.94)
            pt_out = pos + right * (ca * r_out * 1.06) + up * (sa * r_out * 0.94)
            row_in.append(bm.verts.new(pt_in))
            row_out.append(bm.verts.new(pt_out))
        outer_grid.append(row_out)
        inner_grid.append(row_in)
    # Faces externas e internas
    for kt in range(t_steps):
        for ka in range(a_steps):
            bm.faces.new((outer_grid[kt][ka], outer_grid[kt][ka + 1], outer_grid[kt + 1][ka + 1], outer_grid[kt + 1][ka]))
            bm.faces.new((inner_grid[kt][ka + 1], inner_grid[kt][ka], inner_grid[kt + 1][ka], inner_grid[kt + 1][ka + 1]))
    # Bordas laterais (espessura real da placa!)
    for kt in range(t_steps):
        bm.faces.new((inner_grid[kt][0], outer_grid[kt][0], outer_grid[kt + 1][0], inner_grid[kt + 1][0]))
        bm.faces.new((outer_grid[kt][a_steps], inner_grid[kt][a_steps], inner_grid[kt + 1][a_steps], outer_grid[kt + 1][a_steps]))
    # Bordas traseira e frontal
    for ka in range(a_steps):
        bm.faces.new((outer_grid[0][ka], inner_grid[0][ka], inner_grid[0][ka + 1], outer_grid[0][ka + 1]))
        bm.faces.new((inner_grid[t_steps][ka], outer_grid[t_steps][ka], outer_grid[t_steps][ka + 1], inner_grid[t_steps][ka + 1]))
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=3)


def make_curved_arm_tube_pts(ctrl_pts, t0, t1, r_base0, r_base1, r_offset, ang_deg, n_pts=8):
    """Gera pontos 3D ao longo da superfície curva do antebraço para tubos neon e cabos orgânicos."""
    ang = math.radians(ang_deg)
    ca, sa = math.cos(ang), math.sin(ang)
    pts = []
    for k in range(n_pts):
        u = k / float(n_pts - 1)
        t = t0 + (t1 - t0) * u
        pos, tan, right, up = curved_arm_frame(ctrl_pts, t)
        muscle = math.sin(t * math.pi) * 0.0045 * (1.0 - 0.35 * t)
        rad = (r_base0 * (1.0 - t) + r_base1 * t + muscle) + r_offset
        pt = pos + right * (ca * rad * 1.06) + up * (sa * rad * 0.94)
        pts.append((pt.x, pt.y, pt.z))
    return pts


def make_limb_segment(name, p0, p1, r0, r1, segs, mat, squash_x=1.0, squash_z=1.0, subsurf=1):
    """Segmento anatômico orgânico suave (com Subsurf) entre dois pontos 3D."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    dv = v1 - v0
    length = max(1e-5, dv.length)
    bm = bmesh.new()
    rings_spec = [
        (0.0, r0 * 0.38),
        (0.10, r0 * 0.92),
        (0.28, r0),
        (0.72, r1),
        (0.90, r1 * 0.92),
        (1.0, r1 * 0.38),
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
    return make_mesh_obj(name, bm, mat, bevel=0.0, subsurf=subsurf)


def make_oriented_plate(name, p0, p1, offset_local, size_xyz, mat, bevel=0.0018):
    """Placa metálica chanfrada alinhada exatamente ao eixo do antebraço/dedo."""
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
    """Colar/anel mecânico chanfrado (24-28 lados) alinhado ao braço/punho."""
    segs = max(segs, 24) if segs >= 16 else segs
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
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=2)


def make_anatomical_phalanx(name, p0, p1, r0, r1, mat, is_tip=False, segs=16):
    """Falange orgânica enluvada com contorno articular suave, dobras de tecido e ponta afilada realista."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    dv = v1 - v0
    length = max(1e-5, dv.length)
    bm = bmesh.new()
    if is_tip:
        rings_spec = [
            (0.0, r0 * 0.48, 1.06, 0.86),
            (0.14, r0 * 1.04, 1.10, 0.86),
            (0.48, (r0 + r1) * 0.50, 1.06, 0.80),
            (0.80, r1 * 0.94, 1.02, 0.74),
            (0.95, r1 * 0.64, 0.94, 0.62),
            (1.0, r1 * 0.25, 0.85, 0.56),
        ]
    else:
        rings_spec = [
            (0.0, r0 * 0.45, 1.06, 0.86),
            (0.16, r0 * 1.05, 1.10, 0.86),
            (0.50, (r0 + r1) * 0.48, 1.04, 0.82),
            (0.84, r1 * 1.04, 1.08, 0.84),
            (1.0, r1 * 0.45, 1.02, 0.82),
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
    return make_mesh_obj(name, bm, mat, bevel=0.0, subsurf=0)


def add_cyber_finger(objs, prefix, joints, radii, m_glove, m_grip_tip, m_armor, m_crease, armor_dir=(0, 0, 1)):
    """Dedo tático totalmente enluvado (couro CC0 + ponta aderente + dobras duplas nas juntas + placas dorsais)."""
    a_dir = Vector(armor_dir).normalized()
    for i in range(len(joints) - 1):
        is_tip = (i == len(joints) - 2)
        mat = m_grip_tip if is_tip else m_glove
        objs.append(make_anatomical_phalanx(f'{prefix}_ph{i}', joints[i], joints[i + 1], radii[i], radii[i + 1], mat, is_tip=is_tip))
        v0, v1 = Vector(joints[i]), Vector(joints[i + 1])
        dv = v1 - v0
        seg_len = dv.length
        # Dobra articulada dupla da luva entre falanges (cria sombra real e textura de junta flexível!)
        if i > 0:
            t_dir = dv.normalized()
            objs.append(
                make_oriented_collar(
                    f'{prefix}_joint{i}a',
                    v0 - t_dir * 0.0022,
                    dv,
                    radii[i] * 1.09,
                    radii[i] * 0.72,
                    0.0026,
                    12,
                    m_crease,
                    bevel=0.0,
                )
            )
            objs.append(
                make_oriented_collar(
                    f'{prefix}_joint{i}b',
                    v0 + t_dir * 0.0022,
                    dv,
                    radii[i] * 1.07,
                    radii[i] * 0.72,
                    0.0026,
                    12,
                    m_glove,
                    bevel=0.0,
                )
            )
        # Placa dorsal blindada chanfrada (3 segmentos) na 1ª e 2ª falanges
        if i == 0:
            off = a_dir * (radii[0] * 0.80)
            objs.append(
                make_oriented_plate(
                    f'{prefix}_plate0',
                    v0 + off,
                    v1 + off,
                    (0, 0, 0),
                    (radii[0] * 1.50, seg_len * 0.74, radii[0] * 0.48),
                    m_armor,
                    bevel=0.0012,
                )
            )
        elif i == 1:
            off = a_dir * (radii[1] * 0.78)
            objs.append(
                make_oriented_plate(
                    f'{prefix}_plate1',
                    v0 + off,
                    v1 + off,
                    (0, 0, 0),
                    (radii[1] * 1.34, seg_len * 0.56, radii[1] * 0.38),
                    m_armor,
                    bevel=0.0010,
                )
            )


def build_cyber_led_material():
    mat = bpy.data.materials.new(name='CyberArmLED')
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (0.04, 0.78, 0.95, 1.0)
        bsdf.inputs['Emission Color'].default_value = (0.04, 0.88, 1.0, 1.0)
        bsdf.inputs['Emission Strength'].default_value = 2.4
        bsdf.inputs['Roughness'].default_value = 0.16
    return mat


def build_cyber_glow_material():
    mat = bpy.data.materials.new(name='CyberArmGlow')
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (0.04, 0.88, 1.0, 1.0)
        bsdf.inputs['Emission Color'].default_value = (0.04, 0.88, 1.0, 1.0)
        bsdf.inputs['Emission Strength'].default_value = 1.4
        bsdf.inputs['Alpha'].default_value = 0.24
    return mat


def build_fps_hands():
    """Braços/mãos orgânicos cyberpunk (curvas reais, dobras de tecido CC0, placas curvas com chanfro, tubos neon e luvas de couro CC0)."""
    m_tech_jacket = build_modern_pbr_material(
        'CyberTechJacket',
        base_color=(0.024, 0.027, 0.036, 1.0),
        edge_wear_color=(0.14, 0.16, 0.22, 1.0),
        metallic=0.10,
        roughness=0.70,
        edge_wear_strength=0.22,
        bump_kind='polymer_stipple',
        bump_strength=0.52,
        cc0_set='denim_fabric_06',
        cc0_scale=9.5,
    )
    m_cyber_plate = build_modern_pbr_material(
        'CyberTitaniumPlate',
        base_color=(0.044, 0.048, 0.062, 1.0),
        edge_wear_color=(0.58, 0.62, 0.70, 1.0),
        metallic=0.92,
        roughness=0.22,
        edge_wear_strength=0.70,
        bump_kind='brushed_metal',
        bump_strength=0.28,
        cc0_set='metal_plate',
        cc0_scale=5.2,
    )
    m_dark_trim = build_modern_pbr_material(
        'CyberDarkTrim',
        base_color=(0.12, 0.13, 0.17, 1.0),
        edge_wear_color=(0.66, 0.70, 0.78, 1.0),
        metallic=0.94,
        roughness=0.18,
        edge_wear_strength=0.45,
        bump_kind='brushed_metal',
        bump_strength=0.22,
        cc0_set='metal_plate',
        cc0_scale=6.0,
    )
    m_brass_pin = build_modern_pbr_material(
        'CyberBrassPin',
        base_color=(0.76, 0.52, 0.14, 1.0),
        edge_wear_color=(0.98, 0.82, 0.40, 1.0),
        metallic=0.96,
        roughness=0.20,
        edge_wear_strength=0.35,
        bump_kind='brushed_metal',
        bump_strength=0.16,
    )
    m_glove = build_modern_pbr_material(
        'CyberGloveLeather',
        base_color=(0.028, 0.030, 0.038, 1.0),
        edge_wear_color=(0.20, 0.22, 0.28, 1.0),
        metallic=0.10,
        roughness=0.46,
        edge_wear_strength=0.40,
        bump_kind='polymer_stipple',
        bump_strength=0.55,
        cc0_set='fabric_leather_02',
        cc0_scale=11.0,
    )
    m_grip_tip = build_modern_pbr_material(
        'CyberGloveGripTip',
        base_color=(0.016, 0.018, 0.024, 1.0),
        edge_wear_color=(0.14, 0.16, 0.22, 1.0),
        metallic=0.06,
        roughness=0.64,
        edge_wear_strength=0.28,
        bump_kind='rubber_rib',
        bump_strength=0.62,
        cc0_set='fabric_leather_02',
        cc0_scale=16.0,
    )
    m_bore = build_modern_pbr_material(
        'CyberRecessDark',
        base_color=(0.005, 0.005, 0.008, 1.0),
        edge_wear_color=(0.02, 0.02, 0.03, 1.0),
        metallic=0.25,
        roughness=0.88,
        edge_wear_strength=0.0,
        bump_strength=0.12,
    )
    m_arm_led = build_cyber_led_material()
    m_arm_glow = build_cyber_glow_material()

    objs = []
    led_objs = []
    glow_objs = []

    def add_neon_tube(name, pts, radius=0.0038, res=14, bev_res=4):
        led_objs.append(make_tube_curve(name, pts, radius, m_arm_led, res=res, bev_res=bev_res))
        glow_objs.append(make_tube_curve(f'{name}_Glow', pts, radius + 0.0028, m_arm_glow, res=max(8, res - 4), bev_res=3))

    def add_neon_collar(name, center, axis_vec, r_out, r_in, length):
        led_objs.append(make_oriented_collar(name, center, axis_vec, r_out, r_in, length, 28, m_arm_led, bevel=0.0008))
        glow_objs.append(make_oriented_collar(f'{name}_Glow', center, axis_vec, r_out + 0.0036, r_in, length + 0.0044, 24, m_arm_glow, bevel=0.0010))

    # ========================================================================
    # BRAÇO E MÃO ESQUERDA (ORGÂNICO CURVO, PLACAS CONFORMADAS E TUBOS NEON!)
    # ========================================================================
    L_ctrl = [
        Vector((-0.30, -0.23, -0.28)),
        Vector((-0.23, -0.10, -0.19)),
        Vector((-0.135, 0.045, -0.115)),
        Vector((-0.066, 0.148, -0.074)),
    ]
    L_r0, L_r1 = 0.050, 0.034

    # Manga curva orgânica de jaqueta técnica CC0 com dobras diagonais modeladas
    objs.append(make_curved_sleeve('L_TechSleeve', L_ctrl, L_r0, L_r1, 24, m_tech_jacket, steps=20, wrinkles=5))
    # Braçadeira curva com fivela chanfrada no meio do antebraço
    l_strap_p, l_strap_t, _, _ = curved_arm_frame(L_ctrl, 0.42)
    objs.append(make_oriented_collar('L_ForearmStrap', l_strap_p, l_strap_t, 0.047, 0.039, 0.024, 24, m_cyber_plate, bevel=0.0014))
    objs.append(make_curved_arm_shell('L_StrapBuckle', L_ctrl, 0.39, 0.45, L_r0 + 0.004, L_r1 + 0.004, 0.006, 68, 112, m_dark_trim, t_steps=3, a_steps=5, bevel=0.0012))

    # Placa cibernética CURVA abraçando organicamente o dorso do antebraço esquerdo (com espessura e chanfro 3 segs!)
    objs.append(make_curved_arm_shell('L_CyberForearmShell', L_ctrl, 0.50, 0.94, L_r0, L_r1, 0.0095, 38, 142, m_cyber_plate, t_steps=8, a_steps=10, bevel=0.0018))
    # Canaleta escura rebaixada no centro da placa cibernética para alto contraste dos tubos neon
    objs.append(make_curved_arm_shell('L_CyberCenterRecess', L_ctrl, 0.53, 0.91, L_r0 + 0.007, L_r1 + 0.007, 0.0038, 66, 114, m_bore, t_steps=6, a_steps=6, bevel=0.0))

    # DOIS TUBOS NEON CURVOS percorrendo a placa cibernética + 3 arcos LED transversais!
    l_tube_pts_a = make_curved_arm_tube_pts(L_ctrl, 0.54, 0.92, L_r0, L_r1, 0.0112, 62, n_pts=8)
    l_tube_pts_b = make_curved_arm_tube_pts(L_ctrl, 0.54, 0.92, L_r0, L_r1, 0.0112, 118, n_pts=8)
    add_neon_tube('L_ArmLED_TubeA', l_tube_pts_a, radius=0.0042, res=14, bev_res=4)
    add_neon_tube('L_ArmLED_TubeB', l_tube_pts_b, radius=0.0042, res=14, bev_res=4)
    for idx_b, tb in enumerate((0.63, 0.73, 0.83)):
        pos, tan, right, up = curved_arm_frame(L_ctrl, tb)
        muscle = math.sin(tb * math.pi) * 0.0045 * (1.0 - 0.35 * tb)
        rad = (L_r0 * (1.0 - tb) + L_r1 * tb + muscle) + 0.0115
        arc_pts = []
        for ka in range(5):
            ang = math.radians(72 + ka * 9)
            pt = pos + right * (math.cos(ang) * rad * 1.06) + up * (math.sin(ang) * rad * 0.94)
            arc_pts.append((pt.x, pt.y, pt.z))
        add_neon_tube(f'L_ArmLED_Arc{idx_b}', arc_pts, radius=0.0028, res=10, bev_res=4)

    # Presilhas curvas usinadas + pinos de latão prendendo os tubos neon na placa do antebraço
    for tc in (0.57, 0.89):
        objs.append(make_curved_arm_shell(f'L_TubeClamp_{tc}', L_ctrl, tc - 0.018, tc + 0.018, L_r0 + 0.008, L_r1 + 0.008, 0.0068, 48, 132, m_dark_trim, t_steps=3, a_steps=10, bevel=0.0010))
        pos, tan, right, up = curved_arm_frame(L_ctrl, tc)
        muscle = math.sin(tc * math.pi) * 0.0045 * (1.0 - 0.35 * tc)
        rad = (L_r0 * (1.0 - tc) + L_r1 * tc + muscle) + 0.0145
        for ang_b in (54, 126):
            a_r = math.radians(ang_b)
            bp = pos + right * (math.cos(a_r) * rad * 1.06) + up * (math.sin(a_r) * rad * 0.94)
            objs.append(make_cyl_axis(f'L_Bolt_{tc}_{ang_b}', 0.0028, 0.0028, 0.0038, 16, (bp.x, bp.y, bp.z), m_brass_pin, axis='Z', bevel=0.0005))

    # Cabo cibernético curvo conectando a placa do antebraço à junta mecânica do punho (com conectores!)
    l_conduit_pts = make_curved_arm_tube_pts(L_ctrl, 0.56, 0.97, L_r0, L_r1, 0.0085, 148, n_pts=8)
    objs.append(make_tube_curve('L_ArmConduitCable', l_conduit_pts, 0.0036, m_grip_tip, res=18, bev_res=6))

    # Junta mecânica cibernética de 28 lados no punho esquerdo + ANEL NEON COLORIDO GROSSO
    L_wpos, L_wtan, _, _ = curved_arm_frame(L_ctrl, 0.985)
    L_wrist_c = L_wpos + L_wtan * 0.014
    objs.append(make_oriented_collar('L_WristMechBase', L_wrist_c, L_wtan, 0.0365, 0.027, 0.028, 28, m_cyber_plate, bevel=0.0016))
    objs.append(make_oriented_collar('L_WristTrimRing', L_wrist_c + L_wtan * 0.011, L_wtan, 0.0380, 0.030, 0.0068, 28, m_dark_trim, bevel=0.0010))
    add_neon_collar('L_WristLEDRing', L_wrist_c - L_wtan * 0.003, L_wtan, 0.0390, 0.032, 0.0076)
    objs.append(make_limb_segment('L_WristInner', L_wpos, (-0.034, 0.194, -0.042), 0.029, 0.026, 16, m_glove, subsurf=1))

    # Palma orgânica (Subsurf!) + volume tenar do polegar + dorso blindado curvo + costuras luminosas curvas!
    objs.append(make_limb_segment('L_PalmMain', (-0.032, 0.192, -0.042), (-0.008, 0.228, -0.032), 0.031, 0.030, 16, m_glove, squash_x=1.20, squash_z=0.66, subsurf=1))
    objs.append(make_limb_segment('L_ThenarPad', (-0.028, 0.190, -0.036), (-0.032, 0.214, -0.018), 0.016, 0.014, 14, m_glove, squash_x=0.95, squash_z=0.82, subsurf=1))
    objs.append(make_box('L_DorsalArmor', (0.011, 0.052, 0.023), (-0.038, 0.214, -0.031), m_cyber_plate, rot_xyz=(0.0, 0.34, 0.14), bevel=0.0026, bevel_segs=3))
    # Costuras luminosas CURVAS seguindo o contorno da luva esquerda
    add_neon_tube(
        'L_GloveLEDSeam_Outer',
        [(-0.044, 0.188, -0.034), (-0.045, 0.205, -0.027), (-0.044, 0.224, -0.024), (-0.040, 0.240, -0.026)],
        radius=0.0026,
        res=14,
        bev_res=5,
    )
    add_neon_tube(
        'L_GloveLEDSeam_Thumb',
        [(-0.041, 0.196, -0.026), (-0.041, 0.214, -0.015), (-0.038, 0.232, -0.007)],
        radius=0.0024,
        res=12,
        bev_res=5,
    )
    for ky in (0.195, 0.209, 0.223, 0.237):
        objs.append(make_box(f'L_KnucklePlate_{ky}', (0.0088, 0.0118, 0.0108), (-0.040, ky, -0.035), m_dark_trim, rot_xyz=(0.0, 0.25, 0.12), bevel=0.0018, bevel_segs=3))

    # Polegar e 4 dedos esquerdos totalmente enluvados (couro CC0 + Subsurf + dobras duplas nas juntas)
    add_cyber_finger(
        objs, 'L_Thumb',
        [(-0.031, 0.197, -0.022), (-0.035, 0.222, -0.008), (-0.034, 0.246, 0.000), (-0.032, 0.264, 0.003)],
        [0.0102, 0.0090, 0.0080, 0.0068], m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(-1, 0, 0.4)
    )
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
            frad, m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(0, 0, -1)
        )

    # ========================================================================
    # BRAÇO E MÃO DIREITA (ORGÂNICO CURVO, PLACAS CONFORMADAS E LUVA FECHADA!)
    # ========================================================================
    R_ctrl = [
        Vector((0.21, -0.45, -0.25)),
        Vector((0.165, -0.35, -0.185)),
        Vector((0.102, -0.255, -0.132)),
        Vector((0.054, -0.172, -0.094)),
    ]
    R_r0, R_r1 = 0.050, 0.034

    objs.append(make_curved_sleeve('R_TechSleeve', R_ctrl, R_r0, R_r1, 24, m_tech_jacket, steps=18, wrinkles=4))
    objs.append(make_curved_arm_shell('R_CyberForearmShell', R_ctrl, 0.64, 0.94, R_r0, R_r1, 0.0090, 42, 138, m_cyber_plate, t_steps=7, a_steps=9, bevel=0.0018))
    add_neon_tube('R_ArmLED_TubeA', make_curved_arm_tube_pts(R_ctrl, 0.68, 0.92, R_r0, R_r1, 0.0108, 66, n_pts=6), radius=0.0038, res=12, bev_res=4)
    add_neon_tube('R_ArmLED_TubeB', make_curved_arm_tube_pts(R_ctrl, 0.68, 0.92, R_r0, R_r1, 0.0108, 114, n_pts=6), radius=0.0038, res=12, bev_res=4)

    R_wpos, R_wtan, _, _ = curved_arm_frame(R_ctrl, 0.985)
    R_wrist_c = R_wpos + R_wtan * 0.012
    objs.append(make_oriented_collar('R_WristMechBase', R_wrist_c, R_wtan, 0.0355, 0.027, 0.026, 28, m_cyber_plate, bevel=0.0016))
    objs.append(make_oriented_collar('R_WristTrimRing', R_wrist_c + R_wtan * 0.010, R_wtan, 0.0372, 0.030, 0.0068, 28, m_dark_trim, bevel=0.0010))
    add_neon_collar('R_WristLEDRing', R_wrist_c - R_wtan * 0.003, R_wtan, 0.0384, 0.032, 0.0072)
    objs.append(make_limb_segment('R_WristInner', R_wpos, (0.030, -0.124, -0.072), 0.029, 0.027, 16, m_glove, subsurf=1))

    # Palma/dorso orgânico blindado da luva direita + costuras luminosas curvas + protetores de juntas
    objs.append(make_limb_segment('R_PalmMain', (0.031, -0.126, -0.074), (0.024, -0.078, -0.078), 0.031, 0.029, 16, m_glove, squash_x=0.66, squash_z=1.20, subsurf=1))
    objs.append(make_limb_segment('R_ThenarPad', (0.018, -0.120, -0.064), (-0.004, -0.106, -0.052), 0.016, 0.014, 14, m_glove, squash_x=0.92, squash_z=0.88, subsurf=1))
    objs.append(make_box('R_DorsalArmor', (0.010, 0.030, 0.054), (0.036, -0.090, -0.078), m_cyber_plate, rot_xyz=(0.20, 0.0, 0.0), bevel=0.0026, bevel_segs=3))
    add_neon_tube(
        'R_GloveLEDSeam_Main',
        [(0.042, -0.102, -0.054), (0.043, -0.095, -0.074), (0.041, -0.090, -0.096), (0.038, -0.092, -0.108)],
        radius=0.0025,
        res=14,
        bev_res=5,
    )
    add_neon_tube(
        'R_GloveLEDSeam_Thumb',
        [(0.004, -0.114, -0.050), (-0.014, -0.104, -0.044), (-0.026, -0.088, -0.036)],
        radius=0.0024,
        res=12,
        bev_res=5,
    )
    for kz in (-0.058, -0.073, -0.088, -0.102):
        objs.append(make_box(f'R_KnucklePlate_{kz}', (0.0088, 0.0118, 0.0108), (0.037, -0.080, kz), m_dark_trim, rot_xyz=(0.20, 0.0, 0.0), bevel=0.0018, bevel_segs=3))

    # Dedos direitos totalmente enluvados (Subsurf + couro CC0 + pontas aderentes + juntas marcadas)
    add_cyber_finger(
        objs, 'R_Index',
        [(0.027, -0.080, -0.052), (0.023, -0.055, -0.046), (0.013, -0.039, -0.045), (0.002, -0.036, -0.045)],
        [0.0084, 0.0076, 0.0068, 0.0058], m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(1, 0, 0.2)
    )
    add_cyber_finger(
        objs, 'R_Middle',
        [(0.025, -0.082, -0.070), (0.019, -0.064, -0.073), (-0.002, -0.064, -0.076), (-0.019, -0.074, -0.078)],
        [0.0086, 0.0078, 0.0070, 0.0060], m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(0, 1, 0)
    )
    add_cyber_finger(
        objs, 'R_Ring',
        [(0.025, -0.088, -0.087), (0.019, -0.070, -0.090), (-0.002, -0.070, -0.093), (-0.019, -0.080, -0.095)],
        [0.0082, 0.0074, 0.0066, 0.0056], m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(0, 1, 0)
    )
    add_cyber_finger(
        objs, 'R_Pinky',
        [(0.024, -0.094, -0.103), (0.018, -0.078, -0.106), (0.000, -0.078, -0.109), (-0.016, -0.087, -0.111)],
        [0.0074, 0.0066, 0.0058, 0.0050], m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(0, 1, 0)
    )
    add_cyber_finger(
        objs, 'R_Thumb',
        [(0.014, -0.115, -0.056), (-0.016, -0.105, -0.048), (-0.028, -0.084, -0.038), (-0.030, -0.068, -0.030)],
        [0.0102, 0.0090, 0.0080, 0.0068], m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(-0.6, 0, 1)
    )

    return objs, led_objs, glow_objs


# ============================================================================
# JUNÇÃO, SMART UV E BAKE PBR COMPLETO (BaseColor 2K + Normal 1K + ORM 1K)
# ============================================================================
def join_objects(objs, name):
    if len(objs) == 1:
        objs[0].name = name
        return objs[0]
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


def _bilinear_resize_rgba(src, out_h, out_w):
    """Redimensionamento bilinear puro em NumPy (preserva nitidez e canal alpha sem artefatos)."""
    in_h, in_w, c = src.shape
    if in_h == out_h and in_w == out_w:
        return src.copy()
    ys = (np.arange(out_h, dtype=np.float32) + 0.5) * (in_h / float(out_h)) - 0.5
    xs = (np.arange(out_w, dtype=np.float32) + 0.5) * (in_w / float(out_w)) - 0.5
    ys = np.clip(ys, 0.0, in_h - 1.0001)
    xs = np.clip(xs, 0.0, in_w - 1.0001)
    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    y1 = np.minimum(y0 + 1, in_h - 1)
    x1 = np.minimum(x0 + 1, in_w - 1)
    wy = (ys - y0)[:, None, None]
    wx = (xs - x0)[None, :, None]
    top = src[y0[:, None], x0[None, :]] * (1.0 - wx) + src[y0[:, None], x1[None, :]] * wx
    bot = src[y1[:, None], x0[None, :]] * (1.0 - wx) + src[y1[:, None], x1[None, :]] * wx
    return top * (1.0 - wy) + bot * wy


def _make_uv_sticker_rgba(w=500, h=424):
    """Adesivo vinil 'UV!' em alta resolucao (500x424) com bordas suaves e leitura impecavel de perto."""
    arr = np.zeros((h, w, 4), dtype=np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / float(w)
    v = yy / float(h)

    # Retangulo arredondado (SDF suave)
    rx, ry, rad = 0.48, 0.46, 0.07
    dx = np.maximum(0.0, np.abs(u - 0.5) - (rx - rad))
    dy = np.maximum(0.0, np.abs(v - 0.5) - (ry - rad))
    dist = np.sqrt(dx * dx + dy * dy) - rad
    alpha = np.clip(0.5 - dist * 180.0, 0.0, 1.0)

    # Fundo rosa choque vibrante + faixa diagonal escura
    col = np.zeros((h, w, 3), dtype=np.float32)
    col[:, :, 0] = 0.98
    col[:, :, 1] = 0.06
    col[:, :, 2] = 0.62
    diag_d = np.abs((v - 0.50) + 0.16 * (u - 0.50)) - 0.24
    diag_m = np.clip(0.5 - diag_d * 180.0, 0.0, 1.0)
    col = col * (1.0 - diag_m[:, :, None]) + np.array([0.05, 0.04, 0.10], dtype=np.float32) * diag_m[:, :, None]

    # Borda branca nitida de adesivo vinil
    border_m = np.clip(1.0 - np.clip((-dist - 0.042) * 180.0, 0.0, 1.0), 0.0, 1.0)
    col = col * (1.0 - border_m[:, :, None]) + np.array([0.97, 0.97, 0.99], dtype=np.float32) * border_m[:, :, None]

    # Letras grossas "UV!" em amarelo neon vivo
    ink = np.zeros((h, w), dtype=np.float32)
    # U
    u_mask = (
        ((u >= 0.14) & (u <= 0.22) & (v >= 0.22) & (v <= 0.78))
        | ((u >= 0.32) & (u <= 0.40) & (v >= 0.22) & (v <= 0.78))
        | ((u >= 0.14) & (u <= 0.40) & (v >= 0.22) & (v <= 0.35))
    )
    # V
    t_v = np.clip((v - 0.22) / 0.56, 0.0, 1.0)
    c1 = 0.57 - t_v * 0.105
    c2 = 0.60 + t_v * 0.105
    v_mask = (v >= 0.22) & (v <= 0.78) & ((np.abs(u - c1) <= 0.038) | (np.abs(u - c2) <= 0.038))
    # !
    ex_mask = ((u >= 0.77) & (u <= 0.85) & (v >= 0.42) & (v <= 0.78)) | ((u >= 0.77) & (u <= 0.85) & (v >= 0.22) & (v <= 0.34))
    ink[u_mask | v_mask | ex_mask] = 1.0
    ink *= (1.0 - border_m)

    col = col * (1.0 - ink[:, :, None]) + np.array([1.0, 0.92, 0.18], dtype=np.float32) * ink[:, :, None]
    arr[:, :, :3] = col
    arr[:, :, 3] = alpha
    return arr


def build_decal_atlas_material():
    """Monta atlas 2048x2048 direto das pecas originais em resolucao cheia (zero borrao de Smart UV!)."""
    ATLAS = 2048
    canvas = np.zeros((ATLAS, ATLAS, 4), dtype=np.float32)

    slots = {
        'rush':       ('04-rush-subway.webp',         8,    8, 1008, 496),
        'zero99':     ('08-tag-zero-99.webp',      1032,    8, 1008, 496),
        'pantera':    ('21-pantera-neon.webp',        8,  520,  668, 652),
        'coroa':      ('13-coroa-neon.webp',        692,  520,  668, 652),
        'setas':      ('15-setas-raios.webp',      1376,  520,  664, 652),
        'velocidade': ('17-velocidade-wildstyle.webp', 8, 1188, 1008, 424),
        'v1b3':       ('05-tag-v1b3.webp',         1032, 1188,  492, 424),
        'uv':         ('__uv__',                   1540, 1188,  500, 424),
    }

    uv_rects = {}
    for key, (fname, x0, y0, cw, ch) in slots.items():
        if fname == '__uv__':
            patch = _make_uv_sticker_rgba(cw, ch)
        else:
            img = load_art_image(fname)
            iw, ih = img.size[0], img.size[1]
            raw = np.empty(iw * ih * 4, dtype=np.float32)
            img.pixels.foreach_get(raw)
            raw = raw.reshape((ih, iw, 4))
            # Mantem proporcao real da peca centrada dentro da celula (sem esticar!)
            scale = min(cw / float(iw), ch / float(ih))
            rw = max(1, int(round(iw * scale)))
            rh = max(1, int(round(ih * scale)))
            resized = _bilinear_resize_rgba(raw, rh, rw)
            patch = np.zeros((ch, cw, 4), dtype=np.float32)
            ox = (cw - rw) // 2
            oy = (ch - rh) // 2
            patch[oy:oy + rh, ox:ox + rw, :] = resized
            # Recorta o retangulo exato ocupado pela arte para a UV preencher 100% da arte
            u0 = (x0 + ox) / float(ATLAS)
            v0 = (y0 + oy) / float(ATLAS)
            u1 = (x0 + ox + rw) / float(ATLAS)
            v1 = (y0 + oy + rh) / float(ATLAS)
            uv_rects[key] = (u0, v0, u1, v1)
            canvas[y0:y0 + ch, x0:x0 + cw, :] = patch
            continue
        canvas[y0:y0 + ch, x0:x0 + cw, :] = patch
        uv_rects[key] = (x0 / float(ATLAS), y0 / float(ATLAS), (x0 + cw) / float(ATLAS), (y0 + ch) / float(ATLAS))

    atlas_img = bpy.data.images.new('RifleDecalsAtlas', width=ATLAS, height=ATLAS, alpha=True)
    atlas_img.colorspace_settings.name = 'sRGB'
    atlas_img.pixels.foreach_set(canvas.ravel())
    atlas_img.pack()

    mat = bpy.data.materials.new('RifleDecalMat')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = atlas_img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    bsdf.inputs['Metallic'].default_value = 0.08
    bsdf.inputs['Roughness'].default_value = 0.34
    return mat, uv_rects


def make_projected_decal_card(name, target_obj, side, u_bounds, v_bounds, start_coord, uv_rect, mat, nx=14, ny=8, offset=0.00055):
    """Cria malha decalque com UV direta 1:1 para o atlas 2048 e projeta rente a superficie curva do alvo."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new('UVMap')
    u0, v0, u1, v1 = uv_rect
    grid = []
    for j in range(ny + 1):
        fv = j / float(ny)
        row = []
        for i in range(nx + 1):
            fu = i / float(nx)
            ca = u_bounds[0] + fu * (u_bounds[1] - u_bounds[0])
            cb = v_bounds[0] + fv * (v_bounds[1] - v_bounds[0])
            if side == 'left':
                pt = (start_coord, ca, cb)
            elif side == 'right':
                pt = (start_coord, ca, cb)
            else:  # top
                pt = (ca, cb, start_coord)
            row.append(bm.verts.new(pt))
        grid.append(row)

    for j in range(ny):
        fv0 = j / float(ny)
        fv1 = (j + 1) / float(ny)
        for i in range(nx):
            fu0 = i / float(nx)
            fu1 = (i + 1) / float(nx)
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            uvs = [
                (u0 + fu0 * (u1 - u0), v0 + fv0 * (v1 - v0)),
                (u0 + fu1 * (u1 - u0), v0 + fv0 * (v1 - v0)),
                (u0 + fu1 * (u1 - u0), v0 + fv1 * (v1 - v0)),
                (u0 + fu0 * (u1 - u0), v0 + fv1 * (v1 - v0)),
            ]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)

    mod = obj.modifiers.new(name='Shrinkwrap', type='SHRINKWRAP')
    mod.wrap_method = 'PROJECT'
    mod.use_negative_direction = True
    mod.use_positive_direction = True
    if side in ('left', 'right'):
        mod.use_project_x = True
        mod.use_project_y = False
        mod.use_project_z = False
    else:
        mod.use_project_x = False
        mod.use_project_y = False
        mod.use_project_z = True
    mod.target = target_obj
    mod.offset = offset
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    set_smooth_polys(obj)
    return obj


def build_rifle_decals(body_objs):
    """Cria todos os grafites e adesivo 'UV!' como malha decalque propria com atlas 2048x2048 nitido."""
    by_name = {o.name: o for o in body_objs}
    decal_mat, uv_rects = build_decal_atlas_material()
    specs = [
        # Lado esquerdo (-X, hero side em primeira pessoa!)
        ('Decal_RUSH',       'SideArmorPlateL', 'left',  (0.098, -0.102), (-0.006, 0.036), -0.036, 'rush',       16,  8, 0.00055),
        ('Decal_ZERO99',     'HandguardMain',   'left',  (0.286,  0.136), (-0.012, 0.032), -0.034, 'zero99',     16,  8, 0.00060),
        ('Decal_PANTERA',    'TacticalStock',   'left',  (-0.156, -0.244), (-0.008, 0.036), -0.028, 'pantera',   12, 10, 0.00060),
        ('Decal_COROA',      'OpticHoodArch',   'left',  (-0.076, -0.134), (0.076, 0.108), -0.032, 'coroa',      10,  8, 0.00060),
        ('Decal_UV',         'LowerReceiver',   'left',  (0.090,  0.028), (-0.048, -0.020), -0.030, 'uv',         8,  6, 0.00060),
        # Chanfro superior esquerdo (+Z) do guarda-mao ao lado do trilho
        ('Decal_SETAS',      'HandguardMain',   'top',   (-0.025, -0.013), (0.148, 0.286),   0.052, 'setas',      6, 14, 0.00060),
        # Lado direito (+X)
        ('Decal_VELOCIDADE', 'UpperReceiver',   'right', (-0.088, 0.098), (-0.004, 0.038),  0.034, 'velocidade', 14,  8, 0.00060),
        ('Decal_V1B3',       'TacticalStock',   'right', (-0.244, -0.156), (-0.008, 0.036), 0.028, 'v1b3',       10,  8, 0.00060),
    ]
    decal_objs = []
    for name, target_name, side, ub, vb, sc, key, nx, ny, off in specs:
        target_obj = by_name.get(target_name)
        if target_obj is None:
            print(f'Aviso: alvo de decalque {target_name} nao encontrado')
            continue
        decal_objs.append(
            make_projected_decal_card(name, target_obj, side, ub, vb, sc, uv_rects[key], decal_mat, nx=nx, ny=ny, offset=off)
        )
    return decal_objs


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
        export_image_quality=88,
        export_meshopt_compression_enable=True,
        export_materials='EXPORT',
    )


def main():
    clear_scene()
    body_objs, glass_objs, neon_objs = build_rifle_geometry()
    decal_objs = build_rifle_decals(body_objs)
    hand_objs, hand_led_objs, hand_glow_objs = build_fps_hands()

    body_mesh = join_objects(body_objs, 'RifleBody')
    decal_mesh = join_objects(decal_objs, 'RifleDecals')
    hands_mesh = join_objects(hand_objs, 'RifleHands')
    glass_mesh = join_objects(glass_objs, 'RifleGlass')
    arm_led_mesh = join_objects(hand_led_objs, 'CyberArmLED')
    arm_glow_mesh = join_objects(hand_glow_objs, 'CyberArmGlow')
    neon_mesh = join_objects(neon_objs, 'RifleNeon')

    tri_count = sum(
        len(p.vertices) - 2
        for o in (body_mesh, decal_mesh, hands_mesh, glass_mesh, arm_led_mesh, arm_glow_mesh, neon_mesh)
        for p in o.data.polygons
    )
    print(f'Rifle v8 (Metal PBR 2K + Decalques Nitidos 2K + Maos Cyberpunk) modelado: {tri_count} triangulos')

    # Rifle metal PBR em 2048x2048 (BaseColor + Normal + ORM); Maos em 1024x1024; Decalques direto em atlas 2048x2048 sem rebake!
    bake_pbr_package(body_mesh, 'Rifle', col_size=2048, map_size=2048, ao_samples=16)
    bake_pbr_package(hands_mesh, 'Hands', col_size=1024, map_size=1024, ao_samples=14)

    # Exporta neon_mesh POR ULTIMO para manter a ordem esperada pelo teste da arma na tela.
    export_glb([body_mesh, decal_mesh, hands_mesh, glass_mesh, arm_led_mesh, arm_glow_mesh, neon_mesh], OUT_GLB)
    size_kb = os.path.getsize(OUT_GLB) / 1024.0
    print(f'GLB PBR v8 exportado em {OUT_GLB} ({size_kb:.1f} KB)')


if __name__ == '__main__':
    main()
