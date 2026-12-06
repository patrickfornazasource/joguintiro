# Gera o personagem Corredor Cyberpunk (F5-08) no Blender 5.3 headless.
# - Medidas exatas da caixa de acerto (shared/constants.js): altura em pe 1.80 m (Z=0..1.80),
#   cabeca 1.45..1.80 m (olhos/visor em Z=1.60), largura dentro de +/-0.35 m.
# - Acabamento estilizado-realista em PBR 2K/1K com texturas CC0 da Poly Haven
#   (denim_fabric_06, fabric_leather_02, metal_plate, metal_plate_02) combinando com as
#   luvas, mangas e tubos neon das armas do Armeiro.
# - Atlas PBR unico (BaseColor 2048x2048, Normal Tangent 1024x1024, ORM 1024x1024).
# - Orcamento <= 20.000 triangulos totais (PBR + neon + contorno).
# - Partes separadas por pivo de articulacao leve (Head, Upper, LegL, LegR) sem SkinnedMesh pesado.
# Uso: blender -b --python scripts/art/build_runner.py

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, '..', '..'))
OUT_DIR = os.path.join(REPO_ROOT, 'public', 'models')
os.makedirs(OUT_DIR, exist_ok=True)
OUT_GLB = os.path.join(OUT_DIR, 'corredor.glb')
PREVIEW_DIR = os.path.join(REPO_ROOT, 'artifacts')
os.makedirs(PREVIEW_DIR, exist_ok=True)

CC0_DIR = os.path.abspath(os.path.join(REPO_ROOT, '..', 'cc0-textures'))
CC0_CACHE = {}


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


