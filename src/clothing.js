import { CLOTHES, SLOT_NAMES, clothById } from './shared/catalog.js';
import { formatMoney, hexColor } from './utils.js';
import { sfx } from './audio.js';

export function outfitColors(wear = {}) {
  const c = (id) => clothById(id)?.color ?? null;
  return {
    top: c(wear.top),
    bottom: c(wear.bottom),
    hat: wear.hat === 'none' ? false : wear.hat ? c(wear.hat) : undefined,
  };
}

export function clothIcon(item) {
  const shape = item.slot === 'top' ? 'shirt' : item.slot === 'bottom' ? 'pants' : 'hat';
  return `<span class="cloth-icon ${shape}" style="--c:${hexColor(item.color)}"></span>`;
}

export class Clothing {
  constructor(game) {
    this.game = game;
  }

  get st() {
    return this.game.state;
  }

  owned(id) {
    return this.st.clothes.owned[id] || 0;
  }

  worn(id) {
    return Object.values(this.st.clothes.wear).includes(id) ? 1 : 0;
  }

  spare(id) {
    return this.owned(id) - this.worn(id);
  }

  addItem(id, n = 1) {
    const o = this.st.clothes.owned;
    o[id] = (o[id] || 0) + n;
    if (o[id] <= 0) delete o[id];
  }

  apply() {
    const g = this.game;
    g.player.mesh.userData.human.outfit(outfitColors(this.st.clothes.wear));
  }

  openShop() {
    const g = this.game;
    const st = this.st;
    const rows = CLOTHES.map((c) => {
      const hatOk = g.state.avatar === 'male';
      const note = c.slot === 'hat' && !hatOk ? '<span class="muted small"> (bu karakterde görünmez)</span>' : '';
      return `<div class="row">${clothIcon(c)}
        <span class="grow">${c.name} <span class="muted small">${SLOT_NAMES[c.slot]}</span>${note}
          ${this.owned(c.id) ? `<span class="badge">x${this.owned(c.id)}</span>` : ''}</span>
        <button class="btn small" data-sell="${c.id}" ${this.spare(c.id) > 0 ? '' : 'disabled'}>Sat (${formatMoney(c.price * 0.5)})</button>
        <button class="btn small primary" data-buy="${c.id}" ${st.money < c.price ? 'disabled' : ''}>${formatMoney(c.price)} KD</button>
      </div>`;
    }).join('');
    const html = `<p class="muted">Butik Ece: "Aldığın kıyafetleri evindeki <b>gardıroptan</b> giyebilirsin. Giymediklerini bana yarı fiyatına satabilir ya da 2. el pazara koyabilirsin."</p>${rows}`;
    g.ui.openModal('butik', 'Butik', html, (el) => {
      el.addEventListener('click', (e) => {
        const buy = e.target.closest('[data-buy]')?.dataset.buy;
        const sell = e.target.closest('[data-sell]')?.dataset.sell;
        if (buy) {
          const c = clothById(buy);
          if (!g.spend(c.price, 'giyim', c.name)) return;
          this.addItem(buy);
          g.ui.toast(`${c.name} alındı. Evindeki gardıroptan giyebilirsin.`, 'success');
        } else if (sell) {
          const c = clothById(sell);
          if (this.spare(sell) <= 0) return;
          this.addItem(sell, -1);
          g.addMoney(Math.round(c.price * 0.5), { cat: 'satis', note: `${c.name} satıldı` });
        } else return;
        g.save();
        this.openShop();
      });
    });
  }

  openWardrobe() {
    const g = this.game;
    const wear = this.st.clothes.wear;
    const section = (slot) => {
      const items = CLOTHES.filter((c) => c.slot === slot && this.owned(c.id) > 0);
      const def = slot === 'hat' ? [['', 'Varsayılan şapka'], ['none', 'Şapkasız']] : [['', 'Varsayılan']];
      const opts = def
        .map(([v, label]) => `<button class="chip ${(wear[slot] || '') === v ? 'active' : ''}" data-slot="${slot}" data-id="${v}">${label}</button>`)
        .join('');
      const own = items
        .map((c) => `<button class="chip ${wear[slot] === c.id ? 'active' : ''}" data-slot="${slot}" data-id="${c.id}">${clothIcon(c)} ${c.name}</button>`)
        .join('');
      return `<h3>${SLOT_NAMES[slot]}</h3><div class="chips">${opts}${own}</div>`;
    };
    const html = `<p class="muted">Seçtiğin kıyafet hemen üzerine giyilir.</p>${section('top')}${section('bottom')}${g.state.avatar === 'male' ? section('hat') : ''}
      ${Object.keys(this.st.clothes.owned).length ? '' : '<p class="muted">Gardırobun boş. Çarşıdaki Butik\'ten kıyafet alabilirsin.</p>'}`;
    g.ui.openModal('wardrobe', 'Gardırop', html, (el) => {
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-slot]');
        if (!b) return;
        wear[b.dataset.slot] = b.dataset.id || null;
        this.apply();
        sfx.click();
        g.save();
        this.openWardrobe();
      });
    });
  }
}
