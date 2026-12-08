// HUD (F1-18): velocidade horizontal em m/s. Visual B2: adesivo encavalado no topo do cartão de vida,
// embaixo à esquerda. Muda de cor acima de 15 m/s e de 25 m/s (faixas em src/config/camera.js) e mostra
// "UV!" quando a velocidade passa da que acende a aura de luz negra (UV.UV_AURA_MIN_SPEED, shared/).
// Estilo nas classes hud-velocidade* (src/ui/hudStyle.js).
import { UV } from '../../shared/constants.js';
import { speedTier } from '../player/localPlayer.js';

/** Classe do adesivo para a faixa de velocidade (0, 1, 2). */
export function speedTierClass(tier) {
  return `hud-velocidade hud-vel-f${tier}`;
}

/** A aura de luz negra acende nesta velocidade (mesma regra do jogo): o adesivo mostra "UV!". */
export function speedUvOn(speed, uv = UV) {
  return speed > uv.UV_AURA_MIN_SPEED;
}

/**
 * Cria o velocímetro.
 * @param {{ doc?: Document }} [opts]
 */
export function createHud({ doc = document } = {}) {
  const el = doc.createElement('div');
  el.id = 'hud-speed';
  el.className = speedTierClass(0);
  const value = doc.createElement('span');
  value.className = 'hud-velocidade-valor';
  value.textContent = '0';
  const unit = doc.createElement('span');
  unit.textContent = 'm/s';
  unit.className = 'hud-velocidade-unidade';
  const uvTag = doc.createElement('span');
  uvTag.className = 'hud-velocidade-uv';
  uvTag.textContent = 'UV!';
  el.append(value, unit, uvTag);
  doc.body.appendChild(el);

  let lastText = '0';
  let lastTier = 0;
  let lastUv = false;
  return {
    el,
    /** Atualiza com a velocidade horizontal (m/s). */
    update(speed) {
      const text = String(Math.round(speed));
      if (text !== lastText) {
        value.textContent = text;
        lastText = text;
      }
      const tier = speedTier(speed);
      if (tier !== lastTier) {
        el.className = speedTierClass(tier);
        lastTier = tier;
      }
      const uvOn = speedUvOn(speed);
      if (uvOn !== lastUv) {
        uvTag.style.display = uvOn ? 'inline-block' : 'none';
        lastUv = uvOn;
      }
    },
    get text() {
      return lastText;
    },
    get tier() {
      return lastTier;
    },
    get uv() {
      return lastUv;
    },
  };
}
