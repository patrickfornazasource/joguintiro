# Gera a arma Sniper de Carga (public/models/sniper.glb) no padrão aprovado do Rifle v8:
# - Silhueta longa eletromagnética: cano longo canelado 32 lados com trilhos aceleradores e aletas de dissipação,
#   luneta tática longa detalhada (objetiva, anéis CNC, 3 torres serrilhadas e lentes de vidro reais),
#   coronha esqueletal ergonômica ajustável, bobinas de cobre, cabos curvos e grafites nítidos 2048.
# Uso: blender -b --python scripts/art/build_sniper.py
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
    make_fluted_barrel,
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

OUT_GLB = os.path.join(OUT_DIR, 'sniper.glb')


def build_sniper_geometry():
    M = make_weapon_materials(neon_rgb=(0.56, 0.30, 1.0))
    body_objs = []
    glass_objs = []
    neon_objs = []

    # --- 1. RECEIVER LONGO DE PRECISÃO + CHAPA LATERAL + FERROLHO ---
    recv_sections = [
        (-0.178, [(-0.020, 0.000), (-0.024, 0.018), (-0.022, 0.038), (-0.014, 0.050), (0.014, 0.050), (0.022, 0.038), (0.024, 0.018), (0.020, 0.000)]),
        (-0.140, [(-0.024, -0.012), (-0.027, 0.018), (-0.025, 0.044), (-0.015, 0.056), (0.015, 0.056), (0.025, 0.044), (0.027, 0.018), (0.024, -0.012)]),
        (0.145,  [(-0.023, -0.010), (-0.026, 0.018), (-0.024, 0.043), (-0.014, 0.055), (0.014, 0.055), (0.024, 0.043), (0.026, 0.018), (0.023, -0.010)]),
        (0.168,  [(-0.020, -0.008), (-0.023, 0.016), (-0.021, 0.036), (-0.013, 0.048), (0.013, 0.048), (0.021, 0.036), (0.023, 0.016), (0.020, -0.008)]),
    ]
    body_objs.append(make_loft_y('SniperReceiver', recv_sections, M['gunmetal'], bevel=0.0018, bevel_segs=3))

    body_objs.append(
        extrude_profile_yz(
            'SniperLower',
            [(-0.155, -0.008), (0.140, -0.006), (0.144, -0.028), (0.118, -0.048), (0.024, -0.048), (0.004, -0.032), (-0.144, -0.032)],
            0.044,
            M['alloy'],
            bevel=0.0024,
            bevel_segs=3,
        )
    )
    body_objs.append(
        extrude_profile_yz(
            'SniperSidePlateL',
            [(-0.132, -0.004), (-0.122, 0.042), (0.128, 0.041), (0.136, 0.022), (0.132, -0.008), (-0.104, -0.012)],
            0.0075,
            M['alloy'],
            x_offset=-0.0285,
            bevel=0.0018,
            bevel_segs=3,
        )
    )
    # Alavanca do ferrolho tático (lado direito) + janela de ejeção + controles esquerdos
    body_objs.append(make_box('SniperEjectPort', (0.006, 0.078, 0.022), (0.025, 0.002, 0.024), M['bore'], bevel=0.0010))
    body_objs.append(make_cyl_axis('SniperBoltBody', 0.0095, 0.0095, 0.072, 24, (0.022, 0.002, 0.024), M['steel'], axis='Y', bevel=0.0008))
    body_objs.append(make_cyl_axis('SniperBoltStem', 0.0045, 0.0045, 0.034, 16, (0.038, -0.036, 0.016), M['steel'], axis='X', bevel=0.0006))
    body_objs.append(make_cyl_axis('SniperBoltKnob', 0.0095, 0.0080, 0.018, 24, (0.056, -0.036, 0.010), M['gunmetal'], axis='Z', bevel=0.0016))
    body_objs.append(make_cyl_axis('SniperSelectorHub', 0.0068, 0.0068, 0.007, 20, (-0.028, -0.080, -0.014), M['steel'], axis='X', bevel=0.0008))
    body_objs.append(make_box('SniperSelector', (0.007, 0.022, 0.006), (-0.032, -0.074, -0.011), M['steel'], rot_xyz=(0.40, 0.0, 0.0), bevel=0.0014))

    # --- 2. GUARDA-MÃO LONGO AFINANDO + TRILHOS ACELERADORES + CANO LONGO CANELADO (32 LADOS) ---
    hg_sections = [
        (0.162, [(-0.019, -0.024), (-0.028, -0.010), (-0.028, 0.032), (-0.016, 0.046), (0.016, 0.046), (0.028, 0.032), (0.028, -0.010), (0.019, -0.024)]),
        (0.320, [(-0.017, -0.022), (-0.025, -0.008), (-0.025, 0.030), (-0.014, 0.042), (0.014, 0.042), (0.025, 0.030), (0.025, -0.008), (0.017, -0.022)]),
        (0.425, [(-0.014, -0.016), (-0.021, -0.004), (-0.021, 0.026), (-0.012, 0.036), (0.012, 0.036), (0.021, 0.026), (0.021, -0.004), (0.014, -0.016)]),
    ]
    body_objs.append(make_loft_y('SniperForend', hg_sections, M['gunmetal'], bevel=0.0020, bevel_segs=3))
    for i in range(6):
        yy = 0.195 + i * 0.038
        body_objs.append(make_box(f'SniperSlot_{i}', (0.056, 0.022, 0.008), (0.0, yy, 0.010), M['bore'], bevel=0.0008))

    # Cano longo canelado de precisão + trilhos aceleradores eletromagnéticos gêmeos (cima e baixo!)
    body_objs.append(make_fluted_barrel('SniperBarrel', 0.255, 0.0138, 0.0026, 8, (0.0, 0.395, 0.014), M['steel']))
    # Trilhos aceleradores de titânio escuro avançando ao longo do cano + 6 pontes dissipadoras
    body_objs.append(make_box('RailBladeTop', (0.018, 0.215, 0.011), (0.0, 0.515, 0.036), M['gunmetal'], bevel=0.0018, bevel_segs=3))
    body_objs.append(make_box('RailBladeBot', (0.018, 0.215, 0.011), (0.0, 0.515, -0.008), M['gunmetal'], bevel=0.0018, bevel_segs=3))
    for i in range(6):
        yy = 0.435 + i * 0.034
        body_objs.append(make_box(f'RailFin_{i}', (0.032, 0.009, 0.052), (0.0, yy, 0.014), M['alloy'], bevel=0.0014, bevel_segs=2))
    # Duas bobinas de cobre de aceleração + cabos curvos em conectores de latão!
    for i in range(5):
        body_objs.append(make_torus_y(f'SniperCoilA_{i}', 0.020, 0.0034, 28, 12, (0.0, 0.438 + i * 0.010, 0.014), M['copper']))
    body_objs.extend(make_curved_connector('SniperConnA', (-0.026, 0.125, 0.026), M['brass'], M['steel'], axis='X', sign=-1))
    body_objs.extend(make_curved_connector('SniperConnB', (-0.022, 0.422, 0.022), M['brass'], M['steel'], axis='X', sign=-1))
    body_objs.append(
        make_tube_curve(
            'SniperPowerCable',
            [(-0.034, 0.125, 0.026), (-0.044, 0.210, 0.038), (-0.042, 0.335, 0.034), (-0.030, 0.422, 0.022)],
            0.0040,
            M['rubber'],
            res=22,
            bev_res=5,
        )
    )

    # Freio de boca longo em cunha de sniper (2 câmaras agressivas + colar roscado de latão)
    body_objs.append(make_cyl_axis('SniperMuzzleNut', 0.0185, 0.0185, 0.016, 28, (0.0, 0.635, 0.014), M['brass'], axis='Y', bevel=0.0012))
    brake_sec = [
        (0.642, [(-0.014, -0.004), (-0.021, 0.004), (-0.021, 0.024), (-0.014, 0.032), (0.014, 0.032), (0.021, 0.024), (0.021, 0.004), (0.014, -0.004)]),
        (0.688, [(-0.016, -0.005), (-0.024, 0.004), (-0.024, 0.024), (-0.016, 0.033), (0.016, 0.033), (0.024, 0.024), (0.024, 0.004), (0.016, -0.005)]),
        (0.730, [(-0.011, 0.000),  (-0.017, 0.006), (-0.017, 0.022), (-0.011, 0.028), (0.011, 0.028), (0.017, 0.022), (0.017, 0.006), (0.011, 0.000)]),
    ]
    body_objs.append(make_loft_y('SniperMuzzleBrake', brake_sec, M['gunmetal'], bevel=0.0016, bevel_segs=3))
    for py in (0.664, 0.700):
        body_objs.append(make_box(f'SniperBrakePort_{py}', (0.050, 0.018, 0.015), (0.0, py, 0.014), M['bore'], bevel=0.0016))
    body_objs.append(make_cyl_axis('SniperBore', 0.0095, 0.0095, 0.026, 24, (0.0, 0.722, 0.014), M['bore'], axis='Y', bevel=0.0))

    # --- 3. TRILHO PICATINNY + LUNETA TÁTICA DETALHADA DE LONGO ALCANCE (32 LADOS + LENTES!) ---
    rail_prof = [(-0.009, 0.053), (-0.012, 0.056), (-0.010, 0.059), (-0.013, 0.061), (0.013, 0.061), (0.010, 0.059), (0.012, 0.056), (0.009, 0.053)]
    body_objs.append(extrude_profile_xz('SniperTopRail', rail_prof, 0.480, M['gunmetal'], y_offset=0.105, bevel=0.0008, bevel_segs=2))
    for i in range(24):
        body_objs.append(make_box(f'SniperPic_{i}', (0.027, 0.009, 0.005), (0.0, -0.125 + i * 0.0195, 0.0625), M['gunmetal'], bevel=0.0008, bevel_segs=1))

    SCOPE_Z = 0.106
    # Corpo torneado completo da luneta (ocular -> anel de zoom -> tubo 30mm -> cone -> objetiva longa com para-sol!)
    scope_prof = [
        (0.020, -0.155), (0.024, -0.150), (0.024, -0.095), (0.020, -0.080),
        (0.017, -0.065), (0.017,  0.095), (0.021,  0.115), (0.028,  0.155),
        (0.030,  0.235), (0.029,  0.258), (0.025,  0.258), (0.024,  0.220),
    ]
    body_objs.append(make_lathe_y('SniperScopeTube', scope_prof, 32, (0.0, 0.0, SCOPE_Z), M['gunmetal'], cap_front=False))
    # Anel de zoom com alavanca (throw lever) + 2 anéis CNC de montagem sobre o trilho
    body_objs.append(make_cyl_axis('ScopeZoomRing', 0.0255, 0.0255, 0.016, 28, (0.0, -0.092, SCOPE_Z), M['alloy'], axis='Y', bevel=0.0014))
    body_objs.append(make_cyl_axis('ScopeThrowLever', 0.0038, 0.0030, 0.022, 16, (-0.028, -0.092, SCOPE_Z + 0.012), M['steel'], axis='X', bevel=0.0008))
    for my in (-0.048, 0.064):
        body_objs.append(make_cyl_axis(f'ScopeRing_{my}', 0.0225, 0.0225, 0.020, 28, (0.0, my, SCOPE_Z), M['alloy'], axis='Y', bevel=0.0014))
        body_objs.append(make_box(f'ScopeMountFoot_{my}', (0.032, 0.022, 0.036), (0.0, my, 0.078), M['alloy'], bevel=0.0018, bevel_segs=3))
        body_objs.extend(make_socket_screw_x(f'ScopeRingBolt_{my}', (-0.022, my, SCOPE_Z + 0.010), M['steel'], M['bore'], r_outer=0.0036))
    # Caixa central de torres + 3 torres serrilhadas (elevação topo, deriva direita, paralaxe esquerda!)
    body_objs.append(make_box('ScopeTurretHub', (0.038, 0.038, 0.038), (0.0, 0.008, SCOPE_Z), M['gunmetal'], bevel=0.0030, bevel_segs=3))
    body_objs.append(make_cyl_axis('ScopeTurretElev', 0.013, 0.012, 0.020, 28, (0.0, 0.008, SCOPE_Z + 0.026), M['brass'], axis='Z', bevel=0.0012))
    body_objs.append(make_cyl_axis('ScopeTurretWind', 0.012, 0.011, 0.018, 28, (0.026, 0.008, SCOPE_Z), M['brass'], axis='X', bevel=0.0012))
    body_objs.append(make_cyl_axis('ScopeTurretPara', 0.012, 0.011, 0.018, 28, (-0.026, 0.008, SCOPE_Z), M['steel'], axis='X', bevel=0.0012))
    # Lentes translúcidas reais frontal e traseira da luneta (OpticGlass!)
    glass_objs.append(make_cyl_axis('ScopeFrontLens', 0.0245, 0.0245, 0.003, 28, (0.0, 0.228, SCOPE_Z), M['glass'], axis='Y', bevel=0.0))
    glass_objs.append(make_cyl_axis('ScopeRearLens', 0.0195, 0.0195, 0.003, 28, (0.0, -0.151, SCOPE_Z), M['glass'], axis='Y', bevel=0.0))

    # --- 4. CORONHA ESQUELETAL ERGONÔMICA DE PRECISÃO + CARREGADOR + EMPUNHADURA ---
    body_objs.append(
        extrude_profile_yz(
            'SniperStock',
            [(-0.162, 0.044), (-0.294, 0.040), (-0.312, 0.012), (-0.314, -0.056), (-0.278, -0.064), (-0.258, -0.020), (-0.162, -0.010)],
            0.042,
            M['polymer'],
            bevel=0.0032,
            bevel_segs=3,
        )
    )
    # Apoio de bochecha elevado em arco sustentado por 2 hastes de aço usinado
    cheek_arch = [
        (-0.024, 0.046), (-0.025, 0.057), (-0.018, 0.066), (-0.008, 0.069), (0.008, 0.069), (0.018, 0.066), (0.025, 0.057), (0.024, 0.046),
        (0.018, 0.051), (0.0, 0.056), (-0.018, 0.051),
    ]
    body_objs.append(extrude_profile_xz('SniperCheekRest', cheek_arch, 0.108, M['rubber'], y_offset=-0.228, bevel=0.0022, bevel_segs=3))
    for cy in (-0.198, -0.256):
        body_objs.append(make_cyl_axis(f'CheekRod_{cy}', 0.0042, 0.0042, 0.026, 16, (0.0, cy, 0.042), M['steel'], axis='Z', bevel=0.0006))
    body_objs.append(make_tube_curve('SniperStockStrut', [(0.0, -0.160, -0.020), (0.0, -0.210, -0.042), (0.0, -0.268, -0.054), (0.0, -0.292, -0.054)], 0.0088, M['steel'], res=16, bev_res=5))
    body_objs.append(extrude_profile_yz('SniperButtpad', [(-0.296, 0.040), (-0.318, 0.036), (-0.321, 0.002), (-0.318, -0.060), (-0.304, -0.062), (-0.306, 0.004)], 0.047, M['rubber'], bevel=0.0032, bevel_segs=3))
    body_objs.append(make_box('SniperStockTape', (0.047, 0.030, 0.050), (0.0, -0.284, 0.010), M['hazard'], rot_xyz=(-0.06, 0.04, 0.0), bevel=0.0026, bevel_segs=3))

    # Carregador longo de alta energia + empunhadura ergonômica + gatilho curvo
    body_objs.append(extrude_profile_yz('SniperMag', [(0.028, -0.038), (0.106, -0.038), (0.118, -0.132), (0.040, -0.138)], 0.030, M['polymer'], bevel=0.0026, bevel_segs=3))
    body_objs.append(make_box('SniperMagBase', (0.036, 0.082, 0.012), (0.0, 0.079, -0.138), M['alloy'], rot_xyz=(-0.08, 0.0, 0.0), bevel=0.0020, bevel_segs=3))
    body_objs.append(make_box('SniperMagTape', (0.035, 0.078, 0.026), (0.0, 0.074, -0.102), M['hazard'], rot_xyz=(-0.08, 0.0, 0.0), bevel=0.0022, bevel_segs=3))

    body_objs.append(
        extrude_profile_yz(
            'SniperGrip',
            [(-0.070, -0.024), (-0.114, -0.024), (-0.126, -0.056), (-0.144, -0.144), (-0.100, -0.150), (-0.090, -0.116), (-0.082, -0.084), (-0.075, -0.050)],
            0.035,
            M['polymer'],
            bevel=0.0034,
            bevel_segs=3,
        )
    )
    body_objs.append(make_box('SniperGripBack', (0.031, 0.013, 0.096), (0.0, -0.132, -0.086), M['rubber'], rot_xyz=(-0.24, 0.0, 0.0), bevel=0.0028, bevel_segs=2, subsurf=1))
    body_objs.append(make_box('SniperGripTape', (0.040, 0.045, 0.032), (0.0, -0.112, -0.090), M['hazard'], rot_xyz=(-0.24, 0.0, 0.0), bevel=0.0026, bevel_segs=3))
    body_objs.append(make_tube_curve('SniperTriggerGuard', [(0.0, -0.074, -0.028), (0.0, -0.066, -0.065), (0.0, -0.032, -0.071), (0.0, 0.000, -0.064), (0.0, 0.014, -0.032)], 0.0038, M['alloy'], res=18, bev_res=5))
    body_objs.append(extrude_profile_yz('SniperTrigger', [(-0.038, -0.028), (-0.033, -0.028), (-0.038, -0.042), (-0.037, -0.056), (-0.043, -0.057), (-0.045, -0.043)], 0.0065, M['steel'], bevel=0.0012))

    for idx, loc in enumerate([(-0.033, -0.118, 0.034), (-0.033, -0.118, -0.002), (-0.033, 0.116, 0.034), (-0.033, 0.116, -0.002), (-0.027, 0.215, 0.030), (-0.024, 0.365, 0.026)]):
        body_objs.extend(make_socket_screw_x(f'SniperScrew_{idx}', loc, M['steel'], M['bore']))

    # --- 5. PEÇAS NEON DE CARGA (TRILHOS ELETROMAGNÉTICOS LONGOS, NeonCharge EXPORTADO POR ÚLTIMO!) ---
    neon_objs.append(make_cyl_axis('NeonSniperRailL', 0.0055, 0.0055, 0.340, 24, (-0.018, 0.460, 0.014), M['neon'], axis='Y', bevel=0.0010))
    neon_objs.append(make_cyl_axis('NeonSniperRailR', 0.0055, 0.0055, 0.340, 24, (0.018, 0.460, 0.014), M['neon'], axis='Y', bevel=0.0010))
    neon_objs.append(make_box('NeonSniperForeL', (0.006, 0.195, 0.0065), (-0.0265, 0.280, 0.030), M['neon'], bevel=0.0012))
    neon_objs.append(make_box('NeonSniperForeR', (0.006, 0.195, 0.0065), (0.0265, 0.280, 0.030), M['neon'], bevel=0.0012))
    neon_objs.append(make_torus_y('NeonSniperScopeRing', 0.0306, 0.0026, 32, 10, (0.0, 0.236, SCOPE_Z), M['neon']))

    return body_objs, glass_objs, neon_objs


