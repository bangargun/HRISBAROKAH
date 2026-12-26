import { assignSlots, breakMinutes, duration, minutesSince, officeDesks, shortNames, zoneOf, type LiveCrew, type LiveOutlet, type Slots, type Zone } from '@/lib/live';
import { H, SEAT_GAP, W, guestsOf, hallLayout, perSide, rupiah, tableWidth, type FloorOrder, type FloorTable, type LiveFloor } from '@/lib/live-floor';
import { REQUEST_TYPE_LABEL, type RequestType } from '@/lib/requests';

type Point = [number, number];
type Fill = (fill: string, x: number, y: number, w: number, h: number) => void;
type Spot = FloorTable & { x: number; y: number };
interface Walker { x: number; y: number; dir: 1 | -1; phase: number; moving: boolean; path: Point[]; end: (() => void) | null }
interface Crew extends Walker { p: LiveCrew; name: string; zone: Zone; home: Point; skin: string; wait: number; tray: boolean }
interface Guest extends Walker { skin: string; shirt: string; hijab: string | null; seat: { x: number; y: number; back: boolean; no: number } | null; sitting: boolean }
interface Party { order: FloorOrder; spot: Spot | null; guests: Guest[]; paid: boolean }

/** Lorong di depan dapur dan kasir. */
const TOP = 292;
/** Garis dinding depan; di bawahnya trotoar. */
const OUT = 796;
const PAVEMENT = 846;
const SKIN = ['#e3ae84', '#c98f63', '#d9a074', '#b87d52'];
const HAIR = '#2b1c14';
const INK = '#33190b';
const TITLE_INK = '#4a1d04';
/** Baju, bayangan baju, celemek, hijab */
const UNIFORM = {
  KITCHEN: ['#ffffff', '#d8d3cc', '#5f5488', '#3f6fa0'],
  SERVICE: ['#c2530f', '#9a3b0a', '#33190b', '#f6e7d2'],
  CASHIER: ['#2f6f5b', '#24574a', '#33190b', '#e9b949'],
  OFFICE: ['#3f6fa0', '#2f5680', null, '#e9d8c4'],
} as const;
const SHIRTS = ['#4d7ea8', '#b5485d', '#6b8f4e', '#c98a2b', '#7a6aa8', '#dfe3e6', '#3f5a5e'];
const VEILS = ['#e9d8c4', '#58728c', '#a5647a', '#3d4a45', '#d6b45a'];
const POPUP_SECS = 3.4;

const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const between = (a: number, b: number) => a + Math.random() * (b - a);

const paths: Record<string, Path2D> = {};
const path = (d: string) => (paths[d] ??= new Path2D(d));

const REASON = (p: LiveCrew, now: number) =>
  p.status === 'LEAVE' ? REQUEST_TYPE_LABEL[p.leaveType as RequestType] : now >= Date.parse(p.endAt) ? 'tidak datang' : `telat ${duration(minutesSince(p.startAt, now))}`;

/** Keadaan kru dalam satu kalimat, dipakai di daftar dan rincian. */
export function describe(p: LiveCrew, o: LiveOutlet, now: number): string {
  switch (p.status) {
    case 'WORKING': return p.workEnd && now > Date.parse(p.endAt) ? `Masih bekerja, jam pulang ${p.workEnd.replace(':', '.')}` : 'Sedang bekerja';
    case 'BREAK': {
      const used = breakMinutes(p, now);
      return used > o.breakLimitMins ? `Istirahat lewat ${duration(used - o.breakLimitMins)}` : `Istirahat ${used} dari ${o.breakLimitMins} mnt`;
    }
    case 'NOT_YET': return p.workStart ? `Belum datang, masuk ${p.workStart.replace(':', '.')}` : 'Belum datang, jam masuk belum diisi di Data Karyawan';
    case 'ABSENT': return `Tidak hadir, ${REASON(p, now)}`;
    case 'LEAVE': return REASON(p, now);
    case 'DONE': return 'Sudah pulang';
    case 'OFF': return p.leaveType === 'OFF' ? 'Off' : 'Tidak dijadwalkan';
  }
}

/**
 * Satu restoran (atau Kantor) yang bergerak. `syncCrew` dan `syncFloor` menerima keadaan terbaru dari server;
 * `step` menggerakkan tokohnya, `draw` menggambarnya. Tempat dan jumlah mengikuti data, jalannya ilustrasi.
 */
export class Resto {
  private crew = new Map<string, Crew>();
  private slots: Slots = {};
  private guests = new Set<Guest>();
  private parties = new Map<string, Party>();
  private dirty = new Map<string, number>();
  private popups: { text: string; age: number }[] = [];
  private jobs: Spot[] = [];
  private later: { in: number; run: () => void }[] = [];
  private seenPayments: Set<string> | null = null;
  private justLeft = new Map<string, number>();
  private hall = hallLayout([]);
  private hallKey = '';
  private outlet!: LiveOutlet;
  private serverNow = 0;
  private clock = 0;
  private last = 0;
  private backdrop: HTMLCanvasElement | null = null;
  closed = false;

  private get office() {
    return this.outlet.kind === 'KANTOR';
  }

  constructor(private readonly still: boolean) {}

  // Kru

