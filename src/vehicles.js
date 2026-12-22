import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { VEHICLES, vehicleById } from './shared/catalog.js';
import { CAR_SPAWN } from './data.js';
import { formatMoney, hexColor, lerpAngle, clamp } from './utils.js';
import { sfx, setEngine } from './audio.js';

const SPECS = {
  hatch: { L: 3.9, W: 1.75, r: 0.31, wb: 2.45, belt: 0.95, roof: 1.48, hood: 0.95, cabFront: 1.25, cabRear: 0.25, rearTop: 1.15 },
  sedan: { L: 4.6, W: 1.82, r: 0.33, wb: 2.75, belt: 0.95, roof: 1.42, hood: 1.1, cabFront: 1.45, cabRear: 1.0, rearTop: 0.98 },
  pickup: { L: 5.3, W: 1.95, r: 0.4, wb: 3.2, belt: 1.12, roof: 1.85, hood: 1.15, cabFront: 1.5, cabRear: 2.85, rearTop: 1.12, bed: true },
  suv: { L: 4.75, W: 1.95, r: 0.4, wb: 2.85, belt: 1.12, roof: 1.82, hood: 1.0, cabFront: 1.35, cabRear: 0.3, rearTop: 1.6 },
};

export const lightMats = {
  head: new THREE.MeshStandardMaterial({ color: 0xf5f5f5, emissive: 0xfff3d0, emissiveIntensity: 0.2, roughness: 0.1 }),
  tail: new THREE.MeshStandardMaterial({ color: 0x8b0000, emissive: 0xff1a1a, emissiveIntensity: 0.2, roughness: 0.3 }),
};
const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0d1a24, metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.82 });
const rubber = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 0.9, roughness: 0.25 });
const darkMat = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.6 });
const chrome = new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 1, roughness: 0.15 });
for (const m of [glassMat, rubber, rimMat, darkMat, chrome, lightMats.head, lightMats.tail]) m.userData.cached = true;

export function setCarLights(night) {
  lightMats.head.emissiveIntensity = night ? 2.5 : 0.2;
  lightMats.tail.emissiveIntensity = night ? 1.6 : 0.2;
}

const paint = (color) =>
  new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06 });

let ferrari = null;

export async function loadVehicleModels() {
  try {
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/');
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    const [gltf, ao] = await Promise.all([
      loader.loadAsync('/models/ferrari.glb'),
      new THREE.TextureLoader().loadAsync('/models/ferrari_ao.png'),
    ]);
    ferrari = { scene: gltf.scene.children[0], ao };
  } catch (e) {
    console.warn('Spor araba modeli yüklenemedi, basit model kullanılacak.', e);
  }
}

function makeWheel(r, width) {
  const w = new THREE.Group();
  const spin = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, width, 24), rubber);
  tire.rotation.z = Math.PI / 2;
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, width + 0.02, 16), rimMat);
  rim.rotation.z = Math.PI / 2;
  spin.add(tire, rim);
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, r * 1.1, 0.06), darkMat);
    spoke.rotation.x = (i / 5) * Math.PI;
    spin.add(spoke);
  }
  for (const m of [tire, rim]) m.castShadow = true;
  w.add(spin);
  w.userData.spin = spin;
  return w;
}

function bodyShape(s) {
  const { L, r, wb, belt, hood } = s;
  const R = r + 0.08;
  const sh = new THREE.Shape();
  const y0 = 0.3;
  const rx = -L / 2;
  const fx = L / 2;
  sh.moveTo(rx + 0.12, y0);
  sh.lineTo(-wb / 2 - R, y0);
  sh.absarc(-wb / 2, r, R, Math.PI, 0, true);
  sh.lineTo(wb / 2 - R, y0);
  sh.absarc(wb / 2, r, R, Math.PI, 0, true);
  sh.lineTo(fx - 0.12, y0);
  sh.quadraticCurveTo(fx + 0.02, y0, fx, 0.55);
  sh.quadraticCurveTo(fx, hood * 0.85, fx - 0.25, hood * 0.92);
  sh.lineTo(fx - s.cabFront, belt);
  sh.lineTo(rx + s.cabRear, belt);
  sh.lineTo(rx + 0.1, s.rearTop);
  sh.quadraticCurveTo(rx - 0.02, s.rearTop - 0.1, rx, s.rearTop - 0.35);
  sh.lineTo(rx, 0.5);
  sh.quadraticCurveTo(rx, y0, rx + 0.12, y0);
  return sh;
}

