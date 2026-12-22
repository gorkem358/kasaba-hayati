import { FOOD, FISH, ITEMS } from './data.js';
import { clamp, formatMoney } from './utils.js';
import { sfx } from './audio.js';

const HUNGER_RATE = 0.085;
const ENERGY_RATE = 0.065;

export class Needs {
  constructor(game) {
    this.game = game;
    this.warned = { hunger: 0, energy: 0 };
    this.el = {
      hunger: document.querySelector('#need-hunger i'),
      energy: document.querySelector('#need-energy i'),
      hungerWrap: document.getElementById('need-hunger'),
      energyWrap: document.getElementById('need-energy'),
    };
    this.render();
  }

  get n() {
    return this.game.state.needs;
  }

  get canRun() {
    return this.n.hunger > 10 && this.n.energy > 10;
  }

  update(dt, gameMinutes) {
    const g = this.game;
    const n = this.n;
    const p = g.player;
    let mult = 1;
    if (g.vehicles.driving) mult = 0.6;
    else if (p.swimming) mult = p.speed > 3 ? 2.6 : 1.8;
    else if (p.speed > 4) mult = 2;
    else if (g.inside) mult = 0.8;
    n.hunger = clamp(n.hunger - gameMinutes * HUNGER_RATE, 0, 100);
    n.energy = clamp(n.energy - gameMinutes * ENERGY_RATE * mult, 0, 100);

    for (const [key, low, msg] of [
      ['hunger', 'Acıktın! Lokantaya, büfeye git ya da envanterden elma ye.', 'Çok açsın! Yemek yemezsen bayılacaksın.'],
      ['energy', 'Yoruldun. Evinde uyu ya da bankta dinlen; kahve/çay da iyi gelir.', 'Bitkinsin! Dinlenmezsen bayılacaksın.'],
    ]) {
      const v = n[key];
      if (v < 25 && this.warned[key] < 1) {
        this.warned[key] = 1;
        g.ui.toast(low, 'warn', 5000);
      } else if (v < 10 && this.warned[key] < 2) {
        this.warned[key] = 2;
        g.ui.toast(msg, 'error', 5000);
        sfx.fail();
      } else if (v > 30) this.warned[key] = 0;
    }
    if ((n.hunger <= 0 || n.energy <= 0) && !g.ui.fading) this.faint();
    this.render();
  }

  render() {
    const n = this.n;
    for (const k of ['hunger', 'energy']) {
      this.el[k].style.width = `${n[k]}%`;
      this.el[`${k}Wrap`].classList.toggle('low', n[k] < 25);
    }
  }

  eat({ hunger = 0, energy = 0, name }) {
    const n = this.n;
    n.hunger = clamp(n.hunger + hunger, 0, 100);
    n.energy = clamp(n.energy + energy, 0, 100);
    sfx.eat();
    this.render();
    this.game.ui.toast(`${name}: afiyet olsun!${hunger ? ` Tokluk +${hunger}` : ''}${energy ? ` Enerji +${energy}` : ''}`, 'success', 2500);
  }

  openFood(kind) {
    const g = this.game;
    const menu = FOOD[kind];
    const title = kind === 'lokanta' ? 'Lokanta' : 'Büfe';
    const intro = kind === 'lokanta' ? 'Aşçı Mustafa: "Buyur, sıcak sıcak!"' : 'Büfeci: "Simit, tost, çay... ne istersen!"';
    const rows = menu
      .map(
        (f) => `<div class="row"><span class="grow">${f.name}
          <span class="muted small">${f.hunger ? `Tokluk +${f.hunger}` : ''} ${f.energy ? `Enerji +${f.energy}` : ''}</span></span>
          <button class="btn small primary" data-id="${f.id}" ${g.state.money < f.price ? 'disabled' : ''}>${formatMoney(f.price)} KD</button></div>`,
      )
      .join('');
    const html = `<p class="muted">${intro}</p>${this.statusHtml()}${rows}`;
    g.ui.openModal('food', title, html, (el) => {
      el.addEventListener('click', (e) => {
        const id = e.target.closest('[data-id]')?.dataset.id;
        const f = menu.find((x) => x.id === id);
        if (!f || !g.spend(f.price, 'yemek', f.name)) return;
        this.eat(f);
        g.save();
        this.openFood(kind);
      });
    });
  }

