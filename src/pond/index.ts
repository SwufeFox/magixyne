import { updateAudio } from './audio';
import { AsciiMovie } from './ascii';
import { Water } from './water';

const pond = document.querySelector<HTMLElement>('#home')!;
const photo = document.querySelector<HTMLImageElement>('#water')!;
const sprites = document.querySelector<HTMLImageElement>('#leaves')!;
const canvas = pond.querySelector('canvas')!;
const ctx = canvas.getContext('2d', { alpha: false })!;
const toggle = pond.querySelector<HTMLButtonElement>('#motion')!;
const expand = pond.querySelector<HTMLButtonElement>('#expand')!;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

let visible = false;
let paused = reduced.matches;
let movie: AsciiMovie;
let water: Water;
let time = 0, last = 0, request = 0;

function draw(dt: number) {
  time += dt;
  water.draw(time, dt);
  movie.draw(ctx, water.scene, document.body.classList.contains('immersive'));
}

function tick(now: number) {
  request = requestAnimationFrame(tick);
  const dt = (now - last) / 1000;
  if (dt < 0.031) return;
  last = now;
  draw(Math.min(0.1, dt));
}

function sync() {
  cancelAnimationFrame(request);
  updateAudio(visible && !document.hidden);
  if (water && visible && !paused && !document.hidden) {
    last = performance.now();
    request = requestAnimationFrame(tick);
  }
  const label = paused ? '播放动画' : '暂停动画';
  toggle.title = label;
  toggle.setAttribute('aria-label', label);
  toggle.setAttribute('aria-pressed', String(paused));
}

function resize() {
  const w = pond.clientWidth, h = pond.clientHeight;
  const portrait = w / h <= 0.94;
  movie = new AsciiMovie(w, h, portrait);
  water = new Water(photo, sprites, w, h, portrait);
  water.resolution(2 * movie.columns, 2 * movie.rows);
  draw(0);
  sync();
}

Promise.all([photo.decode(), sprites.decode()]).then(() => {
  new ResizeObserver(resize).observe(pond);
  new IntersectionObserver(([entry]) => {
    visible = entry.intersectionRatio >= 0.2;
    sync();
  }, { threshold: 0.2 }).observe(pond);
});
document.addEventListener('visibilitychange', sync);
reduced.addEventListener('change', () => { paused = reduced.matches; sync(); });
toggle.addEventListener('click', () => { paused = !paused; sync(); });

function immersive(active: boolean) {
  if (active) window.scrollTo({ top: 0, behavior: 'instant' });
  document.body.classList.toggle('immersive', active);
  for (const el of document.querySelectorAll<HTMLElement>('header, #journal, .skip')) el.inert = active;
  expand.setAttribute('aria-pressed', String(active));
  expand.title = active ? '退出观景模式 (Esc)' : '进入观景模式';
  expand.setAttribute('aria-label', expand.title);
  if (water) draw(0);
}
expand.addEventListener('click', () => immersive(!document.body.classList.contains('immersive')));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.body.classList.contains('immersive')) {
    immersive(false);
    expand.focus({ preventScroll: true });
  }
});

let lastTouch = -500;
function ripple(e: PointerEvent) {
  if (paused || !water || (e.target as Element).closest('a,button')) return;
  const down = e.type === 'pointerdown';
  if (!down && e.timeStamp - lastTouch < 135) return;
  lastTouch = e.timeStamp;
  const y = e.clientY - pond.getBoundingClientRect().top;
  water.disturb(e.clientX, y, down ? 2 : 0.62, down ? 0.13 : 0.06);
}
pond.addEventListener('pointerdown', ripple);
pond.addEventListener('pointermove', ripple, { passive: true });