function cabinShape(s) {
  const { L, belt, roof } = s;
  const fx = L / 2 - s.cabFront;
  const rx = s.bed ? L / 2 - s.cabRear : -L / 2 + s.cabRear;
  const sh = new THREE.Shape();
  sh.moveTo(fx + 0.05, belt - 0.02);
  sh.lineTo(fx - (roof - belt) * 1.25, roof);
  sh.lineTo(rx + (s.bed ? 0.1 : (roof - belt) * (s.cabRear < 0.5 ? 0.25 : 1.1)), roof);
  sh.lineTo(rx, belt - 0.02);
  sh.closePath();
  return sh;
}

function extrude(shape, width, material, bevel = 0.06) {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 14 });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  geo.rotateY(-Math.PI / 2);
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function bx(w, h, d, material, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

function makeProcCar(type, color) {
  const s = SPECS[type];
  const g = new THREE.Group();
  const body = paint(color);
  g.add(extrude(bodyShape(s), s.W, body, 0.09));
  const cab = extrude(cabinShape(s), s.W - 0.16, glassMat, 0.05);
  g.add(cab);
  const fx = s.L / 2 - s.cabFront;
  const rx = s.bed ? s.L / 2 - s.cabRear : -s.L / 2 + s.cabRear;
  const roofFront = fx - (s.roof - s.belt) * 1.25;
  const roofRear = rx + (s.bed ? 0.1 : (s.roof - s.belt) * (s.cabRear < 0.5 ? 0.25 : 1.1));
  const roofLen = roofFront - roofRear + 0.1;
  g.add(bx(s.W - 0.14, 0.07, roofLen, body, 0, s.roof + 0.02, (roofFront + roofRear) / 2));
  const mid = (fx + rx) / 2 - 0.1;
  for (const sx of [-1, 1]) {
    g.add(bx(0.06, s.roof - s.belt, 0.14, body, (sx * (s.W - 0.14)) / 2, (s.roof + s.belt) / 2, mid));
    g.add(bx(0.02, 0.5, 0.02, darkMat, (sx * s.W) / 2 + 0.005, s.belt - 0.3, mid));
    g.add(bx(0.03, 0.035, 0.18, chrome, (sx * s.W) / 2 + 0.01, s.belt - 0.12, mid + 0.35));
    g.add(bx(0.18, 0.12, 0.08, body, (sx * (s.W / 2 + 0.08)), s.belt + 0.05, fx - 0.1));
  }
  if (s.bed) {
    g.add(bx(s.W - 0.3, 0.05, s.cabRear - 0.5, darkMat, 0, s.belt + 0.01, -s.L / 2 + (s.cabRear - 0.5) / 2 + 0.25));
    for (const sx of [-1, 1]) g.add(bx(0.05, 0.08, s.cabRear - 0.4, chrome, (sx * (s.W - 0.12)) / 2, s.belt + 0.06, -s.L / 2 + (s.cabRear - 0.4) / 2 + 0.2));
  }
  if (type === 'suv') {
    for (const sx of [-1, 1]) g.add(bx(0.05, 0.05, roofLen * 0.85, chrome, (sx * (s.W - 0.4)) / 2, s.roof + 0.1, (roofFront + roofRear) / 2));
  }

  const fz = s.L / 2;
  g.add(bx(s.W - 0.1, 0.22, 0.12, darkMat, 0, 0.42, fz - 0.02));
  g.add(bx(s.W - 0.1, 0.22, 0.12, darkMat, 0, 0.42, -fz + 0.02));
  g.add(bx(s.W * 0.45, 0.18, 0.06, darkMat, 0, 0.68, fz));
  g.add(bx(0.5, 0.12, 0.03, new THREE.MeshStandardMaterial({ color: 0xf8f8f8 }), 0, 0.42, fz + 0.07));
  g.add(bx(0.5, 0.12, 0.03, new THREE.MeshStandardMaterial({ color: 0xf8f8f8 }), 0, 0.5, -fz - 0.07));
  for (const sx of [-1, 1]) {
    g.add(bx(0.38, 0.13, 0.08, lightMats.head, sx * (s.W / 2 - 0.3), 0.74, fz - 0.03));
    g.add(bx(0.34, 0.14, 0.06, lightMats.tail, sx * (s.W / 2 - 0.25), Math.min(s.rearTop - 0.25, 0.85), -fz + 0.01));
  }

  const wheels = [];
  for (const [wx, wz, front] of [[-1, 1, true], [1, 1, true], [-1, -1, false], [1, -1, false]]) {
    const w = makeWheel(s.r, 0.24);
    w.position.set((wx * (s.W - 0.22)) / 2, s.r, (wz * s.wb) / 2);
    w.userData.front = front;
    g.add(w);
    wheels.push(w);
  }
  g.userData = { wheels, wheelR: s.r, wheelbase: s.wb, bodyMat: body, length: s.L };
  return g;
}

function makeSportCar(color) {
  if (!ferrari) {
    const g = makeProcCar('hatch', color);
    g.scale.set(1.05, 0.8, 1.1);
    return g;
  }
  const model = ferrari.scene.clone(true);
  const body = paint(color);
  body.metalness = 0.9;
  body.roughness = 0.4;
  model.getObjectByName('body').material = body;
  for (const n of ['rim_fl', 'rim_fr', 'rim_rr', 'rim_rl', 'trim']) {
    const o = model.getObjectByName(n);
    if (o) o.material = rimMat;
  }
  const glass = model.getObjectByName('glass');
  if (glass) glass.material = glassMat;
  model.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.655 * 4, 1.3 * 4),
    new THREE.MeshBasicMaterial({ map: ferrari.ao, blending: THREE.MultiplyBlending, toneMapped: false, transparent: true, premultipliedAlpha: true }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = 2;
  model.add(shadow);
  const g = new THREE.Group();
  model.rotation.y = Math.PI;
  g.add(model);
  const wheels = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'].map((n, i) => {
    const w = model.getObjectByName(n);
    w.userData.spin = w;
    w.userData.front = i < 2;
    w.userData.native = true;
    return w;
  });
  g.userData = { wheels, wheelR: 0.33, wheelbase: 2.6, bodyMat: body, length: 4.5 };
  return g;
}

