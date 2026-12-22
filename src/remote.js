import * as THREE from 'three';
import { makeHuman, updateHuman, playGesture } from './characters.js';
import { makeCar, animateWheels } from './vehicles.js';
import { makeLabel, disposeObject } from './builders.js';
import { lerpAngle } from './utils.js';

export function nameLabel(name, self = false) {
  const l = makeLabel(name, { height: 0.34, fontSize: 48, bg: self ? 'rgba(22,163,74,0.85)' : 'rgba(37,99,235,0.88)' });
  l.position.y = 2.15;
  return l;
}

const bubbleHolders = new Set();

export function showBubble(holder, text, ms = 6000, style = {}) {
  const old = holder.userData.bubble;
  if (old) holder.remove(old.sprite);
  const sprite = makeLabel(text.length > 46 ? `${text.slice(0, 46)}…` : text, {
    height: 0.38, fontSize: 44, bg: style.bg || 'rgba(255,255,255,0.94)', color: style.color || '#111827',
  });
  sprite.position.y = style.y ?? 2.6;
  holder.add(sprite);
  holder.userData.bubble = { sprite, until: performance.now() + ms };
  bubbleHolders.add(holder);
}

export function tickBubbles(now = performance.now()) {
  for (const h of bubbleHolders) {
    const b = h.userData.bubble;
    if (!b || now > b.until) {
      if (b) h.remove(b.sprite);
      h.userData.bubble = null;
      bubbleHolders.delete(h);
    }
  }
}

export class Remotes {
  constructor(game) {
    this.game = game;
    this.map = new Map();
    game.net.on('players', (m) => this.onPlayers(m.list));
    game.net.on('leave', (m) => this.remove(m.n));
    game.net.on('chat', (m) => this.bubble(m.n, m.text));
  }

  names() {
    return [...this.map.keys()];
  }

  onPlayers(list) {
    const me = this.game.net.displayName || this.game.net.name;
    const now = performance.now();
    for (const { n, p } of list) {
      if (n === me || !p) continue;
      let r = this.map.get(n);
      if (!r || r.avatar !== p.av || r.lookKey !== JSON.stringify(p.lk || null)) {
        if (r) this.remove(n);
        r = this.create(n, p);
      }
      r.target.set(p.x, 0, p.z);
      r.ry = p.ry;
      r.data = p;
      r.seen = now;
      const ok = JSON.stringify(p.o || {});
      if (ok !== r.outfitKey) {
        r.outfitKey = ok;
        r.human.userData.human.outfit({ top: p.o?.t ?? null, bottom: p.o?.b ?? null, hat: p.o?.h });
      }
      const carKey = p.car ? `${p.car.m}|${p.car.c}` : '';
      if (carKey !== r.carKey) {
        r.carKey = carKey;
        if (r.car) {
          this.game.world.group.remove(r.car);
          disposeObject(r.car);
          r.car = null;
        }
        if (p.car) {
          r.car = makeCar(p.car.m, p.car.c);
          r.car.position.copy(r.human.position);
          this.game.world.group.add(r.car);
        }
      }
    }
  }

  create(n, p) {
    const g = this.game;
    const human = makeHuman(p.av, { look: p.lk || null });
    human.position.set(p.x, 0, p.z);
    const label = nameLabel(n);
    human.add(label);
    g.world.group.add(human);
    const r = {
      name: n,
      avatar: p.av,
      lookKey: JSON.stringify(p.lk || null),
      human,
      label,
      car: null,
      carKey: '',
      outfitKey: '',
      target: new THREE.Vector3(p.x, 0, p.z),
      ry: p.ry,
      data: p,
      speed: 0,
      seen: performance.now(),
      col: { position: human.position, radius: 0.38, active: true },
      bubble: null,
    };
    g.world.colliders.dynamic.push(r.col);
    this.map.set(n, r);
    g.ui.toast(`${n} oyuna katıldı.`, 'info');
    return r;
  }

  remove(n) {
    const r = this.map.get(n);
    if (!r) return;
    const g = this.game;
    g.world.group.remove(r.human);
    if (r.car) g.world.group.remove(r.car);
    const dyn = g.world.colliders.dynamic;
    dyn.splice(dyn.indexOf(r.col), 1);
    this.map.delete(n);
  }

  bubble(n, text) {
    const g = this.game;
    const me = g.net.displayName || g.net.name;
    g.ui.chatLine(n, text, n === me);
    const holder = n === me ? g.player.mesh : this.map.get(n)?.human;
    if (holder) showBubble(holder, text);
    if (n === me) g.social?.onChat(text);
  }

  update(dt) {
    const now = performance.now();
    for (const r of [...this.map.values()]) {
      if (now - r.seen > 4000) {
        this.remove(r.name);
        continue;
      }
      const p = r.data;
      const h = r.human;
      const prevX = h.position.x;
      const prevZ = h.position.z;
      const k = 1 - Math.exp(-dt * 10);
      const far = h.position.distanceTo(r.target) > 15;
      if (far) h.position.copy(r.target);
      else h.position.lerp(r.target, k);
      const ty = p.car ? 0 : p.sw ? -1.05 : p.dock ? 0.32 : 0;
      h.position.y += (ty - h.position.y) * k;
      h.rotation.y = lerpAngle(h.rotation.y, r.ry, k);
      const moved = Math.hypot(h.position.x - prevX, h.position.z - prevZ) / Math.max(dt, 1e-3);
      r.speed += ((far ? 0 : moved) - r.speed) * Math.min(1, dt * 6);
      const hidden = !!p.in;
      h.visible = !hidden && !p.car;
      r.col.active = !hidden;
      r.col.radius = p.car ? 1.5 : 0.38;
      if (r.car) {
        r.car.visible = !hidden;
        r.car.position.set(h.position.x, 0, h.position.z);
        r.car.rotation.y = h.rotation.y;
        animateWheels(r.car, r.speed, p.car.st || 0, dt);
        r.label.position.y = 2.15;
        if (r.label.parent !== r.car) r.car.add(r.label);
      } else if (r.label.parent !== h) h.add(r.label);
      if (p.g && p.g !== r.gestureKey) {
        if (r.gestureKey !== undefined) playGesture(h, String(p.g).split(':')[0]);
        r.gestureKey = p.g;
      }
      if (h.visible) {
        const lod = this.game.humanLod(h.position);
        h.visible = lod >= 0;
        if (lod >= 0) updateHuman(h, dt, { speed: r.speed, run: r.speed > 4.5, swim: !!p.sw, carrying: !!p.cr, fishing: !!p.f, lod });
      }
    }
  }
}
