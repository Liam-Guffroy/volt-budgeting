import { calm } from "./calm";

const COLORS = [1, 2, 3, 4, 5, 6].map((i) => `var(--color-chart-${i})`);

/**
 * A short burst of paper from a point on the screen, falling in arcs. Only for
 * something worth it, such as a savings goal that is reached.
 */
export function confetti(x: number, y: number) {
  if (calm() || document.hidden) return;
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;z-index:60;pointer-events:none;overflow:hidden";
  document.body.append(layer);

  const pieces = Array.from({ length: 44 }, (_, i) => {
    const piece = document.createElement("span");
    const size = 6 + Math.random() * 5;
    piece.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${size}px;height:${size * (i % 3 ? 0.5 : 1)}px;border-radius:${i % 3 ? 1 : 99}px;background:${COLORS[i % COLORS.length]}`;
    layer.append(piece);
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
    const speed = 110 + Math.random() * 190;
    const dx = Math.cos(angle) * speed;
    const up = Math.sin(angle) * speed;
    const turn = (Math.random() - 0.5) * 900;
    // Sampled from a throw: straight sideways, gravity downwards.
    const frames = Array.from({ length: 13 }, (_, f) => {
      const t = f / 12;
      return {
        transform: `translate(${dx * t * 1.3}px, ${up * t * 2.2 + 420 * t * t}px) rotate(${turn * t}deg)`,
        opacity: t < 0.65 ? 1 : (1 - t) / 0.35,
      };
    });
    return piece.animate(frames, { duration: 1100 + Math.random() * 500, fill: "forwards" }).finished;
  });
  void Promise.allSettled(pieces).then(() => layer.remove());
}
