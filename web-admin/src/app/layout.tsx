import type { Metadata } from 'next';
import { Bricolage_Grotesque, Figtree } from 'next/font/google';
import './globals.css';
import AuthGuard from '@/components/AuthGuard';

// preload mati: tablet absen memakai huruf lain dan tidak perlu mengunduh dua huruf ini
const figtree = Figtree({ subsets: ['latin'], display: 'swap', preload: false, variable: '--font-figtree' });
const bricolage = Bricolage_Grotesque({ subsets: ['latin'], display: 'swap', preload: false, variable: '--font-bricolage' });

export const metadata: Metadata = {
  title: 'HRIS Barokah Grup',
  description: 'Sistem SDM dan operasional outlet Barokah Grup',
  manifest: '/admin.webmanifest',
  icons: { icon: '/icons/absen-192.png', apple: '/icons/absen-192.png' },
  appleWebApp: { capable: true, title: 'HRIS' },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className={`${figtree.variable} ${bricolage.variable}`}>
      <body className="min-h-screen">
        <AuthGuard>{children}</AuthGuard>
      </body>
    </html>
  );
}
