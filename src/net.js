import { createMarket, stepMarket, applyTrade, MARKET_TICK_MS } from './shared/market.js';

// Sunucuya bağlanır; bağlanamazsa borsa yerel simülasyonla çalışır.
export class Net {
  constructor() {
    this.ws = null;
    this.online = false;
    this.name = null;
    this.handlers = {};
    this.pending = new Map();
    this.reqId = 1;
    this.market = null;
    this.listings = [];
    this.localTimer = null;
  }

  on(type, fn) {
    (this.handlers[type] ||= []).push(fn);
  }

  emit(type, msg) {
    for (const fn of this.handlers[type] || []) fn(msg);
  }

  static checkName(name) {
    return new Promise((resolve) => {
      let ws;
      const done = (v) => {
        try { ws?.close(); } catch { /* */ }
        resolve(v);
      };
      const timer = setTimeout(() => done(null), 2500);
      try {
        ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      } catch {
        clearTimeout(timer);
        return resolve(null);
      }
      ws.onopen = () => ws.send(JSON.stringify({ type: 'checkName', name }));
      ws.onerror = () => { clearTimeout(timer); done(null); };
      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.type === 'nameStatus') {
          clearTimeout(timer);
          done(msg);
        }
      };
    });
  }

  connect(name, password = '', mode = 'login', displayName = '') {
    this.name = name;
    this.displayName = displayName || name;
    this.nameChangedAt = 0;
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (fn, v) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn(v);
      };
      const timer = setTimeout(() => done(resolve, this.goOffline()), 4000);
      let ws;
      try {
        ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      } catch {
        done(resolve, this.goOffline());
        return;
      }
      this.ws = ws;
      ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', name, password, mode, displayName }));
      ws.onerror = () => done(resolve, this.goOffline());
      ws.onclose = () => {
        if (!settled) done(resolve, this.goOffline());
        else if (this.online) {
          this.goOffline(this.market);
          this.emit('disconnect', {});
        }
      };
      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.type === 'reject') {
          settled = true;
          clearTimeout(timer);
          ws.close();
          reject(new Error(msg.reason));
          return;
        }
        if (msg.type === 'welcome') {
          this.online = true;
          this.name = msg.name || name;
          this.displayName = msg.displayName || this.name;
          this.nameChangedAt = msg.nameChangedAt || 0;
          this.market = msg.market;
          this.listings = msg.listings;
          done(resolve, msg);
          return;
        }
        this.handle(msg);
      };
    });
  }

  goOffline(prev = null) {
    this.online = false;
    clearInterval(this.localTimer);
    try {
      this.ws?.close();
    } catch {
      /* zaten kapalı */
    }
    this.ws = null;
    const m = createMarket();
    if (prev) {
      m.tick = prev.tick;
      m.companies.forEach((c, i) => {
        const p = prev.companies[i];
        c.price = p.price;
        c.history = p.history.slice();
      });
    } else for (let i = 0; i < 40; i++) stepMarket(m);
    this.localMarket = m;
    this.market = { tick: m.tick, companies: m.companies.map((c) => ({ sym: c.sym, price: c.price, history: c.history })) };
    this.localTimer = setInterval(() => {
      const news = stepMarket(m);
      this.syncLocal();
      for (const n of news) this.emit('news', n);
    }, MARKET_TICK_MS);
    return { offline: true, profile: null, pending: [], online: [] };
  }

  syncLocal() {
    const m = this.localMarket;
    this.market.tick = m.tick;
    m.companies.forEach((c, i) => {
      this.market.companies[i].price = c.price;
      this.market.companies[i].history = c.history;
    });
    this.emit('prices', {});
  }

  handle(msg) {
    if (msg.type === 'prices') {
      const cs = this.market.companies;
      msg.prices.forEach((p, i) => {
        const c = cs[i];
        if (!c) return;
        if (msg.tick !== this.market.tick) {
          c.history.push(p);
          if (c.history.length > 200) c.history.shift();
        } else c.history[c.history.length - 1] = p;
        c.price = p;
      });
      this.market.tick = msg.tick;
    }
    if (msg.type === 'listings') this.listings = msg.list;
    if (msg.id && this.pending.has(msg.id)) {
      this.pending.get(msg.id)(msg);
      this.pending.delete(msg.id);
    }
    this.emit(msg.type, msg);
  }

  send(type, data = {}) {
    if (this.online && this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type, ...data }));
  }

  request(type, data = {}) {
    if (!this.online) return Promise.resolve({ ok: false, offline: true });
    const id = this.reqId++;
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      this.send(type, { ...data, id });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          resolve({ ok: false, timeout: true });
        }
      }, 6000);
    });
  }

  async trade(sym, qty) {
    if (!this.online) {
      const price = applyTrade(this.localMarket, sym, qty);
      this.syncLocal();
      return { ok: price != null, price, sym, qty };
    }
    return this.request('trade', { sym, qty });
  }

  price(sym) {
    return this.market?.companies.find((c) => c.sym === sym)?.price ?? 0;
  }
}
