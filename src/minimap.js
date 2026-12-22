import { LAKE, DOCK, WORLD_HALF, RING, CAR_LOT, KIOSK } from './data.js';
import { PLAZA_R, ROUND_R } from './world.js';

const HALF = WORLD_HALF + 5;
const PX = 3;
const VIEW = 150;
const POI = {
  shop: { fill: '#facc15', text: '#3b2f00' },
  sale: { fill: '#fb923c', text: '#3b1400' },
  owned: { fill: '#22c55e', text: '#052e16' },
  rented: { fill: '#60a5fa', text: '#082f49' },
  npc: { fill: '#e2e8f0', text: '#334155' },
  bus: { fill: '#2563eb', text: '#ffffff' },
  kiosk: { fill: '#d97706', text: '#ffffff' },
};

export class Minimap {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.game = game;
    this.size = canvas.width;
    this.bg = document.createElement('canvas');
    this.bg.width = this.bg.height = HALF * 2 * PX;
    this.dirty = true;
    this.rotate = true;
  }

  m(v) {
    return (v + HALF) * PX;
  }

  drawStatic() {
    const c = this.bg.getContext('2d');
    const s = PX;
    const world = this.game.world;
    const grad = c.createLinearGradient(0, 0, this.bg.width, this.bg.height);
    grad.addColorStop(0, '#6aa84f');
    grad.addColorStop(1, '#558f3e');
    c.fillStyle = grad;
    c.fillRect(0, 0, this.bg.width, this.bg.height);

    c.fillStyle = '#4a8a37';
    c.fillRect(this.m(43), this.m(-71), 28 * s, 31 * s);
    c.fillStyle = '#e3d3a1';
    c.beginPath();
    c.arc(this.m(LAKE.x), this.m(LAKE.z), (LAKE.r + 3) * s, 0, Math.PI * 2);
    c.fill();
    const lg = c.createRadialGradient(this.m(LAKE.x), this.m(LAKE.z), 2, this.m(LAKE.x), this.m(LAKE.z), LAKE.r * s);
    lg.addColorStop(0, '#1f6fb5');
    lg.addColorStop(1, '#4fa7e0');
    c.fillStyle = lg;
    c.beginPath();
    c.arc(this.m(LAKE.x), this.m(LAKE.z), LAKE.r * s, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#a47148';
    c.fillRect(this.m(DOCK.x2), this.m(DOCK.z - 1.3), (DOCK.x1 - DOCK.x2) * s, 2.6 * s);

    // Kaldırımlar + yollar
    const road = (x, z, w, d, col) => {
      c.fillStyle = col;
      c.fillRect(this.m(x - w / 2), this.m(z - d / 2), w * s, d * s);
    };
    road(0, 0, RING * 2, 11, '#cfc8bb');
    road(0, 0, 11, RING * 2, '#cfc8bb');
    for (const k of [-1, 1]) {
      road(0, k * RING, RING * 2 + 8, 8, '#555a63');
      road(k * RING, 0, 8, RING * 2 + 8, '#555a63');
    }
    road(0, 0, RING * 2, 8, '#555a63');
    road(0, 0, 8, RING * 2, '#555a63');
    c.strokeStyle = 'rgba(255,255,255,0.55)';
    c.setLineDash([3 * s, 3 * s]);
    c.lineWidth = 1;
    c.beginPath();
    for (const k of [-1, 0, 1]) {
      c.moveTo(this.m(-RING), this.m(k * RING));
      c.lineTo(this.m(RING), this.m(k * RING));
      c.moveTo(this.m(k * RING), this.m(-RING));
      c.lineTo(this.m(k * RING), this.m(RING));
    }
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = '#555a63';
    c.beginPath();
    c.arc(this.m(0), this.m(0), ROUND_R * s, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#e7dcc8';
    c.beginPath();
    c.arc(this.m(0), this.m(0), PLAZA_R * s, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#5fb3e6';
    c.beginPath();
    c.arc(this.m(0), this.m(0), 3.2 * s, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#8a8f99';
    c.fillRect(this.m(CAR_LOT.x - 9), this.m(CAR_LOT.z - 8), 18 * s, 16 * s);

    c.fillStyle = '#2f6b2a';
    for (const t of world.treeSpots) {
      c.beginPath();
      c.arc(this.m(t.x), this.m(t.z), 1.6 * s * t.s, 0, Math.PI * 2);
      c.fill();
    }

    const st = this.game.state;
    for (const it of world.mapItems) {
      let type = it.type;
      if (type === 'sale' && st.ownedHouses.includes(it.id)) type = st.rentals[it.id] ? 'rented' : 'owned';
      const col = POI[type] || POI.npc;
      if (type === 'bus' || type === 'kiosk') continue;
      c.fillStyle = 'rgba(0,0,0,0.25)';
      c.fillRect(this.m(it.x - it.w / 2) + 2, this.m(it.z - it.d / 2) + 2, it.w * s, it.d * s);
      c.fillStyle = type === 'npc' ? '#d6d3cd' : col.fill;
      c.fillRect(this.m(it.x - it.w / 2), this.m(it.z - it.d / 2), it.w * s, it.d * s);
      c.strokeStyle = 'rgba(0,0,0,0.35)';
      c.strokeRect(this.m(it.x - it.w / 2), this.m(it.z - it.d / 2), it.w * s, it.d * s);
    }
    this.dirty = false;
  }

  // Simgeler dönmesin diye statik katmandan ayrı çizilir
  pois(c, toS, scale) {
    const world = this.game.world;
    const st = this.game.state;
    c.font = `700 ${Math.round(9 * scale)}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const it of world.mapItems) {
      let type = it.type;
      if (type === 'npc') continue;
      if (type === 'sale' && st.ownedHouses.includes(it.id)) type = st.rentals[it.id] ? 'rented' : 'owned';
      const col = POI[type];
      const [x, y] = toS(it.x, it.z);
      if (x < -10 || y < -10 || x > c.canvas.width + 10 || y > c.canvas.height + 10) continue;
      const r = 7 * scale;
      c.fillStyle = col.fill;
      c.strokeStyle = 'rgba(0,0,0,0.6)';
      c.lineWidth = 1.2;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = col.text;
      const text = type === 'owned' || type === 'rented' ? '⌂' : type === 'sale' ? '$' : it.short || '';
      c.fillText(text, x, y + 0.5);
    }
  }

  markers(c, toS, scale, t, clampR = null, center = null) {
    const g = this.game;
    const dot = (x, y, r, fill, stroke = '#fff') => {
      c.fillStyle = fill;
      c.strokeStyle = stroke;
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    };
    const tr = g.traffic;
    if (tr) {
      c.fillStyle = '#e5e7eb';
      for (const car of tr.cars) {
        const [x, y] = toS(car.mesh.position.x, car.mesh.position.z);
        c.fillRect(x - 1.5 * scale, y - 1.5 * scale, 3 * scale, 3 * scale);
      }
      for (const b of tr.buses) {
        const [x, y] = toS(b.mesh.position.x, b.mesh.position.z);
        c.fillStyle = '#2563eb';
        c.strokeStyle = '#fff';
        c.lineWidth = 1.2;
        c.fillRect(x - 4 * scale, y - 4 * scale, 8 * scale, 8 * scale);
        c.strokeRect(x - 4 * scale, y - 4 * scale, 8 * scale, 8 * scale);
      }
    }
    for (const car of g.state.cars) {
      if (g.vehicles.driving?.rec.uid === car.uid) continue;
      const [x, y] = toS(car.x, car.z);
      c.fillStyle = '#60a5fa';
      c.strokeStyle = '#0b2545';
      c.lineWidth = 1;
      c.fillRect(x - 3 * scale, y - 3 * scale, 6 * scale, 6 * scale);
      c.strokeRect(x - 3 * scale, y - 3 * scale, 6 * scale, 6 * scale);
    }
    for (const r of g.remotes.map.values()) dot(...toS(r.human.position.x, r.human.position.z), 3.5 * scale, '#22d3ee');
    for (const m of g.muggers.list) if (m.mesh.visible) dot(...toS(m.mesh.position.x, m.mesh.position.z), 3.5 * scale, '#ef4444', '#000');
    const partner = g.state.partner && g.social.person(g.state.partner);
    if (partner?.mesh?.visible && !partner.indoor) dot(...toS(partner.mesh.position.x, partner.mesh.position.z), 3.5 * scale, '#ec4899');

    // Hedefler: görüş dışındaysa kenarda ok + mesafe
    const ob = g.objectives;
    const p = g.player.pos;
    const [px, py] = toS(p.x, p.z);
    ob.list.forEach((o, i) => {
      const primary = i === 0;
      const col = ob.color(o.kind);
      let [x, y] = toS(o.x, o.z);
      if (clampR != null) {
        const dx = x - center[0];
        const dy = y - center[1];
        const d = Math.hypot(dx, dy);
        if (d > clampR) {
          const ux = dx / d;
          const uy = dy / d;
          x = center[0] + ux * clampR;
          y = center[1] + uy * clampR;
          c.save();
          c.translate(x, y);
          c.rotate(Math.atan2(uy, ux));
          c.fillStyle = col;
          c.strokeStyle = '#111';
          c.lineWidth = 1.2;
          c.beginPath();
          const k = primary ? 1.25 : 0.85;
          c.moveTo(7 * k, 0);
          c.lineTo(-5 * k, 6 * k);
          c.lineTo(-5 * k, -6 * k);
          c.closePath();
          c.fill();
          c.stroke();
          c.restore();
          if (primary) {
            const dist = Math.round(Math.hypot(o.x - p.x, o.z - p.z));
            c.font = '700 10px system-ui, sans-serif';
            c.textAlign = 'center';
            c.fillStyle = '#fff';
            c.strokeStyle = 'rgba(0,0,0,0.8)';
            c.lineWidth = 3;
            const tx = x - (dx / d) * 16;
            const ty = y - (dy / d) * 14;
            c.strokeText(`${dist}m`, tx, ty);
            c.fillText(`${dist}m`, tx, ty);
          }
          return;
        }
      }
      if (primary) {
        c.save();
        c.setLineDash([4, 4]);
        c.strokeStyle = col;
        c.globalAlpha = 0.8;
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(x, y);
        c.stroke();
        c.restore();
      }
      const pulse = primary ? 1 + Math.sin(t * 6) * 0.25 : 1;
      dot(x, y, (primary ? 6 : 4) * scale * pulse, col, '#111');
      if (primary) {
        c.fillStyle = '#111';
        c.font = `800 ${Math.round(8 * scale)}px system-ui`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('!', x, y + 0.5);
      }
    });

    const rot = g.player.mesh.rotation.y;
    c.save();
    c.translate(px, py);
    c.rotate(Math.atan2(Math.cos(rot), Math.sin(rot)) + (this.curRot || 0));
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#111';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(8 * scale, 0);
    c.lineTo(-5 * scale, 6 * scale);
    c.lineTo(-2 * scale, 0);
    c.lineTo(-5 * scale, -6 * scale);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
  }

  draw(t) {
    if (this.dirty) this.drawStatic();
    const c = this.ctx;
    const g = this.game;
    const p = g.player.pos;
    const S = this.size;
    const R = S / 2;
    const k = S / VIEW;
    const yaw = this.rotate ? g.camRig.yaw : 0;
    this.curRot = yaw;
    const cs = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const toS = (x, z) => {
      const dx = (x - p.x) * k;
      const dz = (z - p.z) * k;
      return [R + dx * cs - dz * sn, R + dx * sn + dz * cs];
    };
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath();
    c.arc(R, R, R - 1, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = '#3f6e33';
    c.fillRect(0, 0, S, S);
    c.translate(R, R);
    c.rotate(yaw);
    const span = VIEW * 1.45;
    c.drawImage(this.bg, this.m(p.x - span / 2), this.m(p.z - span / 2), span * PX, span * PX, (-span / 2) * k, (-span / 2) * k, span * k, span * k);
    c.setTransform(1, 0, 0, 1, 0, 0);
    this.pois(c, toS, 0.95);
    this.markers(c, toS, 1, t, R - 12, [R, R]);
    c.restore();
    // Çerçeve ve pusula
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(R, R, R - 2, 0, Math.PI * 2);
    c.stroke();
    const nd = toS(p.x, p.z - 1000);
    const ndx = nd[0] - R;
    const ndy = nd[1] - R;
    const nl = Math.hypot(ndx, ndy) || 1;
    const qx = R + (ndx / nl) * (R - 10);
    const qy = R + (ndy / nl) * (R - 10);
    c.fillStyle = '#ef4444';
    c.beginPath();
    c.arc(qx, qy, 8, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#fff';
    c.font = '800 10px system-ui';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('K', qx, qy + 0.5);
  }

  drawFull(canvas) {
    if (this.dirty) this.drawStatic();
    const c = canvas.getContext('2d');
    const S = canvas.width;
    c.drawImage(this.bg, 0, 0, S, S);
    const k = S / (HALF * 2);
    const toS = (x, z) => [(x + HALF) * k, (z + HALF) * k];
    this.curRot = 0;
    this.pois(c, toS, 1.2);
    this.markers(c, toS, 1.3, performance.now() / 1000);
  }

  // Büyük haritada tıklanan noktayı dünya koordinatına çevirir
  toWorld(canvas, ev) {
    const r = canvas.getBoundingClientRect();
    const x = ((ev.clientX - r.left) / r.width) * HALF * 2 - HALF;
    const z = ((ev.clientY - r.top) / r.height) * HALF * 2 - HALF;
    return { x, z };
  }
}
