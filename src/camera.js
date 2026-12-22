import * as THREE from 'three';
import { clamp } from './utils.js';

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0;
    this.pitch = 0.5;
    this.dist = 12;
    this.curDist = 12;
    this.target = new THREE.Vector3();
    this.interior = false;
    this.saved = null;
  }

  setInterior(on) {
    if (on && !this.interior) {
      this.saved = { yaw: this.yaw, pitch: this.pitch, dist: this.dist };
      this.yaw = Math.PI / 4;
      this.pitch = 0.9;
      this.dist = 13;
    } else if (!on && this.interior && this.saved) {
      Object.assign(this, this.saved);
    }
    this.interior = on;
  }

  snap(focus) {
    this.target.copy(focus);
    this.curDist = this.dist;
  }

  update(dt, focus, input, allowInput, blocksView) {
    if (allowInput) {
      if (!this.interior && input.mouse.left) {
        this.yaw -= input.mouse.dx * 0.005;
        this.pitch = clamp(this.pitch + input.mouse.dy * 0.004, 0.12, 1.35);
      }
      if (input.wheel) {
        this.dist = clamp(this.dist * (1 + input.wheel * 0.0012), this.interior ? 6 : 5, this.interior ? 26 : 32);
      }
    }
    this.target.lerp(focus, 1 - Math.exp(-dt * 8));

    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const t = this.target;
    const at = (d) => [t.x + Math.sin(this.yaw) * cp * d, t.y + 1.4 + sp * d, t.z + Math.cos(this.yaw) * cp * d];

    let d = this.dist;
    if (blocksView) {
      while (d > 2.5 && blocksView(...at(d))) d -= 0.4;
    }
    this.curDist = d < this.curDist ? d : this.curDist + (d - this.curDist) * Math.min(1, dt * 3);

    this.camera.position.set(...at(this.curDist));
    this.camera.lookAt(t.x, t.y + 1.4, t.z);
  }
}
