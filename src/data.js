// 1 gerçek saniye = 2 oyun dakikası (bir gün ~12 dakika)
export const TIME_SCALE = 2;
export const START_MONEY = 150;
export const APPLE_PRICE = 9;
export const WOOD_PRICE = 14;
export const WOOD_KG = 1.2;
export const DAILY_BONUS = 150;

export const FACING_ROT = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 };
export const FACING_DIR = { S: [0, 1], E: [1, 0], N: [0, -1], W: [-1, 0] };

export const FISH = [
  { id: 'hamsi', name: 'Hamsi', price: 12, weight: 40, difficulty: 0.95, color: 0x9fb8c8, size: 0.5 },
  { id: 'cupra', name: 'Çupra', price: 28, weight: 28, difficulty: 0.8, color: 0xd6cfa0, size: 0.7 },
  { id: 'levrek', name: 'Levrek', price: 45, weight: 18, difficulty: 0.65, color: 0x8da2b5, size: 0.85 },
  { id: 'alabalik', name: 'Alabalık', price: 70, weight: 9, difficulty: 0.5, color: 0xe0917a, size: 0.9 },
  { id: 'turna', name: 'Turna', price: 130, weight: 4, difficulty: 0.38, color: 0x6f8f4a, size: 1.2 },
  { id: 'altin', name: 'Altın Balık', price: 320, weight: 1.2, difficulty: 0.28, color: 0xffc530, size: 0.8 },
];

export const RODS = [
  { level: 1, name: 'Bambu Olta', price: 0, zoneBonus: 0, rareBoost: 1, waitMul: 1 },
  { level: 2, name: 'Karbon Olta', price: 450, zoneBonus: 0.05, rareBoost: 1.7, waitMul: 0.8 },
  { level: 3, name: 'Usta Oltası', price: 1600, zoneBonus: 0.1, rareBoost: 2.8, waitMul: 0.6 },
  { level: 4, name: 'Oktayı Sikme Oltası', price: 1, zoneBonus: 1, rareBoost: 5.8, waitMul: 0.6 },
];

export const SHOPS = [
  { id: 'kargo', name: 'KARGO DEPOSU', short: 'K', x: -18, z: -15, w: 12, d: 10, h: 5, color: 0xe0b15a, roof: 0x7a4a2b, awning: 0xc0392b, facing: 'S', keeper: 0x2563eb },
  { id: 'market', name: 'MARKET', short: 'M', x: 16, z: -14, w: 11, d: 8, h: 4.4, color: 0x8fd1b5, roof: 0x2f6f5f, awning: 0x27ae60, facing: 'S', keeper: 0x16a34a },
  { id: 'mobilya', name: 'MOBİLYACI', short: 'Mb', x: 36, z: -16, w: 13, d: 10, h: 5, color: 0xeadbc0, roof: 0x8a3b3b, awning: 0x8e44ad, facing: 'S', keeper: 0x9333ea },
  { id: 'balikci', name: 'BALIKÇI', short: 'B', x: -17, z: 15, w: 10, d: 8, h: 4.2, color: 0x9dd3ea, roof: 0x1d4e89, awning: 0x2980b9, facing: 'N', keeper: 0x0ea5e9 },
  { id: 'lokanta', name: 'LOKANTA', short: 'L', x: -36, z: -15, w: 11, d: 9, h: 4.4, color: 0xf3d9b1, roof: 0x9a3412, awning: 0xdc2626, facing: 'S', keeper: 0xf97316 },
  { id: 'banka', name: 'KASABA BANKASI', short: 'Bk', x: -42, z: 15, w: 11, d: 8, h: 5.2, color: 0xe5e7eb, roof: 0x1e3a8a, awning: 0x1e40af, facing: 'N', keeper: 0x334155, flatRoof: true },
  { id: 'borsa', name: 'BORSA', short: 'Br', x: 98, z: -16, w: 12, d: 10, h: 6.4, color: 0xd6d3d1, roof: 0x44403c, awning: 0x0f766e, facing: 'S', keeper: 0x0f766e, flatRoof: true },
  { id: 'galeri', name: 'OTO GALERİ', short: 'G', x: 118, z: -17, w: 16, d: 12, h: 5.5, color: 0xf1f5f9, roof: 0x1f2937, awning: 0xb91c1c, facing: 'S', keeper: 0xb91c1c, flatRoof: true },
  { id: 'butik', name: 'BUTİK', short: 'Bt', x: 100, z: 16, w: 11, d: 8, h: 4.4, color: 0xfce7f3, roof: 0x9d174d, awning: 0xdb2777, facing: 'N', keeper: 0xdb2777 },
];