  syncCrew(o: LiveOutlet, now: number) {
    const first = !this.outlet;
    if (first || this.outlet.name !== o.name) this.backdrop = null;
    this.outlet = o;
    this.serverNow = now;
    this.slots = assignSlots(this.slots, o.crew);
    const names = shortNames(o.crew);
    const count: Partial<Record<Zone, number>> = {};
    for (const p of o.crew) count[zoneOf(p)] = (count[zoneOf(p)] ?? 0) + 1;
    for (const p of o.crew) {
      const { zone, slot } = this.slots[p.employeeId];
      const home = this.homeOf(zone, slot, count[zone]!);
      let c = this.crew.get(p.employeeId);
      if (!c) {
        c = { p, name: '', zone, home, x: home[0], y: home[1], dir: 1, phase: between(0, 9), moving: false, path: [], end: null, skin: SKIN[p.employeeId.charCodeAt(0) % SKIN.length], wait: between(0, 5), tray: false };
        this.crew.set(p.employeeId, c);
      }
      c.p = p;
      c.name = names[p.employeeId];
      const moved = c.home[0] !== home[0] || c.home[1] !== home[1];
      c.home = home;
      if (c.zone !== zone) {
        c.zone = zone;
        c.tray = false;
        c.end = null;
        c.path = [...this.wayOut(c.x, c.y), ...this.wayIn(zone, home)];
      } else if (moved && !c.path.length) c.path = [home];
    }
    for (const id of Array.from(this.crew.keys())) if (!this.slots[id]) this.crew.delete(id);
  }

  /** Tempat berdiri tiap keadaan; jaraknya merapat bila orangnya banyak. */
  private homeOf(zone: Zone, slot: number, total: number): Point {
    const row = (x0: number, room: number, gap: number) => x0 + slot * Math.min(gap, room / Math.max(1, total));
    switch (zone) {
      case 'KITCHEN': return [row(64, 575, 84), 226];
      case 'CASHIER': return slot ? [880 + (slot - 1) * 40, 262] : [770, 226];
      case 'SERVICE': return [row(960, 600, 66), TOP + 4];
      case 'OFFICE': return this.desks()[slot];
      case 'BREAK': return [row(1272, 320, 68), 224];
      case 'NOT_YET': return [row(290, this.hall.cx - 380, 76), 866];
      case 'ABSENT': return [row(this.hall.cx + 250, W - this.hall.cx - 270, 76), 866];
      case 'AWAY': return [this.hall.cx, H + 90];
    }
  }

  private desks = () => officeDesks(this.outlet.crew.length, this.hall.cx);

  /** Dari tempat sekarang ke lorong depan kasir. */
  private wayOut(x: number, y: number): Point[] {
    const { cx } = this.hall;
    if (this.office) return y > OUT ? [[x, PAVEMENT], [cx, PAVEMENT]] : y <= 230 ? [[x, TOP], [cx, TOP]] : [[cx, y]];
    if (y > OUT) return [[x, PAVEMENT], [cx, PAVEMENT], [cx, TOP]];
    if (y <= 230) return x < 660 ? [[652, 226], [652, TOP]] : x < 900 ? [[700, 226], [700, TOP]] : [[x, TOP]];
    if (y <= TOP + 15) return [];
    return Math.abs(x - cx) > 20 ? [[x, this.aisle(y)], [cx, this.aisle(y)], [cx, TOP]] : [[cx, TOP]];
  }

  private wayIn(zone: Zone, home: Point): Point[] {
    const { cx } = this.hall;
    if (zone === 'OFFICE') return [[cx, home[1]], home];
    if (zone === 'KITCHEN') return [[652, TOP], [652, 226], home];
    if (zone === 'CASHIER' && home[1] === 226) return [[700, TOP], [700, 226], home];
    if (zone === 'BREAK') return [[home[0], TOP], home];
    if (this.office) return zone === 'AWAY' ? [home] : [[cx, PAVEMENT], [home[0], PAVEMENT], home];
    if (zone === 'NOT_YET' || zone === 'ABSENT') return [[cx, TOP], [cx, PAVEMENT], [home[0], PAVEMENT], home];
    return zone === 'AWAY' ? [[cx, TOP], home] : [home];
  }

  /** Lorong di bawah baris meja terdekat. */
  private aisle(y: number) {
    const rows = this.hall.spots.map((s) => s.y + 48 * this.hall.scale);
    return rows.length ? rows.reduce((best, r) => (Math.abs(r - y) < Math.abs(best - y) ? r : best)) : y;
  }

  // Tamu

  syncFloor(f: LiveFloor) {
    const key = JSON.stringify(f.tables);
    if (key !== this.hallKey) {
      // Susunan meja di MRIS berubah: ruang makan ditata ulang dari awal
      this.hallKey = key;
      this.hall = hallLayout(f.tables);
      this.backdrop = null;
      this.guests.clear();
      this.parties.clear();
      this.jobs = [];
      this.dirty.clear();
      this.seenPayments = null;
      this.later = [];
      if (this.outlet) this.syncCrew(this.outlet, this.serverNow);
    }
    const first = !this.seenPayments;
    const seen = this.seenPayments ?? new Set(f.payments.map((p) => p.id));
    let fresh = f.payments.filter((p) => !seen.has(p.id));
    fresh.forEach((p) => seen.add(p.id));
    this.seenPayments = seen;

    const open = new Set(f.orders.map((o) => o.id));
    for (const [id, party] of Array.from(this.parties)) {
      if (open.has(id)) continue;
      const pay = party.paid ? undefined : fresh.find((p) => p.table === (party.spot?.id ?? null));
      if (pay) fresh = fresh.filter((p) => p !== pay);
      this.leave(party, pay && this.receipt(pay.amount, party.spot));
      this.parties.delete(id);
    }
    for (const o of f.orders) {
      const spot = this.hall.spots.find((s) => s.id === o.table) ?? null;
      const now = this.parties.get(o.id);
      if (now && now.spot?.id === spot?.id) now.order = o;
      else {
        // Pindah meja dicatat kasir sesudahnya, jadi rombongan langsung duduk di meja baru
        now?.guests.forEach((g) => this.guests.delete(g));
        this.arrive(o, spot, first || !!now);
      }
    }
    for (const p of fresh) {
      const spot = this.hall.spots.find((s) => s.id === p.table) ?? null;
      const party = spot && Array.from(this.parties.values()).find((x) => x.spot === spot && !x.paid);
      const text = this.receipt(p.amount, spot);
      if (party) {
        party.paid = true;
        this.popup(text);
      } else if (spot && this.clock - (this.justLeft.get(spot.id) ?? -99) < 30) this.popup(text);
      else this.buyer(text);
    }
  }

