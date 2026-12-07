# Rifle Cinético, design 2 (Blender 5.3 headless).
# Carabina moderna customizada no estilo punk: receptor monolítico em cerakote grafite com o alumínio
# escovado aparecendo nas quinas gastas, trilho com rasgos reais, guarda-mão longo com rasgos M-LOK e
# a frente pintada à mão com spray magenta, freio de boca de aço queimado, coronha esqueletada,
# mira fechada compacta e um cartucho de Tinta UV de vidro encaixado no lado esquerdo (o neon fica
# só no líquido, num filete do guarda-mão e no ponto da mira).
# Braços/mãos: reaproveitados do public/models/rifle.glb atual (LeftArmPivot/RightArmPivot intactos).
# Uso:
#   blender -b --python scripts/art/build_rifle.py                  -> gera public/models/rifle.glb
#   blender -b --python scripts/art/build_rifle.py -- --preview a.png [vista]  -> só render de conferência
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import design2_common as dc  # noqa: E402
from design2_common import (  # noqa: E402
    screw, box, cut, cyl, fillet, finish, fluted, lathe, loft_y, prism_x, prism_y, prism_z,
    rrect, sharp_smooth, tube,
)

OUT_GLB = os.path.join(dc.OUT_DIR, 'rifle.glb')
BORE_Z = 0.014  # eixo do cano


def engravings():
    """Marcações finas gravadas a laser no lado esquerdo (texto próprio do LUZ NEGRA)."""
    out = []
    # 1. faixa abaixo do cartucho de tinta (receptor superior)
    p = dc.Plate((0.050, 0.0045), (0.100, 0.011))
    p.text('LUZ NEGRA  OFICINA SUL', 0.098, 0.0062, 0.0034, anchor='l')
    p.text('RIFLE CINETICO LN-R1', 0.098, 0.0015, 0.0024, anchor='l')
    p.line(0.098, -0.0006, 0.004, -0.0006, 0.0007)
    out.append(p.decal('EngraveRifleUpper', x=(-0.032, -0.022)))
    # 2. plaqueta no poço do carregador (receptor inferior)
    p = dc.Plate((0.070, -0.034), (0.066, 0.040))
    p.frame(0.101, -0.016, 0.039, -0.052, 0.0008)
    p.text('CAL PIGMENTO UV', 0.070, -0.0225, 0.0034)
    p.text('N 0417-SP', 0.070, -0.0305, 0.0034)
    p.line(0.096, -0.0365, 0.044, -0.0365, 0.0007)
    p.text('TINTA SOB PRESSAO', 0.070, -0.0425, 0.0024)
    p.text('>>', 0.090, -0.0475, 0.0026)
    out.append(p.decal('EngraveRifleMagwell', x=(-0.030, -0.018)))
    # 3. seletor de tiro: T (trava, atrás), S (semi, em cima), R (rajada, na frente)
    p = dc.Plate((-0.074, -0.020), (0.040, 0.026))
    p.text('T', -0.088, -0.0130, 0.0036)
    p.text('S', -0.074, -0.0255, 0.0036)
    p.text('R', -0.060, -0.0255, 0.0036)
    for yy, zz in ((-0.0822, -0.0170), (-0.0740, -0.0210), (-0.0658, -0.0210)):
        p.line(yy, zz, yy, zz - 0.0012, 0.0008)
    out.append(p.decal('EngraveRifleSelector', x=(-0.026, -0.018)))
    # 4. índice do guarda-mão: régua fina e o número de cada rasgo M-LOK
    p = dc.Plate((0.205, 0.0005), (0.180, 0.012), ppm=12000)
    for i in range(18):
        yy = 0.122 + i * 0.010
        p.line(yy, 0.0045, yy, 0.0045 - (0.0030 if i % 5 == 0 else 0.0016), 0.0006)
    p.line(0.122, 0.0045, 0.292, 0.0045, 0.0006)
    for i, yy in enumerate((0.268, 0.226, 0.184, 0.142)):
        p.text(str(i + 1), yy, -0.0012, 0.0034)
    out.append(p.decal('EngraveRifleHandguard', x=(-0.034, -0.024)))
    return out


