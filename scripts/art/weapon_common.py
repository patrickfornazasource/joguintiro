# Biblioteca compartilhada de modelagem PBR 2K (Poly Haven CC0) + Atlas Decalques 2048 +
# Braços/Mãos Cyberpunk Neon no padrão aprovado do Rifle Cinético v8 (Blender 5.3 headless).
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

ART_DIR = r'C:\Users\patri\OpenBot\Shared\luz-negra\amostras-arte\pecas-webp'
CC0_DIR = r'C:\Users\patri\OpenBot\Agents\agent-e5b751f6-b0d0-46d8-a269-78e8754193e1\cc0-textures'

ART_CACHE = {}
CC0_CACHE = {}


def clear_scene():
    ART_CACHE.clear()
    CC0_CACHE.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_smooth_polys(obj):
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
    bm = bmesh.new()
    verts = [bm.verts.new((x, -length_y / 2.0 + y_offset, z)) for (x, z) in pts_xz]
    face = bm.faces.new(verts)
    geom = bmesh.ops.extrude_face_region(bm, geom=[face])
    extruded_verts = [e for e in geom['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=extruded_verts, vec=Vector((0.0, length_y, 0.0)))
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=bevel_segs)


def make_loft_y(name, sections, mat, bevel=0.0016, bevel_segs=3):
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


def make_lathe_y(name, profile_ry, segs, loc_xyz, mat, cap_front=True, cap_back=True):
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
    if cap_back and profile_ry[0][0] > 1e-5:
        bm.faces.new(list(reversed(rings[0])))
    if cap_front and profile_ry[-1][0] > 1e-5:
        bm.faces.new(rings[-1])
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(loc_xyz))
    return make_mesh_obj(name, bm, mat, bevel=0.0)


def make_hollow_tube_y(name, r_out, r_in, y0, y1, segs, loc_xz, mat, ang_cut_deg=None, bevel=0.0012):
    """Tubo oco cilíndrico ao longo de Y; opcionalmente com recorte angular (janela de carregamento!)."""
    bm = bmesh.new()
    cx, cz = loc_xz
    if ang_cut_deg is None:
        outer_a, outer_b, inner_a, inner_b = [], [], [], []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            ca, sa = math.cos(a), math.sin(a)
            outer_a.append(bm.verts.new((cx + ca * r_out, y0, cz + sa * r_out)))
            outer_b.append(bm.verts.new((cx + ca * r_out, y1, cz + sa * r_out)))
            inner_a.append(bm.verts.new((cx + ca * r_in, y0, cz + sa * r_in)))
            inner_b.append(bm.verts.new((cx + ca * r_in, y1, cz + sa * r_in)))
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((outer_a[i], outer_a[ni], outer_b[ni], outer_b[i]))
            bm.faces.new((inner_b[i], inner_b[ni], inner_a[ni], inner_a[i]))
            bm.faces.new((outer_b[i], outer_b[ni], inner_b[ni], inner_b[i]))
            bm.faces.new((inner_a[i], inner_a[ni], outer_a[ni], outer_a[i]))
    else:
        a_start, a_end = math.radians(ang_cut_deg[0]), math.radians(ang_cut_deg[1])
        outer_a, outer_b, inner_a, inner_b = [], [], [], []
        for i in range(segs + 1):
            a = a_start + (a_end - a_start) * (i / float(segs))
            ca, sa = math.cos(a), math.sin(a)
            outer_a.append(bm.verts.new((cx + ca * r_out, y0, cz + sa * r_out)))
            outer_b.append(bm.verts.new((cx + ca * r_out, y1, cz + sa * r_out)))
            inner_a.append(bm.verts.new((cx + ca * r_in, y0, cz + sa * r_in)))
            inner_b.append(bm.verts.new((cx + ca * r_in, y1, cz + sa * r_in)))
        for i in range(segs):
            bm.faces.new((outer_a[i], outer_a[i + 1], outer_b[i + 1], outer_b[i]))
            bm.faces.new((inner_b[i], inner_b[i + 1], inner_a[i + 1], inner_a[i]))
            bm.faces.new((outer_b[i], outer_b[i + 1], inner_b[i + 1], inner_b[i]))
            bm.faces.new((inner_a[i], inner_a[i + 1], outer_a[i + 1], outer_a[i]))
        # Fecha as duas bordas longitudinais do recorte
        bm.faces.new((inner_a[0], outer_a[0], outer_b[0], inner_b[0]))
        bm.faces.new((outer_a[-1], inner_a[-1], inner_b[-1], outer_b[-1]))
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=2)


def make_fluted_barrel(name, length, base_r, flute_depth, flutes, loc_xyz, mat):
    bm = bmesh.new()
    segs = flutes * 4
    y_steps = [0.0, 0.015, 0.025, length - 0.025, length - 0.015, length]
    rings = []
    for yi, y in enumerate(y_steps):
        in_flute = 2 <= yi <= 3
        ring = []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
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


def make_tube_curve(name, pts, radius, mat, res=16, bev_res=4):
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
    head = make_cyl_axis(name, r_outer, r_outer * 0.88, depth, 16, loc_xyz, mat_steel, axis='X', bevel=0.0006)
    sx = loc_xyz[0] - depth * 0.45 if loc_xyz[0] < 0 else loc_xyz[0] + depth * 0.45
    socket = make_cyl_axis(name + '_hex', r_outer * 0.46, r_outer * 0.46, 0.0016, 6, (sx, loc_xyz[1], loc_xyz[2]), mat_bore, axis='X', bevel=0.0)
    return [head, socket]


def make_curved_connector(name, loc_xyz, mat_brass, mat_steel, axis='X', sign=None):
    out = []
    out.append(make_cyl_axis(name + '_base', 0.0076, 0.0076, 0.008, 20, loc_xyz, mat_steel, axis=axis, bevel=0.0007))
    if sign is None:
        sign = -1 if (axis == 'X' and loc_xyz[0] < 0) else 1
    if axis == 'X':
        off = (0.005 * sign, 0, 0)
    elif axis == 'Y':
        off = (0, 0.005 * sign, 0)
    else:
        off = (0, 0, 0.005 * sign)
    p2 = (loc_xyz[0] + off[0], loc_xyz[1] + off[1], loc_xyz[2] + off[2])
    out.append(make_cyl_axis(name + '_hex', 0.0068, 0.0068, 0.006, 6, p2, mat_brass, axis=axis, bevel=0.0005))
    p3 = (loc_xyz[0] + off[0] * 1.85, loc_xyz[1] + off[1] * 1.85, loc_xyz[2] + off[2] * 1.85)
    out.append(make_cyl_axis(name + '_boot', 0.0052, 0.0044, 0.008, 20, p3, mat_steel, axis=axis, bevel=0.0004))
    return out


# ============================================================================
# CARREGAMENTO DE TEXTURAS CC0 (POLY HAVEN 2K/1K) E MATERIAIS PBR
# ============================================================================
def load_art_image(filename):
    if filename not in ART_CACHE:
        path = os.path.join(ART_DIR, filename)
        img = bpy.data.images.load(path, check_existing=True)
        img.colorspace_settings.name = 'sRGB'
        ART_CACHE[filename] = img
    return ART_CACHE[filename]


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


