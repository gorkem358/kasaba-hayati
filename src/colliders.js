export class Colliders {
  constructor() {
    this.clear();
  }

  clear() {
    this.grid = null;
    this.boxes = [];
    this.circles = [];
    this.customs = [];
    this.dynamic = [];
    this.bounds = null;
  }

  pushOut(p, r, cx, cz, cr) {
    const dx = p.x - cx;
    const dz = p.z - cz;
    const min = r + cr;
    const d2 = dx * dx + dz * dz;
    if (d2 >= min * min) return;
    const d = Math.sqrt(d2) || 1e-4;
    p.x += (dx / d) * (min - d);
    p.z += (dz / d) * (min - d);
  }

  // Statik engeller için ızgara: her sorguda yalnızca bulunulan hücre taranır.
  buildGrid() {
    const C = 16;
    const M = 3;
    const grid = new Map();
    const put = (minX, maxX, minZ, maxZ, kind, item) => {
      for (let i = Math.floor((minX - M) / C); i <= Math.floor((maxX + M) / C); i++) {
        for (let j = Math.floor((minZ - M) / C); j <= Math.floor((maxZ + M) / C); j++) {
          const k = i * 100003 + j;
          let cell = grid.get(k);
          if (!cell) grid.set(k, (cell = { boxes: [], circles: [] }));
          cell[kind].push(item);
        }
      }
    };
    for (const b of this.boxes) put(b.minX, b.maxX, b.minZ, b.maxZ, 'boxes', b);
    for (const c of this.circles) put(c.x - c.r, c.x + c.r, c.z - c.r, c.z + c.r, 'circles', c);
    this.grid = grid;
    this.gridC = C;
  }

  addBox(cx, cz, w, d, height = 0) {
    this.grid = null;
    this.boxes.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, height });
  }

  blocksView(x, y, z) {
    for (const b of this.boxes) {
      if (b.height && y < b.height && x > b.minX - 0.4 && x < b.maxX + 0.4 && z > b.minZ - 0.4 && z < b.maxZ + 0.4) return true;
    }
    return false;
  }

  addCircle(x, z, r) {
    this.grid = null;
    this.circles.push({ x, z, r });
  }

  addCustom(fn) {
    this.customs.push(fn);
  }

  resolve(p, r, prev, ignore = null) {
    let boxes = this.boxes;
    let circles = this.circles;
    if (boxes.length + circles.length > 40 && r < 2.5) {
      if (!this.grid) this.buildGrid();
      const C = this.gridC;
      const cell = this.grid.get(Math.floor(p.x / C) * 100003 + Math.floor(p.z / C));
      boxes = cell ? cell.boxes : [];
      circles = cell ? cell.circles : [];
    }
    for (const b of boxes) {
      const cx = Math.max(b.minX, Math.min(p.x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
      const dx = p.x - cx;
      const dz = p.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        const push = (r - d) / d;
        p.x += dx * push;
        p.z += dz * push;
      } else {
        const left = p.x - b.minX;
        const right = b.maxX - p.x;
        const top = p.z - b.minZ;
        const bottom = b.maxZ - p.z;
        const m = Math.min(left, right, top, bottom);
        if (m === left) p.x = b.minX - r;
        else if (m === right) p.x = b.maxX + r;
        else if (m === top) p.z = b.minZ - r;
        else p.z = b.maxZ + r;
      }
    }

    for (const c of circles) this.pushOut(p, r, c.x, c.z, c.r);
    for (const o of this.dynamic) {
      if (o.position !== p && o.active !== false && !(ignore && ignore(o))) this.pushOut(p, r, o.position.x, o.position.z, o.radius);
    }

    for (const fn of this.customs) fn(p, r, prev);

    if (this.bounds) {
      const b = this.bounds;
      p.x = Math.max(b.minX, Math.min(b.maxX, p.x));
      p.z = Math.max(b.minZ, Math.min(b.maxZ, p.z));
    }
  }
}
