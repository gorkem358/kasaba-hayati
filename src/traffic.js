import * as THREE from 'three';
import { vehicleById } from './shared/catalog.js';
import { makeCar, lightMats } from './vehicles.js';
import { mergeObject } from './perf.js';
import { box, mat, cyl, makeLabel } from './builders.js';
import { RING, BUS_FARE } from './data.js';
import { PLAZA_R, ROUND_R } from './world.js';
import { pick, rand, formatMoney } from './utils.js';
import { sfx } from './audio.js';

const LANE = 2;
const RR = (PLAZA_R + ROUND_R) / 2;
const CENTER_STOP = ROUND_R + 3.8;
const V_MAIN = 11;
const V_RING = 14;
const V_TURN = 5.5;
const V_ROUND = 6.5;
const BUS_V = 9;
const BUS_A = 1.2;
const BUS_DWELL = 8;
const BUS_ROUTE = ['0,0', `${RING},0`, `${RING},${-RING}`, `0,${-RING}`, '0,0', `${-RING},0`, `${-RING},${RING}`, `0,${RING}`];
const CAR_MODELS = ['hatch', 'sedan', 'sedan', 'suv', 'pickup', 'hatch'];
const CAR_COLORS = [0xf5f5f5, 0x1f2937, 0x9ca3af, 0xb91c1c, 0x1d4ed8, 0x065f46, 0xd97706, 0x7c3aed, 0xe5e7eb, 0x0f172a, 0x92400e];

const R = (d) => ({ x: -d.z, z: d.x });

function buildGraph() {
  const nodes = new Map();
  const vals = [-RING, 0, RING];
  for (const x of vals) for (const z of vals) nodes.set(`${x},${z}`, { key: `${x},${z}`, x, z, center: x === 0 && z === 0, nbrs: [] });
  for (const n of nodes.values()) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = `${n.x + dx * RING},${n.z + dz * RING}`;
      if (nodes.has(k)) n.nbrs.push(nodes.get(k));
    }
  }
  return nodes;
}

const stopDist = (n) => (n.center ? CENTER_STOP : 6);
const dirOf = (a, b) => {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l = Math.hypot(dx, dz);
  return { x: dx / l, z: dz / l };
};
const isRing = (a, b) => Math.abs(a.x) === RING && Math.abs(b.x) === RING || Math.abs(a.z) === RING && Math.abs(b.z) === RING;

function bez(p0, c, p2, n, v, out) {
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push({ x: u * u * p0.x + 2 * u * t * c.x + t * t * p2.x, z: u * u * p0.z + 2 * u * t * c.z + t * t * p2.z, v });
  }
}