def build_modern_pbr_material(
    name,
    base_color,
    edge_wear_color,
    metallic=0.88,
    roughness=0.34,
    edge_wear_strength=0.65,
    bump_kind='brushed_metal',
    bump_strength=0.32,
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
    else:
        micro_map.inputs['Scale'].default_value = (2.5, 0.8, 2.5)
        scale_val = 70.0
    nt.links.new(texcoord.outputs['Object'], micro_map.inputs['Vector'])

    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = scale_val
    noise.inputs['Detail'].default_value = 10.0
    noise.inputs['Roughness'].default_value = 0.68
    nt.links.new(micro_map.outputs['Vector'], noise.inputs['Vector'])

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

    col_var = nt.nodes.new('ShaderNodeMix')
    col_var.data_type = 'RGBA'
    col_var.inputs['A'].default_value = (base_color[0] * 0.80, base_color[1] * 0.80, base_color[2] * 0.82, 1.0)
    col_var.inputs['B'].default_value = (min(1.0, base_color[0] * 1.24), min(1.0, base_color[1] * 1.24), min(1.0, base_color[2] * 1.26), 1.0)
    nt.links.new(noise.outputs['Fac'], col_var.inputs['Factor'])
    col_sock = col_var.outputs['Result']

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

            mul_d = nt.nodes.new('ShaderNodeMix')
            mul_d.data_type = 'RGBA'
            mul_d.blend_type = 'MULTIPLY'
            mul_d.inputs['Factor'].default_value = 0.65
            nt.links.new(col_sock, mul_d.inputs['A'])
            val_d = nt.nodes.new('ShaderNodeHueSaturation')
            val_d.inputs['Saturation'].default_value = 0.25
            val_d.inputs['Value'].default_value = 1.65
            nt.links.new(tex_d.outputs['Color'], val_d.inputs['Color'])
            nt.links.new(val_d.outputs['Color'], mul_d.inputs['B'])
            col_sock = mul_d.outputs['Result']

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

    bevel_node = nt.nodes.new('ShaderNodeBevel')
    bevel_node.samples = 6
    bevel_node.inputs['Radius'].default_value = 0.0034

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

    bump_node = nt.nodes.new('ShaderNodeBump')
    bump_node.inputs['Strength'].default_value = bump_strength
    bump_node.inputs['Distance'].default_value = 0.0018
    nt.links.new(bump_height_sock, bump_node.inputs['Height'])
    nt.links.new(bevel_node.outputs['Normal'], bump_node.inputs['Normal'])
    nt.links.new(bump_node.outputs['Normal'], bsdf.inputs['Normal'])

    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 12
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


def make_weapon_materials(neon_rgb=(0.0, 0.9, 1.0)):
    """Conjunto padrão aprovado de materiais PBR 2K (Poly Haven CC0) da família LUZ NEGRA."""
    m_neon = bpy.data.materials.new(name='NeonCharge')
    m_neon.use_nodes = True
    bsdf = m_neon.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (0.04, 0.04, 0.05, 1.0)
    bsdf.inputs['Emission Color'].default_value = (neon_rgb[0], neon_rgb[1], neon_rgb[2], 1.0)
    bsdf.inputs['Emission Strength'].default_value = 2.4
    bsdf.inputs['Roughness'].default_value = 0.25

    m_glass = bpy.data.materials.new(name='OpticGlass')
    m_glass.use_nodes = True
    gbsdf = m_glass.node_tree.nodes.get('Principled BSDF')
    gbsdf.inputs['Base Color'].default_value = (0.08, 0.32, 0.48, 1.0)
    gbsdf.inputs['Roughness'].default_value = 0.06
    gbsdf.inputs['Metallic'].default_value = 0.15
    gbsdf.inputs['Alpha'].default_value = 0.26

    return {
        'gunmetal': build_modern_pbr_material(
            'AnodizedGraphite',
            base_color=(0.155, 0.172, 0.210, 1.0),
            edge_wear_color=(0.86, 0.90, 0.96, 1.0),
            metallic=0.92,
            roughness=0.28,
            edge_wear_strength=0.88,
            bump_kind='brushed_metal',
            bump_strength=0.30,
            cc0_set='metal_plate',
            cc0_scale=4.2,
        ),
        'alloy': build_modern_pbr_material(
            'DarkTitaniumAlloy',
            base_color=(0.245, 0.270, 0.320, 1.0),
            edge_wear_color=(0.92, 0.94, 0.98, 1.0),
            metallic=0.95,
            roughness=0.25,
            edge_wear_strength=0.90,
            bump_kind='brushed_metal',
            bump_strength=0.28,
            cc0_set='metal_plate_02',
            cc0_scale=4.8,
        ),
        'steel': build_modern_pbr_material(
            'MachinedSteel',
            base_color=(0.56, 0.60, 0.67, 1.0),
            edge_wear_color=(0.95, 0.97, 1.0, 1.0),
            metallic=0.98,
            roughness=0.16,
            edge_wear_strength=0.60,
            bump_kind='brushed_metal',
            bump_strength=0.22,
            cc0_set='metal_plate',
            cc0_scale=5.5,
        ),
        'polymer': build_modern_pbr_material(
            'TexturedPolymer',
            base_color=(0.022, 0.024, 0.030, 1.0),
            edge_wear_color=(0.16, 0.17, 0.21, 1.0),
            metallic=0.06,
            roughness=0.72,
            edge_wear_strength=0.32,
            bump_kind='polymer_stipple',
            bump_strength=0.45,
        ),
        'rubber': build_modern_pbr_material(
            'GripRubber',
            base_color=(0.014, 0.014, 0.018, 1.0),
            edge_wear_color=(0.08, 0.08, 0.10, 1.0),
            metallic=0.02,
            roughness=0.86,
            edge_wear_strength=0.12,
            bump_kind='rubber_rib',
            bump_strength=0.44,
        ),
        'bore': build_modern_pbr_material(
            'BoreDark',
            base_color=(0.004, 0.004, 0.005, 1.0),
            edge_wear_color=(0.01, 0.01, 0.01, 1.0),
            metallic=0.2,
            roughness=0.94,
            edge_wear_strength=0.0,
            bump_strength=0.05,
        ),
        'copper': build_modern_pbr_material(
            'PolishedCopper',
            base_color=(0.82, 0.34, 0.10, 1.0),
            edge_wear_color=(1.0, 0.78, 0.44, 1.0),
            metallic=0.98,
            roughness=0.16,
            edge_wear_strength=0.45,
            bump_kind='copper',
            bump_strength=0.16,
            cc0_set='metal_plate',
            cc0_scale=5.0,
        ),
        'brass': build_modern_pbr_material(
            'MachinedBrass',
            base_color=(0.78, 0.58, 0.16, 1.0),
            edge_wear_color=(1.0, 0.86, 0.44, 1.0),
            metallic=0.96,
            roughness=0.22,
            edge_wear_strength=0.40,
            bump_kind='brushed_metal',
            bump_strength=0.18,
            cc0_set='metal_plate_02',
            cc0_scale=5.2,
        ),
        'painted_tank': build_modern_pbr_material(
            'PaintedMetalTank',
            base_color=(0.12, 0.14, 0.22, 1.0),
            edge_wear_color=(0.86, 0.90, 0.96, 1.0),
            metallic=0.86,
            roughness=0.26,
            edge_wear_strength=0.85,
            bump_kind='brushed_metal',
            bump_strength=0.26,
            cc0_set='metal_plate_02',
            cc0_scale=4.5,
        ),
        'can_body': build_modern_pbr_material(
            'AerosolCanMetal',
            base_color=(0.94, 0.24, 0.06, 1.0),
            edge_wear_color=(0.96, 0.92, 0.86, 1.0),
            metallic=0.78,
            roughness=0.24,
            edge_wear_strength=0.55,
            bump_kind='brushed_metal',
            bump_strength=0.18,
            cc0_set='metal_plate',
            cc0_scale=5.0,
        ),
        'hazard': build_modern_pbr_material(
            'HazardTape',
            base_color=(0.5, 0.5, 0.5, 1.0),
            edge_wear_color=(0.80, 0.68, 0.40, 1.0),
            metallic=0.04,
            roughness=0.46,
            edge_wear_strength=0.15,
            bump_strength=0.45,
            tape_mode='hazard',
        ),
        'black_tape': build_modern_pbr_material(
            'ElectricalTape',
            base_color=(0.02, 0.02, 0.025, 1.0),
            edge_wear_color=(0.12, 0.12, 0.15, 1.0),
            metallic=0.04,
            roughness=0.46,
            edge_wear_strength=0.15,
            bump_strength=0.50,
            tape_mode='black_tape',
        ),
        'glass': m_glass,
        'neon': m_neon,
    }


# ============================================================================
# ATLAS DIRETO 2048x2048 DE DECALQUES NÍTIDOS + PROJEÇÃO CURVA E CILÍNDRICA
# ============================================================================
def _bilinear_resize_rgba(src, out_h, out_w):
    in_h, in_w, _ = src.shape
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


def make_pressure_gauge_rgba(size=512):
    """Mostrador analógico de pressão de alta nitidez (fundo escuro, zona vermelha de perigo e ponteiro)."""
    arr = np.zeros((size, size, 4), dtype=np.float32)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    u = (xx / float(size) - 0.5) * 2.0
    v = (yy / float(size) - 0.5) * 2.0
    r = np.sqrt(u * u + v * v)
    ang = np.arctan2(v, u)  # -pi..pi

    inside = r <= 0.96
    arr[inside, 3] = 1.0
    # Fundo creme-escuro industrial
    arr[inside, :3] = [0.90, 0.89, 0.84]
    # Anel externo escuro
    rim = (r >= 0.86) & inside
    arr[rim, :3] = [0.06, 0.07, 0.10]
    # Arco vermelho de alta pressão no lado direito superior (-0.4..0.9 rad)
    red_arc = (r >= 0.66) & (r <= 0.82) & (ang >= -0.45) & (ang <= 0.85)
    arr[red_arc, :3] = [0.95, 0.10, 0.18]
    # Arco verde/ciano seguro na esquerda
    ok_arc = (r >= 0.66) & (r <= 0.82) & (ang >= 1.0) & (ang <= 2.65)
    arr[ok_arc, :3] = [0.04, 0.72, 0.82]
    # Marcações radiais (ticks)
    for k in range(11):
        a_t = math.radians(-40 + k * 25)
        da = np.abs(np.arctan2(np.sin(ang - a_t), np.cos(ang - a_t)))
        tick = (r >= 0.56) & (r <= 0.82) & (da < 0.032)
        arr[tick, :3] = [0.05, 0.05, 0.08]
    # Ponteiro vermelho apontando para a zona alta (+32 graus)
    p_ang = math.radians(28)
    px = u * math.cos(p_ang) + v * math.sin(p_ang)
    py = -u * math.sin(p_ang) + v * math.cos(p_ang)
    needle = (px >= -0.18) & (px <= 0.76) & (np.abs(py) <= 0.045 * (1.0 - 0.55 * np.clip(px, 0, 1)))
    arr[needle, :3] = [0.96, 0.08, 0.12]
    # Pino central preto
    arr[r <= 0.13, :3] = [0.06, 0.06, 0.09]
    return arr


def build_decal_atlas_material(mat_name, slots_dict, custom_patches=None):
    """Monta atlas 2048x2048 direto das peças originais (sem rebake) e devolve (material, uv_rects)."""
    ATLAS = 2048
    canvas = np.zeros((ATLAS, ATLAS, 4), dtype=np.float32)
    uv_rects = {}
    custom_patches = custom_patches or {}

    for key, (fname, x0, y0, cw, ch) in slots_dict.items():
        if fname in custom_patches:
            raw = custom_patches[fname]
            ih, iw, _ = raw.shape
        else:
            img = load_art_image(fname)
            iw, ih = img.size[0], img.size[1]
            raw = np.empty(iw * ih * 4, dtype=np.float32)
            img.pixels.foreach_get(raw)
            raw = raw.reshape((ih, iw, 4))

        scale = min(cw / float(iw), ch / float(ih))
        rw = max(1, int(round(iw * scale)))
        rh = max(1, int(round(ih * scale)))
        resized = _bilinear_resize_rgba(raw, rh, rw)
        ox = (cw - rw) // 2
        oy = (ch - rh) // 2
        canvas[y0 + oy:y0 + oy + rh, x0 + ox:x0 + ox + rw, :] = resized
        uv_rects[key] = (
            (x0 + ox) / float(ATLAS),
            (y0 + oy) / float(ATLAS),
            (x0 + ox + rw) / float(ATLAS),
            (y0 + oy + rh) / float(ATLAS),
        )

    atlas_img = bpy.data.images.new(mat_name + 'Atlas', width=ATLAS, height=ATLAS, alpha=True)
    atlas_img.colorspace_settings.name = 'sRGB'
    atlas_img.pixels.foreach_set(canvas.ravel())
    atlas_img.pack()

    mat = bpy.data.materials.new(mat_name)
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


def make_projected_decal_card(name, target_obj, side, u_bounds, v_bounds, start_coord, uv_rect, mat, nx=12, ny=8, offset=0.0006):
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
            if side in ('left', 'right'):
                pt = (start_coord, ca, cb)
            else:
                pt = (ca, cb, start_coord)
            row.append(bm.verts.new(pt))
        grid.append(row)

    for j in range(ny):
        fv0, fv1 = j / float(ny), (j + 1) / float(ny)
        for i in range(nx):
            fu0, fu1 = i / float(nx), (i + 1) / float(nx)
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


def make_cylindrical_decal_wrap(name, center_xz, radius, y_bounds, ang_deg_bounds, uv_rect, mat, nu=18, nv=12):
    """Envolve um decalque 1:1 sem distorção ao redor de um cilindro ao longo de Y (tanque, tubo ou lata!)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new('UVMap')
    u0, v0, u1, v1 = uv_rect
    cx, cz = center_xz
    ya, yb = y_bounds
    a0, a1 = math.radians(ang_deg_bounds[0]), math.radians(ang_deg_bounds[1])
    grid = []
    for j in range(nv + 1):
        fv = j / float(nv)
        ang = a0 + fv * (a1 - a0)
        ca, sa = math.cos(ang), math.sin(ang)
        row = []
        for i in range(nu + 1):
            fu = i / float(nu)
            yy = ya + fu * (yb - ya)
            row.append(bm.verts.new((cx + ca * radius, yy, cz + sa * radius)))
        grid.append(row)

    # Verifica sentido da normal para apontar sempre para fora do cilindro
    p00 = grid[0][0].co
    p10 = grid[0][1].co
    p01 = grid[1][0].co
    n_check = (p10 - p00).cross(p01 - p00)
    out_dir = Vector((p00.x - cx, 0.0, p00.z - cz))
    flip = n_check.dot(out_dir) < 0

    for j in range(nv):
        fv0, fv1 = j / float(nv), (j + 1) / float(nv)
        for i in range(nu):
            fu0, fu1 = i / float(nu), (i + 1) / float(nu)
            verts = (grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i])
            uvs = [
                (u0 + fu0 * (u1 - u0), v0 + fv0 * (v1 - v0)),
                (u0 + fu1 * (u1 - u0), v0 + fv0 * (v1 - v0)),
                (u0 + fu1 * (u1 - u0), v0 + fv1 * (v1 - v0)),
                (u0 + fu0 * (u1 - u0), v0 + fv1 * (v1 - v0)),
            ]
            if flip:
                verts = tuple(reversed(verts))
                uvs = list(reversed(uvs))
            f = bm.faces.new(verts)
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    set_smooth_polys(obj)
    return obj


def make_disc_decal(name, center_xyz, radius, uv_rect, mat, axis='X', sign=-1, segs=28):
    """Disco circular com UV direta 1:1 (para mostrador analógico de pressão da Spray)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new('UVMap')
    u0, v0, u1, v1 = uv_rect
    uc, vc = (u0 + u1) * 0.5, (v0 + v1) * 0.5
    ur, vr = (u1 - u0) * 0.5, (v1 - v0) * 0.5
    cx, cy, cz = center_xyz
    c_vert = bm.verts.new((cx, cy, cz))
    ring = []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        if axis == 'X':
            pt = (cx, cy - ca * radius * sign, cz + sa * radius)
        elif axis == 'Z':
            pt = (cx + ca * radius, cy + sa * radius, cz)
        else:
            pt = (cx + ca * radius, cy, cz + sa * radius)
        ring.append((bm.verts.new(pt), (uc + ca * ur, vc + sa * vr)))

    for i in range(segs):
        ni = (i + 1) % segs
        v_a, uv_a = ring[i]
        v_b, uv_b = ring[ni]
        verts = (c_vert, v_a, v_b) if sign < 0 else (c_vert, v_b, v_a)
        uvs = [(uc, vc), uv_a, uv_b] if sign < 0 else [(uc, vc), uv_b, uv_a]
        f = bm.faces.new(verts)
        for loop, uv in zip(f.loops, uvs):
            loop[uv_layer].uv = uv

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    set_smooth_polys(obj)
    return obj


# ============================================================================
# MÃOS E BRAÇOS CYBERPUNK NEON APROVADOS (COM AJUSTE DE PEGADA POR ARMA!)
# ============================================================================
def _eval_bezier3(pts, t):
    p0, p1, p2, p3 = pts
    u = 1.0 - t
    return (u ** 3) * p0 + 3 * (u ** 2) * t * p1 + 3 * u * (t ** 2) * p2 + (t ** 3) * p3


def _eval_bezier3_tan(pts, t):
    p0, p1, p2, p3 = pts
    u = 1.0 - t
    v = 3 * (u ** 2) * (p1 - p0) + 6 * u * t * (p2 - p1) + 3 * (t ** 2) * (p3 - p2)
    return v.normalized()


def _curved_arm_frame(pts, t):
    pos = _eval_bezier3(pts, t)
    tan = _eval_bezier3_tan(pts, t)
    ref_up = Vector((0.0, 0.0, 1.0))
    right = tan.cross(ref_up)
    right = Vector((1.0, 0.0, 0.0)) if right.length < 1e-4 else right.normalized()
    up = right.cross(tan).normalized()
    return pos, tan, right, up


def _make_curved_sleeve(name, ctrl_pts, r0, r1, segs, mat, steps=20, wrinkles=5):
    bm = bmesh.new()
    rings = []
    for k in range(steps + 1):
        t = k / float(steps)
        pos, _, right, up = _curved_arm_frame(ctrl_pts, t)
        muscle = math.sin(t * math.pi) * 0.0045 * (1.0 - 0.35 * t)
        base_r = r0 * (1.0 - t) + r1 * t + muscle
        fold_env = math.sin(min(1.0, max(0.0, (t - 0.18) / 0.80)) * math.pi)
        ring = []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            diag_fold = math.sin(t * wrinkles * math.pi * 2.0 + a) * 0.0028 * fold_env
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


def _make_curved_arm_shell(name, ctrl_pts, t0, t1, r_base0, r_base1, thick, ang_deg0, ang_deg1, mat, t_steps=8, a_steps=10, bevel=0.0016):
    bm = bmesh.new()
    outer_grid, inner_grid = [], []
    a0, a1 = math.radians(ang_deg0), math.radians(ang_deg1)
    for kt in range(t_steps + 1):
        u = kt / float(t_steps)
        t = t0 + (t1 - t0) * u
        pos, _, right, up = _curved_arm_frame(ctrl_pts, t)
        muscle = math.sin(t * math.pi) * 0.0045 * (1.0 - 0.35 * t)
        r_in = (r_base0 * (1.0 - t) + r_base1 * t + muscle) * 0.99
        r_out = r_in + thick * (0.86 + 0.14 * math.sin(u * math.pi))
        row_out, row_in = [], []
        for ka in range(a_steps + 1):
            ang = a0 + (a1 - a0) * (ka / float(a_steps))
            ca, sa = math.cos(ang), math.sin(ang)
            row_in.append(bm.verts.new(pos + right * (ca * r_in * 1.06) + up * (sa * r_in * 0.94)))
            row_out.append(bm.verts.new(pos + right * (ca * r_out * 1.06) + up * (sa * r_out * 0.94)))
        outer_grid.append(row_out)
        inner_grid.append(row_in)
    for kt in range(t_steps):
        for ka in range(a_steps):
            bm.faces.new((outer_grid[kt][ka], outer_grid[kt][ka + 1], outer_grid[kt + 1][ka + 1], outer_grid[kt + 1][ka]))
            bm.faces.new((inner_grid[kt][ka + 1], inner_grid[kt][ka], inner_grid[kt + 1][ka], inner_grid[kt + 1][ka + 1]))
    for kt in range(t_steps):
        bm.faces.new((inner_grid[kt][0], outer_grid[kt][0], outer_grid[kt + 1][0], inner_grid[kt + 1][0]))
        bm.faces.new((outer_grid[kt][a_steps], inner_grid[kt][a_steps], inner_grid[kt + 1][a_steps], outer_grid[kt + 1][a_steps]))
    for ka in range(a_steps):
        bm.faces.new((outer_grid[0][ka], inner_grid[0][ka], inner_grid[0][ka + 1], outer_grid[0][ka + 1]))
        bm.faces.new((inner_grid[t_steps][ka], outer_grid[t_steps][ka], outer_grid[t_steps][ka + 1], inner_grid[t_steps][ka + 1]))
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=3 if bevel > 0 else 2)


