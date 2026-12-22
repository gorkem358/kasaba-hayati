import { formatMoney, formatClock } from './utils.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export class UI {
  constructor() {
    this.el = {
      hud: $('hud'),
      money: $('money'),
      day: $('day-label'),
      clock: $('clock'),
      location: $('location'),
      questList: $('quest-list'),
      questBonus: $('quest-bonus'),
      prompt: $('prompt'),
      delivery: $('delivery-hud'),
      toasts: $('toasts'),
      modal: $('modal'),
      modalTitle: $('modal-title'),
      modalBody: $('modal-body'),
      modalBox: document.querySelector('.modal-box'),
      fishing: $('fishing-ui'),
      fishingStatus: $('fishing-status'),
      fishingHint: $('fishing-hint'),
      fishingBar: $('fishing-bar'),
      fishingZone: $('fishing-zone'),
      fishingMarker: $('fishing-marker'),
      decor: $('decor-ui'),
      minimap: $('minimap-wrap'),
      fade: $('fade'),
      hotkeys: $('hotkeys'),
    };
    this.modalOpen = false;
    this.modalId = null;
    this.fading = false;
    this.lastPrompt = null;
    this.lastClock = '';

    $('modal-close').addEventListener('click', () => this.closeModal());
    this.el.modal.addEventListener('mousedown', (e) => {
      if (e.target === this.el.modal) this.closeModal();
    });
  }

  showHud() {
    this.el.hud.classList.remove('hidden');
  }

  setMoney(n) {
    this.el.money.textContent = formatMoney(n);
    const parent = this.el.money.parentElement;
    parent.classList.remove('bump');
    void parent.offsetWidth;
    parent.classList.add('bump');
  }

  setClock(day, minutes) {
    const text = formatClock(Math.floor(minutes / 10) * 10);
    if (text === this.lastClock) return;
    this.lastClock = text;
    this.el.day.textContent = `${day}. Gün`;
    this.el.clock.textContent = text;
  }

  setLocation(text) {
    if (this.el.location.textContent !== text) this.el.location.textContent = text;
  }

  showPrompt(text) {
    if (text === this.lastPrompt) return;
    this.lastPrompt = text;
    if (!text) {
      this.el.prompt.classList.add('hidden');
      return;
    }
    this.el.prompt.innerHTML = `<kbd>E</kbd> ${text}`;
    this.el.prompt.classList.remove('hidden');
  }

  showDelivery(html) {
    if (!html) {
      this.el.delivery.classList.add('hidden');
      return;
    }
    this.el.delivery.innerHTML = html;
    this.el.delivery.classList.remove('hidden');
  }

  toast(msg, type = 'info', dur = 3200) {
    const div = document.createElement('div');
    div.className = `toast ${type}`;
    div.textContent = msg;
    this.el.toasts.appendChild(div);
    while (this.el.toasts.children.length > 5) this.el.toasts.firstChild.remove();
    setTimeout(() => {
      div.classList.add('out');
      setTimeout(() => div.remove(), 400);
    }, dur);
  }

  chatLine(name, text, self = false) {
    const log = $('chat-log');
    const div = document.createElement('div');
    div.className = `line${self ? ' self' : ''}${name ? '' : ' sys'}`;
    if (name) {
      const b = document.createElement('b');
      b.textContent = `${name}: `;
      div.appendChild(b);
    }
    div.appendChild(document.createTextNode(text));
    log.appendChild(div);
    while (log.children.length > 8) log.firstChild.remove();
    setTimeout(() => div.classList.add('old'), 12000);
  }

  openModal(id, title, html, onMount, wide = false) {
    this.modalId = id;
    this.el.modalTitle.textContent = title;
    this.el.modalBody.innerHTML = '';
    const content = document.createElement('div');
    content.innerHTML = html;
    this.el.modalBody.appendChild(content);
    this.el.modalBox.classList.toggle('wide', wide);
    this.el.modal.classList.remove('hidden');
    this.modalOpen = true;
    onMount?.(content);
  }

  closeModal() {
    if (!this.modalOpen) return;
    this.el.modal.classList.add('hidden');
    this.modalOpen = false;
    this.modalId = null;
  }

  renderQuests(quests, bonus) {
    this.el.questList.innerHTML = quests
      .map(
        (q) => `<li class="${q.done ? 'done' : ''}">
          <span class="check">${q.done ? '✓' : ''}</span>
          <span class="qt">${q.text}</span>
          <span class="qp">${q.done ? '' : `${Math.floor(q.progress)}/${q.target}`}</span>
          <span class="qr">+${q.reward}</span>
        </li>`,
      )
      .join('');
    this.el.questBonus.textContent = bonus.claimed ? 'Günlük bonus alındı!' : `Hepsini bitir: +${bonus.amount} KD bonus`;
    this.el.questBonus.classList.toggle('claimed', bonus.claimed);
  }

  setFishing({ status, hint = '', alert = false, bar = null }) {
    const e = this.el;
    e.fishing.classList.remove('hidden');
    e.fishingStatus.textContent = status;
    e.fishingStatus.classList.toggle('alert', alert);
    e.fishingHint.textContent = hint;
    if (bar) {
      e.fishingBar.classList.remove('hidden');
      e.fishingZone.style.left = `${bar.zoneX * 100}%`;
      e.fishingZone.style.width = `${bar.zoneW * 100}%`;
      this.setFishingMarker(bar.marker);
    } else {
      e.fishingBar.classList.add('hidden');
    }
  }

  setFishingMarker(v) {
    this.el.fishingMarker.style.left = `${v * 100}%`;
  }

  hideFishing() {
    this.el.fishing.classList.add('hidden');
  }

  setDecor(on) {
    this.el.decor.classList.toggle('hidden', !on);
    this.el.hotkeys.classList.toggle('hidden', on);
  }

  setMinimap(on) {
    this.el.minimap.classList.toggle('hidden', !on);
  }

  panel(id, html) {
    const el = $(id);
    if (!html) {
      el.classList.add('hidden');
      return;
    }
    if (el.innerHTML !== html) el.innerHTML = html;
    el.classList.remove('hidden');
  }

  showBasket(html) {
    this.panel('basket-hud', html);
  }

  showBus(html) {
    this.panel('bus-hud', html);
  }

  // Romantik sahne: ekran kararır, kalpler uçuşur
  async loveScene(cb) {
    if (this.fading) return;
    this.fading = true;
    const el = $('love');
    el.innerHTML = `${Array.from({ length: 18 }, (_, i) => `<i style="left:${5 + ((i * 37) % 90)}%;animation-delay:${(i % 6) * 0.35}s;font-size:${18 + ((i * 7) % 22)}px">♥</i>`).join('')}<div class="love-text">💞</div>`;
    el.classList.remove('hidden');
    void el.offsetWidth;
    el.classList.add('on');
    await wait(2600);
    cb();
    await wait(400);
    el.classList.remove('on');
    await wait(600);
    el.classList.add('hidden');
    this.fading = false;
  }

  async fade(cb, hold = 80) {
    if (this.fading) return;
    this.fading = true;
    this.el.fade.classList.add('on');
    await wait(350);
    cb();
    await wait(hold);
    this.el.fade.classList.remove('on');
    await wait(350);
    this.fading = false;
  }
}
