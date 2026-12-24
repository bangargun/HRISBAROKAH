import { Libre_Franklin } from 'next/font/google';

const franklin = Libre_Franklin({ subsets: ['latin'], display: 'swap', variable: '--font-franklin' });

/** Kelas pembungkus layar tablet dan formulir kru: warna biru dan huruf lamanya (lihat globals.css). */
export const TABLET_THEME = `tema-tablet ${franklin.variable}`;
