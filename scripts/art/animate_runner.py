# Rig e ciclos de animacao do Corredor Cyberpunk v2 (LUZ NEGRA) no Blender 5.3 headless.
#
# - Importa a malha estatica base de public/models/corredor.glb (preservando o atlas PBR WebP 2K
#   e os nomes exatos das 14 malhas RunnerHead*, RunnerUpper*, RunnerLegL*, RunnerLegR*).
# - Cria esqueleto humanoide leve (15 ossos) com pesos suaves sem rasgar malha nem vazar entre
#   braco e tronco ou entre as pernas.
# - Adiciona morph target ThickOutline nas 4 cascas de contorno para engrossamento uniforme com a
#   distancia sem deslocar a silhueta durante animacoes.
# - Gera 12 clipes curtos e naturais:
#     Idle, Walk, Run, Jump, Fall, Crouch, CrouchWalk, Slide, WallrunL, WallrunR, Shoot, Die
# - Exporta GLB com compressao Meshopt (meta <= 1,5 MB).
#
# Uso:
#   blender -b --python scripts/art/animate_runner.py
#   blender -b --python scripts/art/animate_runner.py -- --in caminho/base.glb --out public/models/corredor.glb

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, '..', '..'))
DEFAULT_GLB = os.path.join(REPO_ROOT, 'public', 'models', 'corredor.glb')
FPS = 24


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    in_glb = DEFAULT_GLB
    out_glb = DEFAULT_GLB
    i = 0
    while i < len(argv):
        if argv[i] == '--in' and i + 1 < len(argv):
            in_glb = os.path.abspath(argv[i + 1])
            i += 2
        elif argv[i] == '--out' and i + 1 < len(argv):
            out_glb = os.path.abspath(argv[i + 1])
            i += 2
        else:
            i += 1
    return in_glb, out_glb


def smoothstep(edge0, edge1, x):
    if edge1 == edge0:
        return 1.0 if x >= edge1 else 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def strip_existing_rig():
    """Remove qualquer armature/acao anterior para manter o script idempotente."""
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
        for m in list(o.modifiers):
            if m.type == 'ARMATURE':
                o.modifiers.remove(m)
        o.vertex_groups.clear()
        if o.data.shape_keys:
            o.shape_key_clear()
    for o in list(bpy.data.objects):
        if o.type != 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    return meshes


def bake_world_origin(obj):
    """Aplica a translacao do objeto nos vertices, deixando location=(0,0,0) em mundo."""
    mw = obj.matrix_world.copy()
    if mw != Matrix.Identity(4):
        obj.data.transform(mw)
        obj.matrix_world = Matrix.Identity(4)
        obj.data.update()


