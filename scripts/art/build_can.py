# Gera a arma Lata (public/models/can.glb — lançador tubular com lata spray visível na janela!):
# - Orientação correta garantida: +Y = boca do lançador para frente (longe da câmera), -Y = culatra/coronha.
# - Tubo lançador oco 32 lados com recorte lateral/superior revelando a lata de tinta spray carregada dentro,
#   boca alargada com aletas, empunhadura vertical frontal, mira lateral curva, bobina/cabo e grafites 2048.
# Uso: blender -b --python scripts/art/build_can.py
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from weapon_common import (
    OUT_DIR,
    clear_scene,
    extrude_profile_xz,
    extrude_profile_yz,
    make_loft_y,
    make_box,
    make_cyl_axis,
    make_lathe_y,
    make_hollow_tube_y,
    make_torus_y,
    make_tube_curve,
    make_socket_screw_x,
    make_curved_connector,
    make_weapon_materials,
    build_decal_atlas_material,
    make_projected_decal_card,
    make_cylindrical_decal_wrap,
    build_fps_hands,
    join_objects,
    bake_pbr_package,
    export_glb,
)

OUT_GLB = os.path.join(OUT_DIR, 'can.glb')


def build_can_geometry():
    M = make_weapon_materials(neon_rgb=(1.0, 0.56, 0.08))
    body_objs = []
    glass_objs = []
    neon_objs = []

    TUBE_Z = 0.032

    # --- 1. TUBO LANÇADOR DE CALIBRE LARGO (32 LADOS, +Y = BOCA PARA FRENTE!) ---
    # Seção traseira da culatra fechada (-0.165..-0.020) com tampa chanfrada e trava de latão
    body_objs.append(make_hollow_tube_y('CanTubeRear', 0.056, 0.045, -0.162, -0.018, 32, (0.0, TUBE_Z), M['gunmetal'], bevel=0.0014))
    body_objs.append(make_cyl_axis('CanBreechCap', 0.057, 0.052, 0.024, 32, (0.0, -0.172, TUBE_Z), M['alloy'], axis='Y', bevel=0.0022))
    body_objs.append(make_cyl_axis('CanBreechLatch', 0.014, 0.014, 0.018, 24, (-0.056, -0.146, TUBE_Z + 0.008), M['brass'], axis='X', bevel=0.0012))

    # Seção central com JANELA ABERTA no quadrante esquerdo-superior (115°..285° recortado -> mostra a LATA dentro!)
    body_objs.append(
        make_hollow_tube_y(
            'CanTubeWindow',
            0.056,
            0.045,
            -0.018,
            0.178,
            24,
            (0.0, TUBE_Z),
            M['gunmetal'],
            ang_cut_deg=(-85.0, 112.0),
            bevel=0.0014,
        )
    )
    # Barras metálicas de reforço emoldurando a janela da lata (não tapam a lata!)
    body_objs.append(make_cyl_axis('CanWindowRingBack', 0.060, 0.060, 0.016, 32, (0.0, -0.016, TUBE_Z), M['alloy'], axis='Y', bevel=0.0014))
    body_objs.append(make_cyl_axis('CanWindowRingFront', 0.060, 0.060, 0.016, 32, (0.0, 0.178, TUBE_Z), M['alloy'], axis='Y', bevel=0.0014))

    # Seção frontal do tubo lançador (+0.178..+0.425) + boca alargada com aletas defletoras!
    body_objs.append(make_hollow_tube_y('CanTubeFront', 0.055, 0.045, 0.178, 0.420, 32, (0.0, TUBE_Z), M['gunmetal'], bevel=0.0014))
    body_objs.append(make_cyl_axis('CanFrontBrassCollar', 0.059, 0.059, 0.016, 32, (0.0, 0.378, TUBE_Z), M['brass'], axis='Y', bevel=0.0012))
    # Boca frontal alargada (+Y) com interior escuro profundo (impossível confundir frente e trás!)
    muzzle_prof = [
        (0.055, 0.000), (0.062, 0.012), (0.066, 0.036), (0.063, 0.048),
        (0.050, 0.048), (0.046, 0.022),
    ]
    body_objs.append(make_lathe_y('CanMuzzleBell', muzzle_prof, 32, (0.0, 0.412, TUBE_Z), M['alloy'], cap_front=False, cap_back=False))
    body_objs.append(make_cyl_axis('CanInnerBore', 0.0445, 0.0445, 0.12, 28, (0.0, 0.365, TUBE_Z), M['bore'], axis='Y', bevel=0.0))
    for ang_deg in (45, 135, 225, 315):
        a = math.radians(ang_deg)
        fx, fz = math.cos(a) * 0.062, TUBE_Z + math.sin(a) * 0.062
        body_objs.append(make_box(f'CanMuzzleFin_{ang_deg}', (0.014, 0.048, 0.006), (fx, 0.426, fz), M['steel'], rot_xyz=(0.0, -a, 0.0), bevel=0.0012))

    # --- 2. LATA DE SPRAY DE TINTA VISÍVEL CARREGADA DENTRO DA JANELA! ---
    can_prof = [
        (0.001, 0.000), (0.033, 0.002), (0.037, 0.008), (0.037, 0.132),
        (0.035, 0.144), (0.024, 0.158), (0.014, 0.166), (0.014, 0.172),
    ]
    body_objs.append(make_lathe_y('LoadedSprayCanBody', can_prof, 32, (0.0, -0.005, TUBE_Z), M['can_body']))
    # Cúpula superior metálica prateada + bico/válvula spray da lata apontando para frente (+Y)
    dome_prof = [(0.036, 0.000), (0.025, 0.016), (0.014, 0.024), (0.014, 0.030)]
    body_objs.append(make_lathe_y('LoadedCanDome', dome_prof, 32, (0.0, 0.132, TUBE_Z), M['steel']))
    body_objs.append(make_cyl_axis('LoadedCanNozzle', 0.0085, 0.0075, 0.014, 24, (0.0, 0.168, TUBE_Z), M['polymer'], axis='Y', bevel=0.0010))
    body_objs.append(make_cyl_axis('LoadedCanBaseRim', 0.038, 0.038, 0.007, 32, (0.0, -0.002, TUBE_Z), M['steel'], axis='Y', bevel=0.0008))

    # --- 3. CHASSI INFERIOR + EMPUNHADURA VERTICAL FRONTAL + CABO/GATILHO + CORONHA ---
    chassis_sections = [
        (-0.156, [(-0.024, -0.036), (-0.032, -0.016), (-0.030, 0.006), (0.030, 0.006), (0.032, -0.016), (0.024, -0.036)]),
        (0.060,  [(-0.026, -0.040), (-0.034, -0.016), (-0.032, 0.006), (0.032, 0.006), (0.034, -0.016), (0.026, -0.040)]),
        (0.285,  [(-0.022, -0.034), (-0.030, -0.014), (-0.028, 0.004), (0.028, 0.004), (0.030, -0.014), (0.022, -0.034)]),
    ]
    body_objs.append(make_loft_y('CanLowerChassis', chassis_sections, M['alloy'], bevel=0.0020, bevel_segs=3))

    # Empunhadura vertical tática frontal (mão esquerda segura firme aqui!)
    body_objs.append(make_cyl_axis('CanForegripMount', 0.022, 0.020, 0.018, 24, (0.0, 0.212, -0.034), M['gunmetal'], axis='Z', bevel=0.0016))
    body_objs.append(make_cyl_axis('CanForegripPost', 0.017, 0.019, 0.092, 24, (0.0, 0.212, -0.082), M['rubber'], axis='Z', bevel=0.0026))
    body_objs.append(make_cyl_axis('CanForegripCap', 0.020, 0.018, 0.012, 24, (0.0, 0.212, -0.128), M['alloy'], axis='Z', bevel=0.0014))

    # Empunhadura traseira ergonômica + guarda-mato + gatilho curvo (mão direita)
    body_objs.append(
        extrude_profile_yz(
            'CanPistolGrip',
            [(-0.070, -0.028), (-0.114, -0.028), (-0.126, -0.060), (-0.144, -0.150), (-0.100, -0.156), (-0.088, -0.118), (-0.080, -0.080), (-0.074, -0.048)],
            0.035,
            M['polymer'],
            bevel=0.0034,
            bevel_segs=3,
        )
    )
    body_objs.append(make_box('CanGripTape', (0.040, 0.044, 0.032), (0.0, -0.112, -0.098), M['hazard'], rot_xyz=(-0.24, 0.0, 0.0), bevel=0.0024, bevel_segs=3))
    body_objs.append(make_tube_curve('CanTriggerGuard', [(0.0, -0.074, -0.032), (0.0, -0.064, -0.072), (0.0, -0.028, -0.076), (0.0, 0.002, -0.068), (0.0, 0.010, -0.034)], 0.0038, M['alloy'], res=18, bev_res=5))
    body_objs.append(extrude_profile_yz('CanTrigger', [(-0.038, -0.032), (-0.033, -0.032), (-0.038, -0.048), (-0.037, -0.062), (-0.043, -0.063), (-0.045, -0.048)], 0.0065, M['steel'], bevel=0.0012))

    # Apoio compacto de ombro atrás da culatra
    body_objs.append(
        extrude_profile_yz(
            'CanRearBrace',
            [(-0.160, 0.030), (-0.238, 0.024), (-0.246, -0.048), (-0.218, -0.056), (-0.194, -0.022), (-0.156, -0.024)],
            0.042,
            M['polymer'],
            bevel=0.0030,
            bevel_segs=3,
        )
    )
    body_objs.append(make_box('CanButtpad', (0.047, 0.018, 0.082), (0.0, -0.248, -0.014), M['rubber'], bevel=0.0030, bevel_segs=3))
    body_objs.append(make_box('CanRearTape', (0.047, 0.028, 0.044), (0.0, -0.214, -0.006), M['hazard'], rot_xyz=(-0.06, 0.04, 0.0), bevel=0.0024, bevel_segs=3))

    # --- 4. MIRA LATERAL CURVA DE LANÇADOR + BOBINA DE IGNIÇÃO + CABO TRANÇADO ---
    body_objs.append(make_box('CanSightArm', (0.038, 0.042, 0.010), (-0.046, -0.072, 0.066), M['alloy'], rot_xyz=(0.0, 0.35, 0.0), bevel=0.0016))
    sight_arch = [
        (-0.084, 0.064), (-0.086, 0.086), (-0.078, 0.102), (-0.064, 0.106), (-0.052, 0.102), (-0.044, 0.086), (-0.046, 0.064),
        (-0.052, 0.064), (-0.050, 0.084), (-0.058, 0.096), (-0.072, 0.096), (-0.080, 0.084), (-0.078, 0.064),
    ]
    body_objs.append(extrude_profile_xz('CanSightArch', sight_arch, 0.032, M['gunmetal'], y_offset=-0.072, bevel=0.0014, bevel_segs=3))
    body_objs.append(make_cyl_axis('CanSightDial', 0.0065, 0.0065, 0.008, 20, (-0.065, -0.072, 0.110), M['brass'], axis='Z', bevel=0.0008))
    glass_objs.append(make_box('CanSightGlass', (0.028, 0.0022, 0.026), (-0.065, -0.072, 0.082), M['glass'], bevel=0.0))

    # Bobina de ignição no topo traseiro + cabo curvo em conectores de latão
    body_objs.append(make_box('CanCoilBase', (0.034, 0.078, 0.012), (0.0, -0.092, 0.092), M['alloy'], bevel=0.0016))
    body_objs.append(make_cyl_axis('CanCoilCore', 0.009, 0.009, 0.072, 24, (0.0, -0.092, 0.104), M['gunmetal'], axis='Y', bevel=0.0010))
    for i in range(5):
        body_objs.append(make_torus_y(f'CanCopper_{i}', 0.014, 0.0038, 28, 12, (0.0, -0.116 + i * 0.012, 0.104), M['copper']))
    body_objs.extend(make_curved_connector('CanConnA', (-0.018, -0.070, 0.102), M['brass'], M['steel'], axis='X', sign=-1))
    body_objs.extend(make_curved_connector('CanConnB', (-0.032, 0.194, -0.012), M['brass'], M['steel'], axis='X', sign=-1))
    body_objs.append(
        make_tube_curve(
            'CanIgnCable',
            [(-0.026, -0.070, 0.102), (-0.062, -0.030, 0.088), (-0.066, 0.088, 0.014), (-0.056, 0.168, -0.014), (-0.041, 0.194, -0.012)],
            0.0046,
            M['rubber'],
            res=20,
            bev_res=5,
        )
    )

    for idx, loc in enumerate([(-0.034, -0.120, -0.012), (-0.034, 0.040, -0.016), (-0.032, 0.165, -0.014), (-0.030, 0.252, -0.014)]):
        body_objs.extend(make_socket_screw_x(f'CanScrew_{idx}', loc, M['steel'], M['bore']))

    # --- 5. PEÇAS NEON DE CARGA (NeonCharge, EXPORTADO POR ÚLTIMO!) ---
    neon_objs.append(make_cyl_axis('NeonCanTopRail', 0.0075, 0.0075, 0.225, 28, (0.0, 0.295, 0.094), M['neon'], axis='Y', bevel=0.0012))
    neon_objs.append(make_torus_y('NeonCanMuzzleRing', 0.060, 0.0038, 32, 12, (0.0, 0.398, TUBE_Z), M['neon']))
    neon_objs.append(make_box('NeonCanWindowEdge', (0.006, 0.180, 0.0065), (-0.049, 0.080, TUBE_Z - 0.032), M['neon'], bevel=0.0012))
    neon_objs.append(make_cyl_axis('NeonCanReticle', 0.0024, 0.0024, 0.003, 20, (-0.065, -0.072, 0.082), M['neon'], axis='Y', bevel=0.0))

    return body_objs, glass_objs, neon_objs