def grafites():
    """Pichação densa por cima do corpo (lado esquerdo, o que aparece na tela), metal das peças à mostra entre elas."""
    g, s = dc.graf, dc.splat
    return [
        # guarda-mão
        g('03-corre-wildstyle.webp', (0.172, 0.014), 0.100, rot=-3, sat=0.95),
        s('ciano', 11, (0.262, -0.012), 0.050),
        g('15-setas-raios.webp', (0.300, 0.024), 0.044, rot=8, kind='sticker'),
        g('08-tag-zero-99.webp', (0.228, 0.036), 0.040, rot=-10),
        # receptor e poço do carregador
        g('14-boca-presas.webp', (-0.006, -0.032), 0.036, rot=-6, kind='sticker'),
        s('magenta', 12, (-0.138, 0.040), 0.042),
        g('19-pulso-tag.webp', (0.040, -0.004), 0.050, rot=-4),
        s('amarelo', 13, (0.112, 0.000), 0.030),
        # carregador e empunhadura
        s('acido', 14, (0.100, -0.138), 0.034),
        g('22-tenis-parkour.webp', (-0.102, -0.080), 0.036, rot=14, kind='sticker'),
        g('07-frase-sem-freio.webp', (-0.112, -0.112), 0.036, rot=72),
        # coronha
        s('ciano', 15, (-0.282, 0.040), 0.036),
        g('06-frase-nao-para.webp', (-0.262, -0.030), 0.042, rot=-38),
        # topo do guarda-mão (visto de cima em primeira pessoa)
        g('05-tag-v1b3.webp', (0.200, -0.016), 0.040, side='T', x=(0.030, 0.080), rot=90),
        s('magenta', 16, (0.290, -0.012), 0.036, side='T', x=(0.030, 0.110)),
        g('19-pulso-tag.webp', (-0.060, -0.014), 0.044, side='T', x=(0.030, 0.110), rot=90),
        s('ciano', 17, (0.070, -0.012), 0.030, side='T', x=(0.030, 0.110)),
    ]


def make_materials():
    dc.PAINT['decals'] = [
        # Grafite "RUSH" pintado no bolso do receptor (lado esquerdo, o que aparece na tela)
        dict(img=dc.art('04-rush-subway.webp'), side='L', c=(-0.080, 0.022), size=(0.112, 0.112), rot=-4,
             x=(-0.040, -0.020), kind='spray', sat=0.92, val=0.95, group='body'),
        # Adesivo da pantera na coronha
        dict(img=dc.art('21-pantera-neon.webp'), side='L', c=(-0.226, 0.016), size=(0.044, 0.044), rot=6,
             x=(-0.040, -0.016), kind='sticker', group='poly'),
        # Tag "V1B3" no carregador
        dict(img=dc.art('05-tag-v1b3.webp'), side='L', c=(0.074, -0.100), size=(0.052, 0.052), rot=-22,
             x=(-0.030, -0.008), kind='spray', sat=0.9, group='poly'),
    ] + engravings()
    dc.PAINT['decals'] += grafites()
    dc.PAINT['fades'] = [
        # Frente do guarda-mão pintada à mão com spray magenta (esfumado para trás)
        dict(group='body', axis='Y', a0=0.238, a1=0.300, color=(0.50, 0.018, 0.20), rough=0.44, noise=0.7, opacity=0.95),
        # Mesmo spray na ponta da coronha (pintura de dupla cor feita à mão)
        dict(group='poly', axis='Y', a0=-0.268, a1=-0.300, color=(0.50, 0.018, 0.20), rough=0.50, noise=0.7, opacity=0.95),
    ]
    return dc.standard_materials((0.0, 0.85, 1.0), heat=(0.455, 0.556))