def build_armature():
    """Cria esqueleto humanoide leve de 15 ossos alinhado a anatomia do corredor v2."""
    arm_data = bpy.data.armatures.new('RunnerArmature')
    arm_obj = bpy.data.objects.new('RunnerArmature', arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')

    # (nome, head, tail, parent, connected)
    specs = [
        ('Hips',      (0.000,  0.000, 0.940), (0.000,  0.000, 1.060), None,        False),
        ('Spine',     (0.000,  0.000, 1.060), (0.000,  0.000, 1.220), 'Hips',      True),
        ('Chest',     (0.000,  0.000, 1.220), (0.000,  0.000, 1.440), 'Spine',     True),
        ('Neck',      (0.000,  0.000, 1.440), (0.000,  0.000, 1.470), 'Chest',     True),
        ('Head',      (0.000,  0.000, 1.470), (0.000,  0.000, 1.780), 'Neck',      True),
        ('UpperArmR', (0.198, -0.008, 1.375), (0.258, -0.028, 1.140), 'Chest',     False),
        ('ForearmR',  (0.258, -0.028, 1.140), (0.208,  0.166, 1.042), 'UpperArmR', True),
        ('UpperArmL', (-0.198, -0.008, 1.375), (-0.258, -0.028, 1.140), 'Chest',   False),
        ('ForearmL',  (-0.258, -0.028, 1.140), (-0.208,  0.166, 1.042), 'UpperArmL', True),
        ('ThighL',    (-0.108,  0.015, 0.940), (-0.115,  0.048, 0.520), 'Hips',    False),
        ('ShinL',     (-0.115,  0.048, 0.520), (-0.118,  0.010, 0.095), 'ThighL',  True),
        ('FootL',     (-0.118,  0.010, 0.095), (-0.118,  0.210, 0.035), 'ShinL',   True),
        ('ThighR',    (0.108, -0.015, 0.940), (0.115,  0.016, 0.520), 'Hips',      False),
        ('ShinR',     (0.115,  0.016, 0.520), (0.118, -0.030, 0.095), 'ThighR',    True),
        ('FootR',     (0.118, -0.030, 0.095), (0.118,  0.170, 0.035), 'ShinR',     True),
    ]

    ebones = {}
    for name, head, tail, parent_name, connected in specs:
        eb = arm_data.edit_bones.new(name)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        eb.use_deform = True
        if parent_name:
            eb.parent = ebones[parent_name]
            eb.use_connect = connected
        ebones[name] = eb

    bpy.ops.object.mode_set(mode='OBJECT')
    return arm_obj


def add_weights(obj, weight_fn):
    """Atribui pesos de pele por vertice usando dicionario {nome_osso: peso} normalizado."""
    vgroups = {}
    for idx, v in enumerate(obj.data.vertices):
        wmap = weight_fn(v.co)
        total = sum(w for w in wmap.values() if w > 1e-5)
        if total <= 1e-6:
            continue
        for bname, w in wmap.items():
            if w <= 1e-5:
                continue
            vg = vgroups.get(bname)
            if vg is None:
                vg = obj.vertex_groups.new(name=bname)
                vgroups[bname] = vg
            vg.add([idx], w / total, 'REPLACE')


def weights_head(_co):
    return {'Head': 1.0}


def weights_leg(side):
    thigh = f'Thigh{side}'
    shin = f'Shin{side}'
    foot = f'Foot{side}'

    def fn(co):
        z = co.z
        # Transicao suave no joelho (z~0.52) e no tornozelo (z~0.11)
        w_knee = smoothstep(0.44, 0.60, z)   # 1 acima do joelho, 0 abaixo
        w_ankle = smoothstep(0.075, 0.145, z) # 1 acima do tornozelo, 0 no pe
        w_thigh = w_knee
        w_shin = (1.0 - w_knee) * w_ankle
        w_foot = (1.0 - w_knee) * (1.0 - w_ankle)
        return {thigh: w_thigh, shin: w_shin, foot: w_foot}

    return fn


def seg_param(p, a, b):
    ab = b - a
    l2 = ab.length_squared
    if l2 < 1e-8:
        return 0.0, (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / l2))
    proj = a + ab * t
    return t, (p - proj).length


def weights_upper(co):
    x, y, z = co.x, co.y, co.z
    ax = abs(x)
    side = 'R' if x >= 0.0 else 'L'

    # Classifica braco vs tronco:
    # - Cinto, bolsas laterais e barra da jaqueta (z <= 0.99) sao 100% tronco/quadril (evita repuxar bolsa).
    # - Antebraco/mao estendem para frente (y > 0.115) com |x| > 0.115 e z > 0.99.
    # - Braco superior fica em |x| > 0.175 (transicao suave no ombro entre 0.175 e 0.215).
    if z <= 0.99:
        arm_w = 0.0
    elif z < 1.24 and y > 0.115 and ax > 0.115:
        arm_w = 1.0
    elif z < 1.24:
        arm_w = smoothstep(0.175, 0.205, ax)
    else:
        # Regiao do ombro/ombreira (z >= 1.24): mistura suave entre peito e ombro
        arm_w = smoothstep(0.178, 0.218, ax)

    torso_w = 1.0 - arm_w

    # Pesos do tronco: Hips (z<=0.96), Spine (0.96..1.20), Chest (z>=1.20)
    w_chest_t = smoothstep(1.14, 1.28, z)
    w_hips_t = 1.0 - smoothstep(0.92, 1.06, z)
    w_spine_t = max(0.0, 1.0 - w_chest_t - w_hips_t)

    # Pesos do braco: UpperArm vs Forearm pela distancia ao cotovelo
    sx = 1.0 if side == 'R' else -1.0
    p_sh = Vector((sx * 0.198, -0.008, 1.375))
    p_el = Vector((sx * 0.258, -0.028, 1.140))
    p_wr = Vector((sx * 0.208,  0.166, 1.042))
    p_hd = Vector((sx * 0.190,  0.265, 1.028))

    _, d_up = seg_param(co, p_sh, p_el)
    _, d_lo = seg_param(co, p_el, p_hd)
    # Mistura suave ao redor do cotovelo
    fore_w = smoothstep(-0.045, 0.045, d_up - d_lo)
    # Garante mao/pulso 100% Forearm
    if y > 0.055 and z < 1.14:
        fore_w = max(fore_w, smoothstep(0.045, 0.095, y))
    up_w = 1.0 - fore_w

    return {
        'Hips': torso_w * w_hips_t,
        'Spine': torso_w * w_spine_t,
        'Chest': torso_w * w_chest_t,
        f'UpperArm{side}': arm_w * up_w,
        f'Forearm{side}': arm_w * fore_w,
    }


