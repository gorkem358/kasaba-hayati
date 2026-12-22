import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import './style.css';
import { loadCharacters, validKind } from './characters.js';
import { chooseCharacter } from './charselect.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { World } from './world.js';
import { Interior } from './interior.js';
import { Player } from './player.js';
import { CameraRig } from './camera.js';
import { DayNight } from './daynight.js';
import { Fishing } from './fishing.js';
import { Delivery } from './delivery.js';
import { Quests } from './quests.js';
import { Decorator } from './decorator.js';
import { Villagers } from './npcs.js';
import { Minimap } from './minimap.js';
import { Thumbs } from './thumbs.js';
import { Net } from './net.js';
import { Vehicles, loadVehicleModels } from './vehicles.js';
import { Clothing, outfitColors, clothIcon } from './clothing.js';
import { Needs } from './needs.js';
import { Muggers } from './muggers.js';
import { Phone, openBank } from './phone.js';
import { Remotes, tickBubbles } from './remote.js';
import { Economy } from './economy.js';
import { Social } from './social.js';
import { Realty } from './realty.js';
import { Shops } from './shops.js';
import { Traffic } from './traffic.js';
import { Objectives } from './objectives.js';
import { mergeStatic, QUALITY, loadQuality, saveQuality, applyQuality, FpsMeter } from './perf.js';
import { loadState, saveState, clearSave, defaultState, normalizeState, lastName, rememberName } from './state.js';
import { USERNAME_RE, DISPLAY_NAME_RE, vehicleById, clothById } from './shared/catalog.js';
import {
  FISH, RODS, HOUSES, FURNITURE, TIME_SCALE, LAKE, RING, ITEMS, APPLE_PRICE, WOOD_PRICE, WOOD_KG, SHOPS, APPLE_KG, FISH_KG,
  furnitureById, furnitureKey, parseKey,
} from './data.js';
import { sfx, initAudio } from './audio.js';
import { formatMoney, randInt, hexColor, isNight, escapeHtml } from './utils.js';


class Game {
  constructor(state, net) {
    this.state = state;
    this.net = net;

    const quality = loadQuality();
    this.renderer = new THREE.WebGLRenderer({ antialias: QUALITY[quality].antialias, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY[quality].ratio));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    document.getElementById('app').appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.fog = new THREE.Fog(0xbfdcf2, 150, 900);
    this.camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 1600);

    this.ui = new UI();
    this.input = new Input(this.renderer.domElement);
    this.thumbs = new Thumbs();
    this.daynight = new DayNight(this);
    this.economy = new Economy(this);
    this.social = new Social(this);
    this.realty = new Realty(this);
    this.world = new World(this);
    this.traffic = new Traffic(this);
    mergeStatic(this.world.group);
    this.interior = new Interior(this);
    this.shops = new Shops(this);
    this.player = new Player(this);
    this.camRig = new CameraRig(this.camera);
    this.fishing = new Fishing(this);
    this.delivery = new Delivery(this);
    this.quests = new Quests(this);
    this.decorator = new Decorator(this);
    this.villagers = new Villagers(this, this.world.group);
    this.vehicles = new Vehicles(this);
    this.clothing = new Clothing(this);
    this.needs = new Needs(this);
    this.muggers = new Muggers(this);
    this.phone = new Phone(this);
    this.remotes = new Remotes(this);
    this.minimap = new Minimap(document.getElementById('minimap'), this);
    this.objectives = new Objectives(this);
    this.fps = new FpsMeter(document.getElementById('fps'));
    this.riding = null;
    this.lastGesture = null;
    applyQuality(this, quality);
    this.traffic.init({ low: 9, mid: 15, high: 22 }[quality]);