def build_can_decals(body_objs):
    by_name = {o.name: o for o in body_objs}
    TUBE_Z = 0.032
    slots = {
        'caveira':  ('09-caveira-coroa.webp',     8,    8, 660, 660),
        'corre':    ('03-corre-wildstyle.webp', 684,    8, 1350, 560),
        'boca':     ('14-boca-presas.webp',       8,  684, 660, 660),
        'boombox':  ('23-boombox-raios.webp',   684,  684, 660, 660),
        'semfreio': ('07-frase-sem-freio.webp', 1360, 684, 680, 660),
        'subsolo':  ('02-subsolo-throwup.webp',   8, 1360, 1350, 660),
    }
    decal_mat, uv = build_decal_atlas_material('CanDecalMat', slots)
    decal_objs = []
    # Tubo frontal esquerdo: Caveira Coroa + CORRE! (envolvidos cilindricamente de baixo para cima, 100% em pé!)
    decal_objs.append(make_cylindrical_decal_wrap('Decal_CanCaveira', (0.0, TUBE_Z), 0.0558, (0.355, 0.195), (215, 140), uv['caveira'], decal_mat, nu=18, nv=12))
    decal_objs.append(make_cylindrical_decal_wrap('Decal_CanCorre', (0.0, TUBE_Z), 0.0568, (-0.032, -0.148), (212, 138), uv['corre'], decal_mat, nu=16, nv=12))
    # LATA SPRAY VISÍVEL DENTRO DA JANELA: boca com presas neon em pé!
    decal_objs.append(make_cylindrical_decal_wrap('Decal_LoadedCanMouth', (0.0, TUBE_Z), 0.0378, (0.122, 0.012), (215, 118), uv['boca'], decal_mat, nu=16, nv=12))
    # Chassi inferior esquerdo: SEM FREIO + Boombox
    decal_objs.append(make_projected_decal_card('Decal_CanSemFreio', by_name['CanLowerChassis'], 'left', (0.145, -0.025), (-0.032, -0.002), -0.040, uv['semfreio'], decal_mat, nx=14, ny=6))
    decal_objs.append(make_projected_decal_card('Decal_CanBoombox', by_name['CanRearBrace'], 'left', (-0.162, -0.220), (-0.032, 0.022), -0.028, uv['boombox'], decal_mat, nx=10, ny=8))
    # Lado direito do tubo: SUBSOLO
    decal_objs.append(make_cylindrical_decal_wrap('Decal_CanSubsoloR', (0.0, TUBE_Z), 0.0558, (0.195, 0.365), (-35, 40), uv['subsolo'], decal_mat, nu=18, nv=12))
    return decal_objs


