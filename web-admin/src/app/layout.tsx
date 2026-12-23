import type { Metadata } from 'next';
import { Libre_Franklin } from 'next/font/google';
import './globals.css';
import AuthGuard from '@/components/AuthGuard';

// Libre Franklin: huruf koran yang tegas, tetap jelas di 13-14px
const franklin = Libre_Franklin({ subsets: ['latin'], display: 'swap', variable: '--font-sans' });

export const metadata: Metadata = {
  title: 'HRIS Barokah Grup',
  description: 'Sistem SDM dan operasional outlet Barokah Grup',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className={franklin.variable}>
      <body className="min-h-screen">
        <AuthGuard>{children}</AuthGuard>
      </body>
    </html>
  );
}
