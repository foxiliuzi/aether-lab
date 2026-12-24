import gsap from 'gsap';
import { sound } from './audio.js';
import { showToast } from './shared.js';

export function initUiLab() {
  // 1. 3D 视差全息卡片
  const tiltWrap = document.querySelector('.bento-tilt-wrap');
  const tiltCard = document.getElementById('tilt-card');
  const glare = document.getElementById('tilt-glare');
  const holo = tiltCard?.querySelector('.tilt-holo');
  if (tiltWrap && tiltCard) {
    tiltWrap.addEventListener('pointermove', (e) => {
      const r = tiltCard.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      const rx = (0.5 - py) * 26;
      const ry = (px - 0.5) * 32;
      gsap.to(tiltCard, { rotationX: rx, rotationY: ry, duration: 0.45, ease: 'power2.out', transformPerspective: 900 });
      if (glare) glare.style.background = `radial-gradient(circle at ${px * 100}% ${py * 100}%, rgba(255,255,255,0.35), transparent 58%)`;
      if (holo) holo.style.transform = `translate(${px * 12 - 6}px, ${py * 12 - 6}px)`;
    });
    tiltWrap.addEventListener('pointerleave', () => {
      gsap.to(tiltCard, { rotationX: 0, rotationY: 0, duration: 0.9, ease: 'elastic.out(1, 0.45)' });
      if (holo) gsap.to(holo, { x: 0, y: 0, duration: 0.8 });
    });
  }

  // 2. 文字解码 Scramble
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+<>/\\アイウエオカキクケコ';
  const scrambleEl = (el, target) => {
    const len = target.length;
    let frame = 0;
    const total = Math.max(24, len * 2.2);
    const run = () => {
      frame++;
      const progress = frame / total;
      let out = '';
      for (let i = 0; i < len; i++) {
        const ch = target[i];
        if (ch === ' ') { out += ' '; continue; }
        if (i / len < progress * 1.25 - 0.15) out += ch;
        else out += chars[Math.floor(Math.random() * chars.length)];
      }
      el.textContent = out;
      if (frame < total) requestAnimationFrame(run);
      else el.textContent = target;
    };
    run();
  };

  const items = Array.from(document.querySelectorAll('.scramble-item'));
  items.forEach((el) => {
    el.addEventListener('mouseenter', () => scrambleEl(el, el.dataset.text));
  });
  document.getElementById('scramble-btn')?.addEventListener('click', () => {
    items.forEach((el, i) => setTimeout(() => scrambleEl(el, el.dataset.text), i * 90));
    sound.chime([523.25, 659.25, 880]);
  });

  // 3. 弹簧物理波浪 SVG
  const waveCard = document.getElementById('wave-card');
  const waveLine = document.getElementById('wave-line');
  const waveFill = document.getElementById('wave-fill');
  const waveSvg = document.getElementById('wave-svg');
  const waveCaption = document.getElementById('wave-caption');
  if (waveCard && waveSvg) {
    const w = { y: 0, vy: 0, x: 150, targetY: 0, active: false };
    waveSvg.addEventListener('pointermove', (e) => {
      const r = waveSvg.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * 300;
      const py = ((e.clientY - r.top) / r.height) * 160;
      w.x = Math.max(10, Math.min(290, px));
      w.targetY = Math.max(-68, Math.min(68, py - 80));
      w.active = true;
    });
    waveSvg.addEventListener('pointerleave', () => {
      w.active = false;
      w.targetY = 0;
      w.vy += w.y * -0.6;
    });

    const tickWave = () => {
      const stiffness = 0.14;
      const damping = 0.86;
      w.vy += (w.targetY - w.y) * stiffness;
      w.vy *= damping;
      w.y += w.vy;
      const d = `M0,80 Q${w.x.toFixed(1)},${(80 + w.y * 2).toFixed(1)} 300,80`;
      waveLine?.setAttribute('d', d);
      waveFill?.setAttribute('d', `${d} L300,160 L0,160 Z`);
      if (waveCaption) {
        waveCaption.textContent = Math.abs(w.y) > 4 ? `振幅 ${(Math.abs(w.y) * 0.12).toFixed(2)} · 弹簧阻尼 0.86` : '移动指针拨动琴弦';
      }
      requestAnimationFrame(tickWave);
    };
    requestAnimationFrame(tickWave);
  }

  // 4. 涟漪冲击环
  const orb = document.getElementById('orb-btn');
  const stage = document.getElementById('ripple-stage');
  orb?.addEventListener('click', () => {
    for (let i = 0; i < 3; i++) {
      const ring = document.createElement('div');
      ring.className = 'ripple-ring';
      stage?.appendChild(ring);
      gsap.fromTo(
        ring,
        { scale: 0.7, opacity: 0.9 },
        {
          scale: 2.4 + i * 0.65, opacity: 0, duration: 1.05 + i * 0.2, delay: i * 0.09, ease: 'power2.out',
          onComplete: () => ring.remove(),
        }
      );
    }
    gsap.fromTo(orb, { scale: 0.82 }, { scale: 1, duration: 0.7, ease: 'elastic.out(1.2, 0.35)' });
    sound.pulse();
  });

  // 5. Before / After 生成对比艺术 SVG
  const solidG = document.getElementById('compare-art-solid');
  const wireG = document.getElementById('compare-art-wire');
  if (solidG && wireG) {
    const NS = 'http://www.w3.org/2000/svg';
    let solidMarkup = '';
    let wireMarkup = '';
    for (let k = 0; k < 16; k++) {
      let pts = '';
      for (let s = 0; s <= 90; s++) {
        const t = (s / 90) * Math.PI * 2;
        const r = 40 + k * 7.2 + Math.sin(t * 5 + k * 0.5) * 16;
        const x = 250 + Math.cos(t + k * 0.04) * r * 1.35;
        const y = 150 + Math.sin(t + k * 0.04) * r * 0.86;
        pts += `${s === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      }
      solidMarkup += `<path d="${pts}Z" fill="none" stroke="url(#g1)" stroke-width="6" opacity="${0.25 + k * 0.04}" />`;
      wireMarkup += `<path d="${pts}Z" fill="none" stroke="var(--accent)" stroke-width="1.1" opacity="${0.4 + k * 0.03}" />`;
    }
    solidG.innerHTML = solidMarkup;
    wireG.innerHTML = wireMarkup;
  }
  const compareRange = document.getElementById('compare-range');
  const compareBefore = document.getElementById('compare-before');
  const compareHandle = document.getElementById('compare-handle');
  compareRange?.addEventListener('input', () => {
    const v = compareRange.value;
    compareBefore.style.clipPath = `inset(0 ${100 - v}% 0 0)`;
    compareHandle.style.left = `${v}%`;
  });

  // 6. 数据计数器（进入视口触发）
  const counters = document.querySelectorAll('.counter');
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting && !entry.target.dataset.done) {
        entry.target.dataset.done = '1';
        const target = parseInt(entry.target.dataset.target, 10);
        const isK = entry.target.dataset.format === 'k';
        const obj = { v: 0 };
        gsap.to(obj, {
          v: target, duration: 1.8, ease: 'power3.out',
          onUpdate: () => {
            entry.target.textContent = isK ? `${(obj.v / 1000).toFixed(0)}K` : String(Math.round(obj.v));
          },
        });
      }
    });
  }, { threshold: 0.4 });
  counters.forEach((c) => io.observe(c));

  // 7. 全局蓝图网格开关
  const switchBtn = document.getElementById('grid-overlay-switch');
  const blueprint = document.getElementById('global-blueprint');
  switchBtn?.addEventListener('click', () => {
    const on = switchBtn.getAttribute('aria-checked') !== 'true';
    switchBtn.setAttribute('aria-checked', String(on));
    blueprint.classList.toggle('visible', on);
    sound.click();
    showToast(on ? '全局蓝图网格已开启' : '全局蓝图网格已关闭');
  });
}
