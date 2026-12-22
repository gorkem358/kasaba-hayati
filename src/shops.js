import * as THREE from 'three';
import { Colliders } from './colliders.js';
import { box, mat, cyl, makeLabel } from './builders.js';
import { makeFurniture } from './furniture.js';
import { makeCar } from './vehicles.js';
import { makeHuman, updateHuman } from './characters.js';
import { tileTexture } from './textures.js';
import { mergeObject } from './perf.js';
import {
  SHOPS, ITEMS, SHELF_NAMES, FURNITURE, FISH, itemById, furnitureById, furnitureKey, PACKAGE_KG,
} from './data.js';
import { formatMoney, hexColor, escapeHtml } from './utils.js';
import { openBank } from './phone.js';
import { sfx } from './audio.js';

const SIZES = {
  market: [15, 12], mobilya: [17, 14], galeri: [19, 14], butik: [13, 10], borsa: [14, 11],
  banka: [13, 10], lokanta: [14, 11], balikci: [12, 10], kargo: [13, 10],
};
const FLOORS = {
  market: 0xe8e4da, mobilya: 0xc9a57a, galeri: 0xd9dde2, butik: 0xf3e8ee, borsa: 0xcfd4da,
  banka: 0xe6e0d4, lokanta: 0xd8c4a0, balikci: 0xdbe7ec, kargo: 0xb9b4aa,
};

function floorMat(color, W, D) {
  const t = tileTexture().clone();
  t.needsUpdate = true;
  t.repeat.set(W / 2.4, D / 2.4);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({ map: t, color, roughness: 0.55, metalness: 0.02 });
}

export class Shops {
  constructor(game) {
    this.game = game;
    this.rooms = {};
    this.cur = null;
    this.basket = {};
  }

  get st() {
    return this.game.state;
  }

  get room() {
    return this.cur;
  }

