import * as THREE from 'three';
import { randomLook, makeHuman, updateHuman } from './characters.js';
import { isNight, rand, lerpAngle, formatMoney } from './utils.js';
import { sfx } from './audio.js';

const CHASE_SPEED = 4.3;
const FLEE_SPEED = 6.5;
const RADIUS = 0.38;

export class Muggers {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.timer = 15;
    this.tmp = new THREE.Vector3();
  }

  get night() {
    return isNight(this.game.state.minutes);
  }

  update(dt) {
    const g = this.game;
    const night = this.night && !g.inside;
    if (night && !this.list.length && !g.vehicles.driving && !g.player.swimming) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = rand(30, 50);
        if (Math.random() < 0.6) this.spawnGroup();
      }
    }
    const pp = g.player.pos;
    const safe = !!(g.inside || g.riding || g.vehicles.driving || g.player.swimming);
    for (const m of [...this.list]) {
      const p = m.mesh.position;
      const dx = pp.x - p.x;
      const dz = pp.z - p.z;
      const d = Math.hypot(dx, dz);
      m.t += dt;
      let speed = 0;
      let dirX = 0;
      let dirZ = 0;
      if (m.mode === 'chase') {
        if (!night || m.t > 40) m.mode = 'flee';
        else if (safe) {
          m.wait += dt;
          if (m.wait > 6) m.mode = 'flee';
        } else {
          m.wait = 0;
          if (d < 1.15) this.rob();
          else {
            speed = CHASE_SPEED;
            dirX = dx / d;
            dirZ = dz / d;
          }
        }
      }
      if (m.mode === 'flee') {
        speed = FLEE_SPEED;
        dirX = -dx / (d || 1);
        dirZ = -dz / (d || 1);
        if (d > 50) {
          this.despawn(m);
          continue;
        }
      }
      if (speed) {
        const prevX = p.x;
        const prevZ = p.z;
        p.x += dirX * speed * dt;
        p.z += dirZ * speed * dt;
        g.world.colliders.resolve(p, RADIUS, p);
        if (g.world.waterDepth(p.x, p.z) > 0.2) {
          p.x = prevX;
          p.z = prevZ;
          speed = 0;
        }
        m.mesh.rotation.y = lerpAngle(m.mesh.rotation.y, Math.atan2(dirX, dirZ), 1 - Math.exp(-dt * 10));
      } else if (d > 0.1) {
        m.mesh.rotation.y = lerpAngle(m.mesh.rotation.y, Math.atan2(dx, dz), 1 - Math.exp(-dt * 6));
      }
      m.speed += (speed - m.speed) * Math.min(1, dt * 8);
      updateHuman(m.mesh, dt, { speed: m.speed, run: m.speed > 4 });
    }
  }

  spawnGroup() {
    const g = this.game;
    const pp = g.player.pos;
    const n = g.state.money > 800 && Math.random() < 0.5 ? 2 : 1;
    let placed = 0;
    for (let tries = 0; tries < 40 && placed < n; tries++) {
      const a = Math.random() * Math.PI * 2;
      const d = rand(24, 34);
      const x = pp.x + Math.cos(a) * d;
      const z = pp.z + Math.sin(a) * d;
      const test = this.tmp.set(x, 0, z);
      g.world.colliders.resolve(test, RADIUS, test);
      if (Math.hypot(test.x - x, test.z - z) > 0.01 || g.world.waterDepth(x, z) > 0) continue;
      const kind = Math.random() < 0.8 ? (Math.random() < 0.5 ? 'male' : 'male2') : 'female2';
      const mesh = makeHuman(kind, { top: 0x151515, bottom: 0x1c1c22, hat: 0x111111, look: randomLook(Math.random, kind) });
      mesh.position.set(x, 0, z);
      g.world.group.add(mesh);
      const m = { mesh, mode: 'chase', t: 0, wait: 0, speed: 0, col: { position: mesh.position, radius: RADIUS } };
      g.world.colliders.dynamic.push(m.col);
      this.list.push(m);
      placed++;
    }
    if (placed) {
      sfx.alarm();
      g.ui.toast(
        placed > 1 ? 'Karanlıkta serseriler sana doğru geliyor! Koş, arabana bin ya da eve gir!' : 'Bir serseri seni gözüne kestirdi! Kaçmak için Shift ile koş!',
        'error',
        5000,
      );
    }
  }

  rob() {
    const g = this.game;
    const st = g.state;
    const cash = st.money;
    if (cash <= 0) {
      g.ui.toast('Serseriler cebini boş bulunca söylenerek gitti.', 'warn', 4000);
    } else {
      const amount = Math.min(cash, Math.max(15, Math.round(cash * rand(0.25, 0.45))));
      st.money -= amount;
      g.economy.record(-amount, 'ceza', 'Serseriler soydu');
      st.stats.robbed = (st.stats.robbed || 0) + amount;
      g.ui.setMoney(st.money);
      sfx.fail();
      g.ui.toast(`Serseriler ${formatMoney(amount)} KD'ni çaldı! Paranı bankaya yatırırsan çalınamaz.`, 'error', 6000);
      g.save();
    }
    const away = new THREE.Vector3().subVectors(g.player.pos, this.list[0].mesh.position).setY(0).normalize();
    g.player.pos.addScaledVector(away, 0.6);
    for (const m of this.list) m.mode = 'flee';
  }

  despawn(m) {
    const g = this.game;
    g.world.group.remove(m.mesh);
    const dyn = g.world.colliders.dynamic;
    dyn.splice(dyn.indexOf(m.col), 1);
    this.list.splice(this.list.indexOf(m), 1);
  }

  clear() {
    for (const m of [...this.list]) this.despawn(m);
  }
}
