import {
  FISH, FISH_KG, APPLE_KG, WOOD_KG, WOOD_PRICE, PACKAGE_KG, CARRY_LIMIT, TRUNK_LIMIT, APPLE_PRICE, HOUSES, ITEMS, itemById,
} from './data.js';
import { vehicleById } from './shared/catalog.js';
import { formatMoney, hashStr, seeded, hexColor, escapeHtml } from './utils.js';
import { sfx } from './audio.js';

export const CATS = {
  is: 'İş geliri',
  gorev: 'Görev ödülü',
  kira: 'Kira geliri',
  faiz: 'Banka faizi',
  borsa: 'Borsa',
  satis: 'Varlık satışı',
  pazar: '2. el pazar',
  yemek: 'Yemek',
  market: 'Market',
  ev: 'Ev alımı',
  vergi: 'Vergi / aidat',
  arac: 'Araç',
  giyim: 'Giyim',
  mobilya: 'Mobilya',
  ulasim: 'Ulaşım',
  ceza: 'Ceza / masraf',
  hediye: 'Hediye',
  diger: 'Diğer',
};

const HOUSE_TAX = 0.002;
const RENT_RATE = 0.011;
const CAR_TAX = 0.0012;
export const BANK_RATE = 0.01;
export const BANK_INTEREST_CAP = 500;
export const HOUSE_SELL_RATIO = 0.85;

// Her gün için deterministik piyasa çarpanı (tüm oyuncularda aynı)
function dayFactor(day, key, spread) {
  const r = seeded(hashStr(`${key}:${day}`))();
  return 1 + (r * 2 - 1) * spread;
}

export class Economy {
  constructor(game) {
    this.game = game;
  }

  get st() {
    return this.game.state;
  }

  // ---- Kasa defteri ----
  record(amount, cat = 'diger', note = '') {
    const st = this.st;
    if (!amount) return;
    const book = amount > 0 ? st.dayBook.income : st.dayBook.expense;
    book[cat] = (book[cat] || 0) + Math.abs(amount);
    st.ledger.push({ d: st.day, m: Math.round(st.minutes), a: Math.round(amount), c: cat, n: note });
    if (st.ledger.length > 80) st.ledger.splice(0, st.ledger.length - 80);
  }

  // ---- Fiyatlar ----
  fishPrice(id) {
    const f = FISH.find((x) => x.id === id);
    const sold = this.st.sold.fish[id] || 0;
    const sat = Math.max(0.55, 1 - sold * 0.035);
    return Math.max(1, Math.round(f.price * dayFactor(this.st.day, `fish-${id}`, 0.18) * sat));
  }

  applePrice() {
    const sat = Math.max(0.5, 1 - (this.st.sold.apples || 0) * 0.008);
    return Math.max(2, Math.round(APPLE_PRICE * dayFactor(this.st.day, 'apple', 0.2) * sat));
  }

  woodPrice() {
    const sat = Math.max(0.55, 1 - (this.st.sold.wood || 0) * 0.012);
    return Math.max(4, Math.round(WOOD_PRICE * dayFactor(this.st.day, 'wood', 0.18) * sat));
  }

  itemPrice(id) {
    const it = itemById(id);
    return Math.max(1, Math.round(it.price * dayFactor(this.st.day, `item-${it.shelf}`, 0.08)));
  }

  trend(base, now) {
    const p = Math.round(((now - base) / base) * 100);
    if (Math.abs(p) < 2) return '<span class="muted">±0%</span>';
    return p > 0 ? `<span class="up">▲${p}%</span>` : `<span class="down">▼${-p}%</span>`;
  }

  houseValue(id) {
    const h = HOUSES.find((x) => x.id === id);
    const st = this.st;
    const wave = Math.sin(st.day * 0.35 + (hashStr(id) % 100)) * 0.06;
    const growth = Math.min(0.25, st.day * 0.004);
    return Math.round((h.price * (1 + wave + growth)) / 10) * 10;
  }

  rentOf(id) {
    return Math.round(this.houseValue(id) * RENT_RATE);
  }

  // ---- Taşıma kapasitesi ----
  bagKg() {
    const st = this.st;
    let kg = 0;
    for (const [id, n] of Object.entries(st.fish)) kg += (FISH_KG[id] || 0.5) * n;
    kg += (st.apples || 0) * APPLE_KG;
    kg += (st.wood || 0) * WOOD_KG;
    for (const [id, n] of Object.entries(st.items)) kg += (itemById(id)?.kg || 0) * n;
    if (this.game.delivery?.active) kg += PACKAGE_KG;
    return Math.round(kg * 100) / 100;
  }

  get limit() {
    return CARRY_LIMIT;
  }

  canCarry(kg, quiet = false) {
    const ok = this.bagKg() + kg <= CARRY_LIMIT + 1e-6;
    if (!ok && !quiet) {
      this.game.ui.toast(`Çantan dolu! (${this.bagKg().toFixed(1)} / ${CARRY_LIMIT} kg) Eşyalarını evdeki depoya ya da arabanın bagajına bırak.`, 'warn', 4500);
      sfx.fail();
    }
    return ok;
  }