export const KIOSK = { x: -10, z: 25 };

// Dükkan sahipleri: dükkanın içinde tezgahın arkasında durur.
export const KEEPERS = {
  kargo: { name: 'Kargocu Sinan', g: 'm' },
  market: { name: 'Manav Ayten', g: 'f' },
  mobilya: { name: 'Mobilyacı Nazım', g: 'm' },
  balikci: { name: 'Balıkçı Rıza', g: 'm' },
  lokanta: { name: 'Aşçı Hatice', g: 'f' },
  banka: { name: 'Veznedar Ebru', g: 'f' },
  borsa: { name: 'Borsacı Tarık', g: 'm' },
  galeri: { name: 'Galerici Cem', g: 'm' },
  butik: { name: 'Butikçi Melis', g: 'f' },
};

// Market rafları: ağırlık (kg), tokluk/enerji ve hediye değeri
export const ITEMS = [
  { id: 'ekmek', name: 'Ekmek', price: 6, kg: 0.4, hunger: 14, energy: 0, shelf: 'firin', color: 0xd9a35b },
  { id: 'simit', name: 'Simit', price: 8, kg: 0.15, hunger: 10, energy: 0, shelf: 'firin', color: 0xb5723a },
  { id: 'biskuvi', name: 'Bisküvi', price: 9, kg: 0.2, hunger: 8, energy: 2, shelf: 'atistirma', color: 0xe0b060 },
  { id: 'cips', name: 'Cips', price: 12, kg: 0.15, hunger: 7, energy: 0, shelf: 'atistirma', color: 0xf2c230 },
  { id: 'cikolata', name: 'Çikolata', price: 15, kg: 0.1, hunger: 6, energy: 6, shelf: 'atistirma', color: 0x6b3a1e, gift: 10 },
  { id: 'sut', name: 'Süt', price: 14, kg: 1.0, hunger: 8, energy: 3, shelf: 'sut', color: 0xf5f5f5 },
  { id: 'peynir', name: 'Beyaz Peynir', price: 32, kg: 0.5, hunger: 18, energy: 0, shelf: 'sut', color: 0xf3efe0 },
  { id: 'yogurt', name: 'Yoğurt', price: 18, kg: 1.0, hunger: 12, energy: 0, shelf: 'sut', color: 0xe8eef5 },
  { id: 'domates', name: 'Domates', price: 5, kg: 0.25, hunger: 4, energy: 0, shelf: 'manav', color: 0xd7261e },
  { id: 'muz', name: 'Muz', price: 7, kg: 0.2, hunger: 7, energy: 3, shelf: 'manav', color: 0xf5d63d },
  { id: 'makarna', name: 'Makarna', price: 13, kg: 0.5, hunger: 30, energy: 0, shelf: 'kuru', cook: true, color: 0xf0d48a },
  { id: 'pirinc', name: 'Pirinç', price: 22, kg: 1.0, hunger: 34, energy: 0, shelf: 'kuru', cook: true, color: 0xf5f1e6 },
  { id: 'su', name: 'Su (1,5 L)', price: 4, kg: 1.5, hunger: 0, energy: 4, shelf: 'icecek', color: 0x7fc8f0 },
  { id: 'meyvesuyu', name: 'Meyve Suyu', price: 11, kg: 1.0, hunger: 4, energy: 5, shelf: 'icecek', color: 0xf28c28 },
  { id: 'enerji', name: 'Enerji İçeceği', price: 28, kg: 0.3, hunger: 0, energy: 22, shelf: 'icecek', color: 0x1fbf5f },
  { id: 'cicek', name: 'Çiçek Buketi', price: 45, kg: 0.4, hunger: 0, energy: 0, shelf: 'hediye', color: 0xe84a8a, gift: 18 },
  { id: 'parfum', name: 'Parfüm', price: 160, kg: 0.2, hunger: 0, energy: 0, shelf: 'hediye', color: 0xb084f5, gift: 35 },
  { id: 'hediye', name: 'Hediye Kutusu', price: 90, kg: 0.8, hunger: 0, energy: 0, shelf: 'hediye', color: 0xe0403a, gift: 25 },
];
export const itemById = (id) => ITEMS.find((i) => i.id === id);
export const SHELF_NAMES = {
  firin: 'Fırın Reyonu', atistirma: 'Atıştırmalıklar', sut: 'Süt Ürünleri', manav: 'Manav',
  kuru: 'Kuru Gıda', icecek: 'İçecekler', hediye: 'Hediyelik',
};

