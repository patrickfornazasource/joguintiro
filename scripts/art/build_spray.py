# Spray (escopeta de tinta), design 2 (Blender 5.3 headless).
# Escopeta de bomba compacta: receptor em cerakote grafite com o alumínio aparecendo nas quinas, jaqueta
# do cano com janelas vazadas e a frente pintada com spray verde-ácido, bico atomizador de aço queimado
# com coroa recortada, tanque de tinta de alumínio escovado com visor de vidro (o líquido rosa é o
# único neon, além do ponto da mira), manômetro de latão, mangueira trançada e coronha esqueletada.
# Braços/mãos: reaproveitados do public/models/spray.glb atual (LeftArmPivot/RightArmPivot intactos).
# Uso:
#   blender -b --python scripts/art/build_spray.py                  -> gera public/models/spray.glb
#   blender -b --python scripts/art/build_spray.py -- --preview a.png [vista]
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import design2_common as dc  # noqa: E402
from design2_common import (  # noqa: E402
    box, cut, cyl, fillet, finish, grip_group, lathe, loft_y, pic_rail, prism_x, prism_y, prism_z, revolve,
    rrect, screw, sharp_smooth, tube,
)

BORE_Z = 0.018
TANK = (0.0, -0.062)  # centro (x, z) do tanque de tinta


def engravings():
    """Marcações finas gravadas a laser no lado esquerdo do receptor."""
    p = dc.Plate((0.040, 0.010), (0.080, 0.026))
    p.text('LUZ NEGRA  OFICINA SUL', 0.078, 0.0170, 0.0034, anchor='l')
    p.text('PULVERIZADOR LN-S2', 0.078, 0.0115, 0.0024, anchor='l')
    p.line(0.078, 0.0090, 0.004, 0.0090, 0.0007)
    p.text('TINTA UV  NAO INALAR', 0.078, 0.0040, 0.0024, anchor='l')
    return [p.decal('EngraveSprayRecv', x=(-0.034, -0.024))]


def grafites():
    """Pichação densa por cima do corpo (lado esquerdo), metal das peças à mostra entre elas."""
    g, s = dc.graf, dc.splat
    return [
        # jaqueta do cano
        g('18-caos-throwup.webp', (0.188, 0.018), 0.086, rot=-4, sat=0.95),
        s('magenta', 21, (0.262, 0.000), 0.040),
        # receptor
        g('05-tag-v1b3.webp', (0.092, 0.033), 0.042, rot=-8),
        g('11-fantasma-neon.webp', (0.112, -0.004), 0.030, rot=6, kind='sticker'),
        g('08-tag-zero-99.webp', (0.004, -0.010), 0.034, rot=-6),
        s('ciano', 22, (0.012, 0.046), 0.034),
        # tanque de tinta
        g('13-coroa-neon.webp', (0.066, -0.048), 0.030, rot=-8, kind='sticker'),
        s('acido', 23, (0.105, -0.080), 0.032),
        # empunhadura e coronha
        g('19-pulso-tag.webp', (-0.205, -0.028), 0.050, rot=-28),
        s('ciano', 24, (-0.238, 0.042), 0.034),
        g('15-setas-raios.webp', (-0.110, -0.090), 0.034, rot=70, kind='sticker'),
        # topo do receptor
        g('07-frase-sem-freio.webp', (0.060, -0.016), 0.040, side='T', x=(0.040, 0.080), rot=90),
        s('acido', 25, (0.240, -0.010), 0.036, side='T', x=(0.030, 0.110)),
        g('08-tag-zero-99.webp', (-0.040, -0.014), 0.040, side='T', x=(0.030, 0.110), rot=90),
    ]


