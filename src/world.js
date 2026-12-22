import * as THREE from 'three';
import { Colliders } from './colliders.js';
import {
  mat, box, cyl, makeLabel, makeBuilding, makeAppleTree, makeMailbox, makeLamp, makeBench,
  makeFountain, makeSaleSign, makeCrate, makeKiosk, makeRockGeometries, makeTreeGeometries, makeBusShelter,
} from './builders.js';
import { makeCar } from './vehicles.js';
import { vehicleById } from './shared/catalog.js';
import { asphaltTexture, pavingTexture, grassTexture, cloudTexture } from './textures.js';
import {
  SHOPS, HOUSES, NPC_HOUSES, LAKE, DOCK, FISH_SPOT, ORCHARD, FACING_ROT, FACING_DIR, LAKE_PATH,
  KIOSK, CAR_LOT, WORLD_HALF, RING, BUS_STOPS,
} from './data.js';
import { seeded, clamp, formatMoney, makeNoise2D, smoothstep, hashStr } from './utils.js';

const ROAD_EDGE = 4;
const ROAD_END = RING;
export const PLAZA_R = 8;
export const ROUND_R = 13.8;

const SHOP_STYLE = {
  kargo: { wall: 'brick', roofType: 'gable', storefront: true },
  market: { wall: 'plaster', roofType: 'hip', storefront: true },
  mobilya: { wall: 'wood', roofType: 'gable', storefront: true, dormer: true },
  balikci: { wall: 'wood', roofType: 'gable', storefront: true, steep: true },
  lokanta: { wall: 'brick', roofType: 'hip', storefront: true },
  banka: { wall: 'stone', roofType: 'flat', floors: 2, storefront: true, keepColor: true },
  borsa: { wall: 'plaster', roofType: 'flat', floors: 2, storefront: true },
  galeri: { wall: 'plaster', roofType: 'flat', storefront: true },
  butik: { wall: 'plaster', roofType: 'hip', storefront: true },
};

function planeUV(geo, w, h, unit) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / unit, (uv.getY(i) * h) / unit);
  return geo;
}

export class World {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    game.scene.add(this.group);

    this.colliders = new Colliders();
    this.colliders.bounds = { minX: -WORLD_HALF, maxX: WORLD_HALF, minZ: -WORLD_HALF, maxZ: WORLD_HALF };
    this.interactables = [];
    this.mapItems = [];
    this.clearZones = [];
    this.treeSpots = [];
    this.npcHouses = [];
    this.saleHouses = {};
    this.appleTrees = [];
    this.clouds = [];
    this.cloudMats = [];
    this.noise = makeNoise2D(2024);