  bagHtml() {
    const kg = this.bagKg();
    const p = Math.min(100, (kg / CARRY_LIMIT) * 100);
    return `<div class="bag"><span>Çanta</span><div class="bar"><i style="width:${p}%;background:${p > 90 ? '#ef4444' : p > 70 ? '#f59e0b' : '#22c55e'}"></i></div><b>${kg.toFixed(1)} / ${CARRY_LIMIT} kg</b></div>`;
  }

  addItem(id, n = 1) {
    const st = this.st;
    st.items[id] = (st.items[id] || 0) + n;
    if (st.items[id] <= 0) delete st.items[id];
  }

  useItem(id) {
    const g = this.game;
    const it = itemById(id);
    if (!it || !(this.st.items[id] > 0)) return;
    if (it.cook) {
      g.ui.toast(`${it.name} pişirilmeli. Evindeki mutfak tezgahında pişirebilirsin.`, 'warn');
      return;
    }
    if (!it.hunger && !it.energy) {
      g.ui.toast(`${it.name} yenmez; birine hediye edebilirsin.`, 'info');
      return;
    }
    this.addItem(id, -1);
    g.needs.eat(it);
  }

  // ---- Depo ve bagaj ----
  container(kind, key) {
    const st = this.st;
    if (kind === 'home') return { box: st.storage, limit: Infinity, title: 'Ev Deposu' };
    st.trunks[key] ||= { fish: {}, items: {}, apples: 0 };
    return { box: st.trunks[key], limit: TRUNK_LIMIT, title: 'Bagaj' };
  }

  boxKg(box) {
    let kg = (box.apples || 0) * APPLE_KG + (box.wood || 0) * WOOD_KG;
    for (const [id, n] of Object.entries(box.fish || {})) kg += (FISH_KG[id] || 0.5) * n;
    for (const [id, n] of Object.entries(box.items || {})) kg += (itemById(id)?.kg || 0) * n;
    return kg;
  }

