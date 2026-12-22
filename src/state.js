import { START_MONEY } from './data.js';

const LEGACY_KEY = 'kasaba-hayati-save-v1';
const PREFIX = 'kasaba-hayati-v2:';
const LAST_NAME = 'kasaba-hayati-last-name';

export function defaultState() {
  return {
    version: 2,
    money: START_MONEY,
    day: 1,
    minutes: 7 * 60,
    fish: {},
    apples: 0,
    furniture: {},
    rodLevel: 1,
    avatar: 'male',
    characterLocked: false,
    guideSeen: false,
    ownedHouses: [],
    houseFurniture: {},
    quests: [],
    questDay: 0,
    bonusClaimed: false,
    applePicked: [],
    wood: 0,
    woodCut: [],
    stats: { earnedToday: 0, totalEarned: 0, fishCaught: 0, deliveries: 0, robbed: 0 },
    player: { x: 0, z: 9 },
    needs: { hunger: 100, energy: 100 },
    bank: 0,
    portfolio: {},
    cars: [],
    clothes: { owned: { top_navy: 1, bot_jeans: 1 }, wear: { top: 'top_navy', bottom: 'bot_jeans', hat: null } },
    look: { skin: null, hair: null, beard: true, height: 1, build: 1 },
    items: {},
    storage: { fish: {}, items: {}, apples: 0, wood: 0 },
    trunks: {},
    relations: {},
    partner: null,
    rentals: {},
    houseValueSeed: 0,
    ledger: [],
    dayBook: { income: {}, expense: {} },
    sold: { fish: {}, apples: 0, wood: 0 },
    savedAt: 0,
  };
}

export function normalizeState(data) {
  const base = defaultState();
  if (!data || typeof data !== 'object') return base;
  const clothes = data.clothes || base.clothes;
  return {
    ...base,
    ...data,
    stats: { ...base.stats, ...(data.stats || {}) },
    player: { ...base.player, ...(data.player || {}) },
    needs: { ...base.needs, ...(data.needs || {}) },
    clothes: { owned: { ...(clothes.owned || {}) }, wear: { ...base.clothes.wear, ...(clothes.wear || {}) } },
    look: { ...base.look, ...(data.look || {}) },
    storage: { ...base.storage, ...(data.storage || {}) },
    dayBook: { ...base.dayBook, ...(data.dayBook || {}) },
    sold: { ...base.sold, ...(data.sold || {}) },
  };
}

function read(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function lastName() {
  try {
    return localStorage.getItem(LAST_NAME) || '';
  } catch {
    return '';
  }
}

export function rememberName(name) {
  try {
    localStorage.setItem(LAST_NAME, name);
  } catch {
    /* depolama kapalı */
  }
}

export function loadState(name) {
  const data = read(PREFIX + name.toLowerCase()) || read(LEGACY_KEY);
  return data ? normalizeState(data) : null;
}

export function saveState(name, state) {
  try {
    localStorage.setItem(PREFIX + name.toLowerCase(), JSON.stringify(state));
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* depolama dolu veya kapalı */
  }
}

export function clearSave(name) {
  try {
    localStorage.removeItem(PREFIX + name.toLowerCase());
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* yok say */
  }
}
