# Sniper de Carga, design 2 (Blender 5.3 headless).
# Rifle de ferrolho em chassi: ação de topo arredondado em cerakote grafite (alumínio nas quinas gastas),
# ferrolho de aço polido com alavanca e pomo serrilhado, guarda-mão longo M-LOK com a frente pintada de
# spray violeta, cano canelado com luva de aletas de resfriamento, freio de boca de aço queimado com
# janelas vazadas, luneta torneada com torres serrilhadas e anéis, bípode recolhido, coronha
# esqueletada com apoio de rosto em hastes. Neon: só o medidor de carga (3 traços) e um filete no guarda-mão.
# Braços/mãos: reaproveitados do public/models/sniper.glb atual (LeftArmPivot/RightArmPivot intactos).
# Uso:
#   blender -b --python scripts/art/build_sniper.py                  -> gera public/models/sniper.glb
#   blender -b --python scripts/art/build_sniper.py -- --preview a.png [vista]
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import design2_common as dc  # noqa: E402
from design2_common import (  # noqa: E402
    box, cut, cyl, fillet, finish, fluted, grip_group, lathe, loft_y, pic_rail, prism_x, prism_y, prism_z,
    revolve, rrect, screw, sharp_smooth, tube,
)

BORE_Z = 0.014
SCOPE_Z = 0.106


def engravings():
    """Marcações finas gravadas a laser no lado esquerdo da ação."""
    p = dc.Plate((0.075, 0.018), (0.110, 0.036))
    p.text('LUZ NEGRA  OFICINA SUL', 0.128, 0.0290, 0.0034, anchor='l')
    p.text('SNIPER DE CARGA LN-X4', 0.128, 0.0235, 0.0024, anchor='l')
    p.line(0.128, 0.0205, 0.040, 0.0205, 0.0007)
    p.frame(0.128, 0.0170, 0.074, 0.0010, 0.0008)
    p.text('CAL PIGMENTO UV', 0.101, 0.0115, 0.0030)
    p.text('N 0522-SP', 0.101, 0.0050, 0.0030)
    return [p.decal('EngraveSniperAction', x=(-0.030, -0.020))]


def grafites():
    """Pichação densa por cima do corpo, da luneta e da coronha (lado esquerdo)."""
    g, s = dc.graf, dc.splat
    return [
        # guarda-mão (além do VELOCIDADE)
        s('ciano', 41, (0.200, -0.010), 0.040),
        g('13-coroa-neon.webp', (0.400, 0.030), 0.030, rot=-8, kind='sticker'),
        # ação e chassi inferior
        g('20-fuga-subway.webp', (0.050, -0.028), 0.070, rot=-2, sat=0.95),
        g('14-boca-presas.webp', (0.142, 0.032), 0.030, rot=6, kind='sticker'),
        s('magenta', 42, (-0.020, 0.046), 0.032),
        # carregador e empunhadura
        g('05-tag-v1b3.webp', (0.086, -0.095), 0.046, rot=-20),
        s('acido', 43, (0.060, -0.128), 0.030),
        g('22-tenis-parkour.webp', (-0.102, -0.080), 0.034, rot=14, kind='sticker'),
        # coronha
        g('19-pulso-tag.webp', (-0.242, 0.033), 0.050, rot=-2),
        g('18-caos-throwup.webp', (-0.022, 0.018), 0.060, rot=-3, sat=0.95),
        s('acido', 46, (0.334, -0.008), 0.034),
        s('amarelo', 44, (-0.292, 0.004), 0.032),
        # luneta
        g('08-tag-zero-99.webp', (0.200, 0.106), 0.048, x=(-0.045, 0.0), rot=-4),
        s('violeta', 45, (-0.110, 0.110), 0.030, x=(-0.045, 0.0)),
        g('06-frase-nao-para.webp', (-0.058, 0.106), 0.036, x=(-0.045, 0.0), rot=-4),
        g('07-frase-sem-freio.webp', (0.300, -0.012), 0.044, side='T', x=(0.030, 0.110), rot=90),
        s('magenta', 47, (0.120, -0.014), 0.032, side='T', x=(0.030, 0.110)),
        g('11-fantasma-neon.webp', (0.120, 0.120), 0.030, x=(-0.045, 0.0), rot=6, kind='sticker'),
    ]


