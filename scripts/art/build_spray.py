# Gera a arma Spray de Tinta (public/models/spray.glb) no padrão aprovado do Rifle v8:
# - Geometria esculpida curva: tanque cilíndrico pressurizado com gaiola, mangueira trançada curva
#   em conectores de latão, mostrador analógico de pressão com vidro, bico difusor usinado e bomba tática.
# - Metal PBR 2K (Poly Haven CC0) + atlas direto 2048x2048 de grafites nítidos + braços cyberpunk neon.
# Uso: blender -b --python scripts/art/build_spray.py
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
    make_torus_y,
    make_tube_curve,
    make_socket_screw_x,
    make_curved_connector,
    make_weapon_materials,
    make_pressure_gauge_rgba,
    build_decal_atlas_material,
    make_projected_decal_card,
    make_cylindrical_decal_wrap,
    make_disc_decal,
    build_fps_hands,
    join_objects,
    bake_pbr_package,
    export_glb,
)

OUT_GLB = os.path.join(OUT_DIR, 'spray.glb')


def build_spray_geometry():
    M = make_weapon_materials(neon_rgb=(1.0, 0.25, 0.85))
    body_objs = []
    glass_objs = []
    neon_objs = []

    # --- 1. CORPO PRINCIPAL ROBUSTO (CHAMFERED LOFT) + CHAPA LATERAL ESQUERDA ---
    recv_sections = [
        (-0.150, [(-0.024, -0.010), (-0.029, 0.008), (-0.028, 0.038), (-0.017, 0.054), (0.017, 0.054), (0.028, 0.038), (0.029, 0.008), (0.024, -0.010)]),
        (-0.118, [(-0.028, -0.018), (-0.033, 0.006), (-0.032, 0.042), (-0.019, 0.060), (0.019, 0.060), (0.032, 0.042), (0.033, 0.006), (0.028, -0.018)]),
        (0.060,  [(-0.028, -0.018), (-0.033, 0.006), (-0.032, 0.042), (-0.019, 0.060), (0.019, 0.060), (0.032, 0.042), (0.033, 0.006), (0.028, -0.018)]),
        (0.132,  [(-0.025, -0.016), (-0.030, 0.006), (-0.029, 0.038), (-0.017, 0.052), (0.017, 0.052), (0.029, 0.038), (0.030, 0.006), (0.025, -0.016)]),
    ]
    body_objs.append(make_loft_y('SprayReceiver', recv_sections, M['gunmetal'], bevel=0.0020, bevel_segs=3))

    body_objs.append(
        extrude_profile_yz(
            'SpraySidePlateL',
            [(-0.116, -0.010), (-0.106, 0.042), (0.114, 0.040), (0.122, 0.020), (0.116, -0.012), (-0.092, -0.016)],
            0.008,
            M['alloy'],
            x_offset=-0.0335,
            bevel=0.0018,
            bevel_segs=3,
        )
    )
    # Janela lateral direita + válvula de escape metálica + pinos de desmontagem
    body_objs.append(make_box('SprayPortR', (0.006, 0.064, 0.022), (0.031, 0.015, 0.022), M['bore'], bevel=0.0010))
    body_objs.append(make_cyl_axis('SprayReliefValve', 0.009, 0.0075, 0.020, 24, (0.034, -0.065, 0.024), M['brass'], axis='X', bevel=0.0010))
    body_objs.append(make_cyl_axis('SprayPinRear', 0.0056, 0.0056, 0.066, 24, (0.0, -0.106, -0.008), M['steel'], axis='X', bevel=0.0008))
    body_objs.append(make_cyl_axis('SprayPinFront', 0.0056, 0.0056, 0.066, 24, (0.0, 0.098, -0.008), M['steel'], axis='X', bevel=0.0008))

    # --- 2. GUARDA-MÃO VENTILADO + BICO DIFUSOR INDUSTRIAL LARGO (32 LADOS) ---
    shroud_sections = [
        (0.128, [(-0.022, -0.016), (-0.030, 0.004), (-0.030, 0.034), (-0.018, 0.048), (0.018, 0.048), (0.030, 0.034), (0.030, 0.004), (0.022, -0.016)]),
        (0.245, [(-0.020, -0.014), (-0.027, 0.004), (-0.027, 0.032), (-0.016, 0.045), (0.016, 0.045), (0.027, 0.032), (0.027, 0.004), (0.020, -0.014)]),
        (0.278, [(-0.017, -0.010), (-0.023, 0.006), (-0.023, 0.028), (-0.014, 0.038), (0.014, 0.038), (0.023, 0.028), (0.023, 0.006), (0.017, -0.010)]),
    ]
    body_objs.append(make_loft_y('SprayShroud', shroud_sections, M['gunmetal'], bevel=0.0020, bevel_segs=3))
    for i in range(3):
        yy = 0.156 + i * 0.036
        body_objs.append(make_box(f'SprayVentL_{i}', (0.062, 0.022, 0.010), (0.0, yy, 0.018), M['bore'], bevel=0.0008))
    body_objs.append(make_cyl_axis('SprayInnerBarrel', 0.0165, 0.0165, 0.18, 28, (0.0, 0.215, 0.018), M['steel'], axis='Y', bevel=0.0))

    # Bico difusor industrial alargado com anéis de latão e aletas atomizadoras
    nozzle_profile = [
        (0.017, 0.000), (0.022, 0.008), (0.022, 0.022), (0.019, 0.026),
        (0.024, 0.048), (0.028, 0.072), (0.030, 0.096), (0.028, 0.106),
        (0.023, 0.106), (0.020, 0.088),
    ]
    body_objs.append(make_lathe_y('SprayNozzleBell', nozzle_profile, 32, (0.0, 0.275, 0.018), M['gunmetal'], cap_front=False))
    body_objs.append(make_cyl_axis('SprayNozzleBrass', 0.0235, 0.0235, 0.016, 32, (0.0, 0.292, 0.018), M['brass'], axis='Y', bevel=0.0012))
    body_objs.append(make_cyl_axis('SprayNozzleBore', 0.0185, 0.0185, 0.032, 28, (0.0, 0.365, 0.018), M['bore'], axis='Y', bevel=0.0))
    for ang_deg in (0, 90, 180, 270):
        import math
        a = math.radians(ang_deg)
        fx, fz = math.cos(a) * 0.027, 0.018 + math.sin(a) * 0.027
        rot_y = -a
        body_objs.append(make_box(f'SprayNozzleFin_{ang_deg}', (0.011, 0.046, 0.005), (fx, 0.348, fz), M['alloy'], rot_xyz=(0.0, rot_y, 0.0), bevel=0.0012))

    # --- 3. TANQUE DE TINTA CILÍNDRICO PRESSURIZADO + BOMBA TÁTICA + GAIOLA ---
    tank_profile = [
        (0.001, 0.000), (0.022, 0.006), (0.033, 0.020), (0.036, 0.036),
        (0.036, 0.228), (0.033, 0.246), (0.022, 0.258), (0.001, 0.264),
    ]
    body_objs.append(make_lathe_y('SprayPaintTank', tank_profile, 32, (0.0, -0.012, -0.062), M['painted_tank']))
    # Anéis metálicos de fixação do tanque ao corpo + válvula inferior de latão
    for ty in (0.032, 0.145, 0.215):
        body_objs.append(make_cyl_axis(f'TankRing_{ty}', 0.0395, 0.0395, 0.014, 32, (0.0, ty, -0.062), M['alloy'], axis='Y', bevel=0.0014))
        body_objs.append(make_box(f'TankBridge_{ty}', (0.034, 0.014, 0.030), (0.0, ty, -0.022), M['gunmetal'], bevel=0.0016))
    body_objs.append(make_cyl_axis('TankFrontValve', 0.012, 0.009, 0.022, 24, (0.0, 0.256, -0.062), M['brass'], axis='Y', bevel=0.0010))
    # Punho de bomba (pump forend) anatômico envolto na frente do tanque para a mão esquerda
    body_objs.append(make_cyl_axis('SprayPumpGrip', 0.042, 0.040, 0.098, 28, (0.0, 0.188, -0.062), M['rubber'], axis='Y', bevel=0.0030))
    for i in range(5):
        body_objs.append(make_torus_y(f'PumpRib_{i}', 0.0415, 0.0032, 28, 10, (0.0, 0.150 + i * 0.019, -0.062), M['polymer']))

    # --- 4. MANGUEIRA TRANÇADA CURVA + CONECTORES DE LATÃO + MOSTRADOR DE PRESSÃO! ---
    body_objs.extend(make_curved_connector('HoseConnTank', (-0.034, 0.034, -0.056), M['brass'], M['steel'], axis='X', sign=-1))
    body_objs.extend(make_curved_connector('HoseConnRecv', (-0.032, -0.018, 0.036), M['brass'], M['steel'], axis='X', sign=-1))
    body_objs.append(
        make_tube_curve(
            'SprayMainHose',
            [
                (-0.042, 0.034, -0.056),
                (-0.064, 0.024, -0.044),
                (-0.068, -0.004, -0.008),
                (-0.058, -0.022, 0.026),
                (-0.041, -0.018, 0.036),
            ],
            0.0072,
            M['rubber'],
            res=20,
            bev_res=6,
        )
    )
    # Mostrador analógico de pressão bem visível na lateral esquerda traseira (latão + vidro + dial 512px!)
    body_objs.append(make_cyl_axis('GaugeStem', 0.0065, 0.0065, 0.016, 20, (-0.033, -0.078, 0.044), M['brass'], axis='X', bevel=0.0008))
    body_objs.append(make_cyl_axis('GaugeBody', 0.0215, 0.0215, 0.014, 32, (-0.042, -0.078, 0.044), M['brass'], axis='X', bevel=0.0014))
    body_objs.append(make_cyl_axis('GaugeBezel', 0.0225, 0.0210, 0.005, 32, (-0.048, -0.078, 0.044), M['steel'], axis='X', bevel=0.0008))
    glass_objs.append(make_cyl_axis('GaugeGlass', 0.0190, 0.0190, 0.0022, 28, (-0.0522, -0.078, 0.044), M['glass'], axis='X', bevel=0.0))

    # Cabo secundário do lado direito (alimentação de carga para o bico)
    body_objs.extend(make_curved_connector('AuxConnA', (0.032, 0.050, -0.052), M['brass'], M['steel'], axis='X', sign=1))
    body_objs.extend(make_curved_connector('AuxConnB', (0.030, 0.145, 0.030), M['brass'], M['steel'], axis='X', sign=1))
    body_objs.append(
        make_tube_curve(
            'SprayAuxCable',
            [(0.040, 0.050, -0.052), (0.054, 0.088, -0.022), (0.050, 0.128, 0.018), (0.038, 0.145, 0.030)],
            0.0044,
            M['rubber'],
            res=16,
            bev_res=5,
        )
    )

    # --- 5. TRILHO PICATINNY + MIRA REFLEX COMPACTA + CORONHA CURTA + EMPUNHADURA ---
    rail_prof = [(-0.009, 0.058), (-0.012, 0.061), (-0.010, 0.064), (-0.013, 0.066), (0.013, 0.066), (0.010, 0.064), (0.012, 0.061), (0.009, 0.058)]
    body_objs.append(extrude_profile_xz('SprayTopRail', rail_prof, 0.250, M['gunmetal'], y_offset=-0.010, bevel=0.0008, bevel_segs=2))
    for i in range(13):
        body_objs.append(make_box(f'SprayPic_{i}', (0.027, 0.009, 0.005), (0.0, -0.122 + i * 0.0185, 0.0675), M['gunmetal'], bevel=0.0008, bevel_segs=1))

    # Mira reflex aberta em arco baixo (ideal para escopeta/spray!)
    body_objs.append(make_box('ReflexBase', (0.034, 0.054, 0.010), (0.0, -0.090, 0.072), M['alloy'], bevel=0.0018, bevel_segs=3))
    reflex_arch = [
        (-0.021, 0.075), (-0.022, 0.092), (-0.016, 0.104), (-0.006, 0.108), (0.006, 0.108), (0.016, 0.104), (0.022, 0.092), (0.021, 0.075),
        (0.016, 0.075), (0.017, 0.091), (0.011, 0.099), (-0.011, 0.099), (-0.017, 0.091), (-0.016, 0.075),
    ]
    body_objs.append(extrude_profile_xz('ReflexArch', reflex_arch, 0.016, M['gunmetal'], y_offset=-0.074, bevel=0.0014, bevel_segs=3))
    glass_objs.append(make_box('ReflexGlass', (0.030, 0.0022, 0.024), (0.0, -0.074, 0.088), M['glass'], bevel=0.0))

    # Coronha curta ergonômica curva + soleira emborrachada + fita de perigo
    body_objs.append(
        extrude_profile_yz(
            'SprayStock',
            [(-0.146, 0.046), (-0.232, 0.042), (-0.248, 0.010), (-0.246, -0.048), (-0.218, -0.054), (-0.200, -0.016), (-0.146, -0.014)],
            0.042,
            M['polymer'],
            bevel=0.0032,
            bevel_segs=3,
        )
    )
    body_objs.append(
        extrude_profile_yz(
            'SprayButtpad',
            [(-0.234, 0.042), (-0.254, 0.038), (-0.257, 0.004), (-0.254, -0.052), (-0.242, -0.054), (-0.244, 0.006)],
            0.047,
            M['rubber'],
            bevel=0.0030,
            bevel_segs=3,
        )
    )
    body_objs.append(make_box('SprayStockTape', (0.047, 0.028, 0.046), (0.0, -0.222, 0.012), M['hazard'], rot_xyz=(-0.05, 0.03, 0.0), bevel=0.0024, bevel_segs=3))

    # Empunhadura tática com sulcos de dedos + guarda-mato + gatilho curvo
    body_objs.append(
        extrude_profile_yz(
            'SprayGrip',
            [(-0.072, -0.016), (-0.114, -0.016), (-0.124, -0.046), (-0.134, -0.082), (-0.146, -0.144), (-0.102, -0.150), (-0.094, -0.124), (-0.089, -0.102), (-0.082, -0.078), (-0.076, -0.046)],
            0.035,
            M['polymer'],
            bevel=0.0034,
            bevel_segs=3,
        )
    )
    body_objs.append(make_box('SprayGripTape', (0.040, 0.044, 0.032), (0.0, -0.112, -0.088), M['hazard'], rot_xyz=(-0.24, 0.0, 0.0), bevel=0.0024, bevel_segs=3))
    body_objs.append(make_tube_curve('SprayTriggerGuard', [(0.0, -0.076, -0.020), (0.0, -0.068, -0.058), (0.0, -0.032, -0.064), (0.0, -0.002, -0.056), (0.0, 0.006, -0.022)], 0.0038, M['alloy'], res=18, bev_res=5))
    body_objs.append(extrude_profile_yz('SprayTrigger', [(-0.040, -0.020), (-0.035, -0.020), (-0.040, -0.036), (-0.039, -0.050), (-0.045, -0.051), (-0.047, -0.036)], 0.0065, M['steel'], bevel=0.0012))

    # Parafusos Allen reais nas chapas laterais e anéis do tanque
    for idx, loc in enumerate([(-0.038, -0.102, 0.032), (-0.038, -0.102, -0.006), (-0.038, 0.104, 0.032), (-0.038, 0.104, -0.006), (-0.032, 0.160, 0.034), (-0.032, 0.236, 0.032)]):
        body_objs.extend(make_socket_screw_x(f'SprayScrew_{idx}', loc, M['steel'], M['bore']))

    # --- 6. PEÇAS NEON DE CARGA (NeonCharge, EXPORTADO POR ÚLTIMO!) ---
    neon_objs.append(make_cyl_axis('NeonSprayTopTube', 0.0085, 0.0085, 0.155, 28, (0.0, 0.185, 0.064), M['neon'], axis='Y', bevel=0.0014))
    neon_objs.append(make_torus_y('NeonSprayNozzleRing', 0.0285, 0.0036, 32, 12, (0.0, 0.352, 0.018), M['neon']))
    neon_objs.append(make_box('NeonSpraySideL', (0.006, 0.108, 0.007), (-0.0315, 0.195, 0.036), M['neon'], bevel=0.0014))
    neon_objs.append(make_box('NeonSpraySideR', (0.006, 0.108, 0.007), (0.0315, 0.195, 0.036), M['neon'], bevel=0.0014))
    neon_objs.append(make_cyl_axis('NeonSprayDot', 0.0022, 0.0022, 0.003, 20, (0.0, -0.074, 0.088), M['neon'], axis='Y', bevel=0.0))

    return body_objs, glass_objs, neon_objs


