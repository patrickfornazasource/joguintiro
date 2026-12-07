# Lata (lançador de latas de tinta), design 2 (Blender 5.3 headless).
# Tubo lançador de calibre largo em cerakote grafite (frente pintada com spray laranja), janela lateral
# recortada mostrando a lata de tinta carregada (rótulo do mascote), culatra com tampa serrilhada e trava,
# boca alargada de aço queimado com coroa recortada, cartucho de CO2 com regulador de latão e mangueira,
# chassi inferior, punho vertical, mira lateral e apoio de ombro esqueletado. Neon só no ponto da mira e
# num filete de "armado" no chassi.
# Braços/mãos: reaproveitados do public/models/can.glb atual (LeftArmPivot/RightArmPivot intactos).
# Uso:
#   blender -b --python scripts/art/build_can.py                  -> gera public/models/can.glb
#   blender -b --python scripts/art/build_can.py -- --preview a.png [vista]
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import design2_common as dc  # noqa: E402
from design2_common import (  # noqa: E402
    box, cut, cyl, fillet, finish, grip_group, lathe, loft_y, prism_x, prism_y, revolve, rrect, screw,
    sharp_smooth, tube,
)

TZ = 0.032      # eixo do tubo
R_OUT = 0.056   # raio externo do tubo
R_IN = 0.047    # raio interno


def engravings():
    """Marcações finas gravadas a laser no tubo, logo abaixo da janela da lata."""
    p = dc.Plate((0.080, -0.001), (0.150, 0.014))
    p.text('LUZ NEGRA  OFICINA SUL', 0.150, 0.0025, 0.0034, anchor='l')
    p.text('LANCADOR DE LATAS LN-L3', 0.150, -0.0035, 0.0024, anchor='l')
    p.line(0.060, 0.0025, 0.012, 0.0025, 0.0007)
    return [p.decal('EngraveCanTube', x=(-0.062, -0.038))]


def grafites():
    """Pichação densa por cima do tubo e do chassi (lado esquerdo e topo)."""
    g, s = dc.graf, dc.splat
    X = (-0.075, -0.008)
    return [
        # frente do tubo, sobre os anéis de resfriamento
        g('02-subsolo-throwup.webp', (0.236, 0.042), 0.100, x=X, rot=-3, sat=0.95),
        s('ciano', 31, (0.320, 0.020), 0.040, x=X),
        # entre a caveira e a janela
        g('08-tag-zero-99.webp', (-0.040, 0.052), 0.046, x=X, rot=-8),
        s('magenta', 32, (-0.150, 0.075), 0.034, x=X),
        # chassi inferior
        g('19-pulso-tag.webp', (0.196, -0.018), 0.050, x=X, rot=-4),
        s('acido', 33, (0.016, -0.024), 0.030, x=X),
        g('14-boca-presas.webp', (0.250, -0.026), 0.026, x=X, rot=8, kind='sticker'),
        # punho, empunhadura e apoio de ombro
        g('15-setas-raios.webp', (-0.110, -0.090), 0.034, x=X, rot=70, kind='sticker'),
        g('06-frase-nao-para.webp', (-0.250, 0.006), 0.040, x=X, rot=-30),
        # topo do tubo (visto de cima em primeira pessoa)
        g('07-frase-sem-freio.webp', (0.080, -0.004), 0.080, side='T', x=(0.060, 0.100), rot=90),
        g('23-boombox-raios.webp', (-0.050, -0.006), 0.044, side='T', x=(0.060, 0.100), rot=90, kind='sticker'),
        s('amarelo', 34, (0.250, 0.008), 0.040, side='T', x=(0.060, 0.100)),
    ]


def make_materials():
    dc.PAINT['decals'] = [
        # Caveira coroada pintada na traseira do tubo (lado esquerdo)
        dict(img=dc.art('09-caveira-coroa.webp'), side='L', c=(-0.106, 0.040), size=(0.066, 0.066), rot=-4,
             x=(-0.070, -0.020), kind='spray', sat=0.9, val=0.95, group='body'),
        # Rótulo da lata carregada (mascote da lata)
        dict(img=dc.art('12-lata-spray.webp'), side='L', c=(0.060, TZ + 0.002), size=(0.074, 0.074), rot=0,
             x=(-0.045, -0.005), kind='sticker', group='can'),
        # Adesivo da coroa no apoio de ombro
        dict(img=dc.art('13-coroa-neon.webp'), side='L', c=(-0.222, -0.012), size=(0.030, 0.030), rot=-6,
             x=(-0.040, -0.016), kind='sticker', group='poly'),
    ] + engravings()
    dc.PAINT['decals'] += grafites()
    dc.PAINT['fades'] = [
        # Frente do tubo pintada com spray laranja esfumado
        dict(group='body', axis='Y', a0=0.300, a1=0.360, color=(0.78, 0.17, 0.01), rough=0.46, noise=0.7, opacity=0.95),
    ]
    m = dc.standard_materials((1.0, 0.56, 0.08), heat=(0.40, 0.46))
    m['can'] = dc.surface_mat('PaintCan', (0.015, 0.20, 0.24), rough=0.30, metal=0.5, sub=(0.70, 0.71, 0.73),
                              sub_rough=0.2, wear=0.8, micro='paint', micro_amt=0.15, groups=('can',))
    m['cap'] = dc.surface_mat('CanCap', (0.75, 0.74, 0.70), rough=0.45, metal=0.0, sub=(0.4, 0.4, 0.4), sub_metal=0.0,
                              wear=0.3, micro='paint', micro_amt=0.1, cc0_set=None)
    return m


