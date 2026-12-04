module.exports = {
  content: ['./app/**/*.{ts,tsx}', './public/main.js'],
  theme: { extend: {
    colors: { brand: { red: '#b91c1c', light: '#fffbf0', gold: '#f59e0b', dark: '#7f1d1d' } },
    fontFamily: { sans: ['Overpass Variable', 'sans-serif'], serif: ['Overpass Variable', 'sans-serif'], logo: ['Chewy', 'cursive'] },
  } },
};