def build_spray_decals(body_objs):
    by_name = {o.name: o for o in body_objs}
    slots = {
        'luznegra': ('01-luz-negra-wildstyle.webp', 8,    8, 1008, 560),
        'caos':     ('18-caos-throwup.webp',       1032,  8, 1008, 560),
        'lata':     ('12-lata-spray.webp',           8, 584,  660, 660),
        'sorriso':  ('24-sorriso-toxico.webp',     684, 584,  660, 660),
        'gauge':    ('__gauge__',                 1360, 584,  660, 660),
        'naopara':  ('06-frase-nao-para.webp',       8, 1260, 1008, 500),
        'pulso':    ('19-pulso-tag.webp',         1032, 1260, 1008, 500),
    }
    decal_mat, uv = build_decal_atlas_material('SprayDecalMat', slots, custom_patches={'__gauge__': make_pressure_gauge_rgba(512)})
    decal_objs = []
    # Lado esquerdo do corpo: LUZ NEGRA wildstyle!
    decal_objs.append(make_projected_decal_card('Decal_LuzNegra', by_name['SpraySidePlateL'], 'left', (0.104, -0.098), (-0.008, 0.038), -0.042, uv['luznegra'], decal_mat, nx=16, ny=8))
    # Tanque cilíndrico pressurizado (envolvido sem distorção, de baixo 215° para cima 150°!): CAOS + Lata Spray!
    decal_objs.append(make_cylindrical_decal_wrap('Decal_TankCaos', (0.0, -0.062), 0.0368, (0.132, 0.044), (215, 150), uv['caos'], decal_mat, nu=16, nv=10))
    decal_objs.append(make_cylindrical_decal_wrap('Decal_TankLata', (0.0, -0.062), 0.0368, (0.132, 0.044), (-35, 35), uv['lata'], decal_mat, nu=14, nv=10))
    # Mostrador analógico circular de pressão bem à frente da moldura (nitidez máxima!)
    decal_objs.append(make_disc_decal('Decal_GaugeDial', (-0.0510, -0.078, 0.044), 0.0185, uv['gauge'], decal_mat, axis='X', sign=-1, segs=32))
    # Topo do guarda-mão: sorriso tóxico
    decal_objs.append(make_projected_decal_card('Decal_SorrisoTop', by_name['SprayShroud'], 'top', (-0.018, 0.018), (0.142, 0.252), 0.056, uv['sorriso'], decal_mat, nx=10, ny=10))
    # Lado direito: NAO PARA + PULSO
    decal_objs.append(make_projected_decal_card('Decal_NaoParaR', by_name['SprayReceiver'], 'right', (-0.095, 0.105), (-0.006, 0.040), 0.040, uv['naopara'], decal_mat, nx=14, ny=8))
    decal_objs.append(make_projected_decal_card('Decal_PulsoStock', by_name['SprayStock'], 'left', (-0.152, -0.214), (-0.010, 0.036), -0.028, uv['pulso'], decal_mat, nx=10, ny=8))
    return decal_objs


