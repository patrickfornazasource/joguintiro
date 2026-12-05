# Gera o Rifle Cinético estilizado (estilo pintado à mão + punk) no Blender 5.3 headless.
# Uso: blender -b --python scripts/art/build_rifle.py
# Sistema de eixos no Blender: +X = direita, +Y = frente (cano), +Z = cima.
# O exportador glTF converte automaticamente para Three.js (+X direita, +Y cima, -Z frente).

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


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_smooth_with_sharp_edges(obj, angle_deg=38.0):
    mesh = obj.data
    n_polys = len(mesh.polygons)
    if n_polys:
        mesh.polygons.foreach_set('use_smooth', [True] * n_polys)
    mesh.update()


def add_bevel_mod(obj, width=0.004, segments=2):
    mod = obj.modifiers.new(name='Bevel', type='BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(32.0)
    mod.use_clamp_overlap = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def make_mesh_obj(name, bm, mat, bevel=0.0035, bevel_segs=2):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel_mod(obj, width=bevel, segments=bevel_segs)
    set_smooth_with_sharp_edges(obj)
    return obj


def extrude_profile_yz(name, pts_yz, width_x, mat, x_offset=0.0, bevel=0.004, bevel_segs=2):
    """Extruda um perfil 2D no plano YZ (y=frente, z=cima) ao longo do eixo X."""
    bm = bmesh.new()
    verts = [bm.verts.new((-width_x / 2.0 + x_offset, y, z)) for (y, z) in pts_yz]
    face = bm.faces.new(verts)
    geom = bmesh.ops.extrude_face_region(bm, geom=[face])
    extruded_verts = [e for e in geom['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=extruded_verts, vec=Vector((width_x, 0.0, 0.0)))
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=bevel_segs)


def make_box(name, size_xyz, loc_xyz, mat, rot_xyz=(0, 0, 0), bevel=0.0035, bevel_segs=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, verts=bm.verts, vec=Vector(size_xyz))
    obj = make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=bevel_segs)
    obj.location = Vector(loc_xyz)
    obj.rotation_euler = rot_xyz
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def make_cyl_y(name, r1, r2, length, segs, loc_xyz, mat, bevel=0.002):
    """Cilindro deitado ao longo do eixo Y (cano)."""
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
    """Peça torneada ao longo do eixo +Y (profile_ry = [(raio, y), ...])."""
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
        cx, cz = math.cos(theta) * major_r, math.sin(theta) * major_r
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


def make_tube_curve(name, pts, radius, mat, res=8, bev_res=3):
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
    set_smooth_with_sharp_edges(obj)
    return obj


# ============================================================================
# SHADERS PINTADOS À MÃO (Cycles Emission bake: degradê + bordas claras +
# sombras de cavidade roxas + pinceladas visíveis, estilo Arcane / Borderlands)
# ============================================================================
def build_painterly_material(
    name,
    base_top,
    base_bot,
    edge_col,
    cavity_col=(0.06, 0.04, 0.13, 1.0),
    edge_strength=0.88,
    brush_strength=0.22,
    brush_scale=28.0,
    stripe_mode=None,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    emit = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])

    # Coordenadas do objeto (gradiente vertical + pinceladas direcionais)
    texcoord = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(texcoord.outputs['Object'], sep.inputs['Vector'])

    # Gradiente vertical (Z de -0.16 a +0.12 -> 0..1)
    z_map = nt.nodes.new('ShaderNodeMapRange')
    z_map.inputs['From Min'].default_value = -0.15
    z_map.inputs['From Max'].default_value = 0.12
    z_map.clamp = True
    nt.links.new(sep.outputs['Z'], z_map.inputs['Value'])

    grad_mix = nt.nodes.new('ShaderNodeMix')
    grad_mix.data_type = 'RGBA'
    grad_mix.inputs['A'].default_value = base_bot
    grad_mix.inputs['B'].default_value = base_top
    nt.links.new(z_map.outputs['Result'], grad_mix.inputs['Factor'])

    base_socket = grad_mix.outputs['Result']

    # Padrão de fita de perigo pintada à mão (faixas diagonais com leve tremor de pincel)
    if stripe_mode == 'hazard':
        mapping = nt.nodes.new('ShaderNodeMapping')
        mapping.inputs['Rotation'].default_value = (0.65, 0.0, 0.4)
        nt.links.new(texcoord.outputs['Object'], mapping.inputs['Vector'])

        wave = nt.nodes.new('ShaderNodeTexWave')
        wave.wave_type = 'BANDS'
        wave.bands_direction = 'DIAGONAL'
        wave.inputs['Scale'].default_value = 22.0
        wave.inputs['Distortion'].default_value = 1.6  # leve irregularidade pintada à mão
        wave.inputs['Detail'].default_value = 3.0
        nt.links.new(mapping.outputs['Vector'], wave.inputs['Vector'])

        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position = 0.44
        ramp.color_ramp.elements[0].color = (0.04, 0.035, 0.06, 1.0)
        ramp.color_ramp.elements[1].position = 0.54
        ramp.color_ramp.elements[1].color = (0.98, 0.64, 0.03, 1.0)
        nt.links.new(wave.outputs['Fac'], ramp.inputs['Fac'])

        tape_mix = nt.nodes.new('ShaderNodeMix')
        tape_mix.data_type = 'RGBA'
        tape_mix.blend_type = 'MULTIPLY'
        tape_mix.inputs['Factor'].default_value = 0.92
        nt.links.new(ramp.outputs['Color'], tape_mix.inputs['A'])
        nt.links.new(grad_mix.outputs['Result'], tape_mix.inputs['B'])
        base_socket = tape_mix.outputs['Result']

    elif stripe_mode == 'black_tape':
        wave = nt.nodes.new('ShaderNodeTexWave')
        wave.wave_type = 'BANDS'
        wave.bands_direction = 'Z'
        wave.inputs['Scale'].default_value = 34.0
        wave.inputs['Distortion'].default_value = 2.0
        nt.links.new(texcoord.outputs['Object'], wave.inputs['Vector'])

        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position = 0.15
        ramp.color_ramp.elements[0].color = (0.05, 0.045, 0.08, 1.0)
        ramp.color_ramp.elements[1].position = 0.85
        ramp.color_ramp.elements[1].color = (0.14, 0.13, 0.21, 1.0)
        nt.links.new(wave.outputs['Fac'], ramp.inputs['Fac'])
        base_socket = ramp.outputs['Color']

    # Pinceladas visíveis (ruído esticado no eixo Y + Voronoi suave tipo tinta guache)
    brush_map = nt.nodes.new('ShaderNodeMapping')
    brush_map.inputs['Scale'].default_value = (1.8, 0.45, 1.8)
    nt.links.new(texcoord.outputs['Object'], brush_map.inputs['Vector'])

    noise_brush = nt.nodes.new('ShaderNodeTexNoise')
    noise_brush.inputs['Scale'].default_value = brush_scale
    noise_brush.inputs['Detail'].default_value = 5.0
    noise_brush.inputs['Roughness'].default_value = 0.65
    noise_brush.inputs['Distortion'].default_value = 0.6
    nt.links.new(brush_map.outputs['Vector'], noise_brush.inputs['Vector'])

    vor_patch = nt.nodes.new('ShaderNodeTexVoronoi')
    vor_patch.feature = 'SMOOTH_F1'
    vor_patch.inputs['Scale'].default_value = brush_scale * 0.65
    nt.links.new(brush_map.outputs['Vector'], vor_patch.inputs['Vector'])

    brush_comb = nt.nodes.new('ShaderNodeMix')
    brush_comb.data_type = 'FLOAT'
    brush_comb.inputs['Factor'].default_value = 0.45
    nt.links.new(noise_brush.outputs['Fac'], brush_comb.inputs['A'])
    nt.links.new(vor_patch.outputs['Distance'], brush_comb.inputs['B'])

    # Pinceladas claras/escuras sobre a cor base (Overlay)
    brush_ramp = nt.nodes.new('ShaderNodeValToRGB')
    brush_ramp.color_ramp.elements[0].position = 0.28
    brush_ramp.color_ramp.elements[0].color = (0.28, 0.25, 0.36, 1.0)
    brush_ramp.color_ramp.elements[1].position = 0.72
    brush_ramp.color_ramp.elements[1].color = (0.85, 0.84, 0.92, 1.0)
    nt.links.new(brush_comb.outputs['Result'], brush_ramp.inputs['Fac'])

    after_brush = nt.nodes.new('ShaderNodeMix')
    after_brush.data_type = 'RGBA'
    after_brush.blend_type = 'OVERLAY'
    after_brush.inputs['Factor'].default_value = brush_strength
    nt.links.new(base_socket, after_brush.inputs['A'])
    nt.links.new(brush_ramp.outputs['Color'], after_brush.inputs['B'])

    # Sombra de cavidade / sujeira pintada nos cantos (Ambient Occlusion roxo-escuro)
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 16
    ao.inputs['Distance'].default_value = 0.055

    ao_ramp = nt.nodes.new('ShaderNodeValToRGB')
    ao_ramp.color_ramp.elements[0].position = 0.22
    ao_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ao_ramp.color_ramp.elements[1].position = 0.88
    ao_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(ao.outputs['AO'], ao_ramp.inputs['Fac'])

    after_ao = nt.nodes.new('ShaderNodeMix')
    after_ao.data_type = 'RGBA'
    after_ao.inputs['A'].default_value = cavity_col
    nt.links.new(ao_ramp.outputs['Color'], after_ao.inputs['Factor'])
    nt.links.new(after_brush.outputs['Result'], after_ao.inputs['B'])

    # Bordas destacadas com traço claro pintado (Bevel normal vs Geometry normal + quebra de pincel!)
    bevel_node = nt.nodes.new('ShaderNodeBevel')
    bevel_node.samples = 8
    bevel_node.inputs['Radius'].default_value = 0.0085

    geom = nt.nodes.new('ShaderNodeNewGeometry')
    dot = nt.nodes.new('ShaderNodeVectorMath')
    dot.operation = 'DOT_PRODUCT'
    nt.links.new(bevel_node.outputs['Normal'], dot.inputs[0])
    nt.links.new(geom.outputs['Normal'], dot.inputs[1])

    inv = nt.nodes.new('ShaderNodeMath')
    inv.operation = 'SUBTRACT'
    inv.inputs[0].default_value = 1.0
    nt.links.new(dot.outputs['Value'], inv.inputs[1])

    # Modula a borda com ruído para parecer traço pintado / tinta lascada (não linha de CAD uniforme)
    edge_noise = nt.nodes.new('ShaderNodeTexNoise')
    edge_noise.inputs['Scale'].default_value = 48.0
    edge_noise.inputs['Detail'].default_value = 4.0
    nt.links.new(texcoord.outputs['Object'], edge_noise.inputs['Vector'])

    edge_mod = nt.nodes.new('ShaderNodeMath')
    edge_mod.operation = 'MULTIPLY'
    nt.links.new(inv.outputs['Value'], edge_mod.inputs[0])
    # Deixa entre 0.55 e 1.25 para lascar levemente sem sumir
    edge_bias = nt.nodes.new('ShaderNodeMapRange')
    edge_bias.inputs['To Min'].default_value = 0.55
    edge_bias.inputs['To Max'].default_value = 1.35
    nt.links.new(edge_noise.outputs['Fac'], edge_bias.inputs['Value'])
    nt.links.new(edge_bias.outputs['Result'], edge_mod.inputs[1])

    edge_ramp = nt.nodes.new('ShaderNodeValToRGB')
    edge_ramp.color_ramp.elements[0].position = 0.028
    edge_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    edge_ramp.color_ramp.elements[1].position = 0.14
    edge_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(edge_mod.outputs['Value'], edge_ramp.inputs['Fac'])

    # Aplica borda clara só onde não está no fundo escuro da cavidade
    edge_clean = nt.nodes.new('ShaderNodeMath')
    edge_clean.operation = 'MULTIPLY'
    nt.links.new(edge_ramp.outputs['Color'], edge_clean.inputs[0])
    nt.links.new(ao_ramp.outputs['Color'], edge_clean.inputs[1])

    edge_scale = nt.nodes.new('ShaderNodeMath')
    edge_scale.operation = 'MULTIPLY'
    edge_scale.inputs[1].default_value = edge_strength
    nt.links.new(edge_clean.outputs['Value'], edge_scale.inputs[0])

    final_mix = nt.nodes.new('ShaderNodeMix')
    final_mix.data_type = 'RGBA'
    final_mix.inputs['B'].default_value = edge_col
    nt.links.new(edge_scale.outputs['Value'], final_mix.inputs['Factor'])
    nt.links.new(after_ao.outputs['Result'], final_mix.inputs['A'])

    nt.links.new(final_mix.outputs['Result'], emit.inputs['Color'])
    return mat