def add_bevel(obj, width=0.004, segments=1):
    mod = obj.modifiers.new(name='Bevel', type='BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(34.0)
    mod.use_clamp_overlap = True
    apply_mod(obj, mod)


def make_mesh_obj(name, bm, mat, bevel=0.0, bevel_segs=1):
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
    return obj


# ============================================================================
# MATERIAIS PBR CC0 (para assar em um unico atlas PBR 2K/1K)
# ============================================================================
def build_pbr_mat(
    name,
    base_color,
    edge_color,
    metallic=0.05,
    roughness=0.65,
    edge_strength=0.35,
    bump_strength=0.35,
    cc0_set=None,
    cc0_scale=5.0,
):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')

    tex_coord = nt.nodes.new('ShaderNodeTexCoord')
    mapping = nt.nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (cc0_scale, cc0_scale, cc0_scale)
    nt.links.new(tex_coord.outputs['Object'], mapping.inputs['Vector'])

    geom = nt.nodes.new('ShaderNodeNewGeometry')
    ramp_edge = nt.nodes.new('ShaderNodeValToRGB')
    ramp_edge.color_ramp.elements[0].position = 0.50
    ramp_edge.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_edge.color_ramp.elements[1].position = 0.62
    ramp_edge.color_ramp.elements[1].color = (edge_strength, edge_strength, edge_strength, 1.0)
    nt.links.new(geom.outputs['Pointiness'], ramp_edge.inputs['Fac'])

    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 18.0
    noise.inputs['Detail'].default_value = 6.0
    noise.inputs['Roughness'].default_value = 0.65
    nt.links.new(mapping.outputs['Vector'], noise.inputs['Vector'])

    base_col_sock = None
    if cc0_set:
        img_d = load_cc0_image(cc0_set, 'diff', non_color=False)
        if img_d:
            td = nt.nodes.new('ShaderNodeTexImage')
            td.image = img_d
            td.projection = 'BOX'
            td.projection_blend = 0.25
            nt.links.new(mapping.outputs['Vector'], td.inputs['Vector'])

            hsv = nt.nodes.new('ShaderNodeHueSaturation')
            hsv.inputs['Saturation'].default_value = 0.35
            hsv.inputs['Value'].default_value = 0.85
            nt.links.new(td.outputs['Color'], hsv.inputs['Color'])

            mix_tint = nt.nodes.new('ShaderNodeMix')
            mix_tint.data_type = 'RGBA'
            mix_tint.blend_type = 'MULTIPLY'
            mix_tint.inputs['Factor'].default_value = 0.72
            mix_tint.inputs['A'].default_value = base_color
            nt.links.new(hsv.outputs['Color'], mix_tint.inputs['B'])

            mix_lift = nt.nodes.new('ShaderNodeMix')
            mix_lift.data_type = 'RGBA'
            mix_lift.blend_type = 'MIX'
            mix_lift.inputs['Factor'].default_value = 0.42
            nt.links.new(mix_tint.outputs['Result'], mix_lift.inputs['A'])
            mix_lift.inputs['B'].default_value = base_color
            base_col_sock = mix_lift.outputs['Result']

    mix_wear = nt.nodes.new('ShaderNodeMix')
    mix_wear.data_type = 'RGBA'
    nt.links.new(ramp_edge.outputs['Color'], mix_wear.inputs['Factor'])
    if base_col_sock is not None:
        nt.links.new(base_col_sock, mix_wear.inputs['A'])
    else:
        mix_wear.inputs['A'].default_value = base_color
    mix_wear.inputs['B'].default_value = edge_color
    nt.links.new(mix_wear.outputs['Result'], bsdf.inputs['Base Color'])

    rough_val = roughness
    if cc0_set:
        img_r = load_cc0_image(cc0_set, 'rough', non_color=True)
        if img_r:
            tr = nt.nodes.new('ShaderNodeTexImage')
            tr.image = img_r
            tr.projection = 'BOX'
            tr.projection_blend = 0.25
            nt.links.new(mapping.outputs['Vector'], tr.inputs['Vector'])
            mr = nt.nodes.new('ShaderNodeMapRange')
            mr.inputs['To Min'].default_value = max(0.10, rough_val - 0.16)
            mr.inputs['To Max'].default_value = min(0.95, rough_val + 0.16)
            nt.links.new(tr.outputs['Color'], mr.inputs['Value'])
            nt.links.new(mr.outputs['Result'], bsdf.inputs['Roughness'])
        else:
            bsdf.inputs['Roughness'].default_value = rough_val
    else:
        bsdf.inputs['Roughness'].default_value = rough_val

    bsdf.inputs['Metallic'].default_value = metallic

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = bump_strength
    bump.inputs['Distance'].default_value = 0.004
    if cc0_set:
        img_n = load_cc0_image(cc0_set, 'nor_gl', non_color=True)
        if img_n:
            tn = nt.nodes.new('ShaderNodeTexImage')
            tn.image = img_n
            tn.projection = 'BOX'
            tn.projection_blend = 0.25
            nt.links.new(mapping.outputs['Vector'], tn.inputs['Vector'])
            sep = nt.nodes.new('ShaderNodeSeparateColor')
            nt.links.new(tn.outputs['Color'], sep.inputs['Color'])
            nt.links.new(sep.outputs['Red'], bump.inputs['Height'])
        else:
            nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    else:
        nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def build_neon_placeholder_mat():
    mat = bpy.data.materials.new('RunnerNeon')
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (1.0, 1.0, 1.0, 1.0)
    bsdf.inputs['Metallic'].default_value = 0.05
    bsdf.inputs['Roughness'].default_value = 0.22
    bsdf.inputs['Emission Color'].default_value = (1.0, 1.0, 1.0, 1.0)
    bsdf.inputs['Emission Strength'].default_value = 2.0
    return mat


def build_outline_placeholder_mat():
    mat = bpy.data.materials.new('RunnerOutline')
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (0.02, 0.015, 0.03, 1.0)
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Roughness'].default_value = 1.0
    return mat


# ============================================================================
# PRIMITIVAS ORGANICAS LEVES (MALHA LIMPA <= 20K TRIS, SEM FORMAS DE CAIXA)
# ============================================================================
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
    return 0.5 * (
        (2.0 * p1)
        + (-p0 + p2) * f
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * f2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * f3
    )


def curve_frame(pts, t, hint_up=Vector((0.0, 1.0, 0.0))):
    eps = 0.015
    p = catmull_rom(pts, t)
    p_a = catmull_rom(pts, max(0.0, t - eps))
    p_b = catmull_rom(pts, min(1.0, t + eps))
    tan = (p_b - p_a).normalized()
    if abs(tan.dot(hint_up)) > 0.94:
        hint_up = Vector((1.0, 0.0, 0.0))
    right = tan.cross(hint_up).normalized()
    up = right.cross(tan).normalized()
    return p, tan, right, up


def make_organic_loft_z(name, sections, mat, radial_segs=14, wrinkle_amp=0.0, wrinkle_freq=5.0, cap_bot=True, cap_top=True):
    bm = bmesh.new()
    rings = []
    n_sec = len(sections)
    for si, (z, cx, cy, rx, ry, shape_bias, crease) in enumerate(sections):
        t = si / float(max(1, n_sec - 1))
        ring = []
        for i in range(radial_segs):
            a = 2.0 * math.pi * i / radial_segs
            ca, sa = math.cos(a), math.sin(a)
            mod_r = 1.0
            if shape_bias != 0.0 and sa < 0:
                mod_r += shape_bias * (-sa)
            if wrinkle_amp > 0.0 and crease > 0.0:
                w = math.sin(a * 3.0 + t * wrinkle_freq * math.pi) * math.sin(t * math.pi)
                mod_r += wrinkle_amp * crease * w
            x = cx + ca * rx * mod_r
            y = cy + sa * ry * mod_r
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(radial_segs):
            ni = (i + 1) % radial_segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    if cap_bot:
        bm.faces.new(list(reversed(rings[0])))
    if cap_top:
        bm.faces.new(rings[-1])
    return make_mesh_obj(name, bm, mat)


def make_curved_limb(name, pts, radii, mat, radial_segs=12, steps=10, wrinkle_amp=0.0, squash_xy=(1.0, 1.0), cap=True):
    bm = bmesh.new()
    rings = []
    n_r = len(radii) - 1
    for s in range(steps + 1):
        t = s / float(steps)
        pos, tan, right, up = curve_frame(pts, t)
        ri = t * n_r
        i0 = min(int(ri), n_r - 1)
        f = ri - i0
        r_base = radii[i0] * (1.0 - f) + radii[i0 + 1] * f
        ring = []
        for i in range(radial_segs):
            a = 2.0 * math.pi * i / radial_segs
            w = 0.0
            if wrinkle_amp > 0.0:
                w = math.sin(t * math.pi * 6.5 + a * 2.0) * wrinkle_amp * math.sin(t * math.pi)
            r = r_base + w
            pt = pos + right * (math.cos(a) * r * squash_xy[0]) + up * (math.sin(a) * r * squash_xy[1])
            ring.append(bm.verts.new(pt))
        rings.append(ring)

    for k in range(steps):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(radial_segs):
            ni = (i + 1) % radial_segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    if cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    return make_mesh_obj(name, bm, mat)


def make_curved_shell_on_limb(name, pts, radii, t0, t1, offset_r, thick, ang0_deg, ang1_deg, mat, t_steps=4, a_steps=4):
    bm = bmesh.new()
    n_r = len(radii) - 1
    inner_grid, outer_grid = [], []
    for ti in range(t_steps + 1):
        t = t0 + (t1 - t0) * (ti / float(t_steps))
        pos, tan, right, up = curve_frame(pts, t)
        ri = t * n_r
        i0 = min(int(ri), n_r - 1)
        f = ri - i0
        r_base = (radii[i0] * (1.0 - f) + radii[i0 + 1] * f) + offset_r
        row_in, row_out = [], []
        for ai in range(a_steps + 1):
            a = math.radians(ang0_deg + (ang1_deg - ang0_deg) * (ai / float(a_steps)))
            dir_v = right * math.cos(a) + up * math.sin(a)
            row_in.append(bm.verts.new(pos + dir_v * r_base))
            row_out.append(bm.verts.new(pos + dir_v * (r_base + thick)))
        inner_grid.append(row_in)
        outer_grid.append(row_out)

    for ti in range(t_steps):
        for ai in range(a_steps):
            bm.faces.new((outer_grid[ti][ai], outer_grid[ti][ai + 1], outer_grid[ti + 1][ai + 1], outer_grid[ti + 1][ai]))
            bm.faces.new((inner_grid[ti][ai + 1], inner_grid[ti][ai], inner_grid[ti + 1][ai], inner_grid[ti + 1][ai + 1]))
    for ti in range(t_steps):
        bm.faces.new((inner_grid[ti][0], outer_grid[ti][0], outer_grid[ti + 1][0], inner_grid[ti + 1][0]))
        bm.faces.new((outer_grid[ti][-1], inner_grid[ti][-1], inner_grid[ti + 1][-1], outer_grid[ti + 1][-1]))
    for ai in range(a_steps):
        bm.faces.new((inner_grid[0][ai], inner_grid[0][ai + 1], outer_grid[0][ai + 1], outer_grid[0][ai]))
        bm.faces.new((outer_grid[-1][ai], outer_grid[-1][ai + 1], inner_grid[-1][ai + 1], inner_grid[-1][ai]))
    return make_mesh_obj(name, bm, mat)


def make_smooth_tube(name, pts, radius, mat, segs=6, steps_per_seg=2, closed=False):
    """Tubo leve em bmesh puro (controle exato de triangulos, sem explosao de NURBS!)."""
    vec_pts = [Vector(p) for p in pts]
    if closed and (vec_pts[-1] - vec_pts[0]).length > 1e-4:
        vec_pts.append(vec_pts[0].copy())
    sampled = []
    if len(vec_pts) >= 3 and steps_per_seg > 1:
        total = (len(vec_pts) - 1) * steps_per_seg
        for k in range(total + 1):
            sampled.append(catmull_rom(vec_pts, k / float(total)))
    else:
        sampled = vec_pts

    bm = bmesh.new()
    rings = []
    n_s = len(sampled)
    for i, p in enumerate(sampled):
        if i == 0:
            tan = (sampled[1] - sampled[0]).normalized()
        elif i == n_s - 1:
            tan = (sampled[-1] - sampled[-2]).normalized()
        else:
            tan = (sampled[i + 1] - sampled[i - 1]).normalized()
        hint = Vector((0, 0, 1)) if abs(tan.z) < 0.9 else Vector((1, 0, 0))
        u = tan.cross(hint).normalized()
        v = tan.cross(u).normalized()
        ring = []
        for j in range(segs):
            a = 2.0 * math.pi * j / segs
            ring.append(bm.verts.new(p + (u * math.cos(a) + v * math.sin(a)) * radius))
        rings.append(ring)

    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for j in range(segs):
            nj = (j + 1) % segs
            bm.faces.new((r0[j], r0[nj], r1[nj], r1[j]))
    if not closed:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    return make_mesh_obj(name, bm, mat)


def make_ring_collar(name, center, axis_vec, r_out, r_in, length, segs, mat):
    bm = bmesh.new()
    axis = Vector(axis_vec).normalized()
    hint = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
    u = axis.cross(hint).normalized()
    v = axis.cross(u).normalized()
    c = Vector(center)
    h = length * 0.5
    oa, ob, ia, ib = [], [], [], []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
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
    return make_mesh_obj(name, bm, mat)


def make_contoured_pad(name, center, size_xyz, rot_xyz, mat, curve_y=0.014, bevel=0.004):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=1, use_grid_fill=True)
    sx, sy, sz = size_xyz
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        taper = 1.0 - 0.24 * (z * z * 4.0) - 0.16 * (x * x * 4.0)
        v.co.x = x * sx * max(0.62, taper)
        v.co.y = y * sy - curve_y * (x * x * 4.0 + z * z * 2.2)
        v.co.z = z * sz
    obj = make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=1)
    obj.location = Vector(center)
    obj.rotation_euler = rot_xyz
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


