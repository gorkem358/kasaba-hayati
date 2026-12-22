export const COMPANIES = [
  { sym: 'KSBEN', name: 'Kasaba Enerji', sector: 'Enerji', base: 42, vol: 0.012 },
  { sym: 'GOLBL', name: 'Göl Balıkçılık', sector: 'Gıda', base: 18, vol: 0.02 },
  { sym: 'ANOTO', name: 'Anadolu Otomotiv', sector: 'Otomotiv', base: 120, vol: 0.015 },
  { sym: 'CINAR', name: 'Çınar İnşaat', sector: 'İnşaat', base: 64, vol: 0.018 },
  { sym: 'ELMGD', name: 'Elma Gıda', sector: 'Gıda', base: 9.5, vol: 0.025 },
  { sym: 'TKNYZ', name: 'Teknokent Yazılım', sector: 'Teknoloji', base: 210, vol: 0.03 },
  { sym: 'KRGLJ', name: 'Kargo Lojistik', sector: 'Lojistik', base: 35, vol: 0.016 },
  { sym: 'KSBNK', name: 'Kasaba Bankası', sector: 'Finans', base: 75, vol: 0.01 },
];

export const MARKET_TICK_MS = 3000;
const HISTORY = 200;
const SPREAD = 0.003;

const NEWS_UP = [
  '{n} rekor kâr açıkladı!',
  '{n} dev bir ihale kazandı.',
  '{n} yurt dışına açılıyor.',
  "{n} için analistler 'AL' tavsiyesi verdi.",
];
const NEWS_DOWN = [
  '{n} hakkında soruşturma başlatıldı!',
  '{n} beklentilerin altında kâr açıkladı.',
  "{n} CEO'su istifa etti.",
  '{n} fabrikasında üretim durdu.',
];

function gauss(rng) {
  const u = Math.max(1e-9, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

const round2 = (v) => Math.round(v * 100) / 100;

export function createMarket(rng = Math.random) {
  return {
    tick: 0,
    companies: COMPANIES.map((c) => {
      const price = round2(c.base * (0.85 + rng() * 0.3));
      return { sym: c.sym, price, fair: c.base, trend: 0, demand: 0, history: Array(40).fill(price) };
    }),
  };
}

const liquidity = (c) => c.fair * 4000;

export function stepMarket(m, rng = Math.random) {
  m.tick++;
  const news = [];
  for (const c of m.companies) {
    const def = COMPANIES.find((d) => d.sym === c.sym);
    c.fair *= Math.exp(gauss(rng) * def.vol * 0.04 + 0.00001);
    c.trend = c.trend * 0.97 + gauss(rng) * def.vol * 0.025;
    const pressure = Math.max(-0.04, Math.min(0.04, c.demand / liquidity(c)));
    c.demand *= 0.8;
    let ret = c.trend + gauss(rng) * def.vol * 0.45 + pressure * 0.5 + Math.log(c.fair / c.price) * 0.02;
    if (rng() < 0.004) {
      const up = rng() < 0.5;
      const size = 0.05 + rng() * 0.1;
      ret += up ? size : -size;
      c.fair *= up ? 1 + size * 0.6 : 1 - size * 0.6;
      const list = up ? NEWS_UP : NEWS_DOWN;
      news.push({ sym: c.sym, up, text: list[Math.floor(rng() * list.length)].replace('{n}', def.name) });
    }
    c.price = Math.max(0.5, round2(c.price * Math.exp(ret)));
    c.history.push(c.price);
    if (c.history.length > HISTORY) c.history.shift();
  }
  return news;
}

// qty > 0 alış, qty < 0 satış. Dolum fiyatını döndürür ve talebi fiyata yansıtır.
export function applyTrade(m, sym, qty) {
  const c = m.companies.find((x) => x.sym === sym);
  if (!c || !Number.isFinite(qty) || qty === 0) return null;
  const fill = round2(c.price * (qty > 0 ? 1 + SPREAD : 1 - SPREAD));
  const notional = qty * c.price;
  c.demand += notional;
  const impact = Math.max(-0.03, Math.min(0.03, notional / liquidity(c))) * 0.4;
  c.price = Math.max(0.5, round2(c.price * (1 + impact)));
  return fill;
}

export function snapshot(m) {
  return { tick: m.tick, companies: m.companies.map((c) => ({ sym: c.sym, price: c.price, history: c.history })) };
}

export function priceUpdate(m) {
  return { tick: m.tick, prices: m.companies.map((c) => c.price) };
}
