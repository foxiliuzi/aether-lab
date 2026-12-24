import './style.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

import { themeBus, startSceneLoop, showToast } from './modules/shared.js';
import { sound } from './modules/audio.js';
import { initHero } from './modules/hero.js';
import { initParticles } from './modules/particles.js';
import { initStudio } from './modules/studio.js';
import { initPhysics } from './modules/physics.js';
import { initArt } from './modules/art.js';
import { initUiLab } from './modules/ui-lab.js';

gsap.registerPlugin(ScrollTrigger);

// ---------- Lenis 平滑滚动 ----------
const lenis = new Lenis({
  duration: 1.15,
  smoothWheel: true,
  wheelMultiplier: 1,
  touchMultiplier: 1.5,
});
lenis.stop();
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add((time) => lenis.raf(time * 1000));
gsap.ticker.lagSmoothing(0);

// ---------- 初始化三大 Three.js 场景与交互模块 ----------
const safeInit = (name, fn) => {
  try {
    return fn();
  } catch (err) {
    console.error(`[AETHER] ${name} 初始化失败:`, err);
    showToast(`${name} 模块初始化异常（可能不支持 WebGL）`);
    return null;
  }
};

safeInit('Hero', initHero);
safeInit('Particles', initParticles);
safeInit('Studio', initStudio);
safeInit('Physics', initPhysics);
safeInit('Art', initArt);
initUiLab();
startSceneLoop();

// ---------- 自定义光标 ----------
const finePointer = window.matchMedia('(pointer: fine)').matches;
if (finePointer) {
  const dot = document.querySelector('.cursor-dot');
  const ring = document.querySelector('.cursor-ring');
  const label = document.querySelector('.cursor-label');
  let mx = -100, my = -100, rx = -100, ry = -100;
  window.addEventListener('mousemove', (e) => {
    mx = e.clientX; my = e.clientY;
    if (!document.body.classList.contains('custom-cursor-on')) {
      document.body.classList.add('custom-cursor-on');
      rx = mx; ry = my;
    }
    dot.style.transform = `translate(${mx}px, ${my}px)`;
    const t = e.target.closest?.('[data-cursor], a, button, .sym-btn, input[type="range"]');
    ring.classList.toggle('is-hover', Boolean(t));
    label.textContent = t?.dataset?.cursor || (t?.tagName === 'A' || t?.tagName === 'BUTTON' ? '点击' : '');
  });
  const follow = () => {
    rx += (mx - rx) * 0.18;
    ry += (my - ry) * 0.18;
    ring.style.transform = `translate(${rx}px, ${ry}px)`;
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
}

// ---------- 磁吸按钮 ----------
if (finePointer) {
  document.querySelectorAll('.magnetic, .magnetic-strong').forEach((el) => {
    const strength = el.classList.contains('magnetic-strong') ? 0.45 : 0.32;
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = e.clientX - (r.left + r.width / 2);
      const y = e.clientY - (r.top + r.height / 2);
      gsap.to(el, { x: x * strength, y: y * strength, duration: 0.4, ease: 'power3.out' });
    });
    el.addEventListener('pointerleave', () => {
      gsap.to(el, { x: 0, y: 0, duration: 0.8, ease: 'elastic.out(1, 0.35)' });
    });
  });
}

// 音效悬停与点击反馈
document.querySelectorAll('button, .main-nav a').forEach((el) => {
  el.addEventListener('mouseenter', () => sound.hover());
});

// ---------- 主题切换 ----------
document.querySelectorAll('.swatch').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.swatch').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const key = btn.dataset.accent;
    document.body.dataset.theme = key;
    themeBus.set(key);
    sound.click();
    showToast(`全局主题已切换 · ${btn.getAttribute('aria-label')}`);
  });
});

// ---------- 音效开关 ----------
const audioBtn = document.getElementById('audio-toggle');
const audioLabel = document.getElementById('audio-label');
audioBtn?.addEventListener('click', () => {
  const on = sound.toggle();
  audioBtn.setAttribute('aria-pressed', String(on));
  if (audioLabel) audioLabel.textContent = on ? 'SOUND ON' : 'SOUND OFF';
  if (on) sound.click();
});

// ---------- 平滑滚动导航 ----------
function scrollToTarget(sel) {
  const target = document.querySelector(sel);
  if (!target) return;
  // 若移动菜单处于暂停状态，必须先恢复滚动再执行 scrollTo
  lenis.start();
  lenis.scrollTo(target, { offset: sel === '#hero' ? 0 : -20, duration: 1.4, force: true });
}

document.querySelectorAll('[data-scroll]').forEach((el) => {
  el.addEventListener('click', (e) => {
    e.preventDefault();
    scrollToTarget(el.dataset.scroll);
    document.getElementById('mobile-menu')?.classList.remove('open');
  });
});