def main():
    clear_scene()
    body_objs, glass_objs, neon_objs = build_spray_geometry()
    decal_objs = build_spray_decals(body_objs)
    # Mão esquerda na bomba sob o tanque, mão direita no cabo ergonômico
    hand_objs, hand_led_objs, hand_glow_objs = build_fps_hands(l_offset=(0.0, -0.024, -0.038), r_offset=(0.0, -0.008, 0.004))

    body_mesh = join_objects(body_objs, 'SprayBody')
    decal_mesh = join_objects(decal_objs, 'SprayDecals')
    hands_mesh = join_objects(hand_objs, 'SprayHands')
    glass_mesh = join_objects(glass_objs, 'SprayGlass')
    arm_led_mesh = join_objects(hand_led_objs, 'CyberArmLED')
    arm_glow_mesh = join_objects(hand_glow_objs, 'CyberArmGlow')
    neon_mesh = join_objects(neon_objs, 'SprayNeon')

    tri_count = sum(len(p.vertices) - 2 for o in (body_mesh, decal_mesh, hands_mesh, glass_mesh, arm_led_mesh, arm_glow_mesh, neon_mesh) for p in o.data.polygons)
    print(f'Spray modelada: {tri_count} triangulos', flush=True)

    bake_pbr_package(body_mesh, 'Spray', col_size=2048, map_size=1024, ao_samples=10)
    bake_pbr_package(hands_mesh, 'SprayHands', col_size=1024, map_size=512, ao_samples=8)

    export_glb([body_mesh, decal_mesh, hands_mesh, glass_mesh, arm_led_mesh, arm_glow_mesh, neon_mesh], OUT_GLB, image_quality=88)
    print(f'GLB Spray exportado em {OUT_GLB} ({os.path.getsize(OUT_GLB) / 1024.0:.1f} KB)', flush=True)


if __name__ == '__main__':
    main()
