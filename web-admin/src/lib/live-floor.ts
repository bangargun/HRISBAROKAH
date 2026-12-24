/** Ruang makan Live Presensi: bentuk data meja dari server dan letak meja di gambar. */
export interface FloorTable { id: string; label: string; seats: number }
/** Pesanan yang belum dibayar; `table` null = bawa pulang. `amount` null = akun ini tidak melihat omzet. */
export interface FloorOrder { id: string; table: string | null; since: string; amount: number | null; portions: number }
export interface FloorPayment { id: string; table: string | null; amount: number | null }
export interface LiveFloor { id: string; tables: FloorTable[]; orders: FloorOrder[]; payments: FloorPayment[]; sales: number | null }

/** Ukuran gambar satu restoran; semua letak dihitung di ukuran ini lalu diperbesar atau diperkecil. */
export const W = 1600;
export const H = 900;
const HALL_TOP = 360;
const HALL_HEIGHT = 452;
const AISLE = 70;
const MARGIN = 45;
export const SEAT_GAP = 38;

/** Kursi per sisi meja: separuh di belakang, separuh di depan. */
export const perSide = (seats: number) => Math.max(1, Math.min(6, Math.ceil(seats / 2)));
export const tableWidth = (seats: number) => Math.max(84, perSide(seats) * SEAT_GAP + 8);

/** Susun meja berbaris dengan lorong di tengah. Barisnya ditambah bila mejanya banyak atau panjang. */
export function hallLayout(tables: FloorTable[]) {
  const n = Math.max(1, tables.length);
  const need = Math.max(84, ...tables.map((t) => tableWidth(t.seats))) + 30;
  const room = W - AISLE - MARGIN * 2;
  let rows = Math.min(4, Math.ceil(n / 11));
  while (rows < 9 && room / Math.ceil(n / rows) < need) rows++;
  const cols = Math.ceil(n / rows);
  const left = Math.ceil(cols / 2);
  const cell = Math.min(170, room / cols);
  const gap = Math.min(125, HALL_HEIGHT / rows);
  const start = (W - cols * cell - AISLE) / 2;
  return {
    /** Tengah lorong, tempat pintu dan jalan masuk */
    cx: start + left * cell + AISLE / 2,
    /** Orang mengecil bila barisnya rapat */
    scale: Math.min(1, gap / 113),
    spots: tables.map((t, i) => {
      const col = i % cols;
      return { ...t, x: start + cell * (col + 0.5) + (col < left ? 0 : AISLE), y: HALL_TOP + Math.floor(i / cols) * gap };
    }),
  };
}

/** Perkiraan jumlah tamu dari jumlah porsi (lauk, nasi, dan minum terhitung sendiri): MRIS tidak mencatat jumlah tamu. */
export const guestsOf = (portions: number, seats: number) => Math.max(1, Math.min(seats, Math.ceil(portions / 2.5)));

export const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
