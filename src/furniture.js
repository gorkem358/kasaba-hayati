import * as THREE from 'three';
import { box, cyl, mat } from './builders.js';
import { seeded } from './utils.js';

const DARK_WOOD = 0x5c3d24;
const WHITE = 0xf4f1ea;
const METAL = 0x9aa3ad;
const BLACK = 0x1d1f24;

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amt);
  return c.getHex();
}

function legs(g, w, d, h, material, inset = 0.06, size = 0.07) {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.add(box(size, h, size, material, sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset)));
    }
  }
}

const builders = {
  bed(g, c) {
    g.add(box(1.6, 0.35, 2.2, mat(DARK_WOOD), 0, 0.175, 0));
    g.add(box(1.5, 0.2, 2.05, mat(WHITE), 0, 0.45, 0.05));
    g.add(box(1.54, 0.1, 1.35, mat(c), 0, 0.58, 0.4));
    g.add(box(1.1, 0.14, 0.42, mat(WHITE), 0, 0.62, -0.75));
    g.add(box(1.6, 1.0, 0.12, mat(DARK_WOOD), 0, 0.5, -1.05));
  },
  sofa(g, c) {
    const m = mat(c);
    g.add(box(2.2, 0.36, 0.95, m, 0, 0.3, 0));
    g.add(box(2.2, 0.62, 0.24, m, 0, 0.72, -0.35));
    g.add(box(0.22, 0.56, 0.95, m, -0.99, 0.48, 0));
    g.add(box(0.22, 0.56, 0.95, m, 0.99, 0.48, 0));
    g.add(box(0.86, 0.14, 0.66, mat(shade(c, 0.07)), -0.44, 0.54, 0.1));
    g.add(box(0.86, 0.14, 0.66, mat(shade(c, 0.07)), 0.44, 0.54, 0.1));
    legs(g, 2.1, 0.85, 0.12, mat(DARK_WOOD));
  },
  armchair(g, c) {
    const m = mat(c);
    g.add(box(1, 0.36, 0.95, m, 0, 0.3, 0));
    g.add(box(1, 0.66, 0.22, m, 0, 0.74, -0.36));
    g.add(box(0.18, 0.52, 0.95, m, -0.41, 0.46, 0));
    g.add(box(0.18, 0.52, 0.95, m, 0.41, 0.46, 0));
    g.add(box(0.64, 0.14, 0.66, mat(shade(c, 0.07)), 0, 0.54, 0.1));
    legs(g, 0.9, 0.85, 0.12, mat(DARK_WOOD));
  },
  table(g, c) {
    g.add(box(1.6, 0.08, 0.9, mat(c), 0, 0.76, 0));
    legs(g, 1.6, 0.9, 0.72, mat(shade(c, -0.08)), 0.1);
  },
  chair(g, c) {
    const m = mat(c);
    g.add(box(0.5, 0.06, 0.5, m, 0, 0.46, 0));
    legs(g, 0.5, 0.5, 0.44, m, 0.04, 0.05);
    g.add(box(0.5, 0.5, 0.06, m, 0, 0.74, -0.22));
  },
  coffee(g, c) {
    const m = mat(c);
    g.add(box(1.1, 0.06, 0.6, m, 0, 0.42, 0));
    g.add(box(1.0, 0.04, 0.5, m, 0, 0.12, 0));
    legs(g, 1.1, 0.6, 0.4, m, 0.05, 0.06);
  },
  rug(g, c) {
    const a = box(2.4, 0.02, 1.6, mat(c), 0, 0.011, 0);
    const b = box(2.0, 0.022, 1.2, mat(shade(c, 0.14)), 0, 0.013, 0);
    const d = box(1.3, 0.024, 0.5, mat(c), 0, 0.015, 0);
    for (const m of [a, b, d]) m.castShadow = false;
    g.add(a, b, d);
  },
  tv(g, c) {
    g.add(box(1.8, 0.5, 0.5, mat(c), 0, 0.25, 0));
    g.add(box(0.2, 0.12, 0.12, mat(BLACK), 0, 0.56, -0.08));
    g.add(box(1.4, 0.82, 0.06, mat(BLACK), 0, 1.02, -0.08));
    const screen = new THREE.MeshStandardMaterial({ color: 0x1b2a4a, emissive: 0x3d6bd1, emissiveIntensity: 0.55 });
    g.add(box(1.3, 0.72, 0.01, screen, 0, 1.02, -0.045));
  },
  shelf(g, c) {
    const m = mat(c);
    for (const sx of [-1, 1]) g.add(box(0.06, 1.9, 0.4, m, sx * 0.57, 0.95, 0));
    g.add(box(1.2, 1.9, 0.04, m, 0, 0.95, -0.18));
    const rng = seeded(7);
    const colors = [0xc0392b, 0x2980b9, 0x27ae60, 0xf39c12, 0x8e44ad, 0xecf0f1, 0x34495e];
    for (let i = 0; i < 5; i++) {
      const y = 0.05 + i * 0.45;
      g.add(box(1.14, 0.05, 0.38, m, 0, y, 0));
      if (i === 4) continue;
      let x = -0.5;
      while (x < 0.45) {
        const bw = 0.05 + rng() * 0.07;
        const bh = 0.24 + rng() * 0.12;
        if (rng() > 0.15) g.add(box(bw, bh, 0.28, mat(colors[Math.floor(rng() * colors.length)]), x + bw / 2, y + 0.025 + bh / 2, 0.02));
        x += bw + 0.01;
      }
    }
  },
  fridge(g, c) {
    g.add(box(0.8, 1.8, 0.75, mat(c), 0, 0.9, 0));
    g.add(box(0.78, 0.02, 0.01, mat(METAL), 0, 1.2, 0.38));
    g.add(box(0.04, 0.3, 0.05, mat(METAL), 0.3, 1.45, 0.4));
    g.add(box(0.04, 0.5, 0.05, mat(METAL), 0.3, 0.8, 0.4));
  },
  counter(g, c) {
    g.add(box(1.6, 0.86, 0.7, mat(c), 0, 0.43, 0));
    g.add(box(1.64, 0.06, 0.72, mat(0xd9d9d9), 0, 0.89, 0));
    g.add(box(0.5, 0.02, 0.4, mat(0x6d7681), 0.35, 0.925, 0));
    g.add(cyl(0.03, 0.03, 0.3, 6, mat(METAL), 0.35, 1.07, -0.25));
    g.add(box(0.03, 0.75, 0.01, mat(shade(c, -0.15)), 0, 0.43, 0.355));
    for (const x of [-0.15, 0.15]) g.add(box(0.04, 0.12, 0.04, mat(METAL), x, 0.65, 0.37));
  },
  wardrobe(g, c) {
    g.add(box(1.4, 2, 0.6, mat(c), 0, 1, 0));
    g.add(box(0.02, 1.9, 0.01, mat(shade(c, -0.2)), 0, 1, 0.305));
    for (const x of [-0.08, 0.08]) g.add(box(0.04, 0.22, 0.05, mat(METAL), x, 1.1, 0.32));
  },
  lamp(g, c) {
    g.add(cyl(0.18, 0.2, 0.05, 12, mat(BLACK), 0, 0.025, 0));
    g.add(cyl(0.025, 0.025, 1.5, 6, mat(METAL), 0, 0.78, 0));
    const shadeMat = new THREE.MeshStandardMaterial({ color: c, emissive: 0xffd9a0, emissiveIntensity: 0.8, side: THREE.DoubleSide });
    g.add(cyl(0.12, 0.25, 0.3, 12, shadeMat, 0, 1.55, 0));
    const light = new THREE.PointLight(0xffd9a0, 4, 7, 1.5);
    light.position.y = 1.45;
    g.add(light);
  },
  plant(g, c) {
    g.add(cyl(0.2, 0.15, 0.38, 10, mat(c), 0, 0.19, 0));
    g.add(cyl(0.18, 0.18, 0.02, 10, mat(0x4a3322), 0, 0.37, 0));
    const leaf = mat(0x3f8f3a);
    const a = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 0), leaf);
    a.position.set(0, 0.65, 0);
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), mat(0x57a84a));
    b.position.set(0.1, 0.88, 0.05);
    a.castShadow = b.castShadow = true;
    g.add(a, b);
  },
  aquarium(g, c) {
    g.add(box(1.2, 0.7, 0.5, mat(c), 0, 0.35, 0));
    g.add(box(1.16, 0.05, 0.46, mat(0xe8d6a0), 0, 0.73, 0));
    const glass = new THREE.MeshStandardMaterial({ color: 0x66ccff, transparent: true, opacity: 0.35, roughness: 0.05 });
    const tank = box(1.2, 0.6, 0.5, glass, 0, 1.0, 0);
    tank.castShadow = false;
    g.add(tank);
    g.add(box(1.22, 0.04, 0.52, mat(BLACK), 0, 1.32, 0));
    g.add(box(0.12, 0.07, 0.03, mat(0xff8c2a), -0.25, 1.0, 0));
    g.add(box(0.1, 0.06, 0.03, mat(0xffd23f), 0.2, 1.1, 0.1));
    g.add(box(0.12, 0.07, 0.03, mat(0xe84855), 0.05, 0.9, -0.1));
    g.add(cyl(0.02, 0.02, 0.3, 5, mat(0x3f8f3a), -0.4, 0.9, 0));
    g.add(cyl(0.02, 0.02, 0.22, 5, mat(0x3f8f3a), 0.42, 0.86, 0.05));
  },
};

export function makeFurniture(id, color) {
  const g = new THREE.Group();
  builders[id](g, color);
  g.userData.furnitureId = id;
  return g;
}