    this.lampMat = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffc861, emissiveIntensity: 0 });
    this.windowMat = new THREE.MeshStandardMaterial({ color: 0x9fc4dc, emissive: 0xffbf5e, emissiveIntensity: 0, roughness: 0.08, metalness: 0.3 });
    this.waterMat = new THREE.MeshPhysicalMaterial({ color: 0x5aa9d6, roughness: 0.08, transparent: true, opacity: 0.8, specularIntensity: 0.3 });
    this.pathMat = new THREE.MeshStandardMaterial({ color: 0xd6c7a8, map: pavingTexture(), roughness: 1 });
    this.lakeMat = new THREE.MeshPhysicalMaterial({
      color: 0x2a86c8, roughness: 0.12, metalness: 0, specularIntensity: 0.05, transparent: true, opacity: 0.8, envMapIntensity: 0.3,
    });
    this.env = {
      onDock: (x, z) => this.onDock(x, z),
      waterDepth: (x, z) => this.waterDepth(x, z),
    };

    this.buildGround();
    this.buildTerrain();
    this.buildRoads();
    this.buildPlaza();
    this.buildShops();
    this.buildSaleHouses();
    this.buildNpcHouses();
    this.buildLake();
    this.buildOrchard();
    this.buildCarLot();
    this.buildBusStops();
    this.buildLamps();
    this.buildNature();
    this.buildClouds();

    this.refreshSaleSigns();
    this.refreshAppleTrees();
  }

  addInteract(pos, radius, label, action, enabled) {
    this.interactables.push({ pos, radius, label, action, enabled });
  }

  onDock(x, z) {
    return x >= DOCK.x2 + 0.2 && x <= DOCK.x1 + 0.8 && Math.abs(z - DOCK.z) <= DOCK.halfW - 0.25;
  }

  waterDepth(x, z) {
    const d = Math.hypot(x - LAKE.x, z - LAKE.z);
    if (d >= LAKE.r) return 0;
    return clamp((LAKE.r - d) / 3, 0, 1);
  }

  terrainHeight(x, z) {
    const s = Math.max(Math.abs(x), Math.abs(z));
    if (s < 180) return 0;
    const n = this.noise;
    const hills = smoothstep(180, 250, s) * (n.fbm(x * 0.012, z * 0.012, 4) * 0.5 + 0.5) * 16;
    const t = smoothstep(215, 360, s);
    const mountains = t * t * (n.ridged(x * 0.0045, z * 0.0045, 5) * 260 + n.fbm(x * 0.02, z * 0.02, 3) * 18);
    return hills + mountains;
  }

  flat(geo, material, x, y, z) {
    const m = new THREE.Mesh(geo, material);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  buildGround() {
    const S = WORLD_HALF + 30;
    const shape = new THREE.Shape();
    shape.moveTo(-S, -S);
    shape.lineTo(S, -S);
    shape.lineTo(S, S);
    shape.lineTo(-S, S);
    shape.closePath();
    const hole = new THREE.Path();
    hole.absarc(LAKE.x, -LAKE.z, LAKE.r + 0.5, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const geo = new THREE.ShapeGeometry(shape, 64);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 9, uv.getY(i) / 9);
    this.flat(geo, new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1, color: 0xe8f0e0 }), 0, 0, 0);
  }

  buildTerrain() {
    const size = 1150;
    const seg = 230;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, this.terrainHeight(p.getX(i), p.getZ(i)) - 0.2);
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal;
    const colors = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    const grass = new THREE.Color(0x6a9a48);
    const forest = new THREE.Color(0x35552c);
    const rock = new THREE.Color(0x7d7468);
    const rockDark = new THREE.Color(0x5b544c);
    const snow = new THREE.Color(0xf4f6f8);
    for (let i = 0; i < p.count; i++) {
      const h = p.getY(i);
      const slope = 1 - nrm.getY(i);
      const v = this.noise(p.getX(i) * 0.05, p.getZ(i) * 0.05) * 0.5 + 0.5;
      c.copy(grass).lerp(forest, smoothstep(8, 45, h + v * 10));
      c.lerp(v > 0.5 ? rock : rockDark, smoothstep(55, 110, h + v * 20) * 0.9 + smoothstep(0.25, 0.5, slope) * 0.8);
      c.lerp(snow, smoothstep(150, 190, h + v * 25) * (1 - smoothstep(0.35, 0.6, slope)));
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    terrain.receiveShadow = true;
    this.group.add(terrain);
  }

  road(cx, cz, len, alongX, y = 0.05, sidewalk = true) {
    const asphalt = new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.92, color: 0xbfc3c9 });
    const w = alongX ? len : 8;
    const h = alongX ? 8 : len;
    if (sidewalk) {
      const side = new THREE.MeshStandardMaterial({ map: pavingTexture(), roughness: 1, color: 0xe8e4dc });
      this.flat(planeUV(new THREE.PlaneGeometry(alongX ? len : 11, alongX ? 11 : len), alongX ? len : 11, alongX ? 11 : len, 3), side, cx, y - 0.02, cz);
    }
    this.flat(planeUV(new THREE.PlaneGeometry(w, h), w, h, 8), asphalt, cx, y, cz);
    const dash = new THREE.MeshStandardMaterial({ color: 0xf5f1e6, roughness: 0.6 });
    const geo = alongX ? new THREE.PlaneGeometry(2.2, 0.18) : new THREE.PlaneGeometry(0.18, 2.2);
    const n = Math.floor(len / 5);
    const inst = new THREE.InstancedMesh(geo, dash, n);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    const one = new THREE.Vector3(1, 1, 1);
    let k = 0;
    for (let i = 0; i < n; i++) {
      const v = -len / 2 + 2.5 + i * 5;
      const x = alongX ? cx + v : cx;
      const z = alongX ? cz : cz + v;
      if ((Math.abs(x) < 17 && Math.abs(z) < 17) || Math.abs(Math.abs(alongX ? x : z) - RING) < 6) continue;
      inst.setMatrixAt(k++, m4.compose(new THREE.Vector3(x, y + 0.012, z), q, one));
    }
    inst.count = k;
    inst.receiveShadow = true;
    this.group.add(inst);
  }

  buildRoads() {
    const L = ROAD_END * 2;
    this.road(0, 0, L, true, 0.05);
    this.road(0, 0, L, false, 0.056);
    for (const s of [-1, 1]) {
      this.road(0, s * RING, L + 8, true, 0.062, false);
      this.road(s * RING, 0, L + 8, false, 0.068, false);
    }
  }

  buildPlaza() {
    const g = this.game;
    const asphalt = new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.92, color: 0xbfc3c9 });
    const ringGeo = new THREE.RingGeometry(PLAZA_R, ROUND_R, 72, 2);
    const ruv = ringGeo.attributes.uv;
    const rp = ringGeo.attributes.position;
    for (let i = 0; i < ruv.count; i++) ruv.setXY(i, rp.getX(i) / 8, rp.getY(i) / 8);
    this.flat(ringGeo, asphalt, 0, 0.074, 0);
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xf5f1e6, roughness: 0.6 });
    this.flat(new THREE.RingGeometry(ROUND_R - 0.25, ROUND_R - 0.1, 72), lineMat, 0, 0.078, 0);
    this.flat(new THREE.RingGeometry(PLAZA_R + 0.12, PLAZA_R + 0.27, 72), lineMat, 0, 0.078, 0);

    const plaza = new THREE.MeshStandardMaterial({ map: pavingTexture(), roughness: 1, color: 0xf0e8dc });
    const geo = new THREE.CircleGeometry(PLAZA_R, 64);
    planeUV(geo, PLAZA_R * 2, PLAZA_R * 2, 2.5);
    this.flat(geo, plaza, 0, 0.09, 0);
    const curb = new THREE.Mesh(new THREE.TorusGeometry(PLAZA_R, 0.14, 6, 72), mat(0xa89f90));
    curb.rotation.x = -Math.PI / 2;
    curb.position.y = 0.1;
    this.group.add(curb);
    this.fountain = makeFountain(this.waterMat);
    this.fountain.userData.dynamic = true;
    this.group.add(this.fountain);
    this.colliders.addCircle(0, 0, 3.45);

    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      const bench = makeBench();
      bench.position.set(Math.cos(a) * 5.6, 0, Math.sin(a) * 5.6);
      bench.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
      this.group.add(bench);
      this.addSolid(bench, 1.8, 0.55);
      this.addInteract(bench.position, 1.9, () => 'Bankta dinlen (1 saat, enerji +15)', () => g.needs.restOnBench());
    }

    // Yaya geçitleri (göbeğin her kolunda)
    const zebra = new THREE.MeshStandardMaterial({ color: 0xf8f6f0, roughness: 0.6 });
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let k = -3; k <= 3; k++) {
        const along = ROUND_R + 2.2;
        const geoZ = dx ? new THREE.PlaneGeometry(2.4, 0.55) : new THREE.PlaneGeometry(0.55, 2.4);
        this.flat(geoZ, zebra, dx * along + (dz ? k * 1.1 : 0), 0.072, dz * along + (dx ? k * 1.1 : 0));
      }
    }

    const kiosk = makeKiosk(0xd97706);
    kiosk.position.set(KIOSK.x, 0, KIOSK.z);
    kiosk.rotation.y = Math.PI;
    this.group.add(kiosk);
    this.colliders.addCircle(KIOSK.x, KIOSK.z, 1.9);
    const label = makeLabel('BÜFE', { height: 0.7 });
    label.position.set(KIOSK.x, 3.4, KIOSK.z);
    this.group.add(label);
    const front = new THREE.Vector3(KIOSK.x + 2.9, 0, KIOSK.z);
    this.addInteract(front, 2.4, () => 'Büfe: Simit, tost, çay', () => g.needs.openFood('bufe'));
    this.clearZones.push({ minX: KIOSK.x - 4, maxX: KIOSK.x + 4, minZ: KIOSK.z - 4, maxZ: KIOSK.z + 4 });
    this.mapItems.push({ x: KIOSK.x, z: KIOSK.z, w: 3, d: 3, type: 'kiosk', short: 'Bü', name: 'Büfe' });
  }

  // Uzun nesneler için (bank vb.) birkaç daireden oluşan çarpışma
  addSolid(obj, length, depth) {
    const n = Math.max(2, Math.ceil(length / depth));
    const r = depth / 2 + 0.05;
    const ax = Math.cos(obj.rotation.y);
    const az = -Math.sin(obj.rotation.y);
    for (let i = 0; i < n; i++) {
      const t = (i / (n - 1) - 0.5) * (length - depth);
      this.colliders.addCircle(obj.position.x + ax * t, obj.position.z + az * t, r);
    }
  }

  buildingStyle(id, kind) {
    const r = seeded(hashStr(`style-${id}`));
    const roll = r();
    const roofType = roll < 0.45 ? 'gable' : roll < 0.78 ? 'hip' : 'flat';
    const floors = roofType === 'flat' ? (r() < 0.4 ? 3 : 2) : r() < 0.45 ? 2 : 1;
    const wr = r();
    const wall = wr < 0.38 ? 'plaster' : wr < 0.62 ? 'brick' : wr < 0.84 ? 'wood' : 'stone';
    return {
      roofType,
      floors,
      wall,
      balcony: floors > 1 && r() < 0.65,
      porch: floors === 1 && r() < 0.55,
      dormer: roofType === 'gable' && r() < 0.45,
      steep: r() < 0.3,
      tank: r() < 0.5,
      w: kind === 'npc' ? 7 + Math.floor(r() * 3) : undefined,
      d: kind === 'npc' ? 6.5 + Math.floor(r() * 2) : undefined,
    };
  }

  placeBuilding(spec, type) {
    const g = makeBuilding({ ...spec, flatRoof: spec.flatRoof || spec.style?.roofType === 'flat', windowMat: this.windowMat });
    g.rotation.y = FACING_ROT[spec.facing];
    g.position.set(spec.x, 0, spec.z);
    this.group.add(g);

    const swap = spec.facing === 'E' || spec.facing === 'W';
    const cw = swap ? spec.d : spec.w;
    const cd = swap ? spec.w : spec.d;
    this.colliders.addBox(spec.x, spec.z, cw + 0.3, cd + 0.3, g.userData.height + 0.3);

    const [dx, dz] = FACING_DIR[spec.facing];
    const dir = new THREE.Vector3(dx, 0, dz);
    const door = new THREE.Vector3(spec.x + (dx * spec.d) / 2, 0, spec.z + (dz * spec.d) / 2);
    const front = door.clone().addScaledVector(dir, 1.6);

    const road = spec.road ?? 0;
    const len = (dx === 0 ? Math.abs(door.z - road) : Math.abs(door.x - road)) - ROAD_EDGE - (spec.road != null ? 0 : 1.5);
    if (len > 0) {
      const geo = dx === 0 ? new THREE.PlaneGeometry(1.8, len) : new THREE.PlaneGeometry(len, 1.8);
      planeUV(geo, dx === 0 ? 1.8 : len, dx === 0 ? len : 1.8, 2);
      const c = door.clone().addScaledVector(dir, len / 2);
      this.flat(geo, this.pathMat, c.x, 0.04, c.z);
    }
    const end = door.clone().addScaledVector(dir, Math.max(len, 0));
    this.clearZones.push({
      minX: Math.min(spec.x - cw / 2, end.x) - 3,
      maxX: Math.max(spec.x + cw / 2, end.x) + 3,
      minZ: Math.min(spec.z - cd / 2, end.z) - 3,
      maxZ: Math.max(spec.z + cd / 2, end.z) + 3,
    });
    this.mapItems.push({ x: spec.x, z: spec.z, w: cw, d: cd, type, id: spec.id, short: spec.short, name: spec.name || (spec.owner ? `${spec.owner}'in Evi` : '') });
    return { group: g, door, front, dir };
  }

  buildShops() {
    const g = this.game;
    this.shopFronts = {};
    for (const s of SHOPS) {
      const b = this.placeBuilding({ ...s, style: SHOP_STYLE[s.id] }, 'shop');
      const label = makeLabel(s.name, { height: 1.2 });
      label.position.set(s.x, b.group.userData.height + 1.3, s.z);
      this.group.add(label);

      const aw = box(Math.min(s.w - 2, 7), 0.12, 1.7, mat(s.awning), 0, 3.25, s.d / 2 + 0.85);
      aw.rotation.x = 0.22;
      b.group.add(aw);
      for (let i = 0; i < 7; i++) b.group.add(box(Math.min(s.w - 2, 7) / 7 - 0.02, 0.3, 0.04, mat(i % 2 ? 0xffffff : s.awning), -Math.min(s.w - 2, 7) / 2 + (i + 0.5) * (Math.min(s.w - 2, 7) / 7), 2.95, s.d / 2 + 1.68));

      const side = new THREE.Vector3(-b.dir.z, 0, b.dir.x);
      this.shopFronts[s.id] = { front: b.front, door: b.door, dir: b.dir, spec: s };
      if (!s.flatRoof) {
        const crate = makeCrate(0.8, s.id === 'balikci' ? 0x5e8fb0 : 0xc49a6c);
        crate.position.copy(b.door).addScaledVector(b.dir, 0.9).addScaledVector(side, -2.4);
        this.group.add(crate);
        this.colliders.addCircle(crate.position.x, crate.position.z, 0.55);
      }

      this.addInteract(b.front, 2.8, () => `Dükkana gir: ${s.name}`, () => g.enterShop(s.id));
    }
  }

  buildSaleHouses() {
    const g = this.game;
    for (const h of HOUSES) {
      const b = this.placeBuilding({ ...h, h: h.style?.floors ? h.style.floors * 3.1 : h.h }, 'sale');
      const side = new THREE.Vector3(-b.dir.z, 0, b.dir.x);
      const signPos = b.door.clone().addScaledVector(b.dir, 4).addScaledVector(side, 2.8);
      const sign = makeSaleSign();
      sign.position.copy(signPos);
      sign.rotation.y = Math.atan2(b.dir.x, b.dir.z);
      this.group.add(sign);
      this.colliders.addCircle(signPos.x, signPos.z, 0.3);

      const label = makeLabel(' ', { height: 0.8 });
      label.position.set(signPos.x, 2.7, signPos.z);
      this.group.add(label);

      const nameLabel = makeLabel(h.name, { height: 0.9 });
      nameLabel.position.set(h.x, b.group.userData.height + 1.1, h.z);
      this.group.add(nameLabel);

      const owned = () => g.state.ownedHouses.includes(h.id);
      const rented = () => !!g.state.rentals[h.id];
      this.saleHouses[h.id] = { house: h, label, front: b.front, door: b.door, dir: b.dir };
      this.addInteract(
        b.front, 2.4,
        () => (owned() ? (rented() ? `${h.name}: Kirada (yönet)` : `${h.name}: Eve gir`) : `${h.name}: İncele / satın al (${formatMoney(g.economy.houseValue(h.id))} KD)`),
        () => (owned() && !rented() ? g.enterHouse(h.id) : g.realty.open(h.id)),
      );
      this.addInteract(signPos, 2.0, () => (owned() ? `${h.name}: Evi yönet (sat / kiraya ver)` : `${h.name}: İncele / satın al`), () => g.realty.open(h.id));
    }
  }

  refreshSaleSigns() {
    const g = this.game;
    for (const { house, label } of Object.values(this.saleHouses)) {
      if (g.state.rentals[house.id]) label.userData.setText('SENİN EVİN · KİRADA', '#ffffff', 'rgba(37,99,235,0.9)');
      else if (g.state.ownedHouses.includes(house.id)) label.userData.setText('SENİN EVİN', '#ffffff', 'rgba(22,163,74,0.9)');
      else label.userData.setText(`SATILIK · ${formatMoney(g.economy.houseValue(house.id))} KD`, '#ffffff', 'rgba(220,60,50,0.9)');
    }
  }

  buildNpcHouses() {
    const g = this.game;
    for (const n of NPC_HOUSES) {
      const style = this.buildingStyle(n.id, 'npc');
      const spec = { w: style.w, d: style.d, h: style.floors * 3.1, ...n, style };
      const b = this.placeBuilding(spec, 'npc');
      const side = new THREE.Vector3(-b.dir.z, 0, b.dir.x);
      const mb = b.door.clone().addScaledVector(b.dir, 2.6).addScaledVector(side, 1.8);
      const mailbox = makeMailbox();
      mailbox.position.copy(mb);
      mailbox.rotation.y = Math.atan2(b.dir.x, b.dir.z);
      this.group.add(mailbox);
      this.colliders.addCircle(mb.x, mb.z, 0.25);

      const label = makeLabel(`${n.owner}`, { height: 0.7, bg: 'rgba(20,24,38,0.6)' });
      label.position.set(n.x, b.group.userData.height + 0.9, n.z);
      this.group.add(label);

      const rec = { ...n, mailbox: mb, front: b.front };
      this.npcHouses.push(rec);
      this.addInteract(mb, 2.3, () => `${n.owner}: Paketi teslim et`, () => g.delivery.deliver(), () => g.delivery.active?.dest === rec);
    }
  }

  buildLake() {
    const g = this.game;
    const R = LAKE.r;

    const sand = new THREE.Mesh(new THREE.RingGeometry(R + 0.5, R + 3.5, 72), mat(0xe3d3a1, { flatShading: false, roughness: 1 }));
    sand.rotation.x = -Math.PI / 2;
    sand.position.set(LAKE.x, 0.025, LAKE.z);
    sand.receiveShadow = true;
    this.group.add(sand);

    const profile = [
      new THREE.Vector2(0.01, -3.4),
      new THREE.Vector2(R * 0.55, -3.2),
      new THREE.Vector2(R - 5, -2.4),
      new THREE.Vector2(R - 2, -1.2),
      new THREE.Vector2(R - 0.5, -0.35),
      new THREE.Vector2(R + 0.5, 0.0),
    ];
    const bedGeo = new THREE.LatheGeometry(profile, 72);
    const colors = [];
    const pos = bedGeo.attributes.position;
    const shallow = new THREE.Color(0xc9b47a);
    const deep = new THREE.Color(0x1f4a3f);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      c.copy(shallow).lerp(deep, clamp(-pos.getY(i) / 3, 0, 1));
      colors.push(c.r, c.g, c.b);
    }
    bedGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const bed = new THREE.Mesh(bedGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
    bed.position.set(LAKE.x, 0, LAKE.z);
    bed.receiveShadow = true;
    this.group.add(bed);

    const waterGeo = new THREE.RingGeometry(0.01, R, 96, 14);
    this.waterBase = Float32Array.from(waterGeo.attributes.position.array);
    this.water = new THREE.Mesh(waterGeo, this.lakeMat);
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.set(LAKE.x, 0.05, LAKE.z);
    this.water.receiveShadow = true;
    this.water.userData.dynamic = true;
    this.group.add(this.water);

    const plankA = mat(0x9c6b43);
    const plankB = mat(0x8a5d39);
    let i = 0;
    for (let x = DOCK.x2; x <= DOCK.x1 + 0.6; x += 0.55) {
      this.group.add(box(0.5, 0.12, DOCK.halfW * 2, i++ % 2 ? plankA : plankB, x, 0.26, DOCK.z));
    }
    for (let x = DOCK.x2; x <= DOCK.x1 - 1; x += 4) {
      for (const s of [-1, 1]) this.group.add(cyl(0.1, 0.1, 3.4, 6, mat(0x5c3d24), x, -0.8, DOCK.z + s * (DOCK.halfW + 0.05)));
    }

    const boat = new THREE.Group();
    boat.add(box(1.4, 0.4, 3, mat(0x8b5a2b), 0, 0.15, 0));
    boat.add(box(1.1, 0.1, 2.6, mat(0x5c3d24), 0, 0.32, 0));
    boat.add(box(1.2, 0.08, 0.35, mat(0x9c6b43), 0, 0.4, 0.3));
    boat.position.set(DOCK.x2 + 4, 0.05, DOCK.z + 3.2);
    boat.rotation.y = 0.2;
    this.group.add(boat);
    this.boat = boat;
    boat.userData.dynamic = true;
    this.colliders.addCircle(boat.position.x, boat.position.z, 1.1);

    const rng = seeded(21);
    const rocks = [];
    for (let k = 0; k < 26; k++) {
      const a = rng() * Math.PI * 2;
      if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.2) continue;
      const d = R + 0.8 + rng() * 2.4;
      rocks.push([LAKE.x + Math.cos(a) * d, LAKE.z + Math.sin(a) * d, 0.35 + rng() * 0.55]);
    }
    this.scatterRocks(rocks, rng);

    const lily = mat(0x4c9a3a);
    for (let k = 0; k < 22; k++) {
      const a = rng() * Math.PI * 2;
      const d = 4 + rng() * (R - 8);
      const x = LAKE.x + Math.cos(a) * d;
      const z = LAKE.z + Math.sin(a) * d;
      if (Math.abs(z - DOCK.z) < 5 && x > DOCK.x2 - 12) continue;
      this.group.add(cyl(0.45, 0.45, 0.02, 10, lily, x, 0.08, z));
    }
    const reed = mat(0x6b8f3a);
    for (let k = 0; k < 40; k++) {
      const a = rng() * Math.PI * 2;
      if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.25) continue;
      const d = R - 1 + rng() * 1.5;
      this.group.add(cyl(0.03, 0.04, 1.6 + rng() * 0.8, 4, reed, LAKE.x + Math.cos(a) * d, 0.3, LAKE.z + Math.sin(a) * d));
    }

    const len = LAKE_PATH.z2 - LAKE_PATH.z1;
    const pathGeo = new THREE.PlaneGeometry(LAKE_PATH.w, len);
    planeUV(pathGeo, LAKE_PATH.w, len, 2);
    this.flat(pathGeo, this.pathMat, LAKE_PATH.x, 0.04, LAKE_PATH.z1 + len / 2);

    const dockLabel = makeLabel('İSKELE · Balık Tut', { height: 0.8 });
    dockLabel.position.set(DOCK.x1, 2.6, DOCK.z - 2.2);
    this.group.add(dockLabel);
    const swimLabel = makeLabel('GÖL · Yüzmek serbest', { height: 0.8 });
    swimLabel.position.set(LAKE.x + R + 2, 2.4, LAKE.z + 12);
    this.group.add(swimLabel);

    this.addInteract(
      new THREE.Vector3(FISH_SPOT.x + 0.5, 0, FISH_SPOT.z), 2.4,
      () => 'Olta at (balık tut)', () => g.fishing.start(), () => !g.fishing.active && !g.player.swimming,
    );
  }

  scatterRocks(list, rng, collide = true) {
    if (!this.rockGeos) {
      this.rockGeos = makeRockGeometries(4);
      this.rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    }
    const buckets = this.rockGeos.map(() => []);
    for (const r of list) buckets[Math.floor(rng() * buckets.length)].push(r);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    buckets.forEach((items, k) => {
      if (!items.length) return;
      const inst = new THREE.InstancedMesh(this.rockGeos[k], this.rockMat, items.length);
      items.forEach(([x, z, s, y = 0], i) => {
        q.setFromEuler(e.set(0, rng() * Math.PI * 2, 0));
        m4.compose(new THREE.Vector3(x, y + s * 0.2, z), q, new THREE.Vector3(s, s * (0.8 + rng() * 0.5), s));
        inst.setMatrixAt(i, m4);
        if (collide && s > 0.5) this.colliders.addCircle(x, z, s * 0.9);
      });
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.frustumCulled = false;
      this.group.add(inst);
    });
  }

  updateWater(t) {
    const pos = this.water.geometry.attributes.position;
    const base = this.waterBase;
    const R = LAKE.r;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3];
      const y = base[i * 3 + 1];
      const edge = clamp((R - Math.hypot(x, y)) / 2, 0, 1);
      const h = (Math.sin(x * 0.35 + t * 1.6) * 0.05 + Math.cos(y * 0.28 - t * 1.2) * 0.045 + Math.sin((x + y) * 0.9 + t * 2.6) * 0.015) * edge;
      pos.setZ(i, h);
    }
    pos.needsUpdate = true;
    this.water.geometry.computeVertexNormals();
  }

  fence(x1, z1, x2, z2) {
    const wood = mat(0xa07850);
    const horizontal = z1 === z2;
    const len = horizontal ? Math.abs(x2 - x1) : Math.abs(z2 - z1);
    const cx = (x1 + x2) / 2;
    const cz = (z1 + z2) / 2;
    for (const y of [0.45, 0.85]) {
      this.group.add(box(horizontal ? len : 0.08, 0.1, horizontal ? 0.08 : len, wood, cx, y, cz));
    }
    const n = Math.max(1, Math.round(len / 2));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.group.add(box(0.14, 1.1, 0.14, wood, x1 + (x2 - x1) * t, 0.55, z1 + (z2 - z1) * t));
    }
    this.colliders.addBox(cx, cz, horizontal ? len : 0.3, horizontal ? 0.3 : len);
  }

  buildOrchard() {
    const g = this.game;
    this.flat(new THREE.PlaneGeometry(28, 31), mat(0x6aa84f, { flatShading: false, roughness: 1 }), 57, 0.02, -55.5);
    this.fence(43, -71, 71, -71);
    this.fence(43, -71, 43, -40);
    this.fence(71, -71, 71, -40);
    this.fence(43, -40, 45, -40);
    this.fence(51, -40, 71, -40);

    const label = makeLabel('ELMA BAHÇESİ', { height: 0.9 });
    label.position.set(48, 2.4, -39.5);
    this.group.add(label);

    ORCHARD.forEach(([x, z], i) => {
      const t = makeAppleTree();
      t.position.set(x, 0, z);
      t.rotation.y = i * 1.7;
      this.group.add(t);
      this.appleTrees.push(t);
      this.colliders.addCircle(x, z, 0.5);
      this.addInteract(new THREE.Vector3(x, 0, z), 2.6, () => 'Elma topla', () => g.pickApples(i), () => !g.state.applePicked.includes(i));
    });

    for (const [x, z] of [[46, -42], [68, -69]]) {
      const c = makeCrate(0.7, 0xc49a6c);
      c.position.set(x, 0, z);
      this.group.add(c);
      this.colliders.addCircle(x, z, 0.5);
    }
  }

  refreshAppleTrees() {
    const picked = this.game.state.applePicked;
    this.appleTrees.forEach((t, i) => {
      t.userData.apples.visible = !picked.includes(i);
    });
  }

  buildCarLot() {
    const lotMat = new THREE.MeshStandardMaterial({ map: asphaltTexture(), color: 0x9ca3af, roughness: 0.9 });
    this.flat(planeUV(new THREE.PlaneGeometry(18, 16), 18, 16, 8), lotMat, CAR_LOT.x, 0.03, CAR_LOT.z);
    const line = mat(0xffffff);
    for (let i = 0; i < 4; i++) this.group.add(box(0.12, 0.02, 5, line, CAR_LOT.x - 7.5 + i * 5, 0.05, CAR_LOT.z - 3));
    [['sedan', 0x2563eb], ['suv', 0x111827], ['sport', 0xc1121f]].forEach(([model, color], i) => {
      const car = makeCar(model, color);
      car.userData.dynamic = true;
      car.position.set(CAR_LOT.x - 5 + i * 5, 0, CAR_LOT.z - 3);
      car.rotation.y = Math.PI;
      this.group.add(car);
      const cols = [-1.4, 0, 1.4].map((dz) => ({ position: new THREE.Vector3(car.position.x, 0, car.position.z + dz), radius: 1.0, active: true }));
      this.colliders.dynamic.push(...cols);
      let taken = false;
      const g = this.game;
      this.addInteract(
        car.position, 3.2,
        () => `Arabayı çal (${vehicleById(model).name})`,
        () => {
          if (taken) return;
          taken = true;
          this.group.remove(car);
          for (const c of cols) {
            const k = this.colliders.dynamic.indexOf(c);
            if (k >= 0) this.colliders.dynamic.splice(k, 1);
          }
          g.vehicles.steal(model, color, car.position.clone(), car.rotation.y);
          g.state.rep = Math.max(-100, (g.state.rep || 0) - 12);
          const keeper = g.social.keeperOf('galeri');
          if (keeper) {
            g.social.change(keeper.id, -25, -10);
            g.social.remember(keeper.id, 'Galeriden araba çaldın');
          }
          if (Math.random() < 0.6) {
            const fine = Math.min(g.state.money, 200);
            if (fine > 0) {
              g.state.money -= fine;
              g.economy.record(-fine, 'ceza', 'Galeriden araba çalma cezası');
              g.ui.setMoney(g.state.money);
              g.ui.toast(`Galerinin alarmı çaldı! Zabıta ${formatMoney(fine)} ceza kesti!`, 'error', 5000);
              return;
            }
          }
          g.ui.toast(`Galeriden ${vehicleById(model).name} çaldın! Galerici Cem bunu unutmayacak...`, 'warn', 5000);
        },
        () => !taken && !g.vehicles.driving && !g.riding && !g.player.carrying,
      );
    });
    for (const sx of [-1, 1]) {
      const pole = cyl(0.06, 0.06, 6, 8, mat(0xd1d5db), CAR_LOT.x + sx * 8.5, 3, CAR_LOT.z + 7);
      this.group.add(pole);
      this.group.add(box(0.05, 1.2, 1.8, mat(0xdc2626), CAR_LOT.x + sx * 8.5, 5.2, CAR_LOT.z + 7.9));
    }
    const label = makeLabel('SIFIR ARAÇLAR · GALERİYE GİR', { height: 0.7 });
    label.position.set(CAR_LOT.x, 3.6, CAR_LOT.z + 3);
    this.group.add(label);
    this.clearZones.push({ minX: CAR_LOT.x - 11, maxX: CAR_LOT.x + 11, minZ: CAR_LOT.z - 10, maxZ: CAR_LOT.z + 14 });
    this.clearZones.push({ minX: 124, maxX: 165, minZ: -12, maxZ: -4 });
  }

  buildBusStops() {
    const g = this.game;
    this.busStops = [];
    for (const st of BUS_STOPS) {
      const shelter = makeBusShelter(st.name);
      const sx = st.x + st.nx * 4.9;
      const sz = st.z + st.nz * 4.9;
      shelter.position.set(sx, 0, sz);
      shelter.rotation.y = Math.atan2(st.nx, st.nz);
      this.group.add(shelter);
      this.addSolid({ position: new THREE.Vector3(sx + st.nx * 0.55, 0, sz + st.nz * 0.55), rotation: shelter.rotation }, 3.2, 0.3);
      const label = makeLabel(`🚌 ${st.name}`, { height: 0.55, bg: 'rgba(29,78,216,0.9)' });
      label.position.set(sx, 3.3, sz);
      this.group.add(label);
      const rec = {
        ...st,
        stop: new THREE.Vector3(st.x, 0, st.z),
        wait: new THREE.Vector3(st.x + st.nx * 2.7, 0, st.z + st.nz * 2.7),
        shelter: new THREE.Vector3(sx, 0, sz),
      };
      this.busStops.push(rec);
      this.clearZones.push({ minX: sx - 4, maxX: sx + 4, minZ: sz - 4, maxZ: sz + 4 });
      this.addInteract(rec.wait, 3.2, () => g.traffic.stopLabel(rec), () => g.traffic.stopAction(rec), () => !g.riding);
      this.mapItems.push({ x: sx, z: sz, w: 2, d: 2, type: 'bus', short: 'D', name: `Durak: ${st.name}` });
    }
  }

  buildLamps() {
    const add = (x, z) => {
      const lamp = makeLamp(this.lampMat);
      lamp.position.set(x, 0, z);
      this.group.add(lamp);
      this.colliders.addCircle(x, z, 0.25);
    };
    for (let v = -140; v <= 140; v += 20) {
      if (Math.abs(v) < 15) continue;
      const s = (v / 20) % 2 === 0 ? -1 : 1;
      add(v, s * 5.2);
      add(s * -5.2, v);
    }
    for (let v = -125; v <= 125; v += 25) {
      for (const s of [-1, 1]) {
        add(v, s * (RING + 5.2));
        add(s * (RING + 5.2), v);
      }
    }
  }

  buildNature() {
    const rng = seeded(1234);
    const r = (a, b) => a + rng() * (b - a);

    const blocked = (x, z, pad = 0) => {
      if (Math.abs(x) < 7 + pad || Math.abs(z) < 7 + pad) return true;
      if (Math.abs(Math.abs(x) - RING) < 7 + pad || Math.abs(Math.abs(z) - RING) < 7 + pad) return true;
      if (Math.hypot(x, z) < 19) return true;
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 4) return true;
      if (Math.abs(x - LAKE_PATH.x) < 4 && z > 0 && z < LAKE_PATH.z2 + 2) return true;
      if (x > 40 && x < 74 && z > -74 && z < -37) return true;
      for (const c of this.clearZones) if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) return true;
      return false;
    };

    const spots = [];
    for (let i = 0; i < 6000 && spots.length < 300; i++) {
      const x = r(-WORLD_HALF + 3, WORLD_HALF - 3);
      const z = r(-WORLD_HALF + 3, WORLD_HALF - 3);
      if (blocked(x, z)) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 4.5)) continue;
      spots.push({ x, y: 0, z, s: r(0.85, 1.35), pine: rng() < 0.4, inner: true });
    }
    for (let i = 0; i < 4000 && spots.length < 1300; i++) {
      const x = r(-330, 330);
      const z = r(-330, 330);
      const s = Math.max(Math.abs(x), Math.abs(z));
      if (s < WORLD_HALF + 8) continue;
      const h = this.terrainHeight(x, z);
      if (h > 70) continue;
      spots.push({ x, y: h - 0.25, z, s: r(1.1, 2.0), pine: rng() < 0.65 + h / 200 });
    }

    const geos = makeTreeGeometries();
    const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const sc = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const col = new THREE.Color();
    // İç (kasaba) ve dış (dağ) ağaçları ayrı: uzaktakiler gölge düşürmez, daha az iş.
    for (const inner of [true, false]) {
      const set = spots.filter((s) => !!s.inner === inner);
      const rounds = set.filter((s) => !s.pine);
      const pines = set.filter((s) => s.pine);
      const meshes = [
        [geos.trunk, rounds],
        [geos.crown, rounds],
        [geos.pineTrunk, pines],
        [geos.pine, pines],
      ].map(([geo, list]) => {
        const m = new THREE.InstancedMesh(geo, leafMat, Math.max(1, list.length));
        m.count = list.length;
        m.castShadow = inner;
        m.receiveShadow = inner;
        m.frustumCulled = false;
        this.group.add(m);
        return m;
      });
      const place = (list, a, b) => {
        list.forEach((s, i) => {
          q.setFromEuler(e.set(r(-0.04, 0.04), rng() * Math.PI * 2, r(-0.04, 0.04)));
          sc.set(s.s, s.s * r(0.9, 1.15), s.s);
          pos.set(s.x, s.y, s.z);
          m4.compose(pos, q, sc);
          meshes[a].setMatrixAt(i, m4);
          meshes[b].setMatrixAt(i, m4);
          meshes[b].setColorAt(i, col.setHSL(0, 0, r(0.85, 1.15)));
          if (s.inner) {
            this.colliders.addCircle(s.x, s.z, 0.35 * s.s);
            const idx = this.treeSpots.length;
            this.treeSpots.push(s);
            this.addInteract(
              new THREE.Vector3(s.x, 0, s.z), 2.4,
              () => 'Kereste çıkar (ağaç kes)',
              () => this.game.chopTree(idx),
              () => !this.game.state.woodCut.includes(idx),
            );
          }
        });
      };
      place(rounds, 0, 1);
      place(pines, 2, 3);
    }

    const flowerSpots = [];
    for (let i = 0; i < 8000 && flowerSpots.length < 1100; i++) {
      const x = r(-WORLD_HALF, WORLD_HALF);
      const z = r(-WORLD_HALF, WORLD_HALF);
      if (!blocked(x, z, -1.5)) flowerSpots.push([x, z]);
    }
    const flowerGeo = new THREE.IcosahedronGeometry(0.11, 1);
    const flowers = new THREE.InstancedMesh(flowerGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), flowerSpots.length);
    const palette = [0xff6b6b, 0xffd93d, 0xffffff, 0xc77dff, 0xff9f1c, 0x4cc9f0];
    flowerSpots.forEach(([x, z], i) => {
      m4.makeTranslation(x, 0.14, z);
      flowers.setMatrixAt(i, m4);
      flowers.setColorAt(i, col.setHex(palette[Math.floor(rng() * palette.length)]));
    });
    flowers.frustumCulled = false;
    this.group.add(flowers);

    const bushSpots = [];
    for (let i = 0; i < 5000 && bushSpots.length < 220; i++) {
      const x = r(-WORLD_HALF, WORLD_HALF);
      const z = r(-WORLD_HALF, WORLD_HALF);
      if (!blocked(x, z)) bushSpots.push([x, z, r(0.7, 1.3)]);
    }
    const bushes = new THREE.InstancedMesh(geos.bush, leafMat, bushSpots.length);
    bushSpots.forEach(([x, z, s], i) => {
      q.setFromEuler(e.set(0, rng() * 6, 0));
      bushes.setMatrixAt(i, m4.compose(pos.set(x, 0, z), q, sc.set(s, s, s)));
    });
    bushes.castShadow = true;
    bushes.receiveShadow = true;
    bushes.frustumCulled = false;
    this.group.add(bushes);

    const rocks = [];
    for (let i = 0; i < 4000 && rocks.length < 70; i++) {
      const x = r(-WORLD_HALF, WORLD_HALF);
      const z = r(-WORLD_HALF, WORLD_HALF);
      if (!blocked(x, z, 1)) rocks.push([x, z, r(0.3, 1.1)]);
    }
    for (let i = 0; i < 160; i++) {
      const x = r(-400, 400);
      const z = r(-400, 400);
      if (Math.max(Math.abs(x), Math.abs(z)) < WORLD_HALF + 15) continue;
      rocks.push([x, z, r(1.5, 5), this.terrainHeight(x, z) - 0.6]);
    }
    this.scatterRocks(rocks, rng);
  }

  buildClouds() {
    const rng = seeded(555);
    for (let i = 0; i < 34; i++) {
      const material = new THREE.SpriteMaterial({ map: cloudTexture(i % 6), transparent: true, depthWrite: false, fog: false, opacity: 0.92 });
      this.cloudMats.push(material);
      const s = new THREE.Sprite(material);
      const w = 70 + rng() * 90;
      s.scale.set(w, w * (0.45 + rng() * 0.2), 1);
      s.position.set(-600 + rng() * 1200, 90 + rng() * 70, -600 + rng() * 1200);
      s.userData.speed = 2 + rng() * 3;
      this.clouds.push(s);
      this.group.add(s);
    }
  }

  update(dt, t) {
    for (const c of this.clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 650) c.position.x = -650;
    }
    if (this.boat) this.boat.position.y = 0.05 + Math.sin(t * 1.3) * 0.04;
    const cam = this.game.camera.position;
    this.waterTick = (this.waterTick || 0) + 1;
    if (Math.hypot(cam.x - LAKE.x, cam.z - LAKE.z) < 170 && this.waterTick % 2 === 0) this.updateWater(t);
    if (cam.x * cam.x + cam.z * cam.z < 120 * 120) this.fountain.userData.update(dt);
  }
}
