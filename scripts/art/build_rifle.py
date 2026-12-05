# Gera o Rifle Cinético no Blender 5.3 (headless): base tática realista em PBR
# (metal escovado, aço usinado, polímero, borracha, cobre) + pinturas, grafites,
# respingos e adesivos neon aplicados por cima usando as peças ilustradas do Artista.
# Uso: blender -b --python scripts/art/build_rifle.py
# Eixos no Blender: +X = direita, +Y = frente (cano), +Z = cima.
# O exportador glTF converte para Three.js (+X direita, +Y cima, -Z frente).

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


def set_smooth_weighted(obj):
    mesh = obj.data
    n_polys = len(mesh.polygons)
    if n_polys:
        mesh.polygons.foreach_set('use_smooth', [True] * n_polys)
    mesh.update()


def add_bevel_mod(obj, width=0.0022, segments=2):
    mod = obj.modifiers.new(name='Bevel', type='BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(30.0)
    mod.use_clamp_overlap = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def make_mesh_obj(name, bm, mat, bevel=0.0022, bevel_segs=2):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel_mod(obj, width=bevel, segments=bevel_segs)
    set_smooth_weighted(obj)
    return obj


def extrude_profile_yz(name, pts_yz, width_x, mat, x_offset=0.0, bevel=0.0024, bevel_segs=2):
    bm = bmesh.new()
    verts = [bm.verts.new((-width_x / 2.0 + x_offset, y, z)) for (y, z) in pts_yz]
    face = bm.faces.new(verts)
    geom = bmesh.ops.extrude_face_region(bm, geom=[face])
    extruded_verts = [e for e in geom['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=extruded_verts, vec=Vector((width_x, 0.0, 0.0)))
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=bevel_segs)


def make_box(name, size_xyz, loc_xyz, mat, rot_xyz=(0, 0, 0), bevel=0.002, bevel_segs=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, verts=bm.verts, vec=Vector(size_xyz))
    obj = make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=bevel_segs)
    obj.location = Vector(loc_xyz)
    obj.rotation_euler = rot_xyz
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def make_cyl_y(name, r1, r2, length, segs, loc_xyz, mat, bevel=0.0012):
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
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.radians(-90.0), 3, 'X'))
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


def make_tube_curve(name, pts, radius, mat, res=10, bev_res=4):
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
    set_smooth_weighted(obj)
    return obj


# ============================================================================
# CARREGAMENTO DAS PEÇAS ILUSTRADAS DO ARTISTA (decalques de grafite e adesivos)
# ============================================================================
ART_CACHE = {}


def load_art_image(filename):
    if filename not in ART_CACHE:
        path = os.path.join(ART_DIR, filename)
        img = bpy.data.images.load(path, check_existing=True)
        img.colorspace_settings.name = 'sRGB'
        ART_CACHE[filename] = img
    return ART_CACHE[filename]


# Decalques projetados sobre o corpo do Rifle (lado esquerdo -X, topo +Z, lado direito +X)
# Cada decalque tem: arquivo .webp do Artista, lado ('left', 'right', 'top'),
# retângulo (u_min, u_max, v_min, v_max) no espaço do objeto, ângulo e estilo ('spray' ou 'sticker').
RIFLE_DECALS = [
    # Lado esquerdo (-X, hero side em primeira pessoa!):
    # 1. Grafite "RUSH" azul/ciano escorrendo pelo corpo principal
    {
        'file': '04-rush-subway.webp',
        'side': 'left',
        'u_bounds': (0.115, -0.105),  # +Y -> esquerda na vista lateral esquerda
        'v_bounds': (-0.040, 0.056),
        'kind': 'spray',
    },
    # 2. Tag "ZERO 99" laranja/rosa escorrendo pelo guarda-mão frontal
    {
        'file': '08-tag-zero-99.webp',
        'side': 'left',
        'u_bounds': (0.295, 0.120),
        'v_bounds': (-0.032, 0.050),
        'kind': 'spray',
    },
    # 3. Pantera neon ciano/rosa como adesivo principal na coronha (proporção natural, bem visível em FPS!)
    {
        'file': '21-pantera-neon.webp',
        'side': 'left',
        'u_bounds': (-0.145, -0.245),
        'v_bounds': (-0.044, 0.046),
        'kind': 'sticker',
    },
    # 4. Coroa neon rosa/âmbar pintada só na face externa esquerda da mira reflex (x < -0.015)
    {
        'file': '13-coroa-neon.webp',
        'side': 'left',
        'u_bounds': (-0.072, -0.140),
        'v_bounds': (0.062, 0.114),
        'x_max': -0.015,
        'kind': 'spray',
    },
    # Topo (+Z): setas e raios ciano/verde-limão pintados sobre o guarda-mão e corpo
    {
        'file': '15-setas-raios.webp',
        'side': 'top',
        'u_bounds': (0.125, 0.295),
        'v_bounds': (-0.042, 0.042),
        'kind': 'spray',
    },
    # Lado direito (+X): "VELOCIDADE" e "V1B3"
    {
        'file': '17-velocidade-wildstyle.webp',
        'side': 'right',
        'u_bounds': (-0.125, 0.115),
        'v_bounds': (-0.030, 0.048),
        'kind': 'spray',
    },
    {
        'file': '05-tag-v1b3.webp',
        'side': 'right',
        'u_bounds': (0.130, 0.285),
        'v_bounds': (-0.028, 0.046),
        'kind': 'spray',
    },
]


