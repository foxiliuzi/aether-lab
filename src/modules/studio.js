import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import gsap from 'gsap';
import { themeBus, registerScene, showToast } from './shared.js';
import { sound } from './audio.js';

const holoVert = /* glsl */ `
uniform float uTime;
varying vec3 vNormal;
varying vec3 vWorldPos;
void main() {
  vec3 p = position + normal * sin(position.y * 6.0 + uTime * 3.0) * 0.015;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const holoFrag = /* glsl */ `
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uTime;
varying vec3 vNormal;
varying vec3 vWorldPos;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float fres = pow(1.0 - abs(dot(N, V)), 1.8);
  float scan = smoothstep(0.6, 1.0, sin(vWorldPos.y * 48.0 - uTime * 14.0));
  float band = 0.5 + 0.5 * sin(vWorldPos.y * 2.5 + uTime * 1.5);
  vec3 col = mix(uColorA, uColorB, band);
  float alpha = clamp(fres * 0.95 + 0.12 + scan * 0.25, 0.0, 1.0);
  gl_FragColor = vec4(col * (1.2 + fres), alpha);
}
`;

const auroraFrag = /* glsl */ `
uniform vec3 uAccent;
uniform float uTime;
varying vec3 vNormal;
varying vec3 vWorldPos;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = max(dot(N, V), 0.0);

  // 世界空间极光流动光带（即使在平切面上也有连续渐变色彩）
  float wave = vWorldPos.y * 1.15 + sin(vWorldPos.x * 2.2 + uTime * 1.4) * 0.65 + cos(vWorldPos.z * 2.4 - uTime) * 0.55 + uTime * 0.35;
  float t = fract(wave * 0.28);
  vec3 c1 = uAccent;
  vec3 c2 = vec3(0.0, 0.94, 1.0);
  vec3 c3 = vec3(0.55, 0.32, 1.0);
  vec3 c4 = vec3(1.0, 0.24, 0.55);
  vec3 base;
  if (t < 0.25) base = mix(c1, c2, t / 0.25);
  else if (t < 0.5) base = mix(c2, c3, (t - 0.25) / 0.25);
  else if (t < 0.75) base = mix(c3, c4, (t - 0.5) / 0.25);
  else base = mix(c4, c1, (t - 0.75) / 0.25);

  float curtain = smoothstep(0.2, 1.0, sin(wave * 5.0) * 0.5 + 0.5) * 0.45;
  base = mix(base, vec3(1.0), curtain * 0.35);

  float diff = max(dot(N, normalize(vec3(0.5, 0.8, 0.6))), 0.0) * 0.55 + 0.3;
  float spec = pow(max(dot(reflect(-normalize(vec3(0.5, 0.9, 0.7)), N), V), 0.0), 56.0) * 2.0;
  float rim = pow(1.0 - ndv, 2.8);
  vec3 col = base * diff * 1.25 + vec3(1.0) * spec + base * rim * 1.1;
  gl_FragColor = vec4(col, 1.0);
}
`;

export function initStudio() {
  const canvas = document.getElementById('studio-canvas');
  if (!canvas) return;
  const wrap = canvas.parentElement;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 1.2, 6.4);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 3.2;
  controls.maxDistance = 12;
  controls.target.set(0, 0, 0);

  // PMREM 环境贴图（金属/玻璃反射关键）
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 1.1;

  // 灯光
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(4, 6, 5);
  scene.add(keyLight);
  const accentLight = new THREE.PointLight(themeBus.current.hex, 45, 25, 1.6);
  accentLight.position.set(-4, 3, 3);
  scene.add(accentLight);
  const rimLight = new THREE.PointLight(0x7b61ff, 40, 25, 1.6);
  rimLight.position.set(4, -3, -4);
  scene.add(rimLight);

  // 参考网格
  const grid = new THREE.GridHelper(26, 52, new THREE.Color(themeBus.current.hex), new THREE.Color('#232838'));
  grid.position.y = -2.35;
  grid.material.transparent = true;
  grid.material.opacity = 0.35;
  scene.add(grid);

  // 玻璃折射用的彩色背景条纹（仅玻璃模式显示）
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = 1024; bgCanvas.height = 640;
  const bctx = bgCanvas.getContext('2d');
  const grad = bctx.createLinearGradient(0, 0, 1024, 640);
  grad.addColorStop(0, '#7b61ff');
  grad.addColorStop(0.35, '#00f0ff');
  grad.addColorStop(0.65, '#ff3d71');
  grad.addColorStop(1, '#ccff00');
  bctx.fillStyle = grad;
  bctx.fillRect(0, 0, 1024, 640);
  bctx.fillStyle = 'rgba(8,9,12,0.32)';
  for (let i = 0; i < 18; i++) {
    bctx.save();
    bctx.translate(i * 64, 0);
    bctx.rotate(0.3);
    bctx.fillRect(0, -200, 14, 1200);
    bctx.restore();
  }
  const bgTex = new THREE.CanvasTexture(bgCanvas);
  bgTex.colorSpace = THREE.SRGBColorSpace;
  const glassBackdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 19),
    new THREE.MeshBasicMaterial({ map: bgTex })
  );
  glassBackdrop.position.z = -10;
  glassBackdrop.visible = false;
  scene.add(glassBackdrop);

  // 环绕发光灯环（提供环境高光与玻璃内部折射色彩，不抢主体）
  const orbitDecor = new THREE.Group();
  const decorColors = [themeBus.current.hex, '#00f0ff', '#7b61ff', '#ff3d71', '#ffffff', '#7b61ff'];
  decorColors.forEach((c, i) => {
    const m = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.035, 12, 48),
      new THREE.MeshBasicMaterial({ color: c })
    );
    const a = (i / decorColors.length) * Math.PI * 2;
    m.position.set(Math.cos(a) * 7.8, Math.sin(a * 2) * 2.6, Math.sin(a) * 7.8 - 3);
    m.rotation.set(a, a * 0.7, 0);
    orbitDecor.add(m);
  });
  scene.add(orbitDecor);

  // 材质库
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, metalness: 1, roughness: 0.08, envMapIntensity: 1.35,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: 0.04, transmission: 1, thickness: 1.4,
    ior: 1.52, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.85, attenuationColor: new THREE.Color('#e6fbff'), attenuationDistance: 8,
  });
  const holoUniforms = {
    uColorA: { value: new THREE.Color(themeBus.current.hex) },
    uColorB: { value: new THREE.Color('#7b61ff') },
    uTime: { value: 0 },
  };
  const holoMat = new THREE.ShaderMaterial({
    uniforms: holoUniforms, vertexShader: holoVert, fragmentShader: holoFrag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const auroraMat = new THREE.ShaderMaterial({
    uniforms: { uAccent: { value: new THREE.Color(themeBus.current.hex) }, uTime: { value: 0 } },
    vertexShader: holoVert, fragmentShader: auroraFrag,
  });
  const materials = { chrome: chromeMat, glass: glassMat, holo: holoMat, aurora: auroraMat };
  let currentMatKey = 'chrome';

  // 几何体库
  const geometries = {
    torusKnot: new THREE.TorusKnotGeometry(1.12, 0.36, 240, 40),
    icosahedron: new THREE.IcosahedronGeometry(1.62, 0),
    torus: new THREE.TorusGeometry(1.18, 0.46, 64, 160),
    octahedron: new THREE.OctahedronGeometry(1.78, 0),
    dodecahedron: new THREE.DodecahedronGeometry(1.56, 0),
    knotThin: new THREE.TorusKnotGeometry(1.18, 0.24, 260, 32, 2, 3),
  };
  const flatGeos = new Set(['icosahedron', 'octahedron', 'dodecahedron']);

  const pivot = new THREE.Group();
  scene.add(pivot);
  const mesh = new THREE.Mesh(geometries.torusKnot, chromeMat);
  pivot.add(mesh);

  // UI 绑定
  function updateFlatShading() {
    const isFlat = flatGeos.has(currentGeoKey);
    chromeMat.flatShading = isFlat;
    glassMat.flatShading = false; // 玻璃保持光滑透射折射
    chromeMat.needsUpdate = true;
    glassMat.needsUpdate = true;
  }

  let currentGeoKey = 'torusKnot';
  document.querySelectorAll('[data-geo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-geo]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentGeoKey = btn.dataset.geo;
      mesh.geometry = geometries[currentGeoKey];
      updateFlatShading();
      gsap.fromTo(pivot.scale, { x: 0.4, y: 0.4, z: 0.4 }, { x: 1, y: 1, z: 1, duration: 0.85, ease: 'elastic.out(1, 0.55)' });
      sound.click();
    });
  });

  document.querySelectorAll('[data-mat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-mat]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentMatKey = btn.dataset.mat;
      mesh.material = materials[currentMatKey];
      updateFlatShading();
      applyWireframe(wireframeOn);
      glassBackdrop.visible = currentMatKey === 'glass';
      const mInput = document.getElementById('mat-metalness');
      const mOut = document.getElementById('mat-metalness-val');
      mInput.disabled = currentMatKey !== 'chrome' && currentMatKey !== 'glass';
      const realMetal = mesh.material.metalness !== undefined ? mesh.material.metalness : 0;
      mInput.value = String(realMetal);
      mOut.textContent = Number(realMetal).toFixed(2);
      const rInput = document.getElementById('mat-roughness');
      const rOut = document.getElementById('mat-roughness-val');
      if (mesh.material.roughness !== undefined) {
        rInput.value = String(mesh.material.roughness);
        rOut.textContent = Number(mesh.material.roughness).toFixed(2);
      }
      gsap.fromTo(pivot.rotation, { z: pivot.rotation.z + 0.8 }, { z: pivot.rotation.z, duration: 0.8, ease: 'power3.out' });
      showToast(`已切换材质：${btn.querySelector('span:last-child').firstChild.textContent}`);
      sound.click();
    });
  });

  const bindMatSlider = (id, fn) => {
    const input = document.getElementById(id);
    const out = document.getElementById(id + '-val');
    input?.addEventListener('input', () => {
      const v = parseFloat(input.value);
      if (out) out.textContent = v.toFixed(2);
      fn(v);
    });
  };
  bindMatSlider('mat-metalness', (v) => {
    chromeMat.metalness = v;
    glassMat.metalness = v;
  });
  bindMatSlider('mat-roughness', (v) => {
    chromeMat.roughness = v;
    glassMat.roughness = v;
  });
  let autoRotate = true;
  let rotSpeed = 0.6;
  bindMatSlider('studio-speed', (v) => (rotSpeed = v));

  document.querySelectorAll('[data-light]').forEach((dot) => {
    dot.addEventListener('click', () => {
      document.querySelectorAll('[data-light]').forEach((d) => d.classList.remove('active'));
      dot.classList.add('active');
      const col = dot.dataset.light;
      accentLight.color.set(col);
      holoUniforms.uColorA.value.set(col);
      auroraMat.uniforms.uAccent.value.set(col);
      sound.click();
    });
  });

  const arBtn = document.getElementById('studio-autorotate');
  arBtn?.addEventListener('click', () => {
    autoRotate = !autoRotate;
    arBtn.classList.toggle('active', autoRotate);
    sound.click();
  });

  let wireframeOn = false;
  function applyWireframe(v) {
    wireframeOn = v;
    Object.values(materials).forEach((m) => (m.wireframe = v));
  }
  const wfBtn = document.getElementById('studio-wireframe');
  wfBtn?.addEventListener('click', () => {
    applyWireframe(!wireframeOn);
    wfBtn.classList.toggle('active', wireframeOn);
    sound.click();
  });

  const gridBtn = document.getElementById('studio-grid');
  gridBtn?.addEventListener('click', () => {
    grid.visible = !grid.visible;
    gridBtn.classList.toggle('active', grid.visible);
    sound.click();
  });

  themeBus.on((c) => {
    accentLight.color.set(c.hex);
    grid.material.color.set(c.hex);
    holoUniforms.uColorA.value.set(c.hex);
    auroraMat.uniforms.uAccent.value.set(c.hex);
    decorColors[0] = c.hex;
    if (orbitDecor.children[0]) orbitDecor.children[0].material.color.set(c.hex);
  });

  let wasNarrow = null;
  function resize() {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const narrow = w < 640;
    if (narrow !== wasNarrow) {
      wasNarrow = narrow;
      camera.position.setLength(narrow ? 9.2 : 6.4);
      controls.update();
    }
  }
  resize();
  new ResizeObserver(resize).observe(wrap);

  registerScene(canvas, (dt, t) => {
    holoUniforms.uTime.value = t;
    auroraMat.uniforms.uTime.value = t;
    if (autoRotate) {
      pivot.rotation.y += dt * rotSpeed;
      pivot.rotation.x = Math.sin(t * 0.4) * 0.25;
    }
    orbitDecor.rotation.y = t * 0.18;
    orbitDecor.rotation.x = Math.sin(t * 0.2) * 0.2;
    controls.update();
    renderer.render(scene, camera);
  });
}
