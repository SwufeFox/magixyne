// Filtered water with short resonances. The context may remain suspended until
// the browser receives a user gesture, even with the source already scheduled.
function stream() {
  const ctx = new AudioContext();
  const volume = ctx.createGain();
  volume.gain.value = 0;
  volume.connect(ctx.destination);
  const buffer = ctx.createBuffer(2, 8 * ctx.sampleRate, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel);
    let brown = 0;
    for (let i = 0; i < samples.length; i++) {
      const white = Math.random() * 2 - 1;
      brown = 0.986 * brown + white * 0.047;
      samples[i] = (brown + 0.08 * white) * (0.32 + 0.08 * Math.sin(4 * Math.PI * i / samples.length + channel));
    }
  }
  const source = ctx.createBufferSource();
  source.loop = true;
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 2740;
  source.connect(filter).connect(volume);
  source.start();

  function bubble(at: number, loudness: number) {
    const drop = ctx.createOscillator();
    const gain = ctx.createGain();
    const hz = 390 + 1600 * Math.random() ** 2;
    drop.frequency.setValueAtTime(hz, at);
    drop.frequency.exponentialRampToValueAtTime(hz * 1.65, at + 0.081);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(loudness, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.00001, at + 0.11);
    drop.connect(gain).connect(volume);
    drop.start(at);
    drop.stop(at + 0.12);
  }

  let timer: number | undefined;
  let suspend: number | undefined;
  let active = false;
  function resume() {
    if (active && ctx.state !== 'running') void ctx.resume();
  }
  function schedule() {
    window.clearInterval(timer);
    if (!active || ctx.state !== 'running') return;
    timer = window.setInterval(() => {
      for (let i = 0; i < 21; i++) bubble(ctx.currentTime + Math.random() * 0.68, Math.random() ** 3 * 0.028);
    }, 680);
  }
  ctx.addEventListener('statechange', schedule);
  document.addEventListener('keydown', resume);
  document.addEventListener('pointerup', resume);
  document.querySelector('#home')!.addEventListener('pointerdown', (event) => {
    resume();
    if (active && !(event.target as Element).closest('button')) bubble(ctx.currentTime, 0.083);
  });
  return (play: boolean) => {
    if (play === active) return;
    active = play;
    window.clearTimeout(suspend);
    volume.gain.setTargetAtTime(play ? 0.33 : 0, ctx.currentTime, 0.085);
    if (active) resume();
    else suspend = window.setTimeout(() => ctx.suspend(), 480);
    schedule();
  };
}

let setPlaying: ((play: boolean) => void) | undefined;
export function updateAudio(visible: boolean) {
  if (visible) setPlaying ??= stream();
  setPlaying?.(visible);
}
