/** @type {import('tailwindcss').Config} */
const defaultTheme = require('tailwindcss/defaultTheme');

module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        // Libre Franklin dimuat lewat next/font di layout.tsx (variabel --font-sans)
        sans: ['var(--font-sans)', ...defaultTheme.fontFamily.sans],
      },
      // Teks terkecil 13px, bukan 12px, supaya terbaca tanpa mendekat ke layar
      fontSize: { xs: ['0.8125rem', '1.125rem'] },
      colors: {
        // Biru tua, bukan hitam pekat: 800 sidebar, DEFAULT kepala halaman dan teks utama, 600-700 garis dan hover
        ink: {
          DEFAULT: '#1f3242',
          900: '#1f3242',
          800: '#2a4358',
          700: '#36526a',
          600: '#4a6780',
        },
        // Oranye, satu-satunya aksen: menu aktif, tombol utama, tab aktif, cincin fokus.
        // 400 untuk isian dengan teks ink di atasnya, 500 untuk garis/fokus (>= 3:1 di kanvas dan ink),
        // 600-700 untuk tautan.
        brand: {
          50: '#fbf3ec',
          100: '#f6e1cf',
          200: '#efc6a2',
          300: '#e8a772',
          400: '#e08a45',
          500: '#c0602a',
          600: '#a54e1c',
          700: '#8a4017',
          800: '#6c3212',
          900: '#4e250e',
        },
        // Latar seluruh halaman: abu kebiruan muda, bukan putih; netral terhadap empat warna merek
        canvas: '#eaeff3',
        slate: {
          // Sedikit lebih gelap dari bawaan (#64748b) agar teks sekunder tetap >= 4,5:1
          // juga di atas slate-100/200, bukan hanya di atas putih
          500: '#5a6779',
          850: '#172033',
        },
      },
      // Permukaan di atas canvas (kartu, isian, dialog) dan garisnya ikut kebiruan, tidak ada putih polos.
      // Bidang warna penuh diredam di sini, sekali untuk semua modul, supaya tidak melelahkan mata.
      backgroundColor: {
        white: '#fafcfd',
        slate: { 50: '#f1f5f8', 100: '#dbe3ea', 200: '#c8d3dc', 300: '#b0bdc8' },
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
        slate: { 100: '#d8e0e7', 200: '#cad4dc', 300: '#adbac6', 400: '#8897a5' },
      },
      textColor: {
        // 400 hanya untuk teks di atas ink; di latar terang pakai 500 ke atas
        slate: { 400: '#b4c1cd', 500: '#4a5662', 600: '#424d58' },
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgb(15 23 42 / 0.05)',
      },
    },
  },
  plugins: [],
};
