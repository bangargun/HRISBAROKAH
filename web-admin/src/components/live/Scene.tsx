import React, { useEffect, useRef, useState } from 'react';
import { assignSlots, breakMinutes, duration, minutesSince, shortNames, zoneOf, type LiveCrew, type LiveOutlet, type Slots, type Zone } from '@/lib/live';
import { REQUEST_TYPE_LABEL, type RequestType } from '@/lib/requests';

const WALK_MS = 3200;
/** Jarak antar baris bila satu ruangan berisi lebih banyak kru daripada satu baris. */
const ROW = 185;
const OUT_ROW = 165;
const KITCHEN_X = [56, 132, 208, 284, 360];
const FLOOR_X = [478, 556, 634, 712, 850];
const BREAK_X = [985, 1080, 1175];
const PER_ROW: Record<Zone, number> = { KITCHEN: 5, CASHIER: 1, SERVICE: 4, BREAK: 3, NOT_YET: 5, ABSENT: 4, AWAY: 1 };
const DOOR = { x: 490 };

const SKIN = ['#e3ae84', '#c98f63', '#d9a074', '#b87d52'];
const HAIR = '#2b1c14';
const DARK = '#33190b';
const UNIFORM = {
  KITCHEN: ['#ffffff', '#d8d3cc'],
  SERVICE: ['#c2530f', '#9a3b0a'],
  CASHIER: ['#2f6f5b', '#24574a'],
} as const;

/** Kru perempuan digambar berhijab; warnanya menurut bagian supaya beda dari seragamnya. */
const HIJAB = { KITCHEN: '#3f6fa0', SERVICE: '#f6e7d2', CASHIER: '#e9b949' } as const;

/** Warna kulit gambar dipilih dari id: tetap sama tiap kali dibuka, bukan data kru. */
const tone = (id: string) => SKIN[id.charCodeAt(0) % SKIN.length];

/** Gambar satu kru. Titik (0,0) di antara kedua kakinya. */
function Figure({ p: { employeeId, area, gender } }: { p: LiveCrew }) {
  const skin = tone(employeeId);
  const hijab = gender === 'Perempuan';
  const [shirt, dark] = UNIFORM[area];
  const cook = area === 'KITCHEN';
  return (
    <g className="live-face">
      <g className="live-legs">
        <g className="live-leg"><rect x="-9" y="-36" width="8" height="34" rx="3" fill="#33302e" /><rect x="-10" y="-5" width="12" height="6" rx="3" fill="#1c1a19" /></g>
        <g className="live-leg live-leg-r"><rect x="1" y="-36" width="8" height="34" rx="3" fill="#3d3937" /><rect y="-5" width="12" height="6" rx="3" fill="#1c1a19" /></g>
      </g>
      <g className="live-seat">
        <rect x="-9" y="-36" width="24" height="9" rx="4" fill="#33302e" /><rect x="8" y="-34" width="8" height="30" rx="3" fill="#33302e" /><rect x="8" y="-6" width="13" height="6" rx="3" fill="#1c1a19" />
      </g>
      <g className="live-body">
        <rect x="-17" y="-65" width="8" height="29" rx="4" fill={dark} /><circle cx="-13" cy="-36" r="4" fill={skin} />
        <path d="M-13-62q0-7 7-7H6q7 0 7 7v32h-26z" fill={shirt} />
        {cook ? <path d="M-9-54H9v24H-9z" fill="#5f5488" /> : <path d="M-8-50H8v20H-8z" fill={DARK} opacity=".85" />}
        {hijab ? (
          <><path d="M-14-84q0-15 14-15t14 15q0 9-2 14 3 5 3 12-6 9-15 9t-15-9q0-7 3-12-2-5-2-14z" fill={HIJAB[area]} /><path d="M-9-66q9 8 20 1" stroke="#000" strokeOpacity=".22" strokeWidth="1.5" fill="none" /><ellipse cx="4" cy="-82" rx="9" ry="10.5" fill={skin} /></>
        ) : (
          <><rect x="-4" y="-75" width="8" height="9" fill={skin} /><ellipse cy="-83" rx="12" ry="13" fill={skin} /><path d="M-12-85q0-12 12-12t12 12q-4-6-12-6t-12 6z" fill={HAIR} /></>
        )}
        <circle cx="3" cy="-83" r="1.5" fill="#22140c" /><circle cx="9" cy="-83" r="1.5" fill="#22140c" />
        <path d="M3-77q3 3 6 0" stroke="#7a3b22" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        {cook ? (
          <path d="M-11-92v-9q-7-3-3-10 4-5 9-3 5-6 11 0 7-2 8 5 0 6-4 8v9z" fill="#fff" stroke="#d8d3cc" />
        ) : (
          <><path d="M-12-88q0-11 12-11t12 11z" fill={dark} /><rect x="6" y="-90" width="13" height="3.5" rx="2" fill={dark} /></>
        )}
        <g className="live-arm">
          <rect x="9" y="-64" width="8" height="25" rx="4" fill={shirt} stroke={dark} strokeWidth=".8" /><circle cx="13" cy="-38" r="4" fill={skin} />
          <g className="live-tray"><rect x="3" y="-45" width="30" height="3.5" rx="2" fill="#6b6660" /><ellipse cx="12" cy="-48" rx="6" ry="4" fill="#d9482b" /><rect x="21" y="-55" width="7" height="10" rx="2" fill="#f2c14e" /></g>
        </g>
        <rect className="live-cup" x="14" y="-58" width="9" height="9" rx="2" fill="#fff" stroke="#b9aa9c" />
      </g>
    </g>
  );
}

