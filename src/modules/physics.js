import Matter from 'matter-js';
import { themeBus, registerScene, showToast } from './shared.js';
import { sound } from './audio.js';

const LABELS = ['THREE.JS', 'GLSL', 'GSAP', 'WEBGL', 'SHADER', 'MOTION', 'LENIS', 'MESH'];
const PALETTES = [
  { fill: '#ccff00', text: '#08090c', stroke: null, key: 'accent' },
  { fill: '#1b2030', text: '#f3f1ea', stroke: 'rgba(255,255,255,0.22)', key: 'dark' },
  { fill: '#7b61ff', text: '#ffffff', stroke: null, key: 'violet' },
  { fill: '#0f131c', text: '#ccff00', stroke: '#ccff00', key: 'outline' },
];

export function initPhysics() {
  const canvas = document.getElementById('physics-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  const { Engine, Bodies, Body, Composite, Mouse, MouseConstraint, Events } = Matter;
  const engine = Engine.create({ gravity: { x: 0, y: 1 } });
  const world = engine.world;

  let W = 800, H = 500, dpr = 1;
  let walls = [];
  let accentColor = themeBus.current.hex;

  function makeWalls() {
    walls.forEach((w) => Composite.remove(world, w));
    const T = 200;
    const opts = { isStatic: true, friction: 0.4, restitution: 0.3, label: 'wall' };
    walls = [
      Bodies.rectangle(W / 2, H + T / 2 - 2, W + T * 2, T, opts),
      Bodies.rectangle(W / 2, -T / 2 + 2, W + T * 2, T, opts),
      Bodies.rectangle(-T / 2 + 2, H / 2, T, H + T * 2, opts),
      Bodies.rectangle(W + T / 2 - 2, H / 2, T, H + T * 2, opts),
    ];
    Composite.add(world, walls);
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    W = Math.max(200, rect.width);
    H = Math.max(200, rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    if (mouse) mouse.pixelRatio = dpr;
    makeWalls();
  }

  const mouse = Mouse.create(canvas);
  mouse.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const mouseConstraint = MouseConstraint.create(engine, {
    mouse,
    constraint: { stiffness: 0.2, render: { visible: false } },
  });
  Composite.add(world, mouseConstraint);

  // 自定义拖拽弹簧约束仅允许鼠标拖动物体（避免触屏无法滚动整页的问题）
  resize();
  new ResizeObserver(resize).observe(canvas);

  // 防止 Matter 内置 wheel 捕获页面滚动
  canvas.removeEventListener('wheel', mouse.mousewheel);
  canvas.removeEventListener('DOMMouseScroll', mouse.mousewheel);

  let colorIndex = 0;
  function createBody(x, y, kind = null) {
    const types = kind ? [kind] : ['circle', 'box', 'poly'];
    const type = types[Math.floor(Math.random() * types.length)];
    const size = 22 + Math.random() * 20;
    const pal = PALETTES[colorIndex++ % PALETTES.length];
    const label = LABELS[Math.floor(Math.random() * LABELS.length)];
    const common = {
      restitution: 0.62,
      friction: 0.06,
      frictionAir: 0.008,
      angle: (Math.random() - 0.5) * 0.8,
      plugin: { custom: { pal, label, type, size, born: performance.now(), impact: 0 } },
    };
    let b;
    if (type === 'circle') b = Bodies.circle(x, y, size * 0.85, common);
    else if (type === 'box') b = Bodies.rectangle(x, y, size * 2.35, size * 1.35, { ...common, chamfer: { radius: 9 } });
    else b = Bodies.polygon(x, y, Math.random() > 0.5 ? 5 : 6, size * 1.05, common);

    Body.setVelocity(b, { x: (Math.random() - 0.5) * 8, y: -2 - Math.random() * 4 });
    Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.14);
    Composite.add(world, b);
    return b;
  }

  function seed() {
    Composite.allBodies(world).forEach((b) => {
      if (!b.isStatic) Composite.remove(world, b);
    });
    for (let i = 0; i < 16; i++) {
      const x = W * (0.15 + Math.random() * 0.7);
      const y = H * (0.08 + Math.random() * 0.6);
      createBody(x, y);
    }
  }
  seed();

  Events.on(engine, 'collisionStart', (evt) => {
    for (const pair of evt.pairs) {
      const a = pair.bodyA, b = pair.bodyB;
      if (a.plugin?.custom) a.plugin.custom.impact = 1;
      if (b.plugin?.custom) b.plugin.custom.impact = 1;
    }
  });

  function explode(cx = W / 2, cy = H * 0.6) {
    Composite.allBodies(world).forEach((b) => {
      if (b.isStatic) return;
      const dx = b.position.x - cx;
      const dy = b.position.y - cy;
      const d = Math.sqrt(dx * dx + dy * dy) + 30;
      const power = 0.16 * b.mass * Math.min(1, 260 / d);
      Body.applyForce(b, b.position, { x: (dx / d) * power, y: (dy / d) * power - 0.02 * b.mass });
      Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.4);
    });
    sound.pulse();
  }

  // 工具栏按钮
  document.querySelectorAll('[data-spawn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      createBody(W * (0.25 + Math.random() * 0.5), 50, btn.dataset.spawn);
      sound.click();
    });
  });
  document.getElementById('phys-explode')?.addEventListener('click', () => explode());
  document.getElementById('phys-reset')?.addEventListener('click', () => {
    seed();
    sound.click();
    showToast('物理场景已重置');
  });

  const gravInput = document.getElementById('phys-gravity');
  const gravOut = document.getElementById('phys-gravity-val');
  gravInput?.addEventListener('input', () => {
    engine.gravity.y = parseFloat(gravInput.value);
    engine.gravity.scale = 0.001;
    gravOut.textContent = engine.gravity.y.toFixed(1);
  });
  document.getElementById('phys-flip')?.addEventListener('click', () => {
    engine.gravity.y = engine.gravity.y > 0 ? -1 : 1;
    engine.gravity.x = 0;
    if (gravInput) gravInput.value = String(engine.gravity.y);
    if (gravOut) gravOut.textContent = engine.gravity.y.toFixed(1);
    sound.click();
  });

  canvas.addEventListener('dblclick', (e) => {
    const r = canvas.getBoundingClientRect();
    explode(e.clientX - r.left, e.clientY - r.top);
  });

  // 点击空白处生成新刚体（区分拖拽与点击）
  let pStart = null;
  canvas.addEventListener('pointerdown', (e) => { pStart = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!pStart) return;
    const moved = Math.hypot(e.clientX - pStart.x, e.clientY - pStart.y);
    if (moved < 6 && !mouseConstraint.body) {
      const r = canvas.getBoundingClientRect();
      createBody(e.clientX - r.left, e.clientY - r.top);
      sound.click();
    }
    pStart = null;
  });

  themeBus.on((c) => {
    accentColor = c.hex;
    PALETTES[0].fill = c.hex;
    PALETTES[3].text = c.hex;
    PALETTES[3].stroke = c.hex;
  });

  function roundedPolyPath(verts) {
    ctx.beginPath();
    ctx.moveTo(verts[0].x, verts[0].y);
    for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
    ctx.closePath();
  }

  function draw(now) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // 点阵底纹
    ctx.fillStyle = 'rgba(255,255,255,0.055)';
    for (let x = 24; x < W; x += 32) {
      for (let y = 24; y < H; y += 32) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }

    // 拖拽连线
    if (mouseConstraint.body) {
      const p = mouseConstraint.mouse.position;
      const bp = mouseConstraint.body.position;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(bp.x, bp.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = accentColor;
      ctx.fill();
    }

    const bodies = Composite.allBodies(world);
    let count = 0;
    for (const b of bodies) {
      if (b.isStatic || !b.plugin?.custom) continue;
      count++;
      const st = b.plugin.custom;
      st.impact *= 0.9;
      const x = b.position.x, y = b.position.y;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(b.angle);

      ctx.fillStyle = st.pal.fill;
      ctx.strokeStyle = st.pal.stroke || 'transparent';
      ctx.lineWidth = st.pal.key === 'outline' ? 2 : 1.5;
      if (st.impact > 0.02) {
        ctx.shadowColor = accentColor;
        ctx.shadowBlur = st.impact * 26;
      }

      if (b.circleRadius) {
        ctx.beginPath();
        ctx.arc(0, 0, b.circleRadius, 0, Math.PI * 2);
        ctx.fill();
        if (st.pal.stroke) ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, b.circleRadius * 0.72, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.beginPath();
        const vs = b.vertices;
        ctx.moveTo(vs[0].x - x, vs[0].y - y);
        for (let i = 1; i < vs.length; i++) ctx.lineTo(vs[i].x - x, vs[i].y - y);
        ctx.closePath();
        ctx.fill();
        if (st.pal.stroke) ctx.stroke();
      }
      ctx.shadowBlur = 0;

      // 文字标签
      ctx.fillStyle = st.pal.text;
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.label, 0, 0.5);
      ctx.restore();
    }

    const bc = document.getElementById('body-count');
    if (bc) bc.textContent = String(count);
  }

  let accumulator = 0;
  registerScene(canvas, (dt) => {
    accumulator += dt;
    let steps = 0;
    while (accumulator >= 1 / 60 && steps < 3) {
      Engine.update(engine, 1000 / 60);
      accumulator -= 1 / 60;
      steps++;
    }
    draw(performance.now());
  });
}