export function makeCar(model, color) {
  const car = model === 'sport' ? makeSportCar(color) : makeProcCar(model, color);
  car.userData.model = model;
  return car;
}

export function animateWheels(car, speed, steer, dt) {
  const { wheels, wheelR } = car.userData;
  for (const w of wheels) {
    if (w.userData.native) w.rotation.x += (speed / wheelR) * dt;
    else w.userData.spin.rotation.x += (speed / wheelR) * dt;
    if (w.userData.front && !w.userData.native) w.rotation.y = steer;
  }
}

export class Vehicles {
  constructor(game) {
    this.game = game;
    this.cars = new Map();
    this.driving = null;
    this.speed = 0;
    this.steer = 0;
    this.front = new THREE.Vector3();
    this.back = new THREE.Vector3();
    this.prev = new THREE.Vector3();
    for (const rec of game.state.cars) this.spawn(rec);
  }

  get st() {
    return this.game.state;
  }

  spawn(rec) {
    const mesh = makeCar(rec.model, rec.color);
    mesh.position.set(rec.x, 0, rec.z);
    mesh.rotation.y = rec.ry;
    this.game.world.group.add(mesh);
    const entry = { rec, mesh, colliders: [], trunk: new THREE.Vector3() };
    this.cars.set(rec.uid, entry);
    this.park(entry);
    this.game.world.addInteract(
      entry.trunk, 1.4,
      () => `${vehicleById(rec.model).name}: Bagajı aç`,
      () => this.game.economy.openStorage('trunk', rec.uid),
      () => !this.driving && this.cars.has(rec.uid) && this.driving !== entry,
    );
    this.game.world.addInteract(
      mesh.position, 3.0,
      () => `${vehicleById(rec.model).name}: Arabaya bin`,
      () => this.enter(entry),
      () => !this.driving && !this.game.player.carrying && this.cars.has(rec.uid),
    );
    return entry;
  }

  park(entry) {
    const { mesh, rec } = entry;
    const dir = new THREE.Vector3(Math.sin(mesh.rotation.y), 0, Math.cos(mesh.rotation.y));
    const half = mesh.userData.length / 2 - 0.9;
    entry.colliders = [-half, 0, half].map((k) => ({ position: mesh.position.clone().addScaledVector(dir, k), radius: 0.95 }));
    this.game.world.colliders.dynamic.push(...entry.colliders);
    entry.trunk.copy(mesh.position).addScaledVector(dir, -(mesh.userData.length / 2 + 0.7));
    rec.x = mesh.position.x;
    rec.z = mesh.position.z;
    rec.ry = mesh.rotation.y;
  }