def make_materials():
    dc.PAINT['decals'] = [
        # Olho escorrendo pintado no bolso da ação (lado esquerdo, visível na tela)
        dict(img=dc.art('10-olho-escorrendo.webp'), side='L', c=(-0.106, 0.022), size=(0.066, 0.066), rot=-2,
             x=(-0.040, -0.018), kind='spray', sat=0.92, val=0.95, group='body'),
        # "VELOCIDADE" no guarda-mão (a sniper premia quem corre)
        dict(img=dc.art('17-velocidade-wildstyle.webp'), side='L', c=(0.262, 0.018), size=(0.118, 0.118), rot=0,
             x=(-0.040, -0.018), kind='spray', sat=0.9, val=0.95, group='body'),
        # Adesivo da máscara na coronha
        dict(img=dc.art('16-mascara-estrela.webp'), side='L', c=(-0.198, 0.004), size=(0.032, 0.032), rot=8,
             x=(-0.040, -0.016), kind='sticker', group='poly'),
    ] + engravings()
    dc.PAINT['decals'] += grafites()
    dc.PAINT['fades'] = [
        # Frente do guarda-mão com spray violeta esfumado
        dict(group='body', axis='Y', a0=0.362, a1=0.410, color=(0.20, 0.035, 0.50), rough=0.46, noise=0.7, opacity=0.95),
    ]
    return dc.standard_materials((0.56, 0.30, 1.0), heat=(0.64, 0.73))