def add_outline_morph(obj, extra_inflate=0.024):
    """Adiciona morph target ThickOutline ao longo das normais para engrossar com a distancia."""
    obj.shape_key_add(name='Basis', from_mix=False)
    sk = obj.shape_key_add(name='ThickOutline', from_mix=False)
    sk.value = 0.0

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.normal_update()
    normals = [v.normal.copy() for v in bm.verts]
    bm.free()

    for i, n in enumerate(normals):
        sk.data[i].co = obj.data.vertices[i].co + n * extra_inflate


def add_open_hand_morphs(obj):
    """Adiciona shape keys MaoAbertaL e MaoAbertaR em RunnerUpper para mao aberta plana na corrida na parede."""
    if not obj.data.shape_keys:
        obj.shape_key_add(name='Basis', from_mix=False)

    for side, sx in (('L', -1.0), ('R', 1.0)):
        sk = obj.shape_key_add(name=f'MaoAberta{side}', from_mix=False)
        sk.value = 0.0
        wrist = Vector((sx * 0.208, 0.166, 1.042))
        # Dobra o pulso para tras (~52 deg para fora em direcao a parede) e inclina dedos para frente e cima.
        bend = Euler((math.radians(22.0), math.radians(-sx * 14.0), math.radians(-sx * 48.0)), 'XYZ').to_matrix()

        for i, v in enumerate(obj.data.vertices):
            co = v.co
            if sx * co.x <= 0.125 or co.y <= 0.162 or co.z >= 1.135:
                continue
            w = smoothstep(0.162, 0.186, co.y)
            rel = co - wrist
            # Desdobra dedos fechados para frente (+Y) e achata a palma em um plano fino voltado para fora.
            finger_w = smoothstep(0.045, 0.095, rel.y)
            flat_x = rel.x * (1.0 - 0.52 * w) + sx * (0.010 * finger_w)
            open_y = rel.y + 0.048 * finger_w
            open_z = rel.z + 0.022 * finger_w
            opened = Vector((flat_x, open_y, open_z))
            posed = wrist + (bend @ opened)
            sk.data[i].co = co.lerp(posed, w)


def bind_meshes_to_armature(arm_obj, meshes):
    for o in meshes:
        bake_world_origin(o)
        if o.name.startswith('RunnerHead'):
            add_weights(o, weights_head)
        elif o.name.startswith('RunnerLegL'):
            add_weights(o, weights_leg('L'))
        elif o.name.startswith('RunnerLegR'):
            add_weights(o, weights_leg('R'))
        elif o.name.startswith('RunnerUpper'):
            add_weights(o, weights_upper)
        else:
            add_weights(o, weights_upper)

        if o.name.endswith('Outline'):
            add_outline_morph(o, extra_inflate=0.024)
        if o.name in ('RunnerUpper', 'RunnerUpperOutline'):
            add_open_hand_morphs(o)

        o.parent = arm_obj
        mod = o.modifiers.new(name='Armature', type='ARMATURE')
        mod.object = arm_obj


# ============================================================================
# SISTEMA DE POSE ANATOMICA E GERACAO DOS 12 CLIPES
# ============================================================================
def build_rest_basis(arm_obj):
    return {b.name: b.matrix_local.to_3x3() for b in arm_obj.data.bones}


def reset_pose(arm_obj):
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)


def apply_pose(arm_obj, rest_basis, rot_deg=None, hips_offset=(0.0, 0.0, 0.0)):
    """
    Aplica rotacoes anatomicas (rx, ry, rz) em graus no espaco do personagem (Blender Z-up, +Y frente):
      +rx: perna/braco para frente; tronco inclina para tras (-rx inclina tronco para frente; -rx dobra joelho)
      +ry: inclinacao lateral para direita (+X)
      +rz: giro para esquerda (em torno de +Z)
    """
    reset_pose(arm_obj)
    if rot_deg:
        for bname, (rx, ry, rz) in rot_deg.items():
            pb = arm_obj.pose.bones.get(bname)
            if pb is None:
                continue
            m = rest_basis[bname]
            r_char = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), 'XYZ').to_matrix()
            r_local = m.transposed() @ r_char @ m
            pb.rotation_quaternion = r_local.to_quaternion()

    if hips_offset != (0.0, 0.0, 0.0):
        pb = arm_obj.pose.bones['Hips']
        m = rest_basis['Hips']
        pb.location = m.transposed() @ Vector(hips_offset)