  unpark(entry) {
    const dyn = this.game.world.colliders.dynamic;
    for (const c of entry.colliders) dyn.splice(dyn.indexOf(c), 1);
    entry.colliders = [];
  }

  remove(uid) {
    const e = this.cars.get(uid);
    if (!e) return;
    if (this.driving === e) this.exit(true);
    this.unpark(e);
    this.game.world.group.remove(e.mesh);
    this.cars.delete(uid);
    const st = this.st;
    st.cars = st.cars.filter((c) => c.uid !== uid);
    this.game.world.interactables = this.game.world.interactables.filter((it) => it.pos !== e.mesh.position && it.pos !== e.trunk);
  }

  add(model, color, at = CAR_SPAWN) {
    const rec = { uid: `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`, model, color, x: at.x, z: at.z, ry: at.ry };
    const free = this.freeSpot(at);
    rec.x = free.x;
    rec.z = free.z;
    this.st.cars.push(rec);
    return this.spawn(rec);
  }

  freeSpot(at) {
    for (let i = 0; i < 10; i++) {
      const x = at.x + (i % 5) * 3.4;
      const z = i < 5 ? at.z : at.z - 5.8;
      const taken = [...this.cars.values()].some((e) => Math.hypot(e.mesh.position.x - x, e.mesh.position.z - z) < 3);
      if (!taken) return { x, z };
    }
    return { x: at.x, z: at.z };
  }

  steal(model, color, pos, ry) {
    if (this.stolen) {
      const old = this.stolen;
      this.unpark(old);
      this.game.world.group.remove(old.mesh);
      this.game.world.interactables = this.game.world.interactables.filter((it) => it.pos !== old.mesh.position);
      this.stolen = null;
    }
    const mesh = makeCar(model, color);
    mesh.position.set(pos.x, 0, pos.z);
    mesh.rotation.y = ry;
    this.game.world.group.add(mesh);
    const entry = { rec: { uid: 'stolen', model, color, x: pos.x, z: pos.z, ry }, mesh, colliders: [], trunk: new THREE.Vector3(), stolen: true };
    this.stolen = entry;
    this.game.world.addInteract(
      mesh.position, 3.0,
      () => `Çalıntı ${vehicleById(model).name}: Bin`,
      () => this.enter(entry),
      () => !this.driving && !this.game.player.carrying && this.stolen === entry,
    );
    this.enter(entry);
  }

  enter(entry) {
    const g = this.game;
    this.unpark(entry);
    this.driving = entry;
    this.speed = 0;
    this.steer = 0;
    g.player.mesh.visible = false;
    g.player.inCar = true;
    g.camRig.yaw = entry.mesh.rotation.y + Math.PI;
    g.camRig.dist = Math.max(g.camRig.dist, 13);
    sfx.door();
    g.ui.toast('Sürüş: W/S gaz-fren, A/D direksiyon, Space el freni, H korna, E in', 'info', 4500);
  }

  exit(silent = false) {
    const g = this.game;
    const e = this.driving;
    if (!e) return;
    const m = e.mesh;
    const left = new THREE.Vector3(Math.cos(m.rotation.y), 0, -Math.sin(m.rotation.y));
    const out = m.position.clone().addScaledVector(left, 1.7);
    this.driving = null;
    this.speed = 0;
    this.park(e);
    g.world.colliders.resolve(out, g.player.radius, out);
    g.player.pos.set(out.x, 0, out.z);
    g.player.mesh.rotation.y = m.rotation.y;
    g.player.mesh.visible = true;
    g.player.inCar = false;
    setEngine(false);
    if (!silent) sfx.door();
    g.save();
  }