def build_rifle(m):
    parts = []
    glass = []
    neon = []
    A = parts.append

    # ---------------- 1. RECEPTOR SUPERIOR (monolítico, chanfrado) ----------------
    def up_sec(w, zb, zt, ch=0.0068, bch=0.0024):
        return [(-w, zb + bch), (-w + bch, zb), (w - bch, zb), (w, zb + bch), (w, zt - ch), (w - ch, zt), (-w + ch, zt), (-w, zt - ch)]

    upper = loft_y('UpperReceiver', [
        (-0.155, up_sec(0.0215, -0.004, 0.0490)),
        (-0.148, up_sec(0.0250, -0.008, 0.0515)),
        (0.114, up_sec(0.0250, -0.008, 0.0515)),
        (0.120, up_sec(0.0235, -0.006, 0.0500)),
    ], m['coat'])
    cut(upper, [
        # bolso de alívio do lado esquerdo (onde vai o grafite)
        prism_x('c1', rrect(-0.138, -0.026, 0.002, 0.040, 0.006), -0.040, -0.0232, None),
        # janela de ejeção (direita)
        prism_x('c2', rrect(-0.052, 0.026, 0.010, 0.036, 0.004), 0.0195, 0.040, None),
        # berço do cartucho de Tinta UV (esquerda)
        cyl('c3', 0.0088, 0.106, (-0.0262, 0.042, 0.024), None, axis='Y', segs=40),
    ])
    A(finish(upper, 0.0011, 2))
    # ferrolho visto pela janela de ejeção
    bolt = box('BoltCarrier', (0.006, 0.074, 0.024), (0.0185, -0.013, 0.023), m['bright'])
    cut(bolt, prism_x('bc', rrect(-0.020, 0.004, 0.019, 0.027, 0.002), 0.019, 0.03, None))
    A(finish(bolt, 0.0006, 1))
    # defletor de cápsulas
    A(finish(prism_x('Deflector', fillet([(-0.068, 0.008), (-0.054, 0.008), (-0.054, 0.040), (-0.064, 0.040), (-0.070, 0.024)], 0.003),
                     0.0235, 0.0305, m['coat_plain']), 0.0010, 2))

    # ---------------- 2. TRILHO SUPERIOR com rasgos reais ----------------
    rail_prof = [(-0.0080, 0.0510), (0.0080, 0.0510), (0.0080, 0.0535), (0.0106, 0.0558), (0.0106, 0.0583),
                 (0.0094, 0.0600), (-0.0094, 0.0600), (-0.0106, 0.0583), (-0.0106, 0.0558), (-0.0080, 0.0535)]
    rail = prism_y('TopRail', rail_prof, -0.150, 0.333, m['coat'])
    slots = []
    y = -0.142
    while y < 0.326:
        slots.append(box(f'rs{y:.3f}', (0.030, 0.0052, 0.006), (0.0, y, 0.0612), None))
        y += 0.010
    cut(rail, slots)
    A(finish(rail, 0.0005, 1))

    # ---------------- 3. GUARDA-MÃO longo, octogonal, M-LOK ----------------
    def hg_sec(w, zb, zt, ct=0.0092, cb=0.0105):
        return [(-w + cb, zb), (w - cb, zb), (w, zb + cb), (w, zt - ct), (w - ct, zt), (-w + ct, zt), (-w, zt - ct), (-w, zb + cb)]

    hg = loft_y('Handguard', [
        (0.110, hg_sec(0.0262, -0.0235, 0.0510)),
        (0.117, hg_sec(0.0276, -0.0260, 0.0510)),
        (0.326, hg_sec(0.0276, -0.0260, 0.0510)),
        (0.336, hg_sec(0.0248, -0.0215, 0.0495)),
    ], m['coat'])
    cutters = []
    for i, yy in enumerate((0.142, 0.184, 0.226, 0.268)):
        for s in (-1, 1):
            cutters.append(prism_x(f'ml{i}{s}', rrect(yy - 0.0155, yy + 0.0155, 0.0085, 0.0165, 0.0036),
                                   s * 0.0238, s * 0.040, None))
    for i, yy in enumerate((0.150, 0.190, 0.230, 0.270, 0.306)):
        cutters.append(prism_z(f'mb{i}', rrect(-0.0042, 0.0042, yy - 0.012, yy + 0.012, 0.0035), -0.040, -0.0225, None))
    # canal do filete neon (lado esquerdo, na frente da mão)
    cutters.append(prism_x('neonch', rrect(0.286, 0.322, 0.0270, 0.0330, 0.0028), -0.040, -0.0258, None))
    cut(hg, cutters)
    A(finish(hg, 0.0010, 2))
    neon.append(finish(prism_x('NeonRail', rrect(0.2875, 0.3205, 0.0281, 0.0319, 0.0018), -0.0262, -0.0250, m['neon']), 0.0, 1))
    # trava frontal da mão (polímero)
    A(finish(prism_x('HandStop', fillet([(0.262, -0.022), (0.304, -0.022), (0.300, -0.034), (0.288, -0.045), (0.276, -0.046)],
                                        [0.002, 0.003, 0.004, 0.004, 0.004]), -0.0105, 0.0105, m['poly']), 0.0012, 2))
    for s in (-1, 1):
        A(screw(f'HgScrewA{s}', s * 0.0276, 0.124, 0.031, s, m))
        A(screw(f'HgScrewB{s}', s * 0.0276, 0.124, 0.000, s, m))

    # ---------------- 4. CANO canelado + porca + freio de boca de aço queimado ----------------
    A(finish(fluted('Barrel', 0.0102, 0.0024, 6, 0.330, 0.454, 0.0, BORE_Z, m['steel']), 0.0004, 1, angle=50))
    A(finish(lathe('JamNut', [(0.0146, -0.003), (0.0146, 0.003)], 6, (0.0, 0.4555, BORE_Z), m['steel']), 0.0006, 1))
    comp = lathe('Compensator', [(0.0128, 0.0), (0.0148, 0.0025), (0.0148, 0.010), (0.0158, 0.0125), (0.0158, 0.090),
                                  (0.0150, 0.095), (0.0120, 0.099)], 40, (0.0, 0.457, BORE_Z), m['burnt'])
    cc = []
    for s in (-1, 1):  # faces retas laterais
        cc.append(box(f'cf{s}', (0.010, 0.080, 0.040), (s * (0.0128 + 0.005), 0.508, BORE_Z), None))
    for i, yy in enumerate((0.484, 0.505, 0.526)):  # janelas laterais vazadas
        cc.append(prism_x(f'cp{i}', rrect(yy - 0.0075, yy + 0.0075, BORE_Z - 0.0062, BORE_Z + 0.0062, 0.0025), -0.03, 0.03, None))
    for i, yy in enumerate((0.490, 0.510, 0.530)):  # furos de cima (seguram o cano baixo)
        cc.append(cyl(f'ct{i}', 0.0026, 0.03, (0.0, yy, BORE_Z + 0.015), None, axis='Z', segs=16))
    cc.append(cyl('cb', 0.0058, 0.05, (0.0, 0.556, BORE_Z), None, axis='Y', segs=24))
    cut(comp, cc)
    A(finish(comp, 0.0006, 2))

    # ---------------- 5. RECEPTOR INFERIOR + controles ----------------
    low_pts = [(-0.146, -0.008), (0.118, -0.008), (0.122, -0.022), (0.117, -0.050), (0.109, -0.059), (0.033, -0.059),
               (0.026, -0.049), (0.012, -0.034), (-0.062, -0.032), (-0.106, -0.032), (-0.134, -0.030), (-0.146, -0.020)]
    lower = prism_x('LowerReceiver', fillet(low_pts, [0.002, 0.002, 0.004, 0.006, 0.004, 0.003, 0.004, 0.005, 0.0, 0.0, 0.006, 0.004]),
                    -0.0215, 0.0215, m['coat'])
    cut(lower, [
        prism_z('mw', rrect(-0.0142, 0.0142, 0.033, 0.098, 0.003), -0.075, -0.040, None),  # poço do carregador
        prism_x('tw', rrect(-0.046, -0.022, -0.040, -0.026, 0.003), -0.006, 0.006, None),  # fenda do gatilho
    ])
    A(finish(lower, 0.0010, 2))
    # guarda-mato integrado
    A(tube('TriggerGuard', [(0.0, -0.066, -0.028), (0.0, -0.060, -0.064), (0.0, -0.030, -0.070), (0.0, 0.004, -0.064), (0.0, 0.018, -0.034)],
           0.0034, m['coat'], res=16, bev_res=3))
    A(finish(prism_x('Trigger', fillet([(-0.032, -0.027), (-0.026, -0.027), (-0.031, -0.042), (-0.030, -0.056), (-0.036, -0.058), (-0.039, -0.043)],
                                       [0.0, 0.0, 0.004, 0.002, 0.002, 0.006]), -0.0028, 0.0028, m['bright']), 0.0004, 1))
    for s in (-1, 1):
        # seletor de tiro ambidestro
        sx = s * 0.0215
        A(finish(cyl(f'SelHub{s}', 0.0056, 0.0026, (sx + s * 0.0013, -0.074, -0.014), m['steel'], axis='X', segs=24), 0.0004, 1))
        A(finish(prism_x(f'SelLever{s}', fillet([(-0.077, -0.0175), (-0.050, -0.0120), (-0.049, -0.0150), (-0.074, -0.0215)], 0.0018),
                         sx + s * 0.0022, sx + s * 0.0046, m['steel']), 0.0004, 1))
        # pinos de desmontagem
        A(finish(cyl(f'PinR{s}', 0.0042, 0.0016, (sx + s * 0.0008, -0.118, -0.017), m['bright'], axis='X', segs=20), 0.0003, 1))
        A(finish(cyl(f'PinF{s}', 0.0042, 0.0016, (sx + s * 0.0008, 0.101, -0.017), m['bright'], axis='X', segs=20), 0.0003, 1))
    # trava do ferrolho (esquerda) e botão do carregador (direita)
    A(finish(prism_x('BoltCatch', fillet([(0.004, -0.006), (0.024, -0.006), (0.026, -0.020), (0.012, -0.022)], 0.002), -0.0245, -0.0215, m['steel']), 0.0004, 1))
    A(finish(cyl('MagRelease', 0.0050, 0.0040, (0.0235, 0.040, -0.022), m['steel'], axis='X', segs=24), 0.0005, 1))

    # ---------------- 6. CARREGADOR curvo + EMPUNHADURA ----------------
    mag_pts = [(0.034, -0.046), (0.092, -0.046), (0.096, -0.074), (0.103, -0.106), (0.114, -0.140), (0.120, -0.157),
               (0.060, -0.168), (0.053, -0.144), (0.043, -0.110), (0.036, -0.074)]
    mag = prism_x('Magazine', fillet(mag_pts, [0.0, 0.0, 0.010, 0.012, 0.010, 0.004, 0.004, 0.010, 0.012, 0.010], 5),
                  -0.0128, 0.0128, m['poly'])
    A(finish(mag, 0.0016, 2))
    A(finish(prism_x('MagFloor', fillet([(0.057, -0.150), (0.120, -0.139), (0.126, -0.155), (0.122, -0.163), (0.062, -0.174), (0.056, -0.166)], 0.003),
                     -0.0142, 0.0142, m['poly']), 0.0014, 2))
    grip_pts = [(-0.062, -0.024), (-0.106, -0.024), (-0.116, -0.048), (-0.125, -0.078), (-0.133, -0.112), (-0.140, -0.144),
                (-0.096, -0.150), (-0.089, -0.126), (-0.083, -0.114), (-0.085, -0.098), (-0.077, -0.084), (-0.079, -0.068), (-0.070, -0.050)]
    grip = prism_x('PistolGrip', fillet(grip_pts, [0.0, 0.004, 0.010, 0.012, 0.010, 0.006, 0.006, 0.010, 0.004, 0.006, 0.004, 0.006, 0.008], 4),
                   -0.0165, 0.0165, m['poly'])
    A(finish(grip, 0.0030, 3))

    # ---------------- 7. CORONHA esqueletada sobre tubo ----------------
    A(finish(lathe('BufferTube', [(0.0128, 0.0), (0.0140, 0.0015), (0.0140, 0.133), (0.0128, 0.135)], 40, (0.0, -0.282, 0.020), m['coat_plain']), 0.0, 1))
    nut = dc.revolve('CastleNut', fillet([(0.0138, -0.005), (0.0168, -0.005), (0.0168, 0.005), (0.0138, 0.005)], 0.0008, 2), 40, (0.0, -0.152, 0.020), m['steel'])
    cut(nut, [box(f'cn{i}', (0.006, 0.006, 0.040), (0.0, -0.147, 0.020), None, rot=(0, i * 0.785, 0)) for i in range(4)])
    A(finish(nut, 0.0004, 1))
    stock_pts = [(-0.196, 0.034), (-0.204, 0.047), (-0.284, 0.049), (-0.292, 0.041), (-0.292, -0.056), (-0.282, -0.064),
                 (-0.268, -0.062), (-0.236, -0.018), (-0.214, -0.002), (-0.196, 0.000)]
    stock = prism_x('Stock', fillet(stock_pts, [0.004, 0.010, 0.006, 0.004, 0.004, 0.006, 0.008, 0.020, 0.012, 0.004], 5),
                    -0.0205, 0.0205, m['poly'])
    cut(stock, [
        prism_x('sh', fillet([(-0.279, -0.006), (-0.279, -0.050), (-0.268, -0.050), (-0.242, -0.012), (-0.248, -0.006)], 0.005, 4), -0.05, 0.05, None),
        prism_x('sl', rrect(-0.240, -0.212, 0.031, 0.037, 0.003), -0.05, 0.05, None),  # fenda da bandoleira
    ])
    A(finish(stock, 0.0018, 2))
    A(finish(prism_y('CheekPad', fillet([(-0.0185, 0.046), (0.0185, 0.046), (0.0185, 0.055), (-0.0185, 0.055)], [0.0, 0.0, 0.004, 0.004], 3),
                     -0.280, -0.214, m['rubber']), 0.0012, 2))
    pad = prism_x('ButtPad', fillet([(-0.291, 0.046), (-0.301, 0.044), (-0.302, -0.058), (-0.291, -0.063)], [0.002, 0.004, 0.004, 0.002]),
                  -0.0215, 0.0215, m['rubber'])
    cut(pad, [box(f'bp{i}', (0.05, 0.004, 0.0024), (0.0, -0.3025, -0.050 + i * 0.0125), None) for i in range(8)])
    A(finish(pad, 0.0006, 1))
    A(finish(box('StockLatch', (0.010, 0.040, 0.008), (0.0, -0.236, 0.003), m['poly'], rot=(0.10, 0, 0)), 0.0015, 2))
    A(finish(dc.revolve('QDSocket', fillet([(0.0035, -0.002), (0.0062, -0.002), (0.0062, 0.002), (0.0035, 0.002)], 0.0006, 2),
                        24, (-0.0215, -0.282, 0.028), m['bright'], axis='X'), 0.0, 1))
    for s in (-1, 1):
        A(screw(f'StockScrew{s}', s * 0.0205, -0.205, 0.026, s, m, r=0.0028))

    # ---------------- 8. MIRA FECHADA compacta ----------------
    A(finish(prism_x('OpticMount', rrect(-0.131, -0.079, 0.0585, 0.0700, 0.003), -0.0135, 0.0135, m['coat_plain']), 0.0008, 2))
    A(finish(prism_x('OpticQD', fillet([(-0.125, 0.0600), (-0.090, 0.0620), (-0.088, 0.0665), (-0.123, 0.0670)], 0.0018),
                     -0.0168, -0.0135, m['steel']), 0.0005, 1))
    A(finish(cyl('OpticQDPivot', 0.0030, 0.0040, (-0.0155, -0.123, 0.0640), m['bright'], axis='X', segs=16), 0.0003, 1))

    def osec(w, z0, z1, r):
        return fillet([(-w, z0), (w, z0), (w, z1), (-w, z1)], r, 5)

    housing = loft_y('OpticHousing', [
        (-0.128, osec(0.0138, 0.0695, 0.0985, 0.0068)),
        (-0.123, osec(0.0150, 0.0690, 0.1010, 0.0074)),
        (-0.091, osec(0.0150, 0.0690, 0.1010, 0.0074)),
        (-0.083, osec(0.0160, 0.0684, 0.1036, 0.0080)),
    ], m['coat_plain'])
    cut(housing, prism_y('ow', osec(0.0113, 0.0738, 0.0962, 0.0052), -0.140, -0.070, None))
    A(finish(housing, 0.0008, 2))
    A(finish(cyl('TurretTop', 0.0058, 0.0060, (0.0, -0.107, 0.1035), m['coat_plain'], axis='Z', segs=28), 0.0006, 1))
    A(finish(cyl('TurretSide', 0.0058, 0.0060, (0.0175, -0.107, 0.0850), m['coat_plain'], axis='X', segs=28), 0.0006, 1))
    bat = cyl('BatteryCap', 0.0062, 0.0040, (-0.0170, -0.107, 0.0850), m['steel'], axis='X', segs=28)
    cut(bat, box('coin', (0.004, 0.0016, 0.008), (-0.0190, -0.107, 0.0850), None))
    A(finish(bat, 0.0005, 1))
    for yy in (-0.1235, -0.0890):
        glass.append(finish(prism_y(f'OpticLens{yy}', osec(0.0113, 0.0738, 0.0962, 0.0052), yy - 0.0006, yy + 0.0006, m['glass']), 0.0, 1))
    neon.append(cyl('NeonReticle', 0.0011, 0.0008, (0.0, -0.0905, 0.0855), m['neon'], axis='Y', segs=12))

    # ---------------- 9. ALAVANCA DE MANEJO ----------------
    A(finish(prism_z('ChargingHandle', fillet([(-0.0235, -0.162), (0.0235, -0.162), (0.0235, -0.155), (0.008, -0.151), (-0.008, -0.151), (-0.0235, -0.155)],
                                             [0.002, 0.002, 0.002, 0.003, 0.003, 0.002]), 0.040, 0.0485, m['coat_plain']), 0.0008, 2))

    # ---------------- 10. CARTUCHO DE TINTA UV (vidro + líquido neon + tampas de latão) ----------------
    vx, vz = -0.0262, 0.024
    glass.append(sharp_smooth(cyl('VialGlass', 0.0070, 0.080, (vx, 0.042, vz), m['glass'], segs=32)))
    neon.append(sharp_smooth(cyl('NeonVialFluid', 0.0047, 0.072, (vx, 0.042, vz - 0.0006), m['neon'], segs=24)))
    for nm, yc, sgn in (('VialCapRear', 0.000, -1), ('VialCapFront', 0.084, 1)):
        A(finish(lathe(nm, [(0.0082, -0.006 * sgn), (0.0086, -0.004 * sgn), (0.0086, -0.0015 * sgn), (0.0078, -0.001 * sgn),
                             (0.0078, 0.001 * sgn), (0.0086, 0.0015 * sgn), (0.0086, 0.005 * sgn), (0.0060, 0.0075 * sgn)]
                       if sgn > 0 else
                       [(0.0060, -0.0075), (0.0086, -0.005), (0.0086, -0.0015), (0.0078, -0.001), (0.0078, 0.001), (0.0086, 0.0015),
                        (0.0086, 0.004), (0.0082, 0.006)], 32, (vx, yc, vz), m['brass']), 0.0003, 1))
    for i, yy in enumerate((0.026, 0.058)):
        A(finish(dc.revolve(f'VialStrap{i}', [(0.0071, -0.0018), (0.0079, -0.0018), (0.0079, 0.0018), (0.0071, 0.0018)], 32, (vx, yy, vz), m['steel']), 0.0003, 1))
    A(tube('VialHose', [(vx - 0.0005, 0.091, vz + 0.001), (-0.0300, 0.102, 0.029), (-0.0316, 0.116, 0.032), (-0.0302, 0.126, 0.032)], 0.0021, m['rubber'], res=10, bev_res=3))
    A(finish(cyl('HoseFitting', 0.0034, 0.0046, (-0.0292, 0.129, 0.032), m['brass'], axis='X', segs=6), 0.0004, 1))

    # ---------------- 11. MOSTRADOR HOLOGRÁFICO de carga (virado para o jogador) ----------------
    A(finish(box('HoloClamp', (0.0100, 0.0150, 0.0085), (-0.0150, -0.050, 0.0590), m['coat_plain']), 0.0008, 2))
    A(finish(cyl('HoloClampScrew', 0.0024, 0.0016, (-0.0207, -0.050, 0.0575), m['bright'], axis='X', segs=6), 0.0003, 1))
    scr_mat = dc.holo_mat('RifleHoloDisplay', dc.holo_image('RifleHoloImg', 'CARGA', 10, 7, (0.04, 0.70, 0.92)), 1.0)
    housing, screen = dc.holo_display('Rifle', (-0.0230, -0.0485, 0.0680), (0.0260, 0.0168), (-0.45, -0.72, 0.52), m, scr_mat)
    A(housing)

    return parts, glass, neon, [screen]


def main():
    dc.run_weapon('Rifle', 'rifle.glb', make_materials, build_rifle)


if __name__ == '__main__':
    main()
