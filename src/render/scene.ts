import { LAYERS } from "../game/content";
import { getStats } from "../game/math";
import type { GameState } from "../game/types";
import { ParticleField } from "./particles";

export class DrillScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly particles = new ParticleField();
  private state: GameState;
  private reducedMotion = false;
  private time = 0;

  constructor(canvas: HTMLCanvasElement, initialState: GameState) {
    this.canvas = canvas;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D is not available.");
    this.context = context;
    this.state = initialState;
  }

  setState(state: GameState): void {
    this.state = state;
  }

  setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
  }

  hit(): void {
    const layer = LAYERS[Math.min(this.state.layerIndex, LAYERS.length - 1)];
    this.particles.burst(this.canvas.clientWidth / 2, this.canvas.clientHeight * 0.56, layer.accent);
  }

  draw(delta: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.floor(rect.width * ratio));
    const height = Math.max(1, Math.floor(rect.height * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const ctx = this.context;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const w = rect.width;
    const h = rect.height;
    this.time += delta;
    if (!this.reducedMotion) this.particles.update(delta);
    ctx.clearRect(0, 0, w, h);

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#07171c");
    bg.addColorStop(1, "#1b252a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(231, 197, 128, .14)";
    ctx.lineWidth = 1;
    for (let y = 20; y < h; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }

    const total = LAYERS.reduce((sum, layer) => sum + layer.blocks, 0);
    let cursor = 0;
    const drillY = h * 0.55;
    for (let index = 0; index < LAYERS.length; index += 1) {
      const layer = LAYERS[index];
      const top = (cursor / total) * h;
      const bottom = ((cursor + layer.blocks) / total) * h;
      cursor += layer.blocks;
      ctx.fillStyle = layer.color;
      ctx.fillRect(0, top, w, bottom - top);
      ctx.fillStyle = "rgba(0,0,0,.16)";
      for (let x = 0; x < w; x += 19) {
        const offset = ((x * 17 + index * 11) % 13) - 6;
        ctx.fillRect(x, top + (bottom - top) * .48 + offset, 12, 2);
      }
      ctx.fillStyle = "rgba(255,255,255,.72)";
      ctx.font = "600 10px 'Courier New', monospace";
      ctx.fillText(layer.shortName, 14, Math.min(bottom - 7, top + 16));
    }

    const currentLayer = LAYERS[Math.min(this.state.layerIndex, LAYERS.length - 1)];
    const stats = getStats(this.state);
    const pulse = this.reducedMotion ? 0 : Math.sin(this.time * 4) * 4;
    ctx.save();
    ctx.globalAlpha = .18;
    ctx.fillStyle = currentLayer.accent;
    ctx.beginPath();
    ctx.arc(w / 2, drillY + 15, 36 + pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const holeWidth = Math.min(108, w * .28);
    ctx.fillStyle = "rgba(4, 13, 17, .82)";
    ctx.fillRect(w / 2 - holeWidth / 2, drillY + 19, holeWidth, h - drillY);
    ctx.strokeStyle = currentLayer.accent;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(w / 2 - holeWidth / 2, drillY + 19, holeWidth, h - drillY);

    ctx.save();
    ctx.translate(w / 2, drillY - 22 + (this.reducedMotion ? 0 : Math.sin(this.time * 10) * 1.5));
    ctx.fillStyle = "#d9c588";
    ctx.fillRect(-18, -32, 36, 38);
    ctx.fillStyle = "#558f89";
    ctx.fillRect(-24, -25, 48, 14);
    ctx.fillStyle = "#182a2d";
    ctx.fillRect(-9, -42, 18, 10);
    ctx.fillStyle = "#f0a34f";
    ctx.beginPath();
    ctx.moveTo(-20, 7);
    ctx.lineTo(20, 7);
    ctx.lineTo(0, 30);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#251c1d";
    ctx.stroke();
    ctx.restore();

    this.particles.draw(ctx);
    ctx.fillStyle = "rgba(6, 18, 21, .76)";
    ctx.fillRect(12, h - 42, Math.min(170, w - 24), 28);
    ctx.fillStyle = "#f4dfab";
    ctx.font = "600 11px 'Courier New', monospace";
    const label = stats.atCore ? "CORE CONTACT: READY" : `岩块完整度 ${Math.ceil(this.state.blockHealth)} / ${Math.ceil(stats.blockMaxHealth)}`;
    ctx.fillText(label, 20, h - 23);
  }
}