    this.inside = null;
    this.currentInteract = null;
    this.elapsed = 0;
    this.saveTimer = 0;
    this.locTimer = 0;
    this.netTimer = 0;
    this.noSave = false;
    this.clock = new THREE.Clock();
    this.blocksView = (x, y, z) => this.world.colliders.blocksView(x, y, z);
    this.speedo = document.getElementById('speedo');
    this.setupChat();
    this.setupNet();

    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
    });
    addEventListener('beforeunload', () => this.save());
    addEventListener(
      'keydown',
      (e) => {
        if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') {
          e.preventDefault();
          e.stopPropagation();
          this.fps.toggle();
        }
      },
      true,
    );
  }

  get inHouse() {
    return this.inside && !this.inside.startsWith('shop:') ? this.inside : null;
  }

  get inShop() {
    return this.inside?.startsWith('shop:') ? this.inside.slice(5) : null;
  }

  get room() {
    return this.inShop ? this.shops.cur : this.interior;
  }

  // 0: tam, 1: yarım hız, 2: çeyrek hız, -1: çizme
  humanLod(pos) {
    const c = this.camera.position;
    const d = Math.hypot(pos.x - c.x, pos.z - c.z);
    const far = this.Q?.humanFar || 80;
    if (d > far) return -1;
    if (d > far * 0.55) return 2;
    if (d > far * 0.28) return 1;
    return 0;
  }

  setupNet() {
    const net = this.net;
    net.on('news', (n) => this.ui.toast(`Borsa haberi: ${n.text}`, n.up ? 'success' : 'warn', 5000));
    net.on('payout', (m) => this.receivePayout(m));
    net.on('disconnect', () => {
      this.ui.toast('Sunucu bağlantısı koptu. Çevrimdışı devam ediyorsun.', 'error', 6000);
      this.updateNetBadge();
    });
    net.on('join', (m) => this.ui.chatLine(null, `${m.n} kasabaya geldi.`));
    net.on('leave', (m) => this.ui.chatLine(null, `${m.n} ayrıldı.`));
  }

  receivePayout({ amount, note }) {
    this.addMoney(amount, { cat: 'borsa', note });
    this.ui.toast(`${note}: +${formatMoney(amount)} KD`, 'success', 6000);
    this.save();
  }

  updateNetBadge() {
    const el = document.getElementById('net-status');
    const who = this.net.displayName || this.net.name;
    el.textContent = this.net.online ? `● Çevrimiçi · ${who}` : `● Çevrimdışı · ${who}`;
    el.className = this.net.online ? 'on' : 'off';
  }

  setupChat() {
    this.chatInput = document.getElementById('chat-input');
    this.chatInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const text = this.chatInput.value.trim();
        this.chatInput.value = '';
        this.chatInput.blur();
        if (!text) return;
        if (this.net.online) this.net.send('chat', { text });
        else this.remotes.bubble(this.net.name, text);
      } else if (e.key === 'Escape') {
        this.chatInput.value = '';
        this.chatInput.blur();
      }
    });
    this.chatInput.addEventListener('focus', () => document.getElementById('chat').classList.add('active'));
    this.chatInput.addEventListener('blur', () => document.getElementById('chat').classList.remove('active'));
  }

  begin(pending = []) {
    const st = this.state;
    this.player.pos.set(st.player.x, 0, st.player.z);
    this.player.mesh.rotation.y = Math.PI;
    this.player.setName(this.net.displayName || this.net.name);
    this.clothing.apply();
    this.camRig.snap(this.player.pos);
    this.ui.showHud();
    this.ui.setMoney(st.money);
    this.ui.setClock(st.day, st.minutes);
    this.updateNetBadge();
    this.quests.ensureDay();
    this.ui.toast(
      this.net.online
        ? `Hoş geldin ${this.net.displayName || this.net.name}! Çevrimiçisin; diğer oyuncuları görebilir, 2. el pazarda alışveriş yapabilirsin.`
        : `Hoş geldin ${this.net.displayName || this.net.name}! Sunucuya bağlanılamadı, çevrimdışı oynuyorsun.`,
      'info',
      6000,
    );
    for (const p of pending) this.receivePayout(p);
    if (!st.guideSeen) {
      st.guideSeen = true;
      this.openGuide();
    }
    this.loop();
  }

  loop = () => {
    requestAnimationFrame(this.loop);
    const raw = this.clock.getDelta();
    this.fps.tick(raw);
    const dt = Math.min(raw, 0.05);
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
  };

  update(dt) {
    const input = this.input;
    const ui = this.ui;
    const st = this.state;
    const veh = this.vehicles;
    this.elapsed += dt;

    if (input.hit('Escape')) this.onEscape();
    else if (ui.modalOpen) {
      if (input.hit('KeyI') && ui.modalId === 'inventory') ui.closeModal();
      else if (input.hit('KeyT') && ui.modalId === 'phone') ui.closeModal();
      else if (input.hit('KeyM') && ui.modalId === 'map') ui.closeModal();
      else if (input.hit('KeyK') && ui.modalId === 'guide') ui.closeModal();
    } else if (!ui.fading) {
      if (input.hit('Enter')) {
        this.chatInput.focus();
        return;
      }
      if (input.hit('KeyI')) this.openInventory();
      if (input.hit('KeyK')) this.openGuide();
      if (input.hit('KeyT')) this.phone.open();
      if (input.hit('KeyM') && !this.inside) this.openMap();
      if (input.hit('KeyB') && !veh.driving && !this.riding) this.decorator.toggle();
      if (input.hit('KeyG') && !veh.driving && !this.riding && !this.decorator.active) this.social.playerGesture('wave');
      if (this.riding) {
        if (input.hit('KeyE')) this.traffic.riderPressE();
      } else if (veh.driving) {
        if (input.hit('KeyE')) veh.exit();
      } else if (this.fishing.active && (input.hit('Space') || input.hit('KeyE'))) this.fishing.onAction();
      else if (input.hit('KeyE') && this.currentInteract) {
        sfx.click();
        this.currentInteract.action();
      }
    }

    const paused = ui.modalOpen;
    if (!paused) {
      st.minutes += dt * TIME_SCALE;
      if (st.minutes >= 1440) {
        st.minutes -= 1440;
        this.newDay();
      }
    }

    if (this.fishing.active && !paused && input.anyMove() && this.fishing.state !== 'cast') this.fishing.cancel();

    if (this.riding) {
      // Otobüste: konum trafik sisteminden gelir
    } else if (veh.driving) {
      veh.update(dt, input, !paused && !ui.fading);
    } else {
      const canMove = !paused && !ui.fading && !this.fishing.active && !this.decorator.active;
      const colliders = this.inside ? this.room.colliders : this.world.colliders;
      this.player.update(dt, input, this.camRig.yaw, colliders, this.inside ? null : this.world.env, canMove);
    }
    this.speedo.classList.toggle('hidden', !veh.driving);
    if (veh.driving) this.speedo.innerHTML = `<b>${veh.kmh()}</b> km/s`;

    if (!paused) {
      this.fishing.update(dt);
      this.delivery.update(dt, this.elapsed);
      if (!this.inside) {
        this.traffic.update(dt);
        this.villagers.update(dt);
        this.muggers.update(dt);
        this.social.update(dt);
      } else if (this.inShop) {
        this.shops.update(dt);
        this.social.update(dt);
      } else {
        this.interior.update(dt);
        this.social.update(dt);
      }
      this.decorator.update();
      this.needs.update(dt, dt * TIME_SCALE);
    }
    this.remotes.update(dt);
    if (!this.inside) this.world.update(dt, this.elapsed);
    this.objectives.update(dt, this.elapsed);
    tickBubbles(performance.now());

    const focus = this.decorator.active ? this.decorator.focus : this.player.pos;
    this.camRig.update(dt, focus, input, !paused, this.inside ? null : this.blocksView);

    this.updateInteract();
    this.daynight.update(st.minutes, this.player.pos, !!this.inside);
    ui.setClock(st.day, st.minutes);
    if (!this.inside) this.minimap.draw(this.elapsed);
    if (ui.modalId === 'map' && this.mapCanvas) this.minimap.drawFull(this.mapCanvas);

    this.locTimer -= dt;
    if (this.locTimer <= 0) {
      this.locTimer = 0.5;
      ui.setLocation(this.locationName());
    }
    this.netTimer -= dt;
    if (this.netTimer <= 0) {
      this.netTimer = 0.1;
      this.sendPresence();
    }
    this.saveTimer += dt;
    if (this.saveTimer > 15) {
      this.saveTimer = 0;
      this.save();
    }
  }

  sendPresence() {
    if (!this.net.online) return;
    const p = this.player;
    const v = this.vehicles.driving;
    const o = outfitColors(this.state.clothes.wear);
    const r2 = (n) => Math.round(n * 100) / 100;
    this.net.send('state', {
      p: {
        x: r2(p.pos.x),
        z: r2(p.pos.z),
        ry: r2(p.mesh.rotation.y),
        sw: p.swimming ? 1 : 0,
        dock: p.pos.y > 0.2 ? 1 : 0,
        av: this.state.avatar,
        lk: this.state.look,
        g: this.lastGesture,
        o: { t: o.top, b: o.bottom, h: o.hat },
        car: v ? { m: v.rec.model, c: v.rec.color, st: r2(this.vehicles.steer) } : null,
        in: this.inside || this.riding ? 1 : 0,
        f: this.fishing.active ? 1 : 0,
        cr: p.carrying ? 1 : 0,
      },
    });
  }

  updateInteract() {
    let best = null;
    if (!this.ui.modalOpen && !this.ui.fading && !this.fishing.active && !this.decorator.active && !this.vehicles.driving && !this.riding) {
      const list = this.inside ? this.room.interactables : this.world.interactables;
      const p = this.player.pos;
      let bestD = Infinity;
      for (const it of list) {
        if (it.enabled && !it.enabled()) continue;
        const d = Math.hypot(p.x - it.pos.x, p.z - it.pos.z);
        if (d < it.radius && d < bestD) {
          best = it;
          bestD = d;
        }
      }
    }
    this.currentInteract = best;
    this.ui.showPrompt(best ? best.label() : null);
  }

  locationName() {
    if (this.inShop) return SHOPS.find((x) => x.id === this.inShop).name;
    if (this.inside) return HOUSES.find((h) => h.id === this.inside).name;
    if (this.riding) return `Otobüste · ${this.riding.bus.name}`;
    const p = this.player.pos;
    if (Math.hypot(p.x - LAKE.x, p.z - LAKE.z) < LAKE.r + 8) return 'Göl Kenarı';
    if (p.x > 42 && p.x < 72 && p.z > -72 && p.z < -39) return 'Elma Bahçesi';
    if (Math.hypot(p.x, p.z) < 12) return 'Kasaba Meydanı';
    if (p.x > 88 && p.x < 146 && Math.abs(p.z) < 30) return 'Yeni Çarşı';
    const ring = Math.min(Math.abs(Math.abs(p.x) - RING), Math.abs(Math.abs(p.z) - RING));
    if (ring < 8) return 'Çevre Yolu';
    if (Math.abs(p.x) > RING || Math.abs(p.z) > RING) return 'Kır';
    return isNight(this.state.minutes) ? 'Kasaba (gece, dikkatli ol!)' : 'Kasaba';
  }

  onEscape() {
    if (this.decorator.active) this.decorator.exit();
    else if (this.ui.modalOpen) this.ui.closeModal();
    else if (this.fishing.active) this.fishing.cancel();
    else this.openMenu();
  }

  addMoney(n, { work = false, cat = work ? 'is' : 'diger', note = '' } = {}) {
    const st = this.state;
    st.money += n;
    this.economy.record(n, cat, note);
    if (work) {
      st.stats.earnedToday += n;
      st.stats.totalEarned += n;
      this.quests.event('earn', n);
    }
    this.ui.setMoney(st.money);
    sfx.coin();
  }

  spend(n, cat = 'diger', note = '') {
    if (this.state.money < n) {
      this.ui.toast('Yeterli paran yok!', 'error');
      sfx.fail();
      return false;
    }
    this.state.money -= n;
    this.economy.record(-n, cat, note);
    this.ui.setMoney(this.state.money);
    sfx.coin();
    return true;
  }

  save() {
    if (this.noSave) return;
    const st = this.state;
    const pos = this.inside ? this.interiorFront().front : this.player.pos;
    st.player = { x: pos.x, z: pos.z };
    st.savedAt = Date.now();
    saveState(this.net.name, st);
    this.net.send('save', { state: st });
  }

  advanceTime(min) {
    const st = this.state;
    st.minutes += min;
    while (st.minutes >= 1440) {
      st.minutes -= 1440;
      this.newDay();
    }
    this.ui.setClock(st.day, st.minutes);
  }

  newDay() {
    const st = this.state;
    st.day++;
    st.applePicked = [];
    st.woodCut = [];
    st.stats.earnedToday = 0;
    this.world.refreshAppleTrees();
    this.quests.generate();
    const { net } = this.economy.settleDay();
    this.social.newDay();
    this.world.refreshSaleSigns();
    this.ui.toast(
      `${st.day}. gün başladı! Yeni görevler hazır. Gün sonu hesabı: ${net >= 0 ? '+' : ''}${formatMoney(net)} KD (detay: Envanter → Hesap Defteri)`,
      'info',
      6500,
    );
    this.save();
  }

  interiorFront() {
    return this.inShop ? this.world.shopFronts[this.inShop] : this.world.saleHouses[this.inside];
  }

  leaveInterior() {
    const rec = this.interiorFront();
    this.decorator.exit();
    if (this.inShop) this.shops.exit();
    else this.interior.exit();
    this.inside = null;
    this.world.group.visible = true;
    this.player.pos.copy(rec.front);
    const ry = Math.atan2(rec.dir.x, rec.dir.z);
    this.player.mesh.rotation.y = ry;
    this.camRig.setInterior(false);
    this.camRig.yaw = ry;
    this.camRig.snap(this.player.pos);
    this.ui.setMinimap(true);
  }

  pickApples(i) {
    const st = this.state;
    if (st.applePicked.includes(i)) return;
    const room = Math.floor((this.economy.limit - this.economy.bagKg()) / APPLE_KG + 1e-6);
    if (room <= 0) return this.economy.canCarry(APPLE_KG);
    const n = Math.min(room, randInt(3, 5));
    st.apples += n;
    st.applePicked.push(i);
    this.world.refreshAppleTrees();
    this.ui.toast(`${n} elma topladın! (Toplam ${st.apples})`, 'info');
    sfx.pickup();
    this.quests.event('apple', n);
  }

  chopTree(i) {
    const st = this.state;
    if (st.woodCut.includes(i)) return;
    if (st.needs.energy < 8) {
      this.ui.toast('Ağaç kesmek için çok yorgunsun! Önce biraz dinlen.', 'warn');
      sfx.fail();
      return;
    }
    const room = Math.floor((this.economy.limit - this.economy.bagKg()) / WOOD_KG + 1e-6);
    if (room <= 0) return this.economy.canCarry(WOOD_KG);
    const n = Math.min(room, randInt(2, 4));
    st.wood = (st.wood || 0) + n;
    st.woodCut.push(i);
    st.needs.energy = Math.max(0, st.needs.energy - 5);
    this.needs.render();
    this.social.playerGesture('punch');
    sfx.thud();
    this.ui.toast(`${n} kereste çıkardın! (Toplam ${st.wood} · Mobilyacıya satabilirsin)`, 'success');
    this.save();
  }

  openWoodShop() {
    const st = this.state;
    const n = st.wood || 0;
    const eco = this.economy;
    const price = Math.round(eco.woodPrice() / Math.max(0.85, this.social.priceMul('mobilya')));
    const html = `
      <p class="muted">Mobilyacı Nazım: "Ormandan çıkardığın kerestelerin hepsini alırım, atölyede çok lazım oluyor!"</p>
      <div class="row">
        <span class="fish-dot" style="background:#92400e"></span>
        <span class="grow">Kereste <span class="muted">x${n} · ${(n * WOOD_KG).toFixed(1)} kg</span></span>
        <span class="muted"><span class="kd"></span>${price} / adet ${eco.trend(WOOD_PRICE, price)}</span>
        <button class="btn small" data-act="one" ${n ? '' : 'disabled'}>1 sat</button>
        <button class="btn primary small" data-act="sell" ${n ? '' : 'disabled'}>Hepsini sat</button>
      </div>
      ${n ? '' : '<p class="muted">Keresten yok. Kasaba çevresindeki ağaçların yanına gidip [E] ile kereste çıkarabilirsin.</p>'}
      <button class="btn block" data-act="catalog">Mobilya kataloğuna geç</button>`;
    this.ui.openModal('wood', 'Kereste Alımı — Mobilyacı Nazım', html, (el) => {
      el.addEventListener('click', (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'catalog') return this.openFurnitureShop();
        if (!act || !st.wood) return;
        let earned = 0;
        let count = 0;
        const max = act === 'one' ? 1 : st.wood;
        for (let k = 0; k < max; k++) {
          earned += Math.round(this.economy.woodPrice() / Math.max(0.85, this.social.priceMul('mobilya')));
          st.wood--;
          st.sold.wood = (st.sold.wood || 0) + 1;
          count++;
        }
        this.addMoney(earned, { work: true, cat: 'is', note: `${count} kereste satışı` });
        this.ui.toast(`${count} kereste sattın: +${formatMoney(earned)}`, 'success');
        this.save();
        this.openWoodShop();
      });
    });
  }

  enterHouse(id) {
    const house = HOUSES.find((h) => h.id === id);
    this.fishing.cancel();
    this.ui.fade(() => {
      this.inside = id;
      this.world.group.visible = false;
      this.interior.enter(house);
      this.player.pos.set(0, 0, house.interior[1] / 2 - 1.5);
      this.player.mesh.rotation.y = Math.PI;
      this.camRig.setInterior(true);
      this.camRig.snap(this.player.pos);
      this.ui.setMinimap(false);
      this.ui.toast('Evini döşemek için [B] tuşuna bas.', 'info');
    });
  }

  enterShop(id) {
    if (this.inside || this.riding) return;
    this.fishing.cancel();
    this.ui.fade(() => {
      this.inside = `shop:${id}`;
      this.world.group.visible = false;
      const room = this.shops.enter(id);
      this.player.pos.set(0, 0, room.D / 2 - 1.6);
      this.player.mesh.rotation.y = Math.PI;
      this.camRig.setInterior(true);
      this.camRig.snap(this.player.pos);
      this.ui.setMinimap(false);
      const p = room.keeperP;
      const s = this.social.status(p.id);
      const hi = s === 'enemy' ? 'Yine mi sen...' : s === 'partner' ? 'Aşkım, hoş geldin! 💕' : s === 'friend' || s === 'close' ? `Hoş geldin ${this.net.name}!` : 'Hoş geldiniz, buyurun!';
      setTimeout(() => this.inShop === id && this.social.say(p, hi, s === 'enemy' ? 'argue' : 'wave', 3500), 400);
    });
  }

  exitShop() {
    this.ui.fade(() => {
      this.leaveInterior();
      this.save();
    });
  }

  exitHouse() {
    this.ui.fade(() => {
      this.leaveInterior();
      this.save();
    });
  }

  openMap() {
    const html = `
      <div class="map-wrap">
        <canvas id="bigmap" width="640" height="640"></canvas>
        <div id="map-tip" class="hidden"></div>
      </div>
      <div class="map-legend">
        <span><i style="background:#fff"></i>Sen</span>
        <span><i style="background:#22d3ee"></i>Oyuncular</span>
        <span><i style="background:#60a5fa"></i>Araçların</span>
        <span><i style="background:#facc15"></i>Dükkanlar</span>
        <span><i style="background:#fb923c"></i>Satılık ev</span>
        <span><i style="background:#ef4444"></i>Teslimat / Serseri</span>
        <span><i style="background:#2563eb"></i>Otobüs / durak</span>
        <span><i style="background:#ec4899"></i>Sevgilin</span>
        <span><i style="background:#a855f7"></i>İşaretli hedef</span>
      </div>
      <p class="muted small">Haritaya tıklayarak hedef işareti koy; tekrar tıklayınca (aynı yere yakın) kaldırılır.</p>`;
    this.ui.openModal('map', 'Harita', html, (el) => {
      this.mapCanvas = el.querySelector('#bigmap');
      const tip = el.querySelector('#map-tip');
      this.minimap.drawFull(this.mapCanvas);
      this.mapCanvas.addEventListener('mousemove', (e) => {
        const { x, z } = this.minimap.toWorld(this.mapCanvas, e);
        let best = null;
        let bd = 12;
        for (const it of this.world.mapItems) {
          if (!it.name) continue;
          const d = Math.hypot(it.x - x, it.z - z);
          if (d < bd) {
            bd = d;
            best = it;
          }
        }
        if (!best) {
          tip.classList.add('hidden');
          return;
        }
        let label = best.name;
        if (best.type === 'sale') {
          if (this.state.ownedHouses.includes(best.id)) label += this.state.rentals[best.id] ? ' (Kirada)' : ' (Senin evin)';
          else label += ' (Satılık)';
        }
        const r = this.mapCanvas.getBoundingClientRect();
        tip.textContent = label;
        tip.style.left = `${e.clientX - r.left}px`;
        tip.style.top = `${e.clientY - r.top - 12}px`;
        tip.classList.remove('hidden');
      });
      this.mapCanvas.addEventListener('mouseleave', () => tip.classList.add('hidden'));
      this.mapCanvas.addEventListener('click', (e) => {
        const { x, z } = this.minimap.toWorld(this.mapCanvas, e);
        const w = this.objectives.waypoint;
        if (w && Math.hypot(w.x - x, w.z - z) < 12) this.objectives.setWaypoint(null);
        else this.objectives.setWaypoint(x, z);
        sfx.click();
      });
    }, true);
  }

  openMarket() {
    const st = this.state;
    const n = st.apples;
    const eco = this.economy;
    const price = Math.round(eco.applePrice() / Math.max(0.85, this.social.priceMul('market')));
    const html = `
      <p class="muted">Manav Ayten: "Bahçeden topladığın elmaları alırım. Bugün çok elma gelirse fiyat düşer, haberin olsun!"</p>
      <div class="row">
        <span class="fish-dot" style="background:#d62828"></span>
        <span class="grow">Elma <span class="muted">x${n}</span></span>
        <span class="muted"><span class="kd"></span>${price} / adet ${eco.trend(APPLE_PRICE, price)}</span>
        <button class="btn small" data-act="one" ${n ? '' : 'disabled'}>1 sat</button>
        <button class="btn primary small" data-act="sell" ${n ? '' : 'disabled'}>Hepsini sat</button>
      </div>
      ${n ? '' : '<p class="muted">Elman yok. Kuzeydoğudaki elma bahçesinden toplayabilirsin (her ağaç günde bir kez).</p>'}
      <p class="muted small">Market ürünleri için rafları gez, sepete at ve kasada öde.</p>`;
    this.ui.openModal('market', 'Manav Tezgahı', html, (el) => {
      el.addEventListener('click', (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (!act || !st.apples) return;
        let earned = 0;
        let count = 0;
        const max = act === 'one' ? 1 : st.apples;
        for (let k = 0; k < max; k++) {
          earned += Math.round(this.economy.applePrice() / Math.max(0.85, this.social.priceMul('market')));
          st.apples--;
          st.sold.apples = (st.sold.apples || 0) + 1;
          count++;
        }
        this.addMoney(earned, { work: true, cat: 'is', note: `${count} elma satışı` });
        this.ui.toast(`${count} elma sattın: +${formatMoney(earned)} KD`, 'success');
        this.save();
        this.openMarket();
      });
    });
  }

  fishSellPrice(id) {
    return Math.round(this.economy.fishPrice(id) / Math.max(0.85, this.social.priceMul('balikci')));
  }

  sellFish(id, count) {
    const st = this.state;
    const f = FISH.find((x) => x.id === id);
    const n = Math.min(count, st.fish[id] || 0);
    if (!n) return 0;
    let earned = 0;
    for (let k = 0; k < n; k++) {
      earned += this.fishSellPrice(id);
      st.sold.fish[id] = (st.sold.fish[id] || 0) + 1;
    }
    st.fish[id] -= n;
    if (!st.fish[id]) delete st.fish[id];
    this.addMoney(earned, { work: true, cat: 'is', note: `${n} ${f.name} satışı` });
    this.quests.event('sell', n);
    return earned;
  }

  openFishShop() {
    const st = this.state;
    const owned = FISH.filter((f) => st.fish[f.id] > 0);
    const eco = this.economy;
    const rows = owned.length
      ? owned
          .map((f) => {
            const p = this.fishSellPrice(f.id);
            return `<div class="row">
              <span class="fish-dot" style="background:${hexColor(f.color)}"></span>
              <span class="grow">${f.name} <span class="muted">x${st.fish[f.id]} · ${FISH_KG[f.id] || 0.5} kg</span></span>
              <span class="muted"><span class="kd"></span>${p} ${eco.trend(f.price, p)}</span>
              <button class="btn small" data-one="${f.id}">1 sat</button>
              <button class="btn small primary" data-all="${f.id}">Hepsi</button>
            </div>`;
          })
          .join('')
      : '<p class="muted">Satacak balığın yok. Göldeki iskeleye gidip balık tutabilirsin!</p>';
    const cur = RODS[st.rodLevel - 1];
    const next = RODS[st.rodLevel];
    const rod = next
      ? `<div class="row"><span class="grow"><strong>${next.name}</strong><br><span class="muted">Daha geniş yakalama alanı, daha kısa bekleme, nadir balık şansı artar.</span></span>
         <button class="btn primary" data-act="rod" ${st.money < next.price ? 'disabled' : ''}>${formatMoney(next.price)} KD</button></div>`
      : '<p class="muted">En iyi oltaya sahipsin!</p>';
    const html = `
      <p class="muted">Balıkçı Rıza: "Rastgele! Fiyatlar her gün değişir; aynı türden çok getirirsen fiyatı kırarım."</p>
      ${rows}
      ${owned.length ? '<button class="btn primary block" data-act="all">Tüm balıkları sat</button>' : ''}
      <h3>Olta</h3>
      <p>Şu anki oltan: <strong>${cur.name}</strong></p>
      ${rod}`;
    this.ui.openModal('fish', 'Balıkçı', html, (el) => {
      el.addEventListener('click', (e) => {
        const one = e.target.closest('[data-one]');
        const all = e.target.closest('[data-all]');
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (one) this.sellFish(one.dataset.one, 1);
        else if (all) this.sellFish(all.dataset.all, Infinity);
        else if (act === 'all') {
          let earned = 0;
          for (const f of owned) earned += this.sellFish(f.id, Infinity);
          this.ui.toast(`Tüm balıklar satıldı: +${formatMoney(earned)} KD`, 'success');
        } else if (act === 'rod') {
          if (!this.spend(next.price, 'diger', next.name)) return;
          st.rodLevel++;
          this.ui.toast(`Yeni oltan: ${next.name}!`, 'success');
          sfx.success();
        } else return;
        this.save();
        this.openFishShop();
      });
    });
  }

  openFurnitureShop() {
    const st = this.state;
    this.furnSel ||= {};
    const sel = this.furnSel;
    const cards = FURNITURE.map((f) => {
      const color = sel[f.id] ?? f.colors[0];
      return `<div class="card" data-id="${f.id}">
        <img src="${this.thumbs.get(f.id, color)}" alt="">
        <div class="card-name">${f.name}</div>
        <div class="swatches">${f.colors
          .map((c) => `<button class="swatch ${c === color ? 'active' : ''}" data-color="${c}" style="background:${hexColor(c)}"></button>`)
          .join('')}</div>
        <button class="btn primary small" data-buy="${f.id}" ${st.money < this.shops.furniturePrice(f) ? 'disabled' : ''}>${formatMoney(this.shops.furniturePrice(f))} KD</button>
      </div>`;
    }).join('');
    const html = `
      <p class="muted">Aldığın eşyalar depona gider. Evindeyken <kbd>B</kbd> ile yerleştirebilirsin.
      ${st.ownedHouses.length ? '' : '<strong>Henüz bir evin yok; önce ev almayı unutma!</strong>'}</p>
      <div class="grid">${cards}</div>`;
    this.ui.openModal('furniture', 'Mobilyacı Nazım', html, (el) => {
      el.addEventListener('click', (e) => {
        const sw = e.target.closest('[data-color]');
        if (sw) {
          const card = sw.closest('.card');
          const id = card.dataset.id;
          const color = Number(sw.dataset.color);
          sel[id] = color;
          card.querySelector('img').src = this.thumbs.get(id, color);
          card.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('active', s === sw));
          sfx.click();
          return;
        }
        const b = e.target.closest('[data-buy]');
        if (!b) return;
        const f = furnitureById(b.dataset.buy);
        const color = sel[f.id] ?? f.colors[0];
        if (!this.spend(this.shops.furniturePrice(f), 'mobilya', f.name)) return;
        const key = furnitureKey(f.id, color);
        st.furniture[key] = (st.furniture[key] || 0) + 1;
        this.ui.toast(`${f.name} depona eklendi.`, 'success');
        this.quests.event('furniture');
        this.save();
        el.querySelectorAll('[data-buy]').forEach((btn) => {
          btn.disabled = st.money < this.shops.furniturePrice(furnitureById(btn.dataset.buy));
        });
      });
    }, true);
  }

  openInventory(tab = this.invTab || 'bag') {
    this.invTab = tab;
    const st = this.state;
    const eco = this.economy;
    const tabs = [['bag', 'Çanta'], ['assets', 'Varlıklar'], ['book', 'Hesap Defteri'], ['people', 'İlişkiler']]
      .map(([k, l]) => `<button class="btn small ${k === tab ? 'primary' : ''}" data-tab="${k}">${l}</button>`)
      .join('');
    let body = '';
    if (tab === 'bag') {
      const fish = FISH.filter((f) => st.fish[f.id] > 0)
        .map((f) => `<div class="row"><span class="fish-dot" style="background:${hexColor(f.color)}"></span><span class="grow">${f.name} <span class="muted">${((FISH_KG[f.id] || 0.5) * st.fish[f.id]).toFixed(1)} kg</span></span><span>x${st.fish[f.id]}</span></div>`)
        .join('');
      const items = ITEMS.filter((it) => st.items[it.id] > 0)
        .map((it) => {
          const edible = !it.cook && (it.hunger || it.energy);
          const info = it.cook ? 'evde pişir' : edible ? `${it.hunger ? `Tokluk +${it.hunger}` : ''} ${it.energy ? `Enerji +${it.energy}` : ''}` : 'hediyelik';
          return `<div class="row"><span class="fish-dot" style="background:${hexColor(it.color)}"></span><span class="grow">${it.name} <span class="muted">${info} · ${(it.kg * st.items[it.id]).toFixed(1)} kg</span></span><span>x${st.items[it.id]}</span>${edible ? `<button class="btn small primary" data-eat="${it.id}">Ye</button>` : ''}</div>`;
        })
        .join('');
      body = `
        ${eco.bagHtml()}
        ${this.needs.statusHtml()}
        ${st.apples ? `<div class="row"><span class="fish-dot" style="background:#d62828"></span><span class="grow">Elma <span class="muted">${(st.apples * APPLE_KG).toFixed(1)} kg</span></span><span>x${st.apples}</span><button class="btn small primary" data-act="apple">Ye</button></div>` : ''}
        ${st.wood ? `<div class="row"><span class="fish-dot" style="background:#92400e"></span><span class="grow">Kereste <span class="muted">${(st.wood * WOOD_KG).toFixed(1)} kg · Mobilyacıda sat</span></span><span>x${st.wood}</span></div>` : ''}
        ${this.delivery.active ? `<div class="row"><span class="fish-dot" style="background:#b45309"></span><span class="grow">Kargo paketi <span class="muted">5 kg</span></span></div>` : ''}
        <h3>Balıklar</h3>${fish || '<p class="muted">Hiç balığın yok.</p>'}
        <h3>Market ürünleri</h3>${items || '<p class="muted">Çantanda ürün yok. Marketi gezip raflardan alışveriş yapabilirsin.</p>'}
        <p class="muted small">Taşıma kapasiten sınırlı. Fazlasını evindeki depoya (buzdolabı/raf ya da kapı yanı) veya arabanın bagajına bırak.</p>`;
    } else if (tab === 'assets') {
      const furn = Object.entries(st.furniture)
        .filter(([, n]) => n > 0)
        .map(([key, n]) => {
          const { id, color, def } = parseKey(key);
          return `<div class="inv-card"><img src="${this.thumbs.get(id, color)}" alt=""><span>${def.name}</span><span class="muted">x${n}</span></div>`;
        })
        .join('');
      const clothes = Object.entries(st.clothes.owned)
        .map(([id, n]) => {
          const c = clothById(id);
          if (!c) return '';
          const worn = this.clothing.worn(id) ? '<span class="badge">giyili</span>' : '';
          return `<div class="row">${clothIcon(c)}<span class="grow">${c.name} ${worn}</span><span>x${n}</span></div>`;
        })
        .join('');
      const cars = st.cars
        .map((c) => `<div class="row"><img class="row-thumb" src="${this.vehicles.thumb(c.model, c.color)}" alt=""><span class="grow">${vehicleById(c.model).name} <span class="muted">bagaj ${eco.boxKg(eco.container('trunk', c.uid).box).toFixed(1)} kg</span></span></div>`)
        .join('');
      const houses = st.ownedHouses
        .map((id) => {
          const h = HOUSES.find((x) => x.id === id);
          return `<div class="row"><span class="grow">${h.name} <span class="muted">${st.rentals[id] ? `kirada · +${formatMoney(eco.rentOf(id))} KD/gün` : 'oturuyorsun'}</span></span><span>${formatMoney(eco.houseValue(id))} KD</span></div>`;
        })
        .join('');
      const pv = this.phone.portfolioValue().value;
      const worth = st.money + st.bank + pv + st.ownedHouses.reduce((a, id) => a + eco.houseValue(id), 0);
      body = `
        <div class="inv-stats">
          <div><span class="muted">Nakit</span><strong>${formatMoney(st.money)} KD</strong></div>
          <div><span class="muted">Banka</span><strong>${formatMoney(st.bank)} KD</strong></div>
          <div><span class="muted">Hisseler</span><strong>${formatMoney(pv)} KD</strong></div>
          <div><span class="muted">Net servet</span><strong>${formatMoney(worth)} KD</strong></div>
          <div><span class="muted">Gün</span><strong>${st.day}</strong></div>
          <div><span class="muted">Olta</span><strong>${RODS[st.rodLevel - 1].name}</strong></div>
        </div>
        <h3>Evler</h3>${houses || '<p class="muted">Henüz bir evin yok. Satılık evlere göz at!</p>'}
        <h3>Araçlar</h3>${cars || '<p class="muted">Aracın yok. Doğudaki Oto Galeri\'ye uğra.</p>'}
        <h3>Kıyafetler</h3>${clothes || '<p class="muted">Kıyafetin yok. Butik\'ten alabilirsin.</p>'}
        <h3>Mobilya Deposu</h3><div class="inv-grid">${furn || '<p class="muted">Depon boş.</p>'}</div>
        <p class="muted small">Toplam kazanç: ${formatMoney(st.stats.totalEarned)} KD · Yakalanan balık: ${st.stats.fishCaught} · Teslimat: ${st.stats.deliveries} · Serserilere kaptırılan: ${formatMoney(st.stats.robbed)} KD</p>`;
    } else if (tab === 'book') {
      body = eco.reportHtml();
    } else {
      const rows = Object.entries(st.relations)
        .filter(([, r]) => r.met)
        .map(([id, r]) => [this.social.person(id), r])
        .filter(([p]) => p)
        .sort((a, b) => b[1].f - a[1].f)
        .map(([p, r]) => `<div class="row"><span class="grow"><b>${escapeHtml(p.name)}</b> <span class="chip st-${this.social.status(p.id)}">${this.social.statusLabel(p.id)}</span>${p.shop ? ' <span class="chip">Esnaf</span>' : ''}<br><span class="muted small">${escapeHtml(r.mem[r.mem.length - 1] || '')}</span></span><span class="small">❤ ${Math.round(r.f)}${r.r ? ` · 💗 ${Math.round(r.r)}` : ''}</span></div>`)
        .join('');
      body = rows || '<p class="muted">Henüz kimseyle tanışmadın. Kasabalılarla konuşmak için yanlarına gidip [E] bas.</p>';
    }
    const html = `<div class="tabs">${tabs}</div>${body}`;
    this.ui.openModal('inventory', 'Envanter', html, (el) => {
      el.addEventListener('click', (e) => {
        const t = e.target.closest('[data-tab]')?.dataset.tab;
        if (t) return this.openInventory(t);
        const eat = e.target.closest('[data-eat]')?.dataset.eat;
        if (eat) eco.useItem(eat);
        else if (e.target.closest('[data-act=apple]')) this.needs.eatApple();
        else return;
        this.save();
        this.openInventory();
      });
    }, true);
  }

  openGuide() {
    const keys = [
      ['W A S D', 'Yürü / araç sür'],
      ['Shift', 'Koş / hızlı yüz'],
      ['Fare', 'Sürükle: kamerayı döndür'],
      ['Tekerlek', 'Yakınlaş / uzaklaş'],
      ['E', 'Etkileşim · araca bin / in · araba çal'],
      ['Space', 'Balık çek / el freni'],
      ['H', 'Korna'],
      ['G', 'El salla'],
      ['Enter', 'Sohbet'],
      ['I', 'Envanter'],
      ['T', 'Telefon (banka, borsa, pazar)'],
      ['M', 'Büyük harita'],
      ['B', 'Evde dekorasyon modu'],
      ['K', 'Bu kılavuz'],
      ['Ctrl + F', 'FPS göstergesi'],
      ['Esc', 'Menü / pencereyi kapat'],
    ];
    const html = `
      <p class="muted">Kılavuzu istediğin zaman <kbd>K</kbd> tuşuyla ya da menüden açabilirsin.</p>
      <h3>Kontroller</h3>
      <div class="controls guide-keys">${keys.map(([k, d]) => `<div><kbd>${k}</kbd> ${d}</div>`).join('')}</div>
      <h3>Nasıl oynanır?</h3>
      <ul class="facts">
        <li>Açlık ve enerji sürekli azalır. Lokantada, büfede yemek ye; evinde uyu ya da bankta dinlen. Biri sıfırlanırsa bayılırsın.</li>
        <li>Gece (22:00 - 05:00) sokaklar tehlikeli: serseriler nakit paranın bir kısmını alır. Paranı bankaya yatır, arabayla gez ya da evde kal.</li>
        <li>Borsada hisse al, yükselince sat. Fiyatlar haberlere ve oyuncuların alım-satımına göre hareket eder.</li>
        <li>Telefonun 2. El Pazar sekmesinden araç, kıyafet ve mobilya alıp satabilirsin.</li>
        <li>Kargo deposundan paket al, haritadaki kırmızı noktaya götür. Göldeki iskelede balık tut.</li>
        <li>Duraklardan otobüse binebilirsin (${formatMoney(5)} KD). Otobüsteyken [E] ile dur iste.</li>
        <li>Kasabalılarla konuş: selamlaş, şaka yap, hediye ver... ya da sataş. Söylediklerin (sohbetteki küfürler dahil) hatırlanır ve ilişkini etkiler. Esnafla iyi geçinirsen indirim yapar.</li>
        <li>Dükkanlara girip raflardan alışveriş yap. Çantanın ${this.economy.limit} kg sınırı var; fazlasını evde ya da bagajda sakla.</li>
        <li>Evlerini satabilir ya da kiraya verebilirsin. Her sabah gün sonu hesabı yapılır: kira geliri, emlak vergisi, MTV ve banka faizi.</li>
        <li>Haritada (M) bir yere tıklarsan hedef işareti konur; mini harita seni yönlendirir.</li>
              <li>Ağaçların yanında [E] ile kereste çıkarabilir, keresteyi mobilyacıya satabilirsin.</li>
        <li>Trafikteki ya da galeri otoparkındaki araçlara yaklaşıp [E] ile çalabilirsin; yayalara çarpmamaya dikkat et.</li>
      </ul>
      <div class="menu-buttons"><button class="btn primary" data-act="close">Anladım, oyuna dön</button></div>`;
    this.ui.openModal('guide', 'Oynanış Kılavuzu', html, (el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-act="close"]')) this.ui.closeModal();
      });
    });
  }

  openMenu() {
    const YEAR = 365 * 24 * 60 * 60 * 1000;
    const leftMs = (this.net.nameChangedAt || 0) + YEAR - Date.now();
    const daysLeft = leftMs > 0 ? Math.ceil(leftMs / (24 * 60 * 60 * 1000)) : 0;
    const html = `
      <p class="muted">Oyun içi isim: <b>${escapeHtml(this.net.displayName || this.net.name)}</b> <span class="small">(@${escapeHtml(this.net.name)})</span> · ${this.net.online ? 'Çevrimiçi' : 'Çevrimdışı'}</p>
      <div class="row" style="margin-bottom:10px">
        <input id="rename-input" maxlength="20" value="${escapeHtml(this.net.displayName || this.net.name)}" placeholder="Yeni oyun içi isim" ${daysLeft ? 'disabled' : ''} style="flex:1;padding:7px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.16);background:rgba(15,23,42,0.75);color:#f8fafc" />
        <button class="btn small primary" data-act="rename" ${daysLeft ? 'disabled' : ''}>${daysLeft ? `${daysLeft} gün kaldı` : 'İsim Değiştir (yılda 1)'}</button>
      </div>
      <h3>Grafik kalitesi</h3>
      <div class="menu-buttons">${Object.entries(QUALITY)
        .map(([k, q]) => `<button class="btn ${k === this.quality ? 'primary' : ''}" data-q="${k}">${q.name}</button>`)
        .join('')}</div>
      <p class="muted small">Oyun kasıyorsa "Düşük" seç: gölgeler kapanır, çözünürlük ve görüş mesafesi azalır. Trafik yoğunluğu bir sonraki açılışta ayarlanır.</p>
      <div class="menu-buttons">
        <button class="btn primary" data-act="resume">Oyuna Dön</button>
        <button class="btn" data-act="guide">Oynanış Kılavuzu</button>
        <button class="btn" data-act="save">Kaydet</button>
        <button class="btn danger" data-act="reset">Yeni Oyun (Sıfırla)</button>
      </div>`;
    this.ui.openModal('menu', 'Menü', html, (el) => {
      el.addEventListener('click', (e) => {
        const q = e.target.closest('[data-q]')?.dataset.q;
        if (q) {
          saveQuality(q);
          applyQuality(this, q);
          this.ui.toast(`Grafik kalitesi: ${QUALITY[q].name}`, 'info');
          this.openMenu();
          return;
        }
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'resume') this.ui.closeModal();
        else if (act === 'guide') this.openGuide();
        else if (act === 'rename') {
          const val = el.querySelector('#rename-input')?.value.trim();
          if (!DISPLAY_NAME_RE.test(val)) return this.ui.toast('Oyun içi isim 2-20 karakter olmalı.', 'error');
          if (!this.net.online) return this.ui.toast('İsim değiştirmek için çevrimiçi olmalısın.', 'warn');
          this.net.request('rename', { displayName: val }).then((res) => {
            if (!res.ok) return this.ui.toast(res.reason || 'İsim değiştirilemedi.', 'error');
            this.net.displayName = res.displayName;
            this.net.nameChangedAt = res.nameChangedAt;
            this.player.setName(res.displayName);
            this.updateNetBadge();
            this.ui.toast(`Oyun içi ismin "${res.displayName}" olarak güncellendi!`, 'success');
            this.openMenu();
          });
        }
        else if (act === 'save') {
          this.save();
          this.ui.toast('Oyun kaydedildi.', 'success');
          this.ui.closeModal();
        } else if (act === 'reset' && confirm('Tüm ilerleme silinecek. Emin misin?')) {
          this.noSave = true;
          clearSave(this.net.name);
          this.net.send('reset');
          setTimeout(() => location.reload(), 300);
        }
      });
    });
  }
}