  private receipt = (amount: number | null, spot: Spot | null) => `${amount === null ? 'Lunas' : `+ ${rupiah(amount)}`}  ${spot ? `Meja ${spot.label}` : 'Bawa pulang'}`;
  private popup = (text: string) => void this.popups.push({ text, age: 0 });

  private guest(x: number, y: number): Guest {
    const woman = Math.random() < 0.5;
    const g: Guest = { x, y, dir: 1, phase: between(0, 9), moving: false, path: [], end: null, skin: pick(SKIN), shirt: pick(SHIRTS), hijab: woman ? pick(VEILS) : null, seat: null, sitting: false };
    this.guests.add(g);
    return g;
  }

  private arrive(order: FloorOrder, spot: Spot | null, seated: boolean) {
    const { cx, scale } = this.hall;
    const party: Party = { order, spot, guests: [], paid: false };
    this.parties.set(order.id, party);
    if (!spot) {
      // Bawa pulang: satu orang menunggu di samping kasir
      const waiting = Array.from(this.parties.values()).filter((p) => !p.spot).length - 1;
      if (waiting > 6) return;
      const home: Point = [940 + waiting * 38, 246];
      const g = this.guest(seated ? home[0] : cx, seated ? home[1] : H + 30);
      if (!seated) g.path = [[cx, TOP], [home[0], TOP], home];
      party.guests.push(g);
      return;
    }
    const taken = new Set(Array.from(this.parties.values()).filter((p) => p.spot === spot).flatMap((p) => p.guests.map((g) => g.seat?.no)));
    const side = perSide(spot.seats);
    const free = Array.from({ length: Math.min(spot.seats, side * 2) }, (_, no) => no).filter((no) => !taken.has(no));
    free.slice(0, guestsOf(order.portions, spot.seats)).forEach((no, i) => {
      // Kursi diisi bergantian belakang dan depan, dari ujung yang berseberangan
      const back = no % 2 === 1;
      const col = back ? side - 1 - Math.floor(no / 2) : Math.floor(no / 2);
      const seat = { x: spot.x + (col - (side - 1) / 2) * SEAT_GAP, y: spot.y + (back ? 17 : -13) * scale, back, no };
      const g = this.guest(seated ? seat.x : cx + between(-16, 16), seated ? seat.y : H + 20 + i * 26);
      g.seat = seat;
      const sit = () => {
        g.sitting = true;
        g.dir = seat.x < spot.x ? 1 : -1;
      };
      if (seated) sit();
      else {
        const y = this.aisle(spot.y + 48 * scale);
        g.path = [[cx + between(-12, 12), y], [seat.x, y], [seat.x, seat.y]];
        g.end = sit;
      }
      party.guests.push(g);
    });
    if (!seated) this.later.push({ in: 8, run: () => this.jobs.push(spot) });
  }

  /** Rombongan pulang; yang membayar mampir dulu ke kasir. */
  private leave({ spot, guests }: Party, receipt?: string) {
    const { cx } = this.hall;
    if (spot) {
      this.justLeft.set(spot.id, this.clock);
      this.dirty.set(spot.id, this.clock + 10);
    }
    if (receipt && !guests.length) this.popup(receipt);
    guests.forEach((g, i) => {
      g.sitting = false;
      g.seat = null;
      const gone = () => void this.guests.delete(g);
      const exit: Point[] = [[cx + between(-14, 14), H + 60]];
      if (receipt && i === 0) {
        g.path = [...this.wayOut(g.x, g.y), [830, TOP + 2]];
        g.end = () => {
          this.popup(receipt);
          g.path = [[cx, TOP + 8], ...exit];
          g.end = gone;
        };
      } else {
        g.path = spot ? [...this.wayOut(g.x, g.y).slice(0, 2), ...exit] : [[g.x, TOP], [cx, TOP], ...exit];
        g.end = gone;
      }
    });
  }

  /** Pembeli yang pesanannya baru dicatat saat membayar: datang ke kasir, bayar, lalu pulang. */
  private buyer(receipt: string) {
    const { cx } = this.hall;
    const g = this.guest(cx, H + 30);
    g.path = [[cx, TOP + 4], [830, TOP + 2]];
    g.end = () => {
      this.popup(receipt);
      g.path = [[cx, TOP + 8], [cx + 12, H + 60]];
      g.end = () => void this.guests.delete(g);
    };
  }

  // Gerak

