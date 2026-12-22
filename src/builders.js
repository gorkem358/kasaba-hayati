import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { plasterTexture, roofTexture, stoneTexture, brickTexture, sidingTexture } from './textures.js';
import { makeNoise2D, seeded } from './utils.js';

const matCache = new Map();

export function mat(color, opts) {
  if (opts) return new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...opts });
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true });
    m.userData.cached = true;
    matCache.set(color, m);
  }
  return m;
}

function texMat(kind, color, opts = {}) {
  const key = `${kind}|${color}|${opts.side || 0}`;
  let m = matCache.get(key);
  if (!m) {
    const map = { plaster: plasterTexture, roof: roofTexture, stone: stoneTexture, brick: brickTexture, siding: sidingTexture }[kind]();
    m = new THREE.MeshStandardMaterial({ color, map, roughness: kind === 'roof' ? 0.7 : 0.92, ...opts });
    m.userData.cached = true;
    matCache.set(key, m);
  }
  return m;
}

// Kutu UV'lerini dünya ölçüsüne çevirir; böylece doku her boyutta aynı yoğunlukta görünür.
function worldUV(geo, w, h, d, unit) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, (uv.getX(k) * dims[f][0]) / unit, (uv.getY(k) * dims[f][1]) / unit);
    }
  }
  return geo;
}

export function box(w, h, d, material, x = 0, y = 0, z = 0, unit = 0) {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (unit) worldUV(geo, w, h, d, unit);
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function cyl(rt, rb, h, seg, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function disposeObject(obj) {
  obj.traverse((o) => {
    if (!o.isMesh && !o.isSprite && !o.isPoints) return;
    o.geometry?.dispose();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || m.userData.cached) continue;
      m.map?.dispose();
      m.dispose();
    }
  });
}