const $ = (id) => document.getElementById(id);
const form = $('auth-form');
const nameInput = $('name-input');
const displayInput = $('display-input');
const passInput = $('pass-input');
const pass2Input = $('pass2-input');
const nameStatus = $('name-status');
const btnPlay = $('btn-play');
const startError = $('start-error');
const loadingText = $('loading-text');
const NAME_HINT = 'Küçük harf, rakam ve alt çizgi (snake_case).';
const AUTH_COPY = {
  login: {
    title: 'Tekrar hoş geldin',
    sub: 'Hesabına giriş yap ve kaldığın yerden devam et.',
    button: 'Giriş Yap',
    switch: 'Hesabın yok mu? <a href="#" data-auth="register">Kayıt ol</a>',
  },
  register: {
    title: 'Hesap oluştur',
    sub: 'Birkaç saniyede kaydol; karakterini bir sonraki adımda seçeceksin.',
    button: 'Kayıt Ol',
    switch: 'Zaten hesabın var mı? <a href="#" data-auth="login">Giriş yap</a>',
  },
};
let authMode = 'login';
let checkTimer = null;
let busy = false;
nameInput.value = lastName();

const setHint = (text, cls = '') => {
  nameStatus.textContent = text;
  nameStatus.className = `field-hint ${cls}`;
};