  /** Boleh dipanggil beberapa kali per bingkai; waktu yang sama tidak dihitung dua kali. */
  step(at: number) {
    if (at <= this.last) return;
    const gap = (at - this.last) / 1000;
    // Tab atau layar ini baru dibuka lagi: semua orang langsung sampai di tujuan
    const settle = this.still || (this.last > 0 && gap > 3);
    this.last = at;
    const dt = Math.min(0.08, gap);
    this.clock += settle ? gap : dt;
    const due = this.later.filter((l) => (l.in -= settle ? gap : dt) <= 0);
    this.later = this.later.filter((l) => l.in > 0);
    due.forEach((l) => l.run());
    this.popups = this.popups.filter((p, i) => i > 0 || (p.age += dt) < POPUP_SECS).slice(-5);
    for (const c of Array.from(this.crew.values())) {
      this.walk(c, dt, 112, settle);
      if (!this.still && c.zone === 'SERVICE' && !c.path.length && !c.end) this.serve(c, dt);
    }
    for (const g of Array.from(this.guests)) this.walk(g, dt, 86, settle);
  }

  private walk(w: Walker, dt: number, speed: number, settle: boolean) {
    if (!this.still) w.phase += dt;
    w.moving = w.path.length > 0;
    let left = speed * dt;
    // Tujuan berikutnya bisa ditambah saat sampai (kasir lalu pulang); saat melompat semuanya diselesaikan
    for (let guard = 0; w.path.length && guard < 40; guard++) {
      const [tx, ty] = w.path[0];
      const d = Math.hypot(tx - w.x, ty - w.y);
      if (Math.abs(tx - w.x) > 3) w.dir = tx > w.x ? 1 : -1;
      if (!settle && d > left) {
        w.x += ((tx - w.x) / d) * left;
        w.y += ((ty - w.y) / d) * left;
        return;
      }
      left = Math.max(0, left - d);
      w.x = tx;
      w.y = ty;
      w.path.shift();
      if (!w.path.length) {
        const end = w.end;
        w.end = null;
        end?.();
      }
    }
  }

  /** Pelayan mengambil makanan di dapur, mengantar ke meja yang terisi, lalu kembali. */
  private serve(c: Crew, dt: number) {
    if ((c.wait -= dt) > 0) return;
    c.wait = between(3, 8);
    const spot = this.jobs.shift() ?? pick(Array.from(this.parties.values()).flatMap((p) => (p.spot ? [p.spot] : [])));
    if (!spot) return;
    const { cx, scale } = this.hall;
    const y = this.aisle(spot.y + 48 * scale);
    const back = () => {
      c.tray = false;
      c.path = [[cx + 8, y], [cx + 8, TOP], c.home];
    };
    c.path = [[600, TOP]];
    c.end = () => {
      c.tray = true;
      c.path = [[cx - 8, TOP], [cx - 8, y], [spot.x - 30, y]];
      c.end = back;
    };
  }

  // Gambar

  draw(ctx: CanvasRenderingContext2D, fonts: { sans: string; judul: string }, full: boolean, zoom: number) {
    const c = ctx;
    const { width, height } = c.canvas;
    const k = width / W;
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (this.backdrop?.width !== width) this.backdrop = this.paintRoom(width, height, fonts);
    c.drawImage(this.backdrop, 0, 0);
    c.setTransform(k, 0, 0, k, 0, 0);
    c.textAlign = 'center';
    // Gambar di layar kecil mengecil, tulisannya tidak ikut sekecil itu
    const big = Math.min(1.35, Math.max(1, 0.88 / zoom));
    const sans = (px: number, weight = 600) => (c.font = `${weight} ${px * big}px ${fonts.sans}`);
    const crew = this.closed ? [] : Array.from(this.crew.values()).filter((x) => x.zone !== 'AWAY' || x.path.length);
    const behind = crew.filter((x) => x.y <= 230);

    for (const x of behind) this.person(c, x, 0.92);
    if (!this.office) this.counters(c, behind, fonts);

    if (full) {
      behind.forEach((x) => {
        if (x.path.length) return;
        const slot = this.slots[x.p.employeeId].slot;
        c.fillStyle = INK;
        sans(13);
        if (x.zone === 'BREAK') {
          // Nama berselang-seling supaya tidak bertabrakan saat sofanya penuh
          const y = 238 + (slot % 2) * 28;
          const used = breakMinutes(x.p, this.serverNow);
          const over = used - this.outlet.breakLimitMins;
          c.fillText(x.name, x.x, y);
          if (over > 0) {
            c.fillStyle = '#b3203f';
            c.beginPath();
            c.roundRect(x.x - 40, y + 3, 80, 17, 4);
            c.fill();
            c.fillStyle = '#fff';
          }
          sans(12, over > 0 ? 700 : 500);
          c.fillText(over > 0 ? `lewat ${duration(over)}` : `${used} mnt`, x.x, y + 16);
        } else c.fillText(x.name, x.zone === 'CASHIER' ? x.x - 24 : x.x, 273);
      });
    }

    const things: { y: number; draw: () => void }[] = this.hall.spots.map((s) => ({ y: s.y + 8, draw: () => this.table(c, s, full, sans) }));
    if (this.office) for (const [x, y] of this.desks()) things.push({ y: y + 1, draw: () => this.desk(c, x, y, crew.some((p) => p.zone === 'OFFICE' && !p.path.length && p.x === x && p.y === y)) });
    if (!this.closed) {
      for (const g of Array.from(this.guests)) things.push({ y: g.sitting ? g.seat!.y + (g.seat!.back ? 2 : -2) : g.y, draw: () => this.visitor(c, g) });
      for (const x of crew) {
        if (x.y <= 230) continue;
        things.push({
          y: x.y,
          draw: () => {
            this.person(c, x, this.office ? 0.95 : 0.74);
            if (!full) return;
            c.fillStyle = INK;
            sans(13);
            c.fillText(x.name, x.x, x.y + 14);
            if (x.p.status === 'LEAVE' && !x.path.length) {
              sans(12, 500);
              c.fillText(REASON(x.p, this.serverNow), x.x, x.y + 28);
            }
          },
        });
      }
    }
    things.sort((a, b) => a.y - b.y).forEach((t) => t.draw());

    if (full) {
      c.fillStyle = TITLE_INK;
      c.textAlign = 'left';
      c.font = `700 16px ${fonts.judul}`;
      // Jam masuk staf Kantor berbeda-beda, jadi hanya ditulis di rincian orangnya
      c.fillText(this.office ? 'Belum datang' : `Belum datang, masuk ${this.outlet.workStart.replace(':', '.')}`, 24, OUT + 58);
      c.fillText('Tidak hadir', this.hall.cx + 110, OUT + 58);
      c.textAlign = 'center';
    }
    const [note] = this.popups;
    if (note) {
      const px = full ? 17 : 30;
      c.globalAlpha = Math.min(1, (POPUP_SECS - note.age) * 1.5);
      sans(px, 700);
      const w = c.measureText(note.text).width + 22;
      const y = 112 - note.age * 7;
      c.fillStyle = '#1f6b46';
      c.beginPath();
      c.roundRect(830 - w / 2, y, w, px + 14, 7);
      c.fill();
      c.fillStyle = '#fff';
      c.fillText(note.text, 830, y + px + 3);
      c.globalAlpha = 1;
    }
    if (this.closed) {
      c.fillStyle = 'rgba(22,13,10,.8)';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#fff';
      c.font = `700 56px ${fonts.judul}`;
      c.fillText(this.office ? 'Kantor tutup' : `Tutup, buka ${this.outlet.open.replace(':', '.')}`, W / 2, H / 2);
    }
  }

