import { FISH, DAILY_BONUS } from './data.js';
import { randInt, pick, shuffle } from './utils.js';
import { sfx } from './audio.js';

const TEMPLATES = {
  fish: () => {
    const n = randInt(3, 6);
    return { text: `${n} balık yakala`, target: n, reward: n * 35 };
  },
  species: () => {
    const f = pick(FISH.slice(1, 4));
    return { text: `Bir ${f.name} yakala`, target: 1, reward: f.price * 2 + 40, species: f.id };
  },
  deliver: () => {
    const n = randInt(2, 4);
    return { text: `${n} paket teslim et`, target: n, reward: n * 60 };
  },
  apple: () => {
    const n = randInt(2, 4) * 4;
    return { text: `${n} elma topla`, target: n, reward: n * 10 };
  },
  earn: () => {
    const n = pick([250, 400, 600]);
    return { text: `Çalışarak ${n} KD kazan`, target: n, reward: Math.round(n * 0.3) };
  },
  sell: () => {
    const n = randInt(4, 8);
    return { text: `Balıkçıya ${n} balık sat`, target: n, reward: n * 15 };
  },
  furniture: () => ({ text: 'Mobilyacıdan bir eşya al', target: 1, reward: 80 }),
};

export class Quests {
  constructor(game) {
    this.game = game;
  }

  get st() {
    return this.game.state;
  }

  ensureDay() {
    if (this.st.questDay !== this.st.day || !this.st.quests.length) this.generate();
    else this.render();
  }

  generate() {
    const types = shuffle(Object.keys(TEMPLATES)).slice(0, 3);
    this.st.quests = types.map((type, i) => ({ id: `${this.st.day}-${i}`, type, progress: 0, done: false, ...TEMPLATES[type]() }));
    this.st.questDay = this.st.day;
    this.st.bonusClaimed = false;
    this.render();
  }

  matches(q, type, data) {
    if (q.type === type) return true;
    return q.type === 'species' && type === 'fish' && data.species === q.species;
  }

  event(type, amount = 1, data = {}) {
    let changed = false;
    for (const q of this.st.quests) {
      if (q.done || !this.matches(q, type, data)) continue;
      q.progress = Math.min(q.target, q.progress + (q.type === 'species' ? 1 : amount));
      changed = true;
      if (q.progress >= q.target) this.complete(q);
    }
    if (changed) this.render();
  }

  complete(q) {
    const g = this.game;
    q.done = true;
    g.addMoney(q.reward, { cat: 'gorev', note: q.text });
    g.ui.toast(`Görev tamamlandı: ${q.text} (+${q.reward} KD)`, 'success', 4000);
    sfx.quest();
    if (!this.st.bonusClaimed && this.st.quests.every((x) => x.done)) {
      this.st.bonusClaimed = true;
      setTimeout(() => {
        g.addMoney(DAILY_BONUS, { cat: 'gorev', note: 'Günlük bonus' });
        g.ui.toast(`Tüm günlük görevler bitti! Bonus: +${DAILY_BONUS} KD`, 'success', 5000);
        sfx.quest();
      }, 900);
    }
  }

  render() {
    this.game.ui.renderQuests(this.st.quests, { claimed: this.st.bonusClaimed, amount: DAILY_BONUS });
  }
}