  update(dt, input, canDrive) {
    const e = this.driving;
    if (!e) return;
    const g = this.game;
    const m = e.mesh;
    const def = vehicleById(e.rec.model);
    const throttle = canDrive ? (input.key('KeyW') || input.key('ArrowUp') ? 1 : 0) - (input.key('KeyS') || input.key('ArrowDown') ? 1 : 0) : 0;
    const steerIn = canDrive ? (input.key('KeyA') || input.key('ArrowLeft') ? 1 : 0) - (input.key('KeyD') || input.key('ArrowRight') ? 1 : 0) : 0;
    if (canDrive && input.hit('KeyH')) sfx.horn();

    let v = this.speed;
    const revMax = Math.max(10, def.speed * 0.45);
    if (throttle > 0) v = v < 0 ? v + 18 * dt : Math.min(def.speed, v + def.accel * dt * Math.max(0.2, 1 - v / def.speed));
    else if (throttle < 0) v = v > 0 ? v - 18 * dt : Math.max(-revMax, v - def.accel * 0.65 * dt);
    else v -= Math.sign(v) * Math.min(Math.abs(v), (2.5 + Math.abs(v) * 0.25) * dt);
    if (canDrive && input.key('Space')) v -= Math.sign(v) * Math.min(Math.abs(v), 20 * dt);
    this.speed = v;

    const maxSteer = 0.6 / (1 + Math.abs(v) / 14);
    this.steer += (steerIn * maxSteer - this.steer) * Math.min(1, dt * 6);
    m.rotation.y += ((v * Math.tan(this.steer)) / e.mesh.userData.wheelbase) * dt;

    this.prev.copy(m.position);
    const fwd = new THREE.Vector3(Math.sin(m.rotation.y), 0, Math.cos(m.rotation.y));
    m.position.addScaledVector(fwd, v * dt);

    const half = m.userData.length / 2 - 0.9;
    const cols = g.world.colliders;
    let hit = 0;
    const skipPed = (o) => !!o.ped;
    for (const k of [half, -half, 0]) {
      const p = m.position.clone().addScaledVector(fwd, k);
      const before = p.clone();
      cols.resolve(p, 0.95, before, skipPed);
      const dx = p.x - before.x;
      const dz = p.z - before.z;
      if (dx || dz) {
        m.position.x += dx;
        m.position.z += dz;
        hit = Math.max(hit, Math.hypot(dx, dz));
      }
    }
    // Yayalara çarpma
    if (Math.abs(this.speed) > 2.2 && g.villagers) {
      const now = performance.now();
      const sgn = Math.sign(this.speed);
      const rx = -fwd.z;
      const rz = fwd.x;
      for (const ped of g.villagers.list) {
        if (!ped.mesh.visible || ped.state === 'bus' || (ped.hitUntil || 0) > now) continue;
        const pp = ped.mesh.position;
        const dx = pp.x - m.position.x;
        const dz = pp.z - m.position.z;
        const along = dx * fwd.x + dz * fwd.z;
        const side = dx * rx + dz * rz;
        if (Math.abs(along) < half + 1.1 && Math.abs(side) < 1.35) {
          ped.hitUntil = now + 2200;
          const push = Math.min(4.5, 1.4 + Math.abs(this.speed) * 0.18);
          const sidePush = (side >= 0 ? 1 : -1) * 1.4;
          pp.x += fwd.x * sgn * push + rx * sidePush;
          pp.z += fwd.z * sgn * push + rz * sidePush;
          cols.resolve(pp, 0.35, pp);
          ped.p.fleeing = 8;
          g.social.say(ped.p, Math.abs(this.speed) > 8 ? 'Ahh! Ezdin beni!' : 'Hey! Dikkat etsene!', 'hurt', 4000);
          g.social.change(ped.p.id, -18, -12);
          g.social.remember(ped.p.id, 'Arabayla çarptın');
          g.state.rep = Math.max(-100, (g.state.rep || 0) - 6);
          sfx.thud();
          this.speed *= 0.9;
          if (Math.abs(this.speed) > 8 && Math.random() < 0.45) {
            const fine = Math.min(g.state.money, 100);
            if (fine > 0) {
              g.state.money -= fine;
              g.economy.record(-fine, 'ceza', 'Yayaya çarpma cezası');
              g.ui.setMoney(g.state.money);
              g.ui.toast(`Yayaya çarptın! Zabıta ${formatMoney(fine)} ceza kesti!`, 'error', 4000);
              continue;
            }
          }
          g.ui.toast(`${ped.p.name} adlı yayaya çarptın!`, 'warn', 2500);
        }
      }
    }
    if (g.world.waterDepth(m.position.x + fwd.x * half, m.position.z + fwd.z * half) > 0.05) {
      m.position.copy(this.prev);
      hit = 1;
      this.speed = 0;
    }
    if (hit > 0.02) {
      if (Math.abs(this.speed) > 7) {
        sfx.thud();
        g.ui.toast('Çarptın!', 'warn', 1200);
      }
      this.speed *= hit > 0.15 ? -0.2 : 0.85;
    }

    animateWheels(m, this.speed, this.steer, dt);
    g.player.pos.set(m.position.x, 0, m.position.z);
    g.player.mesh.rotation.y = m.rotation.y;
    setEngine(true, clamp(Math.abs(this.speed) / def.speed, 0, 1));

    if (!input.mouse.left && Math.abs(this.speed) > 3) {
      const target = m.rotation.y + (this.speed > 0 ? Math.PI : 0);
      g.camRig.yaw = lerpAngle(g.camRig.yaw, target, 1 - Math.exp(-dt * 2.5));
    }
  }