  /** Meja dapur dan kasir, di depan kru yang bekerja di baliknya. */
  private counters(c: CanvasRenderingContext2D, behind: Crew[], fonts: { judul: string }) {
    c.fillStyle = '#eef1f0';
    c.fillRect(24, 206, 620, 14);
    c.fillStyle = '#7d8885';
    c.fillRect(24, 220, 620, 38);
    for (const x of behind) if (x.zone === 'KITCHEN' && !x.path.length) this.wok(c, x);
    c.fillStyle = '#8a4f25';
    c.fillRect(716, 206, 150, 12);
    c.fillStyle = '#6b3d1c';
    c.fillRect(722, 218, 138, 40);
    c.fillStyle = '#ffd566';
    c.font = `700 15px ${fonts.judul}`;
    c.fillText('KASIR', 791, 243);
    c.fillStyle = '#33302e';
    c.fillRect(826, 178, 32, 22);
    c.fillRect(839, 200, 6, 6);
  }

  /** Meja kerja Kantor dengan layar komputer; kursinya terlihat saat tidak ada orangnya. */
  private desk(c: CanvasRenderingContext2D, x: number, y: number, taken: boolean) {
    const box = (fill: string, left: number, top: number, w: number, h: number, radius: number) => {
      c.fillStyle = fill;
      c.beginPath();
      c.roundRect(x + left, y + top, w, h, radius);
      c.fill();
    };
    if (!taken) box('#4b5a66', -17, -74, 34, 44, 7);
    box('#8a4f25', -70, -34, 140, 32, 3);
    box('#b4713a', -76, -42, 152, 11, 4);
    box('#2b3138', 24, -74, 44, 28, 3);
    box('#2b3138', 43, -47, 6, 6, 0);
    box('#fff', -60, -46, 26, 5, 1);
  }

  private person(c: CanvasRenderingContext2D, x: Crew, scale: number) {
    const [shirt, dark, apron, veil] = UNIFORM[x.p.area];
    const away = x.zone === 'ABSENT';
    this.figure(c, x, {
      scale, shirt, dark, apron, skin: x.skin, hijab: x.p.gender === 'Perempuan' ? veil : null, hat: x.p.area === 'KITCHEN' ? 'cook' : x.p.area === 'OFFICE' ? null : 'cap',
      gray: away, pose: x.path.length ? (x.tray ? 'tray' : 'stand') : x.zone === 'KITCHEN' ? 'cook' : x.zone === 'BREAK' ? 'rest' : x.zone === 'OFFICE' || (x.zone === 'CASHIER' && x.y <= 230) ? 'desk' : 'stand',
    });
  }

  private visitor(c: CanvasRenderingContext2D, g: Guest) {
    const k = this.hall.scale;
    if (g.sitting && !g.seat!.back) {
      c.fillStyle = '#7a4a24';
      c.fillRect(g.x - 13, g.y - 34 * k, 26, 24 * k);
    }
    this.figure(c, g, { scale: (g.sitting ? 0.56 : 0.62) * k, shirt: g.shirt, dark: g.shirt, apron: null, skin: g.skin, hijab: g.hijab, hat: null, gray: false, pose: g.sitting ? 'seat' : 'stand', faceAway: g.sitting && g.seat!.back });
    if (g.sitting && g.seat!.back) {
      c.fillStyle = '#8f5a2e';
      c.beginPath();
      c.roundRect(g.x - 13, g.y - 31 * k, 26, 26 * k, 5);
      c.fill();
    }
  }