function syncAuth() {
  const c = AUTH_COPY[authMode];
  document.querySelectorAll('.auth-tab').forEach((b) => {
    const on = b.dataset.auth === authMode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  document.querySelectorAll('.reg-only').forEach((el) => el.classList.toggle('hidden', authMode !== 'register'));
  $('auth-title').textContent = c.title;
  $('auth-sub').textContent = c.sub;
  $('auth-switch').innerHTML = c.switch;
  btnPlay.textContent = c.button;
  passInput.autocomplete = authMode === 'register' ? 'new-password' : 'current-password';
  startError.classList.add('hidden');
  setHint(NAME_HINT);
  scheduleCheck();
}

function scheduleCheck() {
  clearTimeout(checkTimer);
  if (authMode !== 'register') return;
  const name = nameInput.value.trim().toLowerCase();
  if (!name) return setHint(NAME_HINT);
  if (!USERNAME_RE.test(name)) return setHint('3-20 karakter; sadece küçük harf, rakam ve _ (örn: gorkem_simsek).', 'bad');
  setHint('Kontrol ediliyor...');
  checkTimer = setTimeout(async () => {
    const res = await Net.checkName(name);
    if (nameInput.value.trim().toLowerCase() !== name || authMode !== 'register') return;
    if (!res) return setHint('Sunucuya ulaşılamadı; müsaitlik kontrol edilemedi.');
    setHint(res.available ? '✓ Bu kullanıcı adı kullanılabilir.' : `✕ ${res.reason}`, res.available ? 'ok' : 'bad');
  }, 350);
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-auth]');
  if (t && !busy) {
    e.preventDefault();
    authMode = t.dataset.auth;
    syncAuth();
    return;
  }
  const tg = e.target.closest('[data-toggle]');
  if (tg) {
    const inp = $(tg.dataset.toggle);
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    tg.textContent = show ? 'Gizle' : 'Göster';
    tg.setAttribute('aria-label', show ? 'Şifreyi gizle' : 'Şifreyi göster');
  }
});
nameInput.addEventListener('input', () => {
  const low = nameInput.value.toLowerCase();
  if (low !== nameInput.value) nameInput.value = low;
  scheduleCheck();
});
syncAuth();

