import { HOUSES, furnitureById, furnitureKey } from './data.js';
import { HOUSE_SELL_RATIO } from './economy.js';
import { formatMoney } from './utils.js';
import { sfx } from './audio.js';

export class Realty {
  constructor(game) {
    this.game = game;
  }

  get st() {
    return this.game.state;
  }

  open(id) {
    const g = this.game;
    const st = this.st;
    const eco = g.economy;
    const h = HOUSES.find((x) => x.id === id);
    const value = eco.houseValue(id);
    const owned = st.ownedHouses.includes(id);
    const rented = !!st.rentals[id];
    const [W, D] = h.interior;
    const tax = Math.round(h.price * 0.002);
    const rent = eco.rentOf(id);
    const sell = Math.round(value * HOUSE_SELL_RATIO);
    const items = (st.houseFurniture[id] || []).length;
    const paid = st.housePaid?.[id];
    let body;
    if (!owned) {
      body = `
        <p>${h.desc}</p>
        <ul class="facts">
          <li>İç alan: <strong>${W} × ${D} m</strong> (${W * D} m²)</li>
          <li>Güncel piyasa değeri: <strong>${formatMoney(value)} KD</strong> ${eco.trend(h.price, value)}</li>
          <li>Günlük emlak vergisi: <strong>${formatMoney(tax)} KD</strong></li>
          <li>Kiraya verirsen günlük kira: <strong>~${formatMoney(rent)} KD</strong></li>
          <li>Paran: <strong>${formatMoney(st.money)} KD</strong></li>
        </ul>
        ${st.ownedHouses.length ? '<p class="muted small">Birden fazla evin olabilir ama her biri vergi öder. Eski evini satabilir ya da kiraya verip kira geliri elde edebilirsin.</p>' : '<p class="muted">İlk evine hoş geldin hediyesi olarak bir yatak veriyoruz!</p>'}
        <button class="btn primary block" data-act="buy" ${st.money < value ? 'disabled' : ''}>
          ${st.money < value ? `${formatMoney(value - st.money)} KD daha lazım` : `Satın Al · ${formatMoney(value)} KD`}
        </button>`;
    } else {
      body = `
        <ul class="facts">
          <li>Durum: <strong>${rented ? `Kirada (${st.rentals[id].since}. günden beri)` : 'Senin oturumunda'}</strong></li>
          <li>Güncel değer: <strong>${formatMoney(value)} KD</strong> ${paid ? `· alış: ${formatMoney(paid)} KD ${eco.trend(paid, value)}` : ''}</li>
          <li>Günlük vergi: <strong>-${formatMoney(tax)} KD</strong>${rented ? ` · Günlük kira: <strong class="up">+${formatMoney(rent)} KD</strong>` : ''}</li>
          <li>İçerideki eşya: <strong>${items}</strong> parça</li>
        </ul>
        <div class="menu-buttons">
          ${rented ? '' : '<button class="btn primary" data-act="enter">Eve gir</button>'}
          ${rented
            ? '<button class="btn" data-act="evict">Kiracıyla sözleşmeyi bitir</button>'
            : `<button class="btn" data-act="rent">Kiraya ver (+${formatMoney(rent)} KD/gün)</button>`}
          <button class="btn danger" data-act="sell">Sat · ${formatMoney(sell)} KD</button>
        </div>
        <p class="muted small">Kiradaki eve giremezsin. Kira her sabah hesabına (nakit) yatar. Satarken eşyalar deponuza geri gelir; satış bedeli piyasa değerinin %${Math.round(HOUSE_SELL_RATIO * 100)}'idir.</p>`;
    }
    g.ui.openModal('house', h.name, body, (el) => {
      el.addEventListener('click', (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (!act) return;
        if (act === 'buy') this.buy(h, value);
        else if (act === 'enter') {
          g.ui.closeModal();
          g.enterHouse(id);
        } else if (act === 'rent') this.rent(h);
        else if (act === 'evict') this.evict(h);
        else if (act === 'sell') this.sell(h, sell);
      });
    });
  }

  buy(h, price) {
    const g = this.game;
    const st = this.st;
    if (st.ownedHouses.includes(h.id) || !g.spend(price, 'ev', `${h.name} satın alındı`)) return;
    const first = !st.ownedHouses.length;
    st.ownedHouses.push(h.id);
    st.housePaid ||= {};
    st.housePaid[h.id] = price;
    st.houseFurniture[h.id] ||= [];
    if (first) {
      const key = furnitureKey('bed', furnitureById('bed').colors[0]);
      st.furniture[key] = (st.furniture[key] || 0) + 1;
    }
    this.refresh();
    g.ui.closeModal();
    g.ui.toast(`Tebrikler! ${h.name} artık senin. Kapıdan girip [B] ile döşeyebilirsin.`, 'success', 6000);
    sfx.quest();
    g.save();
  }

  rent(h) {
    const g = this.game;
    this.st.rentals[h.id] = { since: this.st.day };
    this.refresh();
    g.ui.toast(`${h.name} kiraya verildi. Her sabah ${formatMoney(g.economy.rentOf(h.id))} KD kira alacaksın.`, 'success', 5000);
    sfx.coin();
    g.save();
    this.open(h.id);
  }

  evict(h) {
    const g = this.game;
    delete this.st.rentals[h.id];
    this.refresh();
    g.ui.toast(`${h.name} için kira sözleşmesi bitti. Eve yeniden girebilirsin.`, 'info');
    g.save();
    this.open(h.id);
  }

  sell(h, amount) {
    const g = this.game;
    const st = this.st;
    if (!confirm(`${h.name} evini ${formatMoney(amount)} KD'ye satmak istediğine emin misin?`)) return;
    for (const it of st.houseFurniture[h.id] || []) st.furniture[it.key] = (st.furniture[it.key] || 0) + 1;
    delete st.houseFurniture[h.id];
    delete st.rentals[h.id];
    st.ownedHouses = st.ownedHouses.filter((x) => x !== h.id);
    if (st.housePaid) delete st.housePaid[h.id];
    g.addMoney(amount, { cat: 'satis', note: `${h.name} satıldı` });
    this.refresh();
    g.ui.closeModal();
    g.ui.toast(`${h.name} satıldı: +${formatMoney(amount)} KD. Eşyalar deponuza taşındı.`, 'success', 5000);
    g.save();
  }

  refresh() {
    this.game.world.refreshSaleSigns();
    this.game.minimap.dirty = true;
  }
}
