export const runtime = 'edge';

const SECTIONS = [
  {
    title: '1. Veri Sorumlusu',
    body: '6698 sayılı Kişisel Verilerin Korunması Kanunu ("KVKK") uyarınca kişisel verileriniz, veri sorumlusu sıfatıyla Bülent Alıcı (SB Aspava şahıs işletmesi) tarafından aşağıda açıklanan çerçevede işlenmektedir. Yazılı KVKK başvuru adresi Dodurga Mah. Odabaşı Cad. No:13, Türkkonut / Çankaya, Ankara. Şube telefonları 0312 239 33 34 ve 0553 158 73 33.',
  },
  {
    title: '2. İşlenen Kişisel Veri Kategorileri',
    body: 'Mobil uygulama siparişlerinde: kimlik bilgisi (ad soyad), iletişim bilgisi (cep telefonu), teslimat adresi ve harita konumu (yalnızca paket serviste), sipariş içeriği/tutarı/tercihleri ve işlem güvenliği verileri (tek kullanımlık SMS doğrulama kaydı, bildirim izni verilirse cihaz bildirim jetonu, tuzlanmış anonim IP özeti). Web ve QR masa menüsünde: zorunlu teknik masa oturum çerezi (aspava_session), masa sipariş kalemleri/notu ve isteğe bağlı değerlendirme puanı/yorumu. Banka veya kredi kartı numarası toplanmaz ve saklanmaz.',
  },
  {
    title: '3. Kişisel Verilerin İşlenme Amaçları',
    body: 'Kişisel verileriniz; siparişin oluşturulması, tek kullanımlık SMS kodu ile numara doğrulaması, mutfak hazırlığı ve teslimatın gerçekleştirilmesi, sipariş durum bildirimlerinin ulaştırılması, teslimat bölgesi alt limitinin hesaplanması (arka planda konum takibi yapılmaz), masa oturumunun güvenliğinin sağlanması, kötüye kullanımın önlenmesi ve yasal yükümlülüklerin yerine getirilmesi amaçlarıyla sınırlı olarak işlenir.',
  },
  {
    title: '4. Toplama Yöntemi ve Hukuki Sebepler',
    body: 'Verileriniz mobil uygulama, web sitesi ve QR masa menüsü üzerinden elektronik ortamda; KVKK m.5/2-c ("bir sözleşmenin kurulması veya ifasıyla doğrudan doğruya ilgili olması"), KVKK m.5/2-ç ("veri sorumlusunun hukuki yükümlülüğünü yerine getirebilmesi") ve KVKK m.5/2-f ("temel hak ve özgürlüklerinize zarar vermemek kaydıyla meşru menfaat") hukuki sebeplerine dayanılarak işlenir. Ticari elektronik ileti veya reklam takibi yapılmaz.',
  },
  {
    title: '5. Kişisel Verilerin Aktarılması ve Teknik Altyapı',
    body: 'Verileriniz üçüncü kişilere pazarlama amacıyla satılmaz veya aktarılmaz. Siparişin hazırlanması ve teslimi için yetkili şube/kurye birimleriyle; tek kullanımlık doğrulama kodu için SMS hizmet sağlayıcısıyla; bildirim izni verilirse anlık durum bildirimleri için Expo Push Notification Service, Google FCM veya Apple APNs yurt dışı bulut bildirim altyapılarıyla (yalnızca cihaz bildirim jetonu ve kişisel veri içermeyen sipariş kodu/durumu paylaşılır); harita/sokak çözümlemesi için işletim sistemi harita servisleriyle ve kanuni zorunluluk halinde yetkili kamu kurumlarıyla KVKK m.8 ve m.9 kapsamında paylaşılabilir.',
  },
  {
    title: '6. Saklama Süresi, İmha ve Çerez Politikası',
    body: 'Mobil siparişlere ait ad soyad, telefon, açık adres, harita konumu, sipariş/ürün notları ve bildirim jetonu siparişin teslimi veya iptali sonrası en geç şubede tanımlı saklama süresi içinde (azami 168 saat / 7 gün) otomatik olarak anonimleştirilir; mobil uygulamadan tamamladığınız siparişleri dilediğiniz an daha erken silebilirsiniz. QR masa oturumu çerezi (aspava_session) yalnızca masa oturumunun çalışması için zorunlu teknik çerezdir, pazarlama çerezi kullanılmaz ve masa kapatıldığında veya 2 saat hareketsizlik sonrasında silinir.',
  },
  {
    title: '7. KVKK Madde 11 Kapsamındaki Haklarınız ve Başvuru',
    body: 'KVKK’nın 11. maddesi uyarınca; kişisel verilerinizin işlenip işlenmediğini öğrenme, işlenmişse bilgi talep etme, işlenme amacını ve amacına uygun kullanılıp kullanılmadığını öğrenme, yurt içinde veya yurt dışında aktarıldığı üçüncü kişileri bilme, eksik/yanlış işlenmişse düzeltilmesini isteme, KVKK m.7 kapsamında silinmesini/yok edilmesini talep etme, aktarılan üçüncü kişilere bildirilmesini isteme, münhasıran otomatik sistemler vasıtasıyla analiz edilmesi suretiyle aleyhinize bir sonucun ortaya çıkmasına itiraz etme ve kanuna aykırı işleme sebebiyle zarara uğramanız hâlinde zararın giderilmesini talep etme haklarına sahipsiniz. Başvurularınızı şubemize yazılı olarak iletebilir veya mobil uygulamadaki "KVKK ve Gizlilik" ekranından anında silme işlemi yapabilirsiniz. Talepler en geç 30 gün içinde ücretsiz sonuçlandırılır; Kişisel Verileri Koruma Kurulu’na şikâyet hakkınız saklıdır.',
  },
];

