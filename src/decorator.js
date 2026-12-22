import * as THREE from 'three';
import { makeFurniture } from './furniture.js';
import { disposeObject } from './builders.js';
import { parseKey, footprint } from './data.js';
import { clamp, hexColor } from './utils.js';
import { sfx } from './audio.js';

const SNAP = 0.25;
const snap = (v) => Math.round(v / SNAP) * SNAP;

function makeGhost(obj) {
  obj.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    o.material.userData.cached = false;
    o.material.transparent = true;
    o.material.opacity = 0.6;
    o.material.depthWrite = false;
    o.castShadow = false;
  });
}

function tintGhost(obj, valid) {
  obj.traverse((o) => {
    if (o.isMesh && o.material.emissive) o.material.emissive.setHex(valid ? 0x0a330a : 0xaa1111);
  });
}

function rectOverlap(a, b) {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

function rectAt(x, z, w, d, shrink = 0.02) {
  return { minX: x - w / 2 + shrink, maxX: x + w / 2 - shrink, minZ: z - d / 2 + shrink, maxZ: z + d / 2 - shrink };
}

function circleHitsRect(cx, cz, r, rect) {
  const x = clamp(cx, rect.minX, rect.maxX);
  const z = clamp(cz, rect.minZ, rect.maxZ);
  return Math.hypot(cx - x, cz - z) < r;
}

export class Decorator {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.held = null;
    this.hover = null;
    this.raycaster = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.hit = new THREE.Vector3();
    this.focus = new THREE.Vector3();
    this.helper = new THREE.BoxHelper(undefined, 0xffe066);
    this.helper.visible = false;
    game.interior.group.add(this.helper);

    this.panel = document.getElementById('decor-items');
    this.panel.addEventListener('click', (e) => {
      const b = e.target.closest('[data-key]');
      if (b) this.select(b.dataset.key);
    });
  }

  get inv() {
    return this.game.state.furniture;
  }

  toggle() {
    if (this.active) this.exit();
    else this.enter();
  }

  enter() {
    const g = this.game;
    if (!g.inHouse) {
      g.ui.toast('Dekorasyon için kendi evinin içinde olmalısın.', 'warn');
      return;
    }
    this.active = true;
    g.ui.setDecor(true);
    this.render();
    const [W, D] = g.interior.size;
    this.focus.set(W * 0.08, 0, D * 0.12);
    g.camRig.dist = Math.max(W, D) * 1.15 + 4;
  }

  exit() {
    if (!this.active) return;
    this.cancelHeld();
    this.active = false;
    this.setHover(null);
    this.game.ui.setDecor(false);
    this.game.camRig.dist = 13;
    this.game.save();
  }

  render() {
    const entries = Object.entries(this.inv).filter(([, n]) => n > 0);
    if (!entries.length) {
      this.panel.innerHTML = '<div class="muted">Deponda mobilya yok. Mobilyacıdan eşya satın alabilirsin. Yerleştirdiğin eşyaya tıklayarak taşıyabilirsin.</div>';
      return;
    }
    this.panel.innerHTML = entries
      .map(([key, n]) => {
        const { id, color, def } = parseKey(key);
        const active = this.held?.key === key ? 'active' : '';
        return `<button class="decor-item ${active}" data-key="${key}">
          <img src="${this.game.thumbs.get(id, color)}" alt="">
          <span class="dot" style="background:${hexColor(color)}"></span>
          <span class="name">${def.name}</span><span class="count">x${n}</span>
        </button>`;
      })
      .join('');
  }

  select(key) {
    if (this.held) this.cancelHeld();
    if (!(this.inv[key] > 0)) return;
    this.takeFromInv(key);
    this.hold(key, 0, null);
    sfx.click();
    this.render();
  }

  takeFromInv(key) {
    this.inv[key]--;
    if (this.inv[key] <= 0) delete this.inv[key];
  }

  hold(key, rot, origin) {
    const { id, color, def } = parseKey(key);
    const mesh = makeFurniture(id, color);
    makeGhost(mesh);
    mesh.rotation.y = (rot * Math.PI) / 2;
    if (origin) mesh.position.set(origin.x, 0, origin.z);
    this.game.interior.group.add(mesh);
    this.held = { key, def, rot, mesh, origin, valid: null };
  }

  releaseGhost() {
    const h = this.held;
    h.mesh.removeFromParent();
    disposeObject(h.mesh);
    this.held = null;
  }

  cancelHeld() {
    const h = this.held;
    if (!h) return;
    this.releaseGhost();
    if (h.origin) {
      this.game.interior.list().push({ key: h.key, ...h.origin });
      this.game.interior.rebuildFurniture();
    } else {
      this.inv[h.key] = (this.inv[h.key] || 0) + 1;
    }
    this.render();
  }

  storeHeld() {
    const h = this.held;
    if (!h) return;
    this.releaseGhost();
    this.inv[h.key] = (this.inv[h.key] || 0) + 1;
    this.game.ui.toast(`${h.def.name} depoya kaldırıldı.`, 'info');
    this.render();
  }

  place() {
    const h = this.held;
    const interior = this.game.interior;
    interior.list().push({ key: h.key, x: h.mesh.position.x, z: h.mesh.position.z, rot: h.rot });
    this.releaseGhost();
    interior.rebuildFurniture();
    sfx.click();
    if (this.inv[h.key] > 0) {
      this.takeFromInv(h.key);
      this.hold(h.key, h.rot, null);
    }
    this.render();
  }

  pickup(entry) {
    const interior = this.game.interior;
    const list = interior.list();
    const idx = list.indexOf(entry.item);
    if (idx < 0) return;
    list.splice(idx, 1);
    interior.rebuildFurniture();
    this.setHover(null);
    this.hold(entry.item.key, entry.item.rot, { x: entry.item.x, z: entry.item.z, rot: entry.item.rot });
    sfx.click();
    this.render();
  }

  storePlaced(entry) {
    const interior = this.game.interior;
    const list = interior.list();
    const idx = list.indexOf(entry.item);
    if (idx < 0) return;
    list.splice(idx, 1);
    this.inv[entry.item.key] = (this.inv[entry.item.key] || 0) + 1;
    interior.rebuildFurniture();
    this.setHover(null);
    this.game.ui.toast(`${entry.def.name} depoya kaldırıldı.`, 'info');
    this.render();
  }

  setHover(entry) {
    this.hover = entry;
    if (entry) {
      this.helper.setFromObject(entry.mesh);
      this.helper.visible = true;
    } else {
      this.helper.visible = false;
    }
  }

  isValid(def, x, z, fw, fd) {
    if (def.flat) return true;
    const g = this.game;
    const rect = rectAt(x, z, fw, fd);
    for (const e of g.interior.items) {
      if (e.def.flat) continue;
      const [ew, ed] = footprint(e.def, e.item.rot);
      if (rectOverlap(rect, rectAt(e.item.x, e.item.z, ew, ed))) return false;
    }
    if (circleHitsRect(g.player.pos.x, g.player.pos.z, 0.45, rect)) return false;
    const exit = g.interior.exitPos;
    if (circleHitsRect(exit.x, exit.z, 0.7, rect)) return false;
    return true;
  }

  update() {
    if (!this.active) return;
    const g = this.game;
    const input = g.input;
    this.raycaster.setFromCamera(input.mouse.ndc, g.camera);
    const onFloor = this.raycaster.ray.intersectPlane(this.plane, this.hit);
    const h = this.held;

    if (h) {
      if (input.hit('KeyR')) {
        h.rot = (h.rot + 1) % 4;
        h.mesh.rotation.y = (h.rot * Math.PI) / 2;
        h.valid = null;
      }
      if (onFloor) {
        const [W, D] = g.interior.size;
        const [fw, fd] = footprint(h.def, h.rot);
        const x = clamp(snap(this.hit.x), -W / 2 + fw / 2, W / 2 - fw / 2);
        const z = clamp(snap(this.hit.z), -D / 2 + fd / 2, D / 2 - fd / 2);
        h.mesh.position.set(x, 0, z);
        const valid = this.isValid(h.def, x, z, fw, fd);
        if (valid !== h.valid) {
          h.valid = valid;
          tintGhost(h.mesh, valid);
        }
      }
      for (const c of input.clicks) {
        if (!this.held) break;
        if (c.button === 0) {
          if (this.held.valid) this.place();
          else sfx.fail();
        } else if (c.button === 2) {
          this.cancelHeld();
        }
      }
      if (this.held && (input.hit('KeyX') || input.hit('Delete') || input.hit('Backspace'))) this.storeHeld();
      return;
    }

    const hits = this.raycaster.intersectObjects(g.interior.items.map((e) => e.mesh), true);
    let entry = null;
    if (hits.length) {
      let o = hits[0].object;
      while (o && !o.userData.item) o = o.parent;
      entry = o ? g.interior.items.find((e) => e.mesh === o) : null;
    }
    if (entry !== this.hover) this.setHover(entry);
    for (const c of input.clicks) {
      if (c.button === 0 && this.hover) {
        this.pickup(this.hover);
        return;
      }
    }
    if (this.hover && (input.hit('KeyX') || input.hit('Delete') || input.hit('Backspace'))) this.storePlaced(this.hover);
  }
}
