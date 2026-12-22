import * as THREE from 'three';
import { makeHuman, updateHuman } from './characters.js';
import { rand, pick, lerpAngle, isNight, seeded, shuffle } from './utils.js';

const LANE = 4.7;
const RADIUS = 0.35;
const COUNT = 16;

export class Villagers {
  constructor(game, parent) {
    this.game = game;
    this.parent = parent;
    this.list = [];
    const rng = seeded(77);
    const people = game.social.roster.filter((p) => p.home).sort(() => rng() - 0.5).slice(0, COUNT);
    for (const p of people) {
      const mesh = makeHuman(p.kind, { top: p.top, bottom: p.bottom, hat: p.hat, look: p.look });
      parent.add(mesh);
      p.mesh = mesh;
      p.indoor = false;
      const v = {
        p,
        mesh,
        axis: Math.random() < 0.5 ? 'x' : 'z',
        lane: pick([-LANE, LANE]),
        target: new THREE.Vector3(),
        prev: new THREE.Vector3(),
        wait: rand(0, 2),
        maxSpeed: rand(1.25, 1.7) * (p.elder ? 0.75 : 1),
        speed: 0,
        state: 'walk',
        stop: null,
        dest: null,
      };
      const along = rand(-130, 130);
      if (v.axis === 'x') mesh.position.set(along, 0, v.lane);
      else mesh.position.set(v.lane, 0, along);
      this.chooseTarget(v);
      v.col = { position: mesh.position, radius: RADIUS, active: true, ped: v };
      this.list.push(v);
      game.world.colliders.dynamic.push(v.col);
      game.world.addInteract(
        mesh.position, 2.2,
        () => `Konuş: ${p.name} · ${game.social.statusLabel(p.id)}`,
        () => game.social.openTalk(p.id),
        () => mesh.visible && v.state !== 'bus' && !game.vehicles.driving,
      );
    }
  }

  chooseTarget(v) {
    const p = v.mesh.position;
    const g = this.game;
    // Bazen otobüse binmek için aynı kaldırımdaki durağa yürür
    if (g.traffic && Math.random() < 0.22) {
      const stops = g.world.busStops.filter((s) => (v.axis === 'x' ? s.nx === 0 && Math.sign(s.wait.z) === Math.sign(v.lane) : s.nz === 0 && Math.sign(s.wait.x) === Math.sign(v.lane)));
      const near = stops.filter((s) => s.wait.distanceTo(p) < 90 && s.wait.distanceTo(p) > 4);
      if (near.length) {
        const s = pick(near);
        v.state = 'toStop';
        v.stop = s;
        v.target.copy(s.wait).add(new THREE.Vector3(rand(-1.4, 1.4) * Math.abs(s.nz), 0, rand(-1.4, 1.4) * Math.abs(s.nx)));
        return;
      }
    }
    const nearCenter = Math.abs(v.axis === 'x' ? p.x : p.z) < 9;
    if (nearCenter && Math.random() < 0.5) {
      v.axis = v.axis === 'x' ? 'z' : 'x';
      v.lane = pick([-LANE, LANE]);
    }
    const along = Math.random() < 0.35 ? rand(-7, 7) : rand(-140, 140);
    if (v.axis === 'x') v.target.set(along, 0, v.lane);
    else v.target.set(v.lane, 0, along);
  }

  // Otobüs durağa yanaşınca: inecekler iner, bekleyenler biner
  busArrived(bus, stop) {
    const seats = bus.passengers;
    for (const v of [...seats]) {
      if (v.dest !== stop) continue;
      seats.splice(seats.indexOf(v), 1);
      bus.mesh.remove(v.mesh);
      this.parent.add(v.mesh);
      v.mesh.position.copy(stop.wait);
      v.mesh.rotation.y = Math.atan2(stop.nx, stop.nz);
      v.state = 'walk';
      v.wait = rand(0.3, 1.5);
      v.axis = stop.nx === 0 ? 'x' : 'z';
      v.lane = stop.nx === 0 ? Math.sign(stop.wait.z) * LANE : Math.sign(stop.wait.x) * LANE;
      v.col.active = true;
      this.chooseTarget(v);
      if (v.state === 'toStop') {
        v.state = 'walk';
        const along = rand(-140, 140);
        if (v.axis === 'x') v.target.set(along, 0, v.lane);
        else v.target.set(v.lane, 0, along);
      }
    }
    for (const v of this.list) {
      if (v.state !== 'waitBus' || v.stop !== stop || seats.length >= 10) continue;
      const others = this.game.world.busStops.filter((s) => s !== stop);
      v.dest = pick(others);
      v.state = 'bus';
      v.col.active = false;
      this.parent.remove(v.mesh);
      bus.mesh.add(v.mesh);
      const i = seats.length;
      v.mesh.position.set(i % 2 ? 0.25 : -0.25, 0.55, -3.5 + Math.floor(i / 2) * 1.5);
      v.mesh.rotation.set(0, 0, 0);
      v.speed = 0;
      seats.push(v);
    }
  }

