import '@fortawesome/fontawesome-free/css/all.min.css';
import '@fontsource/chewy/latin-400.css';
import '@fontsource-variable/overpass';
import './utilities.css';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className="scroll-smooth">
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>SB Aspava | Efsane Lezzetler</title>
        <meta name="description" content="Ankara Türkkonut'ta odun ateşinde efsane lezzetler. SB Aspava ile nefis kebaplar, pideler ve lahmacunlar için hemen sipariş verin." />
        <meta name="keywords" content="SB Aspava, Aspava, Ankara Aspava, Türkkonut Aspava, Ankara kebap, Ankara pide, lahmacun, odun ateşi, yemek siparişi, yemeksepeti, trendyol, ubereats, menu, menü" />
        <meta name="author" content="SB Aspava" />
        <meta name="robots" content="index, follow" />
        <meta name="referrer" content="no-referrer" />
        <meta property="og:title" content="SB Aspava | Efsane Lezzetler" />
        <meta property="og:description" content="Ankara Türkkonut'ta odun ateşinde efsane lezzetler. SB Aspava ile nefis kebaplar, pideler ve lahmacunlar için hemen sipariş verin." />
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://sbaspava.com" />
        <meta property="og:image" content="/favicon.png" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="SB Aspava | Efsane Lezzetler" />
        <meta name="twitter:description" content="Ankara Türkkonut'ta odun ateşinde efsane lezzetler. SB Aspava ile nefis kebaplar, pideler ve lahmacunlar için hemen sipariş verin." />
        <link rel="canonical" href="https://sbaspava.com" />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" href="/favicon.png" type="image/png" />
        <link rel="apple-touch-icon" href="/favicon.png" />
        
        <link rel="stylesheet" href="/global.css" />
      </head>
      <body className="font-sans bg-brand-light text-gray-800 antialiased selection:bg-brand-red selection:text-white">
        {children}
        <script src="/main.js?v=3"></script>
      </body>
    </html>
  );
}