def keyframe_all(arm_obj, frame, bones=None):
    target_bones = arm_obj.pose.bones if bones is None else [arm_obj.pose.bones[b] for b in bones]
    for pb in target_bones:
        pb.keyframe_insert(data_path='rotation_quaternion', frame=frame)
        if pb.name == 'Hips':
            pb.keyframe_insert(data_path='location', frame=frame)


def create_clip(arm_obj, rest_basis, name, n_frames, pose_fn, loop=True, bones=None):
    """Cria uma Action amostrada quadro a quadro e empilha numa trilha NLA."""
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()

    act = bpy.data.actions.new(name=name)
    arm_obj.animation_data.action = act

    # Amostra todos os quadros (0..n_frames) para garantir curvas suaves e sem artefatos de quaterniao
    for f in range(n_frames + 1):
        t = (f / n_frames) if n_frames > 0 else 0.0
        if loop and f == n_frames:
            t = 0.0
        rot_deg, hips_off = pose_fn(t)
        apply_pose(arm_obj, rest_basis, rot_deg, hips_off)
        keyframe_all(arm_obj, f, bones=bones)

    track = arm_obj.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name=name, start=0, action=act)
    strip.action_frame_start = 0
    strip.action_frame_end = n_frames
    # Blender 5.3 slotted actions: associa o slot da acao ao strip NLA se disponivel
    if hasattr(act, 'slots') and len(act.slots) > 0 and hasattr(strip, 'action_slot'):
        strip.action_slot = act.slots[0]

    arm_obj.animation_data.action = None
    reset_pose(arm_obj)


# Postura base do braco da arma (direito): pronto para mirar a frente (+Y), controlado pelo pitch no jogo.
AIM_ARM_R = {
    'UpperArmR': (34.0, -6.0, 10.0),
    'ForearmR':  (28.0, 0.0, 12.0),
}


def pose_idle(t):
    s = math.sin(t * 2.0 * math.pi)
    c = math.cos(t * 2.0 * math.pi)
    rot = {
        'Hips':      (0.0, s * 1.4, c * 1.8),
        'Spine':     (-3.0 + s * 1.2, -s * 0.8, -c * 1.0),
        'Chest':     (-2.0 + s * 1.4, -s * 0.6, 5.0 - c * 1.2),
        'Head':      (4.0 - s * 1.2, 0.0, -5.0 + c * 0.8),
        'UpperArmR': (AIM_ARM_R['UpperArmR'][0] + s * 1.5, AIM_ARM_R['UpperArmR'][1], AIM_ARM_R['UpperArmR'][2]),
        'ForearmR':  (AIM_ARM_R['ForearmR'][0] - s * 1.0, 0.0, AIM_ARM_R['ForearmR'][2]),
        'UpperArmL': (8.0 - s * 1.8, 7.0, -6.0),
        'ForearmL':  (24.0 + s * 1.5, 0.0, -10.0),
        'ThighL':    (7.0, -2.5, 3.0),
        'ShinL':     (-11.0, 0.0, 0.0),
        'FootL':     (4.0, 0.0, 0.0),
        'ThighR':    (-5.0, 2.5, -4.0),
        'ShinR':     (-8.0, 0.0, 0.0),
        'FootR':     (12.0, 0.0, 0.0),
    }
    return rot, (0.0, 0.0, -0.014 + s * 0.006)


def leg_cycle(phase, thigh_fwd, thigh_back, knee_swing, knee_stance, ankle_push):
    """Curva de marcha/corrida natural com elevacao de joelho na fase de balanco e apoio firme."""
    s = math.sin(phase)
    c = math.cos(phase)
    # Balanco da coxa (assimetrico: mais para frente na corrida)
    thigh = s * thigh_fwd if s >= 0 else s * thigh_back
    # Joelho dobra forte durante o balanco (c > 0 quando perna avanca) e leve amortecimento no apoio
    swing = max(0.0, c)
    stance = max(0.0, -c)
    knee = -(knee_swing * (swing ** 1.15) + knee_stance * (stance ** 1.5))
    # Tornozelo: ponta para baixo na impulsao (s < 0), dorsiflexao no ataque do calcanhar (s > 0)
    ankle = -s * ankle_push - knee * 0.25
    return thigh, knee, ankle


