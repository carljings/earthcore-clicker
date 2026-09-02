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

  burst(x: number, y: number, color: string, secondaryColor = color, force = 1): void {
    const strength = Math.max(.75, Math.min(2, force)), count = Math.min(16, 8 + Math.round(strength * 3));
    for (let index = 0; index < count; index += 1) {
      const angle = (Math.PI * 2 * index) / count + Math.random() * .38;
      const speed = (42 + Math.random() * 88) * (.82 + strength * .18);
      this.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 24 * strength, life: .5 + Math.random() * .32, size: 2 + Math.random() * (3.1 + strength * .45), color: index % 3 === 0 ? secondaryColor : color });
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