const menuToggle = document.getElementById('menu-toggle');
const mobileMenu = document.getElementById('mobile-menu');
menuToggle?.addEventListener('click', () => {
  const open = mobileMenu.classList.toggle('open');
  if (open) lenis.stop(); else lenis.start();
  gsap.to(menuToggle.children[0], { rotation: open ? 45 : 0, y: open ? 3.5 : 0, duration: 0.3 });
  gsap.to(menuToggle.children[1], { rotation: open ? -45 : 0, y: open ? -3.5 : 0, duration: 0.3 });
});
mobileMenu?.querySelectorAll('a').forEach((a) => {
  a.addEventListener('click', () => {
    lenis.start();
    gsap.to(menuToggle.children, { rotation: 0, y: 0, duration: 0.3 });
  });
});

// ---------- 顶栏状态 / 滚动进度 / 章节高亮 ----------
const header = document.getElementById('site-header');
const progressFill = document.getElementById('scroll-progress-fill');
const navLinks = Array.from(document.querySelectorAll('.main-nav a'));
const railBtns = Array.from(document.querySelectorAll('.section-rail button'));
const sectionIds = ['#hero', '#physics', '#particles', '#studio', '#art', '#motion'];

function setActiveSection(idx) {
  navLinks.forEach((l) => l.classList.toggle('active', l.dataset.scroll === sectionIds[idx]));
  railBtns.forEach((b, i) => b.classList.toggle('active', i === idx));
}
const spyObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        const idx = sectionIds.indexOf('#' + entry.target.id);
        if (idx >= 0) setActiveSection(idx);
      }
    });
  },
  { rootMargin: '-42% 0px -50% 0px' }
);
sectionIds.forEach((id) => {
  const el = document.querySelector(id);
  if (el) spyObserver.observe(el);
});

window.addEventListener('scroll', () => {
  const y = window.scrollY;
  header.classList.toggle('scrolled', y > 40);
  const max = document.documentElement.scrollHeight - window.innerHeight;
  progressFill.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
}, { passive: true });

// ---------- 时钟 ----------
const clockEl = document.getElementById('clock-value');
const clockFmt = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
setInterval(() => {
  if (clockEl) clockEl.textContent = clockFmt.format(new Date());
}, 1000);

// ---------- GSAP 滚动动画 ----------
function initScrollAnimations() {
  document.querySelectorAll('.section-head').forEach((head) => {
    const children = head.children;
    gsap.from(children, {
      y: 40, opacity: 0, duration: 0.95, stagger: 0.1, ease: 'power3.out',
      scrollTrigger: { trigger: head, start: 'top 86%', once: true },
    });
  });

  document.querySelectorAll('.crosshair-card').forEach((card) => {
    gsap.from(card, {
      y: 56, opacity: 0, duration: 1.05, ease: 'power3.out',
      scrollTrigger: { trigger: card, start: 'top 88%', once: true },
    });
  });

  gsap.from('.bento-card', {
    y: 50, opacity: 0, duration: 0.85, stagger: 0.09, ease: 'power3.out',
    scrollTrigger: { trigger: '.bento-grid', start: 'top 84%', once: true },
  });

  gsap.from('.footer-title', {
    y: 80, opacity: 0, duration: 1.1, ease: 'power3.out',
    scrollTrigger: { trigger: '.site-footer', start: 'top 80%', once: true },
  });
}

// ---------- 预加载器动画 ----------
const preloader = document.getElementById('preloader');
const countEl = document.getElementById('preloader-count');
const barEl = document.getElementById('preloader-bar-fill');
const progress = { v: 0 };

gsap.to(progress, {
  v: 100,
  duration: 1.5,
  ease: 'power2.inOut',
  onUpdate: () => {
    const n = Math.round(progress.v);
    if (countEl) countEl.textContent = String(n).padStart(2, '0');
    if (barEl) barEl.style.width = `${n}%`;
  },
  onComplete: () => {
    const tl = gsap.timeline();
    tl.to('.preloader-inner', { y: -40, opacity: 0, duration: 0.45, ease: 'power2.in' })
      .to(preloader, {
        yPercent: -100, duration: 0.95, ease: 'power4.inOut',
        onComplete: () => {
          preloader.style.display = 'none';
          lenis.start();
          ScrollTrigger.refresh();
          document.body.dataset.ready = 'true';
        },
      })
      .to('.hero-line-inner, .hero-line .accent-dot', { y: 0, duration: 1.15, stagger: 0.09, ease: 'power4.out' }, '-=0.55')
      .to('.reveal-up', { y: 0, opacity: 1, duration: 0.9, stagger: 0.1, ease: 'power3.out' }, '-=0.8');

    initScrollAnimations();
  },
});

// 暴露测试调试句柄
window.__AETHER = { lenis, themeBus, gsap };
