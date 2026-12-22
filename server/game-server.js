import { WebSocketServer } from 'ws';
import crypto from 'node:crypto';
import { createMarket, stepMarket, applyTrade, snapshot, priceUpdate, MARKET_TICK_MS } from '../src/shared/market.js';
import { VEHICLES, CLOTHES, USERNAME_RE, DISPLAY_NAME_RE, vehicleById, clothById } from '../src/shared/catalog.js';
import { FURNITURE } from '../src/data.js';
import { createStore } from './db.js';

const NPC_SELLERS = ['Oto Ferhat', 'Galerici Rıza', 'Komşu Selin', 'Hurdacı Cemal', 'Butik Ece', 'Emekli Nuri'];

const AVATAR_KINDS = ['male', 'male2', 'female', 'female2'];
const colorOrNull = (v) => (v === null || v === undefined ? null : Number.isInteger(v) && v >= 0 && v <= 0xffffff ? v : undefined);

function validCharacter(ch) {
  if (!ch || typeof ch !== 'object' || !AVATAR_KINDS.includes(ch.avatar)) return null;
  const skin = colorOrNull(ch.look?.skin);
  const hair = colorOrNull(ch.look?.hair);
  if (skin === undefined || hair === undefined) return null;
  return { avatar: ch.avatar, look: { skin, hair } };
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(key, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

function retailPrice(item) {
  if (item.kind === 'car') return vehicleById(item.model)?.price ?? 0;
  if (item.kind === 'cloth') return clothById(item.id)?.price ?? 0;
  if (item.kind === 'furniture') return FURNITURE.find((f) => f.id === String(item.key).split('|')[0])?.price ?? 0;
  return 0;
}

function validItem(item) {
  if (!item || typeof item !== 'object') return null;
  if (item.kind === 'car' && vehicleById(item.model)) return { kind: 'car', model: item.model, color: Number(item.color) || 0 };
  if (item.kind === 'cloth' && clothById(item.id)) return { kind: 'cloth', id: item.id };
  if (item.kind === 'furniture' && retailPrice({ kind: 'furniture', key: item.key })) return { kind: 'furniture', key: String(item.key) };
  return null;
}

const pick = (a) => a[Math.floor(Math.random() * a.length)];

export function attachGameServer(httpServer, { log = console.log } = {}) {
  const store = createStore({ log });
  const db = {
    users: {},
    profiles: {},
    pending: {},
    listings: [],
    market: createMarket(),
    nextId: 1,
  };
  let dirty = false;
  const markDirty = () => {
    dirty = true;
  };
  const dbReady = store.load().then((loaded) => {
    if (loaded && typeof loaded === 'object') {
      if (loaded.users) db.users = loaded.users;
      if (loaded.profiles) db.profiles = loaded.profiles;
      if (loaded.pending) db.pending = loaded.pending;
      if (Array.isArray(loaded.listings) && loaded.listings.length) db.listings = loaded.listings;
      if (loaded.market) db.market = loaded.market;
      if (loaded.nextId) db.nextId = loaded.nextId;
    }
    while (db.listings.filter((l) => l.npc).length < 6) addNpcListing();
  });

  const persist = setInterval(() => {
    if (!dirty) return;
    dirty = false;
    store.save(db);
  }, 5000);

  const wss = new WebSocketServer({ noServer: true });
  const clients = new Map();

  httpServer.on('upgrade', (req, socket, head) => {
    if (!req.url?.startsWith('/ws')) return;
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  const send = (ws, msg) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(msg));
  };
  const broadcast = (msg, except) => {
    const data = JSON.stringify(msg);
    for (const ws of clients.keys()) if (ws !== except && ws.readyState === 1) ws.send(data);
  };
  const byName = (name) => [...clients.entries()].find(([, c]) => c.name === name)?.[0];
  const listingsMsg = () => ({ type: 'listings', list: db.listings });

  function payout(name, amount, note) {
    const ws = byName(name);
    if (ws) send(ws, { type: 'payout', amount, note });
    else (db.pending[name] ||= []).push({ amount, note });
    markDirty();
  }

  function addNpcListing() {
    const seller = pick(NPC_SELLERS);
    let item;
    if (Math.random() < 0.55) {
      const v = pick(VEHICLES.filter((x) => x.id !== 'sport' || Math.random() < 0.3));
      item = { kind: 'car', model: v.id, color: pick(v.colors) };
    } else {
      item = { kind: 'cloth', id: pick(CLOTHES).id };
    }
    const price = Math.round((retailPrice(item) * (0.55 + Math.random() * 0.3)) / 10) * 10;
    db.listings.push({ id: db.nextId++, seller, npc: true, item, price, t: Date.now() });
  }
  while (db.listings.filter((l) => l.npc).length < 6) addNpcListing();

  const marketTimer = setInterval(() => {
    const news = stepMarket(db.market);
    broadcast({ type: 'prices', ...priceUpdate(db.market) });
    for (const n of news) broadcast({ type: 'news', ...n });
    if (db.market.tick % 10 === 0) markDirty();
  }, MARKET_TICK_MS);

  const economyTimer = setInterval(() => {
    let changed = false;
    if (db.listings.filter((l) => l.npc).length < 6 && Math.random() < 0.5) {
      addNpcListing();
      changed = true;
    }
    for (const l of [...db.listings]) {
      if (l.npc) continue;
      const fair = retailPrice(l.item) * 0.9;
      if (Date.now() - l.t > 120000 && l.price <= fair && Math.random() < 0.15) {
        db.listings = db.listings.filter((x) => x !== l);
        payout(l.seller, l.price, `İlanın satıldı (alıcı: ${pick(NPC_SELLERS)})`);
        changed = true;
      }
    }
    if (changed) {
      broadcast(listingsMsg());
      markDirty();
    }
  }, 60000);

  const presenceTimer = setInterval(() => {
    const list = [];
    for (const c of clients.values()) if (c.name && c.p) list.push({ n: c.displayName || c.name, p: c.p });
    if (list.length) broadcast({ type: 'players', list });
  }, 100);

  wss.on('connection', (ws) => {
    const c = { name: null, p: null };
    clients.set(ws, c);

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (!c.name) {
        if (msg.type === 'checkName') {
          dbReady.then(() => {
            const rawName = String(msg.name || '').trim().toLowerCase();
            if (!USERNAME_RE.test(rawName)) {
              send(ws, { type: 'nameStatus', name: rawName, available: false, reason: 'snake_case olmalı (küçük harf, rakam, _; 3-20 karakter)' });
            } else if (db.users[rawName]) {
              send(ws, { type: 'nameStatus', name: rawName, available: false, reason: 'Bu kullanıcı adı alınmış' });
            } else {
              send(ws, { type: 'nameStatus', name: rawName, available: true, reason: 'Kullanılabilir' });
            }
          });
          return;
        }
        if (msg.type !== 'hello') return;
        dbReady.then(() => {
          const username = String(msg.name || '').trim().toLowerCase();
          const password = String(msg.password || '');
          const mode = msg.mode === 'register' ? 'register' : 'login';
          if (!USERNAME_RE.test(username)) {
            return send(ws, { type: 'reject', reason: 'Kullanıcı adı snake_case olmalı (küçük harf, rakam, _; örn: gorkem_simsek).' });
          }
          if (password.length < 3) return send(ws, { type: 'reject', reason: 'Şifre en az 3 karakter olmalı.' });
          let user = db.users[username];
          if (mode === 'register') {
            if (user) return send(ws, { type: 'reject', reason: 'Bu kullanıcı adı zaten alınmış.' });
            const disp = String(msg.displayName || '').trim() || username;
            if (!DISPLAY_NAME_RE.test(disp)) return send(ws, { type: 'reject', reason: 'Oyun içi isim 2-20 karakter olmalı.' });
            user = { name: username, displayName: disp, nameChangedAt: 0, hash: hashPassword(password), createdAt: Date.now() };
            db.users[username] = user;
            markDirty();
          } else {
            if (!user || !verifyPassword(password, user.hash)) {
              return send(ws, { type: 'reject', reason: 'Kullanıcı adı veya şifre hatalı.' });
            }
          }
          const canon = user.name;
          if (byName(canon)) return send(ws, { type: 'reject', reason: 'Bu hesap şu an oyunda.' });
          c.name = canon;
          c.displayName = user.displayName || canon;
          const pending = db.pending[canon] || [];
          delete db.pending[canon];
          markDirty();
          send(ws, {
            type: 'welcome',
            name: canon,
            displayName: c.displayName,
            nameChangedAt: user.nameChangedAt || 0,
            profile: db.profiles[canon] || null,
            character: user.character || null,
            pending,
            market: snapshot(db.market),
            listings: db.listings,
            online: [...clients.values()].filter((x) => x.name).map((x) => x.displayName || x.name),
          });
          broadcast({ type: 'join', n: c.displayName }, ws);
          log(`[oyun] ${canon} (${c.displayName}) bağlandı (${clients.size} kişi)`);
        });
        return;
      }

      switch (msg.type) {
        case 'state':
          c.p = msg.p;
          break;
        case 'save':
          if (msg.state && typeof msg.state === 'object') {
            const ch = db.users[c.name]?.character;
            if (ch) {
              msg.state.avatar = ch.avatar;
              msg.state.look = { ...(msg.state.look || {}), ...ch.look };
              msg.state.characterLocked = true;
            }
            db.profiles[c.name] = { state: msg.state, t: Date.now() };
            markDirty();
          }
          break;
        case 'setCharacter': {
          const user = db.users[c.name];
          if (user?.character) {
            send(ws, { type: 'characterResult', id: msg.id, ok: false, reason: 'Karakter zaten seçilmiş; değiştirilemez.', character: user.character });
            break;
          }
          const ch = validCharacter(msg.character);
          if (!user || !ch) {
            send(ws, { type: 'characterResult', id: msg.id, ok: false, reason: 'Geçersiz karakter seçimi.' });
            break;
          }
          user.character = ch;
          markDirty();
          send(ws, { type: 'characterResult', id: msg.id, ok: true, character: ch });
          break;
        }
        case 'reset':
          delete db.profiles[c.name];
          db.listings = db.listings.filter((l) => l.seller !== c.name);
          markDirty();
          break;
        case 'rename': {
          const next = String(msg.displayName || '').trim();
          const user = db.users[c.name];
          const YEAR = 365 * 24 * 60 * 60 * 1000;
          if (!DISPLAY_NAME_RE.test(next)) {
            send(ws, { type: 'renameResult', id: msg.id, ok: false, reason: 'Oyun içi isim 2-20 karakter olmalı.' });
            break;
          }
          const left = (user?.nameChangedAt || 0) + YEAR - Date.now();
          if (left > 0) {
            const days = Math.ceil(left / (24 * 60 * 60 * 1000));
            send(ws, { type: 'renameResult', id: msg.id, ok: false, reason: `Yılda en fazla 1 kez değiştirebilirsin (${days} gün kaldı).` });
            break;
          }
          if (user) {
            user.displayName = next;
            user.nameChangedAt = Date.now();
            markDirty();
          }
          c.displayName = next;
          send(ws, { type: 'renameResult', id: msg.id, ok: true, displayName: next, nameChangedAt: user?.nameChangedAt || Date.now() });
          break;
        }
        case 'chat': {
          const text = String(msg.text || '').trim().slice(0, 140);
          if (text) broadcast({ type: 'chat', n: c.displayName || c.name, text });
          break;
        }
        case 'trade': {
          const qty = Math.trunc(Number(msg.qty));
          const fill = Math.abs(qty) <= 100000 ? applyTrade(db.market, msg.sym, qty) : null;
          send(ws, { type: 'tradeResult', id: msg.id, ok: fill != null, sym: msg.sym, qty, price: fill });
          if (fill != null) {
            broadcast({ type: 'prices', ...priceUpdate(db.market) });
            markDirty();
          }
          break;
        }
        case 'list': {
          const item = validItem(msg.item);
          const price = Math.round(Number(msg.price));
          if (!item || !(price > 0 && price <= 10000000)) {
            send(ws, { type: 'listResult', id: msg.id, ok: false });
            break;
          }
          const l = { id: db.nextId++, seller: c.name, item, price, t: Date.now() };
          db.listings.push(l);
          send(ws, { type: 'listResult', id: msg.id, ok: true, listing: l });
          broadcast(listingsMsg());
          markDirty();
          break;
        }
        case 'unlist': {
          const l = db.listings.find((x) => x.id === msg.listingId && x.seller === c.name);
          if (l) db.listings = db.listings.filter((x) => x !== l);
          send(ws, { type: 'unlistResult', id: msg.id, ok: !!l, item: l?.item });
          if (l) {
            broadcast(listingsMsg());
            markDirty();
          }
          break;
        }
        case 'buy': {
          const l = db.listings.find((x) => x.id === msg.listingId);
          const ok = !!l && l.seller !== c.name && Number(msg.money) >= l.price;
          if (ok) {
            db.listings = db.listings.filter((x) => x !== l);
            if (!l.npc) payout(l.seller, l.price, `İlanın satıldı (alıcı: ${c.name})`);
            broadcast(listingsMsg());
            markDirty();
          }
          send(ws, { type: 'buyResult', id: msg.id, ok, item: ok ? l.item : null, price: l?.price, seller: l?.seller });
          break;
        }
        default:
          break;
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
      if (c.name) {
        broadcast({ type: 'leave', n: c.displayName || c.name });
        log(`[oyun] ${c.name} ayrıldı`);
      }
    });
  });

  return {
    close() {
      clearInterval(persist);
      clearInterval(marketTimer);
      clearInterval(economyTimer);
      clearInterval(presenceTimer);
      wss.close();
      store.close();
    },
  };
}
