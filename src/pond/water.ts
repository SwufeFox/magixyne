// Browser interpretation of Android 2.3.7 Fall. The two original AOSP
// textures and their Apache 2.0 notice are distributed in public/.
const { sin, cos, min, max, sqrt, floor, PI } = Math;
type Drop = { x: number; y: number; age: number; force: number };

// Normalized x, y, sprite, diameter, initial angle. Leaves above and below
// the view drift through the full height of the pond.
const wide = [
  [0.66, 0.505, 1, 0.31, 0.61], [0.887, 0.245, 6, 0.172, 2.2],
  [0.235, 0.414, 5, 0.241, -0.91], [0.867, 0.778, 0, 0.206, -1.94],
  [0.419, 0.163, 4, 0.129, -0.18], [0.052, 0.728, 1, 0.156, -0.61],
  [0.418, 0.781, 3, 0.178, 2.12], [0.19, 0.966, 3, 0.113, 1.2],
  [0.978, 0.552, 5, 0.119, -0.24], [0.783, -0.13, 3, 0.142, 1.9],
];
const tall = [
  [0.56, 0.593, 1, 0.405, 0.63], [0.906, 0.397, 3, 0.196, 2.1],
  [0.23, 0.269, 5, 0.282, -0.84], [0.84, 0.839, 0, 0.225, 1.28],
  [0.174, 0.813, 6, 0.204, 0.37], [0.729, 0.148, 0, 0.158, 0.77],
  [0.04, 0.521, 4, 0.16, -1.2], [0.324, -0.13, 0, 0.203, 2.1],
];

// Sample the radial wave once per phase, then reuse its shape for all drops.
const samplesPerCycle = 256;
const wave = new Float32Array(samplesPerCycle * 4);
const glint = new Float32Array(wave.length);
for (let i = 0; i < wave.length; i++) {
  const phase = i / samplesPerCycle;
  const fade = (1 - 0.25 * phase) * min(1, phase * 7);
  const slope = cos(phase * 2 * PI);
  wave[i] = 0.28 * fade * sin(phase * 2 * PI);
  glint[i] = fade * (63 * slope + 114 * max(0, slope) ** 4);
}

class Reflection {
  private backdrop: ImageData;
  private pixels: ImageData;
  private offsetX: Float32Array;
  private offsetY: Float32Array;
  private light: Float32Array;
  private sx: number;
  private sy: number;

  constructor(ctx: CanvasRenderingContext2D, photo: HTMLImageElement, width: number, height: number) {
    const w = ctx.canvas.width, h = ctx.canvas.height;
    this.sx = w / width;
    this.sy = h / height;
    const cover = max(width / photo.naturalWidth, height / photo.naturalHeight);
    const pw = photo.naturalWidth * cover, ph = photo.naturalHeight * cover;
    ctx.save();
    ctx.scale(this.sx, -this.sy);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(photo, (width - pw) / 2, -(ph + height) / 2, pw, ph);
    ctx.restore();
    this.backdrop = ctx.getImageData(0, 0, w, h);
    this.pixels = ctx.createImageData(w, h);
    this.offsetX = new Float32Array(w * h);
    this.offsetY = new Float32Array(w * h);
    this.light = new Float32Array(w * h);
  }

