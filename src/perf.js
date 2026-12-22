import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CELL = 60;

function isDynamic(o, root) {
  for (let p = o; p && p !== root; p = p.parent) if (p.userData.dynamic) return true;
  return false;
}

// Sabit dünya parçalarını malzeme + hücre bazında tek mesh'e birleştirir (çizim çağrısı sayısını ciddi azaltır).
export function mergeStatic(root, { cell = CELL } = {}) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map();
  const victims = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || Array.isArray(o.material)) return;
    if (!o.visible || isDynamic(o, root) || o.material.transparent || o.userData.keep) return;
    const geo = o.geometry;
    if (!geo.attributes.position || geo.morphAttributes.position) return;
    for (let p = o.parent; p && p !== root; p = p.parent) if (!p.visible) return;
    const attrs = Object.keys(geo.attributes).sort().join(',');
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const c = new THREE.Vector3().setFromMatrixPosition(m);
    const key = `${o.material.uuid}|${attrs}|${geo.index ? 1 : 0}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${Math.floor(c.x / cell)},${Math.floor(c.z / cell)}`;
    let gr = groups.get(key);
    if (!gr) groups.set(key, (gr = { material: o.material, cast: o.castShadow, recv: o.receiveShadow, items: [] }));
    gr.items.push({ o, m });
  });
  let merged = 0;
  let removed = 0;
  for (const gr of groups.values()) {
    if (gr.items.length < 2) continue;
    const geos = gr.items.map(({ o, m }) => {
      const g = o.geometry.clone();
      g.applyMatrix4(m);
      if (m.determinant() < 0 && g.index) {
        const idx = g.index.array;
        for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
      }
      return g;
    });
    const geo = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!geo) continue;
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, gr.material);
    mesh.castShadow = gr.cast;
    mesh.receiveShadow = gr.recv;
    mesh.matrixAutoUpdate = false;
    mesh.userData.merged = true;
    root.add(mesh);
    merged++;
    for (const { o } of gr.items) victims.push(o);
    removed += gr.items.length;
  }
  for (const o of victims) o.removeFromParent();
  // Boş kalan grupları temizle
  const empty = [];
  root.traverse((o) => {
    if (o !== root && o.isGroup && !o.children.length && !o.userData.dynamic) empty.push(o);
  });
  for (const o of empty) o.removeFromParent();
  return { merged, removed };
}

// Tek bir nesneyi (araç vb.) malzeme bazında birleştirir; tekerlek gibi hareketli parçaları korur.
export function mergeObject(obj, keep = () => false) {
  obj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  const groups = new Map();
  const victims = [];
  obj.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material) || keep(o)) return;
    for (let p = o.parent; p && p !== obj; p = p.parent) if (keep(p)) return;
    const attrs = Object.keys(o.geometry.attributes).sort().join(',');
    const key = `${o.material.uuid}|${attrs}|${o.geometry.index ? 1 : 0}`;
    let gr = groups.get(key);
    if (!gr) groups.set(key, (gr = { material: o.material, cast: false, items: [] }));
    gr.cast ||= o.castShadow;
    gr.items.push({ o, m: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld) });
  });
  for (const gr of groups.values()) {
    if (gr.items.length < 2) continue;
    const geos = gr.items.map(({ o, m }) => o.geometry.clone().applyMatrix4(m));
    const geo = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, gr.material);
    mesh.castShadow = gr.cast;
    obj.add(mesh);
    for (const { o } of gr.items) victims.push(o);
  }
  for (const o of victims) o.removeFromParent();
  return obj;
}

const QKEY = 'kasaba-hayati-quality';
export const QUALITY = {
  low: { name: 'Düşük', ratio: 0.85, shadows: false, shadowMap: 512, antialias: false, humanFar: 55, drawFar: 420 },
  mid: { name: 'Orta', ratio: 1, shadows: true, shadowMap: 1024, antialias: true, humanFar: 80, drawFar: 700 },
  high: { name: 'Yüksek', ratio: 1.5, shadows: true, shadowMap: 2048, antialias: true, humanFar: 120, drawFar: 1600 },
};

export function loadQuality() {
  try {
    const q = localStorage.getItem(QKEY);
    if (QUALITY[q]) return q;
  } catch {
    /* yok */
  }
  const weak = (navigator.hardwareConcurrency || 4) <= 4 || /Mobi|Android/i.test(navigator.userAgent);
  return weak ? 'low' : 'mid';
}

export function saveQuality(q) {
  try {
    localStorage.setItem(QKEY, q);
  } catch {
    /* yok */
  }
}

export function applyQuality(game, q) {
  const Q = QUALITY[q];
  game.quality = q;
  game.Q = Q;
  const r = game.renderer;
  r.setPixelRatio(Math.min(devicePixelRatio, Q.ratio));
  r.setSize(innerWidth, innerHeight);
  r.shadowMap.enabled = Q.shadows;
  r.shadowMap.type = q === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  const sun = game.daynight?.sun;
  if (sun) {
    sun.castShadow = Q.shadows;
    if (sun.shadow.mapSize.x !== Q.shadowMap) {
      sun.shadow.mapSize.set(Q.shadowMap, Q.shadowMap);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  }
  game.camera.far = Q.drawFar;
  game.camera.updateProjectionMatrix();
  r.shadowMap.needsUpdate = true;
  game.scene.traverse((o) => {
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) m.needsUpdate = true;
    }
  });
}

export class FpsMeter {
  constructor(el) {
    this.el = el;
    this.on = false;
    this.frames = 0;
    this.acc = 0;
    try {
      this.on = localStorage.getItem('kasaba-hayati-fps') === '1';
    } catch {
      /* yok */
    }
    this.el.classList.toggle('hidden', !this.on);
  }

  toggle() {
    this.on = !this.on;
    this.el.classList.toggle('hidden', !this.on);
    try {
      localStorage.setItem('kasaba-hayati-fps', this.on ? '1' : '0');
    } catch {
      /* yok */
    }
  }

  tick(rawDt) {
    this.frames++;
    this.acc += rawDt;
    if (this.acc >= 0.5) {
      const fps = Math.round(this.frames / this.acc);
      this.frames = 0;
      this.acc = 0;
      if (this.on) {
        this.el.textContent = `FPS : ${fps}`;
        this.el.className = fps >= 50 ? 'good' : fps >= 28 ? 'ok' : 'bad';
      }
    }
  }
}