// Otobüs durakları: (x,z) şerit üzerindeki duruş noktası, (nx,nz) kaldırıma doğru birim yön
export const BUS_STOPS = [
  { id: 'meydan', name: 'Meydan', x: 24, z: 2, nx: 0, nz: 1 },
  { id: 'carsi', name: 'Yeni Çarşı', x: 108, z: 2, nx: 0, nz: 1 },
  { id: 'kuzey', name: 'Kuzey Mahallesi', x: -2, z: -84, nx: -1, nz: 0 },
  { id: 'bati', name: 'Batı Mahallesi', x: -62, z: -2, nx: 0, nz: -1 },
  { id: 'guney', name: 'Güney Mahallesi', x: 2, z: 54, nx: 1, nz: 0 },
  { id: 'kosk', name: 'Orman Yolu', x: 2, z: 114, nx: 1, nz: 0 },
];

export const CARRY_LIMIT = 15;
export const TRUNK_LIMIT = 60;
export const PACKAGE_KG = 5;
export const APPLE_KG = 0.2;
export const BUS_FARE = 5;
export const FISH_KG = { hamsi: 0.15, cupra: 0.6, levrek: 0.9, alabalik: 1.1, turna: 3.2, altin: 0.4 };
export const CAR_LOT = { x: 138, z: -17 };
export const CAR_SPAWN = { x: 128, z: -7.8, ry: 0 };
export const WORLD_HALF = 165;
export const RING = 150;

export const FOOD = {
  lokanta: [
    { id: 'corba', name: 'Mercimek Çorbası', price: 25, hunger: 20, energy: 0 },
    { id: 'kofte', name: 'Köfte Ekmek', price: 45, hunger: 32, energy: 0 },
    { id: 'doner', name: 'Döner Dürüm', price: 60, hunger: 42, energy: 0 },
    { id: 'pide', name: 'Kıymalı Pide', price: 80, hunger: 55, energy: 0 },
    { id: 'iskender', name: 'İskender', price: 140, hunger: 85, energy: 5 },
    { id: 'ayran', name: 'Ayran', price: 10, hunger: 5, energy: 3 },
    { id: 'kahve', name: 'Türk Kahvesi', price: 20, hunger: 0, energy: 15 },
  ],
  bufe: [
    { id: 'simit', name: 'Simit', price: 10, hunger: 10, energy: 0 },
    { id: 'tost', name: 'Kaşarlı Tost', price: 30, hunger: 22, energy: 0 },
    { id: 'cay', name: 'Çay', price: 8, hunger: 0, energy: 8 },
    { id: 'enerji', name: 'Enerji İçeceği', price: 35, hunger: 0, energy: 25 },
  ],
};

export const HOUSES = [
  { id: 'papatya', name: 'Papatya Evi', desc: 'Şirin, tek odalı bir başlangıç evi.', price: 600, x: 18, z: 17, w: 8, d: 7, h: 3.6, color: 0xf6e7c1, roof: 0xc8553d, facing: 'N', interior: [8, 8], wall: 0xf3dcc0, floor: 0xb9855a, style: { roofType: 'gable', wall: 'wood', porch: true } },
  { id: 'cinar', name: 'Çınar Evi', desc: 'Geniş salonlu, aile için ideal bir ev.', price: 2200, x: 35, z: 18, w: 10, d: 8, h: 4.2, color: 0xcfe3c9, roof: 0x4a6b3a, facing: 'N', interior: [12, 10], wall: 0xdfe9d3, floor: 0x9c6b43, style: { roofType: 'hip', wall: 'brick', floors: 2, balcony: true } },
  { id: 'daire', name: 'Çarşı Dairesi', desc: 'Çarşının göbeğinde, galeriye ve borsaya yürüme mesafesinde modern bir daire.', price: 4200, x: 138, z: 18, w: 10, d: 9, h: 6.4, color: 0xd1d5db, roof: 0x374151, facing: 'N', interior: [12, 10], wall: 0xe5e7eb, floor: 0x8b6b4a, flatRoof: true, style: { roofType: 'flat', floors: 3, balcony: true, tank: true } },
  { id: 'kosk', name: 'Orman Köşkü', desc: 'Şehirden uzakta, ağaçların arasında kocaman bir köşk.', price: 15000, x: 17, z: 120, w: 15, d: 12, h: 5.4, color: 0xf5e6c8, roof: 0x7c2d12, facing: 'W', interior: [18, 14], wall: 0xf1e4cf, floor: 0x6b4226, style: { roofType: 'gable', wall: 'stone', floors: 2, steep: true, dormer: true, balcony: true } },
  { id: 'villa', name: 'Deniz Villası', desc: 'Kasabanın en gösterişli evi. Kocaman bir yaşam alanı!', price: 6500, x: 58, z: 21, w: 14, d: 11, h: 5.2, color: 0xfafafa, roof: 0x2e5c8a, facing: 'N', interior: [16, 12], wall: 0xe6edf5, floor: 0xd4bb91, style: { roofType: 'hip', floors: 2, balcony: true } },
];

