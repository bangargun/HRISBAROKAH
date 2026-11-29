'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Camera, CheckCircle2, Loader2, RotateCcw } from 'lucide-react';
import { BACKEND_API, messageFrom } from '@/lib/auth';

interface Options {
  outlets: { id: string; name: string }[];
  positions: { id: string; title: string; department: string }[];
}

const RELIGIONS = ['Islam', 'Kristen', 'Katolik', 'Hindu', 'Buddha', 'Konghucu', 'Lainnya'];
const MARITAL = ['Belum menikah', 'Menikah', 'Cerai hidup', 'Cerai mati'];
const RELATIONS = ['Orang tua', 'Suami / Istri', 'Saudara kandung', 'Anak', 'Kerabat lain'];

const EMPTY = {
  fullName: '',
  nik: '',
  birthPlace: '',
  birthDate: '',
  gender: '',
  religion: '',
  maritalStatus: '',
  dependents: '0',
  phone: '',
  email: '',
  address: '',
  domicileAddress: '',
  emergencyName: '',
  emergencyRelation: '',
  emergencyPhone: '',
  outletId: '',
  positionId: '',
  joinDate: '',
  bankName: '',
  bankAccountNumber: '',
  bankAccountHolder: '',
};
type Fields = typeof EMPTY;

/** Gambar diperkecil (sisi terpanjang 960px) dan disimpan JPEG agar kiriman ringan di jaringan seluler. */
function toJpeg(source: CanvasImageSource, width: number, height: number) {
  const scale = Math.min(1, 960 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** Selfie dari kamera depan. Bila kamera tidak bisa dibuka langsung, tombol kamera bawaan HP dipakai. */
function SelfieCapture({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [state, setState] = useState<'idle' | 'starting' | 'live' | 'fallback'>('idle');

  const stop = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };
  useEffect(() => stop, []);

  async function start() {
    setState('starting');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 } }, audio: false });
      streamRef.current = s;
      setState('live');
      requestAnimationFrame(async () => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = s;
        await videoRef.current.play().catch(() => undefined);
      });
    } catch {
      setState('fallback');
    }
  }

  function shoot() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    onChange(toJpeg(v, v.videoWidth, v.videoHeight));
    stop();
    setState('idle');
  }

  function fromFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      onChange(toJpeg(img, img.naturalWidth, img.naturalHeight));
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
  }

  if (value) {
    return (
      <div className="flex items-end gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={value} alt="Foto wajah yang akan dikirim" className="h-40 w-32 rounded-md border border-slate-200 object-cover" />
        <button type="button" className="btn btn-secondary" onClick={() => onChange(null)}>
          <RotateCcw className="h-4 w-4" aria-hidden /> Ulangi foto
        </button>
      </div>
    );
  }
  if (state === 'live' || state === 'starting') {
    return (
      <div className="space-y-3">
        <div className="relative mx-auto aspect-[3/4] w-full max-w-xs overflow-hidden rounded-lg bg-black">
          <video ref={videoRef} playsInline muted className="h-full w-full -scale-x-100 object-cover" aria-label="Pratinjau kamera depan" />
          {state === 'starting' && <Loader2 className="absolute inset-0 m-auto h-6 w-6 animate-spin text-white" aria-label="Membuka kamera" />}
        </div>
        <div className="flex justify-center gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => { stop(); setState('idle'); }}>Batal</button>
          <button type="button" className="btn btn-primary" onClick={shoot} disabled={state !== 'live'}>
            <Camera className="h-4 w-4" aria-hidden /> Ambil foto
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-600">Wajah terlihat jelas, tanpa masker, kacamata hitam atau topi. Cari tempat yang terang.</p>
      {state === 'fallback' ? (
        <>
          <p className="alert-warning">Kamera tidak bisa dibuka di halaman ini. Pakai tombol di bawah untuk memotret dengan kamera HP.</p>
          <label className="btn btn-primary cursor-pointer">
            <Camera className="h-4 w-4" aria-hidden /> Buka kamera HP
            <input type="file" accept="image/*" capture="user" className="sr-only" onChange={fromFile} />
          </label>
        </>
      ) : (
        <button type="button" className="btn btn-primary" onClick={start}>
          <Camera className="h-4 w-4" aria-hidden /> Buka kamera depan
        </button>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card space-y-4 p-4 sm:p-5">
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

function RegistrationForm() {
  const code = useSearchParams().get('k') ?? '';
  const [options, setOptions] = useState<Options | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [f, setF] = useState<Fields>(EMPTY);
  const [sameAddress, setSameAddress] = useState(true);
  const [selfie, setSelfie] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!code) {
      setLoadError('Link tidak lengkap. Buka lagi link dari HR.');
      return;
    }
    fetch(`${BACKEND_API}/registration/form?k=${encodeURIComponent(code)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(messageFrom(data, 'Link tidak berlaku. Minta link terbaru ke HR.'));
        setOptions(data);
      })
      .catch((e) => setLoadError(e instanceof TypeError ? 'Server tidak bisa dihubungi. Periksa koneksi lalu muat ulang.' : (e as Error).message));
  }, [code]);

  const set = (key: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((prev) => ({ ...prev, [key]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!selfie) return setError('Ambil foto wajah dulu.');
    if (!consent) return setError('Centang persetujuan pemakaian data pribadi.');
    setBusy(true);
    try {
      const res = await fetch(`${BACKEND_API}/registration`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...f,
          code,
          email: f.email.trim() || null,
          dependents: Number(f.dependents),
          domicileAddress: sameAddress ? f.address : f.domicileAddress,
          selfie,
          consent,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(messageFrom(data, `Pengiriman gagal (kode ${res.status})`));
      setDone(true);
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(err instanceof TypeError ? 'Server tidak bisa dihubungi. Periksa koneksi lalu kirim lagi.' : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <header className="flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-barokah-group.jpg" alt="" className="h-11 w-11 rounded-md bg-ink object-contain" />
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Barokah Grup</p>
        <h1 className="text-lg font-semibold text-slate-900">Formulir Data Karyawan</h1>
      </div>
    </header>
  );

  if (done) {
    return (
      <main className="mx-auto max-w-xl space-y-6 px-4 py-8">
        {header}
        <div className="card space-y-3 p-6 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" aria-hidden />
          <h2 className="text-lg font-semibold">Terima kasih, data sudah dikirim</h2>
          <p className="text-sm text-slate-600">
            HR akan memeriksa data Anda. Untuk karyawan baru, HR akan memberikan username dan password aplikasi kru setelah data diterima.
          </p>
        </div>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="mx-auto max-w-xl space-y-6 px-4 py-8">
        {header}
        <p role="alert" className="alert-error">{loadError}</p>
      </main>
    );
  }
  if (!options) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-slate-500" aria-label="Memuat formulir" />
      </main>
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  return (
    <main className="mx-auto max-w-xl space-y-5 px-4 py-6 pb-16">
      {header}
      <p className="text-sm text-slate-600">
        Isi sesuai KTP dan buku tabungan. Data dikirim ke HR untuk diperiksa sebelum tersimpan. Karyawan yang sudah terdaftar juga boleh mengisi untuk memperbarui data.
      </p>

      <form onSubmit={submit} className="space-y-5">
        <Section title="Data pribadi">
          <Field label="Nama lengkap (sesuai KTP)">
            <input required maxLength={100} autoComplete="name" value={f.fullName} onChange={set('fullName')} className="input" />
          </Field>
          <Field label="NIK (16 digit di KTP)">
            <input required inputMode="numeric" pattern="[0-9 ]{16,19}" maxLength={19} value={f.nik} onChange={set('nik')} className="input" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tempat lahir">
              <input required maxLength={60} value={f.birthPlace} onChange={set('birthPlace')} className="input" />
            </Field>
            <Field label="Tanggal lahir">
              <input required type="date" min="1940-01-01" max={today} value={f.birthDate} onChange={set('birthDate')} className="input" />
            </Field>
          </div>
          <fieldset className="space-y-1">
            <legend className="field-label">Jenis kelamin</legend>
            <div className="flex gap-5 pt-1">
              {['Laki-laki', 'Perempuan'].map((g) => (
                <label key={g} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="gender" required value={g} checked={f.gender === g} onChange={set('gender')} className="h-4 w-4" /> {g}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Agama">
              <select required value={f.religion} onChange={set('religion')} className="input">
                <option value="">Pilih</option>
                {RELIGIONS.map((r) => <option key={r}>{r}</option>)}
              </select>
            </Field>
            <Field label="Status pernikahan">
              <select required value={f.maritalStatus} onChange={set('maritalStatus')} className="input">
                <option value="">Pilih</option>
                {MARITAL.map((m) => <option key={m}>{m}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Jumlah tanggungan" hint="Istri/suami dan anak yang dibiayai. Isi 0 bila tidak ada.">
            <input required type="number" min={0} max={20} inputMode="numeric" value={f.dependents} onChange={set('dependents')} className="input w-28" />
          </Field>
          <Field label="Nomor HP / WhatsApp">
            <input required type="tel" inputMode="tel" autoComplete="tel" placeholder="08xxxxxxxxxx" maxLength={20} value={f.phone} onChange={set('phone')} className="input" />
          </Field>
          <Field label="Email (boleh kosong)">
            <input type="email" autoComplete="email" maxLength={100} value={f.email} onChange={set('email')} className="input" />
          </Field>
        </Section>

        <Section title="Alamat">
          <Field label="Alamat sesuai KTP" hint="Jalan, nomor, RT/RW, kelurahan, kecamatan, kota">
            <textarea required minLength={10} maxLength={300} rows={3} value={f.address} onChange={set('address')} className="input" />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={sameAddress} onChange={(e) => setSameAddress(e.target.checked)} className="h-4 w-4" />
            Alamat tinggal sekarang sama dengan KTP
          </label>
          {!sameAddress && (
            <Field label="Alamat tinggal sekarang (domisili)">
              <textarea required minLength={10} maxLength={300} rows={3} value={f.domicileAddress} onChange={set('domicileAddress')} className="input" />
            </Field>
          )}
        </Section>

        <Section title="Kontak darurat">
          <p className="-mt-2 text-sm text-slate-600">Orang yang dihubungi bila terjadi sesuatu saat bekerja.</p>
          <Field label="Nama">
            <input required maxLength={100} value={f.emergencyName} onChange={set('emergencyName')} className="input" />
          </Field>
          <Field label="Hubungan">
            <input required maxLength={40} list="relations" value={f.emergencyRelation} onChange={set('emergencyRelation')} className="input" />
            <datalist id="relations">
              {RELATIONS.map((r) => <option key={r} value={r} />)}
            </datalist>
          </Field>
          <Field label="Nomor HP">
            <input required type="tel" inputMode="tel" placeholder="08xxxxxxxxxx" maxLength={20} value={f.emergencyPhone} onChange={set('emergencyPhone')} className="input" />
          </Field>
        </Section>

        <Section title="Data pekerjaan">
          <Field label="Cabang tempat bekerja">
            <select required value={f.outletId} onChange={set('outletId')} className="input">
              <option value="">Pilih cabang</option>
              {options.outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </Field>
          <Field label="Jabatan">
            <select required value={f.positionId} onChange={set('positionId')} className="input">
              <option value="">Pilih jabatan</option>
              {options.positions.map((p) => <option key={p.id} value={p.id}>{p.title} · {p.department}</option>)}
            </select>
          </Field>
          <Field label="Tanggal mulai bekerja">
            <input required type="date" min="2000-01-01" value={f.joinDate} onChange={set('joinDate')} className="input" />
          </Field>
        </Section>

        <Section title="Rekening gaji">
          <Field label="Nama bank" hint="Contoh: BRI, BCA, Mandiri, BNI, BSI">
            <input required maxLength={60} value={f.bankName} onChange={set('bankName')} className="input" />
          </Field>
          <Field label="Nomor rekening">
            <input required inputMode="numeric" pattern="[0-9 .\-]{5,40}" maxLength={40} value={f.bankAccountNumber} onChange={set('bankAccountNumber')} className="input" />
          </Field>
          <Field label="Nama pemilik rekening" hint="Sebaiknya atas nama sendiri">
            <input required maxLength={100} value={f.bankAccountHolder} onChange={set('bankAccountHolder')} className="input" />
          </Field>
        </Section>

        <Section title="Foto wajah">
          <SelfieCapture value={selfie} onChange={setSelfie} />
        </Section>

        <section className="space-y-4">
          <label className="flex items-start gap-3 text-sm text-slate-700">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Saya menyatakan data di atas benar dan menyetujui Barokah Grup menyimpan dan memakai data pribadi serta foto saya
              untuk keperluan kepegawaian dan penggajian, sesuai Undang-Undang Pelindungan Data Pribadi.
            </span>
          </label>
          {error && <p role="alert" className="alert-error">{error}</p>}
          <button type="submit" disabled={busy} className="btn btn-primary w-full">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Kirim ke HR
          </button>
        </section>
      </form>
    </main>
  );
}

/** Formulir data karyawan lewat link publik (`/daftar?k=<kode>`), tanpa login. */
export default function DaftarPage() {
  return (
    <Suspense fallback={null}>
      <RegistrationForm />
    </Suspense>
  );
}
