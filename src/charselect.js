import * as THREE from 'three';
import { makeHuman, updateHuman, AVATARS, SKINS, HAIRS, validKind, isFemale } from './characters.js';
import { hexColor, escapeHtml } from './utils.js';

// Girişten sonra bir kez gösterilen karakter oluşturma ekranı
class Preview {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6b5b4b, 1.7));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(2.5, 4, 3);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x93c5fd, 1.2);
    rim.position.set(-3, 2.5, -3);
    this.scene.add(rim);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.9, 48),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 }),
    );
    disc.rotation.x = -Math.PI / 2;
    this.scene.add(disc);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
    this.camera.position.set(0, 1.25, 4.6);
    this.camera.lookAt(0, 0.95, 0);
    this.human = null;
    this.rot = 0;
    this.dragging = false;
    this.idle = 0;
    this.clock = new THREE.Clock();
    this.bindDrag();
    this.running = true;
    this.resize();
    this.loop();
  }

  resize() {
    const w = this.canvas.clientWidth || 280;
    const h = this.canvas.clientHeight || 360;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  set(kind, look) {
    if (this.human && this.human.userData.kind === kind) {
      this.human.userData.human.applyLook(look);
      return;
    }
    // Model kaynakları oyunla paylaşıldığı için dispose edilmez
    if (this.human) this.scene.remove(this.human);
    this.human = makeHuman(kind, { look, hat: false });
    this.human.userData.kind = kind;
    this.human.rotation.y = this.rot;
    this.scene.add(this.human);
  }

  bindDrag() {
    const c = this.canvas;
    let lastX = 0;
    c.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      lastX = e.clientX;
      c.setPointerCapture(e.pointerId);
      c.classList.add('dragging');
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.rot += (e.clientX - lastX) * 0.012;
      lastX = e.clientX;
    });
    const end = () => {
      this.dragging = false;
      this.idle = 0;
      c.classList.remove('dragging');
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }

  loop = () => {
    if (!this.running) return;
    requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (!this.dragging) {
      this.idle += dt;
      if (this.idle > 1.5) {
        this.rot = Math.atan2(Math.sin(this.rot), Math.cos(this.rot));
        this.rot *= Math.exp(-dt * 3);
      }
    }
    if (this.human) {
      this.human.rotation.y = this.rot;
      updateHuman(this.human, dt, { speed: 0 });
    }
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    this.running = false;
    this.renderer.dispose();
  }
}

export function chooseCharacter({ initial, onConfirm }) {
  const $ = (id) => document.getElementById(id);
  const screen = $('char-screen');
  const models = $('char-models');
  const confirm = $('char-confirm');
  const btn = $('btn-char');
  const err = $('char-error');
  let avatar = validKind(initial?.avatar || 'male');
  let look = { skin: initial?.look?.skin ?? null, hair: initial?.look?.hair ?? null };

  screen.classList.remove('hidden');
  const preview = new Preview($('char-canvas'));
  const onResize = () => preview.resize();
  addEventListener('resize', onResize);

  models.innerHTML = AVATARS.map(
    (a) => `<button type="button" class="char-model" data-kind="${a.id}" aria-pressed="false">
      <span class="char-model-icon">${isFemale(a.id) ? '♀' : '♂'}</span><span>${escapeHtml(a.name)}</span></button>`,
  ).join('');
  const swatches = (el, list, key, label) => {
    el.innerHTML = list
      .map((c, i) => `<button type="button" class="swatch ${c === null ? 'auto' : ''}" data-i="${i}" aria-label="${label} ${i ? i : 'varsayılan'}"
        title="${c === null ? 'Varsayılan' : ''}" style="background:${c === null ? 'linear-gradient(135deg,#fff 45%,#999 55%)' : hexColor(c)}"></button>`)
      .join('');
    el.onclick = (e) => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      look[key] = list[b.dataset.i];
      sync();
    };
  };
  swatches($('skin-swatches'), SKINS, 'skin', 'Ten');
  swatches($('hair-swatches'), HAIRS, 'hair', 'Saç');

  function sync() {
    models.querySelectorAll('[data-kind]').forEach((b) => {
      const on = b.dataset.kind === avatar;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    for (const [id, list, key] of [['skin-swatches', SKINS, 'skin'], ['hair-swatches', HAIRS, 'hair']]) {
      $(id).querySelectorAll('.swatch').forEach((b) => b.classList.toggle('active', list[b.dataset.i] === look[key]));
    }
    preview.set(avatar, look);
  }
  models.onclick = (e) => {
    const b = e.target.closest('[data-kind]');
    if (!b) return;
    avatar = b.dataset.kind;
    sync();
  };
  confirm.checked = false;
  btn.disabled = true;
  confirm.onchange = () => {
    btn.disabled = !confirm.checked;
  };
  err.classList.add('hidden');
  sync();

  return new Promise((resolve) => {
    btn.onclick = async () => {
      btn.disabled = true;
      err.classList.add('hidden');
      const res = await onConfirm({ avatar, look: { ...look } });
      if (!res.ok) {
        err.textContent = res.reason || 'Karakter kaydedilemedi, tekrar dene.';
        err.classList.remove('hidden');
        btn.disabled = !confirm.checked;
        if (!res.character) return;
      }
      removeEventListener('resize', onResize);
      preview.dispose();
      screen.classList.add('hidden');
      resolve(res.character || { avatar, look });
    };
  });
}
