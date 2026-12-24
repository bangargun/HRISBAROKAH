'use client';

import React from 'react';

export const EMPTY_NEW_PASSWORD = { value: '', confirm: '' };
export type NewPassword = typeof EMPTY_NEW_PASSWORD;

/** Pesan galat, atau null bila password baru boleh dikirim. */
export function newPasswordError(p: NewPassword): string | null {
  if (p.value.length < 6) return 'Password baru minimal 6 karakter';
  if (p.value !== p.confirm) return 'Ulangi password baru: isinya tidak sama';
  return null;
}

/** Isian password baru saat masuk dengan password awal (login web dan mode pengawas). */
export default function NewPasswordFields({ value, onChange }: { value: NewPassword; onChange: (p: NewPassword) => void }) {
  return (
    <>
      <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
        Anda masuk dengan password awal. Buat password baru yang hanya Anda yang tahu.
      </p>
      <label className="block">
        <span className="field-label mb-1.5">Password baru</span>
        <input required autoFocus type="password" autoComplete="new-password" maxLength={72} value={value.value} onChange={(e) => onChange({ ...value, value: e.target.value })} className="input py-2.5" />
        <span className="mt-1 block text-xs text-slate-600">Minimal 6 karakter. Sebaiknya campur huruf dan angka.</span>
      </label>
      <label className="block">
        <span className="field-label mb-1.5">Ulangi password baru</span>
        <input required type="password" autoComplete="new-password" maxLength={72} value={value.confirm} onChange={(e) => onChange({ ...value, confirm: e.target.value })} className="input py-2.5" />
      </label>
    </>
  );
}