def build_sniper(m):
    parts, glass, neon = [], [], []
    A = parts.append

    # ---------------- 1. AÇÃO (topo arredondado) + ferrolho ----------------
    def asec(w, zb, zt):
        return fillet([(-w, zb), (w, zb), (w, zt), (-w, zt)], [0.003, 0.003, 0.016, 0.016], 6)

    action = loft_y('Action', [
        (-0.182, asec(0.0210, -0.004, 0.050)),
        (-0.174, asec(0.0250, -0.010, 0.054)),
        (0.158, asec(0.0250, -0.010, 0.054)),
        (0.166, asec(0.0230, -0.008, 0.051)),
    ], m['coat'])
    cut(action, [
        prism_x('pk', rrect(-0.150, -0.060, 0.000, 0.040, 0.006), -0.045, -0.0232, None),            # bolso do grafite
        prism_x('ej', rrect(-0.040, 0.046, 0.012, 0.042, 0.005), 0.012, 0.045, None),                 # janela de ejeção
        prism_x('cm', rrect(-0.046, -0.010, 0.0400, 0.0470, 0.0025), -0.045, -0.0170, None),          # janela do medidor de carga
    ])
    A(finish(action, 0.0011, 2))
    A(finish(cyl('BoltBody', 0.0098, 0.094, (0.0105, -0.000, 0.027), m['bright'], segs=40), 0.0005, 1))
    bolt_lugs = cyl('BoltShroud', 0.0125, 0.020, (0.0, -0.190, 0.027), m['coat_plain'], segs=40)
    A(finish(bolt_lugs, 0.0008, 2))
    A(tube('BoltHandle', [(0.016, -0.030, 0.027), (0.032, -0.034, 0.024), (0.046, -0.040, 0.014), (0.054, -0.044, 0.004)], 0.0036, m['bright'], res=12, bev_res=3))
    knob = [(0.0, -0.011), (0.0060, -0.0105)]
    z = -0.008
    while z < 0.008:
        knob += [(0.0098, z), (0.0098, z + 0.0018), (0.0090, z + 0.0026), (0.0090, z + 0.0036)]
        z += 0.0040
    knob += [(0.0080, 0.0105), (0.0, 0.011)]
    A(sharp_smooth(revolve('BoltKnob', knob, 32, (0.058, -0.046, -0.004), m['coat_plain'], axis='Z'), 35))
    for i in range(3):  # medidor de carga: 3 traços neon na janela
        yy = -0.040 + i * 0.012
        neon.append(sharp_smooth(prism_x(f'NeonCharge{i}', rrect(yy, yy + 0.0075, 0.0413, 0.0457, 0.0012), -0.0222, -0.0212, m['neon'])))

    # ---------------- 2. CHASSI INFERIOR + CARREGADOR ----------------
    low = [(-0.172, -0.006), (0.150, -0.006), (0.154, -0.026), (0.126, -0.048), (0.024, -0.048), (0.006, -0.034), (-0.150, -0.032), (-0.172, -0.020)]
    lower = prism_x('Lower', fillet(low, [0.002, 0.002, 0.006, 0.004, 0.004, 0.005, 0.004, 0.004]), -0.0220, 0.0220, m['coat'])
    cut(lower, [prism_z('mw', rrect(-0.0152, 0.0152, 0.030, 0.118, 0.003), -0.07, -0.036, None),
                prism_x('tw', rrect(-0.050, -0.026, -0.040, -0.026, 0.003), -0.006, 0.006, None)])
    A(finish(lower, 0.0010, 2))
    A(finish(prism_x('Magazine', fillet([(0.032, -0.040), (0.116, -0.040), (0.119, -0.128), (0.036, -0.131)], [0.0, 0.0, 0.004, 0.004]),
                     -0.0145, 0.0145, m['poly']), 0.0014, 2))
    A(finish(prism_x('MagBase', fillet([(0.031, -0.128), (0.122, -0.124), (0.124, -0.136), (0.033, -0.140)], 0.002), -0.0160, 0.0160, m['steel']), 0.0008, 2))
    A(finish(prism_x('MagRelease', rrect(0.120, 0.136, -0.046, -0.038, 0.002), -0.008, 0.008, m['steel']), 0.0005, 1))
    for s in (-1, 1):
        A(screw(f'ActScrewA{s}', s * 0.0250, -0.150, 0.042, s, m))
        A(screw(f'ActScrewB{s}', s * 0.0250, 0.140, 0.042, s, m))

    # ---------------- 3. TRILHO + GUARDA-MÃO ----------------
    A(pic_rail('Rail', -0.172, 0.160, 0.054, m['coat']))

    def hsec(w, zb, zt, c=0.0090):
        return [(-w + c, zb), (w - c, zb), (w, zb + c), (w, zt - c), (w - c, zt), (-w + c, zt), (-w, zt - c), (-w, zb + c)]

    fore = loft_y('Forend', [
        (0.152, hsec(0.0262, -0.0210, 0.0480)),
        (0.160, hsec(0.0270, -0.0235, 0.0490)),
        (0.410, hsec(0.0255, -0.0210, 0.0460)),
        (0.422, hsec(0.0230, -0.0170, 0.0430)),
    ], m['coat'])
    fc = []
    for i, yy in enumerate((0.318, 0.358, 0.394)):
        for s in (-1, 1):
            fc.append(prism_x(f'ml{i}{s}', rrect(yy - 0.014, yy + 0.014, 0.004, 0.012, 0.0034), s * 0.0225, s * 0.04, None))
    fc.append(prism_x('nslit', rrect(0.300, 0.392, 0.0290, 0.0335, 0.0020), -0.04, -0.0230, None))
    for i, yy in enumerate((0.200, 0.240, 0.280, 0.320, 0.360)):
        fc.append(prism_z(f'bs{i}', rrect(-0.0042, 0.0042, yy - 0.011, yy + 0.011, 0.0035), -0.040, -0.016, None))
    cut(fore, fc)
    A(finish(fore, 0.0010, 2))
    neon.append(sharp_smooth(prism_x('NeonForeSlit', rrect(0.3015, 0.3905, 0.0298, 0.0327, 0.0013), -0.0248, -0.0238, m['neon'])))
    for s in (-1, 1):
        A(screw(f'ForeScrew{s}', s * 0.0270, 0.168, 0.030, s, m))

    # ---------------- 4. CANO + luva de aletas + FREIO DE BOCA ----------------
    A(finish(fluted('Barrel', 0.0120, 0.0026, 8, 0.410, 0.640, 0.0, BORE_Z, m['steel']), 0.0004, 1, angle=50))
    fins = [(0.0140, 0.428)]
    t = 0.430
    while t < 0.498:
        fins += [(0.0205, t), (0.0205, t + 0.0035), (0.0150, t + 0.0045), (0.0150, t + 0.0085)]
        t += 0.0095
    fins += [(0.0160, 0.502), (0.0140, 0.504)]
    A(sharp_smooth(revolve('CoolingSleeve', fins + [(0.0125, 0.504), (0.0125, 0.428)], 48, (0.0, 0.0, BORE_Z), m['coat_plain']), 35))
    A(finish(lathe('BrakeNut', [(0.0155, -0.004), (0.0155, 0.004)], 6, (0.0, 0.634, BORE_Z), m['steel']), 0.0006, 1))

    def bsec(w, h):
        return [(x, z + BORE_Z) for x, z in fillet([(-w, -h), (w, -h), (w, h), (-w, h)], 0.006, 4)]

    brake = loft_y('MuzzleBrake', [(0.638, bsec(0.0175, 0.0165)), (0.646, bsec(0.0205, 0.0185)), (0.720, bsec(0.0205, 0.0185)),
                                   (0.729, bsec(0.0170, 0.0155))], m['burnt'])
    bc = [prism_x(f'bp{i}', rrect(yy - 0.010, yy + 0.010, BORE_Z - 0.0100, BORE_Z + 0.0100, 0.004), -0.04, 0.04, None)
          for i, yy in enumerate((0.664, 0.698))]
    bc += [cyl(f'bt{i}', 0.0030, 0.03, (0.0, yy, BORE_Z + 0.018), None, axis='Z', segs=16) for i, yy in enumerate((0.650, 0.681, 0.714))]
    bc.append(cyl('bb', 0.0070, 0.04, (0.0, 0.725, BORE_Z), None, segs=24))
    cut(brake, bc)
    A(finish(brake, 0.0007, 2))

    # ---------------- 5. BÍPODE recolhido ----------------
    A(finish(prism_x('BipodMount', fillet([(0.388, -0.021), (0.412, -0.021), (0.410, -0.034), (0.390, -0.034)], 0.003), -0.012, 0.012, m['coat_plain']), 0.0008, 2))
    for s in (-1, 1):
        A(tube(f'BipodLeg{s}', [(s * 0.0095, 0.402, -0.030), (s * 0.0095, 0.470, -0.026), (s * 0.0095, 0.540, -0.020)], 0.0040, m['steel'], res=6, bev_res=3))
        A(finish(cyl(f'BipodFoot{s}', 0.0060, 0.014, (s * 0.0095, 0.546, -0.020), m['rubber'], segs=20), 0.0008, 1))
        A(finish(cyl(f'BipodPivot{s}', 0.0040, 0.004, (s * 0.0135, 0.400, -0.029), m['bright'], axis='X', segs=16), 0.0003, 1))

    # ---------------- 6. LUNETA ----------------
    scope_prof = [(0.0, -0.160), (0.0235, -0.158), (0.0245, -0.152), (0.0245, -0.112), (0.0215, -0.104), (0.0160, -0.088),
                  (0.0155, -0.080), (0.0155, 0.096), (0.0180, 0.110), (0.0275, 0.150), (0.0285, 0.156), (0.0285, 0.244),
                  (0.0292, 0.248), (0.0292, 0.258), (0.0, 0.258)]
    scope = revolve('ScopeTube', scope_prof, 56, (0.0, 0.0, SCOPE_Z), m['coat_plain'])
    cut(scope, [cyl('so', 0.0248, 0.040, (0.0, 0.258, SCOPE_Z), None, segs=48),
                cyl('se', 0.0195, 0.024, (0.0, -0.160, SCOPE_Z), None, segs=40)])
    A(sharp_smooth(finish(scope, 0.0006, 2, angle=40), 40))
    zr = [(0.0155, -0.122)]
    t = -0.1205
    while t < -0.100:
        zr += [(0.0262, t), (0.0262, t + 0.0016), (0.0252, t + 0.0024), (0.0252, t + 0.0032)]
        t += 0.0032
    zr += [(0.0155, -0.098)]
    A(sharp_smooth(revolve('ZoomRing', zr, 56, (0.0, 0.0, SCOPE_Z), m['coat_plain']), 35))
    A(finish(prism_y('ThrowLever', fillet([(-0.0300, SCOPE_Z + 0.004), (-0.0240, SCOPE_Z + 0.004), (-0.0240, SCOPE_Z + 0.012), (-0.0300, SCOPE_Z + 0.014)], 0.0015),
                     -0.114, -0.106, m['steel']), 0.0004, 1))
    glass.append(sharp_smooth(cyl('ScopeLensFront', 0.0248, 0.0012, (0.0, 0.2385, SCOPE_Z), m['glass'], segs=48)))
    glass.append(sharp_smooth(cyl('ScopeLensRear', 0.0195, 0.0012, (0.0, -0.1475, SCOPE_Z), m['glass'], segs=40)))
    # sela das torres + 3 torres serrilhadas
    A(finish(loft_y('TurretSaddle', [(yy, [(x, z + SCOPE_Z) for x, z in fillet([(-w, -w), (w, -w), (w, w), (-w, w)], 0.007, 4)])
                                     for yy, w in ((-0.012, 0.0172), (-0.008, 0.0200), (0.024, 0.0200), (0.028, 0.0172))], m['coat_plain']), 0.0008, 2))

    def turret(name, axis, sign, r, h):
        prof = [(0.0, 0.0), (r * 0.8, 0.0), (r * 0.8, 0.004)]
        tt = 0.0045
        while tt < h - 0.002:
            prof += [(r, tt), (r, tt + 0.0012), (r - 0.0008, tt + 0.0018), (r - 0.0008, tt + 0.0024)]
            tt += 0.0024
        prof += [(r, h - 0.0015), (r - 0.0012, h), (0.0, h)]
        prof = [(rr, sign * tt2) for rr, tt2 in prof]
        if sign < 0:
            prof = list(reversed(prof))
        c = {'Z': (0.0, 0.008, SCOPE_Z + 0.019), 'X': (sign * 0.019, 0.008, SCOPE_Z)}[axis]
        return sharp_smooth(revolve(name, prof, 40, c, m['coat_plain'], axis=axis), 35)

    A(turret('TurretElev', 'Z', 1, 0.0115, 0.018))
    A(turret('TurretWind', 'X', 1, 0.0105, 0.015))
    A(turret('TurretPara', 'X', -1, 0.0105, 0.015))
    A(finish(cyl('ElevCap', 0.0080, 0.0020, (0.0, 0.008, SCOPE_Z + 0.0380), m['bright'], axis='Z', segs=32), 0.0004, 1))
    for i, yy in enumerate((-0.060, 0.070)):
        A(finish(dc.revolve(f'ScopeRing{i}', fillet([(0.0155, -0.008), (0.0200, -0.008), (0.0200, 0.008), (0.0155, 0.008)], 0.0015, 2),
                            48, (0.0, yy, SCOPE_Z), m['coat_plain']), 0.0, 1))
        A(finish(prism_y(f'RingBase{i}', fillet([(-0.013, 0.0630), (0.013, 0.0630), (0.016, 0.0700), (0.010, 0.0880), (-0.010, 0.0880), (-0.016, 0.0700)], 0.002),
                         yy - 0.008, yy + 0.008, m['coat_plain']), 0.0008, 2))
        for s in (-1, 1):
            A(finish(cyl(f'RingBolt{i}{s}', 0.0026, 0.004, (s * 0.0205, yy, SCOPE_Z + 0.009), m['bright'], axis='X', segs=12), 0.0003, 1))
        A(finish(cyl(f'RingClamp{i}', 0.0032, 0.004, (-0.0170, yy, 0.0700), m['bright'], axis='X', segs=12), 0.0003, 1))

    # ---------------- 7. EMPUNHADURA + CORONHA ESQUELETADA ----------------
    parts.extend(grip_group(m, dy=-0.008, dz=0.0, guard_front=(0.022, -0.034)))
    st = [(-0.165, 0.012), (-0.180, 0.040), (-0.300, 0.040), (-0.312, 0.030), (-0.312, -0.058), (-0.300, -0.066),
          (-0.284, -0.064), (-0.250, -0.020), (-0.220, -0.010), (-0.165, -0.030)]
    stock = prism_x('Stock', fillet(st, [0.004, 0.010, 0.006, 0.004, 0.004, 0.006, 0.008, 0.020, 0.012, 0.004], 5), -0.0200, 0.0200, m['poly'])
    cut(stock, [
        prism_x('h1', fillet([(-0.298, 0.028), (-0.298, -0.006), (-0.244, -0.006), (-0.226, 0.028)], 0.005, 4), -0.05, 0.05, None),
        prism_x('h2', fillet([(-0.298, -0.016), (-0.298, -0.052), (-0.288, -0.052), (-0.262, -0.016)], 0.005, 4), -0.05, 0.05, None),
    ])
    A(finish(stock, 0.0018, 2))
    for yy in (-0.214, -0.278):
        A(finish(cyl(f'CheekRod{yy}', 0.0032, 0.016, (0.0, yy, 0.047), m['bright'], axis='Z', segs=16), 0.0003, 1))
    A(finish(prism_y('CheekPad', fillet([(-0.0190, 0.053), (0.0190, 0.053), (0.0190, 0.064), (-0.0190, 0.064)], [0.002, 0.002, 0.005, 0.005], 3),
                     -0.292, -0.200, m['rubber']), 0.0012, 2))
    pad = prism_x('ButtPad', fillet([(-0.311, 0.038), (-0.321, 0.036), (-0.322, -0.060), (-0.311, -0.065)], [0.002, 0.004, 0.004, 0.002]),
                  -0.0215, 0.0215, m['rubber'])
    cut(pad, [box(f'bp{i}', (0.05, 0.004, 0.0024), (0.0, -0.3225, -0.052 + i * 0.0125), None) for i in range(7)])
    A(finish(pad, 0.0006, 1))
    A(finish(dc.revolve('QDSocket', fillet([(0.0035, -0.002), (0.0062, -0.002), (0.0062, 0.002), (0.0035, 0.002)], 0.0006, 2),
                        24, (-0.0200, -0.304, -0.050), m['bright'], axis='X'), 0.0, 1))

    # ---------------- 8. MOSTRADOR HOLOGRÁFICO de carga (pequeno, virado para o jogador) ----------------
    A(finish(box('HoloClamp', (0.010, 0.014, 0.010), (-0.0200, -0.028, 0.0520), m['coat_plain']), 0.0008, 2))
    scr_mat = dc.holo_mat('SniperHoloDisplay', dc.holo_image('SniperHoloImg', 'CARGA', 2, 2, (0.36, 0.16, 0.74)), 1.0)
    housing, screen = dc.holo_display('Sniper', (-0.0285, -0.0265, 0.0605), (0.0240, 0.0155), (-0.55, -0.65, 0.52), m, scr_mat)
    A(housing)

    return parts, glass, neon, [screen]


def main():
    dc.run_weapon('Sniper', 'sniper.glb', make_materials, build_sniper)


if __name__ == '__main__':
    main()