def make_materials():
    dc.PAINT['decals'] = [
        # "LUZ NEGRA" pintado no bolso do receptor (lado esquerdo, visível na tela)
        dict(img=dc.art('01-luz-negra-wildstyle.webp'), side='L', c=(-0.056, 0.024), size=(0.086, 0.086), rot=-3,
             x=(-0.040, -0.024), kind='spray', sat=0.92, val=0.95, group='body'),
        # Adesivo do sorriso tóxico na coronha
        dict(img=dc.art('24-sorriso-toxico.webp'), side='L', c=(-0.202, 0.024), size=(0.034, 0.034), rot=-8,
             x=(-0.040, -0.016), kind='sticker', group='poly'),
    ] + engravings()
    dc.PAINT['decals'] += grafites()
    dc.PAINT['fades'] = [
        # Frente da jaqueta do cano com spray verde-ácido esfumado
        dict(group='body', axis='Y', a0=0.218, a1=0.270, color=(0.20, 0.55, 0.01), rough=0.46, noise=0.7, opacity=0.95),
    ]
    # Mostrador do manômetro (desenhado) projetado na face do relógio
    dc.PAINT['decals'].append(dict(img=dc.gauge_image(512, (1.0, 0.25, 0.85)), side='L', c=(-0.124, 0.036),
                                   size=(0.0300, 0.0300), x=(-0.060, -0.045), kind='sticker', group='gauge'))
    m = dc.standard_materials((1.0, 0.25, 0.85), heat=(0.32, 0.384))
    m['gauge'] = dc.surface_mat('GaugeFace', (0.78, 0.76, 0.70), rough=0.35, metal=0.0, wear=0.0, scratches=0.0,
                                micro='paint', micro_amt=0.05, grime=0.3, groups=('gauge',), cc0_set=None)
    return m