def build_sniper_decals(body_objs):
    by_name = {o.name: o for o in body_objs}
    SCOPE_Z = 0.106
    slots = {
        'olho':       ('10-olho-escorrendo.webp',      8,    8,  660, 660),
        'fantasma':   ('11-fantasma-neon.webp',      684,    8,  660, 660),
        'mascara':    ('16-mascara-estrela.webp',   1360,    8,  660, 660),
        'fuga':       ('20-fuga-subway.webp',          8,  684, 1008, 560),
        'tenis':      ('22-tenis-parkour.webp',     1032,  684, 1008, 560),
        'velocidade': ('17-velocidade-wildstyle.webp', 8, 1260, 1008, 560),
        'v1b3':       ('05-tag-v1b3.webp',          1032, 1260, 1008, 560),
    }
    decal_mat, uv = build_decal_atlas_material('SniperDecalMat', slots)
    decal_objs = []
    # Lado esquerdo do receiver: Olho escorrendo + Fantasma neon!
    decal_objs.append(make_projected_decal_card('Decal_SniperOlho', by_name['SniperSidePlateL'], 'left', (0.118, 0.002), (-0.006, 0.038), -0.036, uv['olho'], decal_mat, nx=12, ny=8))
    decal_objs.append(make_projected_decal_card('Decal_SniperFantasma', by_name['SniperSidePlateL'], 'left', (-0.012, -0.114), (-0.006, 0.038), -0.036, uv['fantasma'], decal_mat, nx=12, ny=8))
    # Guarda-mão longo esquerdo: FUGA!
    decal_objs.append(make_projected_decal_card('Decal_SniperFuga', by_name['SniperForend'], 'left', (0.395, 0.185), (-0.014, 0.026), -0.034, uv['fuga'], decal_mat, nx=16, ny=8))
    # Coronha esquerda: Máscara estrela!
    decal_objs.append(make_projected_decal_card('Decal_SniperMascara', by_name['SniperStock'], 'left', (-0.172, -0.264), (-0.010, 0.036), -0.028, uv['mascara'], decal_mat, nx=12, ny=10))
    # Objetiva da luneta (envolvido cilindricamente de baixo para cima!): Tênis parkour!
    decal_objs.append(make_cylindrical_decal_wrap('Decal_ScopeTenis', (0.0, SCOPE_Z), 0.0308, (0.228, 0.158), (222, 138), uv['tenis'], decal_mat, nu=14, nv=10))
    # Lado direito: Velocidade + V1B3
    decal_objs.append(make_projected_decal_card('Decal_SniperVelR', by_name['SniperReceiver'], 'right', (-0.105, 0.118), (-0.004, 0.038), 0.034, uv['velocidade'], decal_mat, nx=14, ny=8))
    decal_objs.append(make_projected_decal_card('Decal_SniperV1B3R', by_name['SniperStock'], 'right', (-0.264, -0.172), (-0.010, 0.036), 0.028, uv['v1b3'], decal_mat, nx=10, ny=8))
    return decal_objs