export function makeLabel(text, { fontSize = 56, color = '#ffffff', bg = 'rgba(20,24,38,0.78)', height = 0.9 } = {}) {
  const material = new THREE.SpriteMaterial({ transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 10;
  sprite.userData.setText = (t, c = color, b = bg) => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const font = `700 ${fontSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
    ctx.font = font;
    const w = Math.ceil(ctx.measureText(t).width) + fontSize;
    const h = Math.ceil(fontSize * 1.55);
    canvas.width = w;
    canvas.height = h;
    ctx.font = font;
    ctx.fillStyle = b;
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, h * 0.3);
    ctx.fill();
    ctx.fillStyle = c;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t, w / 2, h / 2 + 2);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    material.map?.dispose();
    material.map = tex;
    material.needsUpdate = true;
    sprite.scale.set((height * w) / h, height, 1);
  };
  sprite.userData.setText(text);
  return sprite;
}

const WHITE = 0xf5f3ee;

function addWindow(g, x, y, z, rotY, windowMat, { shutter = null, big = false } = {}) {
  const win = new THREE.Group();
  const ww = big ? 2.4 : 1.15;
  const wh = big ? 1.8 : 1.3;
  win.add(box(ww + 0.2, wh + 0.2, 0.12, mat(WHITE), 0, 0, 0));
  win.add(box(ww, wh, 0.14, windowMat, 0, 0, 0.01));
  win.add(box(0.06, wh, 0.17, mat(WHITE), 0, 0, 0.01));
  win.add(box(ww, 0.06, 0.17, mat(WHITE), 0, big ? 0 : wh * 0.15, 0.01));
  win.add(box(ww + 0.4, 0.08, 0.28, texMat('stone', 0xd8d2c4), 0, -wh / 2 - 0.12, 0.1));
  if (shutter) {
    for (const s of [-1, 1]) {
      const sh = box(ww * 0.48, wh + 0.1, 0.06, mat(shutter), s * (ww / 2 + ww * 0.27 + 0.1), 0, 0.02);
      win.add(sh);
      for (let k = -2; k <= 2; k++) sh.add(box(ww * 0.44, 0.03, 0.03, mat(shutter), 0, k * wh * 0.17, 0.04));
    }
  }
  win.position.set(x, y, z);
  win.rotation.y = rotY;
  g.add(win);
}

function hipRoofGeometry(W, D, rh) {
  const r = Math.max(0, (W - D) / 2);
  const v = [];
  const uv = [];
  const P = (x, y, z) => {
    v.push(x, y, z);
    uv.push(x / 0.9, (z + y) / 0.9);
  };
  const tri = (a, b, c) => {
    P(...a);
    P(...b);
    P(...c);
  };
  const A = [-W / 2, 0, D / 2];
  const B = [W / 2, 0, D / 2];
  const C = [W / 2, 0, -D / 2];
  const E = [-W / 2, 0, -D / 2];
  const R1 = [-r, rh, 0];
  const R2 = [r, rh, 0];
  tri(A, B, R2);
  tri(A, R2, R1);
  tri(C, E, R1);
  tri(C, R1, R2);
  tri(B, C, R2);
  tri(E, A, R1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

const WALL_KIND = { plaster: 'plaster', brick: 'brick', wood: 'siding', stone: 'stone' };
const WALL_UNIT = { plaster: 3, brick: 2.4, wood: 2.2, stone: 1.6 };

// style: { roofType: gable|hip|flat, floors, wall: plaster|brick|wood|stone, balcony, porch, storefront }
export function makeBuilding({ w, d, h, color, roof, door = 0x6b4226, windowMat, chimney = true, flatRoof = false, style = {} }) {
  const g = new THREE.Group();
  const base = 0.3;
  const roofType = flatRoof ? 'flat' : style.roofType || 'gable';
  const floors = style.floors || Math.max(1, Math.round(h / 3.2));
  const floorH = h / floors;
  const wall = style.wall || 'plaster';
  const wallColor = wall === 'brick' && !style.keepColor ? new THREE.Color(color).lerp(new THREE.Color(0xa0523a), 0.75).getHex() : color;
  g.add(box(w + 0.35, base + 0.05, d + 0.35, texMat('stone', 0xbfb7a8), 0, base / 2, 0, 1.5));
  g.add(box(w, h, d, texMat(WALL_KIND[wall], wallColor), 0, h / 2 + base, 0, WALL_UNIT[wall]));
  const trimHex = style.trim ?? (wall === 'brick' ? 0xe8e2d6 : new THREE.Color(color).offsetHSL(0, -0.05, -0.12).getHex());
  const trim = mat(trimHex);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.22, h, 0.22, trim, (sx * w) / 2, h / 2 + base, (sz * d) / 2));
  g.add(box(w + 0.12, 0.22, d + 0.12, mat(WHITE), 0, h + base - 0.11, 0));
  for (let f = 1; f < floors; f++) g.add(box(w + 0.1, 0.14, d + 0.1, trim, 0, base + f * floorH, 0));

  let top;
  const y0 = h + base;
  if (roofType === 'flat') {
    g.add(box(w + 0.3, 0.35, d + 0.3, mat(0x4b5563), 0, y0 + 0.17, 0));
    for (const s of [-1, 1]) {
      g.add(box(w + 0.3, 0.5, 0.2, mat(0x6b7280), 0, y0 + 0.55, (s * (d + 0.1)) / 2));
      g.add(box(0.2, 0.5, d + 0.3, mat(0x6b7280), (s * (w + 0.1)) / 2, y0 + 0.55, 0));
    }
    g.add(box(1.4, 0.8, 1.0, mat(0x9ca3af), w / 4, y0 + 0.75, -d / 5));
    if (style.tank) g.add(cyl(0.5, 0.5, 1.2, 10, mat(0xd1d5db), -w / 4, y0 + 0.95, d / 6));
    top = y0 + 0.8;
  } else if (roofType === 'hip') {
    const rh = Math.min(w, d) * 0.34;
    const over = 0.55;
    const geo = hipRoofGeometry(w + over * 2, d + over * 2, rh);
    const m = new THREE.Mesh(geo, texMat('roof', roof));
    m.position.y = y0 - 0.05;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    g.add(box(w + over * 2, 0.16, d + over * 2, mat(WHITE), 0, y0 - 0.1, 0));
    if (chimney) g.add(box(0.7, rh + 0.4, 0.7, texMat('stone', 0xa0715a), -w / 4, y0 + rh * 0.55, d / 8, 1));
    top = y0 + rh;
  } else {
    const rh = Math.min(w, d) * (style.steep ? 0.5 : 0.36);
    const half = d / 2;
    const len = Math.hypot(half, rh);
    const over = 0.6;
    const ang = Math.atan2(rh, half);
    const roofMat = texMat('roof', roof);
    for (const s of [-1, 1]) {
      const slab = box(w + 0.9, 0.16, len + over, roofMat, 0, 0, 0, 0.9);
      const dirZ = (s * half) / len;
      const dirY = -rh / len;
      const k = (len + over) / 2;
      slab.position.set(0, y0 + rh + dirY * k + 0.1, dirZ * k);
      slab.rotation.x = s * ang;
      g.add(slab);
    }
    const ridge = cyl(0.13, 0.13, w + 0.95, 8, mat(new THREE.Color(roof).offsetHSL(0, 0, -0.1).getHex()), 0, y0 + rh + 0.12, 0);
    ridge.rotation.z = Math.PI / 2;
    g.add(ridge);
    const tri = new THREE.Shape([new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(0, rh)]);
    const triGeo = new THREE.ShapeGeometry(tri);
    const uv = triGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 3);
    for (const s of [-1, 1]) {
      const gable = new THREE.Mesh(triGeo, texMat(WALL_KIND[wall] === 'brick' ? 'plaster' : WALL_KIND[wall], wallColor, { side: THREE.DoubleSide }));
      gable.rotation.y = (s * Math.PI) / 2;
      gable.position.set((s * w) / 2, y0, 0);
      gable.castShadow = true;
      g.add(gable);
    }
    for (const s of [-1, 1]) {
      const fascia = box(w + 0.9, 0.18, 0.08, mat(WHITE), 0, y0 - 0.02, s * (half + over * Math.cos(ang) - 0.05));
      g.add(fascia);
    }
    if (chimney) {
      g.add(box(0.75, rh + 0.6, 0.75, texMat('stone', 0xa0715a), w / 4, y0 + rh * 0.6 + 0.2, -d / 6, 1));
      g.add(box(0.95, 0.12, 0.95, mat(0x5a4a40), w / 4, y0 + rh * 1.1 + 0.55, -d / 6));
    }
    if (style.dormer && w > 8) {
      const dz = d / 4;
      const dy = y0 + rh * 0.45;
      g.add(box(1.6, 1.3, 1.4, texMat('plaster', color), -w / 4, dy, dz));
      const cap = box(1.9, 0.14, 1.7, roofMat, -w / 4, dy + 0.72, dz);
      g.add(cap);
      addWindow(g, -w / 4, dy, dz + 0.72, 0, windowMat, {});
    }
    top = y0 + rh;
  }

  const fz = d / 2;
  g.add(box(1.7, 2.6, 0.12, mat(WHITE), 0, 1.6, fz + 0.02));
  g.add(box(1.25, 2.3, 0.15, mat(door), 0, 1.45, fz + 0.05));
  for (const py of [0.95, 1.95]) g.add(box(0.9, 0.7, 0.04, mat(new THREE.Color(door).offsetHSL(0, 0, 0.06).getHex()), 0, py, fz + 0.13));
  const knob = cyl(0.05, 0.05, 0.08, 8, mat(0xe8c547, { metalness: 0.8, roughness: 0.3 }), 0.45, 1.35, fz + 0.16);
  knob.rotation.x = Math.PI / 2;
  g.add(knob);
  g.add(box(2.4, 0.15, 1.0, texMat('stone', 0xcfc8ba), 0, 0.08, fz + 0.5));

  if (style.porch) {
    const pw = Math.min(w - 1, 5.5);
    g.add(box(pw, 0.12, 1.9, mat(0xb08a5a), 0, 0.2, fz + 0.95));
    g.add(box(pw + 0.3, 0.14, 2.1, mat(roof), 0, 3.0, fz + 1.0));
    for (const sx of [-1, 1]) g.add(cyl(0.09, 0.09, 2.8, 8, mat(WHITE), (sx * (pw - 0.3)) / 2, 1.6, fz + 1.8));
  } else {
    const canopy = box(2.3, 0.1, 1.0, mat(roof), 0, 3.05, fz + 0.45);
    canopy.rotation.x = 0.18;
    g.add(canopy);
    g.add(box(2.3, 0.12, 0.06, mat(WHITE), 0, 3.0, fz + 0.95));
  }

  const shutter = roofType === 'flat' || wall === 'brick' ? null : new THREE.Color(roof).offsetHSL(0, -0.1, 0.05).getHex();
  const big = roofType === 'flat' || style.storefront;
  const groundY = base + Math.min(floorH, 3.4) * 0.55;
  if (w >= 7) for (const sx of [-1, 1]) addWindow(g, sx * (w / 4 + 0.6), groundY, fz + 0.05, 0, windowMat, { shutter: style.storefront ? null : shutter, big });
  const sideWins = Math.max(1, Math.floor(d / 4.5));
  for (let f = 0; f < floors; f++) {
    const wy = base + f * floorH + floorH * 0.55;
    for (let i = 0; i < sideWins; i++) {
      const z = -d / 2 + ((i + 0.5) * d) / sideWins;
      addWindow(g, w / 2 + 0.05, wy, z, Math.PI / 2, windowMat, { shutter });
      addWindow(g, -w / 2 - 0.05, wy, z, -Math.PI / 2, windowMat, { shutter });
    }
    addWindow(g, -w / 5, wy, -fz - 0.05, Math.PI, windowMat, { shutter });
    addWindow(g, w / 5, wy, -fz - 0.05, Math.PI, windowMat, { shutter });
    if (f > 0) {
      const n = w >= 9 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const x = n === 3 ? (i - 1) * (w / 3.2) : (i ? 1 : -1) * (w / 4 + 0.4);
        addWindow(g, x, wy, fz + 0.05, 0, windowMat, { shutter, big: roofType === 'flat' });
      }
      if (style.balcony) {
        const by = base + f * floorH;
        const bw = Math.min(w - 1.5, 4.5);
        g.add(box(bw, 0.16, 1.3, mat(0xd6d3d1), 0, by + 0.05, fz + 0.65));
        g.add(box(bw, 0.06, 0.06, mat(0x2f2f2f), 0, by + 1.05, fz + 1.27));
        for (let k = 0; k <= 10; k++) g.add(box(0.04, 0.95, 0.04, mat(0x2f2f2f), -bw / 2 + (k * bw) / 10, by + 0.58, fz + 1.27));
      }
    }
  }
  if (floors === 1 && h > 5.8) {
    for (const sx of [-1, 0, 1]) addWindow(g, sx * (w / 3.2), base + h * 0.85, fz + 0.05, 0, windowMat, { big: roofType === 'flat' });
  }

  g.userData.height = top;
  return g;
}

function blob(radius, detail, noise, seed, amp) {
  let geo = new THREE.IcosahedronGeometry(radius, detail);
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  geo = mergeVertices(geo);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = noise(v.x * 1.3 + seed, v.z * 1.3 - seed) + noise(v.y * 1.3 + seed * 2, v.x * 1.3) * 0.7;
    v.multiplyScalar(1 + n * amp);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}

function colorize(geo, fn) {
  const p = geo.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    fn(c, p.getX(i), p.getY(i), p.getZ(i));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

export function makeRockGeometries(count = 4) {
  const noise = makeNoise2D(77);
  const out = [];
  for (let k = 0; k < count; k++) {
    const geo = blob(1, 3, noise, k * 3.7, 0.35);
    geo.scale(1 + k * 0.15, 0.62, 0.9);
    geo.computeVertexNormals();
    colorize(geo, (c, x, y, z) => {
      const n = noise(x * 3 + k, z * 3) * 0.5 + 0.5;
      c.setHSL(0.09, 0.05 + n * 0.04, 0.36 + n * 0.2 + y * 0.12);
    });
    out.push(geo);
  }
  return out;
}

export function makeTreeGeometries() {
  const noise = makeNoise2D(31);
  const rng = seeded(8);

  const trunk = new THREE.CylinderGeometry(0.14, 0.3, 2.2, 7, 3);
  trunk.translate(0, 1.1, 0);
  const branchA = new THREE.CylinderGeometry(0.05, 0.1, 1.2, 5);
  branchA.translate(0, 0.6, 0);
  branchA.rotateZ(0.8);
  branchA.translate(0.1, 1.6, 0);
  const branchB = branchA.clone().rotateY(2.4);
  const trunkGeo = mergeGeometries([trunk, branchA, branchB].map((g) => g.toNonIndexed()));
  colorize(trunkGeo, (c, x, y) => c.setHSL(0.07, 0.35, 0.2 + noise(y * 4, x * 4) * 0.05));

  const parts = [];
  const blobs = [[0, 2.9, 0, 1.35], [0.85, 2.55, 0.3, 0.95], [-0.75, 2.6, -0.35, 1.0], [0.1, 3.55, -0.2, 0.95], [-0.2, 2.5, 0.85, 0.85]];
  blobs.forEach(([x, y, z, r], i) => {
    const b = blob(r, 2, noise, i * 2.1 + rng(), 0.22);
    b.translate(x, y, z);
    parts.push(b.toNonIndexed());
  });
  const crown = mergeGeometries(parts);
  crown.computeVertexNormals();
  colorize(crown, (c, x, y, z) => {
    const n = noise(x * 2.2, z * 2.2 + y) * 0.5 + 0.5;
    c.setHSL(0.25 + n * 0.04, 0.45, 0.17 + (y - 1.6) * 0.07 + n * 0.08);
  });

  const cones = [];
  for (let i = 0; i < 4; i++) {
    const r = 1.55 - i * 0.33;
    const h = 1.9 - i * 0.2;
    let cone = new THREE.ConeGeometry(r, h, 10, 2);
    cone.deleteAttribute('uv');
    cone.deleteAttribute('normal');
    cone = mergeVertices(cone);
    const p = cone.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k);
      const z = p.getZ(k);
      const a = Math.atan2(z, x);
      const s = 1 + noise(a * 2 + i, p.getY(k) * 2) * 0.18 + Math.sin(a * 7 + i) * 0.05;
      p.setXYZ(k, x * s, p.getY(k), z * s);
    }
    cone.translate(0, 1.4 + i * 0.95 + h / 2, 0);
    cones.push(cone.toNonIndexed());
  }
  const pine = mergeGeometries(cones);
  pine.computeVertexNormals();
  colorize(pine, (c, x, y, z) => {
    const n = noise(x * 3 + y, z * 3) * 0.5 + 0.5;
    c.setHSL(0.36 + n * 0.03, 0.4, 0.13 + y * 0.018 + n * 0.05);
  });

  const pineTrunk = new THREE.CylinderGeometry(0.12, 0.25, 2, 6);
  pineTrunk.translate(0, 1, 0);
  colorize(pineTrunk, (c) => c.setHSL(0.06, 0.35, 0.18));

  const bush = blob(0.8, 2, noise, 5.5, 0.25);
  bush.scale(1, 0.7, 1);
  bush.translate(0, 0.35, 0);
  bush.computeVertexNormals();
  colorize(bush, (c, x, y, z) => {
    const n = noise(x * 3, z * 3) * 0.5 + 0.5;
    c.setHSL(0.27 + n * 0.04, 0.45, 0.2 + y * 0.12 + n * 0.06);
  });

  return { trunk: trunkGeo, crown, pine, pineTrunk, bush };
}

export function makeAppleTree() {
  const g = new THREE.Group();
  g.add(cyl(0.22, 0.32, 1.8, 7, mat(0x6b4a2b), 0, 0.9, 0));
  const noise = makeNoise2D(5);
  const crownGeo = blob(1.7, 2, noise, 1.2, 0.18);
  crownGeo.computeVertexNormals();
  colorize(crownGeo, (c, x, y, z) => {
    const n = noise(x * 2, z * 2) * 0.5 + 0.5;
    c.setHSL(0.26, 0.48, 0.24 + y * 0.05 + n * 0.08);
  });
  const crown = new THREE.Mesh(crownGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  crown.position.y = 2.9;
  crown.scale.set(1, 0.85, 1);
  crown.castShadow = true;
  g.add(crown);

  const apples = new THREE.Group();
  const appleGeo = new THREE.SphereGeometry(0.17, 10, 8);
  const appleMat = new THREE.MeshStandardMaterial({ color: 0xc81d25, roughness: 0.4 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + Math.random() * 0.4;
    const y = -0.3 + Math.random() * 0.9;
    const dir = new THREE.Vector3(Math.cos(a), y, Math.sin(a)).normalize();
    const apple = new THREE.Mesh(appleGeo, appleMat);
    apple.position.set(dir.x * 1.55, 2.9 + dir.y * 1.3, dir.z * 1.55);
    apple.castShadow = true;
    apples.add(apple);
  }
  g.add(apples);
  g.userData.apples = apples;
  return g;
}

export function makeMailbox() {
  const g = new THREE.Group();
  g.add(box(0.12, 1.0, 0.12, mat(0x6b4a2b), 0, 0.5, 0));
  g.add(box(0.42, 0.36, 0.6, mat(0xd63a3a), 0, 1.15, 0));
  g.add(box(0.04, 0.3, 0.04, mat(0xe8c547), 0.24, 1.35, -0.1));
  g.add(box(0.04, 0.12, 0.18, mat(0xe8c547), 0.24, 1.45, -0.02));
  return g;
}

export function makeLamp(lampMat) {
  const g = new THREE.Group();
  const dark = mat(0x2d3340, { metalness: 0.6, roughness: 0.4, flatShading: false });
  g.add(cyl(0.16, 0.22, 0.5, 10, dark, 0, 0.25, 0));
  g.add(cyl(0.07, 0.1, 4, 10, dark, 0, 2.2, 0));
  g.add(cyl(0.3, 0.12, 0.35, 10, dark, 0, 4.25, 0));
  g.add(cyl(0.22, 0.2, 0.45, 10, lampMat, 0, 3.95, 0));
  g.add(cyl(0.02, 0.2, 0.25, 10, dark, 0, 4.55, 0));
  return g;
}

export function makeBusShelter(name) {
  const g = new THREE.Group();
  const steel = mat(0x374151);
  const glass = new THREE.MeshStandardMaterial({ color: 0xbfe3ff, transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.1 });
  g.add(box(3.4, 0.12, 1.6, mat(0x1d4ed8), 0, 2.6, 0));
  for (const x of [-1.6, 1.6]) for (const z of [-0.65, 0.65]) g.add(box(0.08, 2.6, 0.08, steel, x, 1.3, z));
  const back = box(3.2, 1.9, 0.04, glass, 0, 1.35, 0.68);
  back.castShadow = false;
  g.add(back);
  for (const x of [-1.62, 1.62]) {
    const side = box(0.04, 1.9, 1.2, glass, x, 1.35, 0.05);
    side.castShadow = false;
    g.add(side);
  }
  g.add(box(2.6, 0.08, 0.42, mat(0x9c6b43), 0, 0.5, 0.42));
  for (const x of [-1.1, 1.1]) g.add(box(0.06, 0.5, 0.06, steel, x, 0.25, 0.42));
  g.add(box(0.9, 1.3, 0.06, mat(0xfafafa, { emissive: 0xffffff, emissiveIntensity: 0.15 }), 1.1, 1.5, 0.64));
  const pole = cyl(0.05, 0.05, 2.8, 8, steel, -2.1, 1.4, -0.4);
  g.add(pole);
  const sign = cyl(0.35, 0.35, 0.06, 20, mat(0x1d4ed8), -2.1, 2.6, -0.4);
  sign.rotation.x = Math.PI / 2;
  g.add(sign);
  g.userData.name = name;
  return g;
}

export function makeBench() {
  const g = new THREE.Group();
  const wood = mat(0x9c6b43);
  const iron = mat(0x2d3340);
  for (let i = 0; i < 3; i++) g.add(box(1.8, 0.06, 0.16, wood, 0, 0.5, -0.18 + i * 0.18));
  for (let i = 0; i < 2; i++) g.add(box(1.8, 0.14, 0.05, wood, 0, 0.72 + i * 0.2, -0.3));
  for (const x of [-0.75, 0.75]) {
    g.add(box(0.07, 0.5, 0.5, iron, x, 0.25, 0));
    g.add(box(0.07, 0.5, 0.07, iron, x, 0.8, -0.3));
  }
  return g;
}

export function makeFountain(waterMat) {
  const g = new THREE.Group();
  const stone = texMat('stone', 0xd8d0c0, { flatShading: false });
  const lathe = (pts, seg = 48) => {
    const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), stone);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  lathe([[0, 0.25], [2.8, 0.25], [2.8, 0.7], [2.85, 0.78], [3.3, 0.8], [3.35, 0.7], [3.1, 0.62], [3.1, 0.05], [3.25, 0.0]], 64);
  lathe([[0, 0.25], [0.8, 0.25], [0.75, 0.45], [0.45, 0.6], [0.32, 0.9], [0.28, 1.5], [0.38, 1.65], [0.3, 1.8], [0, 1.8]]);
  lathe([[0, 1.75], [0.35, 1.75], [0.9, 1.85], [1.35, 2.05], [1.42, 2.2], [1.32, 2.22], [1.2, 2.1], [0.4, 2.0], [0, 2.0]]);
  lathe([[0, 2.0], [0.18, 2.0], [0.12, 2.4], [0.22, 2.55], [0.1, 2.75], [0.05, 2.95], [0, 2.95]], 24);

  const pool = new THREE.Mesh(new THREE.CircleGeometry(2.8, 48), waterMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.62;
  g.add(pool);
  const bowl = new THREE.Mesh(new THREE.CircleGeometry(1.22, 32), waterMat);
  bowl.rotation.x = -Math.PI / 2;
  bowl.position.y = 2.12;
  g.add(bowl);

  const N = 420;
  const pos = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3);
  const life = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const drops = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xd6f0ff, size: 0.09, transparent: true, opacity: 0.8, depthWrite: false }));
  drops.frustumCulled = false;
  g.add(drops);
  const spawn = (i) => {
    const a = Math.random() * Math.PI * 2;
    if (i % 3 === 0) {
      pos.set([Math.cos(a) * 1.3, 2.15, Math.sin(a) * 1.3], i * 3);
      vel.set([Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5], i * 3);
    } else {
      const s = 0.5 + Math.random() * 0.5;
      pos.set([0, 2.95, 0], i * 3);
      vel.set([Math.cos(a) * s, 3.2 + Math.random() * 0.8, Math.sin(a) * s], i * 3);
    }
    life[i] = 0;
  };
  for (let i = 0; i < N; i++) {
    spawn(i);
    life[i] = -Math.random() * 1.5;
  }
  g.userData.update = (dt) => {
    for (let i = 0; i < N; i++) {
      life[i] += dt;
      if (life[i] < 0) continue;
      const k = i * 3;
      vel[k + 1] -= 9.8 * dt;
      pos[k] += vel[k] * dt;
      pos[k + 1] += vel[k + 1] * dt;
      pos[k + 2] += vel[k + 2] * dt;
      const r = Math.hypot(pos[k], pos[k + 2]);
      const floor = r < 1.3 ? 2.12 : 0.62;
      if (pos[k + 1] < floor && vel[k + 1] < 0) spawn(i);
    }
    geo.attributes.position.needsUpdate = true;
  };
  return g;
}

export function makeKiosk(color = 0xd97706) {
  const g = new THREE.Group();
  g.add(box(2.8, 2.4, 2.2, texMat('plaster', 0xf5ead6), 0, 1.2, 0, 3));
  g.add(box(2.3, 0.9, 0.1, mat(0x9fd0f0, { roughness: 0.2 }), 0, 1.6, 1.11));
  g.add(box(2.9, 0.12, 0.6, mat(0x8a6a44), 0, 1.05, 1.35));
  const roof = box(3.4, 0.16, 3.0, mat(color), 0, 2.6, 0.2);
  roof.rotation.x = 0.08;
  g.add(roof);
  for (let i = 0; i < 6; i++) g.add(box(0.56, 0.35, 0.05, mat(i % 2 ? 0xffffff : color), -1.4 + i * 0.56, 2.38, 1.68));
  return g;
}

export function makeSaleSign() {
  const g = new THREE.Group();
  g.add(box(0.12, 1.6, 0.12, mat(0x6b4a2b), 0, 0.8, 0));
  g.add(box(1.3, 0.8, 0.08, mat(0xffffff), 0, 1.45, 0.08));
  g.add(box(1.15, 0.65, 0.09, mat(0xe0533d), 0, 1.45, 0.08));
  return g;
}

export function makeCrate(size = 0.8, color = 0xc49a6c) {
  const g = new THREE.Group();
  g.add(box(size, size, size, mat(color), 0, size / 2, 0));
  g.add(box(size + 0.02, 0.08, size + 0.02, mat(0x8a6a44), 0, size * 0.8, 0));
  g.add(box(size + 0.02, 0.08, size + 0.02, mat(0x8a6a44), 0, size * 0.2, 0));
  return g;
}