// Kavşaktan geçiş: d1 yönünde gelip d2 yönünde çıkar (sağdan trafik)
function turnPoints(node, d1, d2) {
  const out = [];
  const r1 = R(d1);
  const r2 = R(d2);
  const S = stopDist(node);
  const P2 = { x: node.x + d2.x * S + r2.x * LANE, z: node.z + d2.z * S + r2.z * LANE };
  if (!node.center) {
    if (d1.x * d2.x + d1.z * d2.z > 0.99) {
      out.push({ ...P2, v: V_MAIN });
      return out;
    }
    const P0 = { x: node.x - d1.x * S + r1.x * LANE, z: node.z - d1.z * S + r1.z * LANE };
    const C = { x: node.x + (r1.x + r2.x) * LANE, z: node.z + (r1.z + r2.z) * LANE };
    bez(P0, C, P2, 8, V_TURN, out);
    return out;
  }
  // Göbek: saat yönünün tersine (yukarıdan bakınca) dönülür, θ azalır
  const P0 = { x: -d1.x * S + r1.x * LANE, z: -d1.z * S + r1.z * LANE };
  const k = Math.sqrt(RR * RR - LANE * LANE);
  const E = { x: -d1.x * k + r1.x * LANE, z: -d1.z * k + r1.z * LANE };
  const X = { x: d2.x * k + r2.x * LANE, z: d2.z * k + r2.z * LANE };
  const tIn = Math.atan2(E.z, E.x);
  const tOut = Math.atan2(X.z, X.x);
  let delta = (((tIn - tOut) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  if (delta < 0.3) delta += Math.PI * 2;
  const off = Math.min(0.45, delta * 0.3);
  const a0 = tIn - off;
  const a1 = tOut + off;
  const E2 = { x: Math.cos(a0) * RR, z: Math.sin(a0) * RR };
  bez(P0, E, E2, 6, V_ROUND, out);
  const span = delta - off * 2;
  const n = Math.max(1, Math.ceil(span / 0.14));
  for (let i = 1; i <= n; i++) {
    const a = a0 - (span * i) / n;
    out.push({ x: Math.cos(a) * RR, z: Math.sin(a) * RR, v: V_ROUND });
  }
  const X2 = { x: Math.cos(a1) * RR, z: Math.sin(a1) * RR };
  bez(X2, X, P2, 6, V_ROUND, out);
  return out;
}

function lanePoints(a, b) {
  const d = dirOf(a, b);
  const r = R(d);
  const Sa = stopDist(a);
  const Sb = stopDist(b);
  const v = isRing(a, b) ? V_RING : V_MAIN;
  return [
    { x: a.x + d.x * Sa + r.x * LANE, z: a.z + d.z * Sa + r.z * LANE, v },
    { x: b.x - d.x * Sb + r.x * LANE, z: b.z - d.z * Sb + r.z * LANE, v },
  ];
}

class Path {
  constructor() {
    this.pts = [];
    this.cum = [];
  }

  get length() {
    return this.cum.length ? this.cum[this.cum.length - 1] : 0;
  }

  push(p) {
    const last = this.pts[this.pts.length - 1];
    if (last && Math.hypot(p.x - last.x, p.z - last.z) < 0.05) return;
    this.cum.push(last ? this.length + Math.hypot(p.x - last.x, p.z - last.z) : 0);
    this.pts.push(p);
  }

  index(s) {
    const c = this.cum;
    let lo = 0;
    let hi = c.length - 1;
    while (lo < hi - 1) {
      const m = (lo + hi) >> 1;
      if (c[m] <= s) lo = m;
      else hi = m;
    }
    return lo;
  }

  at(s, out) {
    const n = this.pts.length;
    if (s <= 0) return out.set(this.pts[0].x, 0, this.pts[0].z);
    if (s >= this.length) return out.set(this.pts[n - 1].x, 0, this.pts[n - 1].z);
    const i = this.index(s);
    const a = this.pts[i];
    const b = this.pts[i + 1];
    const t = (s - this.cum[i]) / (this.cum[i + 1] - this.cum[i] || 1);
    return out.set(a.x + (b.x - a.x) * t, 0, a.z + (b.z - a.z) * t);
  }

  minSpeed(s, ahead) {
    let v = Infinity;
    const i0 = this.index(Math.max(0, s));
    for (let i = i0; i < this.pts.length && this.cum[i] <= s + ahead; i++) v = Math.min(v, this.pts[i].v);
    return v === Infinity ? V_MAIN : v;
  }

  // Baştaki eski noktaları at, mesafeleri kaydır
  trim(s) {
    let k = 0;
    while (k < this.pts.length - 2 && this.cum[k + 1] < s - 12) k++;
    if (k < 8) return 0;
    const shift = this.cum[k];
    this.pts.splice(0, k);
    this.cum.splice(0, k);
    for (let i = 0; i < this.cum.length; i++) this.cum[i] -= shift;
    return shift;
  }
}

// Döngü (otobüs hattı) için konum
function loopAt(path, s, out) {
  const L = path.length;
  return path.at(((s % L) + L) % L, out);
}

function makeBus(color = 0x1d4ed8) {
  const g = new THREE.Group();
  const L = 11;
  const W = 2.5;
  const body = new THREE.MeshPhysicalMaterial({ color, metalness: 0.4, roughness: 0.35, clearcoat: 0.8 });
  const white = mat(0xf8fafc);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b1a26, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.45 });
  const dark = mat(0x1f2328);
  const statics = new THREE.Group();
  statics.add(box(W, 0.9, L, body, 0, 0.95, 0));
  statics.add(box(W, 0.25, L, white, 0, 2.95, 0));
  statics.add(box(W - 0.1, 0.12, L - 0.1, mat(0xd1d5db), 0, 3.12, 0));
  statics.add(box(W - 0.12, 0.08, L - 0.3, mat(0x6b7280), 0, 0.5, 0));
  for (const sx of [-1, 1]) {
    statics.add(box(0.1, 0.14, L, white, (sx * W) / 2, 1.42, 0));
    for (let k = 0; k < 7; k++) statics.add(box(0.1, 1.4, 0.12, body, (sx * W) / 2, 2.15, -L / 2 + 0.6 + k * 1.63));
  }
  statics.add(box(W - 0.2, 1.45, 0.08, body, 0, 2.15, -L / 2 + 0.04));
  statics.add(box(1.6, 0.35, 0.06, mat(0x111111), 0, 2.72, L / 2 + 0.02));
  for (let r = 0; r < 6; r++) for (const sx of [-1, 1]) statics.add(box(0.85, 0.5, 0.5, mat(0x2563eb), sx * 0.7, 0.85, -3.8 + r * 1.35));
  for (const [wx, wz] of [[-1, 3.3], [1, 3.3], [-1, -2.6], [1, -2.6], [-1, -3.8], [1, -3.8]]) {
    const w = cyl(0.5, 0.5, 0.32, 18, mat(0x151515), (wx * (W - 0.3)) / 2, 0.5, wz);
    w.rotation.z = Math.PI / 2;
    statics.add(w);
    const hub = cyl(0.25, 0.25, 0.34, 12, mat(0xbfc5cc), (wx * (W - 0.3)) / 2, 0.5, wz);
    hub.rotation.z = Math.PI / 2;
    statics.add(hub);
  }
  for (const sx of [-1, 1]) {
    statics.add(box(0.4, 0.18, 0.06, lightMats.head, sx * 0.85, 0.85, L / 2 + 0.02));
    statics.add(box(0.3, 0.3, 0.06, lightMats.tail, sx * 0.95, 1.1, -L / 2 - 0.02));
  }
  statics.add(box(W + 0.02, 0.06, L * 0.7, mat(0xfacc15), 0, 1.25, -0.8));
  mergeObject(statics);
  g.add(statics);
  // Camlar: yolcular dışarıdan görünsün diye ayrı ve yarı saydam
  for (const sx of [-1, 1]) {
    const gl = box(0.06, 1.4, L - 0.4, glass, (sx * W) / 2, 2.15, 0);
    gl.castShadow = false;
    g.add(gl);
  }
  const front = box(W - 0.2, 1.5, 0.06, glass, 0, 2.05, L / 2 - 0.02);
  front.castShadow = false;
  g.add(front);
  const sign = makeLabel('HAT 1 · KASABA TURU', { height: 0.38, bg: 'rgba(15,23,42,0.95)', color: '#fde047' });
  sign.position.set(0, 3.5, L / 2 - 0.3);
  g.add(sign);
  g.userData.length = L;
  return g;
}