def main():
    clear_scene()
    body_objs, glass_objs, neon_objs = build_can_geometry()
    decal_objs = build_can_decals(body_objs)
    # Mão esquerda na empunhadura vertical frontal, mão direita no cabo traseiro
    hand_objs, hand_led_objs, hand_glow_objs = build_fps_hands(l_offset=(0.0, -0.006, -0.028), r_offset=(0.0, -0.008, -0.008), vertical_foregrip=True)

    body_mesh = join_objects(body_objs, 'CanBody')
    decal_mesh = join_objects(decal_objs, 'CanDecals')
    hands_mesh = join_objects(hand_objs, 'CanHands')
    glass_mesh = join_objects(glass_objs, 'CanGlass')
    arm_led_mesh = join_objects(hand_led_objs, 'CyberArmLED')
    arm_glow_mesh = join_objects(hand_glow_objs, 'CyberArmGlow')
    neon_mesh = join_objects(neon_objs, 'CanNeon')

    tri_count = sum(len(p.vertices) - 2 for o in (body_mesh, decal_mesh, hands_mesh, glass_mesh, arm_led_mesh, arm_glow_mesh, neon_mesh) for p in o.data.polygons)
    print(f'Lata modelada: {tri_count} triangulos', flush=True)

    bake_pbr_package(body_mesh, 'Can', col_size=2048, map_size=1024, ao_samples=10)
    bake_pbr_package(hands_mesh, 'CanHands', col_size=1024, map_size=512, ao_samples=8)

    export_glb([body_mesh, decal_mesh, hands_mesh, glass_mesh, arm_led_mesh, arm_glow_mesh, neon_mesh], OUT_GLB, image_quality=88)
    print(f'GLB Lata exportado em {OUT_GLB} ({os.path.getsize(OUT_GLB) / 1024.0:.1f} KB)', flush=True)


if __name__ == '__main__':
    main()