def main():
    clear_scene()
    body_objs, glass_objs, neon_objs = build_sniper_geometry()
    decal_objs = build_sniper_decals(body_objs)
    # Mão esquerda avançada sob o guarda-mão longo, mão direita na empunhadura de precisão
    hand_objs, hand_led_objs, hand_glow_objs = build_fps_hands(l_offset=(0.0, 0.055, 0.002), r_offset=(0.0, -0.008, 0.0))

    body_mesh = join_objects(body_objs, 'SniperBody')
    decal_mesh = join_objects(decal_objs, 'SniperDecals')
    hands_mesh = join_objects(hand_objs, 'SniperHands')
    glass_mesh = join_objects(glass_objs, 'SniperGlass')
    arm_led_mesh = join_objects(hand_led_objs, 'CyberArmLED')
    arm_glow_mesh = join_objects(hand_glow_objs, 'CyberArmGlow')
    neon_mesh = join_objects(neon_objs, 'SniperNeon')

    tri_count = sum(len(p.vertices) - 2 for o in (body_mesh, decal_mesh, hands_mesh, glass_mesh, arm_led_mesh, arm_glow_mesh, neon_mesh) for p in o.data.polygons)
    print(f'Sniper modelada: {tri_count} triangulos', flush=True)

    bake_pbr_package(body_mesh, 'Sniper', col_size=2048, map_size=1024, ao_samples=10)
    bake_pbr_package(hands_mesh, 'SniperHands', col_size=1024, map_size=512, ao_samples=8)

    export_glb([body_mesh, decal_mesh, hands_mesh, glass_mesh, arm_led_mesh, arm_glow_mesh, neon_mesh], OUT_GLB, image_quality=88)
    print(f'GLB Sniper exportado em {OUT_GLB} ({os.path.getsize(OUT_GLB) / 1024.0:.1f} KB)', flush=True)


if __name__ == '__main__':
    main()