export class Traffic {
  constructor(game) {
    this.game = game;
    this.nodes = buildGraph();
    this.cars = [];
    this.buses = [];
    this.obstacles = [];
    this.tmp = new THREE.Vector3();
    this.tmp2 = new THREE.Vector3();
    this.honkT = 0;
    this.buildBusLine();
  }

  init(count) {
    const g = this.game;
    const edges = [];
    for (const n of this.nodes.values()) for (const m of n.nbrs) edges.push([n, m]);
    for (let i = 0; i < count; i++) {
      const model = pick(CAR_MODELS);
      const color = pick(CAR_COLORS);
      const mesh = mergeObject(makeCar(model, color));
      g.world.group.add(mesh);
      const car = { id: 10 + i, model, color, mesh, path: new Path(), s: 0, speed: 0, from: null, to: null, blockedBy: null, stuck: 0, ghost: 0, check: Math.random() * 0.1, blockAt: Infinity, half: (mesh.userData.length || 4.5) / 2 };
      car.cols = [0, 1].map(() => ({ position: new THREE.Vector3(), radius: 1.05, active: true, owner: car }));
      g.world.colliders.dynamic.push(...car.cols);
      let tries = 0;
      let a;
      let b;
      do {
        [a, b] = pick(edges);
        tries++;
      } while (tries < 30 && this.cars.some((c) => c.to === b && c.from === a));
      const [p0, p1] = lanePoints(a, b);
      const t = rand(0.05, 0.85);
      car.path.push({ x: p0.x + (p1.x - p0.x) * t, z: p0.z + (p1.z - p0.z) * t, v: p0.v });
      car.path.push(p1);
      car.from = a;
      car.to = b;
      this.extend(car);
      this.extend(car);
      this.cars.push(car);
      this.pose(car, 0);
      g.world.addInteract(
        mesh.position, 3.6,
        () => `Arabayı çal (${vehicleById(model).name})`,
        () => this.steal(car),
        () => !g.vehicles.driving && !g.riding && !g.player.carrying && this.cars.includes(car),
      );
    }
  }

