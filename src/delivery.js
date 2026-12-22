import * as THREE from 'three';
import { pick } from './utils.js';
import { PACKAGE_KG } from './data.js';
import { sfx } from './audio.js';

export class Delivery {
  constructor(game) {
    this.game = game;
    this.active = null;
    this.hudTimer = 0;

    this.beacon = new THREE.Group();
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 0.7, 40, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    );
    pillar.position.y = 20;
    this.arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 1.1, 4),
      new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffa500, emissiveIntensity: 0.8 }),
    );
    this.arrow.rotation.x = Math.PI;
    this.beacon.add(pillar, this.arrow);
    this.beacon.visible = false;
    game.world.group.add(this.beacon);
  }

  pickup() {
    const g = this.game;
    if (this.active) {
      g.ui.toast(`Zaten bir paketin var: ${this.active.dest.owner}`, 'warn');
      return;
    }
    if (!g.economy.canCarry(PACKAGE_KG)) return;
    const dest = pick(g.world.npcHouses);
    const from = g.inShop ? g.world.shopFronts[g.inShop].front : g.player.pos;
    const dist = from.distanceTo(dest.mailbox);
    const reward = Math.round(30 + dist * 0.9);
    const timeLimit = Math.round(dist / 5 + 20);
    this.active = { dest, reward, timeLimit, elapsed: 0 };
    this.beacon.position.copy(dest.mailbox);
    this.beacon.visible = true;
    g.player.setCarrying(true);
    g.ui.toast(`Paket alındı! Alıcı: ${dest.owner}. ${timeLimit} sn içinde teslim edersen %50 bonus!`, 'info', 5000);
    sfx.pickup();
    this.renderHud();
  }

  deliver() {
    const g = this.game;
    const a = this.active;
    if (!a) return;
    const onTime = a.elapsed <= a.timeLimit;
    const bonus = onTime ? Math.round(a.reward * 0.5) : 0;
    this.active = null;
    this.beacon.visible = false;
    g.player.setCarrying(false);
    g.state.stats.deliveries++;
    g.addMoney(a.reward + bonus, { work: true, cat: 'is', note: `Teslimat: ${a.dest.owner}` });
    g.ui.toast(
      onTime ? `Zamanında teslim! ${a.reward} KD + ${bonus} KD bonus` : `Teslim edildi: ${a.reward} KD (bonus süresi geçmişti)`,
      'success',
    );
    sfx.success();
    g.ui.showDelivery(null);
    g.quests.event('deliver');
    g.save();
  }

  renderHud() {
    const a = this.active;
    if (!a) return;
    const g = this.game;
    const rem = a.timeLimit - a.elapsed;
    const where = g.inside ? 'İçeridesin' : `${Math.round(g.player.pos.distanceTo(a.dest.mailbox))} m uzakta`;
    g.ui.showDelivery(`
      <div class="dl-title">Teslimat: ${a.dest.owner}</div>
      <div>${where} · ${a.reward} KD</div>
      <div class="${rem > 0 ? 'ok' : 'late'}">${rem > 0 ? `Bonus süresi: ${Math.ceil(rem)} sn` : 'Bonus süresi doldu'}</div>
    `);
  }

  update(dt, t) {
    if (!this.active) return;
    this.active.elapsed += dt;
    this.arrow.position.y = 4 + Math.sin(t * 3) * 0.4;
    this.arrow.rotation.y += dt * 2;
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.2;
      this.renderHud();
    }
  }
}