# ============================================================================
# CONSTRUCAO DO CORREDOR CYBERPUNK (Z=0..1.80, +Y frente, +X direita)
# ============================================================================
def build_runner_parts():
    # Base neutra clara com textura denim CC0 para a jaqueta/capuz receberem a cor viva do jogador em Three.js
    m_jacket = build_pbr_mat(
        'TechJacketFabric',
        base_color=(0.76, 0.78, 0.84, 1.0),
        edge_color=(0.98, 0.98, 1.00, 1.0),
        metallic=0.06,
        roughness=0.68,
        edge_strength=0.45,
        bump_strength=0.52,
        cc0_set='denim_fabric_06',
        cc0_scale=5.5,
    )
    m_pants = build_pbr_mat(
        'UtilityPantsFabric',
        base_color=(0.14, 0.15, 0.20, 1.0),
        edge_color=(0.36, 0.40, 0.50, 1.0),
        metallic=0.06,
        roughness=0.74,
        edge_strength=0.42,
        bump_strength=0.48,
        cc0_set='denim_fabric_06',
        cc0_scale=6.2,
    )
    m_leather = build_pbr_mat(
        'CyberLeather',
        base_color=(0.08, 0.085, 0.11, 1.0),
        edge_color=(0.32, 0.35, 0.44, 1.0),
        metallic=0.16,
        roughness=0.40,
        edge_strength=0.48,
        bump_strength=0.52,
        cc0_set='fabric_leather_02',
        cc0_scale=8.5,
    )
    m_armor = build_pbr_mat(
        'CyberArmorPlate',
        base_color=(0.28, 0.31, 0.39, 1.0),
        edge_color=(0.78, 0.82, 0.92, 1.0),
        metallic=0.86,
        roughness=0.26,
        edge_strength=0.58,
        bump_strength=0.30,
        cc0_set='metal_plate_02',
        cc0_scale=4.5,
    )
    m_metal_dark = build_pbr_mat(
        'CyberMetalTrim',
        base_color=(0.15, 0.16, 0.22, 1.0),
        edge_color=(0.66, 0.70, 0.80, 1.0),
        metallic=0.90,
        roughness=0.22,
        edge_strength=0.50,
        bump_strength=0.22,
        cc0_set='metal_plate',
        cc0_scale=5.5,
    )
    m_rubber = build_pbr_mat(
        'BootRubber',
        base_color=(0.055, 0.058, 0.075, 1.0),
        edge_color=(0.20, 0.22, 0.28, 1.0),
        metallic=0.05,
        roughness=0.70,
        edge_strength=0.28,
        bump_strength=0.40,
        cc0_set='fabric_leather_02',
        cc0_scale=12.0,
    )
    m_neon = build_neon_placeholder_mat()

    head_pbr, head_jacket, head_neon = [], [], []
    upper_pbr, upper_jacket, upper_neon = [], [], []
    leg_l_pbr, leg_l_neon = [], []
    leg_r_pbr, leg_r_neon = [], []

    # ------------------------------------------------------------------------
    # 1. CABECA, CAPUZ TECNICO CAIDO, MASCARA E VISOR PANORAMICO (Z=1.45..1.80)
    # ------------------------------------------------------------------------
    # Capuz esportivo ajustado com caimento natural atras e sombra na frente (topo em Z = 1.800)
    hood_sections = [
        (1.455, 0.0, -0.012, 0.095, 0.098,  0.04, 0.9),  # base do capuz drapeada no pescoco
        (1.505, 0.0, -0.008, 0.104, 0.110,  0.06, 1.0),
        (1.565, 0.0, -0.006, 0.110, 0.118,  0.08, 0.9),
        (1.630, 0.0, -0.008, 0.112, 0.122,  0.10, 0.8),
        (1.700, 0.0, -0.016, 0.104, 0.116,  0.12, 0.6),
        (1.758, 0.0, -0.024, 0.076, 0.088,  0.06, 0.4),
        (1.792, 0.0, -0.028, 0.036, 0.044,  0.00, 0.1),
        (1.800, 0.0, -0.028, 0.008, 0.010,  0.00, 0.0),
    ]
    head_jacket.append(make_organic_loft_z('HoodShell', hood_sections, m_jacket, radial_segs=16, wrinkle_amp=0.028, wrinkle_freq=4.5))

    # Dobra frontal do capuz (pala projetada sobre o visor, criando visual streetwear agressivo)
    hood_lip_pts = []
    for i in range(11):
        a = math.radians(-105 + i * (210 / 10.0))
        x = math.sin(a) * 0.106
        z = 1.620 + math.cos(a) * 0.138
        y = 0.068 + math.cos(a) * 0.052
        hood_lip_pts.append((x, y, z))
    head_jacket.append(make_smooth_tube('HoodFrontLip', hood_lip_pts, 0.016, m_jacket, segs=7, steps_per_seg=1))

    # Mascara respiradora cyberpunk angular (encaixada dentro do capuz, Z = 1.48 .. 1.59)
    mask_sections = [
        (1.482, 0.0, 0.042, 0.052, 0.054, 0.0, 0.0),
        (1.522, 0.0, 0.066, 0.068, 0.060, 0.0, 0.0),
        (1.565, 0.0, 0.070, 0.078, 0.056, 0.0, 0.0),
        (1.590, 0.0, 0.062, 0.074, 0.046, 0.0, 0.0),
    ]
    head_pbr.append(make_organic_loft_z('CyberMask', mask_sections, m_leather, radial_segs=12))
    head_pbr.append(make_contoured_pad('MaskChinGuard', (0.0, 0.118, 1.535), (0.066, 0.026, 0.058), (0.18, 0.0, 0.0), m_metal_dark, curve_y=0.012, bevel=0.003))
    for sx in (-1, 1):
        head_pbr.append(make_ring_collar(f'MaskVent_{sx}', (sx * 0.052, 0.098, 1.538), (sx * 0.65, 0.75, -0.1), 0.017, 0.009, 0.012, 10, m_armor))
        head_pbr.append(make_ring_collar(f'EarPod_{sx}', (sx * 0.106, 0.002, 1.608), (sx, 0, 0), 0.030, 0.012, 0.020, 10, m_armor))
        head_neon.append(make_ring_collar(f'EarPodLED_{sx}', (sx * 0.115, 0.002, 1.608), (sx, 0, 0), 0.022, 0.016, 0.006, 10, m_neon))

    # VISOR PANORAMICO NEON EMISSIVO AMPLIADO (olhos em Z = 1.615, super legivel a 20m+)
    visor_pts = []
    for i in range(9):
        a = math.radians(-82 + i * (164 / 8.0))
        x = math.sin(a) * 0.102
        y = 0.032 + math.cos(a) * 0.094
        z = 1.615 - 0.006 * math.cos(a * 1.5)
        visor_pts.append((x, y, z))
    head_pbr.append(make_smooth_tube('VisorBrowRim', [(p[0], p[1] - 0.003, p[2] + 0.030) for p in visor_pts], 0.011, m_metal_dark, segs=6, steps_per_seg=1))
    head_pbr.append(make_smooth_tube('VisorLowerRim', [(p[0], p[1] - 0.003, p[2] - 0.026) for p in visor_pts], 0.009, m_metal_dark, segs=6, steps_per_seg=1))
    head_neon.append(make_smooth_tube('VisorNeonCore', [(p[0], p[1] + 0.006, p[2]) for p in visor_pts], 0.029, m_neon, segs=8, steps_per_seg=1))

    # Crista neon grossa do capuz (visivel de cima e de tras a 20m+)
    crest_pts = [(0.0, 0.068, 1.744), (0.0, 0.012, 1.792), (0.0, -0.058, 1.784), (0.0, -0.115, 1.716), (0.0, -0.125, 1.600)]
    head_neon.append(make_smooth_tube('HoodCrestNeon', crest_pts, 0.012, m_neon, segs=6, steps_per_seg=2))

    # ------------------------------------------------------------------------
    # 2. TORSO, JAQUETA TECNICA ATLETICA (V-TAPER), OMBREIRAS E MOCHILA CINETICA
    # ------------------------------------------------------------------------
    # Jaqueta tecnica atletica (V-taper, cintura marcada, barra levemente aberta sobre o quadril)
    torso_sections = [
        (0.905, 0.0, -0.006, 0.178, 0.126,  0.04, 1.0),  # barra baixa da jaqueta abrindo sobre o quadril
        (0.955, 0.0, -0.005, 0.160, 0.112,  0.03, 0.9),
        (1.005, 0.0, -0.004, 0.146, 0.102,  0.01, 0.9),  # cintura atletica marcada
        (1.095, 0.0,  0.000, 0.162, 0.114,  0.00, 0.8),
        (1.200, 0.0,  0.006, 0.188, 0.124, -0.03, 0.7),  # peitoral
        (1.310, 0.0,  0.008, 0.208, 0.128, -0.05, 0.6),  # torso largo V-taper
        (1.400, 0.0,  0.000, 0.214, 0.114, -0.04, 0.5),  # linha dos ombros
        (1.452, 0.0, -0.005, 0.126, 0.098,  0.00, 0.7),  # trapezio
        (1.502, 0.0, -0.004, 0.108, 0.096,  0.00, 0.5),  # gola alta tecnica
    ]
    upper_jacket.append(make_organic_loft_z('TechJacketTorso', torso_sections, m_jacket, radial_segs=18, wrinkle_amp=0.034, wrinkle_freq=5.5))
    # Quadril interno arredondado (sem borda reta aparecendo entre as coxas)
    pelvis_sections = [
        (0.845, 0.0, -0.006, 0.075, 0.068, 0.0, 0.0),
        (0.885, 0.0, -0.006, 0.135, 0.098, 0.0, 0.0),
        (0.935, 0.0, -0.006, 0.155, 0.108, 0.0, 0.0),
    ]
    upper_pbr.append(make_organic_loft_z('PelvisUnder', pelvis_sections, m_pants, radial_segs=14))

    # Gola alta dobrada + faixa neon no colarinho + cordoes do capuz no peito
    collar_pts = [(math.sin(2 * math.pi * i / 14.0) * 0.114, -0.004 + math.cos(2 * math.pi * i / 14.0) * 0.104, 1.494 + 0.010 * math.cos(2 * math.pi * i / 14.0)) for i in range(14)]
    upper_pbr.append(make_smooth_tube('TechCollarRim', collar_pts, 0.014, m_leather, segs=6, steps_per_seg=1, closed=True))
    upper_neon.append(make_smooth_tube('TechCollarLED', [(p[0] * 1.06, p[1] * 1.06, p[2] + 0.008) for p in collar_pts], 0.010, m_neon, segs=6, steps_per_seg=1, closed=True))
    for sx in (-1, 1):
        cord_pts = [
            (sx * 0.036, 0.108, 1.472),
            (sx * 0.044, 0.138, 1.405),
            (sx * 0.040, 0.146, 1.340),
        ]
        upper_pbr.append(make_smooth_tube(f'HoodCord_{sx}', cord_pts, 0.005, m_metal_dark, segs=5, steps_per_seg=1))

    # Colete peitoral metalico bem definido rente ao peito + ziper central fino
    upper_pbr.append(make_contoured_pad('ChestRigPlate', (0.0, 0.140, 1.292), (0.228, 0.026, 0.162), (0.06, 0.0, 0.0), m_armor, curve_y=0.024, bevel=0.004))
    upper_pbr.append(make_smooth_tube('JacketZipper', [(0.0, 0.134, 1.215), (0.0, 0.116, 1.060), (0.0, 0.126, 0.915)], 0.009, m_metal_dark, segs=6, steps_per_seg=1))

    # Faixa neon grossa no peito (chevron duplo + nucleo central) para leitura forte a 20m+
    upper_neon.append(make_contoured_pad('ChestNeonCore', (0.0, 0.152, 1.298), (0.145, 0.018, 0.088), (0.06, 0.0, 0.0), m_neon, curve_y=0.016, bevel=0.003))
    for sx in (-1, 1):
        chest_led = [
            (sx * 0.018, 0.156, 1.345),
            (sx * 0.098, 0.146, 1.300),
            (sx * 0.175, 0.112, 1.250),
        ]
        upper_neon.append(make_smooth_tube(f'ChestNeonChevron_{sx}', chest_led, 0.015, m_neon, segs=6, steps_per_seg=2))
        chest_led_low = [
            (sx * 0.020, 0.142, 1.190),
            (sx * 0.095, 0.130, 1.155),
            (sx * 0.155, 0.098, 1.125),
        ]
        upper_neon.append(make_smooth_tube(f'ChestNeonLower_{sx}', chest_led_low, 0.011, m_neon, segs=6, steps_per_seg=2))
        strap_pts = [
            (sx * 0.102, 0.124, 1.355),
            (sx * 0.118, 0.062, 1.436),
            (sx * 0.114, -0.055, 1.430),
            (sx * 0.092, -0.122, 1.355),
        ]
        upper_pbr.append(make_smooth_tube(f'RigShoulderStrap_{sx}', strap_pts, 0.014, m_leather, segs=6, steps_per_seg=1))

    # Cinto utilitario ajustado na cintura (Z = 0.955) + fivela + bolsos laterais rentes
    belt_pts = [(math.sin(2 * math.pi * i / 12.0) * 0.162, -0.004 + math.cos(2 * math.pi * i / 12.0) * 0.112, 0.960) for i in range(12)]
    upper_pbr.append(make_smooth_tube('UtilityBelt', belt_pts, 0.018, m_leather, segs=6, steps_per_seg=1, closed=True))
    upper_pbr.append(make_contoured_pad('BeltBuckle', (0.0, 0.120, 0.960), (0.064, 0.020, 0.042), (0, 0, 0), m_metal_dark, curve_y=0.005, bevel=0.003))
    for sx in (-1, 1):
        upper_pbr.append(make_contoured_pad(f'HipPouch_{sx}', (sx * 0.165, 0.008, 0.948), (0.036, 0.082, 0.082), (0, 0, sx * 0.15), m_leather, curve_y=0.008, bevel=0.003))

    # Ombreiras ergonomicas suaves abracando os deltoides (sem pontas saltadas) + faixas neon
    for sx in (-1, 1):
        upper_pbr.append(make_contoured_pad(
            f'ShoulderPauldron_{sx}',
            (sx * 0.218, -0.004, 1.368),
            (0.072, 0.146, 0.112),
            (0.0, sx * 0.52, 0.0),
            m_armor,
            curve_y=0.022,
            bevel=0.004,
        ))
        sh_led = [
            (sx * 0.188,  0.070, 1.406),
            (sx * 0.252,  0.010, 1.388),
            (sx * 0.254, -0.052, 1.362),
            (sx * 0.194, -0.086, 1.346),
        ]
        upper_neon.append(make_smooth_tube(f'ShoulderNeonStrip_{sx}', sh_led, 0.016, m_neon, segs=6, steps_per_seg=2))

    # Mochila cinetica / capacitor dorsal com painel neon grande (leitura forte por tras a 20m+!)
    upper_pbr.append(make_contoured_pad('BackKineticPack', (0.0, -0.140, 1.245), (0.190, 0.068, 0.305), (-0.08, 0.0, 0.0), m_armor, curve_y=-0.018, bevel=0.005))
    upper_pbr.append(make_contoured_pad('BackPackCore', (0.0, -0.172, 1.245), (0.105, 0.032, 0.245), (-0.08, 0.0, 0.0), m_metal_dark, curve_y=-0.010, bevel=0.003))
    upper_neon.append(make_contoured_pad('BackNeonPanel', (0.0, -0.184, 1.250), (0.118, 0.018, 0.220), (-0.08, 0.0, 0.0), m_neon, curve_y=-0.008, bevel=0.003))
    for sx in (-1, 1):
        spine_led = [
            (sx * 0.064, -0.184, 1.375),
            (sx * 0.072, -0.190, 1.245),
            (sx * 0.058, -0.176, 1.115),
        ]
        upper_neon.append(make_smooth_tube(f'BackSpineNeon_{sx}', spine_led, 0.015, m_neon, segs=6, steps_per_seg=2))

    # ------------------------------------------------------------------------
    # 3. BRACOS, MANGAS COM DOBRAS, PLACAS DE ANTEBRACO E LUVAS (ESTILO ARMEIRO)
    # ------------------------------------------------------------------------
    for sx, side in ((-1, 'L'), (1, 'R')):
        arm_pts = [
            Vector((sx * 0.205, -0.005, 1.365)),  # ombro
            Vector((sx * 0.258, -0.022, 1.230)),  # biceps
            Vector((sx * 0.275, -0.025, 1.115)),  # cotovelo
            Vector((sx * 0.246,  0.072, 1.062)),  # antebraco
            Vector((sx * 0.206,  0.165, 1.036)),  # punho
        ]
        arm_radii = [0.062, 0.054, 0.048, 0.043, 0.033]
        upper_jacket.append(make_curved_limb(f'{side}_TechSleeve', arm_pts, arm_radii, m_jacket, radial_segs=12, steps=10, wrinkle_amp=0.006))

        # Placa cibernetica curva no antebraco + 2 tubos neon grossos (estilo build_rifle.py!)
        upper_pbr.append(make_curved_shell_on_limb(
            f'{side}_ForearmArmor', arm_pts, arm_radii, 0.56, 0.94, 0.003, 0.009, -52, 52, m_armor, t_steps=4, a_steps=4
        ))
        for ang_off, tname in ((-24, 'A'), (24, 'B')):
            t_pts = []
            for k in range(5):
                tk = 0.58 + 0.34 * (k / 4.0)
                pos, tan, right, up = curve_frame(arm_pts, tk)
                r_here = 0.043 * (1.0 - (tk - 0.58) / 0.34) + 0.035 * ((tk - 0.58) / 0.34) + 0.013
                a_rad = math.radians(ang_off)
                pt = pos + (right * math.cos(a_rad) + up * math.sin(a_rad)) * r_here
                t_pts.append((pt.x, pt.y, pt.z))
            upper_neon.append(make_smooth_tube(f'{side}_ForearmLED_{tname}', t_pts, 0.0085, m_neon, segs=6, steps_per_seg=1))

        # Colar metalico do punho + anel neon
        w_pos, w_tan, _, _ = curve_frame(arm_pts, 0.98)
        upper_pbr.append(make_ring_collar(f'{side}_WristCollar', w_pos, w_tan, 0.040, 0.030, 0.026, 12, m_metal_dark))
        upper_neon.append(make_ring_collar(f'{side}_WristLEDRing', w_pos + w_tan * 0.002, w_tan, 0.045, 0.035, 0.012, 12, m_neon))

        # Luva de couro fechada em punho atletico / combate (sem mao espalmada)
        palm_a = w_pos + w_tan * 0.016
        palm_b = w_pos + w_tan * 0.076
        upper_pbr.append(make_curved_limb(f'{side}_GlovePalm', [palm_a, (palm_a + palm_b) * 0.5, palm_b], [0.033, 0.037, 0.031], m_leather, radial_segs=8, steps=3, squash_xy=(0.76, 1.12)))
        knuckle_c = (palm_a + palm_b) * 0.5 + Vector((sx * 0.018, 0.005, 0.010))
        upper_pbr.append(make_contoured_pad(f'{side}_GloveArmor', knuckle_c, (0.020, 0.046, 0.034), (0, 0, sx * 0.25), m_armor, curve_y=0.004, bevel=0.002))
        # Dedos dobrados em punho pronto para corrida/combate
        for fi, dz in enumerate((-0.018, -0.006, 0.006, 0.018)):
            f_base = palm_b + Vector((-sx * 0.004, 0.0, dz))
            f_mid = f_base + w_tan * 0.024 + Vector((-sx * 0.020, 0.004, -0.004))
            f_tip = f_mid + Vector((-sx * 0.018, -0.016, -0.006))
            upper_pbr.append(make_curved_limb(f'{side}_Finger_{fi}', [f_base, f_mid, f_tip], [0.0085, 0.0075, 0.0062], m_leather, radial_segs=5, steps=2))
        th_base = palm_a + w_tan * 0.028 + Vector((-sx * 0.014, 0.006, 0.018))
        th_mid = th_base + Vector((-sx * 0.022, 0.020, 0.006))
        th_tip = th_mid + Vector((-sx * 0.008, 0.014, -0.014))
        upper_pbr.append(make_curved_limb(f'{side}_Thumb', [th_base, th_mid, th_tip], [0.0095, 0.008, 0.0068], m_leather, radial_segs=5, steps=2))

    # ------------------------------------------------------------------------
    # 4. PERNAS (CALCA UTILITARIA, JOELHEIRAS, FAIXA NEON RENTE, BOTAS LED)
    # ------------------------------------------------------------------------
    for sx, side, pbr_list, neon_list in (
        (-1, 'L', leg_l_pbr, leg_l_neon),
        (1, 'R', leg_r_pbr, leg_r_neon),
    ):
        foot_y = 0.022 if sx < 0 else -0.018
        knee_y = 0.036 if sx < 0 else 0.012
        leg_pts = [
            Vector((sx * 0.102, -0.005, 0.945)),  # quadril (entra dentro da barra da jaqueta!)
            Vector((sx * 0.112,  0.010, 0.725)),  # coxa
            Vector((sx * 0.115,  knee_y, 0.525)), # joelho
            Vector((sx * 0.118,  foot_y - 0.015, 0.310)),  # panturrilha
            Vector((sx * 0.118,  foot_y - 0.010, 0.155)),  # tornozelo
        ]
        leg_radii = [0.094, 0.083, 0.066, 0.062, 0.050]
        pbr_list.append(make_curved_limb(f'{side}_UtilityPant', leg_pts, leg_radii, m_pants, radial_segs=14, steps=12, wrinkle_amp=0.007, squash_xy=(0.94, 1.06)))

        # Bolso cargo rente a coxa externa
        pbr_list.append(make_contoured_pad(
            f'{side}_CargoPocket',
            (sx * 0.184, 0.008, 0.725),
            (0.030, 0.112, 0.145),
            (0.0, sx * 0.08, 0.0),
            m_jacket,
            curve_y=0.008,
            bevel=0.003,
        ))
        # Joelheira articulada curva
        pbr_list.append(make_contoured_pad(
            f'{side}_KneePad',
            (sx * 0.116, knee_y + 0.062, 0.525),
            (0.090, 0.032, 0.110),
            (0.08, 0.0, 0.0),
            m_armor,
            curve_y=0.018,
            bevel=0.004,
        ))
        # Faixa neon lateral larga acompanhando o contorno externo da calca (legivel a 20m+)
        leg_led_pts = [
            (sx * 0.194, 0.006, 0.840),
            (sx * 0.200, 0.010, 0.725),
            (sx * 0.180, knee_y + 0.008, 0.525),
            (sx * 0.178, foot_y - 0.012, 0.315),
            (sx * 0.168, foot_y - 0.008, 0.210),
        ]
        neon_list.append(make_smooth_tube(f'{side}_LegSideNeon', leg_led_pts, 0.013, m_neon, segs=6, steps_per_seg=2))
        # Arco neon frontal na joelheira (leitura frontal das pernas a distancia)
        knee_led_pts = [
            (sx * 0.076, knee_y + 0.068, 0.548),
            (sx * 0.116, knee_y + 0.080, 0.554),
            (sx * 0.156, knee_y + 0.066, 0.548),
        ]
        neon_list.append(make_smooth_tube(f'{side}_KneeNeon', knee_led_pts, 0.010, m_neon, segs=6, steps_per_seg=1))

        # Bota futurista robusta (Z = 0.00 .. 0.225)
        boot_shaft_sections = [
            (0.062, sx * 0.118, foot_y + 0.018, 0.060, 0.110, 0.0, 0.0),
            (0.115, sx * 0.118, foot_y + 0.002, 0.058, 0.082, 0.0, 0.0),
            (0.175, sx * 0.118, foot_y - 0.008, 0.056, 0.066, 0.0, 0.0),
            (0.225, sx * 0.118, foot_y - 0.008, 0.060, 0.066, 0.0, 0.0),
        ]
        pbr_list.append(make_organic_loft_z(f'{side}_BootUpper', boot_shaft_sections, m_leather, radial_segs=12))
        boot_foot_sections = [
            (0.042, sx * 0.118, foot_y + 0.036, 0.066, 0.142, 0.0, 0.0),
            (0.075, sx * 0.118, foot_y + 0.034, 0.064, 0.136, 0.0, 0.0),
            (0.105, sx * 0.118, foot_y + 0.022, 0.054, 0.112, 0.0, 0.0),
        ]
        pbr_list.append(make_organic_loft_z(f'{side}_BootFoot', boot_foot_sections, m_leather, radial_segs=12))
        pbr_list.append(make_ring_collar(f'{side}_BootStrap', (sx * 0.118, foot_y - 0.004, 0.182), (0, 0, 1), 0.063, 0.053, 0.024, 12, m_metal_dark))

        # Sola de borracha tratorada (Z = 0.000 .. 0.024)
        sole_sections = [
            (0.000, sx * 0.118, foot_y + 0.036, 0.068, 0.146, 0.0, 0.0),
            (0.024, sx * 0.118, foot_y + 0.036, 0.070, 0.148, 0.0, 0.0),
        ]
        pbr_list.append(make_organic_loft_z(f'{side}_BootRubberSole', sole_sections, m_rubber, radial_segs=12))

        # SOLA DE LED EMISSIVA ENCAIXADA NA ENTRESSOLA DA BOTA (Z = 0.024 .. 0.044)
        led_sole_pts = [
            (
                sx * 0.118 + math.sin(2 * math.pi * i / 12.0) * 0.066,
                foot_y + 0.036 + math.cos(2 * math.pi * i / 12.0) * 0.143,
                0.033,
            )
            for i in range(12)
        ]
        neon_list.append(make_smooth_tube(f'{side}_BootSoleLED', led_sole_pts, 0.015, m_neon, segs=6, steps_per_seg=1, closed=True))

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