def _make_curved_arm_tube_pts(ctrl_pts, t0, t1, r_base0, r_base1, r_offset, ang_deg, n_pts=8):
    ang = math.radians(ang_deg)
    ca, sa = math.cos(ang), math.sin(ang)
    pts = []
    for k in range(n_pts):
        t = t0 + (t1 - t0) * (k / float(n_pts - 1))
        pos, _, right, up = _curved_arm_frame(ctrl_pts, t)
        muscle = math.sin(t * math.pi) * 0.0045 * (1.0 - 0.35 * t)
        rad = (r_base0 * (1.0 - t) + r_base1 * t + muscle) + r_offset
        pt = pos + right * (ca * rad * 1.06) + up * (sa * rad * 0.94)
        pts.append((pt.x, pt.y, pt.z))
    return pts


def _make_limb_segment(name, p0, p1, r0, r1, segs, mat, squash_x=1.0, squash_z=1.0, subsurf=1):
    v0, v1 = Vector(p0), Vector(p1)
    dv = v1 - v0
    length = max(1e-5, dv.length)
    bm = bmesh.new()
    rings = []
    for (t, r) in [(0.0, r0 * 0.38), (0.10, r0 * 0.92), (0.28, r0), (0.72, r1), (0.90, r1 * 0.92), (1.0, r1 * 0.38)]:
        ring = []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            ring.append(bm.verts.new((math.cos(a) * r * squash_x, t * length, math.sin(a) * r * squash_z)))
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