const assetsReady = Promise.all([loadCharacters(), loadVehicleModels()]);

function setBusy(on, text = '') {
  busy = on;
  for (const el of [nameInput, displayInput, passInput, pass2Input, btnPlay]) el.disabled = on;
  loadingText.textContent = text;
  loadingText.classList.toggle('hidden', !on);
}

function startFail(msg) {
  startError.textContent = msg;
  startError.classList.remove('hidden');
  setBusy(false);
}

async function play(e) {
  e?.preventDefault();
  if (busy) return;
  const name = nameInput.value.trim().toLowerCase();
  const displayName = displayInput.value.trim() || name;
  const password = passInput.value;
  startError.classList.add('hidden');
  if (!USERNAME_RE.test(name)) return startFail('Kullanıcı adı 3-20 karakter olmalı; sadece küçük harf, rakam ve _ (örn: gorkem_simsek).');
  if (authMode === 'register' && !DISPLAY_NAME_RE.test(displayName)) return startFail('Oyun içi isim 2-20 karakter olmalı.');
  if (password.length < 3) return startFail('Şifre en az 3 karakter olmalı.');
  if (authMode === 'register' && password !== pass2Input.value) return startFail('Şifreler eşleşmiyor.');
  initAudio();
  setBusy(true, authMode === 'register' ? 'Hesap oluşturuluyor...' : 'Giriş yapılıyor...');
  const net = new Net();
  let welcome;
  try {
    welcome = await net.connect(name, password, authMode, displayName);
  } catch (err) {
    startFail(err.message);
    return;
  }
  rememberName(name);
  loadingText.textContent = 'Modeller yükleniyor...';
  try {
    await assetsReady;
  } catch (err) {
    startFail('Modeller yüklenemedi. Sayfayı yenileyin.');
    throw err;
  }
  const local = loadState(name);
  const remote = welcome.profile?.state ? normalizeState(welcome.profile.state) : null;
  if (remote && !remote.savedAt) remote.savedAt = welcome.profile.t || 0;
  let state = local && remote ? (remote.savedAt > local.savedAt ? remote : local) : local || remote;
  if (!state) state = defaultState();

  let character = welcome.character || null;
  if (!character && welcome.offline && state.characterLocked) character = { avatar: state.avatar, look: state.look };
  if (!character) {
    $('start-screen').classList.add('hidden');
    character = await chooseCharacter({
      initial: local || remote ? { avatar: state.avatar, look: state.look } : null,
      onConfirm: async (ch) => {
        if (!net.online) return { ok: true, character: ch };
        const res = await net.request('setCharacter', { character: ch });
        return res.ok ? { ok: true, character: res.character } : { ok: false, reason: res.reason, character: res.character };
      },
    });
  }
  state.avatar = validKind(character.avatar);
  state.look = { ...state.look, ...character.look };
  state.characterLocked = true;

  let game;
  try {
    game = new Game(state, net);
  } catch (err) {
    $('start-screen').classList.remove('hidden');
    startFail(`Oyun başlatılamadı: ${err.message}`);
    throw err;
  }
  $('start-screen').classList.add('hidden');
  window.game = game;
  game.begin(welcome.pending || []);
}

form.addEventListener('submit', play);