def configure_cycles_bake(samples=10, margin=6):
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


def bake_shared_atlas(pbr_parts, col_size=2048, map_size=1024):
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
    bpy.ops.uv.smart_project(angle_limit=math.radians(56.0), island_margin=0.008, area_weight=0.7)
    bpy.ops.object.mode_set(mode='OBJECT')

    img_col = bpy.data.images.new('RunnerBaseColor', width=col_size, height=col_size, alpha=False)
    print(f'Assando RunnerBaseColor {col_size}x{col_size}...')
    bake_socket_to_image(combined, img_col, 'Base Color', color_space='sRGB', samples=10)
    img_col.pack()

    img_nrm = bpy.data.images.new('RunnerNormal', width=map_size, height=map_size, alpha=False)
    img_nrm.colorspace_settings.name = 'Non-Color'
    print(f'Assando RunnerNormal {map_size}x{map_size}...')
    configure_cycles_bake(samples=10)
    bpy.context.scene.render.bake.normal_space = 'TANGENT'
    n_nodes = attach_bake_target(combined, img_nrm)
    bpy.ops.object.bake(type='NORMAL')
    detach_bake_target(n_nodes)
    img_nrm.pack()

    img_ao = bpy.data.images.new('RunnerTmpAO', width=map_size, height=map_size, alpha=False)
    img_ao.colorspace_settings.name = 'Non-Color'
    print(f'Assando RunnerAO {map_size}x{map_size}...')
    configure_cycles_bake(samples=12)
    ao_nodes = attach_bake_target(combined, img_ao)
    bpy.ops.object.bake(type='AO')
    detach_bake_target(ao_nodes)

    img_r = bpy.data.images.new('RunnerTmpRough', width=map_size, height=map_size, alpha=False)
    img_m = bpy.data.images.new('RunnerTmpMetal', width=map_size, height=map_size, alpha=False)
    print(f'Assando RunnerRough/Metal {map_size}x{map_size}...')
    bake_socket_to_image(combined, img_r, 'Roughness', color_space='Non-Color', samples=8)
    bake_socket_to_image(combined, img_m, 'Metallic', color_space='Non-Color', samples=8)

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
    orm[:, :, 0] = np.clip(aao[:, :, 0], 0.24, 1.0)
    orm[:, :, 1] = np.clip(ar[:, :, 0], 0.14, 0.94)
    orm[:, :, 2] = np.clip(am[:, :, 0], 0.0, 1.0)

    img_orm = bpy.data.images.new('RunnerORM', width=map_size, height=map_size, alpha=False)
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
    nrm_node.inputs['Strength'].default_value = 0.85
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
        dvert_lay = bm.verts.layers.deform.active
        to_del = [v for v in bm.verts if vg_idx not in v[dvert_lay] or v[dvert_lay][vg_idx] < 0.5]
        if to_del:
            bmesh.ops.delete(bm, geom=to_del, context='VERTS')
        bm.to_mesh(dup.data)
        bm.free()
        dup.vertex_groups.clear()
        set_smooth_polys(dup)
        split_result[pname] = dup

    bpy.data.objects.remove(combined, do_unlink=True)
    return split_result


