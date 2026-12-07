export function isMenuPhoto(value) {
  return typeof value === 'string' && value.length <= 22000 && /^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export function isLocalMenuPath(value) {
  return typeof value === 'string' && /^\/images\/[a-z0-9_-]+\.(?:jpg|webp|png)$/i.test(value);
}

const migratedMenuPhotos = {
  "Kxd0PHxJ": "/menu-photos/beyaz-peynirli-pide-f91e45d5.webp",
  "f3x8DC2": "/menu-photos/tavuk-kanat-a3ff9371.webp",
  "93s7z2RN": "/menu-photos/et-sis-78c5346a.webp",
  "WNgkkzHf": "/menu-photos/nigde-gazozu-c96df244.webp",
  "LXRbRkdH": "/menu-photos/su-b26d90e1.webp",
  "ZpcgDfBx": "/menu-photos/1-lt-cola-5100de61.webp",
  "xtVF9SKp": "/menu-photos/1-lt-cola-zero-fb50e8e9.webp",
  "1YYj147m": "/menu-photos/ayran-buyuk-boy-0a073013.webp",
  "5X9XFcd8": "/menu-photos/kiymali-yumurtali-6451229b.webp",
  "8gtbqs1R": "/menu-photos/cam-sise-cola-69db62b1.webp",
  "8tt5VsJ": "/menu-photos/1-lt-ayran-95796045.webp",
  "9HQgrDqq": "/menu-photos/patates-kizartmasi-e1e93a9a.webp",
  "BKt3zqf1": "/menu-photos/kiymali-kasarli-yumurtali-02c4a973.webp",
  "C4rjDgx": "/menu-photos/2-5-lt-fanta-5b3cc279.webp",
  "CKN66hTX": "/menu-photos/adana-kebap-902623b8.webp",
  "FfYxpXn": "/menu-photos/mercimek-corbasi-01deea2c.webp",
  "GghFtkq": "/menu-photos/mantarli-pide-2e660399.webp",
  "GQDZJgBj": "/menu-photos/fanta-6e7ffa09.webp",
  "HT1qtS0k": "/menu-photos/lahmacun-8eb1a500.webp",
  "kgxBqpBF": "/menu-photos/cola-zero-57ee7aac.webp",
  "KpRcwcXg": "/menu-photos/kusbasili-yumurtali-a6fdb208.webp",
  "LXWskfnF": "/menu-photos/tavuklu-pide-d66d2ff0.webp",
  "Lzdq0cgN": "/menu-photos/kiremitte-kusbasi-1e157702.webp",
  "MKTcYHD": "/menu-photos/beyti-kebap-soslu-7273e95c.webp",
  "N6PQ6jnL": "/menu-photos/soda-dfc2365e.webp",
  "N6rgPB9r": "/menu-photos/cappy-e32c0614.webp",
  "p6shVnFD": "/menu-photos/urfa-kebap-0054cd89.webp",
  "pmzdsx7": "/menu-photos/cola-d6cdb218.webp",
  "prwz7Lf2": "/menu-photos/sprite-7440633f.webp",
  "q3wV0p3K": "/menu-photos/2-5-lt-cola-711a486a.webp",
  "Q7xpPr0K": "/menu-photos/kapali-kasarli-350bec9d.webp",
  "QFnHqVXg": "/menu-photos/kasarli-pide-61d1a378.webp",
  "qLGkgKxJ": "/menu-photos/fuse-tea-5f63883c.webp",
  "rRyvqMDW": "/menu-photos/yogurtlu-kebap-a19efda0.webp",
  "s9yWwVkB": "/menu-photos/karisik-izgara-876f9df0.webp",
  "svCGmfcQ": "/menu-photos/antep-lahmacun-aee5bf51.webp",
  "SX21MDWK": "/menu-photos/kiymali-pide-3d7138a1.webp",
  "TBX66yqD": "/menu-photos/kusbasili-kasarli-95415f74.webp",
  "twKLCVK0": "/menu-photos/sucuklu-pide-d2c85072.webp",
  "V0PwNBgk": "/menu-photos/pilav-c1637342.webp",
  "v4x0Ckzp": "/menu-photos/salgam-d865f56c.webp",
  "VWtLYDY0": "/menu-photos/kapali-karadeniz-272adfbc.webp",
  "wZ2VC0Pw": "/menu-photos/kiremitte-tavuk-3b800f25.webp",
  "XrD9KRSL": "/menu-photos/kusbasili-pide-bbfd078b.webp",
  "Y4YskqST": "/menu-photos/karisik-pide-19c058bb.webp",
  "ycgb06JY": "/menu-photos/sac-kavurma-27c866a6.webp",
  "yFCWWb6P": "/menu-photos/1-lt-fanta-cc2fcc62.webp",
  "Z6C0pyM0": "/menu-photos/tavuk-sis-1434bef5.webp",
  "ZRLjYVY6": "/menu-photos/peymacun-02a822ee.webp"
};

export function resolveLegacyMenuPhoto(value) {
  if (typeof value !== 'string') return value;
  let url;
  try {
    url = new URL(value, 'https://sbaspava.com');
  } catch {
    return value;
  }
  const host = url.hostname.replace(/\.$/, '');
  if (host === 'i.ibb.co') {
    const id = url.pathname.split('/')[1];
    if (id === 'qMjMBmHW') return '/images/kunefe.jpg';
    return Object.hasOwn(migratedMenuPhotos, id) ? 'https://sbaspava.com' + migratedMenuPhotos[id] : '';
  }
  if (host === 'ibb.co' || host.endsWith('.ibb.co') || host === 'imgbb.com' || host.endsWith('.imgbb.com')) return '';
  return value;
}