  private refract(drop: Drop, size: number) {
    const { width: w, height: h } = this.pixels;
    const { x, y, force, age } = drop;
    const radius = (0.03 + age * 0.165) * size;
    const spacing = max(18, size * 0.049);
    const start = max(0, radius - 4 * spacing);
    const amplitude = force * (1 - age / 3.6) * min(1, age * 5);
    const bottom = min(h, Math.ceil((y + radius) * this.sy));
    const right = min(w, Math.ceil((x + radius) * this.sx));
    const left = max(0, floor((x - radius) * this.sx));
    for (let row = max(0, floor((y - radius) * this.sy)); row < bottom; row++) {
      const v = (row + 0.5) / this.sy - y;
      for (let col = left; col < right; col++) {
        const u = (col + 0.5) / this.sx - x;
        const squared = u * u + v * v;
        if (squared >= radius * radius || squared <= start * start) continue;
        const distance = sqrt(squared);
        const phase = min(wave.length - 1, floor((radius - distance) * samplesPerCycle / spacing));
        const crest = amplitude * min(1, distance / spacing);
        const shift = spacing * crest * wave[phase] / distance;
        const i = row * w + col;
        this.offsetX[i] += shift * u * this.sx;
        this.offsetY[i] += shift * v * this.sy;
        this.light[i] += crest * glint[phase];
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D, drops: Drop[], size: number) {
    const { width, height, data } = this.pixels;
    const src = this.backdrop.data;
    this.offsetX.fill(0);
    this.offsetY.fill(0);
    this.light.fill(0);
    for (const drop of drops) this.refract(drop, size);
    data.set(src);
    // Sum displacements first so two colliding wavefronts can cancel.
    for (let i = 0; i < this.light.length; i++) {
      const glow = this.light[i];
      if (!glow && !this.offsetX[i] && !this.offsetY[i]) continue;
      const x = min(width - 1.001, max(0, i % width + this.offsetX[i]));
      const y = min(height - 1.001, max(0, floor(i / width) + this.offsetY[i]));
      const fx = x - floor(x), fy = y - floor(y);
      const a = (floor(y) * width + floor(x)) * 4;
      const b = a + width * 4;
      for (let k = 0; k < 3; k++) {
        const top = src[a + k] * (1 - fx) + src[a + k + 4] * fx;
        const bottom = src[b + k] * (1 - fx) + src[b + k + 4] * fx;
        data[4 * i + k] = top * (1 - fy) + bottom * fy + glow;
      }
    }
    ctx.putImageData(this.pixels, 0, 0);
  }
}

export class Water {
  readonly scene = document.createElement('canvas').getContext('2d', { willReadFrequently: true, alpha: false })!;
  private reflection!: Reflection;
  private drops: Drop[] = [];
  private previous = -1;
  private fallen = -1;
  private leaves: number[][];
  private size: number;

  constructor(private photo: HTMLImageElement, private sprites: HTMLImageElement,
    private width: number, private height: number, private portrait: boolean) {
    this.leaves = portrait ? tall : wide;
    this.size = min(width, height);
    this.disturb(this.leaves[0][0] * width, this.leaves[0][1] * height, 1.95, 1.44);
    this.disturb(this.leaves[2][0] * width, this.leaves[2][1] * height, 0.95, 0.81);
  }

  resolution(w: number, h: number) {
    this.scene.canvas.width = w;
    this.scene.canvas.height = h;
    this.reflection = new Reflection(this.scene, this.photo, this.width, this.height);
    this.scene.scale(w / this.width, h / this.height);
  }

  disturb(x: number, y: number, force: number, age = 0) {
    if (this.drops.length >= 10) this.drops.shift();
    this.drops.push({ x, y, force, age });
  }

  private blade(sprite: number, x: number, y: number, angle: number, diameter: number, air = 0) {
    const ctx = this.scene;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(diameter, diameter * (air ? cos(air * PI * 3) : 1));
    ctx.shadowColor = '#01071ac9';
    ctx.shadowBlur = (0.04 + air * 0.09) * diameter * ctx.canvas.width / this.width;
    ctx.shadowOffsetY = (0.045 + air * 0.45) * diameter * ctx.canvas.height / this.height;
    ctx.drawImage(this.sprites, 128 * sprite, 0, 128, 128, -0.5, -0.5, 1, 1);
    ctx.restore();
  }

  draw(time: number, dt: number) {
    const { width, height, size, leaves } = this;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      this.drops[i].age += dt;
      if (this.drops[i].age >= 3.6) this.drops.splice(i, 1);
    }
    const cycle = floor(time / 7);
    const t = time % 7;
    const air = max(0, 1 - t / 2.85);
    const targetX = width * (this.portrait ? [0.24, 0.84, 0.18, 0.56] : [0.534, 0.807, 0.37, 0.91])[cycle % 4];
    const targetY = height * (this.portrait ? 0.576 : [0.37, 0.664, 0.85, 0.47][cycle % 4]);
    if (!air && this.fallen !== cycle) {
      this.fallen = cycle;
      this.disturb(targetX, targetY, 1.6);
    }
    this.reflection.draw(this.scene, this.drops, size);
    const event = floor(time / 1.26);
    const origin = [1, 0, 3, 2, 4, 0, 6, 2][event % 8];
    leaves.forEach(([u, v, sprite, diameter, angle], i) => {
      const phase = time * (0.19 + i * 0.011) + 2.12 * i;
      const spin = i % 2 === 0 ? 1 : -1;
      let x = width * u + sin(phase) * size * 0.031;
      let y = height * v + cos(phase * 0.7) * size * 0.028;
      if (v < 0 || v > 0.95) y = ((v + 0.15 + 0.018 * time) % 1.3 - 0.15) * height;
      for (const d of this.drops) {
        const dx = x - d.x, dy = y - d.y;
        const distance = sqrt(dx * dx + dy * dy);
        const crest = (0.03 + 0.165 * d.age - distance / size) / 0.049;
        if (crest < 0 || crest > 3) continue;
        const push = d.force * 0.007 * size * sin(crest * 2 * PI) * (1 - crest / 3) / max(16, distance);
        x += dx * push;
        y += dy * push;
      }
      if (i === origin && this.previous !== event) {
        this.previous = event;
        this.disturb(x, y, i === 0 || i === 2 ? 1.62 : 0.98);
      }
      this.blade(sprite, x, y, angle + spin * (0.067 * time + 0.19 * sin(phase)), diameter * size);
    });
    const fallX = targetX + 0.096 * size * sin(air * 9) + max(0, t - 2.85) * 0.008 * size;
    const fallY = targetY - air * (targetY + size * 0.16) + max(0, t - 2.85) * size * 0.025;
    this.scene.globalAlpha = min(1, (7 - t) * 1.5);
    this.blade((cycle + 3) % 8, fallX, fallY, time * 0.12 + air * 5, size * 0.167 * (1 + air * 0.5), air);
    this.scene.globalAlpha = 1;
  }
}