  steal(car) {
    const g = this.game;
    const idx = this.cars.indexOf(car);
    if (idx < 0) return;
    this.cars.splice(idx, 1);
    const dyn = g.world.colliders.dynamic;
    for (const c of car.cols) {
      const k = dyn.indexOf(c);
      if (k >= 0) dyn.splice(k, 1);
    }
    g.world.interactables = g.world.interactables.filter((it) => it.pos !== car.mesh.position);
    const pos = car.mesh.position.clone();
    const ry = car.mesh.rotation.y;
    g.world.group.remove(car.mesh);
    g.vehicles.steal(car.model, car.color, pos, ry);
    g.state.rep = Math.max(-100, (g.state.rep || 0) - 8);
    sfx.horn();
    // Yakında şahit varsa tepki verir ve zabıta ceza kesebilir
    const witness = g.villagers?.list.find((v) => v.mesh.visible && v.mesh.position.distanceTo(pos) < 20);
    if (witness) {
      g.social.say(witness.p, 'Hırsız! Arabayı çaldı!', 'argue', 4500);
      g.social.change(witness.p.id, -15, -10);
      if (Math.random() < 0.5) {
        const fine = Math.min(g.state.money, 150);
        if (fine > 0) {
          g.state.money -= fine;
          g.economy.record(-fine, 'ceza', 'Araba çalma cezası');
          g.ui.setMoney(g.state.money);
          g.ui.toast(`Şahit ihbar etti! Zabıta ${formatMoney(fine)} KD ceza kesti!`, 'error', 5000);
          return;
        }
      }
    }
    g.ui.toast(`${vehicleById(car.model).name} çaldın! İtibarın düştü; dikkatli sür.`, 'warn', 4500);
  }

  extend(car) {
    const cur = car.to;
    const opts = cur.nbrs.filter((n) => n !== car.from);
    const next = opts.length ? pick(opts) : car.from;
    const d1 = dirOf(car.from, cur);
    const d2 = dirOf(cur, next);
    for (const p of turnPoints(cur, d1, d2)) car.path.push(p);
    car.path.push(lanePoints(cur, next)[1]);
    car.from = cur;
    car.to = next;
  }

