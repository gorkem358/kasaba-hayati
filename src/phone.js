import { COMPANIES } from './shared/market.js';
import { vehicleById, clothById } from './shared/catalog.js';
import { furnitureById, parseKey } from './data.js';
import { formatMoney } from './utils.js';
import { clothIcon } from './clothing.js';
import { sfx } from './audio.js';

const TABS = [
  ['borsa', 'Borsa'],
  ['pazar', '2. El Pazar'],
  ['oyuncular', 'Oyuncular'],
  ['cekici', 'Çekici'],
];
const TOW_PRICE = 60;

const fmt2 = (v) => v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export class Phone {
  constructor(game) {
    this.game = game;
    this.tab = 'borsa';
    this.sub = 'ilanlar';
    this.busy = false;
    game.net.on('prices', () => this.onPrices());
    game.net.on('listings', () => {
      if (this.isOpen() && this.tab === 'pazar') this.render();
    });
  }

  get st() {
    return this.game.state;
  }

  isOpen() {
    return this.game.ui.modalId === 'phone';
  }

  open(tab = this.tab) {
    this.tab = tab;
    this.render();
  }

  render() {
    const g = this.game;
    const tabs = TABS.map(([id, label]) => `<button class="tab ${this.tab === id ? 'active' : ''}" data-tab="${id}">${label}</button>`).join('');
    const body = { borsa: () => this.borsaHtml(), pazar: () => this.pazarHtml(), oyuncular: () => this.playersHtml(), cekici: () => this.towHtml() }[this.tab]();
    const status = g.net.online ? '<span class="net on">Çevrimiçi</span>' : '<span class="net off">Çevrimdışı</span>';
    g.ui.openModal('phone', 'Telefon', `<div class="tabs">${tabs}${status}</div><div class="tab-body">${body}</div>`, (el) => {
      this.el = el;
      el.addEventListener('click', (e) => this.onClick(e));
      if (this.tab === 'borsa') this.drawCharts();
    }, true);
  }

  // ---------- Borsa ----------
  portfolioValue() {
    const net = this.game.net;
    let value = 0;
    let cost = 0;
    for (const [sym, h] of Object.entries(this.st.portfolio)) {
      value += h.qty * net.price(sym);
      cost += h.cost;
    }
    return { value, cost };
  }

  borsaHtml() {
    const net = this.game.net;
    const { value, cost } = this.portfolioValue();
    const pl = value - cost;
    const rows = COMPANIES.map((def) => {
      const c = net.market.companies.find((x) => x.sym === def.sym);
      const h = this.st.portfolio[def.sym];
      const ref = c.history[Math.max(0, c.history.length - 40)];
      const ch = ((c.price - ref) / ref) * 100;
      return `<div class="stock" data-sym="${def.sym}">
        <canvas class="spark" width="140" height="38" data-spark="${def.sym}"></canvas>
        <div class="grow"><b>${def.name}</b> <span class="muted small">${def.sym} · ${def.sector}</span>
          <div class="small">${h ? `Sende: <b>${h.qty}</b> lot · ort. ${fmt2(h.cost / h.qty)} KD` : '<span class="muted">Hissen yok</span>'}</div></div>
        <div class="price"><b data-price="${def.sym}">${fmt2(c.price)}</b>
          <span class="chg ${ch >= 0 ? 'up' : 'down'}" data-chg="${def.sym}">${ch >= 0 ? '▲' : '▼'} %${fmt2(Math.abs(ch))}</span></div>
        <input type="number" class="qty" min="1" value="10" data-qty="${def.sym}">
        <button class="btn small primary" data-trade="buy" data-s="${def.sym}">Al</button>
        <button class="btn small" data-trade="sell" data-s="${def.sym}" ${h ? '' : 'disabled'}>Sat</button>
      </div>`;
    }).join('');
    return `<div class="inv-stats">
        <div><span class="muted">Nakit</span><strong>${formatMoney(this.st.money)} KD</strong></div>
        <div><span class="muted">Portföy</span><strong data-pv>${formatMoney(value)} KD</strong></div>
        <div><span class="muted">Kâr / Zarar</span><strong data-pl class="${pl >= 0 ? 'up' : 'down'}">${pl >= 0 ? '+' : ''}${formatMoney(pl)} KD</strong></div>
      </div>
      <p class="muted small">Fiyatlar her 3 saniyede güncellenir; oyuncuların alım-satımı ve haberler fiyatı etkiler. Değişim son 2 dakikaya göredir.</p>
      ${rows}`;
  }

  drawCharts() {
    if (!this.el) return;
    for (const cv of this.el.querySelectorAll('[data-spark]')) {
      const c = this.game.net.market.companies.find((x) => x.sym === cv.dataset.spark);
      const h = c.history.slice(-80);
      const ctx = cv.getContext('2d');
      const min = Math.min(...h);
      const max = Math.max(...h);
      const span = max - min || 1;
      ctx.clearRect(0, 0, cv.width, cv.height);
      const up = h[h.length - 1] >= h[0];
      ctx.strokeStyle = up ? '#22c55e' : '#ef4444';
      ctx.fillStyle = up ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      h.forEach((v, i) => {
        const x = (i / (h.length - 1)) * cv.width;
        const y = cv.height - 3 - ((v - min) / span) * (cv.height - 6);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.stroke();
      ctx.lineTo(cv.width, cv.height);
      ctx.lineTo(0, cv.height);
      ctx.fill();
    }
  }

  onPrices() {
    if (!this.isOpen() || this.tab !== 'borsa' || !this.el) return;
    const net = this.game.net;
    for (const c of net.market.companies) {
      const p = this.el.querySelector(`[data-price="${c.sym}"]`);
      const chEl = this.el.querySelector(`[data-chg="${c.sym}"]`);
      if (!p) continue;
      const ref = c.history[Math.max(0, c.history.length - 40)];
      const ch = ((c.price - ref) / ref) * 100;
      p.textContent = fmt2(c.price);
      chEl.textContent = `${ch >= 0 ? '▲' : '▼'} %${fmt2(Math.abs(ch))}`;
      chEl.className = `chg ${ch >= 0 ? 'up' : 'down'}`;
    }
    const { value, cost } = this.portfolioValue();
    const pl = value - cost;
    const pv = this.el.querySelector('[data-pv]');
    const plEl = this.el.querySelector('[data-pl]');
    if (pv) pv.textContent = `${formatMoney(value)} KD`;
    if (plEl) {
      plEl.textContent = `${pl >= 0 ? '+' : ''}${formatMoney(pl)} KD`;
      plEl.className = pl >= 0 ? 'up' : 'down';
    }
    this.drawCharts();
  }

  async trade(sym, side) {
    const g = this.game;
    const st = this.st;
    const input = this.el.querySelector(`[data-qty="${sym}"]`);
    let qty = Math.max(1, Math.floor(Number(input?.value) || 0));
    const price = g.net.price(sym);
    const h = st.portfolio[sym];
    if (side === 'sell') {
      if (!h) return;
      qty = Math.min(qty, h.qty);
    } else if (price * 1.01 * qty > st.money) {
      qty = Math.floor(st.money / (price * 1.01));
      if (qty < 1) {
        g.ui.toast('Bu hisse için yeterli nakdin yok.', 'error');
        return;
      }
    }
    this.busy = true;
    const res = await g.net.trade(sym, side === 'buy' ? qty : -qty);
    this.busy = false;
    if (!res.ok) {
      g.ui.toast('İşlem gerçekleşmedi, tekrar dene.', 'error');
      return;
    }
    const total = Math.round(res.price * qty * 100) / 100;
    if (side === 'buy') {
      const cost = Math.min(total, st.money);
      st.money -= cost;
      g.economy.record(-cost, 'borsa', `${sym} alım`);
      const cur = st.portfolio[sym] || { qty: 0, cost: 0 };
      st.portfolio[sym] = { qty: cur.qty + qty, cost: cur.cost + cost };
      g.ui.toast(`${qty} lot ${sym} alındı (${fmt2(res.price)} KD)`, 'success');
    } else {
      const cur = st.portfolio[sym];
      const basis = (cur.cost * qty) / cur.qty;
      st.money += total;
      g.economy.record(total, 'borsa', `${sym} satış`);
      cur.qty -= qty;
      cur.cost -= basis;
      if (cur.qty <= 0) delete st.portfolio[sym];
      const pl = total - basis;
      if (pl > 0) g.quests.event('earn', pl);
      g.ui.toast(`${qty} lot ${sym} satıldı: ${formatMoney(total)} KD (${pl >= 0 ? '+' : ''}${formatMoney(pl)} KD)`, pl >= 0 ? 'success' : 'warn');
    }
    st.money = Math.round(st.money * 100) / 100;
    g.ui.setMoney(st.money);
    sfx.coin();
    g.save();
    this.render();
  }

  // ---------- 2. El Pazar ----------
  itemInfo(item) {
    const g = this.game;
    if (item.kind === 'car') {
      const v = vehicleById(item.model);
      return { name: v.name, retail: v.price, icon: `<img class="row-thumb" src="${g.vehicles.thumb(item.model, item.color)}" alt="">`, tag: 'Araç' };
    }
    if (item.kind === 'cloth') {
      const c = clothById(item.id);
      return { name: c.name, retail: c.price, icon: clothIcon(c), tag: 'Kıyafet' };
    }
    const { id, color, def } = parseKey(item.key);
    return { name: def?.name || id, retail: furnitureById(id)?.price || 0, icon: `<img class="row-thumb" src="${g.thumbs.get(id, color)}" alt="">`, tag: 'Mobilya' };
  }

  pazarHtml() {
    const g = this.game;
    if (!g.net.online) return '<p class="muted">2. el pazar için sunucuya bağlı olmalısın. Sunucu açıkken oyuna yeniden gir.</p>';
    const subs = [['ilanlar', 'Tüm İlanlar'], ['ver', 'İlan Ver'], ['benim', 'İlanlarım']]
      .map(([id, l]) => `<button class="chip ${this.sub === id ? 'active' : ''}" data-sub="${id}">${l}</button>`)
      .join('');
    let body = '';
    const me = g.net.name;
    if (this.sub === 'ilanlar') {
      const list = g.net.listings.filter((l) => l.seller !== me).sort((a, b) => b.t - a.t);
      body = list.length
        ? list
            .map((l) => {
              const info = this.itemInfo(l.item);
              const deal = l.price < info.retail ? `<span class="up small">%${Math.round((1 - l.price / info.retail) * 100)} ucuz</span>` : '';
              return `<div class="row">${info.icon}<span class="grow"><b>${info.name}</b> <span class="muted small">${info.tag} · Satıcı: ${l.seller}${l.npc ? ' (NPC)' : ''}</span><br><span class="muted small">Sıfırı ${formatMoney(info.retail)} KD</span> ${deal}</span>
                <button class="btn small primary" data-buyl="${l.id}" ${this.st.money < l.price ? 'disabled' : ''}>${formatMoney(l.price)} KD</button></div>`;
            })
            .join('')
        : '<p class="muted">Şu an ilan yok.</p>';
    } else if (this.sub === 'ver') {
      const items = [];
      for (const c of this.st.cars) {
        if (g.vehicles.driving?.rec.uid === c.uid) continue;
        items.push({ ref: `car:${c.uid}`, item: { kind: 'car', model: c.model, color: c.color } });
      }
      for (const [id] of Object.entries(this.st.clothes.owned)) {
        if (g.clothing.spare(id) > 0) items.push({ ref: `cloth:${id}`, item: { kind: 'cloth', id }, count: g.clothing.spare(id) });
      }
      for (const [key, n] of Object.entries(this.st.furniture)) if (n > 0) items.push({ ref: `furn:${key}`, item: { kind: 'furniture', key }, count: n });
      body = items.length
        ? items
            .map(({ ref, item, count }) => {
              const info = this.itemInfo(item);
              return `<div class="row">${info.icon}<span class="grow"><b>${info.name}</b>${count > 1 ? ` <span class="badge">x${count}</span>` : ''} <span class="muted small">${info.tag} · Sıfırı ${formatMoney(info.retail)} KD</span></span>
                <input type="number" class="qty wide" min="1" value="${Math.round(info.retail * 0.7)}" data-price-for="${ref}">
                <button class="btn small primary" data-listref="${ref}">İlana koy</button></div>`;
            })
            .join('')
        : '<p class="muted">İlana koyabileceğin eşyan yok (araç, giyilmeyen kıyafet veya depodaki mobilya).</p>';
      body = `<p class="muted small">Sıfır fiyatının %90'ından ucuz ilanları bir süre sonra NPC alıcılar da satın alabilir. Sen çevrimdışıyken satılsa bile paran sonraki girişte hesabına geçer.</p>${body}`;
    } else {
      const mine = g.net.listings.filter((l) => l.seller === me);
      body = mine.length
        ? mine
            .map((l) => {
              const info = this.itemInfo(l.item);
              return `<div class="row">${info.icon}<span class="grow"><b>${info.name}</b> <span class="muted small">${info.tag}</span></span><b>${formatMoney(l.price)} KD</b>
                <button class="btn small danger" data-unlist="${l.id}">Kaldır</button></div>`;
            })
            .join('')
        : '<p class="muted">Aktif ilanın yok.</p>';
    }
    return `<div class="chips">${subs}</div>${body}`;
  }

  grant(item) {
    const g = this.game;
    const st = this.st;
    if (item.kind === 'car') {
      g.vehicles.add(item.model, item.color);
      return 'Araç galerinin önüne park edildi.';
    }
    if (item.kind === 'cloth') {
      g.clothing.addItem(item.id);
      return 'Kıyafet gardırobuna eklendi.';
    }
    st.furniture[item.key] = (st.furniture[item.key] || 0) + 1;
    return 'Mobilya depona eklendi.';
  }

  async buyListing(id) {
    const g = this.game;
    const l = g.net.listings.find((x) => x.id === id);
    if (!l || this.st.money < l.price) return;
    const res = await g.net.request('buy', { listingId: id, money: this.st.money });
    if (!res.ok) {
      g.ui.toast('İlan artık mevcut değil.', 'error');
      return;
    }
    this.st.money -= res.price;
    g.economy.record(-res.price, 'pazar', '2. el alım');
    g.ui.setMoney(this.st.money);
    sfx.coin();
    const where = this.grant(res.item);
    g.ui.toast(`${this.itemInfo(res.item).name} satın alındı! ${where}`, 'success', 5000);
    g.save();
    this.render();
  }

  async listItem(ref) {
    const g = this.game;
    const st = this.st;
    const price = Math.round(Number(this.el.querySelector(`[data-price-for="${CSS.escape(ref)}"]`)?.value));
    if (!(price > 0)) return;
    const [kind, ...rest] = ref.split(':');
    const key = rest.join(':');
    let item;
    if (kind === 'car') {
      const c = st.cars.find((x) => x.uid === key);
      if (!c) return;
      item = { kind: 'car', model: c.model, color: c.color };
    } else if (kind === 'cloth') item = { kind: 'cloth', id: key };
    else item = { kind: 'furniture', key };
    const res = await g.net.request('list', { item, price });
    if (!res.ok) {
      g.ui.toast('İlan verilemedi.', 'error');
      return;
    }
    if (kind === 'car') g.vehicles.remove(key);
    else if (kind === 'cloth') g.clothing.addItem(key, -1);
    else {
      st.furniture[key]--;
      if (!st.furniture[key]) delete st.furniture[key];
    }
    g.ui.toast(`İlan yayında: ${formatMoney(price)} KD`, 'success');
    g.save();
    this.sub = 'benim';
    this.render();
  }

  async unlist(id) {
    const g = this.game;
    const res = await g.net.request('unlist', { listingId: id });
    if (!res.ok) return;
    const where = this.grant(res.item);
    g.ui.toast(`İlan kaldırıldı. ${where}`, 'info');
    g.save();
    this.render();
  }

  // ---------- Oyuncular / Çekici ----------
  playersHtml() {
    const g = this.game;
    if (!g.net.online) return '<p class="muted">Çevrimdışı oynuyorsun.</p>';
    const names = [g.net.name, ...g.remotes.names()];
    return `<p class="muted">Şu an oyunda ${names.length} kişi var. Sohbet için <kbd>Enter</kbd>.</p>
      ${names.map((n) => `<div class="row"><span class="dot-online"></span><span class="grow">${n}${n === g.net.name ? ' <span class="muted">(sen)</span>' : ''}</span></div>`).join('')}`;
  }

  towHtml() {
    const g = this.game;
    if (!this.st.cars.length) return '<p class="muted">Henüz aracın yok. Çarşıdaki Oto Galeri\'den alabilirsin.</p>';
    if (g.inside) return '<p class="muted">Evin içindeyken çekici çağıramazsın.</p>';
    return `<p class="muted">Çekici aracını yanına getirir: ${TOW_PRICE} KD.</p>${this.st.cars
      .map((c) => {
        const v = vehicleById(c.model);
        const dist = Math.round(Math.hypot(c.x - g.player.pos.x, c.z - g.player.pos.z));
        return `<div class="row"><img class="row-thumb" src="${g.vehicles.thumb(c.model, c.color)}" alt=""><span class="grow">${v.name} <span class="muted small">${dist} m uzakta</span></span>
          <button class="btn small primary" data-tow="${c.uid}" ${g.vehicles.driving?.rec.uid === c.uid || this.st.money < TOW_PRICE ? 'disabled' : ''}>Getir (${TOW_PRICE} KD)</button></div>`;
      })
      .join('')}`;
  }

  tow(uid) {
    const g = this.game;
    if (!g.spend(TOW_PRICE, 'arac', 'Çekici')) return;
    const p = g.player.pos;
    const ry = g.player.mesh.rotation.y;
    const right = { x: -Math.cos(ry), z: Math.sin(ry) };
    let spot = { x: p.x + right.x * 3, z: p.z + right.z * 3, ry };
    const test = { x: spot.x, z: spot.z };
    g.world.colliders.resolve(test, 1.2, test);
    spot = { ...spot, x: test.x, z: test.z };
    g.vehicles.tow(uid, spot);
    g.ui.toast('Çekici aracını yanına bıraktı.', 'success');
    g.ui.closeModal();
    g.save();
  }

  onClick(e) {
    const t = e.target;
    const tab = t.closest('[data-tab]')?.dataset.tab;
    if (tab) return this.open(tab);
    const sub = t.closest('[data-sub]')?.dataset.sub;
    if (sub) {
      this.sub = sub;
      return this.render();
    }
    if (this.busy) return;
    const tr = t.closest('[data-trade]');
    if (tr) return this.trade(tr.dataset.s, tr.dataset.trade);
    const buyl = t.closest('[data-buyl]')?.dataset.buyl;
    if (buyl) return this.buyListing(Number(buyl));
    const listref = t.closest('[data-listref]')?.dataset.listref;
    if (listref) return this.listItem(listref);
    const unl = t.closest('[data-unlist]')?.dataset.unlist;
    if (unl) return this.unlist(Number(unl));
    const tow = t.closest('[data-tow]')?.dataset.tow;
    if (tow) return this.tow(tow);
    return null;
  }
}

export function openBank(game) {
  const st = game.state;
  const html = `<p class="muted">Veznedar Sibel: "Bankadaki paran serserilere karşı güvende. Her sabah %1 faiz (günlük en fazla 500 KD) ekliyoruz."</p>
    <div class="inv-stats">
      <div><span class="muted">Nakit</span><strong>${formatMoney(st.money)} KD</strong></div>
      <div><span class="muted">Hesap</span><strong>${formatMoney(st.bank)} KD</strong></div>
    </div>
    <div class="bank-row"><input type="number" min="1" id="bank-amt" class="qty wide" placeholder="Tutar">
      <button class="btn primary" data-act="dep">Yatır</button><button class="btn" data-act="wd">Çek</button></div>
    <div class="chips"><button class="chip" data-act="depall">Tüm nakdi yatır</button><button class="chip" data-act="wdall">Hepsini çek</button></div>`;
  game.ui.openModal('bank', 'Kasaba Bankası', html, (el) => {
    el.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      const amt = Math.floor(Number(el.querySelector('#bank-amt').value) || 0);
      let move = 0;
      if (act === 'dep') move = Math.min(amt, Math.floor(st.money));
      else if (act === 'wd') move = -Math.min(amt, st.bank);
      else if (act === 'depall') move = Math.floor(st.money);
      else if (act === 'wdall') move = -st.bank;
      if (!move) return;
      st.money -= move;
      st.bank += move;
      game.ui.setMoney(st.money);
      sfx.coin();
      game.save();
      openBank(game);
    });
  });
}