def add_decal_projection_nodes(nt, texcoord, geom, decal, base_col_sock, base_rough_sock, base_metal_sock):
    """Projeta uma peça ilustrada .webp do Artista sobre o metal/polímero respeitando normal, alpha e PBR."""
    sep_pos = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(texcoord.outputs['Object'], sep_pos.inputs['Vector'])

    sep_nrm = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geom.outputs['Normal'], sep_nrm.inputs['Vector'])

    # Máscara direcional suave pela normal (para o decalque não atravessar para o lado oposto)
    nrm_mask = nt.nodes.new('ShaderNodeMapRange')
    nrm_mask.clamp = True
    if decal['side'] == 'left':
        # Normal aponta para -X
        neg = nt.nodes.new('ShaderNodeMath')
        neg.operation = 'MULTIPLY'
        neg.inputs[1].default_value = -1.0
        nt.links.new(sep_nrm.outputs['X'], neg.inputs[0])
        nrm_mask.inputs['From Min'].default_value = 0.25
        nrm_mask.inputs['From Max'].default_value = 0.65
        nt.links.new(neg.outputs['Value'], nrm_mask.inputs['Value'])
        u_src, v_src = sep_pos.outputs['Y'], sep_pos.outputs['Z']
    elif decal['side'] == 'right':
        nrm_mask.inputs['From Min'].default_value = 0.25
        nrm_mask.inputs['From Max'].default_value = 0.65
        nt.links.new(sep_nrm.outputs['X'], nrm_mask.inputs['Value'])
        u_src, v_src = sep_pos.outputs['Y'], sep_pos.outputs['Z']
    else:  # 'top'
        nrm_mask.inputs['From Min'].default_value = 0.45
        nrm_mask.inputs['From Max'].default_value = 0.80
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
    tex.image = load_art_image(decal['file'])
    tex.extension = 'CLIP'
    nt.links.new(comb.outputs['Vector'], tex.inputs['Vector'])

    # Alpha final = Alpha da imagem * máscara de orientação da face (e recorte opcional em X)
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
        alpha_clip = nt.nodes.new('ShaderNodeMath')
        alpha_clip.operation = 'MULTIPLY'
        nt.links.new(alpha_sock, alpha_clip.inputs[0])
        nt.links.new(x_lt.outputs['Value'], alpha_clip.inputs[1])
        alpha_sock = alpha_clip.outputs['Value']

    # Mistura BaseColor (a pintura cobre o metal por cima)
    col_mix = nt.nodes.new('ShaderNodeMix')
    col_mix.data_type = 'RGBA'
    nt.links.new(alpha_sock, col_mix.inputs['Factor'])
    nt.links.new(base_col_sock, col_mix.inputs['A'])
    nt.links.new(tex.outputs['Color'], col_mix.inputs['B'])

    # Onde há tinta spray/adesivo: metalicidade cai para ~0.04 e rugosidade vira acetinada/vinil!
    target_rough = 0.28 if decal['kind'] == 'sticker' else 0.44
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
# MATERIAIS PBR REALISTAS (metal escovado com desgaste, polímero, borracha,
# cobre, fita isolante) + DECALQUES DE GRAFITE E ADESIVOS POR CIMA
# ============================================================================
def build_pbr_material(
    name,
    base_color,
    edge_wear_color,
    metallic=0.82,
    roughness=0.38,
    edge_wear_strength=0.45,
    grain_scale=65.0,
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

    # Granulação de aço escovado / polímero (esticada ao longo do eixo Y do cano)
    brush_map = nt.nodes.new('ShaderNodeMapping')
    brush_map.inputs['Scale'].default_value = (4.0, 0.6, 4.0)
    nt.links.new(texcoord.outputs['Object'], brush_map.inputs['Vector'])

    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = grain_scale
    noise.inputs['Detail'].default_value = 8.0
    noise.inputs['Roughness'].default_value = 0.65
    nt.links.new(brush_map.outputs['Vector'], noise.inputs['Vector'])

    # Cor base com microvariação metálica realista
    col_var = nt.nodes.new('ShaderNodeMix')
    col_var.data_type = 'RGBA'
    col_var.inputs['A'].default_value = (
        base_color[0] * 0.78,
        base_color[1] * 0.78,
        base_color[2] * 0.80,
        1.0,
    )
    col_var.inputs['B'].default_value = (
        min(1.0, base_color[0] * 1.22),
        min(1.0, base_color[1] * 1.22),
        min(1.0, base_color[2] * 1.24),
        1.0,
    )
    nt.links.new(noise.outputs['Fac'], col_var.inputs['Factor'])
    col_sock = col_var.outputs['Result']

    # Fita de perigo ou fita isolante preta com textura real de voltas
    if tape_mode == 'hazard':
        mapping = nt.nodes.new('ShaderNodeMapping')
        mapping.inputs['Rotation'].default_value = (0.65, 0.0, 0.35)
        nt.links.new(texcoord.outputs['Object'], mapping.inputs['Vector'])
        wave = nt.nodes.new('ShaderNodeTexWave')
        wave.wave_type = 'BANDS'
        wave.bands_direction = 'DIAGONAL'
        wave.inputs['Scale'].default_value = 24.0
        wave.inputs['Distortion'].default_value = 0.8
        nt.links.new(mapping.outputs['Vector'], wave.inputs['Vector'])
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position = 0.46
        ramp.color_ramp.elements[0].color = (0.025, 0.025, 0.032, 1.0)
        ramp.color_ramp.elements[1].position = 0.52
        ramp.color_ramp.elements[1].color = (0.88, 0.56, 0.03, 1.0)
        nt.links.new(wave.outputs['Fac'], ramp.inputs['Fac'])
        col_sock = ramp.outputs['Color']
    elif tape_mode == 'black_tape':
        wave = nt.nodes.new('ShaderNodeTexWave')
        wave.wave_type = 'BANDS'
        wave.bands_direction = 'Z'
        wave.inputs['Scale'].default_value = 38.0
        wave.inputs['Distortion'].default_value = 1.1
        nt.links.new(texcoord.outputs['Object'], wave.inputs['Vector'])
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position = 0.2
        ramp.color_ramp.elements[0].color = (0.020, 0.020, 0.026, 1.0)
        ramp.color_ramp.elements[1].position = 0.85
        ramp.color_ramp.elements[1].color = (0.055, 0.055, 0.068, 1.0)
        nt.links.new(wave.outputs['Fac'], ramp.inputs['Fac'])
        col_sock = ramp.outputs['Color']

    # Rugosidade e metalicidade base variadas pelo ruído de uso/arranhões
    rough_map = nt.nodes.new('ShaderNodeMapRange')
    rough_map.clamp = True
    rough_map.inputs['To Min'].default_value = max(0.14, roughness - 0.12)
    rough_map.inputs['To Max'].default_value = min(0.95, roughness + 0.14)
    nt.links.new(noise.outputs['Fac'], rough_map.inputs['Value'])
    rough_sock = rough_map.outputs['Result']

    metal_val = nt.nodes.new('ShaderNodeValue')
    metal_val.outputs[0].default_value = metallic
    metal_sock = metal_val.outputs[0]

    # Desgaste metálico sutil nas quinas chanfradas (edge wear realista de arma usada)
    if edge_wear_strength > 0.0:
        bevel_node = nt.nodes.new('ShaderNodeBevel')
        bevel_node.samples = 8
        bevel_node.inputs['Radius'].default_value = 0.0045
        dot = nt.nodes.new('ShaderNodeVectorMath')
        dot.operation = 'DOT_PRODUCT'
        nt.links.new(bevel_node.outputs['Normal'], dot.inputs[0])
        nt.links.new(geom.outputs['Normal'], dot.inputs[1])

        inv = nt.nodes.new('ShaderNodeMath')
        inv.operation = 'SUBTRACT'
        inv.inputs[0].default_value = 1.0
        nt.links.new(dot.outputs['Value'], inv.inputs[1])

        wear_noise = nt.nodes.new('ShaderNodeTexNoise')
        wear_noise.inputs['Scale'].default_value = 75.0
        wear_noise.inputs['Detail'].default_value = 5.0
        nt.links.new(texcoord.outputs['Object'], wear_noise.inputs['Vector'])

        wear_mul = nt.nodes.new('ShaderNodeMath')
        wear_mul.operation = 'MULTIPLY'
        nt.links.new(inv.outputs['Value'], wear_mul.inputs[0])
        nt.links.new(wear_noise.outputs['Fac'], wear_mul.inputs[1])

        wear_ramp = nt.nodes.new('ShaderNodeValToRGB')
        wear_ramp.color_ramp.elements[0].position = 0.015
        wear_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        wear_ramp.color_ramp.elements[1].position = 0.075
        wear_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        nt.links.new(wear_mul.outputs['Value'], wear_ramp.inputs['Fac'])

        wear_scale = nt.nodes.new('ShaderNodeMath')
        wear_scale.operation = 'MULTIPLY'
        wear_scale.inputs[1].default_value = edge_wear_strength
        nt.links.new(wear_ramp.outputs['Color'], wear_scale.inputs[0])

        wear_col_mix = nt.nodes.new('ShaderNodeMix')
        wear_col_mix.data_type = 'RGBA'
        wear_col_mix.inputs['B'].default_value = edge_wear_color
        nt.links.new(wear_scale.outputs['Value'], wear_col_mix.inputs['Factor'])
        nt.links.new(col_sock, wear_col_mix.inputs['A'])
        col_sock = wear_col_mix.outputs['Result']

        # Quinas gastas ficam mais lisas (metal exposto brilha mais)
        wear_r_mix = nt.nodes.new('ShaderNodeMix')
        wear_r_mix.data_type = 'FLOAT'
        wear_r_mix.inputs['B'].default_value = 0.22
        nt.links.new(wear_scale.outputs['Value'], wear_r_mix.inputs['Factor'])
        nt.links.new(rough_sock, wear_r_mix.inputs['A'])
        rough_sock = wear_r_mix.outputs['Result']

    # Camada de grafite, respingos e adesivos do Artista aplicados POR CIMA do material realista!
    if receive_decals:
        for decal in RIFLE_DECALS:
            col_sock, rough_sock, metal_sock = add_decal_projection_nodes(
                nt, texcoord, geom, decal, col_sock, rough_sock, metal_sock
            )

    # Sombra sutil de cavidade (Ambient Occlusion realista nas frestas e parafusos)
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 16
    ao.inputs['Distance'].default_value = 0.038
    ao_ramp = nt.nodes.new('ShaderNodeValToRGB')
    ao_ramp.color_ramp.elements[0].position = 0.15
    ao_ramp.color_ramp.elements[0].color = (0.30, 0.30, 0.34, 1.0)
    ao_ramp.color_ramp.elements[1].position = 0.85
    ao_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(ao.outputs['AO'], ao_ramp.inputs['Fac'])

    ao_col = nt.nodes.new('ShaderNodeMix')
    ao_col.data_type = 'RGBA'
    ao_col.blend_type = 'MULTIPLY'
    ao_col.inputs['Factor'].default_value = 0.82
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
        bsdf.inputs['Emission Strength'].default_value = 2.2
        bsdf.inputs['Roughness'].default_value = 0.30
    return mat


# ============================================================================
# GEOMETRIA REALISTA + PUNK DO RIFLE CINÉTICO (chanfros precisos, nada de brinquedo)
# ============================================================================
def build_rifle_geometry():
    # Materiais base realistas (com receive_decals=True nas peças que recebem grafite/adesivos)
    m_gunmetal = build_pbr_material(
        'GunmetalPainted',
        base_color=(0.045, 0.048, 0.062, 1.0),
        edge_wear_color=(0.36, 0.38, 0.46, 1.0),
        metallic=0.86,
        roughness=0.38,
        edge_wear_strength=0.55,
        receive_decals=True,
    )
    m_alloy = build_pbr_material(
        'AlloyPainted',
        base_color=(0.11, 0.115, 0.145, 1.0),
        edge_wear_color=(0.52, 0.55, 0.64, 1.0),
        metallic=0.88,
        roughness=0.34,
        edge_wear_strength=0.60,
        receive_decals=True,
    )
    m_steel = build_pbr_material(
        'MachinedSteel',
        base_color=(0.32, 0.34, 0.40, 1.0),
        edge_wear_color=(0.74, 0.77, 0.84, 1.0),
        metallic=0.94,
        roughness=0.26,
        edge_wear_strength=0.45,
        receive_decals=False,
    )
    m_polymer = build_pbr_material(
        'TacticalPolymer',
        base_color=(0.028, 0.028, 0.036, 1.0),
        edge_wear_color=(0.14, 0.14, 0.18, 1.0),
        metallic=0.04,
        roughness=0.76,
        edge_wear_strength=0.25,
        grain_scale=110.0,
        receive_decals=True,
    )
    m_rubber = build_pbr_material(
        'MatteRubber',
        base_color=(0.018, 0.018, 0.022, 1.0),
        edge_wear_color=(0.08, 0.08, 0.10, 1.0),
        metallic=0.02,
        roughness=0.88,
        edge_wear_strength=0.10,
        grain_scale=140.0,
        receive_decals=False,
    )
    m_bore = build_pbr_material(
        'BoreDark',
        base_color=(0.005, 0.005, 0.007, 1.0),
        edge_wear_color=(0.02, 0.02, 0.03, 1.0),
        metallic=0.2,
        roughness=0.92,
        edge_wear_strength=0.0,
    )
    m_copper = build_pbr_material(
        'CopperCoil',
        base_color=(0.68, 0.24, 0.06, 1.0),
        edge_wear_color=(0.95, 0.62, 0.28, 1.0),
        metallic=0.92,
        roughness=0.28,
        edge_wear_strength=0.45,
    )
    m_hazard = build_pbr_material(
        'HazardTape',
        base_color=(0.5, 0.5, 0.5, 1.0),
        edge_wear_color=(0.75, 0.65, 0.45, 1.0),
        metallic=0.04,
        roughness=0.52,
        edge_wear_strength=0.15,
        tape_mode='hazard',
    )
    m_black_tape = build_pbr_material(
        'BlackTape',
        base_color=(0.03, 0.03, 0.04, 1.0),
        edge_wear_color=(0.14, 0.14, 0.18, 1.0),
        metallic=0.04,
        roughness=0.50,
        edge_wear_strength=0.15,
        tape_mode='black_tape',
    )
    m_glass = build_pbr_material(
        'OpticGlass',
        base_color=(0.03, 0.06, 0.14, 1.0),
        edge_wear_color=(0.15, 0.35, 0.55, 1.0),
        metallic=0.18,
        roughness=0.08,
        edge_wear_strength=0.0,
    )
    m_neon = build_neon_material()

    body_objs = []
    neon_objs = []

    # --- 1. UPPER RECEIVER USINADO (perfil tático real com facetas precisas) ---
    body_objs.append(
        extrude_profile_yz(
            'UpperReceiver',
            [
                (-0.165, 0.004),
                (-0.152, 0.048),
                (-0.085, 0.056),
                (0.120, 0.054),
                (0.130, 0.040),
                (0.130, -0.008),
                (-0.148, -0.012),
            ],
            0.054,
            m_gunmetal,
            bevel=0.0028,
        )
    )

    # --- 2. LOWER RECEIVER + POÇO DO CARREGADOR CHANFRADO ---
    body_objs.append(
        extrude_profile_yz(
            'LowerReceiver',
            [
                (-0.142, -0.008),
                (0.118, -0.006),
                (0.122, -0.034),
                (0.092, -0.054),
                (0.022, -0.052),
                (-0.005, -0.032),
                (-0.132, -0.032),
            ],
            0.046,
            m_alloy,
            bevel=0.0024,
        )
    )

    # Placa lateral chanfrada reforçada no lado esquerdo (-X) — tela principal do grafite "RUSH"!
    body_objs.append(
        extrude_profile_yz(
            'SideArmorPlateL',
            [
                (-0.125, -0.004),
                (-0.118, 0.044),
                (0.105, 0.042),
                (0.112, -0.010),
                (-0.095, -0.014),
            ],
            0.007,
            m_alloy,
            x_offset=-0.029,
            bevel=0.0018,
        )
    )
    # Defletor de cápsulas e janela de ejeção no lado direito (+X)
    body_objs.append(make_box('EjectionRecess', (0.006, 0.068, 0.022), (0.026, -0.005, 0.022), m_bore, bevel=0.001))
    body_objs.append(make_box('ShellDeflector', (0.012, 0.018, 0.022), (0.030, -0.050, 0.022), m_gunmetal, bevel=0.002))

    # --- 3. GUARDA-MÃO TÁTICO VENTILADO (M-LOK + grafite "ZERO 99" e raios no topo) ---
    body_objs.append(
        extrude_profile_yz(
            'HandguardMain',
            [
                (0.115, -0.018),
                (0.122, 0.046),
                (0.300, 0.044),
                (0.320, 0.024),
                (0.305, -0.018),
                (0.220, -0.026),
                (0.125, -0.024),
            ],
            0.058,
            m_gunmetal,
            bevel=0.0028,
        )
    )
    # Rasgos M-LOK escuros ao longo do guarda-mão + batente frontal de mão
    for i in range(4):
        yy = 0.148 + i * 0.038
        body_objs.append(make_box(f'MLokSlot_{i}', (0.062, 0.022, 0.008), (0.0, yy, 0.010), m_bore, bevel=0.0008))
    body_objs.append(
        extrude_profile_yz(
            'Handstop',
            [(0.245, -0.024), (0.285, -0.024), (0.278, -0.046), (0.258, -0.046)],
            0.026,
            m_polymer,
            bevel=0.002,
        )
    )
    # Fita isolante preta enrolada firme na junção do guarda-mão
    body_objs.append(
        make_box('HandguardTape', (0.063, 0.028, 0.068), (0.0, 0.120, 0.012), m_black_tape, rot_xyz=(0.04, 0.03, 0.0), bevel=0.003)
    )

    # --- 4. CANO DE AÇO USINADO + BLOCO DE GÁS + COMPENSADOR TÁTICO DE 2 CÂMARAS ---
    body_objs.append(
        make_lathe_y(
            'PrecisionBarrel',
            [
                (0.016, 0.0),
                (0.015, 0.05),
                (0.013, 0.12),
                (0.018, 0.126),
                (0.018, 0.148),
                (0.014, 0.154),
                (0.014, 0.180),
            ],
            18,
            (0.0, 0.285, 0.014),
            m_steel,
        )
    )
    # Compensador tático chanfrado com 2 câmaras laterais e boca oca
    body_objs.append(
        extrude_profile_yz(
            'MuzzleBrake',
            [
                (0.455, -0.004),
                (0.460, 0.032),
                (0.530, 0.030),
                (0.536, 0.020),
                (0.536, 0.006),
                (0.530, -0.002),
            ],
            0.036,
            m_gunmetal,
            bevel=0.0022,
        )
    )
    for py in (0.478, 0.506):
        body_objs.append(make_box(f'MuzzlePort_{py}', (0.040, 0.013, 0.015), (0.0, py, 0.014), m_bore, bevel=0.0008))
    body_objs.append(make_cyl_y('MuzzleBore', 0.010, 0.010, 0.024, 14, (0.0, 0.530, 0.014), m_bore, bevel=0.0))

    # --- 5. CORONHA TÁTICA COM APOIO DE BOCHECHA (tela perfeita para a Pantera Neon!) ---
    body_objs.append(
        extrude_profile_yz(
            'TacticalStock',
            [
                (-0.150, 0.046),
                (-0.268, 0.042),
                (-0.286, -0.058),
                (-0.242, -0.062),
                (-0.228, -0.016),
                (-0.150, -0.008),
            ],
            0.046,
            m_polymer,
            bevel=0.003,
        )
    )
    # Apoio de bochecha + reforço inferior + soleira emborrachada
    body_objs.append(make_box('CheekRiser', (0.048, 0.100, 0.014), (0.0, -0.206, 0.050), m_gunmetal, bevel=0.003))
    body_objs.append(make_box('StockStrut', (0.026, 0.105, 0.016), (0.0, -0.195, -0.036), m_steel, rot_xyz=(0.24, 0.0, 0.0), bevel=0.002))
    body_objs.append(make_box('RubberButtpad', (0.050, 0.018, 0.102), (0.0, -0.286, -0.009), m_rubber, bevel=0.0035))
    # Fita de perigo enrolada atrás da pantera
    body_objs.append(make_box('StockTape', (0.051, 0.032, 0.052), (0.0, -0.262, 0.012), m_hazard, rot_xyz=(-0.06, 0.04, 0.0), bevel=0.0025))

    # --- 6. TRILHO PICATINNY CONTÍNUO + MIRA HOLOGRÁFICA REALISTA (com Coroa Neon pintada!) ---
    body_objs.append(make_box('TopRailBase', (0.024, 0.430, 0.007), (0.0, 0.080, 0.057), m_gunmetal, bevel=0.0012))
    for i in range(21):
        yy = -0.125 + i * 0.020
        body_objs.append(make_box(f'PicTooth_{i}', (0.027, 0.010, 0.0055), (0.0, yy, 0.062), m_gunmetal, bevel=0.0008))

    # Mira holográfica tipo EOTech (capuz chanfrado aberto + lente escura + dial lateral)
    body_objs.append(make_box('OpticMount', (0.038, 0.088, 0.012), (0.0, -0.104, 0.068), m_alloy, bevel=0.002))
    body_objs.append(make_box('OpticHoodL', (0.007, 0.068, 0.042), (-0.020, -0.106, 0.092), m_gunmetal, rot_xyz=(0.0, 0.08, 0.0), bevel=0.0018))
    body_objs.append(make_box('OpticHoodR', (0.007, 0.068, 0.042), (0.020, -0.106, 0.092), m_gunmetal, rot_xyz=(0.0, -0.08, 0.0), bevel=0.0018))
    body_objs.append(make_box('OpticHoodTop', (0.040, 0.064, 0.007), (0.0, -0.106, 0.114), m_alloy, bevel=0.0018))
    body_objs.append(make_box('OpticLens', (0.032, 0.003, 0.032), (0.0, -0.104, 0.092), m_glass, bevel=0.0))
    # Alça de manejo e seletor de tiro na lateral esquerda
    body_objs.append(make_box('ChargingHandle', (0.028, 0.014, 0.010), (-0.038, 0.072, 0.032), m_steel, bevel=0.0018))
    body_objs.append(make_box('FireSelector', (0.008, 0.018, 0.007), (-0.032, -0.072, -0.010), m_steel, rot_xyz=(0.35, 0.0, 0.0), bevel=0.0012))

    # --- 7. BOBINA DE COBRE CINÉTICA ENCAIXADA + CABO TRANÇADO + SUPORTES DO TRILHO NEON ---
    body_objs.append(make_box('CoilHousing', (0.038, 0.082, 0.014), (0.0, -0.002, 0.064), m_alloy, bevel=0.002))
    for i in range(5):
        body_objs.append(make_torus_y(f'CopperCoil_{i}', 0.0155, 0.0046, 18, 8, (0.0, -0.030 + i * 0.0135, 0.075), m_copper))
    body_objs.append(
        make_tube_curve(
            'PowerCable',
            [
                (-0.016, -0.024, 0.074),
                (-0.040, -0.010, 0.062),
                (-0.042, 0.038, 0.036),
                (-0.032, 0.078, 0.038),
            ],
            0.0046,
            m_rubber,
        )
    )
    body_objs.append(make_box('NeonClampRear', (0.026, 0.016, 0.022), (0.0, 0.072, 0.071), m_steel, bevel=0.002))
    body_objs.append(make_box('NeonClampFront', (0.026, 0.016, 0.022), (0.0, 0.278, 0.069), m_steel, bevel=0.002))

    # --- 8. CARREGADOR CURVO COM NERVURAS + EMPUNHADURA ERGONÔMICA + GUARDA-MATO ---
    body_objs.append(
        extrude_profile_yz(
            'CurvedMag',
            [
                (0.032, -0.040),
                (0.090, -0.040),
                (0.112, -0.150),
                (0.052, -0.160),
            ],
            0.032,
            m_polymer,
            bevel=0.0028,
        )
    )
    body_objs.append(make_box('MagTape', (0.037, 0.064, 0.030), (0.0, 0.074, -0.108), m_hazard, rot_xyz=(-0.18, 0.0, 0.0), bevel=0.0025))
    body_objs.append(make_box('MagFloorplate', (0.038, 0.066, 0.011), (0.0, 0.083, -0.155), m_alloy, rot_xyz=(-0.15, 0.0, 0.0), bevel=0.002))

    # Empunhadura tática ergonômica
    body_objs.append(
        extrude_profile_yz(
            'PistolGrip',
            [
                (-0.064, -0.024),
                (-0.106, -0.024),
                (-0.136, -0.140),
                (-0.094, -0.146),
                (-0.072, -0.066),
            ],
            0.036,
            m_polymer,
            bevel=0.0035,
        )
    )
    body_objs.append(make_box('GripTape', (0.041, 0.044, 0.036), (0.0, -0.104, -0.088), m_hazard, rot_xyz=(-0.22, 0.0, 0.0), bevel=0.0028))
    body_objs.append(
        make_tube_curve(
            'TriggerGuard',
            [
                (0.0, -0.068, -0.028),
                (0.0, -0.058, -0.066),
                (0.0, -0.004, -0.068),
                (0.0, 0.016, -0.032),
            ],
            0.0036,
            m_alloy,
        )
    )
    body_objs.append(make_box('Trigger', (0.007, 0.008, 0.024), (0.0, -0.036, -0.045), m_steel, rot_xyz=(0.28, 0.0, 0.0), bevel=0.0012))

    # --- 9. PARAFUSOS SEXTAVADOS DE AÇO USINADO ---
    bolt_locs = [
        (-0.034, -0.114, 0.036),
        (-0.034, -0.114, -0.004),
        (-0.034, 0.096, 0.036),
        (-0.034, 0.096, -0.004),
        (-0.031, 0.160, 0.038),
        (-0.031, 0.275, 0.036),
        (-0.029, -0.146, 0.036),
        (-0.029, -0.146, 0.002),
    ]
    for idx, (rx, ry, rz) in enumerate(bolt_locs):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.0042, radius2=0.0036, depth=0.0045)
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.radians(90.0), 3, 'Y'))
        bmesh.ops.translate(bm, verts=bm.verts, vec=Vector((rx, ry, rz)))
        body_objs.append(make_mesh_obj(f'HexBolt_{idx}', bm, m_steel, bevel=0.0005, bevel_segs=1))

    # --- 10. PEÇAS NEON CIANO (material separado NeonCharge, acende com a Carga!) ---
    neon_objs.append(make_cyl_y('NeonTopTube', 0.0082, 0.0082, 0.242, 12, (0.0, 0.176, 0.077), m_neon, bevel=0.0015))
    neon_objs.append(make_box('NeonSideStripL', (0.006, 0.160, 0.0075), (-0.031, 0.206, 0.036), m_neon, bevel=0.0015))
    neon_objs.append(make_box('NeonSideStripR', (0.006, 0.160, 0.0075), (0.031, 0.206, 0.036), m_neon, bevel=0.0015))
    neon_objs.append(make_box('NeonSightBar', (0.020, 0.006, 0.0055), (0.0, -0.142, 0.074), m_neon, bevel=0.001))
    neon_objs.append(make_box('NeonReticleDot', (0.004, 0.004, 0.004), (0.0, -0.104, 0.092), m_neon, bevel=0.0008))

    return body_objs, neon_objs