  buildBusLine() {
    const g = this.game;
    const route = BUS_ROUTE.map((k) => this.nodes.get(k));
    const path = new Path();
    const n = route.length;
    for (let i = 0; i < n; i++) {
      const a = route[i];
      const b = route[(i + 1) % n];
      const c = route[(i + 2) % n];
      const [p0, p1] = lanePoints(a, b);
      if (i === 0) path.push(p0);
      path.push(p1);
      for (const p of turnPoints(b, dirOf(a, b), dirOf(b, c))) path.push(p);
    }
    this.busPath = path;
    const L = path.length;
    const v = new THREE.Vector3();
    this.stops = g.world.busStops.map((st) => {
      let best = 0;
      let bestD = Infinity;
      for (let s = 0; s < L; s += 0.5) {
        path.at(s, v);
        const d = Math.hypot(v.x - st.x, v.z - st.z);
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      return { rec: st, s: best };
    }).sort((a, b) => a.s - b.s);
    // Zaman çizelgesi: durakta bekle, sonra bir sonraki durağa yumuşak hızlanıp yavaşlayarak git
    const legs = [];
    let t = 0;
    this.stops.forEach((st, i) => {
      const next = this.stops[(i + 1) % this.stops.length];
      const D = (((next.s - st.s) % L) + L) % L || L;
      const tAcc = BUS_V / BUS_A;
      const dAcc = (BUS_V * BUS_V) / (2 * BUS_A);
      const T = D >= 2 * dAcc ? 2 * tAcc + (D - 2 * dAcc) / BUS_V : 2 * Math.sqrt(D / BUS_A);
      legs.push({ stop: i, t0: t, dwellEnd: t + BUS_DWELL, end: t + BUS_DWELL + T, D, T, s0: st.s });
      t += BUS_DWELL + T;
    });
    this.legs = legs;
    this.period = t;
    for (let k = 0; k < 2; k++) {
      const mesh = makeBus(k ? 0xb91c1c : 0x1d4ed8);
      g.world.group.add(mesh);
      const bus = {
        id: k,
        mesh,
        offset: (k * this.period) / 2,
        delay: 0,
        rate: 1,
        s: 0,
        dwell: null,
        lastDwell: null,
        passengers: [],
        blockedBy: null,
        half: 5.5,
        ghost: 0,
        speed: 0,
        name: k ? 'Kırmızı otobüs' : 'Mavi otobüs',
      };
      bus.cols = [-4, -1.4, 1.4, 4].map((o) => ({ position: new THREE.Vector3(), radius: 1.3, active: true, owner: bus, o }));
      g.world.colliders.dynamic.push(...bus.cols);
      this.buses.push(bus);
      this.placeBus(bus, 0);
    }
  }

  legDistance(leg, tau) {
    const { D, T } = leg;
    const tAcc = Math.min(BUS_V / BUS_A, T / 2);
    const vMax = BUS_A * tAcc;
    const dAcc = 0.5 * BUS_A * tAcc * tAcc;
    if (tau < tAcc) return 0.5 * BUS_A * tau * tau;
    if (tau < T - tAcc) return dAcc + vMax * (tau - tAcc);
    const r = Math.max(0, T - tau);
    return D - 0.5 * BUS_A * r * r;
  }

  busTime(bus) {
    const P = this.period;
    return ((((Date.now() / 1000 - bus.delay + bus.offset) % P) + P) % P);
  }

  placeBus(bus, dt) {
    const tau = this.busTime(bus);
    const leg = this.legs.find((l) => tau >= l.t0 && tau < l.end) || this.legs[0];
    const prevS = bus.s;
    if (tau < leg.dwellEnd) {
      bus.s = leg.s0;
      bus.dwell = this.stops[leg.stop];
    } else {
      bus.s = leg.s0 + this.legDistance(leg, tau - leg.dwellEnd);
      bus.dwell = null;
    }
    const L = this.busPath.length;
    bus.speed = dt > 0 ? Math.min(20, ((((bus.s - prevS) % L) + L) % L) / dt) : 0;
    const p = loopAt(this.busPath, bus.s, this.tmp);
    const back = loopAt(this.busPath, bus.s - 4, this.tmp2);
    const ry = Math.atan2(p.x - back.x, p.z - back.z);
    const fwd = loopAt(this.busPath, bus.s + 1.5, new THREE.Vector3());
    bus.mesh.position.set((p.x + fwd.x) / 2, 0, (p.z + fwd.z) / 2);
    if (Number.isFinite(ry) && (p.x !== back.x || p.z !== back.z)) bus.mesh.rotation.y = ry;
    const sy = Math.sin(bus.mesh.rotation.y);
    const cy = Math.cos(bus.mesh.rotation.y);
    for (const c of bus.cols) c.position.set(bus.mesh.position.x + sy * c.o, 0, bus.mesh.position.z + cy * c.o);
    bus.next = this.stops[(leg.stop + 1) % this.stops.length];
  }

  // Durağa en yakın otobüsün kalan süresi (sn)
  eta(stop) {
    let best = Infinity;
    const i = this.stops.findIndex((s) => s.rec === stop);
    const leg = this.legs[i];
    for (const bus of this.buses) {
      const tau = this.busTime(bus);
      let w = leg.t0 - tau;
      if (w < -BUS_DWELL) w += this.period;
      best = Math.min(best, Math.max(0, w));
    }
    return Math.round(best);
  }

  busAt(stop) {
    return this.buses.find((b) => b.dwell?.rec === stop);
  }

  stopLabel(stop) {
    const bus = this.busAt(stop);
    if (bus) return `${bus.name}: Bin (${BUS_FARE} KD) · Sonraki durak ${bus.next.rec.name}`;
    const eta = this.eta(stop);
    return `Durak ${stop.name} · Otobüs ~${eta < 60 ? `${eta} sn` : `${Math.ceil(eta / 60)} dk`}`;
  }

  stopAction(stop) {
    const g = this.game;
    const bus = this.busAt(stop);
    if (!bus) {
      g.ui.toast(`Otobüs ${this.eta(stop)} sn sonra gelecek. Durakta bekleyebilirsin.`, 'info');
      return;
    }
    if (g.vehicles.driving || g.player.carrying) {
      g.ui.toast('Kargo kolisiyle otobüse binemezsin.', 'warn');
      return;
    }
    if (!g.spend(BUS_FARE, 'ulasim', 'Otobüs bileti')) return;
    g.fishing.cancel();
    g.riding = { bus, alight: false, boardedAt: stop };
    g.player.mesh.visible = false;
    g.camRig.dist = Math.max(g.camRig.dist, 16);
    sfx.door();
    g.ui.toast(`Otobüse bindin (${BUS_FARE} KD). [E] ile bir sonraki durakta in.`, 'info', 4500);
  }

  alight(stop) {
    const g = this.game;
    const r = g.riding;
    if (!r) return;
    g.riding = null;
    const w = stop.rec.wait;
    g.player.pos.set(w.x, 0, w.z);
    g.player.mesh.rotation.y = Math.atan2(stop.rec.nx, stop.rec.nz);
    g.player.mesh.visible = true;
    g.camRig.snap(g.player.pos);
    g.ui.showBus(null);
    sfx.door();
    g.ui.toast(`${stop.rec.name} durağında indin.`, 'info');
  }

  collectObstacles() {
    const g = this.game;
    const out = this.obstacles;
    out.length = 0;
    for (const c of g.world.colliders.dynamic) if (c.active !== false) out.push(c);
    if (!g.inside && !g.riding) {
      this.playerObs ||= { position: new THREE.Vector3(), radius: 0.45, player: true };
      this.playerObs.position.copy(g.player.pos);
      this.playerObs.radius = g.vehicles.driving ? 2.0 : 0.45;
      out.push(this.playerObs);
    }
    return out;
  }

  // Yol üzerinde ileriye bakıp ilk engelin mesafesini bulur
  scan(ent, path, s, look, loop = false) {
    const obs = this.obstacles;
    const p = this.tmp;
    for (let k = ent.half + 1; k <= look; k += 1.6) {
      if (loop) loopAt(path, s + k, p);
      else path.at(s + k, p);
      for (const o of obs) {
        if (o.owner === ent) continue;
        const dx = o.position.x - p.x;
        const dz = o.position.z - p.z;
        const lim = o.radius + 1.0;
        if (dx * dx + dz * dz > lim * lim) continue;
        const other = o.owner;
        if (other && other.blockedBy === ent && ent.id < other.id) continue;
        if (other && ent.ghost > 0) continue;
        return { dist: k - ent.half, by: other || (o.player ? 'player' : 'ped') };
      }
    }
    return null;
  }

  pose(car, dt) {
    const p = car.path.at(car.s, this.tmp);
    const f = car.path.at(car.s + 1.6, this.tmp2);
    car.mesh.position.set(p.x, 0, p.z);
    if (f.x !== p.x || f.z !== p.z) {
      const ry = Math.atan2(f.x - p.x, f.z - p.z);
      const d = ((((ry - car.mesh.rotation.y + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
      car.mesh.rotation.y += dt > 0 ? d * Math.min(1, dt * 10) : d;
    }
    const sy = Math.sin(car.mesh.rotation.y);
    const cy = Math.cos(car.mesh.rotation.y);
    const o = car.half - 1.05;
    car.cols[0].position.set(p.x + sy * o, 0, p.z + cy * o);
    car.cols[1].position.set(p.x - sy * o, 0, p.z - cy * o);
  }

  update(dt) {
    const g = this.game;
    this.collectObstacles();
    let blockedByPlayer = false;
    for (const car of this.cars) {
      car.check -= dt;
      if (car.ghost > 0) car.ghost -= dt;
      if (car.check <= 0) {
        car.check = 0.1;
        const look = car.half + 4 + car.speed * 1.4;
        const hit = this.scan(car, car.path, car.s, look);
        car.blockAt = hit ? hit.dist : Infinity;
        car.blockedBy = hit && typeof hit.by === 'object' ? hit.by : null;
        car.blockKind = hit ? hit.by : null;
      }
      let vt = car.path.minSpeed(car.s, 8 + car.speed * 1.2);
      if (car.blockAt < Infinity) vt = Math.min(vt, Math.max(0, (car.blockAt - 2.2) * 1.2));
      car.speed += THREE.MathUtils.clamp(vt - car.speed, -9 * dt, 2.6 * dt);
      if (car.speed < 0.05) {
        car.stuck += dt;
        if (car.blockKind === 'player') blockedByPlayer = true;
        if (car.stuck > 7 && car.blockedBy) {
          car.ghost = 2.5;
          car.stuck = 0;
        }
      } else car.stuck = 0;
      car.s += car.speed * dt;
      if (car.path.length - car.s < 60) this.extend(car);
      car.s -= car.path.trim(car.s);
      this.pose(car, dt);
    }
    this.honkT -= dt;
    if (blockedByPlayer && this.honkT <= 0) {
      this.honkT = 5;
      sfx.horn();
    }

    for (const bus of this.buses) {
      const look = 5.5 + 3 + Math.max(2, bus.speed || 0) * 1.2;
      const hit = bus.dwell ? null : this.scan(bus, this.busPath, bus.s, look, true);
      bus.blockedBy = hit && typeof hit.by === 'object' ? hit.by : null;
      const target = hit && hit.dist < 4 ? 0 : hit ? 0.5 : bus.delay > 0.05 ? 1.3 : 1;
      bus.rate += (target - bus.rate) * Math.min(1, dt * 4);
      bus.delay = Math.max(0, bus.delay + (1 - bus.rate) * dt);
      const was = bus.dwell;
      this.placeBus(bus, dt);
      if (bus.dwell && bus.dwell !== was) this.onArrive(bus, bus.dwell);
    }

    const r = g.riding;
    if (r) {
      const bus = r.bus;
      g.player.pos.set(bus.mesh.position.x, 0, bus.mesh.position.z);
      g.player.mesh.position.copy(g.player.pos);
      if (bus.dwell && r.alight && bus.dwell.rec !== r.boardedAt) this.alight(bus.dwell);
      else if (g.riding) {
        const at = bus.dwell ? `Durakta: <b>${bus.dwell.rec.name}</b> · [E] in` : `Sonraki durak: <b>${bus.next.rec.name}</b>${r.alight ? ' · İnecek' : ' · [E] dur iste'}`;
        g.ui.showBus(`<div class="dl-title">🚌 ${bus.name} · Hat 1</div><div>${at}</div><div class="muted small">Yolcu: ${bus.passengers.length + 1}</div>`);
      }
    }
  }

  riderPressE() {
    const g = this.game;
    const r = g.riding;
    if (!r) return;
    if (r.bus.dwell) {
      this.alight(r.bus.dwell);
      return;
    }
    r.alight = !r.alight;
    r.boardedAt = null;
    g.ui.toast(r.alight ? 'Dur düğmesine bastın: bir sonraki durakta ineceksin.' : 'İnme isteği iptal.', 'info', 2200);
    sfx.click();
  }

  onArrive(bus, stop) {
    this.game.villagers?.busArrived(bus, stop.rec);
  }

  minimapMarkers() {
    return { cars: this.cars.map((c) => c.mesh.position), buses: this.buses.map((b) => b.mesh.position) };
  }

  fareInfo() {
    return `${formatMoney(BUS_FARE)} KD`;
  }
}
