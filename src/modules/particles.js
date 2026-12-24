import * as THREE from 'three';
import { themeBus, registerScene } from './shared.js';
import { sound } from './audio.js';

export function initParticles() {
  const canvas = document.getElementById('particle-canvas');
  if (!canvas) return;
  const container = canvas.parentElement;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const dpr = Math.min(window.devicePixelRatio, 1.5);
  renderer.setPixelRatio(dpr);
  renderer.autoClear = false;
  renderer.setClearColor('#07080c', 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 120);
  camera.position.z = 15;

  // 拖影渐隐四边形（衰减强度按真实时间计算，跨刷新率一致）
  const fadeScene = new THREE.Scene();
  const fadeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const fadeMat = new THREE.MeshBasicMaterial({ color: '#07080c', transparent: true, opacity: 0.06, depthTest: false, depthWrite: false });
  fadeScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fadeMat));
  let forceClear = true;
  let boostFadeUntil = 0;

  const COUNT = window.innerWidth < 760 ? 18000 : 30000;
  document.getElementById('particle-count-label').textContent = `${COUNT.toLocaleString()} STREAMLINES`;
  const positions = new Float32Array(COUNT * 3);
  const linePositions = new Float32Array(COUNT * 6);
  const lineRand = new Float32Array(COUNT * 2);
  const lineAlpha = new Float32Array(COUNT * 2);

  function spawn(i, spread = 10) {
    const x = (Math.random() - 0.5) * spread * 2.2;
    const y = (Math.random() - 0.5) * spread * 1.35;
    const z = (Math.random() - 0.5) * 6;
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    const j = i * 6;
    linePositions[j] = linePositions[j + 3] = x;
    linePositions[j + 1] = linePositions[j + 4] = y;
    linePositions[j + 2] = linePositions[j + 5] = z;
  }
  for (let i = 0; i < COUNT; i++) {
    spawn(i);
    const r = Math.random();
    lineRand[i * 2] = lineRand[i * 2 + 1] = r;
    lineAlpha[i * 2] = 0.0;      // 尾端透明
    lineAlpha[i * 2 + 1] = 0.85; // 头部高亮
  }

  // 晶格目标坐标（31x31x31 立方点阵）
  const N_SIDE = 31;
  const lattice = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    const ix = i % N_SIDE;
    const iy = Math.floor(i / N_SIDE) % N_SIDE;
    const iz = Math.floor(i / (N_SIDE * N_SIDE));
    lattice[i * 3] = (ix / (N_SIDE - 1) - 0.5) * 12;
    lattice[i * 3 + 1] = (iy / (N_SIDE - 1) - 0.5) * 12;
    lattice[i * 3 + 2] = (iz / (N_SIDE - 1) - 0.5) * 12;
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(linePositions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aRand', new THREE.BufferAttribute(lineRand, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(lineAlpha, 1));

  const uColor = { value: new THREE.Color(themeBus.current.hex) };
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor,
      uColor2: { value: new THREE.Color('#7b61ff') },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aRand;
      attribute float aAlpha;
      varying float vRand;
      varying float vAlpha;
      varying float vDepth;
      void main() {
        vRand = aRand;
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uColor2;
      varying float vRand;
      varying float vAlpha;
      varying float vDepth;
      void main() {
        vec3 col = mix(uColor, uColor2, smoothstep(0.45, 0.98, vRand));
        col = mix(col, vec3(1.0), step(0.95, vRand) * 0.4);
        float fog = clamp(18.0 / max(vDepth, 4.0), 0.25, 1.3);
        gl_FragColor = vec4(col * 1.9, vAlpha * fog);
      }
    `,
  });
  scene.add(new THREE.LineSegments(geo, mat));

  themeBus.on((c) => {
    uColor.value.set(c.hex);
  });

  // 指针状态（投射到 z=0 平面）
  const pointer = { x: 0, y: 0, active: false, down: false };
  function updatePointer(e) {
    const rect = canvas.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    const v = new THREE.Vector3(nx, ny, 0.5).unproject(camera);
    const dir = v.sub(camera.position).normalize();
    const t = -camera.position.z / dir.z;
    pointer.x = camera.position.x + dir.x * t;
    pointer.y = camera.position.y + dir.y * t;
    pointer.active = nx >= -1 && nx <= 1 && ny >= -1 && ny <= 1;
  }
  canvas.addEventListener('pointermove', updatePointer);
  canvas.addEventListener('pointerdown', (e) => { pointer.down = true; updatePointer(e); sound.click(); });
  window.addEventListener('pointerup', () => { pointer.down = false; });
  canvas.addEventListener('pointerleave', () => { pointer.active = false; });

  let mode = 'curl';
  const labels = {
    curl: 'CURL NOISE · 旋度流场',
    vortex: 'VORTEX · 引力漩涡',
    galaxy: 'BINARY GALAXY · 双生星系',
    lattice: '3D LATTICE · 矩阵晶格',
  };

  document.querySelectorAll('[data-pmode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-pmode]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      mode = btn.dataset.pmode;
      document.getElementById('particle-mode-label').textContent = labels[mode];
      // 短暂加快清屏，平滑过渡上一形态的残影
      boostFadeUntil = performance.now() + 450;
      sound.chime([440, 660]);
    });
  });
  document.getElementById('particle-clear')?.addEventListener('click', () => {
    forceClear = true;
    sound.click();
  });

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    forceClear = true;
  }
  resize();
  new ResizeObserver(resize).observe(container);

  registerScene(canvas, (dt, t, rawDt = dt) => {
    dt = Math.min(dt, mode === 'lattice' ? 0.08 : 0.04);
    const time = t * 0.6;
    const a = 0.42;
    const b = 0.51;
    // 第二高频旋度谐波，形成丰富的细丝涡街
    const a2 = 1.15, b2 = 1.32, time2 = time * 1.6;

    if (mode === 'lattice') {
      const ry = t * 0.35;
      const rx = Math.sin(t * 0.22) * 0.45;
      const cy = Math.cos(ry), sy = Math.sin(ry);
      const cx = Math.cos(rx), sx = Math.sin(rx);
      const k = 1 - Math.exp(-rawDt * 5.5);
      for (let i = 0; i < COUNT; i++) {
        const j = i * 3, m = i * 6;
        const x0 = lattice[j], y0 = lattice[j + 1], z0 = lattice[j + 2];
        const px = linePositions[m + 3], py = linePositions[m + 4], pz = linePositions[m + 5];
        const x1 = x0 * cy + z0 * sy;
        const z1 = -x0 * sy + z0 * cy;
        const y2 = y0 * cx - z1 * sx;
        const z2 = y0 * sx + z1 * cx;
        let nx = px + (x1 - px) * k;
        let ny = py + (y2 - py) * k;
        let nz = pz + (z2 - pz) * k;

        if (pointer.active) {
          const dx = nx - pointer.x, dy = ny - pointer.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 9) {
            const f = (1 - d2 / 9) * 0.4;
            nx += dx * f;
            ny += dy * f;
          }
        }
        linePositions[m] = px; linePositions[m + 1] = py; linePositions[m + 2] = pz;
        linePositions[m + 3] = nx; linePositions[m + 4] = ny; linePositions[m + 5] = nz;
        positions[j] = nx; positions[j + 1] = ny; positions[j + 2] = nz;
      }
    } else {
      for (let i = 0; i < COUNT; i++) {
        const j = i * 3, m = i * 6;
        const x = positions[j], y = positions[j + 1], z = positions[j + 2];
        let vx = 0, vy = 0, vz = 0;
        let reset = false;

        if (mode === 'curl') {
          vx = (-b * Math.sin(x * a - time) * Math.sin(y * b - time * 0.6) - a * Math.cos(z * a + time * 0.8) * Math.cos(x * b + time)) * 5.2;
          vy = (-b * Math.sin(y * a + time) * Math.sin(z * b - time) - a * Math.cos(x * a - time) * Math.cos(y * b - time * 0.6)) * 5.2;
          vz = (-b * Math.sin(z * a + time * 0.8) * Math.sin(x * b + time) - a * Math.cos(y * a + time) * Math.cos(z * b - time)) * 2.4;
          vx += (-b2 * Math.sin(x * a2 - time2) * Math.sin(y * b2 - time2 * 0.6)) * 1.5;
          vy += (-b2 * Math.sin(y * a2 + time2) * Math.sin(z * b2 - time2 * 0.4)) * 1.5;
          if (Math.abs(x) > 14 || Math.abs(y) > 9.5) reset = true;
        } else if (mode === 'vortex') {
          const cx = pointer.active ? pointer.x * 0.6 : 0;
          const cy = pointer.active ? pointer.y * 0.6 : 0;
          const dx = x - cx, dy = y - cy;
          const r = Math.sqrt(dx * dx + dy * dy) + 0.001;
          const targetR = 5.5 + Math.sin(i * 0.01 + time) * 2.0;
          const pull = (targetR - r) * 2.2;
          vx = (-dy / r) * 10.5 + (dx / r) * pull - z * 0.3;
          vy = (dx / r) * 10.5 + (dy / r) * pull;
          vz = -z * 1.1 + Math.sin(x * 0.3 + time) * 0.6;
          if (r > 20) reset = true;
        } else if (mode === 'galaxy') {
          const a1x = Math.cos(time * 1.6) * 4.2, a1y = Math.sin(time * 1.6) * 4.2;
          const a2x = -a1x, a2y = -a1y;
          const d1x = a1x - x, d1y = a1y - y;
          const d2x = a2x - x, d2y = a2y - y;
          const r1 = Math.sqrt(d1x * d1x + d1y * d1y) + 0.35;
          const r2 = Math.sqrt(d2x * d2x + d2y * d2y) + 0.35;
          vx = (d1x / r1) * (24 / r1) + (d2x / r2) * (24 / r2) - y * 0.45;
          vy = (d1y / r1) * (24 / r1) + (d2y / r2) * (24 / r2) + x * 0.45;
          vz = -z * 1.5;
          if (r1 < 0.5 || r2 < 0.5 || r1 * r1 + r2 * r2 > 700) reset = true;
        }

        // 鼠标交互：悬停轻柔扰动，按住强排斥
        if (pointer.active && mode !== 'galaxy') {
          const dx = x - pointer.x, dy = y - pointer.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 16) {
            const f = (1 - d2 / 16) * (pointer.down ? 55 : 8);
            const inv = 1 / Math.sqrt(d2 + 0.01);
            vx += dx * inv * f;
            vy += dy * inv * f;
          }
        }

        if (reset) {
          spawn(i, mode === 'vortex' ? 6 : 10);
        } else {
          const nx = x + vx * dt, ny = y + vy * dt, nz = z + vz * dt;
          positions[j] = nx; positions[j + 1] = ny; positions[j + 2] = nz;
          linePositions[m] = x; linePositions[m + 1] = y; linePositions[m + 2] = z;
          linePositions[m + 3] = nx; linePositions[m + 4] = ny; linePositions[m + 5] = nz;
        }
      }
    }

    posAttr.needsUpdate = true;

    renderer.clearDepth();
    if (forceClear) {
      renderer.clear(true, true, false);
      forceClear = false;
    } else {
      // 按真实时间计算拖影半衰，跨 60Hz / 120Hz / 低帧率一致
      const decayRate = performance.now() < boostFadeUntil ? 14 : (mode === 'lattice' ? 5 : 2.6);
      fadeMat.opacity = 1 - Math.exp(-decayRate * Math.min(rawDt, 0.25));
      renderer.render(fadeScene, fadeCam);
    }
    renderer.render(scene, camera);
  });
}