def pose_walk(t):
    ph = t * 2.0 * math.pi
    tl, kl, fl = leg_cycle(ph, 24.0, 19.0, 44.0, 12.0, 14.0)
    tr, kr, fr = leg_cycle(ph + math.pi, 24.0, 19.0, 44.0, 12.0, 14.0)
    bob = abs(math.cos(ph)) * 0.026 - 0.022
    sway = math.sin(ph) * 0.018
    twist = math.sin(ph) * 6.0
    rot = {
        'Hips':      (-2.0, -math.sin(ph) * 2.5, twist),
        'Spine':     (-4.0, math.sin(ph) * 1.5, -twist * 0.6),
        'Chest':     (-3.0, math.sin(ph) * 1.0, -twist * 0.7 + 4.0),
        'Head':      (6.0, 0.0, -4.0 + twist * 0.3),
        'UpperArmR': (AIM_ARM_R['UpperArmR'][0] - math.sin(ph) * 4.0, -5.0, 8.0),
        'ForearmR':  (AIM_ARM_R['ForearmR'][0] + math.sin(ph) * 3.0, 0.0, 12.0),
        'UpperArmL': (-math.sin(ph) * 22.0 + 4.0, 6.0, -4.0),
        'ForearmL':  (24.0 + max(0.0, -math.sin(ph)) * 18.0, 0.0, -8.0),
        'ThighL':    (tl, -2.0, 2.0),
        'ShinL':     (kl, 0.0, 0.0),
        'FootL':     (fl, 0.0, 0.0),
        'ThighR':    (tr, 2.0, -2.0),
        'ShinR':     (kr, 0.0, 0.0),
        'FootR':     (fr, 0.0, 0.0),
    }
    return rot, (sway, 0.0, bob)


def pose_run(t):
    ph = t * 2.0 * math.pi
    tl, kl, fl = leg_cycle(ph, 48.0, 34.0, 82.0, 22.0, 24.0)
    tr, kr, fr = leg_cycle(ph + math.pi, 48.0, 34.0, 82.0, 22.0, 24.0)
    bob = abs(math.cos(ph)) * 0.052 - 0.058
    sway = math.sin(ph) * 0.022
    twist = math.sin(ph) * 11.0
    rot = {
        'Hips':      (-6.0, -math.sin(ph) * 3.5, twist),
        'Spine':     (-8.0, math.sin(ph) * 2.0, -twist * 0.65),
        'Chest':     (-6.0, math.sin(ph) * 1.5, -twist * 0.75 + 4.0),
        'Head':      (14.0, 0.0, -4.0 + twist * 0.4),
        'UpperArmR': (AIM_ARM_R['UpperArmR'][0] - math.sin(ph) * 7.0 + 6.0, -6.0, 9.0),
        'ForearmR':  (AIM_ARM_R['ForearmR'][0] + math.sin(ph) * 5.0 + 4.0, 0.0, 12.0),
        'UpperArmL': (-math.sin(ph) * 44.0 + 8.0, 9.0, -6.0),
        'ForearmL':  (42.0 + max(0.0, -math.sin(ph)) * 28.0, 0.0, -10.0),
        'ThighL':    (tl, -2.0, 2.0),
        'ShinL':     (kl, 0.0, 0.0),
        'FootL':     (fl, 0.0, 0.0),
        'ThighR':    (tr, 2.0, -2.0),
        'ShinR':     (kr, 0.0, 0.0),
        'FootR':     (fr, 0.0, 0.0),
    }
    return rot, (sway, 0.02, bob)


def pose_jump(t):
    s = math.sin(t * 2.0 * math.pi)
    rot = {
        'Hips':      (-4.0, 2.0, 6.0),
        'Spine':     (-5.0, 0.0, -3.0),
        'Chest':     (-4.0 + s * 2.0, 0.0, -4.0),
        'Head':      (8.0, 0.0, 0.0),
        'UpperArmR': (AIM_ARM_R['UpperArmR'][0] + 6.0, -6.0, 10.0),
        'ForearmR':  (AIM_ARM_R['ForearmR'][0] + 4.0, 0.0, 12.0),
        'UpperArmL': (28.0 + s * 5.0, 24.0, -14.0),
        'ForearmL':  (36.0 + s * 4.0, 0.0, -10.0),
        'ThighL':    (52.0 + s * 4.0, -5.0, 4.0),
        'ShinL':     (-86.0 - s * 4.0, 0.0, 0.0),
        'FootL':     (-18.0, 0.0, 0.0),
        'ThighR':    (-16.0 - s * 3.0, 4.0, -4.0),
        'ShinR':     (-28.0 + s * 3.0, 0.0, 0.0),
        'FootR':     (-22.0, 0.0, 0.0),
    }
    return rot, (0.0, 0.0, 0.03 + s * 0.01)