def build_can(m):
    parts, glass, neon = [], [], []
    A = parts.append

    # ---------------- 1. TUBO LANÇADOR (oco) com anéis de resfriamento na frente ----------------
    outer = [(R_OUT, -0.160), (R_OUT, 0.170), (0.059, 0.172), (0.059, 0.186), (R_OUT, 0.188)]
    t = 0.200
    while t < 0.350:
        outer += [(R_OUT, t), (0.0545, t + 0.002), (0.0545, t + 0.010), (R_OUT, t + 0.012)]
        t += 0.024
    outer += [(R_OUT, 0.368), (0.0575, 0.370), (0.0575, 0.386), (R_OUT, 0.388), (R_OUT, 0.416)]
    prof = outer + [(R_IN, 0.416), (R_IN, -0.160)]
    tube_ob = revolve('LaunchTube', prof, 64, (0.0, 0.0, TZ), m['coat'])
    cut(tube_ob, [
        # janela lateral (esquerda) mostrando a lata
        prism_x('win', rrect(-0.006, 0.166, TZ - 0.024, TZ + 0.040, 0.010), -0.09, -0.018, None),
        # janela pequena do outro lado (luz atravessa a lata)
        prism_x('win2', rrect(0.020, 0.140, TZ - 0.012, TZ + 0.020, 0.008), 0.018, 0.09, None),
    ])
    A(sharp_smooth(finish(tube_ob, 0.0012, 2, angle=40), 40))
    A(finish(dc.revolve('FrontBrass', fillet([(0.0560, 0.372), (0.0590, 0.372), (0.0590, 0.384), (0.0560, 0.384)], 0.0008, 2),
                        64, (0.0, 0.0, TZ), m['brass']), 0.0, 1))

    # ---------------- 2. BOCA alargada com coroa recortada ----------------
    bell = revolve('MuzzleBell', fillet([(0.0548, 0.412), (0.0590, 0.412), (0.0650, 0.440), (0.0650, 0.458), (0.0600, 0.460),
                                         (0.0520, 0.446), (0.0490, 0.420)], [0.0, 0.002, 0.003, 0.002, 0.002, 0.003, 0.0], 3),
                   64, (0.0, 0.0, TZ), m['burnt'])
    cut(bell, [box(f'cr{k}', (0.012, 0.022, 0.16), (0.0, 0.462, TZ), None, rot=(0.0, k * 0.7854, 0.0)) for k in range(4)])
    A(finish(bell, 0.0006, 2))

    # ---------------- 3. LATA DE TINTA CARREGADA ----------------
    can = lathe('LoadedCan', [(0.010, 0.000), (0.034, 0.001), (0.0375, 0.006), (0.0375, 0.132), (0.0355, 0.138), (0.0300, 0.146)],
                56, (0.0, -0.006, TZ), m['can'])
    A(finish(can, 0.0, 1))
    A(sharp_smooth(lathe('CanDome', [(0.0300, 0.000), (0.0250, 0.008), (0.0150, 0.016), (0.0125, 0.020)], 48, (0.0, 0.140, TZ), m['bright']), 50))
    A(finish(dc.revolve('CanRim', fillet([(0.0330, -0.002), (0.0378, -0.002), (0.0378, 0.004), (0.0330, 0.004)], 0.0008, 2),
                        48, (0.0, -0.004, TZ), m['bright']), 0.0, 1))
    A(finish(cyl('CanCap', 0.0090, 0.012, (0.0, 0.166, TZ), m['cap'], segs=32), 0.0010, 2))
    A(finish(box('CanNozzle', (0.004, 0.006, 0.006), (0.0, 0.1745, TZ + 0.004), m['cap']), 0.0006, 1))

    # ---------------- 4. CULATRA: tampa serrilhada, dobradiça e trava ----------------
    cap_prof = [(0.0, -0.186), (0.050, -0.186), (0.056, -0.183)]
    t = -0.181
    while t < -0.164:
        cap_prof += [(0.0585, t), (0.0585, t + 0.0022), (0.0570, t + 0.0030), (0.0570, t + 0.0040)]
        t += 0.0045
    cap_prof += [(0.0585, -0.161), (0.0560, -0.159), (0.0, -0.159)]
    A(sharp_smooth(revolve('BreechCap', cap_prof, 64, (0.0, 0.0, TZ), m['coat_plain']), 35))
    A(finish(box('HingeBlock', (0.016, 0.030, 0.016), (0.052, -0.168, TZ - 0.030), m['steel']), 0.0012, 2))
    A(finish(cyl('HingePin', 0.0040, 0.020, (0.052, -0.168, TZ - 0.030), m['bright'], axis='Y', segs=16), 0.0004, 1))
    A(finish(prism_x('BreechLatch', fillet([(-0.176, TZ + 0.020), (-0.140, TZ + 0.024), (-0.136, TZ + 0.034), (-0.172, TZ + 0.034)], 0.003),
                     -0.0610, -0.0555, m['steel']), 0.0006, 1))
    A(finish(cyl('LatchPivot', 0.0042, 0.006, (-0.0585, -0.170, TZ + 0.027), m['bright'], axis='X', segs=16), 0.0004, 1))

    # ---------------- 5. CHASSI INFERIOR ----------------
    def csec(wt, wb, zt, zb, c=0.006):
        return [(-wb + c, zb), (wb - c, zb), (wb, zb + c), (wt, zt), (-wt, zt), (-wb, zb + c)]

    chassis = loft_y('Chassis', [
        (-0.156, csec(0.026, 0.022, 0.000, -0.034)),
        (-0.148, csec(0.030, 0.026, 0.004, -0.040)),
        (0.282, csec(0.030, 0.026, 0.004, -0.040)),
        (0.292, csec(0.026, 0.022, 0.000, -0.034)),
    ], m['coat'])
    cc = [prism_x(f'cp{i}', rrect(yy - 0.020, yy + 0.020, -0.031, -0.017, 0.004), -0.05, -0.0275, None) for i, yy in enumerate((0.060, 0.110))]
    cc += [prism_x(f'cq{i}', rrect(yy - 0.020, yy + 0.020, -0.031, -0.017, 0.004), 0.0275, 0.05, None) for i, yy in enumerate((0.060, 0.110))]
    cc.append(prism_x('arm', rrect(0.246, 0.284, -0.0125, -0.0075, 0.0022), -0.05, -0.0285, None))
    cut(chassis, cc)
    A(finish(chassis, 0.0010, 2))
    neon.append(sharp_smooth(prism_x('NeonArmed', rrect(0.2475, 0.2825, -0.0118, -0.0082, 0.0016), -0.0293, -0.0283, m['neon'])))
    for i, yy in enumerate((-0.120, 0.150, 0.262)):
        for s in (-1, 1):
            A(screw(f'ChScrew{i}{s}', s * 0.0300, yy, -0.012, s, m))

    # ---------------- 6. PUNHO VERTICAL (mão esquerda) ----------------
    fy = 0.212
    A(finish(prism_y('FgMount', fillet([(-0.020, -0.046), (0.020, -0.046), (0.020, -0.036), (-0.020, -0.036)], 0.003), fy - 0.022, fy + 0.022, m['coat_plain']), 0.0010, 2))
    fg = [(0.0, -0.046), (0.0170, -0.046)]
    z = -0.050
    while z > -0.118:
        fg += [(0.0185, z), (0.0185, z - 0.0080), (0.0172, z - 0.0095), (0.0172, z - 0.0125)]
        z -= 0.0135
    fg += [(0.0190, -0.120), (0.0205, -0.126), (0.0205, -0.132), (0.0150, -0.136), (0.0, -0.136)]
    A(sharp_smooth(revolve('Foregrip', fg, 40, (0.0, fy, 0.0), m['rubber'], axis='Z'), 35))
    A(finish(cyl('FgCap', 0.0195, 0.006, (0.0, fy, -0.137), m['coat_plain'], axis='Z', segs=40), 0.0008, 2))

    # ---------------- 7. EMPUNHADURA + APOIO DE OMBRO ----------------
    parts.extend(grip_group(m, dy=-0.008, dz=-0.008, guard_front=(0.020, -0.028)))
    st = [(-0.150, -0.008), (-0.194, -0.010), (-0.200, 0.016), (-0.234, 0.022), (-0.244, 0.014), (-0.244, -0.050),
          (-0.234, -0.058), (-0.220, -0.056), (-0.192, -0.024), (-0.150, -0.034)]
    stock = prism_x('ShoulderBrace', fillet(st, [0.004, 0.006, 0.006, 0.006, 0.004, 0.004, 0.006, 0.008, 0.012, 0.004], 5), -0.0200, 0.0200, m['poly'])
    cut(stock, prism_x('sh', fillet([(-0.234, 0.004), (-0.234, -0.044), (-0.224, -0.044), (-0.206, -0.016), (-0.210, 0.004)], 0.004, 4), -0.05, 0.05, None))
    A(finish(stock, 0.0018, 2))
    pad = prism_x('ButtPad', fillet([(-0.243, 0.020), (-0.253, 0.018), (-0.254, -0.052), (-0.243, -0.057)], [0.002, 0.004, 0.004, 0.002]),
                  -0.0210, 0.0210, m['rubber'])
    cut(pad, [box(f'bp{i}', (0.05, 0.004, 0.0024), (0.0, -0.2545, -0.044 + i * 0.0125), None) for i in range(5)])
    A(finish(pad, 0.0006, 1))

    # ---------------- 8. MIRA LATERAL (esquerda, por cima do tubo) ----------------
    sx, sy = -0.065, -0.072
    A(finish(prism_y('SightArm', fillet([(-0.030, TZ + 0.040), (-0.012, TZ + 0.050), (-0.016, TZ + 0.058), (-0.050, TZ + 0.054), (-0.058, TZ + 0.046)], 0.003),
                     sy - 0.012, sy + 0.012, m['coat_plain']), 0.0008, 2))

    def osec(cx, w, z0, z1, r):
        return [(x + cx, z) for x, z in fillet([(-w, z0), (w, z0), (w, z1), (-w, z1)], r, 5)]

    hood = prism_y('SightHood', osec(sx, 0.0150, TZ + 0.040, TZ + 0.068, 0.006), sy - 0.010, sy + 0.010, m['coat_plain'])
    cut(hood, prism_y('sw', osec(sx, 0.0118, TZ + 0.0435, TZ + 0.0650, 0.004), sy - 0.05, sy + 0.05, None))
    A(finish(hood, 0.0007, 2))
    glass.append(sharp_smooth(prism_y('SightGlass', osec(sx, 0.0118, TZ + 0.0435, TZ + 0.0650, 0.004), sy + 0.0015, sy + 0.0025, m['glass'])))
    neon.append(cyl('NeonReticle', 0.0011, 0.0008, (sx, sy + 0.0005, TZ + 0.0545), m['neon'], axis='Y', segs=12))
    A(finish(cyl('SightDial', 0.0050, 0.005, (sx, sy, TZ + 0.0705), m['brass'], axis='Z', segs=24), 0.0004, 1))

    # ---------------- 9. CARTUCHO DE CO2 + REGULADOR + MANGUEIRA ----------------
    cx, cz = -0.050, -0.012
    A(sharp_smooth(lathe('CO2Bottle', [(0.004, 0.0), (0.0090, 0.004), (0.0110, 0.012), (0.0110, 0.074), (0.0095, 0.082), (0.0060, 0.088)],
                         40, (cx, -0.150, cz), m['alu']), 40))
    A(finish(lathe('Regulator', [(0.0070, 0.0), (0.0080, 0.002), (0.0080, 0.014), (0.0060, 0.016), (0.0060, 0.022), (0.0045, 0.024)],
                   6, (cx, -0.064, cz), m['brass']), 0.0005, 1))
    for i, yy in enumerate((-0.130, -0.088)):
        A(finish(dc.revolve(f'CO2Clamp{i}', [(0.0110, -0.003), (0.0125, -0.003), (0.0125, 0.003), (0.0110, 0.003)], 40, (cx, yy, cz), m['steel']), 0.0, 1))
        A(finish(box(f'CO2Strap{i}', (0.024, 0.006, 0.006), (-0.036, yy, cz), m['steel']), 0.0006, 1))
    A(tube('CO2Hose', [(cx, -0.040, cz), (-0.054, -0.030, 0.002), (-0.052, -0.050, 0.030), (-0.050, -0.110, 0.040), (-0.054, -0.146, 0.040)],
           0.0032, m['rubber'], res=14, bev_res=3))

    # ---------------- 10. MOSTRADOR HOLOGRÁFICO de carga (pequeno, virado para o jogador) ----------------
    A(finish(box('HoloClamp', (0.012, 0.014, 0.012), (-0.0330, -0.090, 0.0760), m['coat_plain']), 0.0008, 2))
    scr_mat = dc.holo_mat('CanHoloDisplay', dc.holo_image('CanHoloImg', 'LATAS', 4, 4, (0.72, 0.30, 0.04)), 1.0)
    housing, screen = dc.holo_display('Can', (-0.0390, -0.0935, 0.0860), (0.0240, 0.0155), (-0.45, -0.72, 0.52), m, scr_mat)
    A(housing)

    return parts, glass, neon, [screen]


def main():
    dc.run_weapon('Can', 'can.glb', make_materials, build_can)


if __name__ == '__main__':
    main()
