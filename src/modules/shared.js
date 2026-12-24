export const ACCENTS = {
  lime: { hex: '#ccff00', rgb: [0.8, 1.0, 0.0], cssRgb: '204, 255, 0' },
  cyan: { hex: '#00f0ff', rgb: [0.0, 0.94, 1.0], cssRgb: '0, 240, 255' },
  rose: { hex: '#ff3d71', rgb: [1.0, 0.24, 0.44], cssRgb: '255, 61, 113' },
};

export const themeBus = {
  current: ACCENTS.lime,
  listeners: new Set(),
  set(key) {
    const next = ACCENTS[key] || ACCENTS.lime;
    this.current = next;
    this.listeners.forEach((fn) => fn(next, key));
  },
  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  },
};

const scenes = [];
export const fpsState = { fps: 60, frames: 0, lastFpsTime: performance.now() };

export function registerScene(el, tick) {
  const entry = { el, tick, visible: true };
  const io = new IntersectionObserver(
    (entries) => {
      entry.visible = entries[0].isIntersecting;
    },
    { rootMargin: '180px 0px' }
  );
  io.observe(el);
  scenes.push(entry);
}

let running = false;
export function startSceneLoop() {
  if (running) return;
  running = true;
  let last = performance.now();
  const frame = (now) => {
    const rawDt = (now - last) / 1000;
    last = now;
    const dt = Math.min(rawDt, 0.05);
    fpsState.frames++;
    if (now - fpsState.lastFpsTime >= 500) {
      fpsState.fps = Math.round((fpsState.frames * 1000) / (now - fpsState.lastFpsTime));
      fpsState.frames = 0;
      fpsState.lastFpsTime = now;
      const el = document.getElementById('fps-value');
      if (el) el.textContent = String(Math.min(fpsState.fps, 144));
    }
    for (const s of scenes) {
      if (s.visible) s.tick(dt, now / 1000, Math.min(rawDt, 0.25));
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

let toastTimer = null;
export function showToast(text) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}