def make_sticker_image(name, kind):
    """Gera arte punk desenhada em pixel/vetor nítido (letras e ícones) via numpy para assar no atlas."""
    w, h = 256, 128
    arr = np.zeros((h, w, 4), dtype=np.float32)
    if kind == 'pink_tag':
        # Fundo rosa choque com degradê pintado + borda branca grossa + letras "UV!" + risco punk
        yy, xx = np.mgrid[0:h, 0:w]
        grad = 0.65 + 0.35 * (yy / float(h))
        arr[:, :, 0] = 0.96 * grad
        arr[:, :, 1] = 0.06 * grad
        arr[:, :, 2] = 0.60 * grad
        arr[:, :, 3] = 1.0
        # Borda branca irregular de adesivo vinil
        border = (xx < 12) | (xx >= w - 12) | (yy < 12) | (yy >= h - 12)
        arr[border, :3] = [0.96, 0.95, 0.99]
        # Faixa diagonal escura atrás do texto
        diag = np.abs((yy - 64) + 0.22 * (xx - 128)) < 26
        arr[diag & ~border, :3] = [0.09, 0.06, 0.16]
        # Letras grossas estilo pichação "L Z N" / "UV!" em amarelo-branco
        ink = np.zeros((h, w), dtype=bool)
        # U
        ink[(xx >= 38) & (xx <= 54) & (yy >= 34) & (yy <= 94)] = True
        ink[(xx >= 82) & (xx <= 98) & (yy >= 34) & (yy <= 94)] = True
        ink[(xx >= 38) & (xx <= 98) & (yy >= 34) & (yy <= 50)] = True
        # V
        for t in range(60):
            cy = 34 + t
            cx1 = int(136 - t * 0.34)
            cx2 = int(146 + t * 0.34)
            ink[(yy == cy) & (xx >= cx1 - 8) & (xx <= cx1 + 8)] = True
            ink[(yy == cy) & (xx >= cx2 - 8) & (xx <= cx2 + 8)] = True
        # !
        ink[(xx >= 198) & (xx <= 214) & (yy >= 54) & (yy <= 96)] = True
        ink[(xx >= 198) & (xx <= 214) & (yy >= 32) & (yy <= 45)] = True
        arr[ink & ~border, :3] = [1.0, 0.94, 0.32]
    elif kind == 'cyan_bolt':
        w, h = 128, 128
        arr = np.zeros((h, w, 4), dtype=np.float32)
        yy, xx = np.mgrid[0:h, 0:w]
        grad = 0.60 + 0.40 * (yy / float(h))
        arr[:, :, 0] = 0.04 * grad
        arr[:, :, 1] = 0.84 * grad
        arr[:, :, 2] = 0.96 * grad
        arr[:, :, 3] = 1.0
        border = (xx < 10) | (xx >= w - 10) | (yy < 10) | (yy >= h - 10)
        arr[border, :3] = [0.96, 0.97, 1.0]
        # Raio punk estilizado no meio
        bolt = np.zeros((h, w), dtype=bool)
        for y in range(22, 106):
            if y >= 62:
                cx = int(68 - (y - 62) * 0.35)
                bolt[(yy == y) & (xx >= cx - 10) & (xx <= cx + 14)] = True
            else:
                cx = int(74 - (62 - y) * 0.42)
                bolt[(yy == y) & (xx >= cx - 12) & (xx <= cx + 10)] = True
        bolt[(yy >= 56) & (yy <= 68) & (xx >= 42) & (xx <= 88)] = True
        arr[bolt & ~border, :3] = [0.08, 0.05, 0.16]
    elif kind == 'lime_tag':
        yy, xx = np.mgrid[0:h, 0:w]
        grad = 0.65 + 0.35 * (yy / float(h))
        arr[:, :, 0] = 0.36 * grad
        arr[:, :, 1] = 0.95 * grad
        arr[:, :, 2] = 0.08 * grad
        arr[:, :, 3] = 1.0
        border = (xx < 12) | (xx >= w - 12) | (yy < 12) | (yy >= h - 12)
        arr[border, :3] = [0.96, 0.98, 0.92]
        # Listras punk pretas em zigue-zague
        bars = ((xx // 22) % 2 == 0) & (yy > 34) & (yy < 94) & (xx > 26) & (xx < w - 26)
        arr[bars, :3] = [0.09, 0.06, 0.14]

    img = bpy.data.images.new(name, width=w, height=h, alpha=True)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(arr.ravel())
    img.pack()
    return img


def build_sticker_material(name, kind, y_bounds, z_bounds):
    """Material pintado para adesivo com projeção planar no eixo YZ + bordas desgastadas e AO."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    emit = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])

    texcoord = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(texcoord.outputs['Object'], sep.inputs['Vector'])

    # Mapeia Y -> U (0..1) e Z -> V (0..1) exatamente sobre a face do adesivo
    u_map = nt.nodes.new('ShaderNodeMapRange')
    u_map.inputs['From Min'].default_value = y_bounds[0]
    u_map.inputs['From Max'].default_value = y_bounds[1]
    u_map.clamp = True
    nt.links.new(sep.outputs['Y'], u_map.inputs['Value'])

    v_map = nt.nodes.new('ShaderNodeMapRange')
    v_map.inputs['From Min'].default_value = z_bounds[0]
    v_map.inputs['From Max'].default_value = z_bounds[1]
    v_map.clamp = True
    nt.links.new(sep.outputs['Z'], v_map.inputs['Value'])

    comb = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(u_map.outputs['Result'], comb.inputs['X'])
    nt.links.new(v_map.outputs['Result'], comb.inputs['Y'])

    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = make_sticker_image(name + '_img', kind)
    tex.extension = 'EXTEND'
    nt.links.new(comb.outputs['Vector'], tex.inputs['Vector'])

    # Mistura leve desgaste/sujeira nas bordas + AO
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 12
    ao.inputs['Distance'].default_value = 0.03
    ao_mix = nt.nodes.new('ShaderNodeMix')
    ao_mix.data_type = 'RGBA'
    ao_mix.inputs['A'].default_value = (0.04, 0.02, 0.09, 1.0)
    nt.links.new(ao.outputs['AO'], ao_mix.inputs['Factor'])
    nt.links.new(tex.outputs['Color'], ao_mix.inputs['B'])

    nt.links.new(ao_mix.outputs['Result'], emit.inputs['Color'])
    return mat


def build_neon_material():
    mat = bpy.data.materials.new(name='NeonCharge')
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (0.04, 0.04, 0.05, 1.0)
        bsdf.inputs['Emission Color'].default_value = (0.0, 0.9, 1.0, 1.0)
        bsdf.inputs['Emission Strength'].default_value = 2.2
        bsdf.inputs['Roughness'].default_value = 0.35
    return mat


# ============================================================================
# MODELAGEM ESTILIZADA PUNK DO RIFLE CINÉTICO (silhueta agressiva e exagerada)
# ============================================================================
def build_rifle_geometry():
    # Paleta pintada rica com contraste forte, cavidades roxo-escuro e pinceladas bem visíveis
    m_body_dark = build_painterly_material(
        'BodyDark',
        base_top=(0.095, 0.085, 0.19, 1.0),
        base_bot=(0.024, 0.018, 0.055, 1.0),
        edge_col=(0.66, 0.64, 0.92, 1.0),
        cavity_col=(0.018, 0.010, 0.048, 1.0),
        edge_strength=0.95,
        brush_strength=0.52,
        brush_scale=22.0,
    )
    m_armor_mid = build_painterly_material(
        'ArmorMid',
        base_top=(0.22, 0.20, 0.34, 1.0),
        base_bot=(0.062, 0.054, 0.125, 1.0),
        edge_col=(0.88, 0.88, 1.0, 1.0),
        cavity_col=(0.022, 0.014, 0.058, 1.0),
        edge_strength=0.96,
        brush_strength=0.55,
        brush_scale=20.0,
    )
    m_steel = build_painterly_material(
        'PaintedSteel',
        base_top=(0.38, 0.40, 0.54, 1.0),
        base_bot=(0.11, 0.12, 0.21, 1.0),
        edge_col=(0.96, 0.97, 1.0, 1.0),
        cavity_col=(0.025, 0.018, 0.065, 1.0),
        edge_strength=0.96,
        brush_strength=0.45,
        brush_scale=24.0,
    )
    m_bore = build_painterly_material(
        'BoreDark',
        base_top=(0.010, 0.008, 0.020, 1.0),
        base_bot=(0.005, 0.004, 0.012, 1.0),
        edge_col=(0.10, 0.08, 0.16, 1.0),
        edge_strength=0.18,
        brush_strength=0.1,
    )
    m_copper = build_painterly_material(
        'PaintedCopper',
        base_top=(0.88, 0.28, 0.04, 1.0),
        base_bot=(0.18, 0.04, 0.01, 1.0),
        edge_col=(1.0, 0.82, 0.38, 1.0),
        cavity_col=(0.06, 0.015, 0.02, 1.0),
        edge_strength=0.96,
        brush_strength=0.42,
    )
    m_spray_orange = build_painterly_material(
        'SprayOrange',
        base_top=(1.0, 0.26, 0.02, 1.0),
        base_bot=(0.45, 0.08, 0.01, 1.0),
        edge_col=(1.0, 0.72, 0.32, 1.0),
        cavity_col=(0.10, 0.02, 0.02, 1.0),
        edge_strength=0.85,
        brush_strength=0.52,
    )
    m_sticker_pink = build_sticker_material('StickerPinkArt', 'pink_tag', (-0.020, -0.090), (-0.004, 0.036))
    m_sticker_cyan = build_sticker_material('StickerCyanArt', 'cyan_bolt', (-0.088, -0.124), (0.010, 0.046))
    m_sticker_lime = build_sticker_material('StickerLimeArt', 'lime_tag', (-0.246, -0.290), (-0.001, 0.025))
    m_hazard = build_painterly_material(
        'HazardTape',
        base_top=(0.98, 0.92, 0.86, 1.0),
        base_bot=(0.40, 0.35, 0.36, 1.0),
        edge_col=(1.0, 0.88, 0.42, 1.0),
        cavity_col=(0.03, 0.02, 0.06, 1.0),
        edge_strength=0.78,
        brush_strength=0.38,
        stripe_mode='hazard',
    )
    m_black_tape = build_painterly_material(
        'BlackTape',
        base_top=(0.12, 0.11, 0.18, 1.0),
        base_bot=(0.03, 0.025, 0.06, 1.0),
        edge_col=(0.46, 0.45, 0.64, 1.0),
        cavity_col=(0.015, 0.01, 0.035, 1.0),
        edge_strength=0.82,
        brush_strength=0.32,
        stripe_mode='black_tape',
    )
    m_rivet = build_painterly_material(
        'Rivet',
        base_top=(0.74, 0.76, 0.92, 1.0),
        base_bot=(0.22, 0.22, 0.36, 1.0),
        edge_col=(1.0, 1.0, 1.0, 1.0),
        edge_strength=0.96,
        brush_strength=0.20,
    )
    m_neon = build_neon_material()

    painted_objs = []
    neon_objs = []

    # --- 1. UPPER RECEIVER ANGULOSO E AGRESSIVO (não é retângulo simples!) ---
    painted_objs.append(
        extrude_profile_yz(
            'UpperReceiver',
            [
                (-0.18, 0.008),
                (-0.165, 0.050),
                (-0.08, 0.064),
                (0.06, 0.060),
                (0.14, 0.048),
                (0.15, -0.006),
                (-0.15, -0.014),
            ],
            0.066,
            m_body_dark,
            bevel=0.0055,
        )
    )

    # --- 2. LOWER RECEIVER + POÇO DO CARREGADOR CHANFRADO ---
    painted_objs.append(
        extrude_profile_yz(
            'LowerReceiver',
            [
                (-0.145, -0.008),
                (0.115, -0.005),
                (0.125, -0.036),
                (0.085, -0.058),
                (0.015, -0.054),
                (-0.015, -0.034),
                (-0.135, -0.034),
            ],
            0.054,
            m_armor_mid,
            bevel=0.0045,
        )
    )

    # --- 3. CHAPA LATERAL DE SUCATA SOLDADA / PARAFUSADA NO LADO ESQUERDO (-X, HERO SIDE!) ---
    painted_objs.append(
        extrude_profile_yz(
            'ScrapSidePlateL',
            [
                (-0.135, -0.004),
                (-0.125, 0.046),
                (0.02, 0.048),
                (0.115, 0.036),
                (0.105, -0.012),
                (-0.09, -0.016),
            ],
            0.012,
            m_armor_mid,
            x_offset=-0.035,
            bevel=0.0025,
        )
    )
    # Chapa menor no lado direito (+X) para dar assimetria punk estilizada
    painted_objs.append(
        extrude_profile_yz(
            'ScrapSidePlateR',
            [
                (-0.11, 0.0),
                (-0.10, 0.042),
                (0.08, 0.038),
                (0.07, -0.008),
            ],
            0.010,
            m_armor_mid,
            x_offset=0.034,
            bevel=0.0025,
        )
    )

    # --- 4. GUARDA-MÃO FRONTAL ROBUSTO E CHANFRADO COM RASGOS + TINTA SPRAY LARANJA ---
    painted_objs.append(
        extrude_profile_yz(
            'HandguardMain',
            [
                (0.105, -0.018),
                (0.115, 0.048),
                (0.285, 0.042),
                (0.305, 0.022),
                (0.290, -0.020),
                (0.205, -0.032),
                (0.120, -0.028),
            ],
            0.072,
            m_armor_mid,
            bevel=0.006,
        )
    )
    # Faixas diagonais de spray laranja em relevo sutil (bem visíveis em primeira pessoa!)
    for i in range(3):
        yy = 0.155 + i * 0.040
        painted_objs.append(
            make_box(
                f'SprayStripe_{i}',
                (0.077, 0.016, 0.056),
                (0.0, yy, 0.012),
                m_spray_orange,
                rot_xyz=(0.38, 0.0, 0.0),
                bevel=0.0018,
            )
        )
    # Rasgos escuros de ventilação laterais
    for i in range(3):
        yy = 0.145 + i * 0.044
        painted_objs.append(
            make_box(f'VentSlot_{i}', (0.080, 0.024, 0.010), (0.0, yy, 0.015), m_bore, bevel=0.001)
        )
    # Fita isolante preta grossa prendendo o guarda-mão ao corpo (com leve inclinação punk!)
    painted_objs.append(
        make_box(
            'FrontTapeWrap',
            (0.080, 0.034, 0.076),
            (0.0, 0.112, 0.014),
            m_black_tape,
            rot_xyz=(0.06, 0.05, 0.0),
            bevel=0.005,
        )
    )

    # --- 5. CANO TORNEADO GROSSO + FREIO DE BOCA INDUSTRIAL EXAGERADO ---
    painted_objs.append(
        make_lathe_y(
            'Barrel',
            [
                (0.022, 0.0),
                (0.020, 0.04),
                (0.017, 0.11),
                (0.023, 0.118),
                (0.023, 0.145),
                (0.018, 0.152),
            ],
            14,
            (0.0, 0.28, 0.014),
            m_steel,
        )
    )
    # Quebra-chamas / compensador chanfrado e robusto com rasgos laterais
    painted_objs.append(
        extrude_profile_yz(
            'MuzzleBrake',
            [
                (0.415, -0.010),
                (0.422, 0.038),
                (0.490, 0.036),
                (0.498, 0.024),
                (0.498, 0.002),
                (0.490, -0.008),
            ],
            0.046,
            m_body_dark,
            bevel=0.004,
        )
    )
    for py in (0.440, 0.470):
        painted_objs.append(make_box(f'MuzzlePort_{py}', (0.052, 0.014, 0.016), (0.0, py, 0.014), m_bore, bevel=0.001))
    painted_objs.append(make_cyl_y('MuzzleBore', 0.013, 0.013, 0.025, 12, (0.0, 0.492, 0.014), m_bore, bevel=0.0))

    # --- 6. CORONHA PUNK ESQUELETIZADA COM FITA DE PERIGO (SUPER VISÍVEL EM FPS!) ---
    painted_objs.append(
        extrude_profile_yz(
            'StockUpper',
            [
                (-0.16, 0.044),
                (-0.29, 0.036),
                (-0.305, -0.064),
                (-0.260, -0.068),
                (-0.250, -0.002),
                (-0.16, 0.004),
            ],
            0.050,
            m_body_dark,
            bevel=0.005,
        )
    )
    # Barra inferior diagonal da coronha (estilo vazado industrial)
    painted_objs.append(
        make_box(
            'StockStrut',
            (0.032, 0.135, 0.022),
            (0.0, -0.215, -0.036),
            m_steel,
            rot_xyz=(0.30, 0.0, 0.0),
            bevel=0.003,
        )
    )
    # Soleira traseira grossa de borracha + fita de perigo enrolada
    painted_objs.append(make_box('Buttpad', (0.056, 0.020, 0.105), (0.0, -0.306, -0.014), m_black_tape, bevel=0.005))
    painted_objs.append(
        make_box(
            'StockTape',
            (0.056, 0.048, 0.048),
            (0.0, -0.228, 0.018),
            m_hazard,
            rot_xyz=(-0.10, 0.06, 0.0),
            bevel=0.0045,
        )
    )

    # --- 7. MIRA REFLEX ESTILIZADA COM CAPUZ TRAPEZOIDAL CHANFRADO (DESTAQUE EM FPS!) ---
    painted_objs.append(make_box('SightBase', (0.046, 0.082, 0.014), (0.0, -0.105, 0.068), m_armor_mid, bevel=0.003))
    # Capuz esquerdo e direito inclinados (silhueta esportiva/tática estilizada)
    painted_objs.append(
        make_box('SightWallL', (0.010, 0.064, 0.040), (-0.022, -0.105, 0.090), m_body_dark, rot_xyz=(0.0, 0.14, 0.0), bevel=0.0025)
    )
    painted_objs.append(
        make_box('SightWallR', (0.010, 0.064, 0.040), (0.022, -0.105, 0.090), m_body_dark, rot_xyz=(0.0, -0.14, 0.0), bevel=0.0025)
    )
    painted_objs.append(make_box('SightTop', (0.042, 0.060, 0.010), (0.0, -0.105, 0.110), m_armor_mid, bevel=0.0025))
    # Trilho Picatinny estilizado (dentes grossos e legíveis)
    for i in range(11):
        yy = -0.045 + i * 0.029
        painted_objs.append(make_box(f'RailTooth_{i}', (0.030, 0.015, 0.010), (0.0, yy, 0.062), m_body_dark, bevel=0.0018))

    # --- 8. BOBINA DE COBRE EXAGERADA + CABO TRANÇADO GROSSO (ÍCONE DO RIFLE CINÉTICO!) ---
    painted_objs.append(make_box('CoilCradle', (0.046, 0.088, 0.016), (0.0, -0.005, 0.064), m_body_dark, bevel=0.003))
    for i in range(5):
        painted_objs.append(make_torus_y(f'CopperCoil_{i}', 0.019, 0.0062, 16, 8, (0.0, -0.036 + i * 0.0155, 0.078), m_copper))
    # Cabo grosso saindo da bobina pela esquerda (-X) e entrando no corpo
    painted_objs.append(
        make_tube_curve(
            'PowerCable',
            [
                (-0.018, -0.030, 0.078),
                (-0.048, -0.015, 0.066),
                (-0.052, 0.038, 0.036),
                (-0.038, 0.078, 0.040),
            ],
            0.0062,
            m_black_tape,
        )
    )
    # Alavanca de manejo lateral esquerda (bem visível em FPS!)
    painted_objs.append(make_box('ChargingHandle', (0.036, 0.018, 0.014), (-0.046, 0.072, 0.030), m_steel, bevel=0.003))

    # --- 9. CARREGADOR CURVO GROSSO + EMPUNHADURA ANATÔMICA + GUARDA-MATO ---
    painted_objs.append(
        extrude_profile_yz(
            'Magazine',
            [
                (0.030, -0.042),
                (0.095, -0.042),
                (0.118, -0.155),
                (0.050, -0.165),
            ],
            0.038,
            m_body_dark,
            bevel=0.0045,
        )
    )
    painted_objs.append(
        make_box('MagTape', (0.044, 0.070, 0.036), (0.0, 0.074, -0.112), m_hazard, rot_xyz=(-0.20, 0.0, 0.0), bevel=0.004)
    )
    painted_objs.append(
        make_box('MagBase', (0.044, 0.074, 0.014), (0.0, 0.084, -0.160), m_steel, rot_xyz=(-0.15, 0.0, 0.0), bevel=0.003)
    )

    # Empunhadura angular ergonômica
    painted_objs.append(
        extrude_profile_yz(
            'PistolGrip',
            [
                (-0.068, -0.025),
                (-0.118, -0.025),
                (-0.150, -0.145),
                (-0.104, -0.152),
                (-0.076, -0.070),
            ],
            0.042,
            m_body_dark,
            bevel=0.0055,
        )
    )
    painted_objs.append(
        make_box('GripTape', (0.046, 0.050, 0.042), (0.0, -0.114, -0.092), m_hazard, rot_xyz=(-0.22, 0.0, 0.0), bevel=0.0045)
    )
    # Guarda-mato curvo + gatilho
    painted_objs.append(
        make_tube_curve(
            'TriggerGuard',
            [
                (0.0, -0.072, -0.030),
                (0.0, -0.062, -0.072),
                (0.0, -0.008, -0.074),
                (0.0, 0.012, -0.034),
            ],
            0.0045,
            m_steel,
        )
    )
    painted_objs.append(make_box('Trigger', (0.009, 0.010, 0.028), (0.0, -0.040, -0.048), m_spray_orange, rot_xyz=(0.30, 0.0, 0.0), bevel=0.002))

    # --- 10. ADESIVOS PUNK FÍSICOS COM ARTE DESENHADA ("UV!", RAIO, LISTRAS) NO LADO ESQUERDO -X ---
    painted_objs.append(make_box('Sticker1_Art', (0.004, 0.070, 0.040), (-0.0425, -0.055, 0.016), m_sticker_pink, rot_xyz=(0.12, 0.0, 0.0), bevel=0.0008))
    painted_objs.append(make_box('Sticker2_Art', (0.004, 0.036, 0.036), (-0.0425, -0.106, 0.028), m_sticker_cyan, rot_xyz=(-0.20, 0.0, 0.0), bevel=0.003))
    painted_objs.append(make_box('Sticker3_Art', (0.004, 0.044, 0.026), (-0.0275, -0.268, 0.012), m_sticker_lime, rot_xyz=(-0.14, 0.0, 0.0), bevel=0.0008))

    # --- 11. REBITES E PARAFUSOS GRANDES E LEGÍVEIS EM PRIMEIRA PESSOA ---
    rivet_locs_left = [
        (-0.042, -0.118, 0.038),
        (-0.042, -0.118, -0.004),
        (-0.042, 0.008, 0.038),
        (-0.042, 0.008, -0.004),
        (-0.042, 0.095, 0.028),
        (-0.038, 0.165, 0.036),
        (-0.038, 0.255, 0.032),
        (-0.035, -0.155, 0.035),
        (-0.035, -0.155, 0.002),
    ]
    for idx, (rx, ry, rz) in enumerate(rivet_locs_left):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.0052, radius2=0.0044, depth=0.006)
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.radians(90.0), 3, 'Y'))
        bmesh.ops.translate(bm, verts=bm.verts, vec=Vector((rx, ry, rz)))
        painted_objs.append(make_mesh_obj(f'RivetL_{idx}', bm, m_rivet, bevel=0.0008, bevel_segs=1))

    # Suportes chanfrados do tubo neon no topo
    painted_objs.append(make_box('NeonClampRear', (0.032, 0.020, 0.026), (0.0, 0.068, 0.072), m_steel, bevel=0.003))
    painted_objs.append(make_box('NeonClampFront', (0.032, 0.020, 0.026), (0.0, 0.265, 0.070), m_steel, bevel=0.003))

    # --- 12. PEÇAS NEON CIANO (material separado NeonCharge, acende com a Carga!) ---
    neon_objs.append(make_cyl_y('NeonTopTube', 0.0105, 0.0105, 0.235, 12, (0.0, 0.168, 0.079), m_neon, bevel=0.002))
    neon_objs.append(make_box('NeonSideStripL', (0.008, 0.155, 0.010), (-0.0395, 0.195, 0.036), m_neon, bevel=0.002))
    neon_objs.append(make_box('NeonSideStripR', (0.008, 0.155, 0.010), (0.0395, 0.195, 0.036), m_neon, bevel=0.002))
    neon_objs.append(make_box('NeonSightBar', (0.022, 0.008, 0.007), (0.0, -0.140, 0.076), m_neon, bevel=0.0015))
    neon_objs.append(make_box('NeonReticleDot', (0.005, 0.005, 0.005), (0.0, -0.105, 0.092), m_neon, bevel=0.001))

    return painted_objs, neon_objs


# ============================================================================
# JUNÇÃO, SMART UV, CYCLES BAKE EM ATLAS 1024x1024 E PÓS-TRATAMENTO PINTADO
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


def bake_handpainted_atlas(painted_obj, tex_size=1024):
    # Smart UV Project limpo com margem para evitar sangria
    bpy.ops.object.select_all(action='DESELECT')
    painted_obj.select_set(True)
    bpy.context.view_layer.objects.active = painted_obj
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(55.0), island_margin=0.008, area_weight=0.5)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Imagem alvo do bake
    img = bpy.data.images.new('RifleHandPaintedAtlas', width=tex_size, height=tex_size, alpha=False)
    img.colorspace_settings.name = 'sRGB'

    # Adiciona o nó ShaderNodeTexImage selecionado em TODOS os materiais do objeto para o bake
    for slot in painted_obj.material_slots:
        nt = slot.material.node_tree
        tex_node = nt.nodes.new('ShaderNodeTexImage')
        tex_node.image = img
        tex_node.select = True
        nt.nodes.active = tex_node

    # Configura Cycles CPU rápido para assar EMIT (que contém AO + Bevel Edges + Degradê + Pinceladas!)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 24
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.render.bake.margin = 6
    scene.render.bake.margin_type = 'EXTEND'
    scene.view_settings.view_transform = 'Standard'

    print('Assando atlas pintado 1024x1024 no Cycles...')
    bpy.ops.object.bake(type='EMIT')

    # Pós-processamento sutil em numpy: textura de pinceladas finas + leve contraste/saturação pintada
    px = np.empty(tex_size * tex_size * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    arr = px.reshape((tex_size, tex_size, 4))
    rgb = arr[:, :, :3]

    # Saturação artística leve + contraste para destacar as pinceladas e bordas claras
    lum = 0.2126 * rgb[:, :, 0:1] + 0.7152 * rgb[:, :, 1:2] + 0.0722 * rgb[:, :, 2:3]
    rgb = lum + (rgb - lum) * 1.18
    rgb = np.clip((rgb - 0.5) * 1.08 + 0.5, 0.0, 1.0)
    arr[:, :, :3] = rgb

    img.pixels.foreach_set(arr.ravel())
    img.pack()

    # Substitui todos os slots por UM material final limpo (visual pintado fosco, quase sem reflexo plástico!)
    final_mat = bpy.data.materials.new('RiflePaintedMat')
    final_mat.use_nodes = True
    nt = final_mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex_node = nt.nodes.new('ShaderNodeTexImage')
    tex_node.image = img
    nt.links.new(tex_node.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Metallic'].default_value = 0.04
    bsdf.inputs['Roughness'].default_value = 0.90
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.12

    painted_obj.data.materials.clear()
    painted_obj.data.materials.append(final_mat)
    return img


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
        export_image_quality=72,
        export_materials='EXPORT',
    )


def main():
    clear_scene()
    painted_objs, neon_objs = build_rifle_geometry()
    painted_mesh = join_objects(painted_objs, 'RifleBody')
    neon_mesh = join_objects(neon_objs, 'RifleNeon')

    tri_count = sum(len(p.vertices) - 2 for o in (painted_mesh, neon_mesh) for p in o.data.polygons)
    print(f'Rifle modelado: {tri_count} triângulos')

    bake_handpainted_atlas(painted_mesh, tex_size=1024)
    export_glb([painted_mesh, neon_mesh], OUT_GLB)
    size_kb = os.path.getsize(OUT_GLB) / 1024.0
    print(f'GLB exportado em {OUT_GLB} ({size_kb:.1f} KB)')


if __name__ == '__main__':
    main()
