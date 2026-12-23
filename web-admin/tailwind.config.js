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
        // Hitam logo Barokah: kepala halaman, tombol gelap, teks utama
        ink: {
          DEFAULT: '#15181e',
          900: '#15181e',
          800: '#1d222b',
          700: '#2b313c',
          600: '#3a414e',
        },
        // Oranye tua, satu-satunya aksen: sidebar, tombol utama, tab aktif, cincin fokus.
        // 400 untuk isian dengan teks ink di atasnya, 500 untuk garis/fokus (>= 3:1 di kanvas dan ink),
        // 600 untuk sidebar dengan teks putih (5,6:1), 700 untuk tautan.
        brand: {
          50: '#fdf3ec',
          100: '#ffe3d2',
          200: '#f6c3a3',
          300: '#ee9a66',
          400: '#e67a3c',
          500: '#c2520f',
          600: '#b5440b',
          700: '#963708',
          800: '#742b08',
          900: '#551f06',
        },
        // Latar seluruh halaman: hijau sage lembut, bukan putih; netral terhadap empat warna merek
        canvas: '#e9efe7',
        slate: {
          // Sedikit lebih gelap dari bawaan (#64748b) agar teks sekunder tetap >= 4,5:1
          // juga di atas slate-100/200, bukan hanya di atas putih
          500: '#5a6779',
          850: '#172033',
        },
      },
      // Permukaan di atas canvas (kartu, isian, dialog) dan garisnya ikut bernada sage, tidak ada putih polos
      backgroundColor: {
        white: '#f9fbf7',
        slate: { 50: '#f0f4ee', 100: '#dbe4d8', 200: '#c8d3c5', 300: '#b0bdac' },
      },
      borderColor: {
        slate: { 100: '#d9e1d6', 200: '#c6d1c3', 300: '#aebaab', 400: '#8b9888' },
      },
      textColor: {
        slate: { 500: '#434d42', 600: '#394238' },
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgb(15 23 42 / 0.05)',
      },
    },
  },
  plugins: [],
};