def pose_fall(t):
    s = math.sin(t * 2.0 * math.pi)
    c = math.cos(t * 2.0 * math.pi)
    rot = {
        'Hips':      (-8.0, s * 2.0, -4.0),
        'Spine':     (-6.0, 0.0, 2.0),
        'Chest':     (-4.0, 0.0, 3.0),
        'Head':      (10.0, 0.0, 0.0),
        'UpperArmR': (AIM_ARM_R['UpperArmR'][0] + 2.0, -8.0, 8.0),
        'ForearmR':  (AIM_ARM_R['ForearmR'][0], 0.0, 10.0),
        'UpperArmL': (16.0 + s * 6.0, 34.0 + c * 4.0, -16.0),
        'ForearmL':  (26.0 - s * 5.0, 0.0, -12.0),
        'ThighL':    (30.0 + s * 5.0, -6.0, 5.0),
        'ShinL':     (-48.0 - s * 6.0, 0.0, 0.0),
        'FootL':     (-10.0, 0.0, 0.0),
        'ThighR':    (14.0 - s * 5.0, 6.0, -5.0),
        'ShinR':     (-34.0 + s * 6.0, 0.0, 0.0),
        'FootR':     (-14.0, 0.0, 0.0),
    }
    return rot, (0.0, 0.0, 0.015)


def pose_crouch(t):
    s = math.sin(t * 2.0 * math.pi)
    # Quadril abaixa ~0.50 m -> topo do capacete fica ~1.10..1.18 m (PLAYER.CROUCH_HEIGHT = 1.10)
    rot = {
        'Hips':      (-16.0, 0.0, 6.0),
        'Spine':     (-12.0 + s * 1.0, 0.0, -3.0),
        'Chest':     (-8.0 + s * 1.2, 0.0, 4.0),
        'Head':      (28.0 - s * 1.0, 0.0, -6.0),
        'UpperArmR': (AIM_ARM_R['UpperArmR'][0] + 22.0, -8.0, 10.0),
        'ForearmR':  (AIM_ARM_R['ForearmR'][0] + 10.0, 0.0, 12.0),
        'UpperArmL': (24.0, 12.0, -8.0),
        'ForearmL':  (44.0, 0.0, -14.0),
        'ThighL':    (74.0, -8.0, 6.0),
        'ShinL':     (-108.0, 0.0, 0.0),
        'FootL':     (36.0, 0.0, 0.0),
        'ThighR':    (46.0, 8.0, -8.0),
        'ShinR':     (-102.0, 0.0, 0.0),
        'FootR':     (54.0, 0.0, 0.0),
    }
    return rot, (0.0, -0.02, -0.44 + s * 0.008)


def pose_crouch_walk(t):
    ph = t * 2.0 * math.pi
    s = math.sin(ph)
    c = math.cos(ph)
    rot = {
        'Hips':      (-18.0, -s * 3.0, s * 6.0),
        'Spine':     (-12.0, s * 1.5, -s * 3.0),
        'Chest':     (-8.0, s * 1.0, 4.0 - s * 3.0),
        'Head':      (30.0, 0.0, -4.0),
        'UpperArmR': (AIM_ARM_R['UpperArmR'][0] + 22.0 - s * 4.0, -8.0, 10.0),
        'ForearmR':  (AIM_ARM_R['ForearmR'][0] + 10.0, 0.0, 12.0),
        'UpperArmL': (22.0 - s * 14.0, 12.0, -8.0),
        'ForearmL':  (42.0 + max(0.0, -s) * 10.0, 0.0, -14.0),
        'ThighL':    (66.0 + s * 18.0, -7.0, 5.0),
        'ShinL':     (-102.0 - max(0.0, c) * 18.0, 0.0, 0.0),
        'FootL':     (36.0 - s * 10.0, 0.0, 0.0),
        'ThighR':    (66.0 - s * 18.0, 7.0, -5.0),
        'ShinR':     (-102.0 - max(0.0, -c) * 18.0, 0.0, 0.0),
        'FootR':     (36.0 + s * 10.0, 0.0, 0.0),
    }
    return rot, (s * 0.02, -0.02, -0.43 + abs(c) * 0.024)