export const NPC_HOUSES = [
  { id: 'n1', owner: 'Ayşe Teyze', x: -48, z: -15, facing: 'S', color: 0xf4c7c3, roof: 0x9b3d3d },
  { id: 'n2', owner: 'Mehmet Amca', x: -68, z: -15, facing: 'S', color: 0xd7e3fc, roof: 0x3d5a9b },
  { id: 'n3', owner: 'Zeynep', x: 60, z: -15, facing: 'S', color: 0xfde2a7, roof: 0xb5651d },
  { id: 'n4', owner: 'Hasan Usta', x: 80, z: -15, facing: 'S', color: 0xe2d4f0, roof: 0x5b3d8a },
  { id: 'n5', owner: 'Elif', x: -13, z: -44, facing: 'E', color: 0xc9f0e0, roof: 0x2f7a5a },
  { id: 'n6', owner: 'Burak', x: 13, z: -60, facing: 'W', color: 0xf0d9c9, roof: 0x8a4b2f },
  { id: 'n7', owner: 'Fatma Nine', x: -13, z: 48, facing: 'E', color: 0xf7d6e0, roof: 0xa23b5b },
  { id: 'n8', owner: 'Kemal Bey', x: 13, z: 44, facing: 'W', color: 0xdfe7c3, roof: 0x5a6b2b },
  { id: 'n9', owner: 'Selin', x: 13, z: 70, facing: 'W', color: 0xcde4f7, roof: 0x2b5a8a },
  { id: 'n10', owner: 'Ahmet Abi', x: -13, z: 76, facing: 'E', color: 0xf3e0c0, roof: 0x7a5a2b },
  { id: 'n11', owner: 'Deniz', x: -72, z: 15, facing: 'N', color: 0xd9f2f7, roof: 0x3a7a8a },
  { id: 'n12', owner: 'Can', x: 80, z: 15, facing: 'N', color: 0xf7ecd9, roof: 0x8a6a3a },
  { id: 'n13', owner: 'Oya Hanım', x: -13, z: 110, facing: 'E', color: 0xe9d5ff, roof: 0x6b21a8 },
  { id: 'n14', owner: 'Murat', x: 13, z: 96, facing: 'W', color: 0xfef3c7, roof: 0x92400e },
  { id: 'n15', owner: 'Gül Teyze', x: -100, z: -15, facing: 'S', color: 0xfce7f3, roof: 0xbe185d },
  { id: 'n16', owner: 'Yusuf', x: -120, z: 15, facing: 'N', color: 0xdbeafe, roof: 0x1e40af },
  { id: 'n17', owner: 'Leyla', x: -13, z: -110, facing: 'E', color: 0xdcfce7, roof: 0x166534 },
  { id: 'n18', owner: 'Tamer', x: 13, z: -128, facing: 'W', color: 0xfee2e2, roof: 0x991b1b },
  { id: 'n19', owner: 'Sevgi', x: 60, z: -140, facing: 'N', road: -150, color: 0xfef9c3, roof: 0xa16207 },
  { id: 'n20', owner: 'Orhan', x: -60, z: 140, facing: 'S', road: 150, color: 0xe0f2fe, roof: 0x075985 },
  { id: 'n21', owner: 'Nermin', x: 140, z: 60, facing: 'E', road: 150, color: 0xf5f5f4, roof: 0x57534e },
  { id: 'n22', owner: 'Kadir', x: -140, z: -60, facing: 'W', road: -150, color: 0xffedd5, roof: 0xc2410c },
];

