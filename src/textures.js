import * as THREE from 'three';
import { seeded } from './utils.js';

const cache = new Map();

function make(key, size, draw, { srgb = true, repeat = true } = {}) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size, seeded(key.length * 977 + size));
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.set(key, t);
  return t;
}

function speckle(ctx, size, rng, n, alpha, light = true) {
  for (let i = 0; i < n; i++) {
    const v = light ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${rng() * alpha})`;
    const s = 1 + rng() * 2.5;
    ctx.fillRect(rng() * size, rng() * size, s, s);
  }
}

export const plasterTexture = () =>
  make('plaster', 256, (ctx, s, rng) => {
    ctx.fillStyle = '#ececec';
    ctx.fillRect(0, 0, s, s);
    speckle(ctx, s, rng, 2500, 0.08, false);
    speckle(ctx, s, rng, 1500, 0.1, true);
    for (let i = 0; i < 30; i++) {
      ctx.fillStyle = `rgba(0,0,0,${rng() * 0.035})`;
      ctx.beginPath();
      ctx.ellipse(rng() * s, rng() * s, 10 + rng() * 30, 6 + rng() * 20, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });

export const roofTexture = () =>
  make('roof', 256, (ctx, s, rng) => {
    ctx.fillStyle = '#d9d9d9';
    ctx.fillRect(0, 0, s, s);
    const rows = 8;
    const h = s / rows;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? h * 0.5 : 0;
      for (let x = -h; x < s + h; x += h) {
        const g = ctx.createLinearGradient(0, r * h, 0, r * h + h);
        const b = 200 + rng() * 40;
        g.addColorStop(0, `rgb(${b},${b},${b})`);
        g.addColorStop(1, `rgb(${b * 0.62},${b * 0.62},${b * 0.62})`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x + off, r * h);
        ctx.lineTo(x + off + h, r * h);
        ctx.lineTo(x + off + h, r * h + h * 0.75);
        ctx.quadraticCurveTo(x + off + h * 0.5, r * h + h * 1.1, x + off, r * h + h * 0.75);
        ctx.closePath();
        ctx.fill();
      }
    }
    speckle(ctx, s, rng, 800, 0.08, false);
  });

export const asphaltTexture = () =>
  make('asphalt', 256, (ctx, s, rng) => {
    ctx.fillStyle = '#5b5f66';
    ctx.fillRect(0, 0, s, s);
    speckle(ctx, s, rng, 6000, 0.12, false);
    speckle(ctx, s, rng, 3000, 0.1, true);
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = `rgba(20,20,20,${0.15 + rng() * 0.15})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      let x = rng() * s;
      let y = rng() * s;
      ctx.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += (rng() - 0.5) * 30;
        y += (rng() - 0.5) * 30;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });

export const pavingTexture = () =>
  make('paving', 256, (ctx, s, rng) => {
    const n = 8;
    const t = s / n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const b = 190 + rng() * 25;
        ctx.fillStyle = `rgb(${b},${b - 4},${b - 12})`;
        ctx.fillRect(x * t, y * t, t, t);
      }
    }
    ctx.strokeStyle = 'rgba(90,80,70,0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= n; i++) {
      ctx.beginPath();
      ctx.moveTo(i * t, 0);
      ctx.lineTo(i * t, s);
      ctx.moveTo(0, i * t);
      ctx.lineTo(s, i * t);
      ctx.stroke();
    }
    speckle(ctx, s, rng, 1500, 0.08, false);
  });

export const stoneTexture = () =>
  make('stone', 256, (ctx, s, rng) => {
    ctx.fillStyle = '#c9c2b4';
    ctx.fillRect(0, 0, s, s);
    const rows = 6;
    const h = s / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rng() * 40;
      while (x < s) {
        const w = 35 + rng() * 45;
        const b = 175 + rng() * 45;
        ctx.fillStyle = `rgb(${b},${b - 6},${b - 16})`;
        ctx.fillRect(x + 2, r * h + 2, w - 4, h - 4);
        x += w;
      }
    }
    speckle(ctx, s, rng, 3000, 0.1, false);
  });

