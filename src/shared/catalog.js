// speed: m/sn cinsinden azami hız, accel: m/sn² ivme
export const VEHICLES = [
  { id: 'hatch', name: 'Minik Hatchback', price: 9000, speed: 22, accel: 7, colors: [0xd93b3b, 0xf2f2f2, 0x3b82f6, 0xf5c542, 0x2f2f2f] },
  { id: 'sedan', name: 'Anadolu Sedan', price: 18000, speed: 28, accel: 8.5, colors: [0xe8e8e8, 0x1f2937, 0x7f1d1d, 0x2563eb, 0x9ca3af] },
  { id: 'pickup', name: 'Kırsal Pikap', price: 26000, speed: 26, accel: 8, colors: [0x7a5a3a, 0xf2f2f2, 0x1f4d2b, 0xb91c1c, 0x374151] },
  { id: 'suv', name: 'Dağcı SUV', price: 38000, speed: 30, accel: 9, colors: [0x111827, 0xe5e7eb, 0x1e3a8a, 0x6b7280, 0x14532d] },
  { id: 'sport', name: 'Rosso GT', price: 120000, speed: 48, accel: 15, colors: [0xc1121f, 0xffd60a, 0x111111, 0xf8f9fa, 0x1d4ed8] },
];

export const CLOTHES = [
  { id: 'top_white', slot: 'top', name: 'Beyaz Gömlek', color: 0xf2f2f2, price: 150 },
  { id: 'top_navy', slot: 'top', name: 'Lacivert Ceket', color: 0x1e3a8a, price: 420 },
  { id: 'top_leather', slot: 'top', name: 'Siyah Deri Ceket', color: 0x1a1a1a, price: 650 },
  { id: 'top_red', slot: 'top', name: 'Kırmızı Kazak', color: 0xb91c1c, price: 220 },
  { id: 'top_green', slot: 'top', name: 'Yeşil Hırka', color: 0x2f6b3a, price: 260 },
  { id: 'top_mustard', slot: 'top', name: 'Hardal Sweatshirt', color: 0xd4a017, price: 180 },
  { id: 'top_pink', slot: 'top', name: 'Pembe Bluz', color: 0xec4899, price: 200 },
  { id: 'top_suit', slot: 'top', name: 'Gri Takım Ceket', color: 0x6b7280, price: 900 },
  { id: 'bot_jeans', slot: 'bottom', name: 'Kot Pantolon', color: 0x3b5b8a, price: 200 },
  { id: 'bot_black', slot: 'bottom', name: 'Siyah Pantolon', color: 0x1f1f1f, price: 220 },
  { id: 'bot_chino', slot: 'bottom', name: 'Bej Chino', color: 0xc8b48a, price: 240 },
  { id: 'bot_brown', slot: 'bottom', name: 'Kahverengi Kumaş', color: 0x5c4033, price: 280 },
  { id: 'bot_white', slot: 'bottom', name: 'Beyaz Pantolon', color: 0xeeeeee, price: 260 },
  { id: 'bot_bordo', slot: 'bottom', name: 'Bordo Pantolon', color: 0x7f1d1d, price: 300 },
  { id: 'hat_black', slot: 'hat', name: 'Siyah Şapka', color: 0x222222, price: 150 },
  { id: 'hat_fedora', slot: 'hat', name: 'Kahverengi Fötr', color: 0x6b4a2b, price: 180 },
  { id: 'hat_panama', slot: 'hat', name: 'Krem Panama', color: 0xe8dcc0, price: 220 },
];

export const SLOT_NAMES = { top: 'Üst', bottom: 'Alt', hat: 'Şapka' };

export const vehicleById = (id) => VEHICLES.find((v) => v.id === id);
export const clothById = (id) => CLOTHES.find((c) => c.id === id);

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
export const DISPLAY_NAME_RE = /^[\p{L}\p{N} _.-]{2,20}$/u;
export const NAME_RE = USERNAME_RE;
