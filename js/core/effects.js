/**
 * Visual effects: cover particle network, KPI count-up, scroll progress bar.
 */
import { formatNumber } from '../utils/colors.js';

/** Interactive subtle particle constellation on cover canvas. */
export function initParticles(canvas) {
  if (!canvas || !canvas.getContext) return { pause() {}, resume() {}, destroy() {} };
  const ctx = canvas.getContext('2d');
  if (!ctx) return { pause() {}, resume() {}, destroy() {} };

  let raf = null, running = true;
  let w = 0, h = 0;
  const mouse = { x: -9999, y: -9999 };

  const resize = () => {
    w = canvas.width = canvas.offsetWidth || window.innerWidth;
    h = canvas.height = canvas.offsetHeight || window.innerHeight;
  };
  resize();

  const N = 85;
  const pts = Array.from({ length: N }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    vx: (Math.random() - 0.5) * 0.45,
    vy: (Math.random() - 0.5) * 0.45,
    r: 1.2 + Math.random() * 1.8,
    hot: Math.random() < 0.25,
  }));

  const onMove = (e) => { mouse.x = e.clientX; mouse.y = e.clientY; };
  window.addEventListener('resize', resize);
  window.addEventListener('mousemove', onMove);

  function frame() {
    if (!running) return;
    ctx.clearRect(0, 0, w, h);

    for (let i = 0; i < N; i++) {
      const p = pts[i];
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0 || p.x > w) p.vx *= -1;
      if (p.y < 0 || p.y > h) p.vy *= -1;

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.hot ? 'rgba(248, 113, 113, 0.72)' : 'rgba(96, 165, 250, 0.55)';
      ctx.fill();

      for (let j = i + 1; j < N; j++) {
        const q = pts[j];
        const dist = Math.hypot(p.x - q.x, p.y - q.y);
        if (dist < 115) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.strokeStyle = `rgba(96, 165, 250, ${(1 - dist / 115) * 0.16})`;
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }

      const md = Math.hypot(p.x - mouse.x, p.y - mouse.y);
      if (md < 140) {
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(mouse.x, mouse.y);
        ctx.strokeStyle = `rgba(248, 113, 113, ${(1 - md / 140) * 0.28})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  return {
    pause() { running = false; if (raf) cancelAnimationFrame(raf); raf = null; },
    resume() { if (!running) { running = true; raf = requestAnimationFrame(frame); } },
    destroy() {
      this.pause();
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
    },
  };
}

/** Smooth count-up animation for cover KPI numbers. */
export function countUp(el, target, { duration = 900, suffix = '', decimals = 0 } = {}) {
  if (!el) return;
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - (1 - t) ** 3;
    const val = target * eased;
    el.textContent = decimals > 0
      ? `${val.toFixed(decimals)}${suffix}`
      : `${formatNumber(val)}${suffix}`;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Top 2.5px scroll progress bar. */
export function initProgressBar(barEl) {
  if (!barEl) return () => {};
  const update = () => {
    const doc = document.documentElement;
    const max = Math.max(1, doc.scrollHeight - window.innerHeight);
    barEl.style.width = `${Math.min(100, (window.scrollY / max) * 100)}%`;
  };
  window.addEventListener('scroll', update, { passive: true });
  update();
  return () => window.removeEventListener('scroll', update);
}
