function escapeMenuText(value) {
    const span = document.createElement('span');
    span.textContent = String(value ?? '');
    return span.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
        // --- 1. MENÜ VERİLERİ VE KATEGORİ MODAL MANTIĞI ---
        let menuData = null;
        let menuFetchPromise = null;

        // CDN önbelleğinden (s-maxage=60) faydalan ve menü sadece kategori açıldığında indirilsin.
        function loadMenuData() {
            if (menuData) return Promise.resolve(menuData);
            if (!menuFetchPromise) {
                menuFetchPromise = fetch('/api/menu')
                    .then(res => (res.ok ? res.json() : {}))
                    .then(data => {
                        if (data && Object.keys(data).length > 0) {
                            menuData = data;
                        }
                        return menuData || {};
                    })
                    .catch(err => {
                        console.error("Menü yüklenirken hata oluştu:", err);
                        menuFetchPromise = null;
                        return {};
                    });
            }
            return menuFetchPromise;
        }

        async function openCategory(categoryId) {
            const contentDiv = document.getElementById('menuModalContent');
            if (!menuData) {
                document.getElementById('menuModalTitle').innerText = 'Menü Yükleniyor…';
                contentDiv.innerHTML = '<div class="py-10 text-center text-gray-500 text-sm font-bold"><i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Lezzetler hazırlanıyor…</div>';
                openModal('menuModal');
            }
            const loaded = await loadMenuData();
            const data = loaded[categoryId];
            if (!data) {
                contentDiv.innerHTML = '<div class="py-10 text-center text-gray-500 text-sm">Kategori içeriği yüklenemedi.</div>';
                return;
            }

            document.getElementById('menuModalTitle').innerText = data.title;
            
            let html = '<div class="space-y-5">';
            
            data.items.forEach(item => {
                if (item.isHidden) return;
                
                const descHtml = item.desc ? `<p class="text-sm text-gray-700 font-medium mt-1 line-clamp-2" style="text-shadow: 0 1px 2px rgba(255,255,255,0.9)">${escapeMenuText(item.desc)}</p>` : '';
                const imgHtml = item.image ? `<div class="absolute right-0 top-0 bottom-0 w-3/4 sm:w-1/2 z-0 pointer-events-none" style="-webkit-mask-image: linear-gradient(to right, transparent, black 70%); mask-image: linear-gradient(to right, transparent, black 70%)"><img src="${escapeMenuText(item.image)}" alt="${escapeMenuText(item.name)}" class="w-full h-full object-cover opacity-30 mix-blend-multiply" loading="lazy" decoding="async"></div>` : '';
                
                html += `
                    <div class="relative overflow-hidden flex justify-start items-center border-b border-gray-100 pb-4 mb-4 last:border-0 last:pb-0 last:mb-0 hover:bg-gray-50 p-3 rounded-xl transition-colors">
                        ${imgHtml}
                        <div class="flex-1 min-w-0 z-10 relative">
                            <h5 class="font-bold text-gray-900 text-lg font-serif leading-tight truncate" style="text-shadow: 0 1px 2px rgba(255,255,255,0.9)">${escapeMenuText(item.name)}</h5>
                            ${descHtml}
                        </div>
                    </div>
                `;
            });
            html += '</div>';
            contentDiv.innerHTML = html;

            openModal('menuModal');
        }

        // --- 2. ÇOKLU MODAL YÖNETİM SİSTEMİ ---
        function openModal(modalId) {
            const modal = document.getElementById(modalId);
            if(modal) {
                modal.classList.add('active');
                document.body.style.overflow = 'hidden'; 
            }
        }

        function closeModal(modalId) {
            const modal = document.getElementById(modalId);
            if(modal) {
                modal.classList.remove('active');
                document.body.style.overflow = 'auto'; 
            }
        }

        window.addEventListener('click', function(e) {
            if (e.target.classList.contains('modal')) {
                e.target.classList.remove('active');
                document.body.style.overflow = 'auto';
            }
        });

        // --- 3. GOOGLE YORUMLARI RANDOMİZE HAVUZU ---
        // --- 4. MOBİL MENÜ ---
        const btn = document.getElementById('mobile-menu-btn');
        const menu = document.getElementById('mobile-menu');
        const iconBars = document.getElementById('burger-icon-bars');
        const iconX = document.getElementById('burger-icon-x');
        
        function toggleMobileMenu() {
            const isOpen = menu.classList.contains('open');
            if (isOpen) {
                // Kapat
                menu.classList.remove('open', 'border-t');
                menu.style.gridTemplateRows = '0fr';
                
                iconX.classList.remove('scale-100', 'opacity-100', 'rotate-0');
                iconX.classList.add('scale-0', 'opacity-0', '-rotate-90');
                
                iconBars.classList.remove('scale-0', 'opacity-0', 'rotate-90');
                iconBars.classList.add('scale-100', 'opacity-100', 'rotate-0');
            } else {
                // Aç
                menu.classList.add('open', 'border-t');
                menu.style.gridTemplateRows = '1fr';
                
                iconBars.classList.remove('scale-100', 'opacity-100', 'rotate-0');
                iconBars.classList.add('scale-0', 'opacity-0', 'rotate-90');
                
                iconX.classList.remove('scale-0', 'opacity-0', '-rotate-90');
                iconX.classList.add('scale-100', 'opacity-100', 'rotate-0');
            }
        }
        
        function closeMobileMenu() {
            if (menu && menu.classList.contains('open')) {
                toggleMobileMenu();
            }
        }

        if (btn && menu) {
            btn.addEventListener('click', toggleMobileMenu);
        }

        // Linklere tıklandığında menüyü kapat
        if (menu) {
            menu.querySelectorAll('a').forEach(link => {
                link.addEventListener('click', closeMobileMenu);
            });
        }

        // --- 5. GÖRÜNÜRLÜK (FADE-IN) ANİMASYONU ---
        function setupIntersectionObserver() {
            const observer = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        entry.target.classList.add('visible');
                    }
                });
            }, { threshold: 0.1 });

            document.querySelectorAll('.fade-in').forEach(el => observer.observe(el));
        }
        // --- 6. HESAP MAKİNESİ (HARÇ) ---
        function calculateIngredients() {
            const kiymaVal = document.getElementById('kiymaInput').value;
            const domatesOutput = document.getElementById('domatesOutput');
            const soganOutput = document.getElementById('soganOutput');
            const maydanozOutput = document.getElementById('maydanozOutput');
            
            if (kiymaVal && kiymaVal > 0) {
                const kiyma = parseInt(kiymaVal);
                domatesOutput.innerText = kiyma + " gram";
                soganOutput.innerText = (kiyma / 2) + " gram";
                
                let bag = parseFloat((kiyma / 5000).toFixed(2));
                maydanozOutput.innerText = bag + " bağ";
            } else {
                domatesOutput.innerText = "Kıyma kadar";
                soganOutput.innerText = "Kıymanın yarısı";
                maydanozOutput.innerText = "Orantılı";
            }
        }

        document.addEventListener('DOMContentLoaded', () => {
            setupIntersectionObserver();
        });
    