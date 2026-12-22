import * as THREE from 'three';
import { box, mat } from './builders.js';
import { makeHuman, updateHuman } from './characters.js';
import { SWIM_DEPTH } from './data.js';
import { lerpAngle } from './utils.js';
import { sfx } from './audio.js';
import { nameLabel } from './remote.js';

export class Player {
  constructor(game) {
    this.game = game;
    this.mesh = makeHuman(game.state.avatar, { look: game.state.look });
    game.scene.add(this.mesh);
    this.pos = this.mesh.position;
    this.prev = new THREE.Vector3();
    this.dir = new THREE.Vector3(0, 0, -1);
    this.radius = 0.38;
    this.speed = 0;
    this.carrying = false;
    this.fishingPose = false;
    this.swimming = false;
    this.t = 0;

    this.box = new THREE.Group();
    this.box.add(box(0.5, 0.4, 0.4, mat(0xc49a6c), 0, 0, 0));
    this.box.add(box(0.52, 0.07, 0.42, mat(0xe8d9b5), 0, 0.08, 0));
    this.box.position.set(0, 1.08, 0.42);
    this.box.visible = false;
    this.mesh.add(this.box);

    this.ripple = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.75, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }),
    );
    this.ripple.rotation.x = -Math.PI / 2;
    this.ripple.visible = false;
    game.world.group.add(this.ripple);
  }

  setName(name) {
    if (this.label) this.mesh.remove(this.label);
    this.label = nameLabel(name, true);
    this.mesh.add(this.label);
  }

  setCarrying(v) {
    this.carrying = v;
  }

  update(dt, input, camYaw, colliders, env, canMove) {
    this.t += dt;
    let mx = 0;
    let mz = 0;
    if (canMove) {
      if (input.key('KeyW') || input.key('ArrowUp')) mz += 1;
      if (input.key('KeyS') || input.key('ArrowDown')) mz -= 1;
      if (input.key('KeyA') || input.key('ArrowLeft')) mx -= 1;
      if (input.key('KeyD') || input.key('ArrowRight')) mx += 1;
    }
    const len = Math.hypot(mx, mz);
    const run = (input.key('ShiftLeft') || input.key('ShiftRight')) && (this.swimming || this.game.needs.canRun);
    const maxSpeed = this.swimming ? (run ? 4.2 : 2.6) : run ? 7 : 3.2;
    this.speed += ((len > 0 ? maxSpeed : 0) - this.speed) * Math.min(1, dt * 10);
    this.prev.copy(this.pos);

    if (len > 0) {
      mx /= len;
      mz /= len;
      const fx = -Math.sin(camYaw);
      const fz = -Math.cos(camYaw);
      const rx = Math.cos(camYaw);
      const rz = -Math.sin(camYaw);
      this.dir.set(fx * mz + rx * mx, 0, fz * mz + rz * mx);
      this.mesh.rotation.y = lerpAngle(this.mesh.rotation.y, Math.atan2(this.dir.x, this.dir.z), 1 - Math.exp(-dt * 12));
    }
    if (this.speed > 0.01) {
      this.pos.x += this.dir.x * this.speed * dt;
      this.pos.z += this.dir.z * this.speed * dt;
    }

    colliders.resolve(this.pos, this.radius, this.prev);

    const onDock = env ? env.onDock(this.pos.x, this.pos.z) : false;
    const depth = env && !onDock ? env.waterDepth(this.pos.x, this.pos.z) : 0;
    const wasSwimming = this.swimming;
    this.swimming = depth > 0.55;
    if (this.swimming && !wasSwimming) {
      sfx.splash();
      if (!this.game.state.swamOnce) {
        this.game.state.swamOnce = true;
        this.game.ui.toast('Yüzüyorsun! Shift ile daha hızlı yüzebilirsin.', 'info');
      }
    } else if (!this.swimming && wasSwimming) {
      sfx.splash();
    }
    const moving = this.speed > 0.15;
    const targetY = onDock ? 0.32 : -depth * (this.swimming && moving ? 1.0 : SWIM_DEPTH);
    this.pos.y += (targetY - this.pos.y) * Math.min(1, dt * 6);

    this.box.visible = this.carrying && !this.swimming;
    updateHuman(this.mesh, dt, {
      speed: this.speed,
      run,
      swim: this.swimming,
      carrying: this.carrying,
      fishing: this.fishingPose,
    });

    this.ripple.visible = depth > 0.2 && !!env;
    if (this.ripple.visible) {
      const k = (this.t * (moving ? 1.6 : 0.8)) % 1;
      this.ripple.position.set(this.pos.x, 0.09, this.pos.z);
      this.ripple.scale.setScalar(0.8 + k * 1.4);
      this.ripple.material.opacity = 0.45 * (1 - k);
    }
  }
}