  build(id) {
    const g = this.game;
    const spec = SHOPS.find((s) => s.id === id);
    const [W, D] = SIZES[id];
    const group = new THREE.Group();
    group.visible = false;
    g.scene.add(group);
    const colliders = new Colliders();
    colliders.bounds = { minX: -W / 2 + 0.4, maxX: W / 2 - 0.4, minZ: -D / 2 + 0.4, maxZ: D / 2 - 0.4 };
    const interactables = [];
    const room = { id, spec, W, D, group, colliders, interactables, exitPos: new THREE.Vector3(0, 0, D / 2 - 0.8) };
    const statics = new THREE.Group();
    group.add(statics);

    // Zemin, duvarlar, tavan ışıkları
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat(FLOORS[id], W, D));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    group.add(floor);
    const wallCol = new THREE.Color(spec.color).lerp(new THREE.Color(0xffffff), 0.45).getHex();
    const wall = mat(wallCol);
    const H = 3.6;
    statics.add(box(W + 0.3, H, 0.3, wall, 0, H / 2, -D / 2 - 0.15));
    for (const s of [-1, 1]) statics.add(box(0.3, H, D, wall, (s * (W + 0.3)) / 2, H / 2, 0));
    statics.add(box(W, 0.9, 0.08, mat(new THREE.Color(spec.awning).getHex()), 0, 0.45, -D / 2 + 0.02));
    // Ön cephe: vitrin camları ve kapı
    const glass = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, emissive: 0x9fd8ff, emissiveIntensity: 0.55, roughness: 0.1 });
    for (const s of [-1, 1]) {
      const segW = W / 2 - 1.1;
      statics.add(box(segW, 0.6, 0.3, wall, s * (1.1 + segW / 2), 0.3, D / 2 + 0.15));
      statics.add(box(segW, 2.2, 0.1, glass, s * (1.1 + segW / 2), 1.7, D / 2 + 0.15));
      statics.add(box(segW, H - 2.8, 0.3, wall, s * (1.1 + segW / 2), 2.8 + (H - 2.8) / 2, D / 2 + 0.15));
    }
    statics.add(box(2.2, H - 2.6, 0.3, wall, 0, 2.6 + (H - 2.6) / 2, D / 2 + 0.15));
    const lightPanel = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff7e0, emissiveIntensity: 1.2 });
    for (let x = -W / 2 + 2.5; x <= W / 2 - 2.4; x += 4) for (let z = -D / 2 + 2.5; z <= D / 2 - 2; z += 4) statics.add(box(1.6, 0.05, 0.5, lightPanel, x, H - 0.03, z));
    group.add(new THREE.HemisphereLight(0xfffaf0, 0x8a7f70, 1.25));
    const pl = new THREE.PointLight(0xfff1d6, 18, 22, 1.6);
    pl.position.set(0, H - 0.6, 0);
    group.add(pl);
    const mat2 = box(2, 0.02, 1, mat(0x3f3f46), 0, 0.01, D / 2 - 0.6);
    group.add(mat2);
    const exitLabel = makeLabel('Çıkış', { height: 0.45 });
    exitLabel.position.set(0, 2.5, D / 2 - 0.1);
    group.add(exitLabel);
    const title = makeLabel(spec.name, { height: 0.7, bg: 'rgba(20,24,38,0.85)' });
    title.position.set(0, 3.1, -D / 2 + 0.4);
    group.add(title);
    interactables.push({ pos: room.exitPos, radius: 1.4, label: () => 'Dışarı çık', action: () => g.exitShop() });

    // Tezgah ve esnaf
    const cz = -D / 2 + 2.0;
    const counterW = Math.min(5, W - 4);
    statics.add(box(counterW, 1.0, 0.8, mat(0x6b4226), 0, 0.5, cz));
    statics.add(box(counterW + 0.1, 0.06, 0.9, mat(0xd6d3d1), 0, 1.03, cz));
    statics.add(box(0.45, 0.3, 0.35, mat(0x1f2937), -counterW / 2 + 0.6, 1.2, cz));
    colliders.addBox(0, cz, counterW, 0.8);
    colliders.addBox(0, cz - 1.2, counterW + 2, 0.4);
    const keeperP = g.social.keeperOf(id);
    const keeper = makeHuman(keeperP.kind, { top: spec.keeper, bottom: 0x1f2937, look: keeperP.look, hat: false });
    keeper.position.set(0.4, 0, cz - 0.9);
    keeper.rotation.y = 0;
    group.add(keeper);
    room.keeper = keeper;
    room.keeperP = keeperP;
    const counterFront = (x) => new THREE.Vector3(x, 0, cz + 1.25);
    interactables.push({
      pos: counterFront(1.4), radius: 1.5,
      label: () => `Konuş: ${keeperP.name} · ${g.social.statusLabel(keeperP.id)}`,
      action: () => g.social.openTalk(keeperP.id),
    });
    const counter = (label, action) => interactables.push({ pos: counterFront(-1.4), radius: 1.5, label, action: () => (this.refused() ? null : action()) });

    const add = (o) => {
      statics.add(o);
      return o;
    };
    const solid = (x, z, w, d) => colliders.addBox(x, z, w, d);

    if (id === 'market') {
      const cats = Object.keys(SHELF_NAMES);
      const slots = [
        [-W / 2 + 0.6, -1.2, true], [-W / 2 + 0.6, 2.4, true], [W / 2 - 0.6, -1.2, true], [W / 2 - 0.6, 2.4, true],
        [-3.6, 1.6, false], [3.6, 1.6, false], [0, 1.6, false],
      ];
      cats.forEach((cat, i) => {
        const [x, z, wallSide] = slots[i];
        this.shelf(statics, x, z, wallSide, ITEMS.filter((it) => it.shelf === cat));
        if (wallSide) solid(x, z, 0.9, 3);
        else solid(x, z, 3, 1.1);
        const pos = wallSide ? new THREE.Vector3(x + (x < 0 ? 1.3 : -1.3), 0, z) : new THREE.Vector3(x, 0, z + 1.25);
        interactables.push({ pos, radius: 1.5, label: () => `${SHELF_NAMES[cat]}: Ürünlere bak`, action: () => this.openShelf(cat) });
        const l = makeLabel(SHELF_NAMES[cat], { height: 0.32, fontSize: 40 });
        l.position.set(x, 2.35, z);
        group.add(l);
      });
      counter(() => (this.basketCount() ? `Kasa: Öde (${this.basketCount()} ürün · ${formatMoney(this.basketTotal())} KD)` : 'Kasa: Elma sat'), () => (this.basketCount() ? this.checkout() : g.openMarket()));
      for (let i = 0; i < 3; i++) {
        const cart = new THREE.Group();
        cart.add(box(0.55, 0.4, 0.8, mat(0xb91c1c), 0, 0.7, 0));
        cart.add(box(0.5, 0.04, 0.75, mat(0x9ca3af), 0, 0.25, 0));
        cart.position.set(W / 2 - 1.4, 0, D / 2 - 0.9 - i * 0.35);
        add(cart);
      }
      solid(W / 2 - 1.4, D / 2 - 1.25, 0.7, 1.4);
    } else if (id === 'mobilya') {
      const list = FURNITURE;
      const cols = 5;
      list.forEach((f, i) => {
        const x = -W / 2 + 2 + (i % cols) * ((W - 4) / (cols - 1));
        const z = -D / 2 + 4.6 + Math.floor(i / cols) * 3.1;
        const mesh = makeFurniture(f.id, f.colors[0]);
        mesh.position.set(x, 0, z);
        group.add(mesh);
        if (!f.flat) solid(x, z, Math.min(f.w, 2.4), Math.min(f.d, 1.4));
        const tag = makeLabel(`${f.name} · ${formatMoney(f.price)} KD`, { height: 0.26, fontSize: 40 });
        tag.position.set(x, 2.0, z);
        group.add(tag);
        interactables.push({ pos: new THREE.Vector3(x, 0, z + Math.min(f.d, 1.4) / 2 + 0.8), radius: 1.2, label: () => `${f.name} (${formatMoney(this.furniturePrice(f))} KD): İncele / satın al`, action: () => this.openFurniture(f.id) });
      });
      counter(() => (g.state.wood ? `Kereste sat (${g.state.wood} adet) / Katalog` : 'Katalog: Tüm mobilyalar / Kereste sat'), () => (g.state.wood ? g.openWoodShop() : g.openFurnitureShop()));
      interactables.push({ pos: counterFront(0), radius: 1.5, label: () => 'Mobilya kataloğu', action: () => (this.refused() ? null : g.openFurnitureShop()) });
    } else if (id === 'butik') {
      const racks = [['top', 'Üst giyim', -W / 2 + 1.2], ['bottom', 'Alt giyim', W / 2 - 1.2], ['hat', 'Şapkalar', 0]];
      for (const [kind, name, x] of racks) {
        const z = kind === 'hat' ? 1.2 : 0.5;
        add(box(0.06, 1.8, 0.06, mat(0x9ca3af), x, 0.9, z - 1.4));
        add(box(0.06, 1.8, 0.06, mat(0x9ca3af), x, 0.9, z + 1.4));
        add(box(0.05, 0.05, 2.9, mat(0xd1d5db), x, 1.75, z));
        const colors = [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xec4899, 0x1f2937, 0xf5f5f5];
        for (let k = 0; k < 8; k++) add(box(0.5, kind === 'bottom' ? 0.9 : 0.7, 0.08, mat(colors[k]), x, kind === 'bottom' ? 1.2 : 1.35, z - 1.2 + k * 0.34));
        solid(x, z, 0.8, 3);
        const l = makeLabel(name, { height: 0.32, fontSize: 40 });
        l.position.set(x, 2.3, z);
        group.add(l);
        interactables.push({ pos: new THREE.Vector3(x + (x < -1 ? 1.1 : x > 1 ? -1.1 : 0), 0, z + (x === 0 ? 1.8 : 0)), radius: 1.5, label: () => `${name}: Askılara bak`, action: () => g.clothing.openShop() });
      }
      add(box(1.2, 2.3, 0.08, new THREE.MeshStandardMaterial({ color: 0xe5f3ff, metalness: 0.9, roughness: 0.05 }), W / 2 - 1.4, 1.3, -D / 2 + 0.25));
      const kx = W / 2 - 1.6;
      add(box(0.06, 2.4, 1.6, mat(0x9d174d), kx - 0.9, 1.2, D / 2 - 2.6));
      interactables.push({ pos: new THREE.Vector3(W / 2 - 1.4, 0, -D / 2 + 1.4), radius: 1.3, label: () => 'Ayna / deneme kabini: Kıyafetlerini değiştir', action: () => g.clothing.openWardrobe() });
      counter(() => 'Kasa: Kıyafet al / sat', () => g.clothing.openShop());
    } else if (id === 'balikci') {
      const tz = 0.8;
      add(box(4.2, 0.9, 1.1, mat(0xe5e7eb), 0, 0.45, tz));
      add(box(4.0, 0.1, 0.9, mat(0xdff4ff, { emissive: 0xbfe9ff, emissiveIntensity: 0.3 }), 0, 0.95, tz));
      FISH.forEach((f, i) => {
        const fish = new THREE.Mesh(new THREE.SphereGeometry(0.22 * f.size, 10, 8), mat(f.color));
        fish.scale.set(2.2, 0.5, 0.8);
        fish.position.set(-1.6 + i * 0.64, 1.05, tz + (i % 2 ? 0.15 : -0.15));
        add(fish);
      });
      solid(0, tz, 4.2, 1.1);
      interactables.push({ pos: new THREE.Vector3(0, 0, tz + 1.3), radius: 1.6, label: () => 'Balık tezgahı: Balıklarını sat', action: () => (this.refused() ? null : g.openFishShop()) });
      for (let k = 0; k < 3; k++) add(cyl(0.025, 0.03, 2.6, 6, mat(k === 2 ? 0xd4af37 : k ? 0x1f2937 : 0xa3e635), -W / 2 + 0.35, 1.5, -1 + k * 0.5));
      const rl = makeLabel('Olta Rafı', { height: 0.3, fontSize: 40 });
      rl.position.set(-W / 2 + 0.6, 2.9, -0.5);
      group.add(rl);
      interactables.push({ pos: new THREE.Vector3(-W / 2 + 1.4, 0, -0.5), radius: 1.4, label: () => 'Olta rafı: Olta yükselt', action: () => (this.refused() ? null : g.openFishShop()) });
      counter(() => 'Tezgah: Balık sat / olta', () => g.openFishShop());
    } else if (id === 'lokanta') {
      for (const [x, z] of [[-3.5, 1], [3.5, 1], [-3.5, 3.6], [3.5, 3.6]]) {
        const t = makeFurniture('table', 0x9c6b43);
        t.position.set(x, 0, z);
        group.add(t);
        for (const s of [-1, 1]) {
          const c = makeFurniture('chair', 0x5c3d24);
          c.position.set(x, 0, z + s * 0.85);
          c.rotation.y = s > 0 ? Math.PI : 0;
          group.add(c);
        }
        solid(x, z, 1.7, 1.0);
        interactables.push({ pos: new THREE.Vector3(x + 1.4, 0, z), radius: 1.2, label: () => 'Masaya otur: Sipariş ver', action: () => (this.refused() ? null : g.needs.openFood('lokanta')) });
      }
      counter(() => 'Menü: Yemek sipariş et', () => g.needs.openFood('lokanta'));
    } else if (id === 'kargo') {
      for (let k = 0; k < 6; k++) {
        const x = -W / 2 + 0.8;
        const z = -D / 2 + 3 + k * 1.1;
        for (let h = 0; h < 3; h++) add(box(0.9, 0.6, 0.9, mat(h % 2 ? 0xc49a6c : 0xb08454), x, 0.3 + h * 0.62, z));
      }
      solid(-W / 2 + 0.8, 0, 1, D - 3);
      counter(() => (g.delivery.active ? `Teslimat sürüyor: ${g.delivery.active.dest.owner}` : `Paket al (teslimat işi · ${PACKAGE_KG} kg)`), () => {
        if (g.delivery.active) return g.ui.toast('Önce elindeki paketi teslim et.', 'warn');
        if (!g.economy.canCarry(PACKAGE_KG)) return;
        g.delivery.pickup();
      });
    } else if (id === 'banka') {
      add(box(counterW, 1.3, 0.06, new THREE.MeshStandardMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.35 }), 0, 1.7, cz + 0.3));
      add(box(1.2, 1.8, 0.6, mat(0x334155), W / 2 - 1, 0.9, 1.5));
      add(box(0.8, 0.5, 0.05, mat(0x22d3ee, { emissive: 0x22d3ee, emissiveIntensity: 0.5 }), W / 2 - 1.31, 1.3, 1.5)).rotation.y = -Math.PI / 2;
      solid(W / 2 - 1, 1.5, 0.8, 1.4);
      interactables.push({ pos: new THREE.Vector3(W / 2 - 2.2, 0, 1.5), radius: 1.3, label: () => 'ATM: Para yatır / çek', action: () => openBank(g) });
      counter(() => 'Vezne: Hesap işlemleri', () => openBank(g));
    } else if (id === 'borsa') {
      const cv = document.createElement('canvas');
      cv.width = 1024;
      cv.height = 256;
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      const board = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      board.position.set(0, 2.5, -D / 2 + 0.05);
      group.add(board);
      room.ticker = { cv, tex, t: 0 };
      for (const x of [-W / 2 + 1.5, W / 2 - 1.5]) {
        for (const z of [0.5, 3]) {
          add(box(1.6, 0.75, 0.8, mat(0x374151), x, 0.38, z));
          const scr = box(0.8, 0.5, 0.05, mat(0x10b981, { emissive: 0x10b981, emissiveIntensity: 0.6 }), x, 1.05, z - 0.2);
          add(scr);
          solid(x, z, 1.6, 0.8);
          interactables.push({ pos: new THREE.Vector3(x + (x < 0 ? 1.4 : -1.4), 0, z), radius: 1.2, label: () => 'İşlem terminali: Hisse al-sat', action: () => g.phone.open('borsa') });
        }
      }
      counter(() => 'Borsa danışmanı: Hisse al-sat', () => g.phone.open('borsa'));
    } else if (id === 'galeri') {
      [['sedan', 0x2563eb], ['suv', 0x111827], ['sport', 0xc1121f]].forEach(([model, color], i) => {
        const car = mergeObject(makeCar(model, color));
        const x = -5.5 + i * 5.5;
        car.position.set(x, 0, 1.6);
        car.rotation.y = Math.PI * 0.85;
        group.add(car);
        solid(x, 1.6, 2.6, 4.6);
        const pad = cyl(2.8, 2.8, 0.08, 32, mat(0x9ca3af), x, 0.04, 1.6);
        group.add(pad);
        interactables.push({ pos: new THREE.Vector3(x, 0, 4.6), radius: 1.6, label: () => 'Aracı incele: Satın al / sat', action: () => g.vehicles.openDealer() });
      });
      counter(() => 'Satış masası: Araç al / sat', () => g.vehicles.openDealer());
    }
    mergeObject(statics);
    room.statics = statics;
    this.rooms[id] = room;
    return room;
  }

  shelf(parent, x, z, wallSide, items) {
    const unit = new THREE.Group();
    const wood = mat(0xe5e7eb);
    const L = 3;
    unit.add(box(0.9, 0.08, L, wood, 0, 0.12, 0));
    for (let lv = 0; lv < 4; lv++) unit.add(box(0.85, 0.05, L, mat(0xd1d5db), 0, 0.5 + lv * 0.5, 0));
    unit.add(box(0.06, 2.1, L, mat(0x9ca3af), 0, 1.05, 0));
    for (let lv = 0; lv < 4; lv++) {
      for (let k = 0; k < 8; k++) {
        const it = items[(k + lv) % items.length];
        const h = 0.18 + (it.kg > 0.8 ? 0.14 : 0.04);
        for (const side of [-1, 1]) unit.add(box(0.22, h, 0.26, mat(it.color), side * 0.24, 0.53 + lv * 0.5 + h / 2, -L / 2 + 0.2 + k * 0.37));
      }
    }
    unit.position.set(x, 0, z);
    if (!wallSide) unit.rotation.y = Math.PI / 2;
    parent.add(unit);
  }

  refused() {
    const g = this.game;
    const r = this.cur;
    if (!r || !g.social.refuses(r.id)) return false;
    g.social.say(r.keeperP, 'Seninle iş yapmam! Önce gönlümü al.', 'argue');
    g.ui.toast(`${r.keeperP.name} sana satış yapmayı reddediyor. Konuşup özür dilemeyi dene.`, 'error', 4500);
    return true;
  }

  enter(id) {
    const room = this.rooms[id] || this.build(id);
    room.group.visible = true;
    this.cur = room;
    this.basket = {};
    room.keeperP.mesh = room.keeper;
    room.keeperP.indoor = true;
    return room;
  }

  exit() {
    const r = this.cur;
    if (!r) return;
    if (this.basketCount()) this.game.ui.toast('Sepetteki ödenmemiş ürünler rafa geri kondu.', 'info');
    this.basket = {};
    this.game.ui.showBasket(null);
    r.group.visible = false;
    r.keeperP.mesh = null;
    this.cur = null;
  }

  update(dt) {
    const r = this.cur;
    if (!r) return;
    const g = this.game;
    const k = r.keeper;
    const p = g.player.pos;
    const want = Math.atan2(p.x - k.position.x, p.z - k.position.z);
    k.rotation.y += (Math.atan2(Math.sin(want - k.rotation.y), Math.cos(want - k.rotation.y))) * Math.min(1, dt * 3);
    updateHuman(k, dt);
    if (r.ticker) {
      r.ticker.t -= dt;
      if (r.ticker.t <= 0) {
        r.ticker.t = 1;
        this.drawTicker(r.ticker);
      }
    }
  }

  drawTicker({ cv, tex }) {
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#05070c';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.font = '700 44px monospace';
    ctx.fillStyle = '#fde047';
    ctx.fillText('KASABA BORSASI', 24, 54);
    const cs = this.game.net.market?.companies || [];
    cs.slice(0, 8).forEach((c, i) => {
      const ref = c.history[Math.max(0, c.history.length - 40)] || c.price;
      const ch = ((c.price - ref) / ref) * 100;
      const x = 24 + (i % 4) * 250;
      const y = 120 + Math.floor(i / 4) * 80;
      ctx.fillStyle = '#e5e7eb';
      ctx.font = '700 34px monospace';
      ctx.fillText(c.sym, x, y);
      ctx.fillStyle = ch >= 0 ? '#22c55e' : '#ef4444';
      ctx.font = '600 28px monospace';
      ctx.fillText(`${c.price.toFixed(2)} ${ch >= 0 ? '▲' : '▼'}${Math.abs(ch).toFixed(1)}%`, x, y + 34);
    });
    tex.needsUpdate = true;
  }

  // ---------- Market sepeti ----------
  priceOf(id) {
    return Math.round(this.game.economy.itemPrice(id) * this.game.social.priceMul('market'));
  }

  basketCount() {
    return Object.values(this.basket).reduce((s, n) => s + n, 0);
  }

  basketTotal() {
    return Object.entries(this.basket).reduce((s, [id, n]) => s + this.priceOf(id) * n, 0);
  }

  basketKg() {
    return Object.entries(this.basket).reduce((s, [id, n]) => s + itemById(id).kg * n, 0);
  }

  renderBasket() {
    const n = this.basketCount();
    if (!n) return this.game.ui.showBasket(null);
    const rows = Object.entries(this.basket).map(([id, k]) => `${escapeHtml(itemById(id).name)} x${k}`).join(', ');
    this.game.ui.showBasket(`<div class="dl-title">🛒 Sepet · ${n} ürün</div><div>${rows}</div><div><b>${formatMoney(this.basketTotal())} KD</b> · ${this.basketKg().toFixed(1)} kg · Kasada öde</div>`);
  }

  openShelf(cat) {
    const g = this.game;
    if (this.refused()) return;
    const items = ITEMS.filter((it) => it.shelf === cat);
    const eco = g.economy;
    const html = `
      ${eco.bagHtml()}
      <p class="muted small">Ürünleri sepete at, kasada öde. Çantana sığmayacak kadar alamazsın (sepetteki ürünler de sayılır).</p>
      ${items.map((it) => {
        const price = this.priceOf(it.id);
        const inB = this.basket[it.id] || 0;
        return `<div class="row">
          <span class="fish-dot" style="background:${hexColor(it.color)}"></span>
          <span class="grow">${escapeHtml(it.name)} <span class="muted small">${it.kg} kg${it.hunger ? ` · Tokluk +${it.hunger}` : ''}${it.energy ? ` · Enerji +${it.energy}` : ''}${it.gift ? ' · 🎁 hediyelik' : ''}${it.cook ? ' · pişirilir' : ''}</span></span>
          <span>${formatMoney(price)} KD ${eco.trend(it.price, price)}</span>
          ${inB ? `<button class="btn small" data-rm="${it.id}">−</button><b>${inB}</b>` : ''}
          <button class="btn small primary" data-add="${it.id}">Sepete at</button>
        </div>`;
      }).join('')}
      <p class="muted small">Sepet: ${this.basketCount()} ürün · ${formatMoney(this.basketTotal())} KD · ${this.basketKg().toFixed(1)} kg</p>`;
    g.ui.openModal('shelf', SHELF_NAMES[cat], html, (el) => {
      el.addEventListener('click', (e) => {
        const a = e.target.closest('[data-add]')?.dataset.add;
        const r = e.target.closest('[data-rm]')?.dataset.rm;
        if (a) {
          const it = itemById(a);
          if (!eco.canCarry(this.basketKg() + it.kg)) return;
          this.basket[a] = (this.basket[a] || 0) + 1;
          sfx.pickup();
        } else if (r) {
          this.basket[r]--;
          if (!this.basket[r]) delete this.basket[r];
          sfx.click();
        } else return;
        this.renderBasket();
        this.openShelf(cat);
      });
    }, true);
  }

  checkout() {
    const g = this.game;
    const total = this.basketTotal();
    if (!g.economy.canCarry(this.basketKg())) return;
    if (!g.spend(total, 'market', `Market alışverişi (${this.basketCount()} ürün)`)) return;
    for (const [id, n] of Object.entries(this.basket)) g.economy.addItem(id, n);
    const keeper = this.cur.keeperP;
    g.social.change(keeper.id, Math.min(3, total / 60), 0);
    g.social.say(keeper, 'Güle güle kullanın! Yine bekleriz.', 'wave');
    g.ui.toast(`Ödeme yapıldı: ${formatMoney(total)} KD. Ürünler çantanda (I).`, 'success');
    this.basket = {};
    this.renderBasket();
    g.save();
  }

  // ---------- Mobilya ----------
  furniturePrice(f) {
    return Math.round(f.price * this.game.social.priceMul('mobilya'));
  }

  openFurniture(fid) {
    const g = this.game;
    if (this.refused()) return;
    const f = furnitureById(fid);
    g.furnSel ||= {};
    const color = g.furnSel[f.id] ?? f.colors[0];
    const price = this.furniturePrice(f);
    const html = `
      <div class="furn-detail">
        <img src="${g.thumbs.get(f.id, color)}" alt="">
        <div>
          <p><b>${escapeHtml(f.name)}</b> · ${f.w} × ${f.d} m</p>
          <div class="swatches">${f.colors.map((c) => `<button class="swatch ${c === color ? 'active' : ''}" data-color="${c}" style="background:${hexColor(c)}"></button>`).join('')}</div>
          <p class="muted small">Mobilyalar nakliyeyle evdeki deponuza gelir (çantanı doldurmaz). Evdeyken <kbd>B</kbd> ile yerleştir.</p>
          <button class="btn primary" data-buy ${g.state.money < price ? 'disabled' : ''}>Satın al · ${formatMoney(price)} KD</button>
        </div>
      </div>`;
    g.ui.openModal('furn', f.name, html, (el) => {
      el.addEventListener('click', (e) => {
        const sw = e.target.closest('[data-color]');
        if (sw) {
          g.furnSel[f.id] = Number(sw.dataset.color);
          this.openFurniture(fid);
          return;
        }
        if (!e.target.closest('[data-buy]')) return;
        if (!g.spend(price, 'mobilya', f.name)) return;
        const key = furnitureKey(f.id, g.furnSel[f.id] ?? f.colors[0]);
        g.state.furniture[key] = (g.state.furniture[key] || 0) + 1;
        g.quests.event('furniture');
        g.ui.toast(`${f.name} depona eklendi.`, 'success');
        g.save();
        g.ui.closeModal();
      });
    });
  }
}