export default async function KvkkPage({ searchParams }: { searchParams: Promise<{ masa?: string | string[] }> }) {
  const { masa } = await searchParams;
  const returnToTable = typeof masa === 'string' && /^[0-9]{1,8}$/.test(masa);
  return (
    <main className="min-h-screen bg-brand-light py-8 sm:py-12 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="mb-6 flex items-center justify-between gap-3">
          <a
            href={returnToTable ? `/qr?masa=${masa}` : '/'}
            className="inline-flex items-center gap-2 text-sm font-bold text-gray-700 hover:text-brand-red bg-white border border-gray-200 px-4 py-2 rounded-full shadow-sm transition-colors"
          >
            <i className="fa-solid fa-arrow-left"></i>
            {returnToTable ? 'Masaya dön' : 'Ana Sayfa'}
          </a>
          <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">Sürüm: 2026-12-03</span>
        </div>

        <div className="bg-white border-2 border-brand-red rounded-2xl shadow-[4px_4px_0_0_#f59e0b] p-5 sm:p-8 space-y-6">
          <div className="border-b border-gray-100 pb-4">
            <p className="text-xs font-extrabold uppercase tracking-widest text-brand-red mb-1">SB Aspava</p>
            <h1 className="text-2xl sm:text-3xl font-black text-gray-900">
              KVKK Aydınlatma Metni ve Gizlilik Politikası
            </h1>
            <p className="text-sm text-gray-600 mt-1">
              6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında mobil uygulama, web sitesi ve QR masa menüsü
              hakkında bilgilendirme.
            </p>
          </div>

          <div className="space-y-5">
            {SECTIONS.map((sec) => (
              <section key={sec.title} className="border-b border-gray-100 last:border-b-0 pb-4 last:pb-0">
                <h2 className="text-base sm:text-lg font-black text-gray-900 mb-1.5">{sec.title}</h2>
                <p className="text-sm text-gray-700 leading-relaxed">{sec.body}</p>
              </section>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