  /** Satu tokoh; titik (0,0) di antara kedua kakinya. */
  private figure(c: CanvasRenderingContext2D, w: Walker, f: {
    scale: number; shirt: string; dark: string; apron: string | null; skin: string; hijab: string | null; hat: 'cook' | 'cap' | null;
    gray: boolean; pose: 'stand' | 'tray' | 'cook' | 'rest' | 'desk' | 'seat'; faceAway?: boolean;
  }) {
    const rect = (fill: string, x: number, y: number, width: number, height: number) => {
      c.fillStyle = fill;
      c.fillRect(x, y, width, height);
    };
    const oval = (fill: string, x: number, y: number, rx: number, ry: number) => {
      c.fillStyle = fill;
      c.beginPath();
      c.ellipse(x, y, rx, ry, 0, 0, 7);
      c.fill();
    };
    const shape = (fill: string, d: string) => {
      c.fillStyle = fill;
      c.fill(path(d));
    };
    // Kru yang tidak hadir abu-abu; filter kanvas belum ada di Safari, jadi warnanya yang diganti
    const tone = (color: string) => (f.gray ? { [f.shirt]: '#a9a49f', [f.dark]: '#8b8681', [f.skin]: '#c4beb8', [f.apron ?? '']: '#77726d', [f.hijab ?? '']: '#bdb8b2' }[color] ?? '#8b8681' : color);
    const [shirt, dark, skin] = [tone(f.shirt), tone(f.dark), tone(f.skin)];
    c.save();
    c.translate(w.x, w.y);
    c.scale(f.scale * w.dir, f.scale);
    if (f.pose === 'stand' || f.pose === 'tray') {
      const swing = w.moving ? Math.sin(w.phase * 9) * 0.3 : 0;
      oval('rgba(0,0,0,.13)', 0, 0, 19, 5);
      for (const [x, angle] of [[-5, swing], [5, -swing]]) {
        c.save();
        c.translate(x, -34);
        c.rotate(angle);
        rect(f.gray ? '#6f6b67' : f.apron ? '#33302e' : '#3a4250', -4, 0, 8, 32);
        rect(f.gray ? '#5b5855' : '#1c1a19', -4, 30, 12, 5);
        c.restore();
      }
    } else if (f.pose === 'rest') {
      rect('#33302e', -9, -36, 24, 9);
      rect('#33302e', 8, -34, 8, 30);
      rect('#1c1a19', 8, -6, 13, 6);
    }
    c.translate(0, Math.sin(w.phase * 2.6) * 0.8);
    rect(dark, -17, -63, 8, 26);
    shape(shirt, 'M-13-62q0-7 7-7H6q7 0 7 7v32h-26z');
    if (f.apron) rect(tone(f.apron), -9, -54, 18, 24);
    if (f.hijab) {
      shape(tone(f.hijab), 'M-14-84q0-15 14-15t14 15q0 9-2 14 3 5 3 12-6 9-15 9t-15-9q0-7 3-12-2-5-2-14z');
      if (!f.faceAway) oval(skin, 4, -82, 9, 10.5);
    } else {
      rect(skin, -4, -75, 8, 9);
      oval(skin, 0, -83, 12, 13);
      shape(f.gray ? '#6f6b67' : HAIR, f.faceAway ? 'M-12-78q-1-19 12-19t12 19q-12 6-24 0z' : 'M-12-85q0-12 12-12t12 12q-4-6-12-6t-12 6z');
    }
    if (!f.faceAway) {
      oval('#22140c', 3, -83, 1.6, 1.6);
      oval('#22140c', 9, -83, 1.6, 1.6);
      c.strokeStyle = f.gray ? '#6f6b67' : '#7a3b22';
      c.lineWidth = 1.5;
      c.stroke(path('M3-77q3 3 6 0'));
    }
    if (f.hat === 'cook') shape(f.gray ? '#e4e0dc' : '#fff', 'M-11-92v-9q-7-3-3-10 4-5 9-3 5-6 11 0 7-2 8 5 0 6-4 8v9z');
    else if (f.hat) {
      shape(dark, 'M-12-88q0-11 12-11t12 11z');
      rect(dark, 6, -90, 13, 3.5);
    }
    const sip = Math.sin(w.phase * 1.7) > 0.4;
    c.save();
    c.translate(12, -60);
    c.rotate(f.pose === 'cook' ? -0.9 + Math.sin(w.phase * 9) * 0.28 : f.pose === 'tray' ? -1.2 : f.pose === 'desk' ? -0.9 + (sip ? 0.2 : 0) : (f.pose === 'seat' || f.pose === 'rest') && sip ? -2.1 : f.pose === 'rest' ? -0.9 : 0);
    rect(shirt, -4, -3, 8, 24);
    c.strokeStyle = dark;
    c.lineWidth = 0.8;
    c.strokeRect(-4, -3, 8, 24);
    oval(skin, 0, 23, 4, 4);
    if (f.pose === 'rest') rect('#fff', -4, 22, 9, 9);
    c.restore();
    if (f.pose === 'tray') {
      rect('#6b6660', 16, -54, 32, 4);
      oval('#d9482b', 27, -57, 7, 4);
      rect('#f2c14e', 37, -64, 7, 10);
    }
    c.restore();
  }

