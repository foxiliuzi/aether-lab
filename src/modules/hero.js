import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { themeBus, registerScene, showToast } from './shared.js';
import { sound } from './audio.js';

const NOISE_GLSL = `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
`;

const VERT = /* glsl */ `
uniform float uTime;
uniform float uSpeed;
uniform float uDistortion;
uniform float uPulse;
uniform float uForm;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying float vDisp;

${NOISE_GLSL}

float pattern(vec3 p) {
  float t = uTime * uSpeed * 0.45;
  if (uForm < 0.5) {
    float n = snoise(p * 1.05 + vec3(t, -t * 0.8, t * 0.4)) * 0.82;
    n += snoise(p * 2.0 + 4.2) * 0.14;
    return n;
  } else if (uForm < 1.5) {
    float n = abs(snoise(p * 1.8 + vec3(t * 0.6))) * -1.4 + 0.5;
    n += snoise(p * 4.5 - t) * 0.12;
    return n;
  } else {
    float ang = atan(p.z, p.x);
    return sin(p.y * 4.0 + t * 2.0 + ang * 3.0) * 0.35 + cos(p.x * 3.0 - t) * 0.25;
  }
}

vec3 displace(vec3 p, vec3 n) {
  float baseR = length(p);
  float d = pattern(p) * uDistortion;
  float ringR = (1.4 - uPulse) * 2.4 + 0.4;
  float shock = exp(-pow((baseR - ringR) * 3.5, 2.0)) * uPulse * 0.9;
  return p + n * (d + shock);
}

void main() {
  vec3 n = normalize(normal);
  vec3 tangent = normalize(cross(n, abs(n.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
  vec3 binormal = normalize(cross(n, tangent));
  float eps = 0.035;

  vec3 p0 = displace(position, n);
  vec3 p1 = displace(position + tangent * eps, n);
  vec3 p2 = displace(position + binormal * eps, n);
  vec3 newNormal = normalize(cross(p1 - p0, p2 - p0));

  vDisp = length(p0 - position);
  vNormal = normalize(mat3(modelMatrix) * newNormal);
  vec4 world = modelMatrix * vec4(p0, 1.0);
  vWorldPos = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uAccent;
uniform vec3 uAccent2;
uniform float uTime;
uniform float uPulse;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying float vDisp;

  void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = max(dot(N, V), 0.0);
  float fresnel = pow(1.0 - ndv, 3.8);

  vec3 R = reflect(-V, N);
  // 经典镀铬工作室反射：上下明暗地平线 + 高对比柔光箱条纹
  float horizon = smoothstep(-0.12, 0.18, R.y);
  float horizonDark = smoothstep(0.22, 0.4, R.y) * 0.35;
  float softboxA = smoothstep(0.93, 0.985, dot(R, normalize(vec3(0.55, 0.65, 0.5))));
  float softboxB = smoothstep(0.94, 0.99, dot(R, normalize(vec3(-0.7, 0.45, 0.4))));
  float band = smoothstep(0.965, 0.995, sin(R.x * 7.0 + R.y * 4.0));

  vec3 chromeDark = vec3(0.025, 0.032, 0.055);
  vec3 chromeMid = vec3(0.14, 0.16, 0.23);
  vec3 chromeBright = vec3(0.78, 0.86, 0.96);
  vec3 env = mix(chromeDark, chromeMid, horizon);
  env = mix(env, chromeBright * 0.55, horizonDark * horizon);
  env += chromeBright * (softboxA * 1.8 + softboxB * 1.4 + band * 0.28);

  vec3 irid = mix(uAccent, uAccent2, 0.5 + 0.5 * sin(N.y * 3.5 + vDisp * 4.0 + uTime * 0.45));
  // 液态铬银基底融合青柠-紫罗兰虹彩偏色
  vec3 col = mix(env, env * (0.45 + irid * 1.25), 0.62);

  // 锐利边缘轮廓光（只有窄边缘触发 Bloom）
  col += mix(uAccent, uAccent2, 0.35) * fresnel * 2.6;

  // 高亮光斑
  vec3 L = normalize(vec3(-0.4, 0.8, 0.7));
  float spec = pow(max(dot(reflect(-L, N), V), 0.0), 110.0);
  col += vec3(1.0) * spec * 1.8;

  col += uAccent * uPulse * fresnel * 2.4;

  gl_FragColor = vec4(col, 1.0);
}
`;

