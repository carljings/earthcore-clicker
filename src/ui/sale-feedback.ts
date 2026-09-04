import { formatNumber } from "../game/math";

/** Sale feedback spans both the backpack dock and the field, outside either clipping surface. */
export function createSaleFeedback(root: HTMLElement, counter: HTMLElement, backpackBalance: HTMLElement, reducedMotion: () => boolean): (value: number, quantity: number, source: HTMLElement) => void {
  const layer = document.createElement("div"), pulses = new WeakMap<HTMLElement, Animation>();
  layer.className = "sale-flight-layer"; layer.setAttribute("aria-hidden", "true"); root.append(layer);
  const play = (element: HTMLElement, frames: Keyframe[], duration: number, onFinish?: () => void) => {
    while (layer.childElementCount >= 64) { const oldest = layer.firstElementChild!; oldest.getAnimations().forEach((animation) => animation.cancel()); oldest.remove(); }
    layer.append(element);
    const animation = element.animate(frames, { duration, easing: "linear", fill: "forwards" });
    void animation.finished.then(() => { element.remove(); onFinish?.(); }).catch(() => element.remove());
  };
  const pulse = (target: HTMLElement, reduced: boolean) => {
    pulses.get(target)?.cancel();
    const frames: Keyframe[] = reduced ? [{ color: "#efc96d" }, { color: "#fff1c7" }] : [{ transform: "scale(1)", color: "#fff1c7" }, { transform: "scale(1.3)", color: "#efc96d", offset: .25 }, { transform: "scale(1)", color: "#fff1c7" }];
    pulses.set(target, target.animate(frames, { duration: 520, easing: "cubic-bezier(.16,1,.3,1)" }));
  };
  return (value, quantity, source) => {
    if (!Number.isFinite(value) || value <= 0) return;
    const reduced = reducedMotion(), counterRect = counter.getBoundingClientRect(), counterVisible = counterRect.width > 0 && counterRect.top >= 0 && counterRect.bottom <= innerHeight;
    const target = counterVisible ? counter : backpackBalance, targetRect = target.getBoundingClientRect(), sourceRect = source.getBoundingClientRect();
    const clampX = (x: number) => Math.max(12, Math.min(innerWidth - 12, x)), clampY = (y: number) => Math.max(12, Math.min(innerHeight - 12, y));
    const x = clampX(sourceRect.left + sourceRect.width / 2), y = clampY(sourceRect.top + sourceRect.height / 2), tx = clampX(targetRect.left + targetRect.width / 2), ty = clampY(targetRect.top + targetRect.height / 2), bulk = quantity > 1;
    const receipt = document.createElement("span"); receipt.className = "sale-value"; receipt.textContent = `+${formatNumber(value)} 泥土`;
    receipt.style.left = `${Math.max(92, Math.min(innerWidth - 92, x))}px`; receipt.style.top = `${clampY(y - 32)}px`;
    if (reduced) { pulse(target, true); play(receipt, [{ opacity: 1 }, { opacity: 1, offset: .8 }, { opacity: 0 }], 1850); return; }
    const mark = document.createElement("span"); mark.className = "sale-origin"; mark.dataset.spatial = "true"; mark.style.left = `${x}px`; mark.style.top = `${y}px`;
    const icon = source.querySelector(".treasure-icon"); if (icon) mark.append(icon.cloneNode(true));
    play(mark, [{ opacity: 1, transform: "translate(-50%,-50%) scale(.85)" }, { opacity: 1, offset: .55, transform: `translate(-50%,-50%) scale(${bulk ? 1.6 : 1.25})` }, { opacity: 0, transform: "translate(-50%,-70%) scale(1.05)" }], 560);
    const pieces = bulk ? 18 : 8;
    for (let index = 0; index < pieces; index += 1) {
      const piece = document.createElement("span"), angle = index / pieces * Math.PI * 2, kick = bulk ? 48 : 30;
      piece.className = `dirt-flight-particle sale-piece${index % 3 === 0 ? " alt" : ""}`; piece.dataset.spatial = "true";
      const move = (px: number, py: number, scale: number, spin: number) => `translate(${px}px,${py}px) scale(${scale}) rotate(${spin}deg)`;
      const burst = move(x + Math.cos(angle) * kick, y - 28 + Math.sin(angle) * kick * .5, bulk ? 1.4 : 1.1, index * 25);
      play(piece, [
        { opacity: 1, transform: move(x, y, .65, 0) },
        { opacity: 1, offset: .16, transform: burst },
        { opacity: 1, offset: .28, transform: burst },
        { opacity: 1, offset: .68, transform: move(x + (tx - x) * .48, clampY(y + (ty - y) * .55 - Math.min(60, Math.abs(tx - x) * .08) - index % 3 * 6), 1.1, index * 38) },
        { opacity: 1, offset: .92, transform: move(tx, ty, .7, index * 50) },
        { opacity: 0, transform: move(tx, ty, .15, index * 55) }
      ], (bulk ? 1500 : 1250) + index * 18, index === pieces - 1 ? () => pulse(target, reducedMotion()) : undefined);
    }
    receipt.dataset.spatial = "true";
    play(receipt, [{ opacity: 1, transform: "translate(-50%,0) scale(.9)" }, { opacity: 1, offset: .12, transform: "translate(-50%,-10px) scale(1.18)" }, { opacity: 1, offset: .8, transform: "translate(-50%,-16px) scale(1.08)" }, { opacity: 0, transform: "translate(-50%,-28px) scale(1)" }], bulk ? 2100 : 1850);
  };
}