/** Wajan di depan juru masak; nyala dan masakannya bergerak sendiri. */
const Wok = ({ delay }: { delay: number }) => (
  <g className="live-wok" transform="translate(4 -30)" style={{ ['--delay' as string]: `-${delay}s` }}>
    {[8, 16, 24].map((x) => <path key={x} className="live-flame" d={`M${x} 0q-6-6 0-13 6 7 0 13`} fill="#f28a1c" />)}
    <path d="M-4-20h44q-3 13-22 13t-22-13zM40-18h15" fill="#2c2a29" stroke="#2c2a29" strokeWidth="3" />
    <g className="live-toss"><circle cx="12" cy="-23" r="3.4" fill="#d9482b" /><circle cx="21" cy="-24" r="3.4" fill="#5e9c4b" /><circle cx="28" cy="-22" r="3" fill="#f2c14e" /></g>
    <path className="live-steam" d="M14-34q-6-8 0-16 6-7 0-15" stroke="#fff" strokeWidth="3" fill="none" />
  </g>
);

function spot(zone: Zone, slot: number, floor: number): [number, number] {
  const per = PER_ROW[zone];
  const row = Math.floor(slot / per);
  const col = slot % per;
  switch (zone) {
    case 'KITCHEN': return [KITCHEN_X[col], 326 + row * ROW];
    case 'CASHIER': return [slot ? 868 : 806, slot ? 372 + (slot - 1) * ROW : 298];
    case 'SERVICE': return [FLOOR_X[col], (col % 2 ? 350 : 366) + row * ROW];
    case 'BREAK': return [BREAK_X[col], 298 + row * ROW];
    case 'NOT_YET': return [75 + col * 112, floor + 176 + row * OUT_ROW];
    case 'ABSENT': return [745 + col * 135, floor + 176 + row * OUT_ROW];
    case 'AWAY': return [DOOR.x, floor + 60];
  }
}

const REASON = (p: LiveCrew, o: LiveOutlet, now: number) =>
  p.status === 'LEAVE' ? REQUEST_TYPE_LABEL[p.leaveType as RequestType] : now >= Date.parse(o.endAt) ? 'tidak datang' : `telat ${duration(minutesSince(o.startAt, now))}`;

/** Keadaan kru dalam satu kalimat, dipakai di gambar (pembaca layar), daftar, dan rincian. */
export function describe(p: LiveCrew, o: LiveOutlet, now: number): string {
  switch (p.status) {
    case 'WORKING': return now > Date.parse(o.endAt) ? `Masih bekerja, jam pulang ${o.workEnd.replace(':', '.')}` : 'Sedang bekerja';
    case 'BREAK': {
      const used = breakMinutes(p, now);
      return used > o.breakLimitMins ? `Istirahat lewat ${duration(used - o.breakLimitMins)}` : `Istirahat ${used} dari ${o.breakLimitMins} mnt`;
    }
    case 'NOT_YET': return `Belum datang, masuk ${o.workStart.replace(':', '.')}`;
    case 'ABSENT': return `Tidak hadir, ${REASON(p, o, now)}`;
    case 'LEAVE': return REASON(p, o, now);
    case 'DONE': return 'Sudah pulang';
    case 'OFF': return p.leaveType === 'OFF' ? 'Off' : 'Tidak dijadwalkan';
  }
}