export function initHero() {
  const canvas = document.getElementById('hero-canvas');
  const section = document.getElementById('hero');
  if (!canvas || !section) return null;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#08090c');
  scene.fog = new THREE.FogExp2('#08090c', 0.045);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(0, 0, 8);

  const group = new THREE.Group();
  scene.add(group);

  const accent = new THREE.Color(themeBus.current.hex);
  const accent2 = new THREE.Color('#7b61ff');

  const uniforms = {
    uTime: { value: 0 },
    uSpeed: { value: 0.8 },
    uDistortion: { value: 0.32 },
    uPulse: { value: 0 },
    uForm: { value: 0 },
    uAccent: { value: accent.clone() },
    uAccent2: { value: accent2 },
  };

  const coreMat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.55, 64), coreMat);
  group.add(core);

  // 外层光晕线框壳
  const haloMat = new THREE.MeshBasicMaterial({ color: accent.clone(), wireframe: true, transparent: true, opacity: 0.06 });
  const halo = new THREE.Mesh(new THREE.IcosahedronGeometry(2.45, 2), haloMat);
  group.add(halo);

  // 双轨道环
  const ringMat = new THREE.MeshBasicMaterial({ color: accent.clone(), transparent: true, opacity: 0.65 });
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.7, 0.008, 8, 200), ringMat);
  ring1.rotation.set(Math.PI * 0.42, 0.3, 0.2);
  group.add(ring1);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.05, 0.006, 8, 200), new THREE.MeshBasicMaterial({ color: accent2.clone(), transparent: true, opacity: 0.5 }));
  ring2.rotation.set(Math.PI * 0.55, -0.4, -0.3);
  group.add(ring2);

  // 轨道粒子盘
  const COUNT = 7500;
  const pos = new Float32Array(COUNT * 3);
  const rand = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    const r = 2.8 + Math.pow(Math.random(), 1.7) * 6.8;
    const a = Math.random() * Math.PI * 2;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = (Math.random() - 0.5) * (0.5 + r * 0.12);
    pos[i * 3 + 2] = Math.sin(a) * r;
    rand[i] = Math.random();
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pGeo.setAttribute('aRand', new THREE.BufferAttribute(rand, 1));

  const pUniforms = {
    uTime: { value: 0 },
    uPulse: { value: 0 },
    uPixelRatio: { value: renderer.getPixelRatio() },
    uAccent: { value: accent.clone() },
  };
  const pMat = new THREE.ShaderMaterial({
    uniforms: pUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aRand;
      uniform float uTime;
      uniform float uPulse;
      uniform float uPixelRatio;
      varying float vRand;
      void main() {
        vRand = aRand;
        float r = length(position.xz);
        float ang = atan(position.z, position.x) + uTime * (0.35 / max(r * 0.28, 0.6));
        vec3 p = vec3(cos(ang) * r, position.y + sin(uTime * 0.6 + r) * 0.08, sin(ang) * r);
        p.xz *= 1.0 + uPulse * 0.16;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (1.4 + aRand * 2.8) * uPixelRatio * (7.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uAccent;
      varying float vRand;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float a = pow(1.0 - d * 2.0, 2.0);
        vec3 col = mix(uAccent, vec3(0.75, 0.65, 1.0), step(0.72, vRand));
        col = mix(col, vec3(1.0), step(0.94, vRand));
        gl_FragColor = vec4(col, a * 0.85);
      }
    `,
  });
  const particles = new THREE.Points(pGeo, pMat);
  particles.rotation.set(0.28, 0, -0.18);
  group.add(particles);

  // 远景星尘
  const sPos = new Float32Array(1200 * 3);
  for (let i = 0; i < 1200; i++) {
    sPos[i * 3] = (Math.random() - 0.5) * 50;
    sPos[i * 3 + 1] = (Math.random() - 0.5) * 30;
    sPos[i * 3 + 2] = -5 - Math.random() * 30;
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const stars = new THREE.Points(sGeo, new THREE.PointsMaterial({ color: 0x8e93a2, size: 0.035, transparent: true, opacity: 0.6 }));
  scene.add(stars);

  // 后处理 Bloom
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(800, 600), 0.55, 0.45, 0.85);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  // 状态与交互
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  let pulse = 0;
  let baseX = 2.1;
  let baseY = 0;
  let baseScale = 1;

  function layout() {
    const w = section.clientWidth;
    const h = section.clientHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    if (w > 980) {
      baseX = 2.55; baseY = 0.08; baseScale = 0.94; camera.position.z = 7.8;
    } else if (w > 640) {
      baseX = 1.3; baseY = 1.9; baseScale = 0.78; camera.position.z = 10;
    } else {
      baseX = 0.95; baseY = 2.85; baseScale = 0.58; camera.position.z = 11.5;
    }
    camera.updateProjectionMatrix();
    group.position.set(baseX, baseY, 0);
    group.scale.setScalar(baseScale);
  }
  layout();
  new ResizeObserver(layout).observe(section);

  window.addEventListener('pointermove', (e) => {
    mouse.tx = (e.clientX / window.innerWidth - 0.5) * 2;
    mouse.ty = (e.clientY / window.innerHeight - 0.5) * 2;
  });

  let downPos = null;
  canvas.addEventListener('pointerdown', (e) => {
    downPos = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointerup', (e) => {
    if (downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) < 10) triggerPulse(false);
    downPos = null;
  });

  function triggerPulse(fromButton = true) {
    pulse = 1.25;
    if (fromButton) {
      sound.pulse();
      showToast('能量脉冲已释放 · Shockwave emitted');
    } else {
      sound.pulse();
    }
  }

  // 控制面板绑定
  const bindSlider = (id, fn) => {
    const input = document.getElementById(id);
    const out = document.getElementById(id + '-val');
    if (input) {
      input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        if (out) out.textContent = v.toFixed(2);
        fn(v);
      });
    }
  };
  bindSlider('hero-distortion', (v) => (uniforms.uDistortion.value = v));
  bindSlider('hero-speed', (v) => (uniforms.uSpeed.value = v));
  bindSlider('hero-bloom', (v) => (bloomPass.strength = v));

  const wfBtn = document.getElementById('hero-wireframe');
  wfBtn?.addEventListener('click', () => {
    coreMat.wireframe = !coreMat.wireframe;
    wfBtn.classList.toggle('active', coreMat.wireframe);
    wfBtn.textContent = `WIREFRAME: ${coreMat.wireframe ? 'ON' : 'OFF'}`;
    sound.click();
  });

  const presetBtn = document.getElementById('hero-preset');
  const forms = ['ORGANIC', 'CRYSTAL', 'HARMONIC'];
  presetBtn?.addEventListener('click', () => {
    uniforms.uForm.value = (uniforms.uForm.value + 1) % 3;
    presetBtn.textContent = `FORM: ${forms[uniforms.uForm.value]}`;
    pulse = 0.8;
    sound.click();
  });

  const collapseBtn = document.getElementById('dock-collapse');
  const dockBody = document.getElementById('dock-body');
  collapseBtn?.addEventListener('click', () => {
    dockBody.classList.toggle('collapsed');
    collapseBtn.textContent = dockBody.classList.contains('collapsed') ? '+' : '—';
  });

  document.getElementById('hero-pulse-btn')?.addEventListener('click', () => triggerPulse(true));

  themeBus.on((c) => {
    accent.set(c.hex);
    uniforms.uAccent.value.copy(accent);
    pUniforms.uAccent.value.copy(accent);
    haloMat.color.copy(accent);
    ringMat.color.copy(accent);
  });

  const drawEl = document.getElementById('hud-drawcalls');
  const vertEl = document.getElementById('hud-vertices');
  const triCount = core.geometry.index ? core.geometry.index.count / 3 : core.geometry.attributes.position.count / 3;
  if (drawEl) drawEl.textContent = `CORE TRIS: ${triCount.toLocaleString()}`;
  if (vertEl) vertEl.textContent = `GPU PARTICLES: ${COUNT.toLocaleString()}`;

  registerScene(canvas, (dt, t) => {
    uniforms.uTime.value = t;
    pulse = Math.max(0, pulse * Math.pow(0.12, dt));
    uniforms.uPulse.value = pulse;
    pUniforms.uTime.value = t;
    pUniforms.uPulse.value = pulse;

    mouse.x += (mouse.tx - mouse.x) * 0.045;
    mouse.y += (mouse.ty - mouse.y) * 0.045;

    group.position.x += (baseX + mouse.x * 0.35 - group.position.x) * 0.06;
    group.position.y += (baseY - mouse.y * 0.25 - group.position.y) * 0.06;
    group.scale.setScalar(baseScale * (1 + pulse * 0.06));

    core.rotation.y += dt * 0.22 * uniforms.uSpeed.value;
    core.rotation.x += dt * 0.12 * uniforms.uSpeed.value;
    halo.rotation.y -= dt * 0.09;
    halo.rotation.z += dt * 0.05;
    ring1.rotation.z += dt * 0.14;
    ring2.rotation.z -= dt * 0.11;
    stars.rotation.z += dt * 0.01;

    camera.position.x = mouse.x * -0.22;
    camera.position.y = mouse.y * 0.18;
    camera.lookAt(0, 0, 0);

    composer.render();
  });

  window.__AETHER_HERO = { triggerPulse };
  return { triggerPulse };
}
