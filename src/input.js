import * as THREE from 'three';

const PREVENT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);

export class Input {
  constructor(canvas) {
    this.down = new Set();
    this.pressed = new Set();
    this.mouse = { x: 0, y: 0, ndc: new THREE.Vector2(), dx: 0, dy: 0, left: false, dragging: false, downX: 0, downY: 0 };
    this.wheel = 0;
    this.clicks = [];

    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (PREVENT.has(e.code)) e.preventDefault();
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const m = this.mouse;
      m.left = true;
      m.dragging = false;
      m.downX = e.clientX;
      m.downY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    addEventListener('pointermove', (e) => {
      const m = this.mouse;
      m.x = e.clientX;
      m.y = e.clientY;
      m.ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
      if (m.left) {
        m.dx += e.movementX;
        m.dy += e.movementY;
        if (Math.hypot(e.clientX - m.downX, e.clientY - m.downY) > 5) m.dragging = true;
      }
    });
    addEventListener('pointerup', (e) => {
      const m = this.mouse;
      if (e.button !== 0 || !m.left) return;
      if (!m.dragging) this.clicks.push({ button: 0 });
      m.left = false;
      m.dragging = false;
    });
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.clicks.push({ button: 2 });
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheel += e.deltaY;
    }, { passive: false });
  }

  key(code) {
    return this.down.has(code);
  }

  hit(code) {
    return this.pressed.has(code);
  }

  anyMove() {
    return ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some((k) => this.down.has(k));
  }

  endFrame() {
    this.pressed.clear();
    this.mouse.dx = 0;
    this.mouse.dy = 0;
    this.wheel = 0;
    this.clicks.length = 0;
  }
}