function Person({ p, o, now, name, x, y, slot, onOpen }: { p: LiveCrew; o: LiveOutlet; now: number; name: string; x: number; y: number; slot: number; onOpen: () => void }) {
  const zone = zoneOf(p);
  const [walking, setWalking] = useState(false);
  const at = useRef(`${x},${y}`);
  useEffect(() => {
    if (at.current === `${x},${y}`) return;
    at.current = `${x},${y}`;
    setWalking(true);
    const t = setTimeout(() => setWalking(false), WALK_MS);
    return () => clearTimeout(t);
  }, [x, y]);
  const pose = walking ? 'live-go' : zone === 'KITCHEN' ? 'live-cook' : zone === 'CASHIER' && slot === 0 ? 'live-desk' : zone === 'SERVICE' || zone === 'CASHIER' ? 'live-pace' : zone === 'BREAK' ? 'live-sit' : '';
  const away = zone === 'AWAY';
  const used = zone === 'BREAK' ? breakMinutes(p, now) : 0;
  const over = used - o.breakLimitMins;
  // Nama juru masak dan kasir ditulis di bidang depan mejanya
  const nameY = walking ? 17 : zone === 'KITCHEN' ? 52 : zone === 'CASHIER' && slot === 0 ? 52 : 17;
  const sub = zone === 'BREAK' ? `${used} dari ${o.breakLimitMins} mnt` : zone === 'NOT_YET' ? `masuk ${o.workStart.replace(':', '.')}` : zone === 'ABSENT' ? REASON(p, o, now) : '';
  return (
    <g
      className={`live-p ${pose}`}
      style={{ transform: `translate(${x}px, ${y}px)`, opacity: away && !walking ? 0 : 1, visibility: away && !walking ? 'hidden' : 'visible', ['--pace' as string]: `${8 + (slot % 4)}s`, ['--far' as string]: zone === 'CASHIER' ? '14px' : '34px' }}
      role="button"
      tabIndex={away ? -1 : 0}
      aria-label={`${p.fullName}, ${p.position}. ${describe(p, o, now)}`}
      onClick={onOpen}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen())}
    >
      <title>{p.fullName}</title>
      <rect x="-40" y="-116" width="80" height="152" rx="10" className="live-focus" />
      <g className="live-move">
        <ellipse className="live-shadow" rx="19" ry="5" opacity=".16" />
        <g opacity={zone === 'ABSENT' ? 0.55 : 1} style={zone === 'ABSENT' ? { filter: 'grayscale(1)' } : undefined}><Figure p={p} /></g>
        {zone === 'KITCHEN' && !walking && <Wok delay={slot * 0.4} />}
        <text y={nameY} className="live-name">{name}</text>
        {sub && !walking && <text y="31" className="live-sub">{sub}</text>}
        {zone === 'BREAK' && !walking && (
          <>
            <rect x="-34" y="38" width="68" height="7" rx="3" fill="#fff" />
            <rect x="-34" y="38" width={Math.min(1, used / Math.max(1, o.breakLimitMins)) * 68} height="7" rx="3" fill={over > 0 ? '#b3203f' : '#2f6f5b'} />
            {over > 0 && (
              <g><rect x="-46" y="-134" width="92" height="20" rx="6" fill="#b3203f" /><text y="-120" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700">Lewat {duration(over)}</text></g>
            )}
          </>
        )}
      </g>
    </g>
  );
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Ruangan dan perabotnya; bertambah ke bawah satu baris kompor, meja, atau sofa bila krunya banyak. */
const Room = React.memo(function Room({ kitchen, service, rest, floor, height }: { kitchen: number; service: number; rest: number; floor: number; height: number }) {
  return (
    <g aria-hidden>
      <rect width="440" height={floor} fill="#dbe5e2" /><rect x="440" width="470" height={floor} fill="#f7d9a8" /><rect x="910" width="346" height={floor} fill="#cfdccb" />
      <path d={range(10).map((i) => `M0 ${40 + i * 22}H440`).join('') + range(13).map((i) => `M${(i + 1) * 34} 40V262`).join('')} stroke="#c9d6d2" />
      <rect y="262" width="440" height={floor - 262} fill="#b9c4c1" /><rect x="440" y="262" width="470" height={floor - 262} fill="#d39a5e" /><rect x="910" y="262" width="346" height={floor - 262} fill="#a9bca4" />
      <path d={range(Math.floor((floor - 270) / 28)).map((i) => `M440 ${290 + i * 28}H910`).join('')} stroke="#bf8549" />
      <rect width="1256" height="38" fill="#8c350a" />
      {([['Dapur', 18], ['Ruang makan', 458], ['Istirahat', 928]] as const).map(([t, x]) => <text key={t} x={x} y="25" className="live-zone">{t}</text>)}
      <rect x="434" y="38" width="10" height="224" fill="#7a2d07" /><rect x="904" y="38" width="10" height={floor - 38} fill="#7a2d07" />
      <rect x="18" y="62" width="400" height="9" fill="#8f9b98" />
      {[40, 120, 330].map((x) => <g key={x}><path d={`M${x} 71v12`} stroke="#66706d" strokeWidth="3" /><circle cx={x} cy="93" r="12" fill="#4d5654" /></g>)}
      {[80, 290, 370].map((x) => <path key={x} d={`M${x} 71v14m-11 0h22l-3 17h-16z`} stroke="#66706d" fill="#66706d" />)}
      <rect x="170" y="48" width="92" height="60" rx="4" fill="#66706d" /><path d="M160 108h112l-14 16h-84z" fill="#7d8885" />
      <rect x="500" y="72" width="104" height="70" rx="4" fill="#fff3dc" stroke="#7a2d07" strokeWidth="5" /><path d="M514 122l26-28 18 16 14-12 20 24z" fill="#3b7a5f" /><circle cx="582" cy="90" r="7" fill="#f2c14e" />
      <rect x="760" y="66" width="120" height="82" rx="4" fill="#4a1d04" /><text x="820" y="90" textAnchor="middle" fill="#ffd566" fontSize="14" fontWeight="700">MENU</text>
      <path d={[102, 114, 126, 138].map((y) => `M776 ${y}h52m16 0h20`).join('')} stroke="#f6e1cf" strokeWidth="3" />
      {[560, 690].map((x) => <g key={x}><path d={`M${x} 38v18`} stroke="#4a1d04" strokeWidth="2" /><path d={`M${x - 17} 68q17-25 34 0z`} fill="#c2530f" /><ellipse cx={x} cy="69" rx="8" ry="4" fill="#ffe9a8" /></g>)}
      <rect x="950" y="70" width="92" height="66" rx="4" fill="#a9d3e6" stroke="#fff" strokeWidth="6" /><path d="M996 70v66M950 103h92" stroke="#fff" strokeWidth="4" />
      <path d="M1206 262q-24-20-16-52 16 14 16 52 2-44 22-54 6 34-22 54" fill="#3b7a5f" transform="translate(14 -24)" />
      {range(kitchen).map((r) => (
        <g key={r} transform={`translate(0 ${r * ROW})`}>
          <rect x="24" y="312" width="404" height="46" rx="3" fill="#7d8885" /><rect x="24" y="296" width="404" height="16" rx="3" fill="#eef1f0" />
          {KITCHEN_X.map((x) => <g key={x}><rect x={x + 2} y="318" width="48" height="26" rx="3" fill="#5d6765" /><circle cx={x + 15} cy="325" r="3" fill="#ffd566" /><circle cx={x + 29} cy="325" r="3" fill="#ffd566" /></g>)}
        </g>
      ))}
      {range(service).flatMap((r) => [540, 660].map((x) => (
        <g key={`${r}${x}`} transform={`translate(${x} ${278 + r * ROW})`}>
          <rect x="-3" width="6" height="34" fill="#6b3d1c" /><ellipse cy="2" rx="40" ry="10" fill="#8a4f25" /><ellipse cy="-3" rx="40" ry="10" fill="#a9652f" /><ellipse cx="-13" cy="-6" rx="10" ry="3.4" fill="#fff" /><ellipse cx="-13" cy="-8" rx="6" ry="2.6" fill="#d9482b" /><rect x="10" y="-16" width="7" height="11" rx="2" fill="#f2c14e" />
        </g>
      )))}
      <g><rect x="776" y="280" width="110" height="52" rx="3" fill="#6b3d1c" /><rect x="770" y="268" width="122" height="12" rx="3" fill="#8a4f25" /><rect x="846" y="240" width="34" height="24" rx="3" fill="#33302e" /><rect x="860" y="264" width="6" height="6" fill="#33302e" /><text x="831" y="311" textAnchor="middle" fill="#ffd566" fontSize="14" fontWeight="700">KASIR</text></g>
      {range(rest).map((r) => (
        <g key={r} transform={`translate(0 ${r * ROW})`}>
          <rect x="936" y="226" width="300" height="44" rx="12" fill="#3b6a57" /><rect x="928" y="262" width="316" height="28" rx="10" fill="#2f5a49" /><rect x="940" y="288" width="10" height="12" fill={DARK} /><rect x="1222" y="288" width="10" height="12" fill={DARK} />
        </g>
      ))}
      <rect y={floor} width="1256" height={height - floor} fill="#cfc7bd" /><rect y={floor} width="1256" height="7" fill="#7a2d07" />
      <rect x={DOOR.x - 38} y={floor + 7} width="76" height="18" rx="2" fill="#ffd566" /><text x={DOOR.x} y={floor + 20} textAnchor="middle" fontSize="11" fontWeight="700" fill="#4a1d04">PINTU</text>
      <path d={`M660 ${floor + 20}V${height - 18}`} stroke="#a99f93" strokeDasharray="6 7" strokeWidth="2" />
      {([['Belum datang', 20, 138], ['Tidak hadir', 690, 124]] as const).map(([t, x, w]) => <g key={t}><rect x={x} y={floor + 18} width={w} height="28" rx="8" fill="#4a1d04" /><text x={x + 14} y={floor + 38} className="live-zone">{t}</text></g>)}
    </g>
  );
});

