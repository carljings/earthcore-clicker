export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  color: string;
}

export class ParticleField {
  private particles: Particle[] = [];

  burst(x: number, y: number, color: string): void {
    for (let index = 0; index < 12; index += 1) {
      const angle = (Math.PI * 2 * index) / 12 + Math.random() * 0.35;
      const speed = 35 + Math.random() * 80;
      this.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 18, life: 0.55 + Math.random() * 0.35, size: 1.5 + Math.random() * 3, color });
    }
    if (this.particles.length > 96) this.particles.splice(0, this.particles.length - 96);
  }

  update(delta: number): void {
    this.particles = this.particles.filter((particle) => {
      particle.life -= delta;
      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;
      particle.vy += 105 * delta;
      return particle.life > 0;
    });
  }

  draw(context: CanvasRenderingContext2D): void {
    context.save();
    for (const particle of this.particles) {
      context.globalAlpha = Math.max(0, particle.life / 0.9);
      context.fillStyle = particle.color;
      context.fillRect(particle.x - particle.size / 2, particle.y - particle.size / 2, particle.size, particle.size);
    }
    context.restore();
  }
}