def pose_slide(t):
    s = math.sin(t * 2.0 * math.pi)
    # Deslize estilo FPS/beisebol: quadril baixo (-0.42 m), tronco bem erguido (nada de deitado),
    # perna esquerda esticada a frente em diagonal ate o chao, joelho direito dobrado por baixo,
    # cabeca olhando para a frente e mao esquerda livre perto do piso.
    rot = {
        'Hips':      (8.0, -4.0, -8.0),
        'Spine':     (-6.0 + s * 1.0, 2.0, 4.0),
        'Chest':     (-6.0, 2.0, 4.0),
        'Head':      (4.0, 0.0, -2.0),
        'UpperArmR': (AIM_ARM_R['UpperArmR'][0], -5.0, 10.0),
        'ForearmR':  (AIM_ARM_R['ForearmR'][0] + 4.0, 0.0, 10.0),
        'UpperArmL': (-14.0 + s * 2.0, 28.0, -14.0),
        'ForearmL':  (14.0, 0.0, -8.0),
        'ThighL':    (60.0 + s * 1.5, -4.0, 4.0),
        'ShinL':     (-14.0, 0.0, 0.0),
        'FootL':     (-16.0, 0.0, 0.0),
        'ThighR':    (14.0, 14.0, -16.0),
        'ShinR':     (-104.0, 0.0, 0.0),
        'FootR':     (-22.0, 0.0, 0.0),
    }
    return rot, (0.0, -0.04, -0.42 + s * 0.008)


def make_wallrun_pose(wall_side):
    """wall_side='L' (parede a esquerda -> inclina para direita +ry); 'R' (parede a direita -> -ry)."""
    tilt_sign = 1.0 if wall_side == 'L' else -1.0

    def fn(t):
        ph = t * 2.0 * math.pi
        tl, kl, fl = leg_cycle(ph, 48.0, 32.0, 86.0, 22.0, 24.0)
        tr, kr, fr = leg_cycle(ph + math.pi, 48.0, 32.0, 86.0, 22.0, 24.0)
        bob = abs(math.cos(ph)) * 0.040 - 0.040
        twist = math.sin(ph) * 10.0
        # Inclinacao realista (~18 deg) mantendo o ombro do lado da parede a ~0,35-0,45 m da face.
        rot = {
            'Hips':      (-8.0, tilt_sign * 18.0, twist),
            'Spine':     (-5.0, -tilt_sign * 3.0, -twist * 0.6),
            'Chest':     (-4.0, -tilt_sign * 3.0, -twist * 0.6 + 4.0),
            'Head':      (11.0, -tilt_sign * 10.0, -4.0),
            'UpperArmR': (AIM_ARM_R['UpperArmR'][0] + 6.0 - math.sin(ph) * 5.0, -tilt_sign * 6.0, 10.0),
            'ForearmR':  (AIM_ARM_R['ForearmR'][0] + 4.0, 0.0, 12.0),
            'UpperArmL': (18.0 - math.sin(ph) * 20.0, 28.0 if wall_side == 'L' else 14.0, -10.0),
            'ForearmL':  (30.0 + max(0.0, -math.sin(ph)) * 16.0, 0.0, -12.0),
            'ThighL':    (tl, -3.0, 3.0),
            'ShinL':     (kl, 0.0, 0.0),
            'FootL':     (fl, 0.0, 0.0),
            'ThighR':    (tr, 3.0, -3.0),
            'ShinR':     (kr, 0.0, 0.0),
            'FootR':     (fr, 0.0, 0.0),
        }
        return rot, (-tilt_sign * 0.02, 0.02, bob)

    return fn


def pose_shoot(t):
    """Coice curto de disparo no braco direito e parte superior do tronco (0.25s)."""
    # Impulso rapido ate t=0.22, retorno elastico suave ate t=1.0
    if t < 0.22:
        k = smoothstep(0.0, 0.22, t)
    else:
        k = 1.0 - smoothstep(0.22, 1.0, t)
    rot = {
        'Chest':     (4.0 * k, 0.0, -5.0 * k),
        'UpperArmR': (AIM_ARM_R['UpperArmR'][0] + 18.0 * k, -6.0 - 4.0 * k, 10.0 - 6.0 * k),
        'ForearmR':  (AIM_ARM_R['ForearmR'][0] + 16.0 * k, 0.0, 12.0),
    }
    return rot, (0.0, 0.0, 0.0)