/** Suasana satu cabang: setiap tokoh adalah kru sungguhan dan berjalan bila keadaannya berubah. */
export default function Scene({ outlet, now, onOpen }: { outlet: LiveOutlet; now: number; onOpen: (p: LiveCrew) => void }) {
  const slots = useRef<Slots>({});
  slots.current = assignSlots(slots.current, outlet.crew);
  const names = shortNames(outlet.crew);
  const rowsOf = (...zones: Zone[]) => Math.max(1, ...Object.values(slots.current).filter((s) => zones.includes(s.zone)).map((s) => Math.floor(s.slot / PER_ROW[s.zone]) + (s.zone === 'CASHIER' && s.slot ? 0 : 1)));
  const rows = { kitchen: rowsOf('KITCHEN'), service: rowsOf('SERVICE', 'CASHIER'), rest: rowsOf('BREAK') };
  const floor = 400 + (Math.max(rows.kitchen, rows.service, rows.rest) - 1) * ROW;
  const height = floor + 224 + (rowsOf('NOT_YET', 'ABSENT') - 1) * OUT_ROW;
  return (
    <div className="overflow-x-auto rounded-xl bg-white" tabIndex={0} role="group" aria-label={`Suasana ${outlet.name}`}>
      <svg viewBox={`0 0 1256 ${height}`} className="live block w-full min-w-[1000px]">
        <Room {...rows} floor={floor} height={height} />
        {outlet.crew.map((p) => {
          const { zone, slot } = slots.current[p.employeeId];
          const [x, y] = spot(zone, slot, floor);
          return <Person key={p.employeeId} p={p} o={outlet} now={now} name={names[p.employeeId]} x={x} y={y} slot={slot} onOpen={() => onOpen(p)} />;
        })}
      </svg>
    </div>
  );
}

