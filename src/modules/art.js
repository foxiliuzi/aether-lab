import { themeBus, registerScene, showToast } from './shared.js';
import { sound } from './audio.js';

const PALETTES = {
  prism: ['#ff3d71', '#ffd166', '#ccff00', '#00f0ff', '#7b61ff'],
  cyber: ['#00f0ff', '#3d7bff', '#7b61ff', '#ccff00'],
  ember: ['#ff3d71', '#ff6b35', '#ff9f1c', '#ffe600'],
  mono: ['#ffffff', '#e8ffe0', '#ccff00'],
};

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function samplePalette(name, t) {
  const list = PALETTES[name] || PALETTES.prism;
  const pos = ((t % 1) + 1) % 1 * list.length;
  const i = Math.floor(pos) % list.length;
  const next = (i + 1) % list.length;
  const f = pos - Math.floor(pos);
  const c1 = hexToRgb(list[i]);
  const c2 = hexToRgb(list[next]);
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * f),
    Math.round(c1[1] + (c2[1] - c1[1]) * f),
    Math.round(c1[2] + (c2[2] - c1[2]) * f),
  ];
}

export function initArt() {
  const canvas = document.getElementById('art-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const wrap = canvas.parentElement;

  let W = 800, H = 560, dpr = 1;
  let cx = 400, cy = 280;
  const state = {
    sym: 8,
    brush: 'neon',
    palette: 'prism',
    size: 3,
    drawing: false,
    phase: Math.random(),
  };
  const undoStack = [];
  const strokeQueue = [];
  let pendingSave = false;

  function fillBg() {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#07080c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }

  function snapshot() {
    const snap = document.createElement('canvas');
    snap.width = canvas.width;
    snap.height = canvas.height;
    snap.getContext('2d').drawImage(canvas, 0, 0);
    undoStack.push(snap);
    if (undoStack.length > 8) undoStack.shift();
  }

  function resize(preserve = true) {
    const old = document.createElement('canvas');
    old.width = canvas.width;
    old.height = canvas.height;
    old.getContext('2d').drawImage(canvas, 0, 0);

    W = Math.max(200, wrap.clientWidth);
    H = Math.max(200, wrap.clientHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fillBg();
    if (preserve && old.width > 0) {
      ctx.drawImage(old, 0, 0, old.width, old.height, 0, 0, W, H);
    }
    cx = W / 2;
    cy = H / 2;
  }
  resize(false);

  new ResizeObserver(() => resize(true)).observe(wrap);

  function drawSegmentLocal(x0, y0, x1, y1, color, size, brush) {
    ctx.strokeStyle = `rgb(${color[0]},${color[1]},${color[2]})`;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (brush === 'stardust') {
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const n = Math.max(2, Math.ceil(dist / 4));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const px = x0 + (x1 - x0) * t + (Math.random() - 0.5) * size * 3.5;
        const py = y0 + (y1 - y0) * t + (Math.random() - 0.5) * size * 3.5;
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = size * 3;
        ctx.beginPath();
        ctx.arc(px, py, Math.random() * size * 0.45 + 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      return;
    }

    if (brush === 'ribbon') {
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = size * 3.6;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = brush === 'neon' ? size * 4.5 : size * 2;
    ctx.lineWidth = size * 1.5;
    ctx.globalAlpha = 0.55;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();

    ctx.globalAlpha = 0.95;
    ctx.lineWidth = Math.max(1, size * 0.65);
    ctx.strokeStyle = brush === 'neon' ? '#ffffff' : `rgb(${color[0]},${color[1]},${color[2]})`;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }

  // 使用极坐标镜像变换，保证万花筒几何对称干净
  function kaleidoDraw(x0, y0, x1, y1, color, size, brush) {
    const toPolar = (x, y) => {
      const dx = x - cx, dy = y - cy;
      return { r: Math.hypot(dx, dy), a: Math.atan2(dy, dx) };
    };
    const p0 = toPolar(x0, y0);
    const p1 = toPolar(x1, y1);
    const sym = state.sym;
    const sector = (Math.PI * 2) / sym;

    for (let i = 0; i < sym; i++) {
      const base = i * sector;
      // 扇形内旋转映射 + 交替镜像，形成真正万花筒反射
      const mapPt = (p, flip) => {
        let rel = ((p.a % sector) + sector) % sector;
        if (flip) rel = sector - rel;
        const ang = base + rel;
        return { x: cx + Math.cos(ang) * p.r, y: cy + Math.sin(ang) * p.r };
      };
      const a0 = mapPt(p0, false), a1 = mapPt(p1, false);
      drawSegmentLocal(a0.x, a0.y, a1.x, a1.y, color, size, brush);
      if (sym > 1) {
        const b0 = mapPt(p0, true), b1 = mapPt(p1, true);
        drawSegmentLocal(b0.x, b0.y, b1.x, b1.y, color, size, brush);
      }
    }
  }

  function getPos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  }

  let last = null;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    snapshot();
    state.drawing = true;
    last = getPos(e);
    state.phase += 0.035;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!state.drawing || !last) return;
    const cur = getPos(e);
    const dist = Math.hypot(cur.x - last.x, cur.y - last.y);
    if (dist < 1.5) return;
    const color = samplePalette(state.palette, state.phase + Math.atan2(cur.y - cy, cur.x - cx) / (Math.PI * 2) * 0.25);
    kaleidoDraw(last.x, last.y, cur.x, cur.y, color, state.size, state.brush);
    last = cur;
    state.phase += 0.0012;
  });
  const stopDraw = () => { state.drawing = false; last = null; };
  canvas.addEventListener('pointerup', stopDraw);
  canvas.addEventListener('pointercancel', stopDraw);

  // 生成曼陀罗绽放：多层玫瑰线 + 点环 + 弧线
  function buildBloom(animate = true) {
    if (animate) snapshot();
    else undoStack.length = 0;
    const R = Math.min(W, H) * 0.44;
    const segments = [];
    const layers = 5 + Math.floor(Math.random() * 3);
    let seedAngle = Math.random() * Math.PI * 2;

    for (let l = 0; l < layers; l++) {
      const lr = R * (0.22 + (l / layers) * 0.78);
      const petals = 5 + l * 4 + Math.floor(Math.random() * 4);
      const wobble = 0.18 + Math.random() * 0.35;
      const steps = petals * 3;
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps, t1 = (s + 1) / steps;
        const a0 = seedAngle + t0 * Math.PI * 2, a1 = seedAngle + t1 * Math.PI * 2;
        const r0 = lr * (0.75 + wobble * Math.cos(a0 * petals * 0.25));
        const r1 = lr * (0.75 + wobble * Math.cos(a1 * petals * 0.25));
        segments.push({
          x0: cx + Math.cos(a0) * r0, y0: cy + Math.sin(a0) * r0,
          x1: cx + Math.cos(a1) * r1, y1: cy + Math.sin(a1) * r1,
          t: l / layers + t0 * 0.18, size: state.size * (1.3 - l * 0.12), brush: state.brush,
        });
      }
    }

    // 点缀星环
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const rr = R * (0.5 + 0.45 * Math.sin(i * 2.7));
      segments.push({
        x0: cx + Math.cos(a) * rr, y0: cy + Math.sin(a) * rr,
        x1: cx + Math.cos(a + 0.02) * rr, y1: cy + Math.sin(a + 0.02) * rr,
        t: (i % 5) / 5, size: state.size * 1.9, brush: 'stardust',
      });
    }

    if (!animate) {
      for (const s of segments) kaleidoDraw(s.x0, s.y0, s.x1, s.y1, samplePalette(state.palette, s.t), s.size, s.brush);
    } else {
      strokeQueue.push(...segments);
      sound.chime([523.25, 659.25, 783.99, 1046.5]);
    }
  }

  document.getElementById('art-bloom')?.addEventListener('click', () => {
    buildBloom(true);
  });
  document.getElementById('art-clear')?.addEventListener('click', () => {
    snapshot();
    strokeQueue.length = 0;
    fillBg();
    sound.click();
    showToast('画布已清空，随手画几笔吧');
  });
  document.getElementById('art-undo')?.addEventListener('click', () => {
    const prev = undoStack.pop();
    if (!prev) { showToast('没有可撤销的笔迹'); return; }
    strokeQueue.length = 0;
    fillBg();
    ctx.drawImage(prev, 0, 0, prev.width, prev.height, 0, 0, W, H);
    sound.click();
  });
  function exportPng() {
    const link = document.createElement('a');
    link.download = `aether-kaleidoscope-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    sound.chime([660, 880, 1320]);
    showToast('已导出高清 PNG 作品');
  }

  document.getElementById('art-save')?.addEventListener('click', () => {
    if (strokeQueue.length) {
      pendingSave = true;
      showToast('正在完成绽放笔触并导出…');
      return;
    }
    exportPng();
  });

  document.querySelectorAll('[data-sym]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-sym]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.sym = parseInt(btn.dataset.sym, 10);
      sound.click();
    });
  });
  document.querySelectorAll('[data-brush]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-brush]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.brush = btn.dataset.brush;
      sound.click();
    });
  });
  document.querySelectorAll('[data-palette]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-palette]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.palette = btn.dataset.palette;
      sound.click();
    });
  });
  const sizeInput = document.getElementById('art-size');
  const sizeOut = document.getElementById('art-size-val');
  sizeInput?.addEventListener('input', () => {
    state.size = parseFloat(sizeInput.value);
    sizeOut.textContent = state.size.toFixed(1);
  });

  themeBus.on(() => {
    // 单色光谱跟随全局强调色
    PALETTES.mono[1] = themeBus.current.hex;
  });

  // 初始自动生成一幅曼陀罗（静态铺满画面）
  setTimeout(() => buildBloom(false), 50);

  registerScene(canvas, (dt) => {
    if (strokeQueue.length) {
      const batch = Math.min(strokeQueue.length, pendingSave ? 300 : 90);
      for (let i = 0; i < batch; i++) {
        const s = strokeQueue.shift();
        kaleidoDraw(s.x0, s.y0, s.x1, s.y1, samplePalette(state.palette, s.t), s.size, s.brush);
      }
    } else if (pendingSave) {
      pendingSave = false;
      exportPng();
    }
  });
}