def make_outline_shell(src_obj, name, mat_outline, inflate=0.015, decimate_ratio=0.22):
    dup = src_obj.copy()
    dup.data = src_obj.data.copy()
    dup.name = name
    bpy.context.collection.objects.link(dup)
    dup.data.materials.clear()
    dup.data.materials.append(mat_outline)

    if decimate_ratio < 0.99:
        dec = dup.modifiers.new(name='Decimate', type='DECIMATE')
        dec.ratio = decimate_ratio
        apply_mod(dup, dec)

    while len(dup.data.uv_layers) > 0:
        dup.data.uv_layers.remove(dup.data.uv_layers[0])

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


def render_preview(out_path):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 20
    scene.render.resolution_x = 760
    scene.render.resolution_y = 880
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = out_path

    world = bpy.data.worlds.new('PreviewWorld')
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (0.04, 0.035, 0.065, 1.0)
    bg.inputs['Strength'].default_value = 0.8
    scene.world = world

    def add_light(name, loc, energy, color, size=1.2):
        ld = bpy.data.lights.new(name, type='AREA')
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        direction = Vector((0.0, 0.0, 0.95)) - Vector(loc)
        lo.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(lo)

    add_light('Key', (1.4, 2.2, 2.2), 180, (0.92, 0.94, 1.0), 1.4)
    add_light('RimPink', (-1.8, -1.6, 1.8), 160, (1.0, 0.18, 0.84), 1.0)
    add_light('FillCyan', (1.6, -1.2, 1.0), 80, (0.14, 0.92, 1.0), 1.2)

    cam_d = bpy.data.cameras.new('PreviewCam')
    cam_d.lens = 50
    cam_o = bpy.data.objects.new('PreviewCam', cam_d)
    cam_o.location = (0.92, 2.52, 1.05)
    cam_o.rotation_euler = (Vector((0.0, 0.0, 0.92)) - cam_o.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.collection.objects.link(cam_o)
    scene.camera = cam_o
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
        export_image_quality=85,
        export_meshopt_compression_enable=True,
        export_materials='EXPORT',
    )


