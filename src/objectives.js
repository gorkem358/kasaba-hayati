import * as THREE from 'three';
import { FISH_SPOT, HOUSES } from './data.js';

const COLORS = { way: '#a855f7', quest: '#facc15', delivery: '#ef4444', love: '#ec4899', need: '#38bdf8' };

export class Objectives {
  constructor(game) {
    this.game = game;
    this.waypoint = null;
    this.list = [];
    this.primary = null;
    this.timer = 0;
    this.hud = document.getElementById('objective-hud');

    this.beacon = new THREE.Group();
    this.beaconMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 60, 16, 1, true), this.beaconMat);
    pillar.position.y = 30;
    this.arrowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xfacc15, emissiveIntensity: 0.9 });
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.1, 4), this.arrowMat);
    this.arrow.rotation.x = Math.PI;
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.5, 32), this.beaconMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
    this.beacon.add(pillar, this.arrow, ring);
    this.beacon.visible = false;
    this.beacon.userData.dynamic = true;
    game.scene.add(this.beacon);
  }

  setWaypoint(x, z) {
    this.waypoint = x == null ? null : { x, z };
    this.timer = 0;
    this.game.ui.toast(x == null ? 'Hedef işareti kaldırıldı.' : 'Haritaya hedef işareti kondu. Mini haritada mor ok seni yönlendirecek.', 'info', 2500);
  }

  front(id) {
    const f = this.game.world.shopFronts[id];
    return f ? { x: f.front.x, z: f.front.z } : null;
  }

  questTarget(q) {
    const g = this.game;
    const st = g.state;
    const hasFish = Object.values(st.fish).some((n) => n > 0);
    switch (q.type) {
      case 'fish':
      case 'species':
        return { ...FISH_SPOT, label: 'İskele (balık tut)' };
      case 'apple': {
        const i = g.world.appleTrees.findIndex((_, k) => !st.applePicked.includes(k));
        const t = g.world.appleTrees[i];
        return t ? { x: t.position.x, z: t.position.z, label: 'Elma bahçesi' } : null;
      }
      case 'deliver':
        return g.delivery.active ? null : { ...this.front('kargo'), label: 'Kargo deposu' };
      case 'sell':
        return hasFish ? { ...this.front('balikci'), label: 'Balıkçı (sat)' } : { ...FISH_SPOT, label: 'İskele (önce balık tut)' };
      case 'furniture':
        return { ...this.front('mobilya'), label: 'Mobilyacı' };
      case 'earn':
        return hasFish ? { ...this.front('balikci'), label: 'Balıkçı (balık sat)' } : { ...this.front('kargo'), label: 'Kargo (teslimat işi)' };
      default:
        return null;
    }
  }

  compute() {
    const g = this.game;
    const st = g.state;
    const out = [];
    if (this.waypoint) out.push({ ...this.waypoint, label: 'İşaretli hedef', kind: 'way' });
    const a = g.delivery.active;
    if (a) out.push({ x: a.dest.mailbox.x, z: a.dest.mailbox.z, label: `Teslimat: ${a.dest.owner}`, kind: 'delivery', noBeacon: true });
    if (st.guest && st.partner === st.guest) {
      const home = st.ownedHouses.find((h) => !st.rentals[h]);
      const rec = home && g.world.saleHouses[home];
      if (rec) out.push({ x: rec.front.x, z: rec.front.z, label: `${g.social.person(st.guest).name} evinde bekliyor`, kind: 'love' });
    }
    for (const q of st.quests) {
      if (q.done) continue;
      const t = this.questTarget(q);
      if (t && t.x != null) out.push({ ...t, label: `${t.label} · ${q.text}`, kind: 'quest' });
    }
    const n = st.needs;
    if (n.hunger < 25) out.push({ ...this.front('lokanta'), label: 'Acıktın: Lokanta', kind: 'need' });
    else if (n.energy < 25) {
      const home = st.ownedHouses.find((h) => !st.rentals[h]);
      const rec = home && g.world.saleHouses[home];
      out.push(rec ? { x: rec.front.x, z: rec.front.z, label: 'Yorgunsun: Evinde uyu', kind: 'need' } : { x: 4, z: 4, label: 'Yorgunsun: Meydandaki banklar', kind: 'need' });
    }
    // Aynı türden en yakını öne al
    const p = g.player.pos;
    for (const o of out) o.d = Math.hypot(o.x - p.x, o.z - p.z);
    const order = ['way', 'delivery', 'love', 'need', 'quest'];
    out.sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind) || x.d - y.d);
    this.list = out;
    this.primary = out[0] || null;
  }

  update(dt, t) {
    const g = this.game;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.4;
      if (this.waypoint && Math.hypot(this.waypoint.x - g.player.pos.x, this.waypoint.z - g.player.pos.z) < 6) {
        this.waypoint = null;
        g.ui.toast('Hedefe ulaştın!', 'success', 2000);
      }
      this.compute();
      this.renderHud();
    }
    const o = this.primary;
    const show = !!o && !o.noBeacon && !g.inside;
    this.beacon.visible = show;
    if (show) {
      const col = COLORS[o.kind];
      this.beaconMat.color.set(col);
      this.arrowMat.color.set(col);
      this.arrowMat.emissive.set(col);
      this.beacon.position.set(o.x, 0, o.z);
      this.arrow.position.y = 4 + Math.sin(t * 3) * 0.4;
      this.arrow.rotation.y += dt * 2;
    }
  }

  renderHud() {
    const o = this.primary;
    const g = this.game;
    if (!o || g.inside) {
      this.hud.classList.add('hidden');
      return;
    }
    const d = Math.round(Math.hypot(o.x - g.player.pos.x, o.z - g.player.pos.z));
    const p = g.player.pos;
    const ang = Math.atan2(o.x - p.x, o.z - p.z);
    const rel = ang - (g.camRig.yaw + Math.PI);
    const deg = (-rel * 180) / Math.PI;
    this.hud.innerHTML = `<span class="obj-arrow" style="transform:rotate(${deg}deg);color:${COLORS[o.kind]}">▲</span><span><b>${o.label}</b><br><span class="muted">${d < 1000 ? `${d} m` : `${(d / 1000).toFixed(1)} km`}</span></span>`;
    this.hud.classList.remove('hidden');
  }

  houseName(id) {
    return HOUSES.find((h) => h.id === id)?.name;
  }

  color(kind) {
    return COLORS[kind];
  }
}