def build_spray(m):
    parts, glass, neon = [], [], []
    A = parts.append

    # ---------------- 1. RECEPTOR ----------------
    def sec(w, zb, zt, ch=0.0085, bch=0.0035):
        return [(-w, zb + bch), (-w + bch, zb), (w - bch, zb), (w, zb + bch), (w, zt - ch), (w - ch, zt), (-w + ch, zt), (-w, zt - ch)]

    recv = loft_y('Receiver', [
        (-0.153, sec(0.0250, -0.010, 0.054)),
        (-0.145, sec(0.0290, -0.018, 0.058)),
        (0.122, sec(0.0290, -0.018, 0.058)),
        (0.132, sec(0.0270, -0.014, 0.055)),
    ], m['coat'])
    cut(recv, [
        prism_x('p1', rrect(-0.102, -0.010, 0.002, 0.046, 0.006), -0.045, -0.0272, None),
        prism_x('p2', rrect(-0.052, 0.030, 0.014, 0.042, 0.004), 0.0235, 0.045, None),
    ])
    A(finish(recv, 0.0011, 2))
    bolt = box('Bolt', (0.007, 0.086, 0.026), (0.0225, -0.011, 0.028), m['bright'])
    cut(bolt, prism_x('bh', rrect(-0.030, -0.004, 0.022, 0.034, 0.002), 0.023, 0.04, None))
    A(finish(bolt, 0.0006, 1))
    # caixa do gatilho
    A(finish(prism_x('TriggerHousing', fillet([(-0.124, -0.012), (0.014, -0.012), (0.008, -0.031), (-0.060, -0.034), (-0.116, -0.032)],
                                              [0.0, 0.0, 0.004, 0.004, 0.004]), -0.0205, 0.0205, m['coat']), 0.0010, 2))
    for s in (-1, 1):
        A(finish(cyl(f'PinA{s}', 0.0040, 0.0016, (s * 0.0298, -0.112, -0.006), m['bright'], axis='X', segs=20), 0.0003, 1))
        A(finish(cyl(f'PinB{s}', 0.0040, 0.0016, (s * 0.0298, 0.100, -0.006), m['bright'], axis='X', segs=20), 0.0003, 1))
    A(finish(cyl('SafetyBtn', 0.0042, 0.050, (0.0, -0.012, -0.024), m['steel'], axis='X', segs=20), 0.0004, 1))

    # manômetro (lado esquerdo, atrás do grafite)
    gy, gz = -0.124, 0.036
    A(finish(cyl('GaugeStem', 0.0040, 0.008, (-0.0325, gy, gz), m['brass'], axis='X', segs=12), 0.0003, 1))
    A(finish(lathe('GaugeBody', [(0.0150, 0.0), (0.0165, 0.002), (0.0165, 0.010), (0.0150, 0.012)], 40, (-0.0475, gy, gz), m['brass'], axis='X'), 0.0004, 1))
    A(finish(dc.revolve('GaugeBezel', fillet([(0.0142, -0.0012), (0.0170, -0.0012), (0.0170, 0.0018), (0.0142, 0.0018)], 0.0006, 2),
                        40, (-0.0482, gy, gz), m['bright'], axis='X'), 0.0, 1))
    A(sharp_smooth(cyl('GaugeFace', 0.0143, 0.0006, (-0.0478, gy, gz), m['gauge'], axis='X', segs=40)))
    glass.append(sharp_smooth(cyl('GaugeGlass', 0.0142, 0.0008, (-0.0490, gy, gz), m['glass'], axis='X', segs=40)))

    # ---------------- 2. TRILHO + MIRA REFLEXIVA ----------------
    A(pic_rail('Rail', -0.140, 0.118, 0.058, m['coat']))
    A(finish(prism_x('SightBase', rrect(-0.104, -0.060, 0.0665, 0.0750, 0.003), -0.0125, 0.0125, m['coat_plain']), 0.0008, 2))

    def osec(w, z0, z1, r):
        return fillet([(-w, z0), (w, z0), (w, z1), (-w, z1)], r, 5)

    hood = prism_y('SightHood', osec(0.0150, 0.0730, 0.1000, 0.0060), -0.094, -0.074, m['coat_plain'])
    cut(hood, prism_y('sw', osec(0.0118, 0.0765, 0.0972, 0.0042), -0.10, -0.06, None))
    A(finish(hood, 0.0007, 2))
    glass.append(sharp_smooth(prism_y('SightGlass', osec(0.0118, 0.0765, 0.0972, 0.0042), -0.0812, -0.0802, m['glass'])))
    neon.append(cyl('NeonReticle', 0.0011, 0.0008, (0.0, -0.0820, 0.0868), m['neon'], axis='Y', segs=12))
    A(finish(cyl('SightKnob', 0.0045, 0.0050, (0.0170, -0.084, 0.0860), m['steel'], axis='X', segs=20), 0.0004, 1))

    # ---------------- 3. JAQUETA DO CANO + CANO ----------------
    def hsec(w, zb, zt, c=0.0092):
        return [(-w + c, zb), (w - c, zb), (w, zb + c), (w, zt - c), (w - c, zt), (-w + c, zt), (-w, zt - c), (-w, zb + c)]

    shroud = loft_y('Shroud', [
        (0.120, hsec(0.0262, -0.010, 0.047)),
        (0.128, hsec(0.0275, -0.012, 0.048)),
        (0.290, hsec(0.0275, -0.012, 0.048)),
        (0.300, hsec(0.0245, -0.008, 0.045)),
    ], m['coat'])
    sc = []
    for i, yy in enumerate((0.160, 0.204, 0.248)):
        sc.append(prism_x(f'sv{i}', rrect(yy - 0.0165, yy + 0.0165, 0.010, 0.027, 0.0045), -0.04, 0.04, None))
    for i, yy in enumerate((0.150, 0.178, 0.206, 0.234, 0.262)):
        sc.append(prism_z(f'tv{i}', rrect(-0.0055, 0.0055, yy - 0.0085, yy + 0.0085, 0.0035), 0.030, 0.060, None))
    cut(shroud, sc)
    A(finish(shroud, 0.0010, 2))
    A(finish(cyl('Barrel', 0.0145, 0.190, (0.0, 0.214, BORE_Z), m['steel'], segs=40), 0.0005, 1))
    for s in (-1, 1):
        A(screw(f'ShroudScrew{s}', s * 0.0275, 0.135, 0.030, s, m))

    # ---------------- 4. BICO ATOMIZADOR ----------------
    A(finish(dc.revolve('NozzleCollar', fillet([(0.0150, 0.300), (0.0215, 0.300), (0.0215, 0.314), (0.0150, 0.314)], 0.0008, 2),
                        48, (0.0, 0.0, BORE_Z), m['brass']), 0.0, 1))
    bell = lathe('NozzleBell', [(0.0180, 0.0), (0.0200, 0.008), (0.0250, 0.036), (0.0288, 0.058), (0.0300, 0.066), (0.0288, 0.070)],
                 48, (0.0, 0.313, BORE_Z), m['burnt'])
    nc = [lathe('bc1', [(0.0105, 0.300), (0.0105, 0.345), (0.0250, 0.390)], 40, (0.0, 0.0, BORE_Z), None)]
    for k in range(4):
        nc.append(box(f'nf{k}', (0.0060, 0.024, 0.080), (0.0, 0.386, BORE_Z), None, rot=(0.0, k * 0.7854, 0.0)))
    cut(bell, nc)
    A(finish(bell, 0.0006, 2))

    # ---------------- 5. TANQUE DE TINTA + VISOR ----------------
    tx, tz = TANK
    tank = lathe('PaintTank', [(0.006, 0.0), (0.020, 0.003), (0.030, 0.010), (0.035, 0.022), (0.036, 0.036), (0.036, 0.228),
                               (0.035, 0.242), (0.030, 0.254), (0.020, 0.261), (0.006, 0.264)], 56, (tx, -0.012, tz), m['alu'])
    cut(tank, prism_x('tw', rrect(0.020, 0.122, tz - 0.0075, tz + 0.0075, 0.004), -0.06, -0.0305, None))
    A(finish(tank, 0.0, 1))
    glass.append(sharp_smooth(prism_x('TankGlass', rrect(0.0205, 0.1215, tz - 0.0070, tz + 0.0070, 0.0036), -0.0336, -0.0326, m['glass'])))
    neon.append(sharp_smooth(prism_x('NeonTankFluid', rrect(0.0225, 0.098, tz - 0.0062, tz + 0.0050, 0.003), -0.0322, -0.0312, m['neon'])))
    for i, yy in enumerate((0.040, 0.064, 0.088, 0.112)):  # marcas de nível no aro do visor
        A(finish(box(f'TankMark{i}', (0.0018, 0.0012, 0.0030), (-0.0352, yy, tz + 0.0096), m['bright']), 0.0, 1))
    A(finish(lathe('TankValve', [(0.0090, 0.0), (0.0090, 0.006), (0.0070, 0.008), (0.0070, 0.016), (0.0050, 0.018)], 24, (tx, 0.250, tz), m['brass']), 0.0004, 1))
    for i, yy in enumerate((0.006, 0.128)):
        A(finish(dc.revolve(f'TankBand{i}', fillet([(0.0358, -0.006), (0.0395, -0.006), (0.0395, 0.006), (0.0358, 0.006)], 0.0010, 2),
                            48, (tx, yy, tz), m['steel']), 0.0, 1))
        A(finish(box(f'TankBridge{i}', (0.020, 0.012, 0.018), (0.0, yy, -0.022), m['coat_plain']), 0.0010, 2))
        A(finish(cyl(f'TankBolt{i}', 0.0030, 0.050, (0.0, yy, tz + 0.0395 + 0.002), m['bright'], axis='X', segs=12), 0.0003, 1))

    # ---------------- 6. BOMBA (mão esquerda) ----------------
    prof = [(0.0362, 0.139), (0.0395, 0.139), (0.0410, 0.1415)]
    t = 0.146
    while t < 0.232:
        prof += [(0.0412, t), (0.0412, t + 0.0055), (0.0400, t + 0.0068), (0.0400, t + 0.0100), (0.0412, t + 0.0113)]
        t += 0.0125
    prof += [(0.0412, 0.2335), (0.0395, 0.237), (0.0362, 0.237)]
    A(sharp_smooth(revolve('PumpGrip', list(reversed(prof)), 56, (tx, 0.0, tz), m['poly']), 35.0))

    # ---------------- 7. MANGUEIRA DO TANQUE AO RECEPTOR ----------------
    A(finish(cyl('HoseFitTank', 0.0050, 0.0070, (-0.0370, 0.020, -0.050), m['brass'], axis='X', segs=6), 0.0004, 1))
    A(tube('Hose', [(-0.0400, 0.020, -0.050), (-0.0500, 0.004, -0.040), (-0.0500, -0.034, -0.016), (-0.0420, -0.062, -0.004),
                    (-0.0335, -0.070, -0.004)], 0.0042, m['rubber'], res=14, bev_res=4))
    A(finish(cyl('HoseFitRecv', 0.0050, 0.0070, (-0.0320, -0.072, -0.004), m['brass'], axis='X', segs=6), 0.0004, 1))

    # ---------------- 8. EMPUNHADURA + CORONHA ----------------
    parts.extend(grip_group(m, dy=-0.008, dz=0.004, guard_front=(0.016, -0.026)))
    st_pts = [(-0.138, 0.040), (-0.148, 0.052), (-0.236, 0.050), (-0.244, 0.042), (-0.244, -0.050), (-0.234, -0.058),
              (-0.220, -0.056), (-0.192, -0.016), (-0.170, -0.006), (-0.138, -0.008)]
    stock = prism_x('Stock', fillet(st_pts, [0.004, 0.010, 0.006, 0.004, 0.004, 0.006, 0.008, 0.018, 0.012, 0.004], 5), -0.0200, 0.0200, m['poly'])
    cut(stock, prism_x('sh', fillet([(-0.232, -0.004), (-0.232, -0.044), (-0.222, -0.044), (-0.198, -0.010), (-0.204, -0.004)], 0.005, 4), -0.05, 0.05, None))
    A(finish(stock, 0.0018, 2))
    pad = prism_x('ButtPad', fillet([(-0.243, 0.048), (-0.253, 0.046), (-0.254, -0.052), (-0.243, -0.057)], [0.002, 0.004, 0.004, 0.002]),
                  -0.0210, 0.0210, m['rubber'])
    cut(pad, [box(f'bp{i}', (0.05, 0.004, 0.0024), (0.0, -0.2545, -0.044 + i * 0.0125), None) for i in range(7)])
    A(finish(pad, 0.0006, 1))
    for s in (-1, 1):
        A(screw(f'StockScrew{s}', s * 0.0200, -0.160, 0.030, s, m, r=0.0028))

    # ---------------- 9. MOSTRADOR HOLOGRÁFICO de carga (pequeno, virado para o jogador) ----------------
    A(finish(box('HoloClamp', (0.010, 0.014, 0.010), (-0.0170, -0.046, 0.0630), m['coat_plain']), 0.0008, 2))
    scr_mat = dc.holo_mat('SprayHoloDisplay', dc.holo_image('SprayHoloImg', 'TINTA', 5, 5, (0.62, 0.10, 0.48)), 1.0)
    housing, screen = dc.holo_display('Spray', (-0.0255, -0.0445, 0.0720), (0.0240, 0.0155), (-0.45, -0.72, 0.52), m, scr_mat)
    A(housing)

    return parts, glass, neon, [screen]


def main():
    dc.run_weapon('Spray', 'spray.glb', make_materials, build_spray)


if __name__ == '__main__':
    main()
