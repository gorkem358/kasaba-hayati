import * as THREE from 'three';
import { Colliders } from './colliders.js';
import { box, mat, disposeObject, makeLabel } from './builders.js';
import { makeFurniture } from './furniture.js';
import { makeHuman, updateHuman } from './characters.js';
import { parseKey, footprint } from './data.js';

function plankTexture(hex) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const base = new THREE.Color(hex);
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    let x = -(row % 3) * 48;
    while (x < 256) {
      const len = 90 + Math.floor(Math.random() * 70);
      const col = base.clone().offsetHSL(0, 0, (Math.random() - 0.5) * 0.07);
      ctx.fillStyle = `#${col.getHexString()}`;
      ctx.fillRect(x, y, len, 32);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(x, y, 2, 32);
      x += len;
    }
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(0, y, 256, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Interior {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.visible = false;
    game.scene.add(this.group);
    this.room = new THREE.Group();
    this.furn = new THREE.Group();
    this.group.add(this.room, this.furn);
    this.group.add(new THREE.HemisphereLight(0xfff4e0, 0x8a6f5a, 1.1));
    this.colliders = new Colliders();
    this.interactables = [];
    this.items = [];
    this.house = null;
  }

  get size() {
    return this.house.interior;
  }

  get exitPos() {
    return new THREE.Vector3(0, 0, this.size[1] / 2 - 0.7);
  }

  list() {
    const st = this.game.state;
    st.houseFurniture[this.house.id] ||= [];
    return st.houseFurniture[this.house.id];
  }

  enter(house) {
    this.house = house;
    this.buildRoom();
    this.spawnGuest();
    this.rebuildFurniture();
    this.group.visible = true;
  }

  exit() {
    this.group.visible = false;
    this.house = null;
    this.removeGuest();
  }

  // Sevgili davet edildiyse evde bekler
  spawnGuest() {
    const g = this.game;
    const id = g.state.guest;
    if (!id || g.state.partner !== id) return;
    const p = g.social.person(id);
    const mesh = makeHuman(p.kind, { top: p.top, bottom: p.bottom, hat: false, look: p.look });
    const [, D] = this.size;
    mesh.position.set(1.2, 0, D / 2 - 3);
    mesh.rotation.y = Math.PI;
    this.group.add(mesh);
    p.outMesh = p.mesh;
    p.mesh = mesh;
    p.indoor = true;
    p.away = true;
    this.guest = { p, mesh, col: { position: mesh.position, radius: 0.35, active: true } };
    g.social.say(p, `Hoş geldin aşkım! 💕`, 'wave');
  }

  removeGuest() {
    const gst = this.guest;
    if (!gst) return;
    this.group.remove(gst.mesh);
    gst.p.mesh = gst.p.outMesh || null;
    gst.p.indoor = false;
    gst.p.away = false;
    this.guest = null;
    const g = this.game;
    if (g.state.guest === gst.p.id) {
      g.state.guest = null;
      g.ui.toast(`${gst.p.name} evine döndü.`, 'info');
    }
  }

  update(dt) {
    if (!this.guest) return;
    const m = this.guest.mesh;
    const p = this.game.player.pos;
    const want = Math.atan2(p.x - m.position.x, p.z - m.position.z);
    m.rotation.y += Math.atan2(Math.sin(want - m.rotation.y), Math.cos(want - m.rotation.y)) * Math.min(1, dt * 3);
    updateHuman(m, dt);
  }

  buildRoom() {
    disposeObject(this.room);
    this.room.clear();
    const [W, D] = this.size;
    const h = this.house;

    const tex = plankTexture(h.floor);
    tex.repeat.set(W / 4, D / 4);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.room.add(floor);
    this.room.add(box(W + 0.6, 0.4, D + 0.6, mat(0x3a332c), 0, -0.21, 0));

    const wall = mat(h.wall);
    const wains = mat(new THREE.Color(h.wall).offsetHSL(0, 0, -0.12).getHex());
    const wallH = 3.2;
    this.room.add(box(W + 0.3, wallH, 0.3, wall, -0.15, wallH / 2, -D / 2 - 0.15));
    this.room.add(box(0.3, wallH, D, wall, -W / 2 - 0.15, wallH / 2, 0));
    this.room.add(box(W, 1, 0.06, wains, 0, 0.5, -D / 2 + 0.02));
    this.room.add(box(0.06, 1, D, wains, -W / 2 + 0.02, 0.5, 0));

    const low = mat(new THREE.Color(h.wall).offsetHSL(0, 0, -0.05).getHex());
    this.room.add(box(W + 0.6, 0.5, 0.3, low, 0, 0.25, D / 2 + 0.15));
    this.room.add(box(0.3, 0.5, D + 0.3, low, W / 2 + 0.15, 0.25, -0.15));

    const pane = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, emissive: 0x9fd8ff, emissiveIntensity: 0.5 });
    const nx = Math.max(1, Math.floor(W / 4));
    for (let i = 0; i < nx; i++) {
      const x = -W / 2 + ((i + 0.5) * W) / nx;
      this.room.add(box(1.5, 1.4, 0.08, mat(0xffffff), x, 1.8, -D / 2 + 0.03));
      this.room.add(box(1.3, 1.2, 0.09, pane, x, 1.8, -D / 2 + 0.04));
    }
    const nz = Math.max(1, Math.floor(D / 4));
    for (let i = 0; i < nz; i++) {
      const z = -D / 2 + ((i + 0.5) * D) / nz;
      this.room.add(box(0.08, 1.4, 1.5, mat(0xffffff), -W / 2 + 0.03, 1.8, z));
      this.room.add(box(0.09, 1.2, 1.3, pane, -W / 2 + 0.04, 1.8, z));
    }

    const mat2 = box(1.4, 0.02, 0.8, mat(0x7a4a2b), 0, 0.01, D / 2 - 0.5);
    mat2.castShadow = false;
    this.room.add(mat2);
    const exitLabel = makeLabel('Çıkış', { height: 0.5 });
    exitLabel.position.set(0, 1.2, D / 2 + 0.2);
    this.room.add(exitLabel);
  }

  rebuildFurniture() {
    disposeObject(this.furn);
    this.furn.clear();
    this.items = [];
    const [W, D] = this.size;
    this.colliders.clear();
    this.colliders.bounds = { minX: -W / 2 + 0.4, maxX: W / 2 - 0.4, minZ: -D / 2 + 0.4, maxZ: D / 2 - 0.4 };

    const g = this.game;
    this.interactables = [{ pos: this.exitPos, radius: 1.3, label: () => 'Dışarı çık', action: () => g.exitHouse() }];

    for (const item of this.list()) {
      const { id, color, def } = parseKey(item.key);
      if (!def) continue;
      const mesh = makeFurniture(id, color);
      mesh.rotation.y = (item.rot * Math.PI) / 2;
      mesh.position.set(item.x, 0, item.z);
      mesh.userData.item = item;
      this.furn.add(mesh);
      this.items.push({ item, mesh, def });
      const [fw, fd] = footprint(def, item.rot);
      if (!def.flat) this.colliders.addBox(item.x, item.z, fw, fd);
      const near = (label, action) =>
        this.interactables.push({ pos: new THREE.Vector3(item.x, 0, item.z), radius: Math.max(fw, fd) / 2 + 1.1, label, action });
      if (id === 'bed') near(() => `Uyu (enerji ${Math.round(g.state.needs.energy)}/100)`, () => g.needs.sleepInBed());
      if (id === 'wardrobe') near(() => 'Gardırop: Kıyafet değiştir', () => g.clothing.openWardrobe());
      if (id === 'counter') near(() => 'Mutfak: Yemek pişir ve ye', () => g.needs.cook());
      if (id === 'fridge' || id === 'shelf') near(() => 'Depo / buzdolabı: Eşya bırak-al', () => g.economy.openStorage('home'));
      if (id === 'bed' && this.guest) near(() => `${this.guest.p.name} ile yakınlaş 💕`, () => g.social.intimacy(this.guest.p.id));
    }
    this.interactables.push({ pos: new THREE.Vector3(-W / 2 + 1, 0, D / 2 - 1), radius: 1.2, label: () => 'Ev deposu: Eşya bırak / al', action: () => g.economy.openStorage('home') });
    if (this.guest) {
      const gp = this.guest.p;
      this.colliders.dynamic.push(this.guest.col);
      this.interactables.push({ pos: this.guest.mesh.position, radius: 1.8, label: () => `Konuş: ${gp.name} · Sevgilin`, action: () => g.social.openTalk(gp.id) });
    }
  }
}