const FEMALE = new Set(['Ayşe Teyze', 'Zeynep', 'Elif', 'Fatma Nine', 'Selin', 'Deniz', 'Oya Hanım', 'Gül Teyze', 'Leyla', 'Sevgi', 'Nermin']);
const ELDER = /Teyze|Amca|Nine|Bey|Hanım|Usta|Abi/;
export const npcGender = (name) => (FEMALE.has(name) ? 'f' : 'm');
export const npcElder = (name) => /Teyze|Amca|Nine/.test(name);
export const npcTitled = (name) => ELDER.test(name);

export const LAKE = { x: -60, z: 56, r: 30 };
export const DOCK = { x1: -28.5, x2: -44, z: 56, halfW: 1.3 };
export const FISH_SPOT = { x: -43.2, z: 56, rot: -Math.PI / 2 };
export const LAKE_PATH = { x: -27.5, z1: 4, z2: 56, w: 3 };
export const SWIM_DEPTH = 1.15;

export const ORCHARD = [
  [48, -46], [57, -46], [66, -46],
  [48, -56], [57, -56], [66, -56],
  [48, -66], [57, -66], [66, -66],
];

export const FURNITURE = [
  { id: 'bed', name: 'Yatak', price: 300, w: 1.6, d: 2.2, colors: [0x5b8bd9, 0xd95b7a, 0x6fbf73, 0xe8c547] },
  { id: 'sofa', name: 'Kanepe', price: 260, w: 2.2, d: 0.95, colors: [0x6d4c9f, 0x3d6e8f, 0xb5523b, 0x8a8f3c] },
  { id: 'armchair', name: 'Berjer Koltuk', price: 130, w: 1, d: 0.95, colors: [0xc0793f, 0x4f6d7a, 0x9b4f6e, 0x5f7f4f] },
  { id: 'table', name: 'Yemek Masası', price: 160, w: 1.6, d: 0.9, colors: [0x9c6b43, 0x5c3d24, 0xe0c9a6, 0xf2f2f2] },
  { id: 'chair', name: 'Sandalye', price: 40, w: 0.55, d: 0.55, colors: [0x9c6b43, 0x5c3d24, 0xe0c9a6, 0xd94f4f] },
  { id: 'coffee', name: 'Sehpa', price: 80, w: 1.1, d: 0.6, colors: [0x9c6b43, 0x5c3d24, 0xe0c9a6, 0x333842] },
  { id: 'rug', name: 'Halı', price: 90, w: 2.4, d: 1.6, flat: true, colors: [0xb3403a, 0x3a5db3, 0xd4a84a, 0x4a9b7a] },
  { id: 'tv', name: 'Televizyon', price: 420, w: 1.8, d: 0.5, colors: [0x5c3d24, 0x333842, 0xf2f2f2, 0x9c6b43] },
  { id: 'shelf', name: 'Kitaplık', price: 180, w: 1.2, d: 0.4, colors: [0x9c6b43, 0x5c3d24, 0xf2f2f2, 0x333842] },
  { id: 'fridge', name: 'Buzdolabı', price: 350, w: 0.8, d: 0.75, colors: [0xf2f2f2, 0xb8c2cc, 0xd94f4f, 0x7fb8d9] },
  { id: 'counter', name: 'Mutfak Tezgahı', price: 220, w: 1.6, d: 0.7, colors: [0xf2f2f2, 0x9c6b43, 0x4f6d7a, 0x6fbf73] },
  { id: 'wardrobe', name: 'Gardırop', price: 260, w: 1.4, d: 0.6, colors: [0x9c6b43, 0x5c3d24, 0xf2f2f2, 0x7a9bb3] },
  { id: 'lamp', name: 'Lambader', price: 70, w: 0.45, d: 0.45, colors: [0xfff1d0, 0xf2b8a0, 0xb8d8f2, 0xd8f2b8] },
  { id: 'plant', name: 'Saksı Bitkisi', price: 50, w: 0.5, d: 0.5, colors: [0xc8643c, 0xf2f2f2, 0x333842, 0x5b8bd9] },
  { id: 'aquarium', name: 'Akvaryum', price: 520, w: 1.2, d: 0.5, colors: [0x5c3d24, 0x333842, 0xf2f2f2, 0x9c6b43] },
];

export const furnitureById = (id) => FURNITURE.find((f) => f.id === id);
export const furnitureKey = (id, color) => `${id}|${color}`;

export function parseKey(key) {
  const [id, c] = key.split('|');
  return { id, color: Number(c), def: furnitureById(id) };
}

export function footprint(def, rot) {
  return rot % 2 ? [def.d, def.w] : [def.w, def.d];
}