def main():
    clear_scene()
    parts = build_runner_parts()
    mat_outline = build_outline_placeholder_mat()

    # Assa UM unico atlas PBR compartilhado por todas as partes (Base + Jaqueta)
    atlas_inputs = {}
    for k, (pbr_l, jack_l, _, _) in parts.items():
        atlas_inputs[k] = pbr_l
        if jack_l:
            atlas_inputs[f'{k}Jacket'] = jack_l
    pbr_baked = bake_shared_atlas(atlas_inputs, col_size=2048, map_size=1024)

    export_objs = []
    outline_objs = []
    tri_neon = 0
    tri_out = 0
    for pname in ('Head', 'Upper', 'LegL', 'LegR'):
        _, jack_l, neon_l, pivot = parts[pname]
        pbr_obj = pbr_baked[pname]
        jack_obj = pbr_baked.get(f'{pname}Jacket')
        neon_obj = join_list(neon_l, f'Runner{pname}Neon')
        while len(neon_obj.data.uv_layers) > 0:
            neon_obj.data.uv_layers.remove(neon_obj.data.uv_layers[0])

        # Casca de contorno envolve Base + Jaqueta (silhueta inteira!)
        if jack_obj is not None:
            tmp_a = pbr_obj.copy()
            tmp_a.data = pbr_obj.data.copy()
            tmp_b = jack_obj.copy()
            tmp_b.data = jack_obj.data.copy()
            bpy.context.collection.objects.link(tmp_a)
            bpy.context.collection.objects.link(tmp_b)
            tmp_union = join_list([tmp_a, tmp_b], f'TmpOut_{pname}')
            out_obj = make_outline_shell(tmp_union, f'Runner{pname}Outline', mat_outline, inflate=0.017, decimate_ratio=0.22)
            bpy.data.objects.remove(tmp_union, do_unlink=True)
        else:
            out_obj = make_outline_shell(pbr_obj, f'Runner{pname}Outline', mat_outline, inflate=0.017, decimate_ratio=0.22)

        recenter_to_pivot(pbr_obj, pivot)
        recenter_to_pivot(neon_obj, pivot)
        recenter_to_pivot(out_obj, pivot)
        export_objs.extend([pbr_obj, neon_obj, out_obj])
        if jack_obj is not None:
            recenter_to_pivot(jack_obj, pivot)
            export_objs.append(jack_obj)

        tri_neon += sum(len(p.vertices) - 2 for p in neon_obj.data.polygons)
        tri_out += sum(len(p.vertices) - 2 for p in out_obj.data.polygons)
        outline_objs.append(out_obj)

    tri_pbr = sum(len(p.vertices) - 2 for o in pbr_baked.values() for p in o.data.polygons)
    tri_all = tri_pbr + tri_neon + tri_out
    print(f'Corredor Cyberpunk v4: {tri_all} triangulos totais ({tri_pbr} PBR + {tri_neon} neon + {tri_out} contorno)')

    all_z = [o.location.z + v.co.z for o in pbr_baked.values() for v in o.data.vertices]
    all_x = [o.location.x + v.co.x for o in pbr_baked.values() for v in o.data.vertices]
    all_y = [o.location.y + v.co.y for o in pbr_baked.values() for v in o.data.vertices]
    print(f'Dimensoes: X=[{min(all_x):.3f}, {max(all_x):.3f}], Y=[{min(all_y):.3f}, {max(all_y):.3f}], Z=[{min(all_z):.3f}, {max(all_z):.3f}]')

    export_glb(export_objs, OUT_GLB)
    size_kb = os.path.getsize(OUT_GLB) / 1024.0
    print(f'GLB exportado em {OUT_GLB} ({size_kb:.1f} KB)')

    for o in outline_objs:
        o.hide_render = True
    preview_path = os.path.join(PREVIEW_DIR, 'preview-corredor-blender.png')
    render_preview(preview_path)
    print(f'Preview Blender salvo em {preview_path}')


if __name__ == '__main__':
    main()