  statusHtml() {
    const n = this.n;
    return `<div class="need-line"><span>Tokluk <b>${Math.round(n.hunger)}</b>/100</span><span>Enerji <b>${Math.round(n.energy)}</b>/100</span></div>`;
  }

  eatApple() {
    const st = this.game.state;
    if (!st.apples) return;
    st.apples--;
    this.eat({ name: 'Elma', hunger: 6 });
  }

  cookFish() {
    const g = this.game;
    const st = g.state;
    const f = FISH.find((x) => st.fish[x.id] > 0);
    if (!f) {
      g.ui.toast('Pişirecek bir şeyin yok. Marketten makarna/pirinç al ya da balık tut!', 'warn');
      return;
    }
    st.fish[f.id]--;
    if (!st.fish[f.id]) delete st.fish[f.id];
    this.eat({ name: `Izgara ${f.name}`, hunger: 18 + Math.round(f.price / 6) });
    g.save();
  }

  // Önce pişirilmesi gereken market ürünleri, sonra balık
  cook() {
    const g = this.game;
    const st = g.state;
    const it = ITEMS.find((x) => x.cook && st.items[x.id] > 0);
    if (!it) return this.cookFish();
    g.economy.addItem(it.id, -1);
    this.eat({ name: `Ev yapımı ${it.name}`, hunger: it.hunger + 6, energy: it.energy });
    g.save();
  }

  // Bayılınca sağlık ocağında uyanılır; nakit paranın bir kısmı masrafa gider.
  faint() {
    const g = this.game;
    const st = g.state;
    const n = this.n;
    const why = n.hunger <= 0 ? 'Açlıktan' : 'Yorgunluktan';
    g.vehicles.exit(true);
    g.fishing.cancel();
    g.ui.fade(() => {
      const fee = Math.round(st.money * 0.15);
      st.money -= fee;
      g.ui.setMoney(st.money);
      if (g.inside) g.leaveInterior();
      g.player.pos.set(0, 0, 13);
      g.camRig.snap(g.player.pos);
      g.advanceTime(6 * 60);
      n.hunger = Math.max(n.hunger, 45);
      n.energy = Math.max(n.energy, 55);
      this.render();
      g.ui.toast(`${why} bayıldın! Sağlık ocağında uyandın. Tedavi masrafı: ${formatMoney(fee)} KD`, 'error', 6000);
      g.save();
    }, 900);
  }

  sleepInBed() {
    const g = this.game;
    const n = this.n;
    if (n.energy > 85) {
      g.ui.toast('Henüz uykun yok. Enerjin 85\'in altına düşünce uyuyabilirsin.', 'warn');
      return;
    }
    const hours = clamp(Math.ceil((100 - n.energy) / 12.5), 1, 9);
    g.ui.fade(() => {
      g.advanceTime(hours * 60);
      n.energy = 100;
      n.hunger = clamp(n.hunger - hours * 60 * HUNGER_RATE * 0.5, 5, 100);
      this.render();
      g.ui.toast(`${hours} saat uyudun. Enerjin doldu!`, 'success');
      g.save();
    }, 900);
  }

  restOnBench() {
    const g = this.game;
    const n = this.n;
    if (n.energy > 90) {
      g.ui.toast('Dinlenmeye ihtiyacın yok.', 'info');
      return;
    }
    g.ui.fade(() => {
      g.advanceTime(60);
      n.energy = clamp(n.energy + 15, 0, 100);
      n.hunger = clamp(n.hunger - 60 * HUNGER_RATE, 0, 100);
      this.render();
      g.ui.toast('Bankta bir saat kestirdin. Enerji +15', 'info');
    }, 600);
  }
}
