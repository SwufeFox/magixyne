// Each symbol is a real monospace character. Only its ink mask is copied to
// the display. The original scene never appears underneath the ASCII frame.
const alphabet = ' .,:;~!i+*ox0X%#@-/\\|=';
const slash = alphabet.indexOf('/');
const bar = alphabet.indexOf('|');
const dash = alphabet.indexOf('-');
const dense = alphabet.indexOf('@');

function rasterFont(width: number, height: number) {
  const sheet = document.createElement('canvas');
  sheet.width = width * alphabet.length;
  sheet.height = height;
  const c = sheet.getContext('2d')!;
  c.font = `bold ${height}px Consolas, monospace`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let i = 0; i < alphabet.length; i++) {
    c.fillText(alphabet[i], (i + 0.5) * width, height * 0.49, width);
  }
  const alpha = new Uint8Array(width * height * alphabet.length);
  const pixels = c.getImageData(0, 0, sheet.width, sheet.height).data;
  let at = 0;
  for (let i = 0; i < alphabet.length; i++) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const a = pixels[4 * (y * sheet.width + width * i + x) + 3];
        alpha[at++] = Math.min(255, Math.round(a * 1.48));
      }
    }
  }
  return alpha;
}

export class AsciiMovie {
  readonly columns: number;
  readonly rows: number;
  private cw: number;
  private ch: number;
  private font: Uint8Array;
  private output: ImageData;
  private pixels: DataView;
  private lastSource?: Uint32Array;
  private lastImmersive = false;
  private rowExposure: Float32Array;
  private previous: Uint32Array;

  constructor(width: number, height: number, portrait: boolean) {
    // Preserve legible glyphs at 1×, and spend high-DPI pixels on finer detail.
    const pitch = Math.max(portrait ? 2.75 : 3.8, Math.sqrt(width * height / 155000));
    const cols = this.columns = Math.round(width / pitch);
    const rows = this.rows = Math.round(height / (pitch * 1.5));
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(3800000 / (width * height)));
    this.cw = Math.max(5, Math.round(pitch * ratio));
    this.ch = Math.max(8, Math.round(pitch * 1.5 * ratio));
    this.font = rasterFont(this.cw, this.ch);
    this.output = new ImageData(this.cw * cols, this.ch * rows);
    this.pixels = new DataView(this.output.data.buffer);
    this.rowExposure = new Float32Array(rows);
    this.previous = new Uint32Array(cols * rows).fill(0xffffffff);
    // Only the slim navigation and control areas need a darker backdrop.
    for (let y = 0; y < rows; y++) {
      const v = y / rows;
      this.rowExposure[y] = Math.min(1, 0.16 + v * 5.3, 0.38 + (1 - v) * 5.8);
    }
  }

  draw(display: CanvasRenderingContext2D, scene: CanvasRenderingContext2D, immersive: boolean) {
    const { columns, rows, cw, ch, output, font } = this;
    const stride = columns * 8;
    const src = scene.getImageData(0, 0, columns * 2, rows * 2).data;
    // Compare the four source samples as words before doing any color math.
    const samples = new Uint32Array(src.buffer);
    const prior = immersive === this.lastImmersive ? this.lastSource : undefined;
    this.lastSource = samples;
    this.lastImmersive = immersive;
    const dst = this.pixels;
    for (let y = 0; y < rows; y++) {
      const exposure = immersive ? 1 : this.rowExposure[y];
      for (let x = 0; x < columns; x++) {
        const i = y * stride * 2 + x * 8;
        const p = i >> 2, q = p + columns * 2;
        if (prior && prior[p] === samples[p] && prior[p + 1] === samples[p + 1] &&
          prior[q] === samples[q] && prior[q + 1] === samples[q + 1]) continue;
        const a = src[i + 1], b = src[i + 5], c = src[i + stride + 1], d = src[i + stride + 5];
        const r = (src[i] + src[i + 4] + src[i + stride] + src[i + stride + 4]) / 4;
        const g = (a + b + c + d) / 4;
        const blue = (src[i + 2] + src[i + 6] + src[i + stride + 2] + src[i + stride + 6]) / 4;
        const warm = r > blue * 1.12 && r > 35;
        const brightness = warm ? r * 0.81 + g * 0.19 : g * 0.72 + blue * 0.28;
        const dx = a - b + c - d, dy = a + b - c - d;
        const noise = (((x * 1777 ^ y * 131) * 1949) & 255) / 255;
        let id = Math.min(dense, Math.floor(brightness * (warm ? 0.088 : 0.061) + noise * 3.1));
        // Follow high-contrast contours. The direction perpendicular to the
        // gradient is the local tangent of the reflected branch or wave crest.
        if (Math.abs(dx) + Math.abs(dy) > 70 && noise < 0.68) {
          if (Math.abs(dy) > Math.abs(dx) * 2) id = brightness > 110 ? dash + 4 : dash;
          else if (Math.abs(dx) > Math.abs(dy) * 2) id = bar;
          else id = dx * dy > 0 ? slash : slash + 1;
        }
        const cell = y * columns + x;
        const redInk = Math.floor(Math.min(251, r * (warm ? 2.16 : 0.94)) * exposure);
        const greenInk = Math.floor(Math.min(246, g * (warm ? 1.23 : 1.48)) * exposure);
        const blueInk = Math.floor(Math.min(239, blue * (warm ? 0.8 : 1.45)) * exposure);
        const rb = (blueInk << 16) | redInk;
        const key = (id << 24) | (greenInk << 8) | rb;
        if (key === this.previous[cell]) continue;
        this.previous[cell] = key;
        let read = id * cw * ch;
        let pos = (y * output.width * ch + x * cw) * 4;
        for (let row = 0; row < ch; row++) {
          for (let col = 0; col < cw; col++) {
            const mask = font[read++];
            // Scale red and blue together in separate 16-bit lanes. Write RGBA
            // in a single operation, including the constant dark background.
            const color = ((Math.imul(rb, mask) >>> 8) & 0xff00ff) | ((greenInk * mask) & 0xff00);
            dst.setUint32(pos, 0xff100904 + color, true);
            pos += 4;
          }
          pos += (output.width - cw) * 4;
        }
      }
    }
    if (display.canvas.width !== output.width || display.canvas.height !== output.height) {
      display.canvas.width = output.width;
      display.canvas.height = output.height;
    }
    display.putImageData(output, 0, 0);
  }
}