export const grassTexture = () =>
  make('grass', 512, (ctx, s, rng) => {
    ctx.fillStyle = '#6fae4f';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `hsla(${88 + rng() * 25}, 45%, ${30 + rng() * 18}%, 0.25)`;
      ctx.beginPath();
      ctx.ellipse(rng() * s, rng() * s, 30 + rng() * 80, 20 + rng() * 60, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 9000; i++) {
      ctx.strokeStyle = `hsla(${85 + rng() * 30}, ${40 + rng() * 25}%, ${28 + rng() * 26}%, 0.7)`;
      ctx.lineWidth = 1;
      const x = rng() * s;
      const y = rng() * s;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rng() - 0.5) * 3, y - 2 - rng() * 4);
      ctx.stroke();
    }
  });

export const cloudTexture = (seed) =>
  make(`cloud${seed}`, 256, (ctx, s) => {
    const rng = seeded(seed * 31 + 7);
    for (let i = 0; i < 22; i++) {
      const x = s * (0.2 + rng() * 0.6);
      const y = s * (0.38 + rng() * 0.3);
      const r = s * (0.08 + rng() * 0.16);
      const g = ctx.createRadialGradient(x, y - r * 0.3, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.6, 'rgba(250,250,252,0.6)');
      g.addColorStop(1, 'rgba(235,238,245,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, { repeat: false });

export const brickTexture = () =>
  make('brick', 256, (ctx, s, rng) => {
    ctx.fillStyle = '#9a9a9a';
    ctx.fillRect(0, 0, s, s);
    const rows = 16;
    const h = s / rows;
    const w = h * 2.2;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? w / 2 : 0;
      for (let x = -w; x < s + w; x += w) {
        const b = 200 + rng() * 55;
        ctx.fillStyle = `rgb(${b},${b * (0.92 + rng() * 0.05)},${b * (0.9 + rng() * 0.05)})`;
        ctx.fillRect(x + off + 1.5, r * h + 1.5, w - 3, h - 3);
      }
    }
    speckle(ctx, s, rng, 2500, 0.1, false);
  });

export const sidingTexture = () =>
  make('siding', 256, (ctx, s, rng) => {
    const rows = 12;
    const h = s / rows;
    for (let r = 0; r < rows; r++) {
      const g = ctx.createLinearGradient(0, r * h, 0, r * h + h);
      const b = 225 + rng() * 25;
      g.addColorStop(0, `rgb(${b},${b},${b})`);
      g.addColorStop(0.85, `rgb(${b * 0.9},${b * 0.9},${b * 0.9})`);
      g.addColorStop(1, `rgb(${b * 0.6},${b * 0.6},${b * 0.6})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, r * h, s, h);
    }
    for (let i = 0; i < 40; i++) {
      ctx.strokeStyle = `rgba(0,0,0,${rng() * 0.06})`;
      ctx.beginPath();
      const y = rng() * s;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(s * 0.3, y + rng() * 4, s * 0.6, y - rng() * 4, s, y);
      ctx.stroke();
    }
  });

export const tileTexture = () =>
  make('tile', 256, (ctx, s, rng) => {
    const n = 4;
    const t = s / n;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const b = 228 + rng() * 22;
        ctx.fillStyle = `rgb(${b},${b},${b - 4})`;
        ctx.fillRect(i * t, j * t, t, t);
      }
    }
    ctx.strokeStyle = 'rgba(90,90,90,0.45)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= n; i++) {
      ctx.beginPath();
      ctx.moveTo(i * t, 0);
      ctx.lineTo(i * t, s);
      ctx.moveTo(0, i * t);
      ctx.lineTo(s, i * t);
      ctx.stroke();
    }
    speckle(ctx, s, rng, 900, 0.05, false);
  });
