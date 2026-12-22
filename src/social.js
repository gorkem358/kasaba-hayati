import * as THREE from 'three';
import { NPC_HOUSES, KEEPERS, npcGender, npcElder, ITEMS, itemById } from './data.js';
import { randomLook, playGesture, isFemale } from './characters.js';
import { showBubble } from './remote.js';
import { seeded, hashStr, clamp, pick, formatMoney, escapeHtml, hexColor } from './utils.js';
import { sfx } from './audio.js';

const TOPS = [0xf59e0b, 0x10b981, 0x6366f1, 0xec4899, 0x14b8a6, 0xef4444, 0x8b5cf6, 0xfacc15, 0xf5f5f5, 0x1f2937, 0x0ea5e9, 0x84cc16, 0x7c2d12, 0x334155];
const BOTTOMS = [0x1f2937, 0x374151, 0x3b5b8a, 0x5c4033, 0xd6cfc2, 0x1e3a8a, 0x6b7280, 0x14532d];
const HATS = [false, false, false, 0x111827, 0x7c2d12, 0x1d4ed8, 0xd6cfc2];

// Türkçe küfür / hakaret ve nezaket kalıpları (sohbetten ilişkiye yansır)
const W = (body) => new RegExp(`(?:^|[^\\p{L}])(?:${body})(?=$|[^\\p{L}])`, 'iu');
const SWEAR = W('amk|aq|amq|a\\.q|sik\\p{L}*|siktir\\p{L}*|orospu\\p{L}*|oç|piç\\p{L}*|yavşak\\p{L}*|şerefsiz\\p{L}*|serefsiz\\p{L}*|pezevenk\\p{L}*|gavat\\p{L}*|göt|götveren|ibne\\p{L}*|kahpe\\p{L}*|puşt\\p{L}*|lan|ulan|mal mısın|malsın|salak\\p{L}*|aptal\\p{L}*|gerizekal\\p{L}*|dangalak\\p{L}*|ahmak\\p{L}*|hıyar|eşek|eşşek|öküz|defol\\p{L}*|kes sesini|haysiyetsiz\\p{L}*|terbiyesiz\\p{L}*');
const GREET = W('selam\\p{L}*|merhaba\\p{L}*|günaydın|iyi akşamlar|iyi günler|naber|nasılsın|selamün aleyküm|hey|slm|mrb');
const THANKS = W('teşekkür\\p{L}*|sağ ?ol\\p{L}*|eyvallah|kusura bakma|özür dilerim|pardon|affet\\p{L}*');
const FLIRT = W('güzelsin|yakışıklı\\p{L}*|tatlısın|seni seviyorum|aşkım|canım|bir tanem|çok hoşsun|gözlerin\\p{L}*');

export const STATUS = {
  stranger: 'Yabancı',
  known: 'Tanıdık',
  friend: 'Arkadaş',
  close: 'Yakın dost',
  upset: 'Kırgın',
  enemy: 'Düşman',
  crush: 'Hoşlanıyor',
  partner: 'Sevgilin',
  ex: 'Eski sevgili',
};

function traitsText(t) {
  const out = [];
  out.push(t.kind > 0.66 ? 'sıcakkanlı' : t.kind < 0.33 ? 'mesafeli' : 'nazik');
  out.push(t.temper > 0.66 ? 'alıngan' : t.temper < 0.33 ? 'sakin' : 'dengeli');
  if (t.humor > 0.6) out.push('esprili');
  if (t.flirt > 0.65) out.push('romantik');
  return out.join(', ');
}

export function buildRoster() {
  const list = [];
  const make = (id, name, g, extra = {}) => {
    const r = seeded(hashStr(`npc-${id}`));
    const female = g === 'f';
    const elder = npcElder(name);
    const kind = female ? (r() < 0.5 ? 'female' : 'female2') : r() < 0.5 ? 'male' : 'male2';
    const look = randomLook(r, kind);
    if (elder) {
      look.hair = r() < 0.5 ? 0x9a9a9a : 0xd0d0d0;
      look.height = Math.min(look.height, 0.97);
      look.build = Math.max(look.build, 1.02);
    }
    const p = {
      id,
      name,
      g,
      elder,
      kind,
      look,
      top: TOPS[Math.floor(r() * TOPS.length)],
      bottom: BOTTOMS[Math.floor(r() * BOTTOMS.length)],
      hat: kind === 'male' ? HATS[Math.floor(r() * HATS.length)] : false,
      traits: { kind: r(), temper: r(), humor: r(), flirt: elder ? 0 : r() },
      mesh: null,
      ...extra,
    };
    list.push(p);
    return p;
  };
  for (const h of NPC_HOUSES) make(h.id, h.owner, npcGender(h.owner), { home: h.id });
  for (const [shop, k] of Object.entries(KEEPERS)) make(`k_${shop}`, k.name, k.g, { shop });
  return list;
}

