import * as THREE from 'three';
import { FISH, RODS, FISH_SPOT, FISH_KG } from './data.js';
import { rand, clamp, weightedPick } from './utils.js';
import { mat, cyl, box } from './builders.js';
import { sfx } from './audio.js';
import { getHandPosition } from './characters.js';

const UP = new THREE.Vector3(0, 1, 0);

export class Fishing {
  constructor(game) {
    this.game = game;
    this.state = 'idle';
    this.t = 0;

    const parent = game.world.group;
    this.rod = new THREE.Group();
    const rodMesh = cyl(0.014, 0.03, 2.5, 8, mat(0x2b2b2b));
    rodMesh.position.y = 1.0;
    this.rod.add(rodMesh);
    this.rod.add(cyl(0.035, 0.035, 0.35, 8, mat(0x6b4226), 0, -0.1, 0));
    this.rod.add(box(0.07, 0.09, 0.09, mat(0x9aa0a6), 0.05, 0.12, 0));
    this.tip = new THREE.Object3D();
    this.tip.position.y = 2.25;
    this.rod.add(this.tip);
    this.rod.visible = false;
    parent.add(this.rod);
    this.rodDir = new THREE.Vector3();

    this.bobber = new THREE.Group();
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xe63946));
    const bottom = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat(0xffffff));
    this.bobber.add(top, bottom);
    this.bobber.visible = false;
    parent.add(this.bobber);

    this.lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.line = new THREE.Line(this.lineGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }));
    this.line.frustumCulled = false;
    this.line.visible = false;
    parent.add(this.line);

    this.fishMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, metalness: 0.3, roughness: 0.4 });
    this.fishMesh = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), this.fishMat);
    body.scale.set(0.45, 0.7, 1.4);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.35, 4), this.fishMat);
    tail.rotation.x = -Math.PI / 2;
    tail.position.z = -0.5;
    this.fishMesh.add(body, tail);
    this.fishMesh.visible = false;
    parent.add(this.fishMesh);

    this.tipPos = new THREE.Vector3();
    this.from = new THREE.Vector3();
    this.target = new THREE.Vector3();
  }

  get active() {
    return this.state !== 'idle';
  }

  get rodDef() {
    return RODS[this.game.state.rodLevel - 1];
  }

  start() {
    const p = this.game.player;
    p.pos.set(FISH_SPOT.x, 0.32, FISH_SPOT.z);
    p.mesh.rotation.y = FISH_SPOT.rot;
    p.speed = 0;
    p.fishingPose = true;
    p.update(0.5, this.game.input, this.game.camRig.yaw, this.game.world.colliders, this.game.world.env, false);
    this.rod.visible = true;
    this.cast();
  }

  pose() {
    const p = this.game.player;
    getHandPosition(p.mesh, this.rod.position, 'R');
    const ry = p.mesh.rotation.y;
    const shake = this.state === 'reel' ? Math.sin(this.t * 22) * 0.08 : 0;
    this.rodDir.set(Math.sin(ry) * 0.95, 0.6 + shake, Math.cos(ry) * 0.95).normalize();
    this.rod.quaternion.setFromUnitVectors(UP, this.rodDir);
    this.rod.updateMatrixWorld(true);
  }

  cast() {
    this.state = 'cast';
    this.t = 0;
    this.pose();
    this.tip.getWorldPosition(this.from);
    this.target.set(FISH_SPOT.x - rand(6, 9), 0.06, FISH_SPOT.z + rand(-2.5, 2.5));
    this.bobber.visible = true;
    this.line.visible = true;
    this.fishMesh.visible = false;
    this.game.ui.setFishing({ status: 'Olta atılıyor...', hint: '' });
    sfx.cast();
  }

  update(dt) {
    if (!this.active) return;
    this.t += dt;
    this.pose();
    const ui = this.game.ui;
    const b = this.bobber.position;

    switch (this.state) {
      case 'cast': {
        const k = Math.min(1, this.t / 0.7);
        b.lerpVectors(this.from, this.target, k);
        b.y += Math.sin(k * Math.PI) * 3;
        if (k >= 1) {
          this.state = 'wait';
          this.t = 0;
          this.waitTime = rand(2, 6.5) * this.rodDef.waitMul;
          sfx.splash();
          ui.setFishing({ status: 'Balığın vurmasını bekle...', hint: 'Erken çekersen balıklar ürker' });
        }
        break;
      }
      case 'wait':
        b.y = 0.06 + Math.sin(this.t * 3) * 0.03;
        if (this.t >= this.waitTime) {
          this.state = 'bite';
          this.t = 0;
          this.fish = this.pickFish();
          this.biteWindow = 0.8 + this.fish.difficulty * 0.5;
          sfx.bite();
          ui.setFishing({ status: 'VURDU!', hint: '[SPACE] bas ve oltayı çek!', alert: true });
        }
        break;
      case 'bite':
        b.y = -0.08 + Math.sin(this.t * 30) * 0.05;
        if (this.t > this.biteWindow) this.fail('Geç kaldın, balık yemi alıp kaçtı!');
        break;
      case 'reel':
        this.marker += this.markerDir * this.markerSpeed * dt;
        if (this.marker >= 1) {
          this.marker = 1;
          this.markerDir = -1;
        } else if (this.marker <= 0) {
          this.marker = 0;
          this.markerDir = 1;
        }
        ui.setFishingMarker(this.marker);
        b.x = this.target.x + Math.sin(this.t * 9) * 0.3;
        b.y = 0.02 + Math.sin(this.t * 25) * 0.04;
        if (this.t > 7) this.fail('Balık misinayı kopardı!');
        break;
      case 'result': {
        if (this.fishMesh.visible) {
          const k = Math.min(1, this.t / 0.9);
          this.tip.getWorldPosition(this.tipPos);
          this.fishMesh.position.lerpVectors(this.target, this.tipPos, k);
          this.fishMesh.position.y += Math.sin(k * Math.PI) * 1.5 - k * 0.6;
          this.fishMesh.rotation.y += dt * 8;
        }
        if (this.t > 1.8) {
          this.state = 'ready';
          this.fishMesh.visible = false;
          ui.setFishing({ status: 'Tekrar atmak için [SPACE] veya [E]', hint: 'Ayrılmak için yürü' });
        }
        break;
      }
      default:
        break;
    }

    if (this.bobber.visible) {
      this.tip.getWorldPosition(this.tipPos);
      this.lineGeo.attributes.position.setXYZ(0, this.tipPos.x, this.tipPos.y, this.tipPos.z);
      this.lineGeo.attributes.position.setXYZ(1, b.x, b.y + 0.1, b.z);
      this.lineGeo.attributes.position.needsUpdate = true;
    }
    this.line.visible = this.bobber.visible;
  }

  onAction() {
    const ui = this.game.ui;
    switch (this.state) {
      case 'wait':
        sfx.fail();
        this.t = 0;
        this.waitTime = rand(3, 7) * this.rodDef.waitMul;
        ui.setFishing({ status: 'Çok erken çektin! Balıklar ürktü...', hint: 'Şamandıra batınca çek' });
        break;
      case 'bite':
        this.startReel();
        break;
      case 'reel':
        if (this.marker >= this.zoneX && this.marker <= this.zoneX + this.zoneW) this.success();
        else this.fail('Kaçırdın! Balık kurtuldu.');
        break;
      case 'ready':
        this.cast();
        break;
      default:
        break;
    }
  }

  startReel() {
    this.state = 'reel';
    this.t = 0;
    const f = this.fish;
    this.zoneW = clamp(f.difficulty * 0.3 + this.rodDef.zoneBonus, 0.08, 0.45);
    this.zoneX = rand(0.05, 0.95 - this.zoneW);
    this.marker = 0;
    this.markerDir = 1;
    this.markerSpeed = 0.8 + (1 - f.difficulty) * 1.6;
    this.game.ui.setFishing({
      status: 'Oltayı çek!',
      hint: 'İşaretçi yeşil alandayken [SPACE]',
      bar: { zoneX: this.zoneX, zoneW: this.zoneW, marker: 0 },
    });
  }

  success() {
    const g = this.game;
    const f = this.fish;
    const fits = g.economy.canCarry(FISH_KG[f.id] || 0.5, true);
    if (fits) g.state.fish[f.id] = (g.state.fish[f.id] || 0) + 1;
    g.state.stats.fishCaught++;
    this.state = 'result';
    this.t = 0;
    this.bobber.visible = false;
    this.fishMat.color.setHex(f.color);
    this.fishMesh.scale.setScalar(f.size * 1.3);
    this.fishMesh.position.copy(this.target);
    this.fishMesh.visible = true;
    if (fits) {
      g.ui.setFishing({ status: `${f.name} yakaladın!`, hint: `Değeri ~${f.price} KD · Balıkçıda satabilirsin` });
      g.ui.toast(`${f.name} yakaladın! (~${f.price} KD)`, f.price >= 100 ? 'success' : 'info');
    } else {
      g.ui.setFishing({ status: `${f.name} yakaladın ama çantan dolu!`, hint: 'Balığı göle geri bıraktın. Eşyalarını depoya/bagaja bırak.' });
      g.ui.toast(`Çantan dolu (${g.economy.bagKg().toFixed(1)} kg)! ${f.name} göle geri bırakıldı.`, 'warn', 4500);
    }
    sfx.success();
    g.quests.event('fish', 1, { species: f.id });
    g.save();
  }

  fail(msg) {
    this.state = 'result';
    this.t = 0;
    this.bobber.visible = false;
    this.fishMesh.visible = false;
    this.game.ui.setFishing({ status: msg, hint: '' });
    sfx.fail();
  }

  cancel() {
    if (!this.active) return;
    this.state = 'idle';
    this.game.player.fishingPose = false;
    this.rod.visible = false;
    this.bobber.visible = false;
    this.line.visible = false;
    this.fishMesh.visible = false;
    this.game.ui.hideFishing();
  }

  pickFish() {
    const boost = this.rodDef.rareBoost;
    return weightedPick(FISH, FISH.map((f, i) => f.weight * (i >= 3 ? boost : 1)));
  }
}
