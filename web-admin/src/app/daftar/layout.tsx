import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Formulir Data Karyawan · Barokah Grup',
  description: 'Isi data diri, kontak darurat, data kerja dan rekening gaji untuk HR Barokah Grup',
  // Link formulir dibagikan lewat grup; jangan sampai terindeks mesin pencari
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: '#15181e', width: 'device-width', initialScale: 1 };

export default function DaftarLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-slate-50 text-slate-900">{children}</div>;
}