export class Social {
  constructor(game) {
    this.game = game;
    this.roster = buildRoster();
    this.byId = new Map(this.roster.map((p) => [p.id, p]));
    this.greetCd = new Map();
    this.lastReply = null;
    this.talking = null;
    this.hostileT = 0;
  }

  get st() {
    return this.game.state;
  }

  person(id) {
    return this.byId.get(id);
  }

  keeperOf(shop) {
    return this.byId.get(`k_${shop}`);
  }

  rel(id) {
    const st = this.st;
    st.relations[id] ||= { f: 0, r: 0, met: false, insults: 0, fights: 0, gifts: 0, talks: 0, day: 0, today: 0, mem: [], partner: false, ex: false };
    return st.relations[id];
  }

  remember(id, text) {
    const r = this.rel(id);
    r.mem.push(`${this.st.day}. gün: ${text}`);
    if (r.mem.length > 6) r.mem.shift();
  }

  canRomance(p) {
    return !p.elder;
  }

  status(id) {
    const r = this.rel(id);
    if (this.st.partner === id) return 'partner';
    if (!r.met) return 'stranger';
    if (r.f <= -55) return 'enemy';
    if (r.f <= -15) return 'upset';
    if (r.ex) return 'ex';
    if (r.r >= 40 && this.canRomance(this.person(id))) return 'crush';
    if (r.f >= 70) return 'close';
    if (r.f >= 35) return 'friend';
    return 'known';
  }

  statusLabel(id) {
    return STATUS[this.status(id)];
  }

  // Dükkan sahibiyle ilişkiye göre fiyat çarpanı
  priceMul(shop) {
    const p = this.keeperOf(shop);
    if (!p) return 1;
    const f = this.rel(p.id).f;
    if (this.st.partner === p.id) return 0.85;
    if (f >= 70) return 0.9;
    if (f >= 35) return 0.95;
    if (f <= -60) return 1.3;
    if (f <= -25) return 1.15;
    return 1;
  }

  refuses(shop) {
    const p = this.keeperOf(shop);
    return p && this.rel(p.id).f <= -80;
  }

  mood(id) {
    return seeded(hashStr(`mood-${id}-${this.st.day}`))() * 2 - 1;
  }