const MINI_ROW = 9;

/** Restoran kecil di kartu "Semua outlet": siapa bekerja dan siapa istirahat, tanpa nama. */
export function MiniScene({ crew }: { crew: LiveCrew[] }) {
  const working = crew.filter((p) => p.status === 'WORKING');
  const resting = crew.filter((p) => p.status === 'BREAK');
  // Juru masak di belakang, pelayan dan kasir di depan
  const lines = [working.filter((p) => p.area === 'KITCHEN'), working.filter((p) => p.area !== 'KITCHEN')];
  const draw = (list: LiveCrew[], x0: number, width: number, y: number, pose: (p: LiveCrew) => string) => {
    const shown = list.slice(0, MINI_ROW);
    const step = Math.min(56, width / Math.max(1, shown.length));
    return shown.map((p, i) => (
      <g key={p.employeeId} transform={`translate(${x0 + (width - step * shown.length) / 2 + step * (i + 0.5)} ${y}) scale(.62)`} className={pose(p)} style={{ ['--pace' as string]: `${6 + (i % 4)}s`, ['--far' as string]: '16px' }}>
        <g className="live-move"><ellipse className="live-shadow" rx="19" ry="5" opacity=".16" /><Figure p={p} /></g>
      </g>
    ));
  };
  return (
    <svg viewBox="0 0 400 168" className="live block w-full" aria-hidden>
      <rect width="272" height="168" fill="#f7d9a8" /><rect y="96" width="272" height="72" fill="#d39a5e" /><rect x="272" width="128" height="168" fill="#cfdccb" /><rect x="272" y="96" width="128" height="72" fill="#a9bca4" />
      <rect x="280" y="92" width="112" height="36" rx="9" fill="#2f5a49" />
      {draw(lines[0], 6, 256, 108, () => 'live-stir')}
      {draw(lines[1], 6, 256, 156, () => 'live-pace')}
      {draw(resting, 278, 112, 140, () => 'live-sit')}
    </svg>
  );
}