def pose_die(t):
    """Queda natural ao morrer: impacto -> joelhos cedem -> corpo cai de costas no chao."""
    p1 = smoothstep(0.0, 0.35, t)   # recuo inicial e joelhos cedendo
    p2 = smoothstep(0.28, 0.82, t)  # queda de costas no piso
    p3 = smoothstep(0.75, 1.0, t)   # acomodacao final no chao

    hips_z = -0.22 * p1 - 0.58 * p2 - 0.02 * p3
    hips_y = -0.10 * p1 - 0.26 * p2
    hips_pitch = 16.0 * p1 + 72.0 * p2  # cai para tras (88 deg)

    rot = {
        'Hips':      (hips_pitch, 8.0 * p2, -12.0 * p2),
        'Spine':     (8.0 * p1 - 6.0 * p2, -4.0 * p2, 4.0 * p2),
        'Chest':     (10.0 * p1 - 10.0 * p2, -4.0 * p2, 6.0 * p2),
        'Head':      (14.0 * p1 - 18.0 * p2 + 6.0 * p3, 8.0 * p2, 14.0 * p2),
        'UpperArmR': (28.0 - 38.0 * p2, -18.0 - 32.0 * p2, 10.0 - 26.0 * p2),
        'ForearmR':  (24.0 - 16.0 * p2, 0.0, 8.0),
        'UpperArmL': (10.0 - 28.0 * p2, 14.0 + 36.0 * p2, -8.0 + 22.0 * p2),
        'ForearmL':  (22.0 - 12.0 * p2, 0.0, -10.0),
        'ThighL':    (18.0 * p1 - 24.0 * p2, -8.0 * p2, 10.0 * p2),
        'ShinL':     (-48.0 * p1 + 30.0 * p2, 0.0, 0.0),
        'FootL':     (-16.0 * p2, 0.0, 0.0),
        'ThighR':    (10.0 * p1 - 16.0 * p2, 10.0 * p2, -8.0 * p2),
        'ShinR':     (-38.0 * p1 + 14.0 * p2, 0.0, 0.0),
        'FootR':     (-18.0 * p2, 0.0, 0.0),
    }
    return rot, (0.04 * p2, hips_y, hips_z)


def build_all_clips(arm_obj):
    bpy.context.scene.render.fps = FPS
    rest_basis = build_rest_basis(arm_obj)

    clips = [
        ('Idle',       32, pose_idle,                True,  None),
        ('Walk',       20, pose_walk,                True,  None),
        ('Run',        14, pose_run,                 True,  None),
        ('Jump',       12, pose_jump,                True,  None),
        ('Fall',       14, pose_fall,                True,  None),
        ('Crouch',     28, pose_crouch,              True,  None),
        ('CrouchWalk', 18, pose_crouch_walk,         True,  None),
        ('Slide',      14, pose_slide,               True,  None),
        ('WallrunL',   12, make_wallrun_pose('L'),   True,  None),
        ('WallrunR',   12, make_wallrun_pose('R'),   True,  None),
        ('Shoot',       7, pose_shoot,               False, ['Chest', 'UpperArmR', 'ForearmR']),
        ('Die',        18, pose_die,                 False, None),
    ]

    for name, n_frames, fn, loop, bones in clips:
        create_clip(arm_obj, rest_basis, name, n_frames, fn, loop=loop, bones=bones)
    print(f'Clipes criados ({len(clips)}): {[c[0] for c in clips]}')


def export_animated_glb(arm_obj, meshes, out_path):
    bpy.ops.object.select_all(action='DESELECT')
    arm_obj.select_set(True)
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_all_influences=False,
        export_morph=True,
        export_morph_normal=False,
        export_animations=True,
        export_animation_mode='NLA_TRACKS',
        export_force_sampling=True,
        export_frame_step=1,
        export_optimize_animation_size=True,
        export_optimize_animation_keep_anim_armature=True,
        export_image_format='WEBP',
        export_image_quality=84,
        export_meshopt_compression_enable=True,
        export_materials='EXPORT',
    )


def main():
    in_glb, out_glb = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=in_glb)

    meshes = strip_existing_rig()
    print(f'Malhas importadas: {len(meshes)}')
    arm_obj = build_armature()
    bind_meshes_to_armature(arm_obj, meshes)
    build_all_clips(arm_obj)
    export_animated_glb(arm_obj, meshes, out_glb)
    size_kb = os.path.getsize(out_glb) / 1024.0
    print(f'GLB animado exportado em {out_glb} ({size_kb:.1f} KB)')


if __name__ == '__main__':
    main()