  update(dt) {
    const g = this.game;
    const home = isNight(g.state.minutes);
    for (const v of this.list) {
      if (v.state === 'bus') continue;
      v.mesh.visible = !home && !v.p.away;
      v.col.active = !home && !v.p.away;
    }
    const player = g.player;
    const cols = g.world.colliders;
    const talkId = g.ui.modalId === 'talk' ? g.social.talking : null;
    for (const v of this.list) {
      const p = v.mesh.position;
      if (v.state === 'bus') {
        const lod = g.humanLod(v.mesh.getWorldPosition(this.tmp || (this.tmp = new THREE.Vector3())));
        if (lod >= 0) updateHuman(v.mesh, dt, { speed: 0, lod: Math.max(1, lod) });
        continue;
      }
      if (home || v.p.away) continue;
      const lod = g.humanLod(p);
      v.prev.copy(p);
      let want = 0;
      let dirX = 0;
      let dirZ = 0;
      if (talkId === v.p.id) {
        v.mesh.rotation.y = lerpAngle(v.mesh.rotation.y, Math.atan2(player.pos.x - p.x, player.pos.z - p.z), 1 - Math.exp(-dt * 6));
      } else if (v.p.fleeing > 0) {
        v.p.fleeing -= dt;
        const ax = v.axis === 'x';
        const away = Math.sign((ax ? p.x - player.pos.x : p.z - player.pos.z)) || 1;
        dirX = ax ? away : 0;
        dirZ = ax ? 0 : away;
        want = 4.2;
      } else if (v.state === 'waitBus') {
        const s = v.stop;
        v.mesh.rotation.y = lerpAngle(v.mesh.rotation.y, Math.atan2(-s.nx, -s.nz), 1 - Math.exp(-dt * 3));
      } else if (v.wait > 0) {
        v.wait -= dt;
      } else {
        let dx = v.target.x - p.x;
        let dz = v.target.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.35) {
          if (v.state === 'toStop') {
            v.state = 'waitBus';
          } else {
            v.wait = rand(0.5, 3.5);
            this.chooseTarget(v);
          }
        } else {
          dx /= d;
          dz /= d;
          let blocked = false;
          let sx = 0;
          let sz = 0;
          // Önündekilerden kaçın (yayalar, oyuncu)
          for (const o of this.list) {
            if (o === v || o.state === 'bus') continue;
            const ox = o.mesh.position.x - p.x;
            const oz = o.mesh.position.z - p.z;
            if (Math.abs(ox) > 2.2 || Math.abs(oz) > 2.2) continue;
            const od = Math.hypot(ox, oz);
            const ahead = (ox * dx + oz * dz) / (od || 1);
            if (od > 2.2 || ahead < 0.3) continue;
            const side = ox * -dz + oz * dx > 0 ? -1 : 1;
            const w = (2.2 - od) / 2.2;
            sx += -dz * side * w * 1.6;
            sz += dx * side * w * 1.6;
          }
          const px = player.pos.x - p.x;
          const pz = player.pos.z - p.z;
          const pd = Math.hypot(px, pz);
          if (pd < 1.1 && (px * dx + pz * dz) / (pd || 1) > 0.3 && !g.inside) blocked = true;
          if (!blocked) {
            dirX = dx + sx;
            dirZ = dz + sz;
            want = v.maxSpeed;
          }
        }
      }
      if (want > 0) {
        const ml = Math.hypot(dirX, dirZ) || 1;
        p.x += (dirX / ml) * v.speed * dt;
        p.z += (dirZ / ml) * v.speed * dt;
        v.mesh.rotation.y = lerpAngle(v.mesh.rotation.y, Math.atan2(dirX, dirZ), 1 - Math.exp(-dt * 8));
      }
      cols.resolve(p, RADIUS, v.prev);
      if (!g.inside) {
        const ox = p.x - player.pos.x;
        const oz = p.z - player.pos.z;
        const min = RADIUS + player.radius;
        const od = Math.hypot(ox, oz);
        if (od < min && od > 1e-4) {
          p.x += (ox / od) * (min - od);
          p.z += (oz / od) * (min - od);
        }
      }
      v.speed += (want - v.speed) * Math.min(1, dt * 6);
      v.mesh.visible = lod >= 0;
      if (lod >= 0) updateHuman(v.mesh, dt, { speed: v.speed, run: want > 3, lod });
    }
  }
}