  private wok(c: CanvasRenderingContext2D, w: Crew) {
    const x = w.x + 18;
    c.fillStyle = '#5d6765';
    c.fillRect(x - 14, 226, 42, 24);
    c.fillStyle = '#f28a1c';
    for (const d of [-6, 4, 14]) c.fillRect(x + d, 199 - Math.abs(Math.sin(w.phase * 8 + d)) * 5, 5, 9);
    const toss = Math.max(0, Math.sin(w.phase * 3.5)) * 13;
    for (const [d, fill] of [[-3, '#d9482b'], [6, '#5e9c4b'], [14, '#f2c14e']] as const) {
      c.fillStyle = fill;
      c.beginPath();
      c.arc(x + d, 184 - toss, 3.6, 0, 7);
      c.fill();
    }
    c.save();
    c.translate(x, 0);
    c.fillStyle = '#2c2a29';
    c.fill(path('M-14 185h42q-3 14-21 14t-21-14z'));
    c.fillRect(26, 185, 16, 4);
    c.restore();
  }

  private table(c: CanvasRenderingContext2D, s: Spot, full: boolean, sans: (px: number, weight?: number) => void) {
    const k = this.hall.scale;
    const side = perSide(s.seats);
    const half = tableWidth(s.seats) / 2;
    const sitting = this.closed ? [] : Array.from(this.parties.values()).filter((p) => p.spot === s).flatMap((p) => p.guests.filter((g) => g.sitting).map((g) => g.seat!));
    const chair = (back: boolean, col: number) => !sitting.some((q) => q.back === back && Math.abs(q.x - (s.x + (col - (side - 1) / 2) * SEAT_GAP)) < 1);
    // Kursi ganjil: sisi depan kurang satu
    const seats = (back: boolean) => Array.from({ length: side }, (_, i) => i).filter((i) => !back || s.seats % 2 === 0 || i > 0 || s.seats >= side * 2);
    c.fillStyle = '#7a4a24';
    for (const i of seats(false)) if (chair(false, i)) c.fillRect(s.x + (i - (side - 1) / 2) * SEAT_GAP - 12, s.y - 33 * k, 24, 22 * k);
    c.fillStyle = '#6b3d1c';
    c.fillRect(s.x - 4, s.y, 8, 16 * k);
    for (const [fill, y] of [['#8a4f25', -12], ['#b4713a', -18]] as const) {
      c.fillStyle = fill;
      c.beginPath();
      c.roundRect(s.x - half, s.y + y * k, half * 2, 20 * k, 8);
      c.fill();
    }
    const dirty = !this.closed && (this.dirty.get(s.id) ?? 0) > this.clock;
    if (sitting.length || dirty) {
      for (let i = 0; i < side; i++) {
        const x = s.x + (i - (side - 1) / 2) * SEAT_GAP;
        c.fillStyle = '#fff';
        c.beginPath();
        c.ellipse(x, s.y - 9 * k, 11, 4.5 * k, 0, 0, 7);
        c.fill();
        if (dirty && !sitting.length) continue;
        c.fillStyle = '#c9552b';
        c.beginPath();
        c.ellipse(x, s.y - 11 * k, 6, 3 * k, 0, 0, 7);
        c.fill();
      }
      c.fillStyle = '#f2c14e';
      c.fillRect(s.x - 3, s.y - 19 * k, 6, 10 * k);
    }
    c.fillStyle = '#8f5a2e';
    for (const i of seats(true)) {
      if (!chair(true, i)) continue;
      c.beginPath();
      c.roundRect(s.x + (i - (side - 1) / 2) * SEAT_GAP - 13, s.y + 2 * k, 26, 24 * k, 5);
      c.fill();
    }
    if (!full) return;
    const taken = sitting.length > 0;
    sans(12, 700);
    const w = Math.max(24, c.measureText(s.label).width + 10);
    c.fillStyle = taken ? '#8c350a' : '#fff';
    c.beginPath();
    c.roundRect(s.x - half - 13, s.y - 17 * k, w, 17, 4);
    c.fill();
    c.fillStyle = taken ? '#fff' : TITLE_INK;
    c.fillText(s.label, s.x - half - 13 + w / 2, s.y - 17 * k + 13);
  }

  /** Ruangan dan perabot yang tidak bergerak, digambar sekali per ukuran layar. */
  private paintRoom(width: number, height: number, fonts: { sans: string; judul: string }) {
    const el = document.createElement('canvas');
    el.width = width;
    el.height = height;
    const c = el.getContext('2d')!;
    c.scale(width / W, width / W);
    const { cx } = this.hall;
    const r = (fill: string, x: number, y: number, w: number, h: number) => {
      c.fillStyle = fill;
      c.fillRect(x, y, w, h);
    };
    const round = (fill: string, x: number, y: number, w: number, h: number, radius: number) => {
      c.fillStyle = fill;
      c.beginPath();
      c.roundRect(x, y, w, h, radius);
      c.fill();
    };
    if (this.office) this.paintOffice(c, r, round, fonts);
    else this.paintDiningRoom(c, r, fonts);
    r('#fff', 1300, 30, 130, 78);
    r('#a9d3e6', 1306, 36, 56, 66);
    r('#a9d3e6', 1368, 36, 56, 66);
    c.fillStyle = '#2c4636';
    c.font = `600 15px ${fonts.sans}`;
    c.fillText('Ruang istirahat', 1520, 60);
    round('#3b6a57', 1250, 150, 340, 50, 14);
    round('#2f5a49', 1240, 188, 356, 30, 11);
    r('#cfc7bd', 0, OUT, W, H - OUT);
    r('#7a2d07', 0, OUT - 6, cx - 70, 12);
    r('#7a2d07', cx + 70, OUT - 6, W - cx - 70, 12);
    r('#ffd566', cx - 70, OUT - 4, 140, 8);
    c.fillStyle = TITLE_INK;
    c.font = `700 16px ${fonts.judul}`;
    c.fillText('PINTU', cx, OUT + 26);
    return el;
  }

