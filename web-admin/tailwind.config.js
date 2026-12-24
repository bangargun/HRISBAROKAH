/** @type {import('tailwindcss').Config} */
const defaultTheme = require('tailwindcss/defaultTheme');

const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const shades = (name, steps) => Object.fromEntries(steps.map((n) => [n, v(`${name}-${n}`)]));
const ink = { DEFAULT: v('ink-900'), ...shades('ink', [600, 700, 800, 900]) };

module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/lib/tabletTheme.ts',
  ],
  theme: {
    extend: {
      // Warna, huruf dan sudut diambil dari variabel di globals.css: oranye untuk web admin,
      // biru untuk tablet absen dan formulir kru (kelas .tema-tablet).
      fontFamily: {
        sans: ['var(--font-sans)', ...defaultTheme.fontFamily.sans],
        judul: ['var(--font-judul)', ...defaultTheme.fontFamily.sans],
      },
      // Teks terkecil 13px, bukan 12px, supaya terbaca tanpa mendekat ke layar
      fontSize: { xs: ['0.8125rem', '1.125rem'] },
      colors: {
        // Bidang gelap: DEFAULT pita kepala halaman, 800 tombol dan bidang lebih tua, 700-600 hover dan garis
        ink,
        // Aksen: 400 isian dengan teks ink di atasnya, 500 garis dan fokus, 600-700 tautan
        brand: shades('brand', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]),
        canvas: v('canvas'),
        slate: {
          // Sedikit lebih gelap dari bawaan (#64748b) agar teks sekunder tetap >= 4,5:1
          // juga di atas slate-100/200, bukan hanya di atas putih
          500: '#5a6779',
          850: '#172033',
        },
      },
      // Bidang warna penuh diredam di sini, sekali untuk semua modul, supaya tidak melelahkan mata.
      backgroundColor: {
        white: v('permukaan'),
        slate: shades('latar', [50, 100, 200, 300]),
        red: { 700: '#a8443d' },
        rose: { 600: '#b64a60', 700: '#a63d52' },
        orange: { 300: '#efb583', 700: '#b0572a' },
        amber: { 400: '#e3b055', 500: '#dca03f' },
        yellow: { 300: '#efd36f' },
        emerald: { 600: '#3b7a5f', 700: '#3b7a5f', 800: '#2f6650' },
        cyan: { 300: '#9bd9df' },
        sky: { 300: '#abd3e8' },
        blue: { 800: '#2f5c8a' },
        violet: { 800: '#5f5488' },
      },
      borderColor: {
        slate: shades('garis', [100, 200, 300, 400]),
      },
      textColor: {
        // Tulisan gelap di atas aksen dan bidang terang; di admin beda dari warna pita
        ink: { ...ink, DEFAULT: v('teks-ink'), 900: v('teks-ink'), 800: v('teks-ink') },
        // 300-400 hanya untuk teks di atas ink; di latar terang pakai 500 ke atas
        slate: shades('teks', [300, 400, 500, 600, 700, 800, 900]),
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgb(15 23 42 / 0.05)',
      },
    },
  },
  plugins: [],
};