# ============================================================================
# JUNÇÃO, SMART UV E BAKE PBR COMPLETO (BaseColor + MetallicRoughness ORM)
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


def bake_socket_to_image(obj, img, socket_name, color_space='sRGB', samples=16):
    """Conecta o socket escolhido do Principled BSDF a um Emission temporário e assa no Cycles."""
    saved = []
    for slot in obj.material_slots:
        mat = slot.material
        nt = mat.node_tree
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        emit = nt.nodes.new('ShaderNodeEmission')

        inp = bsdf.inputs[socket_name]
        if inp.is_linked:
            src_sock = inp.links[0].from_socket
            nt.links.new(src_sock, emit.inputs['Color'])
        else:
            v = inp.default_value
            if isinstance(v, (float, int)):
                emit.inputs['Color'].default_value = (v, v, v, 1.0)
            else:
                emit.inputs['Color'].default_value = tuple(v)

        nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])

        tex_node = nt.nodes.new('ShaderNodeTexImage')
        tex_node.image = img
        tex_node.select = True
        nt.nodes.active = tex_node
        saved.append((nt, out, bsdf, emit, tex_node))

    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.render.bake.margin = 6
    scene.render.bake.margin_type = 'EXTEND'
    scene.view_settings.view_transform = 'Standard'

    img.colorspace_settings.name = color_space
    bpy.ops.object.bake(type='EMIT')

    # Restaura os nós originais
    for (nt, out, bsdf, emit, tex_node) in saved:
        nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
        nt.nodes.remove(emit)
        nt.nodes.remove(tex_node)