def _make_oriented_plate(name, p0, p1, offset_local, size_xyz, mat, bevel=0.0014):
    v0, v1 = Vector(p0), Vector(p1)
    dv = v1 - v0
    mid = (v0 + v1) * 0.5
    rot_m = Vector((0, 1, 0)).rotation_difference(dv.normalized()).to_matrix()
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, verts=bm.verts, vec=Vector(size_xyz))
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(offset_local))
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=rot_m)
    bmesh.ops.translate(bm, verts=bm.verts, vec=mid)
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=2)


def _make_oriented_collar(name, center, axis_vec, r_out, r_in, length, segs, mat, bevel=0.0012):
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
    rot_m = Vector((0, 1, 0)).rotation_difference(Vector(axis_vec).normalized()).to_matrix()
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=rot_m)
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(center))
    return make_mesh_obj(name, bm, mat, bevel=bevel, bevel_segs=2 if bevel > 0 else 1)


def _make_phalanx(name, p0, p1, r0, r1, mat, is_tip=False, segs=16):
    v0, v1 = Vector(p0), Vector(p1)
    dv = v1 - v0
    length = max(1e-5, dv.length)
    bm = bmesh.new()
    spec = (
        [(0.0, r0 * 0.48, 1.06, 0.86), (0.14, r0 * 1.04, 1.10, 0.86), (0.48, (r0 + r1) * 0.50, 1.06, 0.80), (0.80, r1 * 0.94, 1.02, 0.74), (0.95, r1 * 0.64, 0.94, 0.62), (1.0, r1 * 0.25, 0.85, 0.56)]
        if is_tip
        else [(0.0, r0 * 0.45, 1.06, 0.86), (0.16, r0 * 1.05, 1.10, 0.86), (0.50, (r0 + r1) * 0.48, 1.04, 0.82), (0.84, r1 * 1.04, 1.08, 0.84), (1.0, r1 * 0.45, 1.02, 0.82)]
    )
    rings = []
    for (t, r, sx, sz) in spec:
        ring = []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            ring.append(bm.verts.new((math.cos(a) * r * sx, t * length, math.sin(a) * r * sz)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        ra, rb = rings[k], rings[k + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((ra[i], ra[ni], rb[ni], rb[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    rot_m = Vector((0, 1, 0)).rotation_difference(dv.normalized()).to_matrix()
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=rot_m)
    bmesh.ops.translate(bm, verts=bm.verts, vec=v0)
    return make_mesh_obj(name, bm, mat, bevel=0.0)


def _add_cyber_finger(objs, prefix, joints, radii, m_glove, m_grip_tip, m_armor, m_crease, armor_dir=(0, 0, 1)):
    a_dir = Vector(armor_dir).normalized()
    for i in range(len(joints) - 1):
        is_tip = (i == len(joints) - 2)
        mat = m_grip_tip if is_tip else m_glove
        objs.append(_make_phalanx(f'{prefix}_ph{i}', joints[i], joints[i + 1], radii[i], radii[i + 1], mat, is_tip=is_tip))
        v0, v1 = Vector(joints[i]), Vector(joints[i + 1])
        dv = v1 - v0
        seg_len = dv.length
        if i > 0:
            t_dir = dv.normalized()
            objs.append(_make_oriented_collar(f'{prefix}_j{i}a', v0 - t_dir * 0.0022, dv, radii[i] * 1.09, radii[i] * 0.72, 0.0026, 12, m_crease, bevel=0.0))
            objs.append(_make_oriented_collar(f'{prefix}_j{i}b', v0 + t_dir * 0.0022, dv, radii[i] * 1.07, radii[i] * 0.72, 0.0026, 12, m_glove, bevel=0.0))
        if i == 0:
            off = a_dir * (radii[0] * 0.80)
            objs.append(_make_oriented_plate(f'{prefix}_p0', v0 + off, v1 + off, (0, 0, 0), (radii[0] * 1.50, seg_len * 0.74, radii[0] * 0.48), m_armor, bevel=0.0012))
        elif i == 1:
            off = a_dir * (radii[1] * 0.78)
            objs.append(_make_oriented_plate(f'{prefix}_p1', v0 + off, v1 + off, (0, 0, 0), (radii[1] * 1.34, seg_len * 0.56, radii[1] * 0.38), m_armor, bevel=0.0010))


def build_fps_hands(l_offset=(0.0, 0.0, 0.0), r_offset=(0.0, 0.0, 0.0), vertical_foregrip=False):
    """Braços e mãos cyberpunk aprovados (luvas fechadas couro CC0 + mangas tecido CC0 + neon colorido reativo à zona)."""
    m_tech_jacket = build_modern_pbr_material('CyberTechJacket', (0.024, 0.027, 0.036, 1.0), (0.14, 0.16, 0.22, 1.0), metallic=0.10, roughness=0.70, edge_wear_strength=0.22, bump_kind='polymer_stipple', bump_strength=0.52, cc0_set='denim_fabric_06', cc0_scale=9.5)
    m_cyber_plate = build_modern_pbr_material('CyberTitaniumPlate', (0.12, 0.135, 0.165, 1.0), (0.78, 0.82, 0.88, 1.0), metallic=0.92, roughness=0.24, edge_wear_strength=0.80, bump_kind='brushed_metal', bump_strength=0.28, cc0_set='metal_plate', cc0_scale=5.2)
    m_dark_trim = build_modern_pbr_material('CyberDarkTrim', (0.20, 0.22, 0.27, 1.0), (0.84, 0.88, 0.94, 1.0), metallic=0.95, roughness=0.20, edge_wear_strength=0.60, bump_kind='brushed_metal', bump_strength=0.22, cc0_set='metal_plate_02', cc0_scale=6.0)
    m_brass_pin = build_modern_pbr_material('CyberBrassPin', (0.78, 0.54, 0.14, 1.0), (0.98, 0.84, 0.42, 1.0), metallic=0.96, roughness=0.20, edge_wear_strength=0.35, bump_kind='brushed_metal', bump_strength=0.16)
    m_glove = build_modern_pbr_material('CyberGloveLeather', (0.028, 0.030, 0.038, 1.0), (0.20, 0.22, 0.28, 1.0), metallic=0.10, roughness=0.46, edge_wear_strength=0.40, bump_kind='polymer_stipple', bump_strength=0.55, cc0_set='fabric_leather_02', cc0_scale=11.0)
    m_grip_tip = build_modern_pbr_material('CyberGloveGripTip', (0.016, 0.018, 0.024, 1.0), (0.14, 0.16, 0.22, 1.0), metallic=0.06, roughness=0.64, edge_wear_strength=0.28, bump_kind='rubber_rib', bump_strength=0.62, cc0_set='fabric_leather_02', cc0_scale=16.0)
    m_bore = build_modern_pbr_material('CyberRecessDark', (0.005, 0.005, 0.008, 1.0), (0.02, 0.02, 0.03, 1.0), metallic=0.25, roughness=0.88, edge_wear_strength=0.0, bump_strength=0.12)

    m_arm_led = bpy.data.materials.new(name='CyberArmLED')
    m_arm_led.use_nodes = True
    bsdf = m_arm_led.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (0.04, 0.78, 0.95, 1.0)
    bsdf.inputs['Emission Color'].default_value = (0.04, 0.88, 1.0, 1.0)
    bsdf.inputs['Emission Strength'].default_value = 2.2

    m_arm_glow = bpy.data.materials.new(name='CyberArmGlow')
    m_arm_glow.use_nodes = True
    gbsdf = m_arm_glow.node_tree.nodes.get('Principled BSDF')
    gbsdf.inputs['Base Color'].default_value = (0.04, 0.88, 1.0, 1.0)
    gbsdf.inputs['Emission Color'].default_value = (0.04, 0.88, 1.0, 1.0)
    gbsdf.inputs['Alpha'].default_value = 0.26

    objs, led_objs, glow_objs = [], [], []
    lo = Vector(l_offset)
    ro = Vector(r_offset)
    shift_l = lambda p: (p[0] + lo.x, p[1] + lo.y, p[2] + lo.z)
    shift_r = lambda p: (p[0] + ro.x, p[1] + ro.y, p[2] + ro.z)

    def add_neon_tube(name, pts, radius=0.0038, res=14, bev_res=4):
        led_objs.append(make_tube_curve(name, pts, radius, m_arm_led, res=res, bev_res=bev_res))
        glow_objs.append(make_tube_curve(f'{name}_Glow', pts, radius + 0.0028, m_arm_glow, res=max(8, res - 4), bev_res=3))

    def add_neon_collar(name, center, axis_vec, r_out, r_in, length):
        led_objs.append(_make_oriented_collar(name, center, axis_vec, r_out, r_in, length, 28, m_arm_led, bevel=0.0008))
        glow_objs.append(_make_oriented_collar(f'{name}_Glow', center, axis_vec, r_out + 0.0036, r_in, length + 0.0044, 24, m_arm_glow, bevel=0.0010))

    # --- BRAÇO E MÃO ESQUERDA ---
    L_ctrl = [
        Vector((-0.30, -0.23, -0.28)) + lo * 0.35,
        Vector((-0.23, -0.10, -0.19)) + lo * 0.60,
        Vector((-0.135, 0.045, -0.115)) + lo * 0.85,
        Vector((-0.066, 0.148, -0.074)) + lo,
    ]
    L_r0, L_r1 = 0.050, 0.034
    objs.append(_make_curved_sleeve('L_TechSleeve', L_ctrl, L_r0, L_r1, 24, m_tech_jacket, steps=20, wrinkles=5))
    l_strap_p, l_strap_t, _, _ = _curved_arm_frame(L_ctrl, 0.42)
    objs.append(_make_oriented_collar('L_ForearmStrap', l_strap_p, l_strap_t, 0.047, 0.039, 0.024, 24, m_cyber_plate, bevel=0.0014))
    objs.append(_make_curved_arm_shell('L_StrapBuckle', L_ctrl, 0.39, 0.45, L_r0 + 0.004, L_r1 + 0.004, 0.006, 68, 112, m_dark_trim, t_steps=3, a_steps=5, bevel=0.0012))
    objs.append(_make_curved_arm_shell('L_CyberForearmShell', L_ctrl, 0.50, 0.94, L_r0, L_r1, 0.0095, 38, 142, m_cyber_plate, t_steps=8, a_steps=10, bevel=0.0018))
    objs.append(_make_curved_arm_shell('L_CyberCenterRecess', L_ctrl, 0.53, 0.91, L_r0 + 0.007, L_r1 + 0.007, 0.0038, 66, 114, m_bore, t_steps=6, a_steps=6, bevel=0.0))

    add_neon_tube('L_ArmLED_TubeA', _make_curved_arm_tube_pts(L_ctrl, 0.54, 0.92, L_r0, L_r1, 0.0112, 62, n_pts=8), radius=0.0042, res=14, bev_res=4)
    add_neon_tube('L_ArmLED_TubeB', _make_curved_arm_tube_pts(L_ctrl, 0.54, 0.92, L_r0, L_r1, 0.0112, 118, n_pts=8), radius=0.0042, res=14, bev_res=4)
    for idx_b, tb in enumerate((0.63, 0.73, 0.83)):
        pos, _, right, up = _curved_arm_frame(L_ctrl, tb)
        muscle = math.sin(tb * math.pi) * 0.0045 * (1.0 - 0.35 * tb)
        rad = (L_r0 * (1.0 - tb) + L_r1 * tb + muscle) + 0.0115
        arc_pts = [tuple(pos + right * (math.cos(math.radians(72 + ka * 9)) * rad * 1.06) + up * (math.sin(math.radians(72 + ka * 9)) * rad * 0.94)) for ka in range(5)]
        add_neon_tube(f'L_ArmLED_Arc{idx_b}', arc_pts, radius=0.0028, res=10, bev_res=4)

    for tc in (0.57, 0.89):
        objs.append(_make_curved_arm_shell(f'L_TubeClamp_{tc}', L_ctrl, tc - 0.018, tc + 0.018, L_r0 + 0.008, L_r1 + 0.008, 0.0068, 48, 132, m_dark_trim, t_steps=3, a_steps=10, bevel=0.0010))
        pos, _, right, up = _curved_arm_frame(L_ctrl, tc)
        muscle = math.sin(tc * math.pi) * 0.0045 * (1.0 - 0.35 * tc)
        rad = (L_r0 * (1.0 - tc) + L_r1 * tc + muscle) + 0.0145
        for ang_b in (54, 126):
            a_r = math.radians(ang_b)
            bp = pos + right * (math.cos(a_r) * rad * 1.06) + up * (math.sin(a_r) * rad * 0.94)
            objs.append(make_cyl_axis(f'L_Bolt_{tc}_{ang_b}', 0.0028, 0.0028, 0.0038, 16, (bp.x, bp.y, bp.z), m_brass_pin, axis='Z', bevel=0.0005))

    objs.append(make_tube_curve('L_ArmConduitCable', _make_curved_arm_tube_pts(L_ctrl, 0.56, 0.97, L_r0, L_r1, 0.0085, 148, n_pts=8), 0.0036, m_grip_tip, res=14, bev_res=4))

    L_wpos, L_wtan, _, _ = _curved_arm_frame(L_ctrl, 0.985)
    L_wrist_c = L_wpos + L_wtan * 0.014
    objs.append(_make_oriented_collar('L_WristMechBase', L_wrist_c, L_wtan, 0.0365, 0.027, 0.028, 28, m_cyber_plate, bevel=0.0016))
    objs.append(_make_oriented_collar('L_WristTrimRing', L_wrist_c + L_wtan * 0.011, L_wtan, 0.0380, 0.030, 0.0068, 28, m_dark_trim, bevel=0.0010))
    add_neon_collar('L_WristLEDRing', L_wrist_c - L_wtan * 0.003, L_wtan, 0.0390, 0.032, 0.0076)
    objs.append(_make_limb_segment('L_WristInner', L_wpos, shift_l((-0.034, 0.194, -0.042)), 0.029, 0.026, 16, m_glove, subsurf=1))

    if vertical_foregrip:
        # Pegada firme em empunhadura vertical (Lata)
        objs.append(_make_limb_segment('L_PalmMain', shift_l((-0.032, 0.192, -0.044)), shift_l((-0.018, 0.228, -0.048)), 0.030, 0.028, 16, m_glove, squash_x=0.72, squash_z=1.16, subsurf=1))
        objs.append(_make_limb_segment('L_ThenarPad', shift_l((-0.026, 0.192, -0.036)), shift_l((-0.014, 0.214, -0.024)), 0.016, 0.014, 14, m_glove, squash_x=0.92, squash_z=0.86, subsurf=1))
        objs.append(make_box('L_DorsalArmor', (0.010, 0.032, 0.050), shift_l((-0.035, 0.216, -0.046)), m_cyber_plate, rot_xyz=(0.0, 0.08, 0.12), bevel=0.0024, bevel_segs=3))
        add_neon_tube('L_GloveLEDSeam_Outer', [shift_l((-0.041, 0.204, -0.024)), shift_l((-0.042, 0.216, -0.044)), shift_l((-0.040, 0.226, -0.068))], radius=0.0026, res=12, bev_res=4)
        for kz in (-0.028, -0.042, -0.056, -0.070):
            objs.append(make_box(f'L_Knuckle_{kz}', (0.0085, 0.0115, 0.0105), shift_l((-0.037, 0.224, kz)), m_dark_trim, bevel=0.0016, bevel_segs=2))
        _add_cyber_finger(objs, 'L_Thumb', [shift_l(p) for p in [(-0.026, 0.204, -0.024), (-0.012, 0.224, -0.018), (0.008, 0.236, -0.018), (0.022, 0.232, -0.022)]], [0.0100, 0.0088, 0.0078, 0.0066], m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(0, 0, 1))
        for fname, fz, frad in [('L_Index', -0.030, [0.0084, 0.0076, 0.0068, 0.0058]), ('L_Middle', -0.045, [0.0086, 0.0078, 0.0070, 0.0060]), ('L_Ring', -0.060, [0.0082, 0.0074, 0.0066, 0.0056]), ('L_Pinky', -0.074, [0.0074, 0.0066, 0.0058, 0.0050])]:
            _add_cyber_finger(objs, fname, [shift_l(p) for p in [(-0.024, 0.226, fz), (-0.006, 0.244, fz), (0.016, 0.244, fz), (0.024, 0.228, fz)]], frad, m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(0, 1, 0))
    else:
        # Pegada clássica sob o guarda-mão (Spray e Sniper)
        objs.append(_make_limb_segment('L_PalmMain', shift_l((-0.032, 0.192, -0.042)), shift_l((-0.008, 0.228, -0.032)), 0.031, 0.030, 16, m_glove, squash_x=1.20, squash_z=0.66, subsurf=1))
        objs.append(_make_limb_segment('L_ThenarPad', shift_l((-0.028, 0.190, -0.036)), shift_l((-0.032, 0.214, -0.018)), 0.016, 0.014, 14, m_glove, squash_x=0.95, squash_z=0.82, subsurf=1))
        objs.append(make_box('L_DorsalArmor', (0.011, 0.052, 0.023), shift_l((-0.038, 0.214, -0.031)), m_cyber_plate, rot_xyz=(0.0, 0.34, 0.14), bevel=0.0024, bevel_segs=3))
        add_neon_tube('L_GloveLEDSeam_Outer', [shift_l(p) for p in [(-0.044, 0.188, -0.034), (-0.045, 0.205, -0.027), (-0.044, 0.224, -0.024), (-0.040, 0.240, -0.026)]], radius=0.0026, res=12, bev_res=4)
        add_neon_tube('L_GloveLEDSeam_Thumb', [shift_l(p) for p in [(-0.041, 0.196, -0.026), (-0.041, 0.214, -0.015), (-0.038, 0.232, -0.007)]], radius=0.0024, res=10, bev_res=4)
        for ky in (0.195, 0.209, 0.223, 0.237):
            objs.append(make_box(f'L_KnucklePlate_{ky}', (0.0088, 0.0118, 0.0108), shift_l((-0.040, ky, -0.035)), m_dark_trim, rot_xyz=(0.0, 0.25, 0.12), bevel=0.0016, bevel_segs=2))
        _add_cyber_finger(objs, 'L_Thumb', [shift_l(p) for p in [(-0.031, 0.197, -0.022), (-0.035, 0.222, -0.008), (-0.034, 0.246, 0.000), (-0.032, 0.264, 0.003)]], [0.0102, 0.0090, 0.0080, 0.0068], m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(-1, 0, 0.4))
        for fname, fy, frad in [('L_Index', 0.242, [0.0084, 0.0076, 0.0068, 0.0058]), ('L_Middle', 0.224, [0.0088, 0.0079, 0.0070, 0.0060]), ('L_Ring', 0.206, [0.0082, 0.0074, 0.0066, 0.0056]), ('L_Pinky', 0.189, [0.0074, 0.0066, 0.0058, 0.0050])]:
            _add_cyber_finger(objs, fname, [shift_l(p) for p in [(-0.006, fy, -0.035), (0.021, fy, -0.031), (0.034, fy, -0.013), (0.032, fy, 0.007)]], frad, m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(0, 0, -1))

    # --- BRAÇO E MÃO DIREITA ---
    R_ctrl = [
        Vector((0.21, -0.45, -0.25)) + ro * 0.35,
        Vector((0.165, -0.35, -0.185)) + ro * 0.60,
        Vector((0.102, -0.255, -0.132)) + ro * 0.85,
        Vector((0.054, -0.172, -0.094)) + ro,
    ]
    R_r0, R_r1 = 0.050, 0.034
    objs.append(_make_curved_sleeve('R_TechSleeve', R_ctrl, R_r0, R_r1, 24, m_tech_jacket, steps=18, wrinkles=4))
    objs.append(_make_curved_arm_shell('R_CyberForearmShell', R_ctrl, 0.64, 0.94, R_r0, R_r1, 0.0090, 42, 138, m_cyber_plate, t_steps=7, a_steps=9, bevel=0.0018))
    add_neon_tube('R_ArmLED_TubeA', _make_curved_arm_tube_pts(R_ctrl, 0.68, 0.92, R_r0, R_r1, 0.0108, 66, n_pts=6), radius=0.0038, res=12, bev_res=4)
    add_neon_tube('R_ArmLED_TubeB', _make_curved_arm_tube_pts(R_ctrl, 0.68, 0.92, R_r0, R_r1, 0.0108, 114, n_pts=6), radius=0.0038, res=12, bev_res=4)

    R_wpos, R_wtan, _, _ = _curved_arm_frame(R_ctrl, 0.985)
    R_wrist_c = R_wpos + R_wtan * 0.012
    objs.append(_make_oriented_collar('R_WristMechBase', R_wrist_c, R_wtan, 0.0355, 0.027, 0.026, 28, m_cyber_plate, bevel=0.0016))
    objs.append(_make_oriented_collar('R_WristTrimRing', R_wrist_c + R_wtan * 0.010, R_wtan, 0.0372, 0.030, 0.0068, 28, m_dark_trim, bevel=0.0010))
    add_neon_collar('R_WristLEDRing', R_wrist_c - R_wtan * 0.003, R_wtan, 0.0384, 0.032, 0.0072)
    objs.append(_make_limb_segment('R_WristInner', R_wpos, shift_r((0.030, -0.124, -0.072)), 0.029, 0.027, 16, m_glove, subsurf=1))

    objs.append(_make_limb_segment('R_PalmMain', shift_r((0.031, -0.126, -0.074)), shift_r((0.024, -0.078, -0.078)), 0.031, 0.029, 16, m_glove, squash_x=0.66, squash_z=1.20, subsurf=1))
    objs.append(_make_limb_segment('R_ThenarPad', shift_r((0.018, -0.120, -0.064)), shift_r((-0.004, -0.106, -0.052)), 0.016, 0.014, 14, m_glove, squash_x=0.92, squash_z=0.88, subsurf=1))
    objs.append(make_box('R_DorsalArmor', (0.010, 0.030, 0.054), shift_r((0.036, -0.090, -0.078)), m_cyber_plate, rot_xyz=(0.20, 0.0, 0.0), bevel=0.0024, bevel_segs=3))
    add_neon_tube('R_GloveLEDSeam_Main', [shift_r(p) for p in [(0.042, -0.102, -0.054), (0.043, -0.095, -0.074), (0.041, -0.090, -0.096), (0.038, -0.092, -0.108)]], radius=0.0025, res=12, bev_res=4)
    add_neon_tube('R_GloveLEDSeam_Thumb', [shift_r(p) for p in [(0.004, -0.114, -0.050), (-0.014, -0.104, -0.044), (-0.026, -0.088, -0.036)]], radius=0.0024, res=10, bev_res=4)
    for kz in (-0.058, -0.073, -0.088, -0.102):
        objs.append(make_box(f'R_KnucklePlate_{kz}', (0.0088, 0.0118, 0.0108), shift_r((0.037, -0.080, kz)), m_dark_trim, rot_xyz=(0.20, 0.0, 0.0), bevel=0.0016, bevel_segs=2))

    _add_cyber_finger(objs, 'R_Index', [shift_r(p) for p in [(0.027, -0.080, -0.052), (0.023, -0.055, -0.046), (0.013, -0.039, -0.045), (0.002, -0.036, -0.045)]], [0.0084, 0.0076, 0.0068, 0.0058], m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(1, 0, 0.2))
    _add_cyber_finger(objs, 'R_Middle', [shift_r(p) for p in [(0.025, -0.082, -0.070), (0.019, -0.064, -0.073), (-0.002, -0.064, -0.076), (-0.019, -0.074, -0.078)]], [0.0086, 0.0078, 0.0070, 0.0060], m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(0, 1, 0))
    _add_cyber_finger(objs, 'R_Ring', [shift_r(p) for p in [(0.025, -0.088, -0.087), (0.019, -0.070, -0.090), (-0.002, -0.070, -0.093), (-0.019, -0.080, -0.095)]], [0.0082, 0.0074, 0.0066, 0.0056], m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(0, 1, 0))
    _add_cyber_finger(objs, 'R_Pinky', [shift_r(p) for p in [(0.024, -0.094, -0.103), (0.018, -0.078, -0.106), (0.000, -0.078, -0.109), (-0.016, -0.087, -0.111)]], [0.0074, 0.0066, 0.0058, 0.0050], m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(0, 1, 0))
    _add_cyber_finger(objs, 'R_Thumb', [shift_r(p) for p in [(0.014, -0.115, -0.056), (-0.016, -0.105, -0.048), (-0.028, -0.084, -0.038), (-0.030, -0.068, -0.030)]], [0.0102, 0.0090, 0.0080, 0.0068], m_glove, m_grip_tip, m_cyber_plate, m_bore, armor_dir=(-0.6, 0, 1))

    return objs, led_objs, glow_objs


# ============================================================================
# JUNÇÃO, BAKE PBR RÁPIDO 2K/1K E EXPORTAÇÃO GLB (MESHOPT + WEBP Q88)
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


def configure_cycles_bake(samples=4, margin=6):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.render.bake.margin = margin
    scene.render.bake.margin_type = 'EXTEND'
    scene.view_settings.view_transform = 'Standard'


def _attach_bake_target(obj, img):
    nodes = []
    for slot in obj.material_slots:
        nt = slot.material.node_tree
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        tex.select = True
        nt.nodes.active = tex
        nodes.append((nt, tex))
    return nodes


def _detach_bake_target(nodes):
    for (nt, tex) in nodes:
        nt.nodes.remove(tex)


def _bake_socket(obj, img, socket_name, color_space='sRGB', samples=4):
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


def bake_pbr_package(target_obj, prefix, col_size=2048, map_size=1024, ao_samples=10):
    bpy.ops.object.select_all(action='DESELECT')
    target_obj.select_set(True)
    bpy.context.view_layer.objects.active = target_obj
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(52.0), island_margin=0.006, area_weight=0.65)
    bpy.ops.object.mode_set(mode='OBJECT')

    img_col = bpy.data.images.new(f'{prefix}BaseColor', width=col_size, height=col_size, alpha=False)
    print(f'Assando {prefix} BaseColor {col_size}x{col_size}...', flush=True)
    _bake_socket(target_obj, img_col, 'Base Color', color_space='sRGB', samples=4)
    img_col.pack()

    img_nrm = bpy.data.images.new(f'{prefix}Normal', width=map_size, height=map_size, alpha=False)
    img_nrm.colorspace_settings.name = 'Non-Color'
    print(f'Assando {prefix} Normal Map {map_size}x{map_size}...', flush=True)
    configure_cycles_bake(samples=6)
    bpy.context.scene.render.bake.normal_space = 'TANGENT'
    nrm_t = _attach_bake_target(target_obj, img_nrm)
    bpy.ops.object.bake(type='NORMAL')
    _detach_bake_target(nrm_t)
    img_nrm.pack()

    img_ao = bpy.data.images.new(f'{prefix}TmpAO', width=map_size, height=map_size, alpha=False)
    img_ao.colorspace_settings.name = 'Non-Color'
    print(f'Assando {prefix} AO/Rough/Metal {map_size}x{map_size}...', flush=True)
    configure_cycles_bake(samples=ao_samples)
    ao_t = _attach_bake_target(target_obj, img_ao)
    bpy.ops.object.bake(type='AO')
    _detach_bake_target(ao_t)

    img_r = bpy.data.images.new(f'{prefix}TmpRough', width=map_size, height=map_size, alpha=False)
    img_m = bpy.data.images.new(f'{prefix}TmpMetal', width=map_size, height=map_size, alpha=False)
    _bake_socket(target_obj, img_r, 'Roughness', color_space='Non-Color', samples=4)
    _bake_socket(target_obj, img_m, 'Metallic', color_space='Non-Color', samples=2)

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


def export_glb(objs, out_path, image_quality=88):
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
        export_image_quality=image_quality,
        export_meshopt_compression_enable=True,
        export_materials='EXPORT',
    )