  kmh() {
    return Math.round(Math.abs(this.speed) * 3.6);
  }

  thumb(model, color) {
    return this.game.thumbs.render(`car|${model}|${color}`, () => makeCar(model, color), [1.4, 0.7, 1.2], 0.95);
  }

  openDealer() {
    const g = this.game;
    const st = this.st;
    this.sel ||= {};
    const cards = VEHICLES.map((v) => {
      const color = this.sel[v.id] ?? v.colors[0];
      return `<div class="card car-card" data-id="${v.id}">
        <img src="${this.thumb(v.id, color)}" alt="">
        <div class="card-name">${v.name}</div>
        <div class="muted small">Azami ${Math.round(v.speed * 3.6)} km/s · İvme ${v.accel}</div>
        <div class="swatches">${v.colors.map((c) => `<button class="swatch ${c === color ? 'active' : ''}" data-color="${c}" style="background:${hexColor(c)}"></button>`).join('')}</div>
        <button class="btn primary small" data-buy="${v.id}" ${st.money < v.price ? 'disabled' : ''}>${formatMoney(v.price)} KD</button>
      </div>`;
    }).join('');
    const mine = st.cars.map((c) => {
      const v = vehicleById(c.model);
      const resale = Math.round(v.price * 0.55);
      return `<div class="row"><img class="row-thumb" src="${this.thumb(c.model, c.color)}" alt="">
        <span class="grow">${v.name}</span>
        <button class="btn small" data-tow="${c.uid}">Galeriye getir</button>
        <button class="btn small danger" data-sell="${c.uid}">Galeriye sat (${formatMoney(resale)} KD)</button></div>`;
    }).join('');
    const html = `
      <p class="muted">Galerici Ferhat: "Sıfır araçlar burada; ikinci el için telefondaki <b>2. El Pazar</b>'a bak!"</p>
      <div class="grid">${cards}</div>
      <h3>Araçların</h3>
      ${mine || '<p class="muted">Henüz aracın yok.</p>'}`;
    g.ui.openModal('galeri', 'Oto Galeri', html, (el) => {
      el.addEventListener('click', (ev) => {
        const sw = ev.target.closest('[data-color]');
        if (sw) {
          const card = sw.closest('.card');
          this.sel[card.dataset.id] = Number(sw.dataset.color);
          this.openDealer();
          return;
        }
        const buy = ev.target.closest('[data-buy]')?.dataset.buy;
        const sell = ev.target.closest('[data-sell]')?.dataset.sell;
        const tow = ev.target.closest('[data-tow]')?.dataset.tow;
        if (buy) {
          const v = vehicleById(buy);
          if (!g.spend(v.price, 'arac', `${v.name} alındı`)) return;
          this.add(v.id, this.sel[v.id] ?? v.colors[0]);
          g.ui.toast(`${v.name} senin! Galerinin önüne park edildi.`, 'success', 5000);
          sfx.success();
        } else if (sell) {
          const rec = st.cars.find((c) => c.uid === sell);
          if (!rec || !confirm(`${vehicleById(rec.model).name} galeriye satılsın mı?`)) return;
          const price = Math.round(vehicleById(rec.model).price * 0.55);
          this.remove(sell);
          g.addMoney(price, { cat: 'satis', note: 'Araç satışı' });
          g.ui.toast(`Aracını ${formatMoney(price)} KD'ye sattın.`, 'success');
        } else if (tow) {
          this.tow(tow, CAR_SPAWN);
          g.ui.toast('Araç galerinin önüne getirildi.', 'info');
        } else return;
        g.save();
        this.openDealer();
      });
    }, true);
  }

  tow(uid, at) {
    const e = this.cars.get(uid);
    if (!e || this.driving === e) return;
    this.unpark(e);
    const spot = at === CAR_SPAWN ? this.freeSpot(at) : at;
    e.mesh.position.set(spot.x, 0, spot.z);
    e.mesh.rotation.y = at.ry ?? 0;
    this.park(e);
  }
}