def bake_pbr_atlases(body_obj, tex_size=1024):
    bpy.ops.object.select_all(action='DESELECT')
    body_obj.select_set(True)
    bpy.context.view_layer.objects.active = body_obj
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(52.0), island_margin=0.007, area_weight=0.6)
    bpy.ops.object.mode_set(mode='OBJECT')

    # 1. BaseColor (sRGB, 1024x1024)
    img_col = bpy.data.images.new('RifleBaseColor', width=tex_size, height=tex_size, alpha=False)
    print('Assando BaseColor 1024x1024 (metal/polímero + grafites e adesivos do Artista)...')
    bake_socket_to_image(body_obj, img_col, 'Base Color', color_space='sRGB', samples=20)
    img_col.pack()

    # 2. Roughness + Metallic combinados em 1 mapa ORM (512x512, bem leve!)
    orm_size = 512
    img_r = bpy.data.images.new('TmpRough', width=orm_size, height=orm_size, alpha=False)
    img_m = bpy.data.images.new('TmpMetal', width=orm_size, height=orm_size, alpha=False)
    print('Assando mapas PBR de Roughness e Metallic (512x512)...')
    bake_socket_to_image(body_obj, img_r, 'Roughness', color_space='Non-Color', samples=10)
    bake_socket_to_image(body_obj, img_m, 'Metallic', color_space='Non-Color', samples=10)

    # Junta em uma única imagem glTF MetallicRoughness (R=1, G=Roughness, B=Metallic)
    pr = np.empty(orm_size * orm_size * 4, dtype=np.float32)
    pm = np.empty(orm_size * orm_size * 4, dtype=np.float32)
    img_r.pixels.foreach_get(pr)
    img_m.pixels.foreach_get(pm)
    ar = pr.reshape((orm_size, orm_size, 4))
    am = pm.reshape((orm_size, orm_size, 4))
    orm = np.ones((orm_size, orm_size, 4), dtype=np.float32)
    orm[:, :, 1] = np.clip(ar[:, :, 0], 0.06, 0.96)  # G = Roughness
    orm[:, :, 2] = np.clip(am[:, :, 0], 0.0, 1.0)    # B = Metallic

    img_orm = bpy.data.images.new('RifleORM', width=orm_size, height=orm_size, alpha=False)
    img_orm.colorspace_settings.name = 'Non-Color'
    img_orm.pixels.foreach_set(orm.ravel())
    img_orm.pack()

    # Monta o material PBR final limpo para exportação glTF 2.0
    final_mat = bpy.data.materials.new('RiflePBRGraffiti')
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

    body_obj.data.materials.clear()
    body_obj.data.materials.append(final_mat)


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
        export_image_quality=65,
        export_materials='EXPORT',
    )


def main():
    clear_scene()
    body_objs, neon_objs = build_rifle_geometry()
    body_mesh = join_objects(body_objs, 'RifleBody')
    neon_mesh = join_objects(neon_objs, 'RifleNeon')

    tri_count = sum(len(p.vertices) - 2 for o in (body_mesh, neon_mesh) for p in o.data.polygons)
    print(f'Rifle modelado: {tri_count} triângulos')

    bake_pbr_atlases(body_mesh, tex_size=1024)
    export_glb([body_mesh, neon_mesh], OUT_GLB)
    size_kb = os.path.getsize(OUT_GLB) / 1024.0
    print(f'GLB PBR exportado em {OUT_GLB} ({size_kb:.1f} KB)')


if __name__ == '__main__':
    main()