  private paintDiningRoom(c: CanvasRenderingContext2D, r: Fill, fonts: { judul: string }) {
    const { cx } = this.hall;
    r('#dbe5e2', 0, 0, 660, 260);
    r('#f7d9a8', 660, 0, 560, 260);
    r('#cfdccb', 1220, 0, 380, 260);
    c.strokeStyle = '#c9d6d2';
    for (let x = 0; x < 660; x += 30) c.strokeRect(x, 0, 30, 170);
    for (let y = 0; y < 170; y += 22) c.strokeRect(0, y, 660, 22);
    r('#b9c4c1', 0, 170, 660, 90);
    r('#a9bca4', 1220, 170, 380, 90);
    r('#c98f54', 660, 170, 560, 90);
    r('#d39a5e', 0, 256, W, OUT - 256);
    c.strokeStyle = '#c48a4e';
    for (let y = 280; y < OUT; y += 26) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(W, y);
      c.stroke();
    }
    r('#e0ab72', cx - 36, 262, 72, OUT - 262);
    r('#7a2d07', 652, 0, 10, 200);
    r('#7a2d07', 1216, 0, 10, 256);
    r('#8f9b98', 20, 28, 610, 8);
    for (let i = 0; i < 9; i++) {
      c.fillStyle = '#4d5654';
      c.beginPath();
      c.arc(50 + i * 70, 54, 11, 0, 7);
      c.fill();
      c.fillRect(48 + i * 70, 34, 4, 14);
    }
    r('#66706d', 250, 0, 150, 58);
    r('#7d8885', 235, 58, 180, 14);
    r(TITLE_INK, 960, 22, 220, 104);
    c.textAlign = 'center';
    c.fillStyle = '#ffd566';
    c.font = `700 17px ${fonts.judul}`;
    c.fillText('MENU', 1070, 48);
    [120, 100, 130].forEach((w, i) => {
      r('#f6e1cf', 985, 62 + i * 18, w, 4);
      r('#f6e1cf', 1115, 62 + i * 18, 40, 4);
    });
    r('#c2530f', 684, 20, 256, 50);
    c.fillStyle = '#fff';
    c.font = `700 17px ${fonts.judul}`;
    c.fillText(this.outlet.name, 812, 51, 240);
  }

  private paintOffice(c: CanvasRenderingContext2D, r: Fill, round: (fill: string, x: number, y: number, w: number, h: number, radius: number) => void, fonts: { judul: string }) {
    const { cx } = this.hall;
    r('#e9e2d6', 0, 0, 1220, 260);
    r('#cfdccb', 1220, 0, 380, 260);
    r('#a9bca4', 1220, 170, 380, 90);
    r('#c9bda9', 0, 238, 1220, 22);
    r('#9fb0b8', 0, 256, W, OUT - 256);
    c.strokeStyle = '#92a4ad';
    for (let x = 0; x <= W; x += 80) c.strokeRect(x, 256, 80, OUT - 256);
    r('#b9c7cd', cx - 36, 262, 72, OUT - 262);
    r('#7a2d07', 1216, 0, 10, 256);
    // Lemari arsip, papan tulis, jendela
    for (const x of [40, 116]) {
      r('#6f7d86', x, 96, 70, 150);
      for (let i = 0; i < 3; i++) {
        r('#8796a0', x + 5, 102 + i * 48, 60, 42);
        r('#3f4a52', x + 27, 120 + i * 48, 16, 5);
      }
    }
    r('#7d8885', 252, 46, 288, 150);
    r('#fff', 260, 54, 272, 134);
    [150, 210, 96, 176].forEach((w, i) => r(i % 2 ? '#c2530f' : '#3f6fa0', 280, 76 + i * 26, w, 5));
    for (const x of [960, 1080]) {
      r('#fff', x, 40, 104, 130);
      r('#a9d3e6', x + 6, 46, 92, 118);
      r('#fff', x + 49, 46, 6, 118);
    }
    round('#c2530f', 590, 60, 320, 62, 4);
    c.textAlign = 'center';
    c.fillStyle = '#fff';
    c.font = `700 22px ${fonts.judul}`;
    c.fillText(this.outlet.name, 750, 99, 300);
    round('#5e3b20', 725, 214, 50, 40, 5);
    for (const [x, y] of [[750, 176], [732, 192], [768, 192]]) {
      c.fillStyle = '#4c7a4a';
      c.beginPath();
      c.ellipse(x, y, 17, 25, 0, 0, 7);
      c.fill();
    }
  }

  /** Kru atau meja di titik yang diklik (koordinat gambar). */
  hit(x: number, y: number): { crew: string } | { table: string } | null {
    if (this.closed) return null;
    const near = Array.from(this.crew.values())
      .filter((c) => c.zone !== 'AWAY')
      .map((c) => ({ c, d: Math.hypot(c.x - x, c.y - 35 - y) }))
      .sort((a, b) => a.d - b.d)[0];
    if (near && near.d < 38) return { crew: near.c.p.employeeId };
    const table = this.hall.spots.find((s) => Math.abs(s.x - x) < tableWidth(s.seats) / 2 + 14 && Math.abs(s.y - 8 - y) < 48 * this.hall.scale);
    return table ? { table: table.id } : null;
  }
}