  // -------- Konuşma penceresi --------
  openTalk(id) {
    const g = this.game;
    const p = this.person(id);
    if (!p) return;
    const r = this.rel(id);
    const status = this.status(id);
    if (status === 'enemy' && Math.random() < 0.6 && !this.talking) {
      this.say(p, pick(['Seninle konuşacak bir şeyim yok!', 'Çekil önümden.', 'Yine mi sen?!']), 'argue');
      g.ui.toast(`${p.name} seninle konuşmak istemiyor. Önce özür dilemeyi ya da hediye vermeyi dene (tekrar konuşmayı dene).`, 'warn', 4500);
      this.talking = id;
      setTimeout(() => {
        if (this.talking === id && !g.ui.modalOpen) this.talking = null;
      }, 4000);
      return;
    }
    this.talking = id;
    this.faceEachOther(p);
    if (r.day !== this.st.day) {
      r.day = this.st.day;
      r.today = 0;
    }
    const partner = this.st.partner === id;
    const romance = this.canRomance(p);
    const fPct = (r.f + 100) / 2;
    const gifts = ITEMS.filter((it) => this.st.items[it.id] > 0);
    const A = (act, label, enabled = true, title = '', cls = '') =>
      `<button class="btn small ${cls}" data-act="${act}" ${enabled ? '' : 'disabled'} title="${escapeHtml(title)}">${label}</button>`;
    const ownsHome = this.st.ownedHouses.some((h) => !this.st.rentals[h]);
    const actions = [
      ['Sohbet', [
        A('selam', '👋 Selam ver'),
        A('sohbet', '💬 Sohbet et'),
        A('saka', '😄 Şaka yap'),
        A('iltifat', '🌟 İltifat et'),
        A('ozur', '🙏 Özür dile', r.f < 0 || r.insults > 0, 'Arası bozuk olanlarla'),
      ]],
      ['Hediye', gifts.length
        ? gifts.map((it) => A(`gift:${it.id}`, `🎁 ${it.name} (${this.st.items[it.id]})`)).join('')
        : ['<span class="muted small">Hediye edecek bir şeyin yok. Marketin hediyelik reyonundan çiçek, çikolata alabilirsin.</span>']],
      ['Gerginlik', [
        A('satas', '😏 Sataş'),
        A('kufur', '🤬 Hakaret et / küfret', true, '', 'warn'),
        A('kavga', '👊 Kavga et', true, 'Zabıta ceza kesebilir!', 'danger'),
      ]],
      ...(romance
        ? [['Romantik', [
            A('flort', '😘 Flört et', r.f >= 15 || partner, 'Önce biraz tanışmalısınız (arkadaşlık 15+)'),
            A('randevu', '🍽️ Yemeğe çık (120 KD)', r.r >= 20 || partner, 'Romantizm 20+'),
            A('saril', '🤗 Sarıl', r.f >= 40 || partner, 'Arkadaşlık 40+'),
            A('op', '💋 Öp', partner || r.r >= 55, 'Romantizm 55+ veya sevgili'),
            partner
              ? A('davet', ownsHome ? '🏠 Evime davet et' : '🏠 Evime davet et (evin yok)', ownsHome && this.st.guest !== id)
              : A('teklif', '💍 Sevgilim olur musun?', r.r >= 60 && r.f >= 45 && !this.st.partner, this.st.partner ? 'Zaten bir sevgilin var' : 'Romantizm 60+, arkadaşlık 45+'),
            partner ? A('ayril', '💔 Ayrıl', true, '', 'danger') : '',
          ]]]
        : [['Saygı', [A('el', '🤲 Elini öp (bayram usulü)')]]]),
    ];
    const reply = this.lastReply && this.lastReply.id === id ? `<div class="reply"><b>${escapeHtml(p.name)}:</b> “${escapeHtml(this.lastReply.text)}”</div>` : '';
    const html = `
      <div class="talk-head">
        <div class="avatar-dot" style="background:${hexColor(p.top)}">${escapeHtml(p.name[0])}</div>
        <div class="grow">
          <div class="talk-name">${escapeHtml(p.name)} ${p.shop ? '<span class="chip">Esnaf</span>' : ''} <span class="chip st-${this.status(id)}">${this.statusLabel(id)}</span></div>
          <div class="muted small">${traitsText(p.traits)}${p.elder ? ' · yaşlı' : ''} · bugünkü havası: ${this.mood(id) > 0.3 ? 'neşeli' : this.mood(id) < -0.3 ? 'huysuz' : 'normal'}</div>
        </div>
      </div>
      <div class="rel-bars">
        <div><span>Arkadaşlık</span><div class="bar rel"><i style="width:${fPct}%;background:${r.f >= 0 ? '#22c55e' : '#ef4444'}"></i></div><b>${Math.round(r.f)}</b></div>
        ${romance ? `<div><span>Romantizm</span><div class="bar rel"><i style="width:${r.r}%;background:#ec4899"></i></div><b>${Math.round(r.r)}</b></div>` : ''}
      </div>
      ${reply}
      ${actions.map(([t, btns]) => `<div class="act-group"><h4>${t}</h4><div class="act-row">${Array.isArray(btns) ? btns.join('') : btns}</div></div>`).join('')}
      ${r.mem.length ? `<details class="mem"><summary>Ortak geçmişiniz (${r.mem.length})</summary><ul>${r.mem.map((m) => `<li>${escapeHtml(m)}</li>`).join('')}</ul></details>` : ''}
      ${p.shop ? `<p class="muted small">Esnafla ilişkin fiyatları etkiler: dostlarına indirim yapar, kırgın olduğu müşteriye pahalı satar.</p>` : ''}`;
    g.ui.openModal('talk', `Konuş: ${p.name}`, html, (el) => {
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-act]');
        if (!b || b.disabled) return;
        this.act(id, b.dataset.act);
      });
    }, true);
  }

  faceEachOther(p) {
    const g = this.game;
    if (!p.mesh) return;
    const a = p.mesh.position;
    const b = g.player.pos;
    p.mesh.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    g.player.mesh.rotation.y = Math.atan2(a.x - b.x, a.z - b.z);
  }

  say(p, text, gesture = null, ms = 5000) {
    if (p.mesh) {
      showBubble(p.mesh, text, ms);
      if (gesture) playGesture(p.mesh, gesture);
    }
    this.lastReply = { id: p.id, text };
  }

  playerGesture(name) {
    playGesture(this.game.player.mesh, name);
    this.game.gestureSeq = (this.game.gestureSeq || 0) + 1;
    this.game.lastGesture = `${name}:${this.game.gestureSeq}`;
  }

  chance(p, base, mods = 0) {
    const r = this.rel(p.id);
    return clamp(base + r.f / 250 + this.mood(p.id) * 0.12 + (this.st.rep || 0) / 400 + mods, 0.04, 0.96);
  }

  change(id, df = 0, dr = 0) {
    const r = this.rel(id);
    r.met = true;
    r.f = clamp(r.f + df, -100, 100);
    r.r = clamp(r.r + dr, 0, 100);
  }

  act(id, act) {
    const g = this.game;
    const p = this.person(id);
    const r = this.rel(id);
    const st = this.st;
    const name = g.net.name;
    const T = p.traits;
    const first = !r.met;
    r.today = (r.today || 0) + 1;
    const tired = r.today > 6;
    let reopen = true;

    const ok = (text, df, dr = 0, gest = null, playerG = null) => {
      this.change(id, tired ? df * 0.4 : df, tired ? dr * 0.4 : dr);
      this.say(p, text, gest);
      if (playerG) this.playerGesture(playerG);
      sfx.click();
    };
    const bad = (text, df, dr = 0, gest = 'shrug', playerG = null) => {
      this.change(id, df, dr);
      this.say(p, text, gest);
      if (playerG) this.playerGesture(playerG);
      sfx.fail();
    };

    if (act.startsWith('gift:')) {
      const it = itemById(act.slice(5));
      if (!(st.items[it.id] > 0)) return;
      g.economy.addItem(it.id, -1);
      const value = it.gift || Math.max(2, Math.round(it.price / 4));
      const romantic = it.gift && this.canRomance(p);
      r.gifts++;
      const liked = Math.random() < this.chance(p, 0.75);
      if (liked) ok(pick([`Ay ne incelik, ${it.name} çok güzel! Teşekkür ederim ${name}.`, `Benim için mi? Çok naziksin!`, `Bunu hiç beklemiyordum, sağ ol!`]), value, romantic ? value * 0.8 : 0, 'cheer', 'hug');
      else ok(`Teşekkürler... ${it.name}, hmm, olur.`, value * 0.4, 0, 'shrug');
      this.remember(id, `Sana ${it.name} hediye ettin`);
      g.economy.record(0, 'hediye');
      st.rep = clamp((st.rep || 0) + 1, -100, 100);
    } else
      switch (act) {
        case 'selam': {
          const s = this.status(id);
          if (s === 'enemy') bad('Hıh.', 0, 0, 'argue', 'wave');
          else if (s === 'partner') ok(pick([`Aşkım! Seni görmek ne güzel 💕`, `Canım benim, nasılsın?`]), 1, 1, 'wave', 'wave');
          else if (first) ok(pick([`Merhaba! Ben ${p.name}. Sen ${name} olmalısın, kasabaya hoş geldin!`, `Selam, tanışmamıştık. Ben ${p.name}.`]), 4 + T.kind * 4, 0, 'wave', 'wave');
          else ok(pick([`Selam ${name}!`, `Merhaba, nasılsın?`, `Oo ${name}, hoş geldin!`]), r.f < 25 ? 1.5 : 0.5, 0, 'wave', 'wave');
          break;
        }
        case 'sohbet': {
          g.advanceTime(10);
          r.talks++;
          if (Math.random() < this.chance(p, 0.62, T.kind * 0.15)) {
            ok(pick([
              'Bu sabah gölde çok balık vardı diyorlar.',
              'Borsada bu ara hisseler çok oynak, dikkat et!',
              'Gece sokaklar tehlikeli, serserilere dikkat et.',
              'Çarşıya yeni bir butik açıldı, kıyafetleri çok güzel.',
              `Seninle konuşmak keyifli ${name}.`,
              'Marketteki Ayten Hanım\'ın elmaları meşhurdur.',
              'Otobüs artık kasabanın her yerine gidiyor, çok rahat.',
            ]), 3 + T.kind * 3, this.st.partner === id ? 2 : 0, 'laugh', 'argue');
          } else bad(pick(['Şu an pek konuşacak havada değilim.', 'Hmm... evet... neyse.', 'Biraz acelem var aslında.']), -0.5, 0, 'shrug');
          break;
        }
        case 'saka': {
          if (Math.random() < this.chance(p, 0.35, T.humor * 0.5)) ok(pick(['Hahaha! Çok iyiydi!', 'Ahaha, sen çok komiksin!', 'Gülmekten karnım ağrıdı!']), 5, this.canRomance(p) ? 1 : 0, 'laugh', 'laugh');
          else bad(pick(['Pek komik değildi...', 'Anlamadım ki?', 'Bu şaka mıydı şimdi?']), -2, 0, 'shrug', 'laugh');
          break;
        }
        case 'iltifat': {
          if (r.f < -15) bad('Şimdi mi aklına geldi iltifat etmek?', 0, 0, 'argue');
          else if (Math.random() < this.chance(p, 0.6)) ok(pick(['Ay, utandırdın beni!', 'Çok tatlısın, teşekkür ederim!', 'Sen de öylesin!']), 3, this.canRomance(p) ? 3 : 0, 'cheer');
          else bad('Hmm, peki...', 0, 0, 'shrug');
          break;
        }
        case 'el': {
          ok(pick(['Maşallah evladım, çok yaşa! Al bakalım harçlığını.', 'Allah razı olsun yavrum.']), 6, 0, 'hug', 'hug');
          if (!r.harclik || r.harclik !== st.day) {
            r.harclik = st.day;
            const m = 10 + Math.round(Math.random() * 20);
            g.addMoney(m, { cat: 'diger', note: `${p.name} harçlık verdi` });
            g.ui.toast(`${p.name} sana ${m} KD harçlık verdi!`, 'success');
          }
          break;
        }
        case 'ozur': {
          if (Math.random() < this.chance(p, 0.55, T.kind * 0.3 - r.fights * 0.08)) {
            ok(pick(['Peki, bu sefer affediyorum.', 'Tamam, olur böyle şeyler. Unutalım.', 'Özrünü kabul ediyorum.']), 14 + T.kind * 8, 0, 'shrug');
            r.insults = Math.max(0, r.insults - 1);
            this.remember(id, 'Özür diledin, barıştınız');
          } else bad(pick(['Özür dilemekle olmuyor bu işler!', 'Hâlâ kırgınım.', 'Sonra konuşalım.']), 2, 0, 'argue');
          break;
        }
        case 'satas': {
          this.playerGesture('argue');
          if (T.temper > 0.6) bad(pick(['Sen kime sataşıyorsun?!', 'Bana bak, kendine gel!', 'Ağzından çıkanı kulağın duysun!']), -9, -3, 'argue');
          else bad(pick(['Bu ne şimdi?', 'Hiç hoş değil...', 'Ne kötüsün ya.']), -6, -2, 'shrug');
          this.remember(id, 'Sana sataştın');
          break;
        }
        case 'kufur': {
          this.insult(p, false);
          break;
        }
        case 'kavga': {
          reopen = false;
          this.fight(p);
          break;
        }
        case 'flort': {
          const other = this.st.partner && this.st.partner !== id ? this.person(this.st.partner) : null;
          if (Math.random() < this.chance(p, 0.3, T.flirt * 0.45 + r.r / 200)) {
            ok(pick(['Hı hı, sen de fena değilsin hani 😊', 'Ay, kızardım galiba...', 'Bu akşam ne yapıyorsun bakalım?']), 2, 7, 'laugh', 'wave');
            this.remember(id, 'Flörtleştiniz');
          } else bad(pick(['Bence arkadaş kalalım.', 'Hmm, pek sanmıyorum.', 'Ben öyle düşünmüyorum seni.']), -2, -1, 'shrug');
          if (other) this.jealousy(other, p);
          break;
        }
        case 'randevu': {
          if (!g.spend(120, 'hediye', `${p.name} ile yemek`)) return;
          g.advanceTime(90);
          const n = st.needs;
          n.hunger = clamp(n.hunger + 45, 0, 100);
          g.needs.render();
          if (Math.random() < this.chance(p, 0.65, T.flirt * 0.25)) ok(pick(['Harika bir akşamdı, teşekkürler!', 'Seninle zaman nasıl geçiyor anlamıyorum.', 'Yine yapalım bunu 💕']), 6, 12, 'cheer', 'cheer');
          else ok('Güzel yemekti ama biraz sıkıldım galiba...', 2, 3, 'shrug');
          this.remember(id, 'Lokantada yemeğe çıktınız');
          g.ui.toast(`${p.name} ile lokantada yemek yediniz (1,5 saat geçti, tokluk +45).`, 'info');
          break;
        }
        case 'saril': {
          if (Math.random() < this.chance(p, 0.55, (r.f - 40) / 120)) ok(pick(['Ah, ne güzel bir sarılmaydı.', 'Sana sarılmak iyi geliyor.']), 3, this.canRomance(p) ? 2 : 0, 'hug', 'hug');
          else bad('Şey... biraz geri durur musun?', -2, -1, 'shrug', 'hug');
          break;
        }
        case 'op': {
          const partner = this.st.partner === id;
          if (partner || Math.random() < this.chance(p, 0.3, (r.r - 55) / 60 + T.flirt * 0.2)) {
            ok(pick(['💋 ...', 'Seni çok seviyorum.', 'Bunu bekliyordum 😊']), 2, 5, 'kiss', 'kiss');
            this.remember(id, 'Öpüştünüz');
          } else bad('Hey! O kadar da değil!', -6, -6, 'argue', 'kiss');
          break;
        }
        case 'teklif': {
          if (Math.random() < this.chance(p, 0.35, (r.r - 60) / 60 + T.flirt * 0.25)) {
            this.st.partner = id;
            r.partner = true;
            r.ex = false;
            ok('Evet! Evet, sevgilin olmak isterim! 💕', 5, 10, 'cheer', 'cheer');
            this.remember(id, 'Sevgili oldunuz');
            g.ui.toast(`💕 ${p.name} ile artık sevgilisiniz! Onu evine davet edebilirsin.`, 'success', 6000);
            sfx.quest();
          } else {
            bad('Ben... henüz hazır değilim. Biraz daha zaman ver.', -3, -10, 'shrug');
            this.remember(id, 'Sevgililik teklifini geri çevirdi');
          }
          break;
        }
        case 'davet': {
          this.st.guest = id;
          ok(pick(['Tabii gelirim! Kapıda görüşürüz 😊', 'Çok isterim! Hemen geliyorum.']), 1, 2, 'cheer');
          g.ui.toast(`${p.name} evinde seni bekleyecek. Evine gir!`, 'info', 5000);
          break;
        }
        case 'ayril': {
          if (!confirm(`${p.name} ile ayrılmak istediğine emin misin?`)) return;
          this.st.partner = null;
          if (this.st.guest === id) this.st.guest = null;
          r.partner = false;
          r.ex = true;
          r.r = Math.min(r.r, 15);
          bad(pick(['Nasıl yani?! Peki... Hoşça kal.', 'Bunu bana nasıl yaparsın!']), -25, -40, 'hurt');
          this.remember(id, 'Ayrıldınız');
          break;
        }
        default:
          return;
      }
    g.save();
    if (reopen && g.ui.modalId === 'talk') this.openTalk(id);
  }

  // Sims tarzı: ekran kararır, kalpler uçuşur; açık sahne yok
  intimacy(id) {
    const g = this.game;
    const p = this.person(id);
    const r = this.rel(id);
    const st = this.st;
    if (st.partner !== id) return;
    const stamp = st.day * 1440 + st.minutes;
    if (r.lastLove && stamp - r.lastLove < 6 * 60) {
      this.say(p, pick(['Biraz dinlenelim mi? 😊', 'Az önce birlikteydik canım.']), 'laugh');
      return;
    }
    if (st.needs.energy < 15) {
      g.ui.toast('Çok yorgunsun. Önce biraz dinlen.', 'warn');
      return;
    }
    r.lastLove = stamp;
    this.playerGesture('hug');
    if (p.mesh) playGesture(p.mesh, 'hug');
    g.ui.loveScene(() => {
      g.advanceTime(60);
      this.change(id, 4, 10);
      st.needs.energy = clamp(st.needs.energy - 8, 0, 100);
      g.needs.render();
      this.remember(id, 'Romantik bir gece geçirdiniz');
      this.say(p, pick(['Seni seviyorum 💕', 'Harikaydı... 😊', 'Hep böyle kalalım.']), 'laugh');
      g.ui.toast(`💞 ${p.name} ile romantik vakit geçirdiniz. Romantizm +10`, 'success', 5000);
      g.save();
    });
  }

  insult(p, fromChat) {
    const g = this.game;
    const r = this.rel(p.id);
    const T = p.traits;
    r.insults++;
    this.change(p.id, -16 - T.temper * 10, -8);
    this.st.rep = clamp((this.st.rep || 0) - 2, -100, 100);
    this.remember(p.id, fromChat ? 'Sana sohbette küfrettin' : 'Sana hakaret ettin');
    this.playerGesture('argue');
    if (T.temper > 0.7 && r.f < -30 && Math.random() < 0.5) {
      this.say(p, pick(['Sen ne dedin bana?! Gel buraya!', 'Bunu yanına bırakmam!']), 'punch');
      setTimeout(() => this.fight(p, true), 900);
    } else this.say(p, pick(['Terbiyesiz!', 'Sana ne yaptım ben?!', 'Ayıp ayıp! Bunu unutmayacağım.', 'Ağzını topla!']), 'argue');
    sfx.fail();
    if (!fromChat) g.save();
  }

  jealousy(partner, other) {
    const g = this.game;
    if (!partner.mesh || partner.mesh.position.distanceTo(g.player.pos) > 25 || !partner.mesh.visible) return;
    this.change(partner.id, -12, -15);
    this.say(partner, `${other.name} ile ne işin var senin?!`, 'argue');
    this.remember(partner.id, `Seni ${other.name} ile flört ederken gördü`);
    g.ui.toast(`${partner.name} seni ${other.name} ile flört ederken gördü! Kıskançlık krizi...`, 'error', 5000);
  }

  fight(p, npcStarted = false) {
    const g = this.game;
    const st = this.st;
    const r = this.rel(p.id);
    const T = p.traits;
    g.ui.closeModal();
    this.faceEachOther(p);
    this.playerGesture('punch');
    if (p.mesh) setTimeout(() => p.mesh && playGesture(p.mesh, 'punch'), 350);
    sfx.thud?.();
    const me = st.needs.energy / 100 * 0.6 + Math.random() * 0.7;
    const them = T.temper * 0.45 + (p.elder ? -0.35 : 0) + Math.random() * 0.7 + (p.g === 'm' ? 0.1 : 0);
    const win = me >= them;
    r.fights++;
    this.change(p.id, npcStarted ? -10 : -30, -20);
    st.rep = clamp((st.rep || 0) - (p.elder ? 12 : npcStarted ? 0 : 5), -100, 100);
    setTimeout(() => {
      if (win) {
        if (p.mesh) playGesture(p.mesh, 'hurt');
        this.say(p, pick(['Ahh! Bunu ödeyeceksin!', 'Tamam tamam, yeter!', 'Polis çağıracağım!']), 'hurt');
        st.needs.energy = clamp(st.needs.energy - 10, 0, 100);
        this.remember(p.id, 'Kavga ettiniz, sen kazandın');
        g.ui.toast(`Kavgayı sen kazandın ama ${p.name} bunu unutmayacak. (Enerji -10)`, 'warn', 4500);
        p.fleeing = 6;
      } else {
        playGesture(g.player.mesh, 'hurt');
        const fee = Math.min(st.money, 30 + Math.round(Math.random() * 50));
        st.money -= fee;
        g.economy.record(-fee, 'ceza', 'Kavga sonrası pansuman');
        g.ui.setMoney(st.money);
        st.needs.energy = clamp(st.needs.energy - 25, 0, 100);
        this.say(p, pick(['Bir daha bulaşma bana!', 'Gördün mü gününü?']), 'cheer');
        this.remember(p.id, 'Kavga ettiniz, sen kaybettin');
        g.ui.toast(`Kavgayı kaybettin! Enerji -25, pansuman masrafı ${formatMoney(fee)} KD.`, 'error', 5000);
      }
      if (!npcStarted && Math.random() < 0.4) {
        const fine = Math.min(st.money, 100);
        if (fine > 0) {
          st.money -= fine;
          g.economy.record(-fine, 'ceza', 'Zabıta cezası (kavga)');
          g.ui.setMoney(st.money);
          g.ui.toast(`Zabıta olayı gördü: ${formatMoney(fine)} KD kamu düzenini bozma cezası!`, 'error', 5000);
        }
      }
      if (p.elder) g.ui.toast('Yaşlı birine el kaldırdın! Kasabada herkes bunu konuşuyor (itibar düştü).', 'error', 5000);
      g.needs.render();
      g.save();
    }, 700);
  }

  // -------- Sohbet kutusundan gelen mesajlar --------
  nearest(maxD = 6) {
    const g = this.game;
    let best = null;
    let bd = maxD;
    for (const p of this.roster) {
      if (!p.mesh || !p.mesh.visible || !p.mesh.parent) continue;
      const w = p.mesh.getWorldPosition(new THREE.Vector3());
      if (p.indoor !== !!g.inside) continue;
      const d = Math.hypot(w.x - g.player.pos.x, w.z - g.player.pos.z);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  onChat(text) {
    const p = this.nearest();
    if (!p) return;
    const r = this.rel(p.id);
    if (SWEAR.test(text)) this.insult(p, true);
    else if (FLIRT.test(text) && this.canRomance(p)) {
      if (r.f >= 15 && Math.random() < this.chance(p, 0.3, p.traits.flirt * 0.4)) {
        this.change(p.id, 2, 5);
        this.say(p, pick(['Hıh, sen de 😊', 'Ay, utandım şimdi!']), 'laugh');
      } else {
        this.change(p.id, -2, -1);
        this.say(p, 'Biz o kadar samimi miyiz?', 'shrug');
      }
    } else if (THANKS.test(text)) {
      this.change(p.id, r.f < 0 ? 4 : 1, 0);
      this.say(p, r.f < -20 ? 'Neyse... olur.' : 'Rica ederim!', 'wave');
    } else if (GREET.test(text)) {
      const first = !r.met;
      this.change(p.id, first ? 4 : r.f < 20 ? 1 : 0.3, 0);
      const s = this.status(p.id);
      this.say(p, s === 'enemy' ? 'Hıh.' : s === 'partner' ? 'Selam aşkım 💕' : first ? `Merhaba! Ben ${p.name}.` : `Selam ${this.game.net.name}!`, s === 'enemy' ? 'argue' : 'wave');
    } else return;
    this.game.save();
  }

  // -------- Kendiliğinden selamlaşma --------
  update(dt) {
    const g = this.game;
    if (g.ui.modalOpen) return;
    const now = performance.now();
    for (const p of this.roster) {
      if (!p.mesh || !p.mesh.visible || p.indoor !== !!g.inside) continue;
      const pos = p.mesh.getWorldPosition(this.tmp || (this.tmp = new THREE.Vector3()));
      const d = Math.hypot(pos.x - g.player.pos.x, pos.z - g.player.pos.z);
      if (d > 4.5 || (this.greetCd.get(p.id) || 0) > now) continue;
      this.greetCd.set(p.id, now + 45000 + Math.random() * 30000);
      const r = this.st.relations[p.id];
      const s = this.status(p.id);
      if (!r || !r.met) {
        if (Math.random() < 0.35) this.say(p, pick(['Günaydın!', 'Merhaba.', 'İyi günler.']), 'wave', 3500);
        continue;
      }
      if (s === 'partner') this.say(p, pick([`Aşkım! 💕`, `${g.net.name}! Seni özledim.`]), 'wave', 4000);
      else if (s === 'enemy') this.say(p, pick(['Yine mi sen...', 'Uzak dur benden!', 'Senin yüzünü görmek istemiyorum.']), 'argue', 4000);
      else if (s === 'upset') this.say(p, pick(['Hıh.', '...']), 'shrug', 3000);
      else if (s === 'close' || s === 'friend' || s === 'crush') this.say(p, pick([`Selam ${g.net.name}!`, 'Hey, naber?', 'Oo kimleri görüyorum!']), 'wave', 3500);
      else if (Math.random() < 0.5) this.say(p, 'Merhaba!', 'wave', 3000);
    }
  }

  // Yeni gün: kin yavaşça azalır, ilişkiler çok yavaş söner
  newDay() {
    for (const r of Object.values(this.st.relations)) {
      if (r.f < -10) r.f += 1;
      if (r.r > 0 && !r.partner) r.r = Math.max(0, r.r - 0.5);
    }
    if (this.st.guest) this.st.guest = null;
  }
}