  openStorage(kind, key) {
    const g = this.game;
    const st = this.st;
    const { box, limit, title } = this.container(kind, key);
    const rows = (src, side) => {
      const out = [];
      if (src.apples) out.push(['apples', '', 'Elma', src.apples, APPLE_KG, '#d62828']);
      if (src.wood) out.push(['wood', '', 'Kereste', src.wood, WOOD_KG, '#92400e']);
      for (const f of FISH) if (src.fish?.[f.id]) out.push(['fish', f.id, f.name, src.fish[f.id], FISH_KG[f.id], hexColor(f.color)]);
      for (const it of ITEMS) if (src.items?.[it.id]) out.push(['items', it.id, it.name, src.items[it.id], it.kg, hexColor(it.color)]);
      if (!out.length) return '<p class="muted">Boş.</p>';
      return out
        .map(([t, id, name, n, kg, col]) => `<div class="row"><span class="fish-dot" style="background:${col}"></span>
          <span class="grow">${escapeHtml(name)} <span class="muted">x${n} · ${(kg * n).toFixed(1)} kg</span></span>
          <button class="btn small" data-mv="${side}" data-t="${t}" data-id="${id}" data-n="1">1</button>
          <button class="btn small primary" data-mv="${side}" data-t="${t}" data-id="${id}" data-n="all">Hepsi</button></div>`)
        .join('');
    };
    const bag = { fish: st.fish, items: st.items, apples: st.apples, wood: st.wood || 0 };
    const html = `
      ${this.bagHtml()}
      <div class="two-col">
        <div><h3>Üzerinde</h3>${rows(bag, 'put')}</div>
        <div><h3>${title} <span class="muted small">${limit === Infinity ? 'sınırsız' : `${this.boxKg(box).toFixed(1)} / ${limit} kg`}</span></h3>${rows(box, 'take')}</div>
      </div>`;
    g.ui.openModal('storage', title, html, (el) => {
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-mv]');
        if (!b) return;
        const { mv, t, id } = b.dataset;
        const from = mv === 'put' ? bag : box;
        const have = t === 'apples' || t === 'wood' ? from[t] : from[t][id];
        let n = b.dataset.n === 'all' ? have : 1;
        const unit = t === 'apples' ? APPLE_KG : t === 'wood' ? WOOD_KG : t === 'fish' ? FISH_KG[id] || 0.5 : itemById(id).kg;
        if (mv === 'take') {
          const room = Math.floor((CARRY_LIMIT - this.bagKg()) / unit + 1e-6);
          n = Math.min(n, room);
          if (n <= 0) return this.canCarry(unit);
        } else if (limit !== Infinity) {
          const room = Math.floor((limit - this.boxKg(box)) / unit + 1e-6);
          n = Math.min(n, room);
          if (n <= 0) {
            g.ui.toast('Bagaj dolu!', 'warn');
            return;
          }
        }
        const move = (src, dst) => {
          if (t === 'apples' || t === 'wood') {
            src[t] -= n;
            dst[t] = (dst[t] || 0) + n;
          } else {
            src[t][id] -= n;
            if (!src[t][id]) delete src[t][id];
            dst[t] ||= {};
            dst[t][id] = (dst[t][id] || 0) + n;
          }
        };
        if (mv === 'put') {
          move(bag, box);
          st.apples = bag.apples;
          st.wood = bag.wood;
        } else {
          move(box, bag);
          st.apples = bag.apples;
          st.wood = bag.wood;
        }
        sfx.click();
        g.save();
        this.openStorage(kind, key);
      });
    }, true);
  }

  // ---- Gün sonu hesabı ----
  settleDay() {
    const g = this.game;
    const st = this.st;
    const lines = [];
    let net = 0;
    const add = (amt, cat, note) => {
      if (!amt) return;
      st.money += amt;
      net += amt;
      this.record(amt, cat, note);
      lines.push(`${note}: ${amt > 0 ? '+' : ''}${formatMoney(amt)} KD`);
    };
    for (const id of st.ownedHouses) {
      const h = HOUSES.find((x) => x.id === id);
      if (st.rentals[id]) add(this.rentOf(id), 'kira', `${h.name} kirası`);
      add(-Math.round(h.price * HOUSE_TAX), 'vergi', `${h.name} emlak vergisi`);
    }
    for (const c of st.cars) {
      const v = vehicleById(c.model);
      if (v) add(-Math.max(3, Math.round(v.price * CAR_TAX)), 'vergi', `${v.name} MTV`);
    }
    if (st.bank > 0) {
      const interest = Math.min(BANK_INTEREST_CAP, Math.round(st.bank * BANK_RATE));
      st.bank += interest;
      this.record(interest, 'faiz', 'Banka faizi');
      lines.push(`Banka faizi (hesaba): +${formatMoney(interest)} KD`);
    }
    const prev = { ...st.dayBook, day: st.day - 1 };
    st.lastReport = { day: st.day - 1, income: prev.income, expense: prev.expense, lines, net };
    st.dayBook = { income: {}, expense: {} };
    st.sold = { fish: {}, apples: 0 };
    g.ui.setMoney(st.money);
    return { lines, net };
  }

  reportHtml(rep = this.st.lastReport) {
    const st = this.st;
    const sum = (o) => Object.values(o || {}).reduce((s, v) => s + v, 0);
    const list = (o, sign) =>
      Object.entries(o || {})
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => `<div class="row tight"><span class="grow">${CATS[k] || k}</span><b class="${sign > 0 ? 'up' : 'down'}">${sign > 0 ? '+' : '-'}${formatMoney(v)}</b></div>`)
        .join('') || '<p class="muted small">Kayıt yok.</p>';
    const today = st.dayBook;
    const fixed = this.fixedCosts();
    return `
      <div class="inv-stats">
        <div><span class="muted">Bugün gelir</span><strong class="up">+${formatMoney(sum(today.income))}</strong></div>
        <div><span class="muted">Bugün gider</span><strong class="down">-${formatMoney(sum(today.expense))}</strong></div>
        <div><span class="muted">Günlük sabit gider</span><strong>${formatMoney(fixed.cost)}</strong></div>
        <div><span class="muted">Günlük kira geliri</span><strong>${formatMoney(fixed.rent)}</strong></div>
      </div>
      <div class="two-col">
        <div><h3>Bugünkü gelirler</h3>${list(today.income, 1)}</div>
        <div><h3>Bugünkü giderler</h3>${list(today.expense, -1)}</div>
      </div>
      ${rep ? `<h3>${rep.day}. gün kapanışı</h3><ul class="facts">${rep.lines.map((l) => `<li>${l}</li>`).join('') || '<li>Sabit gelir/gider yoktu.</li>'}</ul>` : ''}
      <h3>Son hareketler</h3>
      ${st.ledger.slice(-12).reverse().map((e) => `<div class="row tight"><span class="muted small">${e.d}. gün</span><span class="grow">${escapeHtml(e.n || CATS[e.c] || e.c)}</span><b class="${e.a > 0 ? 'up' : 'down'}">${e.a > 0 ? '+' : ''}${formatMoney(e.a)}</b></div>`).join('') || '<p class="muted">Henüz hareket yok.</p>'}
      <p class="muted small">Kasaba ekonomisi: balık ve elma fiyatları her gün değişir, aynı gün çok satış yapınca fiyat düşer (ertesi gün toparlanır). Evler emlak vergisi, araçlar MTV öder; kiraya verdiğin evler her sabah kira getirir.</p>`;
  }

  fixedCosts() {
    const st = this.st;
    let cost = 0;
    let rent = 0;
    for (const id of st.ownedHouses) {
      cost += Math.round(HOUSES.find((x) => x.id === id).price * HOUSE_TAX);
      if (st.rentals[id]) rent += this.rentOf(id);
    }
    for (const c of st.cars) {
      const v = vehicleById(c.model);
      if (v) cost += Math.max(3, Math.round(v.price * CAR_TAX));
    }
    return { cost, rent };
  }
}
