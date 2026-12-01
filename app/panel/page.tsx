'use client';

import { useState, useEffect, useRef } from 'react';
import Pusher from 'pusher-js';

const normalizeText = (text: string) => {
    return text.toLocaleLowerCase('tr-TR')
        .replace(/ğ/g, 'g')
        .replace(/ü/g, 'u')
        .replace(/ş/g, 's')
        .replace(/ı/g, 'i')
        .replace(/ö/g, 'o')
        .replace(/ç/g, 'c');
};

/* ---- Mobil uygulama siparişleri yardımcıları ---- */
const DIRECT_APP_API = (process.env.NEXT_PUBLIC_APP_API_URL || '').trim().replace(/\/+$/, '');
const APP_API_TOKEN_KEY = 'sb_app_api_token_v1';

function DirectAppAuthCard({
    password,
    onChangePassword,
    loading,
    error,
    onSubmit,
    className = '',
}: {
    password: string;
    onChangePassword: (value: string) => void;
    loading: boolean;
    error: string | null;
    onSubmit: () => void;
    className?: string;
}) {
    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                onSubmit();
            }}
            className={`bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3 ${className}`.trim()}
        >
            <div className="flex items-start gap-2.5 text-amber-900">
                <i className="fa-solid fa-shield-halved mt-0.5"></i>
                <div className="text-sm">
                    <p className="font-bold">Türkiye Sunucusuna Doğrudan Bağlan</p>
                    <p className="opacity-80 text-xs mt-0.5">
                        KVKK gereği müşteri verileri aracı sunucudan geçmeden doğrudan {DIRECT_APP_API} adresinden çekilir. Devam etmek için uygulama sunucusu şifresini girin.
                    </p>
                </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
                <input
                    type="password"
                    value={password}
                    onChange={(e) => onChangePassword(e.target.value)}
                    placeholder="Uygulama sunucusu şifresi"
                    className="flex-1 bg-white border border-amber-300 rounded-lg px-3 py-2 text-sm text-gray-800 outline-none focus:ring-2 focus:ring-brand-red"
                />
                <button
                    type="submit"
                    disabled={loading || !password}
                    className="bg-brand-red hover:bg-brand-dark text-white font-bold text-sm px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
                >
                    {loading ? 'Bağlanıyor...' : 'Bağlan'}
                </button>
            </div>
            {error && <p className="text-xs font-bold text-red-600">{error}</p>}
        </form>
    );
}

const APP_STATUS: Record<string, { label: string; chip: string; dot: string }> = {
    received: { label: 'Alındı', chip: 'bg-orange-100 text-orange-700 border-orange-200', dot: 'bg-orange-500' },
    preparing: { label: 'Hazırlanıyor', chip: 'bg-amber-100 text-amber-700 border-amber-200', dot: 'bg-amber-500' },
    on_way: { label: 'Yolda', chip: 'bg-blue-100 text-blue-700 border-blue-200', dot: 'bg-blue-500' },
    ready: { label: 'Hazır', chip: 'bg-blue-100 text-blue-700 border-blue-200', dot: 'bg-blue-500' },
    delivered: { label: 'Teslim edildi', chip: 'bg-green-100 text-green-700 border-green-200', dot: 'bg-green-500' },
    cancelled: { label: 'İptal edildi', chip: 'bg-gray-100 text-gray-500 border-gray-200', dot: 'bg-gray-400' },
};

const APP_STATUS_FLOW: Record<string, string[]> = {
    delivery: ['received', 'preparing', 'on_way', 'delivered'],
    pickup: ['received', 'preparing', 'ready', 'delivered'],
};

const appNextStatus = (order: any) => {
    const flow = APP_STATUS_FLOW[order?.type] || APP_STATUS_FLOW.delivery;
    const index = flow.indexOf(order?.status);
    return index >= 0 && index < flow.length - 1 ? flow[index + 1] : null;
};

const appStatusLabel = (status: string) => APP_STATUS[status]?.label || status;

const isAppOrderAnonymized = (order: any) => Boolean(order?.anonymized || order?.anonymizedAt);
const isAppOrderActive = (order: any) =>
    !isAppOrderAnonymized(order) && ['received', 'preparing', 'on_way', 'ready'].includes(order?.status);

const paymentLabel = (payment: string) =>
    payment === 'cash' ? 'Kapıda nakit'
        : payment === 'card_on_delivery' ? 'Kapıda kart'
            : payment === 'pay_at_branch' ? 'Şubede ödeme'
                : payment || '—';

/** +905329876543 -> 0532 987 65 43 */
const formatPhone = (raw: string) => {
    let digits = String(raw || '').replace(/\D/g, '');
    if (digits.startsWith('90') && digits.length > 10) digits = digits.slice(2);
    if (digits.startsWith('0')) digits = digits.slice(1);
    digits = digits.slice(0, 10);
    if (digits.length !== 10) return raw || '';
    return `0${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 8)} ${digits.slice(8, 10)}`;
};

export default function Panel() {
    const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
    const [password, setPassword] = useState('');
    const [loginError, setLoginError] = useState('');
    const [darkMode, setDarkMode] = useState(false);
    const [volume, setVolume] = useState(1);
    const [audioEnabled, setAudioEnabled] = useState(true);
    const [audioBlocked, setAudioBlocked] = useState(false);
    const [alarmSound, setAlarmSound] = useState<string>('/order-alarm.wav');
    const [customAlarmName, setCustomAlarmName] = useState<string | null>(null);
    const [alarmTestMsg, setAlarmTestMsg] = useState<string | null>(null);

    const [activeTab, setActiveTab] = useState<'menu' | 'orders' | 'app' | 'settings' | 'feedbacks'>('orders');

    // Mobil uygulama siparişleri (masa siparişlerinden ayrı)
    const [appOrders, setAppOrders] = useState<any[]>([]);
    const [appOrdersInfo, setAppOrdersInfo] = useState<any>(null);
    const [appOrdersLoading, setAppOrdersLoading] = useState(false);
    const [appOrdersError, setAppOrdersError] = useState<string | null>(null);
    const [appFilter, setAppFilter] = useState<'active' | 'all'>('active');
    const [appOrdersPage, setAppOrdersPage] = useState(1);
    const [appSubTab, setAppSubTab] = useState<'orders' | 'branch' | 'menu' | 'campaigns' | 'codes'>('orders');
    const [appAdminLoading, setAppAdminLoading] = useState(false);
    const [appAdminSaving, setAppAdminSaving] = useState(false);
    const [appAdminMsg, setAppAdminMsg] = useState<string | null>(null);
    const [appMenuDraft, setAppMenuDraft] = useState<{ categories: any[]; products: any[]; campaigns: any[] } | null>(null);
    const [appBranchDraft, setAppBranchDraft] = useState<any>(null);
    const [appSettingsDraft, setAppSettingsDraft] = useState<{ retentionHours: number; orderEmail: string; lastPurgeAt: string | null; lastPurgeCount: number } | null>(null);
    const [appSystemInfo, setAppSystemInfo] = useState<any>(null);
    const [newAppOrderCount, setNewAppOrderCount] = useState(0);
    const [appAuthNeeded, setAppAuthNeeded] = useState(false);
    const [appAuthPassword, setAppAuthPassword] = useState('');
    const [appAuthError, setAppAuthError] = useState<string | null>(null);
    const [appAuthLoading, setAppAuthLoading] = useState(false);
    const [appBranchError, setAppBranchError] = useState<string | null>(null);
    const [expandedAppProductId, setExpandedAppProductId] = useState<string | null>(null);
    const [addingCategoryOpen, setAddingCategoryOpen] = useState(false);
    const [newCategoryName, setNewCategoryName] = useState('');
    const [newExtraDraft, setNewExtraDraft] = useState<Record<string, { name: string; price: string }>>({});
    const [newRemovalDraft, setNewRemovalDraft] = useState<Record<string, string>>({});
    const [browserNotifPermission, setBrowserNotifPermission] = useState<'default' | 'granted' | 'denied' | 'unsupported'>('unsupported');
    const appTokenRef = useRef<string>('');
    const appOrdersRef = useRef<any[]>([]);
    const appOrdersLoadedOnceRef = useRef(false);
    /** Uygulama siparişleri ve menüsü için son bilinen sunucu revizyonu/ETag (koşullu istek). */
    const appOrdersRevRef = useRef<string>('');
    const appMenuEtagRef = useRef<string>('');
    const audioEnabledRef = useRef(true);
    const volumeRef = useRef(1);
    const alarmSoundRef = useRef<string>('/order-alarm.wav');
    const fallbackAudioRef = useRef<HTMLAudioElement | null>(null);
    const audioCtxRef = useRef<AudioContext | null>(null);
    const alarmLastPlayedAtRef = useRef(0);

    useEffect(() => { audioEnabledRef.current = audioEnabled; }, [audioEnabled]);
    useEffect(() => { volumeRef.current = volume; }, [volume]);
    useEffect(() => { alarmSoundRef.current = alarmSound; }, [alarmSound]);

    // Menu States
    const [menuData, setMenuData] = useState<any>(null);
    const [menuLoading, setMenuLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState('');
    const [addingToTable, setAddingToTable] = useState<string | null>(null);
    const [adminCart, setAdminCart] = useState<{name: string, price: number, qty: number}[]>([]);
    const [adminSearchQuery, setAdminSearchQuery] = useState('');
    const [adminModalTab, setAdminModalTab] = useState<'all' | 'popular'>('popular');
    
    const [managingShortcuts, setManagingShortcuts] = useState(false);
    const [shortcutSearch, setShortcutSearch] = useState('');
    const [uploadingImage, setUploadingImage] = useState<string | null>(null);

    const [adminData, setAdminData] = useState<any>(null);
    const audioUnlockedRef = useRef(false);
    const initialLoadRef = useRef(true);
    const prevOrdersRef = useRef<Set<string>>(new Set());

    // Bandwidth optimizasyonu: son bilinen rev + eşzamanlı istek koruması + debounce
    const adminRevRef = useRef<number | null>(null);
    const adminInFlightRef = useRef(false);
    const adminDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const settingsRef = useRef<any>(null);
    const adminFailCountRef = useRef(0);
    const [adminLoadError, setAdminLoadError] = useState<string | null>(null);
    const [addingToTableBusy, setAddingToTableBusy] = useState(false);

    // QZ Tray states
    const [qzStatus, setQzStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
    const [qzErrorMsg, setQzErrorMsg] = useState<string>('');
    const [qzPrinters, setQzPrinters] = useState<string[]>([]);
    const [selectedPrinter, setSelectedPrinter] = useState<string>('');
    const [businessName, setBusinessName] = useState<string>('SB Aspava');
    const qzRef = useRef<any>(null);

    // Web Serial API states
    const [serialStatus, setSerialStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
    const [serialErrorMsg, setSerialErrorMsg] = useState<string>('');
    const [serialBaudRate, setSerialBaudRate] = useState<number>(9600);
    const [printMethod, setPrintMethod] = useState<'serial' | 'qz'>('serial');
    const serialPortRef = useRef<any>(null);

    const getNotificationAudioEl = (): HTMLAudioElement | null => {
        if (typeof window === 'undefined') return null;
        const desiredSrc = alarmSoundRef.current;
        let el = document.getElementById('notificationSound') as HTMLAudioElement | null;
        if (!el) {
            if (!fallbackAudioRef.current || fallbackAudioRef.current.getAttribute('src') !== desiredSrc) {
                fallbackAudioRef.current = new Audio(desiredSrc);
            }
            el = fallbackAudioRef.current;
        } else if (el.getAttribute('src') !== desiredSrc) {
            el.setAttribute('src', desiredSrc);
            el.load();
        }
        return el;
    };

    const getAudioContext = (): AudioContext | null => {
        if (typeof window === 'undefined') return null;
        const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return null;
        if (!audioCtxRef.current) {
            try {
                audioCtxRef.current = new AudioCtx();
            } catch {
                return null;
            }
        }
        if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
            audioCtxRef.current.resume().catch(() => {});
        }
        return audioCtxRef.current;
    };

    const playSynthChime = (vol: number): boolean => {
        const ctx = getAudioContext();
        if (!ctx || ctx.state !== 'running') return false;
        try {
            const now = ctx.currentTime;
            [880, 1174.66].forEach((freq, i) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(freq, now + i * 0.14);
                gain.gain.setValueAtTime(0.001, now + i * 0.14);
                gain.gain.exponentialRampToValueAtTime(Math.max(0.05, Math.min(0.45, vol * 0.45)), now + i * 0.14 + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.24);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now + i * 0.14);
                osc.stop(now + i * 0.14 + 0.26);
            });
            return true;
        } catch {
            return false;
        }
    };

    const notifyBrowserOrder = (title: string, body: string, tag: string) => {
        if (typeof window === 'undefined' || !('Notification' in window)) return;
        if (Notification.permission !== 'granted') return;
        try {
            const n = new Notification(title, {
                body,
                tag,
                icon: '/favicon.png',
                requireInteraction: true,
            });
            n.onclick = () => {
                try { window.focus(); } catch {}
                n.close();
            };
        } catch {
            // Safari iOS gibi ortamlarda yapılandırıcı desteklenmeyebilir
        }
    };

    const requestBrowserNotifications = async () => {
        if (typeof window === 'undefined' || !('Notification' in window)) {
            setBrowserNotifPermission('unsupported');
            return;
        }
        try {
            const result = await Notification.requestPermission();
            setBrowserNotifPermission(result);
        } catch {
            setBrowserNotifPermission(Notification.permission);
        }
    };

    /** Seçili yüksek sesli bildirim dosyasını (/order-alarm.wav veya /notification.mp3) çalar. */
    const playNotification = async (overrideVol?: number): Promise<boolean> => {
        const vol = Math.max(0, Math.min(1, overrideVol ?? volumeRef.current));
        if (vol <= 0 || (!audioEnabledRef.current && overrideVol === undefined)) return false;

        const nowMs = Date.now();
        if (overrideVol === undefined && nowMs - alarmLastPlayedAtRef.current < 1500) return false;
        alarmLastPlayedAtRef.current = nowMs;

        // Manuel testte her zaman taze Audio nesnesi oluştur; arka plan döngüsünde ortak elemanı kullan.
        const el = overrideVol !== undefined ? new Audio(alarmSoundRef.current) : getNotificationAudioEl();
        if (!el) return playSynthChime(vol);

        try {
            el.volume = vol;
            el.currentTime = 0;
            await el.play();
            audioUnlockedRef.current = true;
            setAudioBlocked(false);
            return true;
        } catch {
            if (playSynthChime(vol)) {
                audioUnlockedRef.current = true;
                setAudioBlocked(false);
                return true;
            }
            setAudioBlocked(true);
            return false;
        }
    };

    const unlockAudio = (playTest = false) => {
        setAudioEnabled(true);
        audioEnabledRef.current = true;
        setAudioBlocked(false);
        getAudioContext();
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default' && playTest) {
            void requestBrowserNotifications();
        }

        const el = getNotificationAudioEl();
        if (!el) return;

        if (playTest) {
            void playNotification(Math.max(0.5, volumeRef.current || 1));
            return;
        }

        if (!audioUnlockedRef.current && el.paused) {
            const prevVol = el.volume;
            el.volume = 0;
            el.play().then(() => {
                el.pause();
                el.currentTime = 0;
                el.volume = prevVol;
                audioUnlockedRef.current = true;
                setAudioBlocked(false);
            }).catch(() => {});
        }
    };

    useEffect(() => {
        const handleGesture = () => {
            if (!audioUnlockedRef.current || audioBlocked) {
                unlockAudio(false);
            }
        };
        const events: Array<keyof DocumentEventMap> = ['click', 'keydown'];
        events.forEach((evt) => document.addEventListener(evt, handleGesture, { passive: true }));
        return () => {
            events.forEach((evt) => document.removeEventListener(evt, handleGesture));
        };
    }, [audioBlocked]);

    useEffect(() => {
        if (adminData && adminData.tables) {
            let allOrders: any[] = [];
            if (adminData.pendingOrders) {
                allOrders = [...adminData.pendingOrders];
            }
            for (const tId in adminData.tables) {
                const tableOrders = adminData.tables[tId].orders || [];
                allOrders = [...allOrders, ...tableOrders];
            }

            if (!initialLoadRef.current) {
                const newOrders = allOrders.filter(o => !prevOrdersRef.current.has(o.id) && !o.isManual && o.source !== 'admin');
                if (newOrders.length > 0) {
                    void playNotification();
                    notifyBrowserOrder(
                        `${newOrders.length} Yeni Masa Siparişi!`,
                        newOrders.map((o: any) => `Masa ${o.tableId}`).join(', '),
                        `table-order-${newOrders[0].id}`,
                    );
                }
            } else {
                initialLoadRef.current = false;
            }

            prevOrdersRef.current = new Set(allOrders.map((o:any) => o.id));
        }
    }, [adminData]);

    const unackedTableCount = Array.isArray(adminData?.pendingOrders)
        ? adminData.pendingOrders.filter((o: any) => o.status === 'bekliyor').length
        : 0;
    const unackedAppCount = appOrders.filter((o: any) => !isAppOrderAnonymized(o) && o.status === 'received').length;
    const totalUnackedCount = unackedTableCount + unackedAppCount;

    // Onaylanmamış masa/uygulama siparişi varken "Hazırlanıyor/Onayla" denene kadar düzenli aralıkla zil çal.
    useEffect(() => {
        if (typeof document !== 'undefined') {
            document.title = totalUnackedCount > 0 ? `(${totalUnackedCount}) Yeni Sipariş! - Aspava` : 'SB Aspava Panel';
        }
        if (!isAuthenticated || !audioEnabled || volume <= 0 || totalUnackedCount === 0) return;

        void playNotification();
        const alarmTimer = setInterval(() => {
            void playNotification();
        }, 2500);
        return () => clearInterval(alarmTimer);
    }, [isAuthenticated, audioEnabled, volume, totalUnackedCount]);

    const checkAuth = async () => {
        try {
            const res = await fetch('/api/auth');
            if (res.ok) {
                const data = await res.json();
                setIsAuthenticated(data.authenticated);
            } else {
                setIsAuthenticated(false);
            }
        } catch (e) {
            setIsAuthenticated(false);
        }
    };

    const getAppToken = () => {
        if (appTokenRef.current) return appTokenRef.current;
        if (typeof window !== 'undefined') {
            const stored = sessionStorage.getItem(APP_API_TOKEN_KEY) || '';
            appTokenRef.current = stored;
            return stored;
        }
        return '';
    };

    const setAppToken = (token: string) => {
        appTokenRef.current = token;
        if (typeof window !== 'undefined') {
            if (token) sessionStorage.setItem(APP_API_TOKEN_KEY, token);
            else sessionStorage.removeItem(APP_API_TOKEN_KEY);
        }
    };

    const loginDirectAppApi = async (pw: string): Promise<boolean> => {
        if (!DIRECT_APP_API || !pw) return false;
        setAppAuthLoading(true);
        setAppAuthError(null);
        try {
            const res = await fetch(`${DIRECT_APP_API}/api/admin/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password: pw }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.token) {
                setAppAuthError(data?.message || 'İstanbul sunucusu şifresi hatalı.');
                return false;
            }
            setAppToken(String(data.token));
            setAppAuthNeeded(false);
            setAppAuthPassword('');
            setAppOrdersError(null);
            return true;
        } catch {
            setAppAuthError('İstanbul uygulama sunucusuna ulaşılamadı.');
            return false;
        } finally {
            setAppAuthLoading(false);
        }
    };

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoginError('');
        const res = await fetch('/api/auth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password })
        });
        const data = await res.json();
        if (data.success) {
            if (DIRECT_APP_API) {
                const ok = await loginDirectAppApi(password);
                if (!ok) setAppAuthNeeded(true);
            }
            setIsAuthenticated(true);
        } else {
            setLoginError(data.error);
        }
    };

    const fetchMenu = () => {
        fetch('/api/menu', { cache: 'no-store' })
            .then(res => {
                if (!res.ok) return;
                return res.json();
            })
            .then(data => {
                if (data) {
                    setMenuData(data);
                }
            })
            .catch(() => {})
            .finally(() => setMenuLoading(false));
    };

    const fetchAdminData = async (force = false): Promise<any | null> => {
        if (adminInFlightRef.current) {
            // Eşzamanlı istek varsa bu güncelleme kaybolmasın: bir sonraki tura planla.
            scheduleAdminRefresh();
            return null;
        }
        adminInFlightRef.current = true;
        try {
            const revParam = !force && adminRevRef.current !== null ? `?rev=${adminRevRef.current}` : '';
            const res = await fetch(`/api/admin${revParam}`, { cache: 'no-store' });

            // Oturum geçersiz: login ekranına dön (sonsuz spinner'a düşme).
            if (res.status === 401) {
                setIsAuthenticated(false);
                return null;
            }
            // Değişiklik yok: büyük payload gelmedi, state'e dokunma.
            if (res.status === 204) {
                setAdminLoadError(null);
                adminFailCountRef.current = 0;
                return {};
            }
            if (!res.ok) throw new Error('HTTP ' + res.status);

            const data = await res.json();
            if (typeof data.rev === 'number') adminRevRef.current = data.rev;
            if (data.settings) settingsRef.current = data.settings;
            setAdminData((prev: any) => ({ ...(prev || {}), ...data }));
            setAdminLoadError(null);
            adminFailCountRef.current = 0;
            return data;
        } catch {
            adminFailCountRef.current += 1;
            if (adminFailCountRef.current >= 2) {
                setAdminLoadError('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
            }
            return null;
        } finally {
            adminInFlightRef.current = false;
        }
    };

    const scheduleAdminRefresh = () => {
        if (adminDebounceRef.current) clearTimeout(adminDebounceRef.current);
        adminDebounceRef.current = setTimeout(() => { fetchAdminData(); }, 400);
    };

    const fetchFeedbacks = async () => {
        try {
            const res = await fetch('/api/admin/feedbacks');
            if (!res.ok) return;
            const data = await res.json();
            setAdminData((prev: any) => prev ? { ...prev, feedbacks: Array.isArray(data.feedbacks) ? data.feedbacks : [] } : prev);
        } catch {}
    };

    const fetchOrderStats = async () => {
        try {
            const res = await fetch('/api/admin/stats');
            if (!res.ok) return;
            const data = await res.json();
            setAdminData((prev: any) => prev ? { ...prev, stats: data.counts || {} } : prev);
        } catch {}
    };

    const directHeaders = (hasJson = false): Record<string, string> => ({
        ...(hasJson ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${getAppToken()}`,
    });

    const handleDirectUnauthorized = () => {
        setAppToken('');
        setAppAuthNeeded(true);
    };

    const fetchAppOrders = async () => {
        // İlk yüklemeden sonra koşullu istek: değişiklik yoksa 204 döner ve
        // panel state'i yeniden çizilmez.
        if (DIRECT_APP_API && !getAppToken()) {
            setAppAuthNeeded(true);
            setAppOrdersLoading(false);
            return;
        }
        const rev = appOrdersRevRef.current;
        if (!rev) setAppOrdersLoading(true);
        try {
            const url = DIRECT_APP_API
                ? `${DIRECT_APP_API}/api/admin/orders?limit=120${rev ? `&rev=${encodeURIComponent(rev)}` : ''}`
                : `/api/app-orders${rev ? `?rev=${encodeURIComponent(rev)}` : ''}`;
            const res = await fetch(url, {
                cache: 'no-store',
                ...(DIRECT_APP_API ? { headers: directHeaders(false) } : {}),
            });
            if (res.status === 401) {
                if (DIRECT_APP_API) { handleDirectUnauthorized(); return; }
                setIsAuthenticated(false);
                return;
            }
            if (res.status === 204) return;
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setAppOrdersError(data?.detail || data?.message || data?.error || 'Uygulama siparişleri alınamadı.');
                return;
            }
            const nextRev = String(data.rev ?? res.headers.get('X-Store-Rev') ?? '');
            if (nextRev) appOrdersRevRef.current = nextRev;
            const nextOrders: any[] = Array.isArray(data.orders) ? data.orders : [];
            // Yeni gelen siparişleri bildir (ilk liste 0 sipariş olsa bile sonraki yeni siparişi yakala).
            const known = appOrdersRef.current;
            if (appOrdersLoadedOnceRef.current) {
                const knownIds = new Set(known.map((o: any) => o.id));
                const fresh = nextOrders.filter((o: any) => !knownIds.has(o.id) && o.status === 'received');
                if (fresh.length > 0) {
                    void playNotification();
                    setNewAppOrderCount((count) => count + fresh.length);
                    const latest = fresh[0];
                    notifyBrowserOrder(
                        `${fresh.length} Yeni Uygulama Siparişi!`,
                        `${latest.id} · ₺${Number(latest.total || 0).toFixed(2)} (${latest.type === 'pickup' ? 'Gel Al' : 'Paket Servis'})`,
                        `app-order-${latest.id}`,
                    );
                }
            }
            appOrdersLoadedOnceRef.current = true;
            appOrdersRef.current = nextOrders;
            setAppOrders(nextOrders);
            setAppOrdersInfo({ stats: data.stats, serverTime: data.serverTime });
            setAppOrdersError(null);
            setAppAuthNeeded(false);
        } catch {
            setAppOrdersError('Uygulama sunucusuna bağlanılamadı.');
        } finally {
            setAppOrdersLoading(false);
        }
    };

    const updateAppOrder = async (id: string, status: string) => {
        // İyimser güncelleme: panel anında tepki verir.
        setAppOrders((prev) => prev.map((o) => (o.id === id ? { ...o, status } : o)));
        try {
            const res = DIRECT_APP_API
                ? await fetch(`${DIRECT_APP_API}/api/admin/orders/${encodeURIComponent(id)}/status`, {
                    method: 'PATCH',
                    headers: directHeaders(true),
                    body: JSON.stringify({ status }),
                })
                : await fetch('/api/app-orders', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id, status }),
                });
            if (res.status === 401 && DIRECT_APP_API) {
                handleDirectUnauthorized();
                return;
            }
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                alert(data?.message || data?.error || 'Durum güncellenemedi.');
            }
            fetchAppOrders();
        } catch {
            alert('Sunucuya ulaşılamadı.');
            fetchAppOrders();
        }
    };

    const anonymizeAppOrder = async (id: string) => {
        if (!confirm('Bu siparişteki ad, telefon ve adres bilgileri kalıcı olarak silinsin mi?')) return;
        try {
            const res = DIRECT_APP_API
                ? await fetch(`${DIRECT_APP_API}/api/admin/orders/${encodeURIComponent(id)}/anonymize`, {
                    method: 'POST',
                    headers: directHeaders(true),
                    body: JSON.stringify({}),
                })
                : await fetch('/api/app-orders', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id, action: 'anonymize' }),
                });
            if (res.status === 401 && DIRECT_APP_API) {
                handleDirectUnauthorized();
                return;
            }
            if (!res.ok) alert('İşlem başarısız.');
            fetchAppOrders();
        } catch {
            alert('Sunucuya ulaşılamadı.');
        }
    };

    const deleteAppOrder = async (id: string) => {
        if (!confirm('Bu sipariş kaydı geçmişten ve sunucudan kalıcı olarak silinsin mi?')) return;
        try {
            const res = DIRECT_APP_API
                ? await fetch(`${DIRECT_APP_API}/api/admin/orders/${encodeURIComponent(id)}`, {
                    method: 'DELETE',
                    headers: directHeaders(false),
                })
                : await fetch(`/api/app-orders?id=${encodeURIComponent(id)}`, {
                    method: 'DELETE',
                });
            if (res.status === 401 && DIRECT_APP_API) {
                handleDirectUnauthorized();
                return;
            }
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                alert(data?.message || data?.error || 'Kayıt silinemedi.');
                return;
            }
            setAppOrders((prev) => prev.filter((o) => o.id !== id));
            fetchAppOrders();
        } catch {
            alert('Sunucuya ulaşılamadı.');
        }
    };

    const cleanupFinishedAppOrders = async () => {
        if (!confirm('Teslim edilmiş, iptal edilmiş ve verisi silinmiş tüm geçmiş kayıtları kalıcı olarak silmek istiyor musunuz? (Aktif siparişlere dokunulmaz)')) return;
        try {
            const res = DIRECT_APP_API
                ? await fetch(`${DIRECT_APP_API}/api/admin/orders?scope=finished`, {
                    method: 'DELETE',
                    headers: directHeaders(false),
                })
                : await fetch('/api/app-orders?scope=finished', {
                    method: 'DELETE',
                });
            if (res.status === 401 && DIRECT_APP_API) {
                handleDirectUnauthorized();
                return;
            }
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                alert(data?.message || data?.error || 'Temizlik yapılamadı.');
                return;
            }
            setAppOrdersPage(1);
            flashAppMsg(`🗑️ ${data?.deleted ?? 0} geçmiş kayıt kalıcı olarak silindi.`);
            fetchAppOrders();
        } catch {
            alert('Sunucuya ulaşılamadı.');
        }
    };

    const fetchAppAdmin = async () => {
        if (DIRECT_APP_API && !getAppToken()) {
            setAppAuthNeeded(true);
            return;
        }
        setAppAdminLoading(true);
        try {
            let menu: any = null;
            let settings: any = null;
            let system: any = null;
            if (DIRECT_APP_API) {
                const menuHeaders = {
                    ...directHeaders(false),
                    ...(appMenuEtagRef.current ? { 'If-None-Match': appMenuEtagRef.current } : {}),
                };
                const [menuRes, settingsRes] = await Promise.all([
                    fetch(`${DIRECT_APP_API}/api/admin/menu`, { cache: 'no-store', headers: menuHeaders }),
                    fetch(`${DIRECT_APP_API}/api/admin/settings`, { cache: 'no-store', headers: directHeaders(false) }),
                ]);
                if (menuRes.status === 401 || settingsRes.status === 401) {
                    handleDirectUnauthorized();
                    return;
                }
                if ((menuRes.status !== 304 && !menuRes.ok) || !settingsRes.ok) return;
                const nextEtag = menuRes.headers.get('etag');
                if (nextEtag) appMenuEtagRef.current = nextEtag;
                const [menuJson, settingsJson] = await Promise.all([
                    menuRes.status === 304 ? Promise.resolve(null) : menuRes.json(),
                    settingsRes.json(),
                ]);
                menu = menuJson;
                settings = settingsJson?.settings;
                system = settingsJson?.system;
            } else {
                const res = await fetch('/api/app-admin', { cache: 'no-store' });
                if (res.status === 401) { setIsAuthenticated(false); return; }
                if (!res.ok) return;
                const data = await res.json();
                menu = data?.menu;
                settings = data?.settings;
                system = data?.system;
            }
            if (menu) {
                setAppBranchDraft(menu.restaurant || null);
                setAppMenuDraft({
                    categories: Array.isArray(menu.categories) ? menu.categories : [],
                    products: Array.isArray(menu.products) ? menu.products : [],
                    campaigns: Array.isArray(menu.campaigns) ? menu.campaigns : [],
                });
            }
            if (settings) setAppSettingsDraft(settings);
            if (system) setAppSystemInfo(system);
        } catch {
            // ağ hatası
        } finally {
            setAppAdminLoading(false);
        }
    };

    const flashAppMsg = (text: string) => {
        setAppAdminMsg(text);
        setTimeout(() => setAppAdminMsg(null), 4000);
    };

    const callAppAdminAction = async (
        action: 'update_restaurant' | 'update_menu' | 'update_settings' | 'purge',
        payload: unknown,
    ) => {
        if (!DIRECT_APP_API) {
            return fetch('/api/app-admin', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action, payload }),
            });
        }
        const routeMap: Record<typeof action, { path: string; method: 'PUT' | 'POST' }> = {
            update_restaurant: { path: '/api/admin/restaurant', method: 'PUT' },
            update_menu: { path: '/api/admin/menu', method: 'PUT' },
            update_settings: { path: '/api/admin/settings', method: 'PUT' },
            purge: { path: '/api/admin/purge', method: 'POST' },
        };
        const target = routeMap[action];
        const res = await fetch(`${DIRECT_APP_API}${target.path}`, {
            method: target.method,
            headers: directHeaders(true),
            body: JSON.stringify(payload ?? {}),
        });
        if (res.status === 401) handleDirectUnauthorized();
        return res;
    };

    const isValidTimeHHMM = (value: string) => /^([01]\d|2[0-3]):([0-5]\d)$/.test(String(value || '').trim());

    const saveAppRestaurant = async () => {
        if (!appBranchDraft) return;
        const openTime = String(appBranchDraft.hours?.open || '').trim();
        const closeTime = String(appBranchDraft.hours?.close || '').trim();
        if (!isValidTimeHHMM(openTime) || !isValidTimeHHMM(closeTime)) {
            setAppBranchError('Açılış ve kapanış saatlerini 24 saat biçiminde seçin (örn. 10:00 ve 23:00).');
            return;
        }
        setAppBranchError(null);
        setAppAdminSaving(true);
        try {
            const payload = {
                ...appBranchDraft,
                hours: { open: openTime, close: closeTime },
                deliveryFee: Math.max(0, Number(appBranchDraft.deliveryFee) || 0),
                minOrder: Math.max(0, Number(appBranchDraft.minOrder) || 0),
                freeDeliveryOver: Math.max(0, Number(appBranchDraft.freeDeliveryOver) || 0),
                pickupReadyMinutes: Math.min(120, Math.max(5, Math.round(Number(appBranchDraft.pickupReadyMinutes) || 20))),
            };
            const res = await callAppAdminAction('update_restaurant', payload);
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setAppBranchError(data?.message || data?.error || 'Şube ayarları kaydedilemedi.');
            } else {
                if (data?.restaurant) {
                    setAppBranchDraft({
                        ...data.restaurant,
                        orderEmail: data.restaurant.orderEmail ?? appBranchDraft.orderEmail ?? '',
                    });
                }
                flashAppMsg('✅ Şube ayarları kaydedildi! Uygulama kısa sürede güncellenir.');
            }
        } catch {
            setAppBranchError('Sunucuya ulaşılamadı.');
        } finally {
            setAppAdminSaving(false);
        }
    };

    const slugifyAppId = (val: string) =>
        normalizeText(String(val || ''))
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 48) || `item-${Math.random().toString(36).slice(2, 7)}`;

    const handleAddAppCategory = () => {
        if (!appMenuDraft) return;
        const cleanName = newCategoryName.trim().slice(0, 60);
        if (cleanName.length < 2) {
            alert('Kategori adı en az 2 karakter olmalıdır.');
            return;
        }
        let id = slugifyAppId(cleanName);
        if (appMenuDraft.categories.some((c: any) => c.id === id)) {
            id = `${id}-${appMenuDraft.categories.length + 1}`.slice(0, 48);
        }
        const nextCat = {
            id,
            name: cleanName,
            shortName: cleanName.slice(0, 24),
            image: '/images/kebaplar.jpg',
            icon: 'restaurant',
            order: appMenuDraft.categories.length + 1,
            active: true,
        };
        setAppMenuDraft({
            ...appMenuDraft,
            categories: [...appMenuDraft.categories, nextCat],
        });
        setNewCategoryName('');
        setAddingCategoryOpen(false);
    };

    const handleAddAppProduct = (categoryId: string) => {
        if (!appMenuDraft) return;
        let baseId = slugifyAppId(`urun-${Date.now().toString(36).slice(-4)}`);
        while (appMenuDraft.products.some((p: any) => p.id === baseId)) {
            baseId = `${baseId}-1`;
        }
        const newProd = {
            id: baseId,
            categoryId,
            name: 'Yeni Ürün',
            description: '',
            price: 100,
            oldPrice: null,
            image: '/images/adana.jpg',
            badge: null,
            prepMinutes: 20,
            calories: null,
            spicy: false,
            featured: false,
            active: true,
            extras: [],
            removals: [],
        };
        setAppMenuDraft({
            ...appMenuDraft,
            products: [newProd, ...appMenuDraft.products],
        });
        setExpandedAppProductId(baseId);
    };

    const handleDeleteAppProduct = (prod: any) => {
        if (!appMenuDraft) return;
        if (!confirm(`"${prod.name}" ürününü uygulama menüsünden kaldırmak istiyor musunuz? (Kaydet butonuna basınca kalıcı olur)`)) return;
        setAppMenuDraft({
            ...appMenuDraft,
            products: appMenuDraft.products.filter((p: any) => p.id !== prod.id),
            campaigns: appMenuDraft.campaigns.filter((camp: any) => !(camp.type === 'product' && camp.targetId === prod.id)),
        });
        if (expandedAppProductId === prod.id) setExpandedAppProductId(null);
    };

    const handleDeleteAppCategory = (cat: any) => {
        if (!appMenuDraft) return;
        if (appMenuDraft.categories.length <= 1) {
            alert('En az bir kategori kalmalıdır.');
            return;
        }
        const catProducts = appMenuDraft.products.filter((p: any) => p.categoryId === cat.id);
        const deletedProductIds = new Set(catProducts.map((p: any) => p.id));
        const msg = catProducts.length > 0
            ? `"${cat.name}" kategorisi ve içindeki ${catProducts.length} ürün kaldırılsın mı? (Kaydet deyince uygulanır)`
            : `"${cat.name}" kategorisi silinsin mi?`;
        if (!confirm(msg)) return;
        setAppMenuDraft({
            ...appMenuDraft,
            categories: appMenuDraft.categories.filter((c: any) => c.id !== cat.id),
            products: appMenuDraft.products.filter((p: any) => p.categoryId !== cat.id),
            campaigns: appMenuDraft.campaigns.filter(
                (camp: any) =>
                    !(camp.type === 'category' && camp.targetId === cat.id) &&
                    !(camp.type === 'product' && deletedProductIds.has(camp.targetId)),
            ),
        });
    };

    const moveAppCategory = (catIndex: number, dir: -1 | 1) => {
        if (!appMenuDraft) return;
        const cats = [...appMenuDraft.categories];
        const targetIndex = catIndex + dir;
        if (targetIndex < 0 || targetIndex >= cats.length) return;
        const [moved] = cats.splice(catIndex, 1);
        cats.splice(targetIndex, 0, moved);
        setAppMenuDraft({
            ...appMenuDraft,
            categories: cats.map((c: any, idx: number) => ({ ...c, order: idx + 1 })),
        });
    };

    const saveAppMenu = async (overrideMenu?: { categories: any[]; products: any[]; campaigns: any[] }) => {
        const payload = overrideMenu ?? appMenuDraft;
        if (!payload) return;
        const badCategory = payload.categories.find((c: any) => String(c?.name || '').trim().length < 2);
        if (badCategory) {
            alert('Lütfen tüm kategoriler için en az 2 karakterlik geçerli bir ad girin.');
            return;
        }
        const badProduct = payload.products.find(
            (p: any) => String(p?.name || '').trim().length < 2 || !Number.isFinite(Number(p?.price)) || Number(p?.price) <= 0,
        );
        if (badProduct) {
            setExpandedAppProductId(badProduct.id);
            alert(`"${badProduct.name || 'İsimsiz Ürün'}" için geçerli ürün adı (en az 2 harf) ve 0'dan büyük fiyat girin.`);
            return;
        }
        setAppAdminSaving(true);
        try {
            const res = await callAppAdminAction('update_menu', payload);
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                alert(data?.message || data?.error || 'Uygulama menüsü kaydedilemedi.');
            } else {
                await fetchAppAdmin();
                flashAppMsg('✅ Uygulama menüsü kaydedildi!');
            }
        } catch {
            alert('Sunucuya ulaşılamadı.');
        } finally {
            setAppAdminSaving(false);
        }
    };

    const syncFromWebMenu = async () => {
        if (!menuData || !appMenuDraft) return;
        if (!confirm('sbaspava.com QR menüsündeki fiyatlar ve aktif ürünler mobil uygulama menüsüne aktarılsın mı?')) return;
        const slugify = (val: string) =>
            normalizeText(String(val || ''))
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '')
                .slice(0, 48) || `item-${Math.random().toString(36).slice(2, 7)}`;

        const nextCategories = appMenuDraft.categories.map((c: any) => ({ ...c }));
        const nextProducts = appMenuDraft.products.map((p: any) => ({ ...p }));
        const catByNorm = new Map<string, any>();
        for (const c of nextCategories) {
            catByNorm.set(normalizeText(c.id), c);
            catByNorm.set(normalizeText(c.name), c);
        }
        const prodByNorm = new Map<string, number>();
        nextProducts.forEach((p: any, idx: number) => {
            prodByNorm.set(normalizeText(p.name), idx);
        });

        let updatedCount = 0;
        let addedCount = 0;

        for (const catKey of Object.keys(menuData)) {
            const webCat = menuData[catKey];
            if (!webCat || !Array.isArray(webCat.items)) continue;
            let appCat = catByNorm.get(normalizeText(catKey)) || catByNorm.get(normalizeText(webCat.title || ''));
            if (!appCat) {
                const newId = slugify(catKey || webCat.title);
                appCat = {
                    id: newId,
                    name: webCat.title || catKey,
                    shortName: (webCat.title || catKey).slice(0, 24),
                    image: '/images/kebaplar.jpg',
                    icon: 'restaurant',
                    order: nextCategories.length + 1,
                    active: true,
                };
                nextCategories.push(appCat);
                catByNorm.set(normalizeText(newId), appCat);
            }

            for (const item of webCat.items) {
                const priceNum = Number(String(item.price ?? '').replace(',', '.'));
                const hasValidPrice = Number.isFinite(priceNum) && priceNum > 0;
                const existingIdx = prodByNorm.get(normalizeText(item.name || ''));
                if (existingIdx !== undefined) {
                    const current = nextProducts[existingIdx];
                    nextProducts[existingIdx] = {
                        ...current,
                        price: hasValidPrice ? Math.round(priceNum * 100) / 100 : current.price,
                        description: item.desc ? String(item.desc).slice(0, 290) : current.description,
                        image: item.image || current.image,
                        active: !item.isHidden,
                    };
                    updatedCount += 1;
                } else if (hasValidPrice && !item.isHidden) {
                    const id = slugify(item.name);
                    if (!nextProducts.some((p: any) => p.id === id)) {
                        nextProducts.push({
                            id,
                            categoryId: appCat.id,
                            name: item.name,
                            description: String(item.desc || '').slice(0, 290),
                            price: Math.round(priceNum * 100) / 100,
                            oldPrice: null,
                            image: item.image || '/images/adana.jpg',
                            badge: null,
                            prepMinutes: 20,
                            calories: null,
                            spicy: false,
                            featured: false,
                            active: true,
                            extras: [],
                            removals: [],
                        });
                        prodByNorm.set(normalizeText(item.name), nextProducts.length - 1);
                        addedCount += 1;
                    }
                }
            }
        }

        const merged = { ...appMenuDraft, categories: nextCategories, products: nextProducts };
        setAppMenuDraft(merged);
        await saveAppMenu(merged);
        flashAppMsg(`✅ sbaspava.com menüsü eşitlendi (${updatedCount} güncellendi, ${addedCount} yeni ürün eklendi).`);
    };

    const saveAppRetention = async () => {
        if (!appSettingsDraft) return;
        setAppAdminSaving(true);
        try {
            const res = await callAppAdminAction('update_settings', {
                retentionHours: appSettingsDraft.retentionHours,
                orderEmail: appSettingsDraft.orderEmail,
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) alert(data?.message || data?.error || 'Ayarlar kaydedilemedi.');
            else {
                if (data?.settings) setAppSettingsDraft(data.settings);
                flashAppMsg('✅ KVKK saklama ayarları kaydedildi!');
            }
        } catch {
            alert('Sunucuya ulaşılamadı.');
        } finally {
            setAppAdminSaving(false);
        }
    };

    const purgeAppPersonalData = async () => {
        if (!confirm('Teslim edilmiş veya süresi dolmuş siparişlerdeki tüm bekleyen kişisel veriler hemen silinsin mi?')) return;
        setAppAdminSaving(true);
        try {
            const res = await callAppAdminAction('purge', {});
            const data = await res.json().catch(() => ({}));
            if (!res.ok) alert(data?.message || data?.error || 'Temizlik yapılamadı.');
            else {
                await fetchAppAdmin();
                await fetchAppOrders();
                flashAppMsg(`✅ Temizlik tamamlandı (${data?.deleted ?? 0} kayıt anonimleştirildi).`);
            }
        } catch {
            alert('Sunucuya ulaşılamadı.');
        } finally {
            setAppAdminSaving(false);
        }
    };

    useEffect(() => {
        if (typeof window !== 'undefined' && 'Notification' in window) {
            setBrowserNotifPermission(Notification.permission);
        }
    }, []);

    useEffect(() => {
        if (!isAuthenticated) return;
        fetchAppOrders();
        // Arka plan sekmesinde tarayıcı normal setInterval'ı yavaşlattığı için Web Worker zamanlayıcı + focus/visibility yenilemesi kullan.
        const intervalMs = activeTab === 'app' ? 10000 : 15000;
        let worker: Worker | null = null;
        let fallbackTimer: ReturnType<typeof setInterval> | null = null;
        if (typeof Worker !== 'undefined') {
            try {
                const blob = new Blob([`setInterval(() => postMessage(1), ${intervalMs});`], { type: 'application/javascript' });
                const blobUrl = URL.createObjectURL(blob);
                worker = new Worker(blobUrl);
                URL.revokeObjectURL(blobUrl);
                worker.onmessage = () => fetchAppOrders();
            } catch {
                fallbackTimer = setInterval(() => fetchAppOrders(), intervalMs);
            }
        } else {
            fallbackTimer = setInterval(() => fetchAppOrders(), intervalMs);
        }
        const onWake = () => {
            if (!document.hidden) {
                fetchAppOrders();
                if (typeof window !== 'undefined' && 'Notification' in window) {
                    setBrowserNotifPermission(Notification.permission);
                }
            }
        };
        document.addEventListener('visibilitychange', onWake);
        window.addEventListener('focus', onWake);
        return () => {
            worker?.terminate();
            if (fallbackTimer) clearInterval(fallbackTimer);
            document.removeEventListener('visibilitychange', onWake);
            window.removeEventListener('focus', onWake);
        };
    }, [activeTab, isAuthenticated]);

    useEffect(() => {
        if (addingToTable) fetchOrderStats();
    }, [addingToTable]);

    useEffect(() => {
        if (activeTab === 'feedbacks') fetchFeedbacks();
        if ((activeTab === 'app' || activeTab === 'settings') && isAuthenticated) fetchAppAdmin();
    }, [activeTab, isAuthenticated]);

    // QZ Tray: Load script and auto-connect
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const savedPrinter = localStorage.getItem('qz_printer');
        const savedBusiness = localStorage.getItem('qz_business');
        const savedMethod = localStorage.getItem('preferred_print_method') as 'serial' | 'qz';
        if (savedPrinter) setSelectedPrinter(savedPrinter);
        if (savedBusiness) setBusinessName(savedBusiness);
        if (savedMethod) setPrintMethod(savedMethod);

        if ('serial' in navigator) {
            (navigator as any).serial.getPorts().then(async (ports: any[]) => {
                if (ports && ports.length > 0) {
                    try {
                        const port = ports[0];
                        if (!port.readable && !port.writable) {
                            await port.open({ baudRate: 9600 });
                        }
                        serialPortRef.current = port;
                        setSerialStatus('connected');
                        port.addEventListener('disconnect', () => {
                            serialPortRef.current = null;
                            setSerialStatus('disconnected');
                        });
                    } catch (err) {
                        console.warn('Otomatik Web Serial bağlantı hatası:', err);
                    }
                }
            }).catch(() => {});
        }

        const setupQZSecurity = (qz: any) => {
            if (!qz || !qz.security) return;
            try {
                qz.security.setCertificatePromise((resolve: any, reject: any) => {
                    fetch('/api/qz/cert', { cache: 'no-store' })
                        .then(res => res.text())
                        .then(resolve)
                        .catch(() => resolve());
                });
                qz.security.setSignatureAlgorithm('SHA512');
                qz.security.setSignaturePromise((toSign: any) => {
                    return (resolve: any, reject: any) => {
                        fetch('/api/qz/sign', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ request: toSign })
                        })
                            .then(res => res.text())
                            .then(resolve)
                            .catch(() => resolve());
                    };
                });
            } catch (e) {}
        };

        const attemptConnect = (qz: any) => {
            if (!qz || !qz.websocket) return;
            qzRef.current = qz;
            if (qz.websocket.isActive()) {
                setQzStatus('connected');
                return;
            }
            setQzStatus('connecting');
            try {
                setupQZSecurity(qz);
                qz.websocket.connect({ retries: 1, delay: 0.5 }).then(() => {
                    setQzStatus('connected');
                }).catch(() => {});
            } catch (err) {}
        };

        if (!(window as any).qz) {
            // QZ Tray yalnızca gerektiğinde yüklenir: varsayılan yöntem seri
            // yazıcıdır. Her panel açılışında CDN'den betik indirmek ve
            // başarısız WebSocket bağlantıları denemek kaynak israfıdır.
            if (savedMethod !== 'qz') return;
            const script = document.createElement('script');
            script.src = 'https://cdn.jsdelivr.net/npm/qz-tray@2.2.4/qz-tray.js';
            script.onload = () => { attemptConnect((window as any).qz); };
            document.head.appendChild(script);
        } else {
            attemptConnect((window as any).qz);
        }

        // QZ Tray arka planda bağlandığında arayüzü otomatik yeşile çeviren kontrol.
        // 4 sn'de bir: gereksiz zamanlayıcı uyanmalarını azaltır.
        const interval = setInterval(() => {
            const qz = qzRef.current || (window as any).qz;
            if (qz && qz.websocket && qz.websocket.isActive()) {
                setQzStatus(prev => {
                    if (prev !== 'connected') {
                        setupQZSecurity(qz);
                        qz.printers.find().then((res: any) => {
                            const list: string[] = Array.isArray(res) ? res : (res ? [res] : []);
                            setQzPrinters(list);
                            if (list.length > 0 && !localStorage.getItem('qz_printer')) {
                                setSelectedPrinter(list[0]);
                                localStorage.setItem('qz_printer', list[0]);
                            }
                        }).catch(() => {});
                        return 'connected';
                    }
                    return prev;
                });
            }
        }, 4000);
        return () => clearInterval(interval);
    }, []);

    const fetchPrinters = async (qz: any) => {
        try {
            setQzErrorMsg('');
            if (qz && qz.security) {
                qz.security.setCertificatePromise((resolve: any, reject: any) => {
                    fetch('/api/qz/cert', { cache: 'no-store' }).then(res => res.text()).then(resolve).catch(() => resolve());
                });
                qz.security.setSignatureAlgorithm('SHA512');
                qz.security.setSignaturePromise((toSign: any) => (resolve: any, reject: any) => {
                    fetch('/api/qz/sign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request: toSign }) }).then(res => res.text()).then(resolve).catch(() => resolve());
                });
            }
            const result = await qz.printers.find();
            // QZ Tray bazen string, bazen array döner
            const list: string[] = Array.isArray(result) ? result : (result ? [result] : []);
            setQzPrinters(list);
            if (list.length > 0) {
                const saved = localStorage.getItem('qz_printer');
                const match = saved && list.includes(saved) ? saved : list[0];
                setSelectedPrinter(match);
                localStorage.setItem('qz_printer', match);
            }
        } catch (e: any) {
            const errStr = e?.message || e?.toString() || 'Yazıcı listesi alınamadı';
            console.error('Yazıcı listesi alınamadı:', e);
            setQzErrorMsg('Yazıcı listesi hatası: ' + errStr);
        }
    };

    /** QZ Tray betiğini gerektiğinde yükler (CDN'e yalnızca ilk bağlanmada gidilir). */
    const ensureQZLoaded = () => new Promise<any>((resolve) => {
        if ((window as any).qz) return resolve((window as any).qz);
        const existing = document.getElementById('qz-tray-script') as HTMLScriptElement | null;
        const script = existing ?? document.createElement('script');
        if (!existing) {
            script.id = 'qz-tray-script';
            script.src = 'https://cdn.jsdelivr.net/npm/qz-tray@2.2.4/qz-tray.js';
            document.head.appendChild(script);
        }
        script.addEventListener('load', () => resolve((window as any).qz));
        script.addEventListener('error', () => resolve(null));
    });

    const connectQZ = async () => {
        let qz = qzRef.current || (window as any).qz;
        if (!qz) {
            setQzStatus('connecting');
            qz = await ensureQZLoaded();
            if (!qz) {
                setQzStatus('error');
                setQzErrorMsg('QZ Tray kütüphanesi yüklenemedi. İnternet bağlantısını kontrol edin.');
                return;
            }
            qzRef.current = qz;
        }
        if (qz.websocket.isActive()) { setQzStatus('connected'); await fetchPrinters(qz); return; }
        setQzStatus('connecting');
        setQzErrorMsg('');
        try {
            if (qz && qz.security) {
                qz.security.setCertificatePromise((resolve: any, reject: any) => {
                    fetch('/api/qz/cert', { cache: 'no-store' }).then(res => res.text()).then(resolve).catch(() => resolve());
                });
                qz.security.setSignatureAlgorithm('SHA512');
                qz.security.setSignaturePromise((toSign: any) => (resolve: any, reject: any) => {
                    fetch('/api/qz/sign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request: toSign }) }).then(res => res.text()).then(resolve).catch(() => resolve());
                });
            }
            await qz.websocket.connect({ retries: 1, delay: 0.5 });
            setQzStatus('connected');
            await fetchPrinters(qz);
        } catch (e: any) {
            const errStr = e?.message || e?.toString() || 'Bilinmeyen bağlantı hatası';
            if (qz.websocket.isActive() || errStr.includes('already exists') || errStr.includes('already connected')) {
                setQzStatus('connected');
                await fetchPrinters(qz);
            } else {
                console.error('QZ Tray bağlantı hatası:', e);
                setQzStatus('error');
                setQzErrorMsg(errStr);
            }
        }
    };

    const disconnectQZ = async () => {
        const qz = qzRef.current || (window as any).qz;
        if (!qz) return;
        try { await qz.websocket.disconnect(); } catch {}
        setQzStatus('disconnected');
    };

    useEffect(() => {
        checkAuth();
    }, []);

    useEffect(() => {
        if (isAuthenticated) {
            fetchMenu();

            let cancelled = false;
            // İlk yükleme: ağ hatasında sonsuz spinner yerine birkaç kez dene.
            const loadInitial = async (attempt = 0) => {
                const data = await fetchAdminData(attempt > 0);
                if (cancelled) return;
                if (!data && attempt < 4) {
                    setTimeout(() => loadInitial(attempt + 1), 700 * (attempt + 1));
                }
            };
            loadInitial();
            
            // Pusher WebSocket Entegrasyonu
            const pusher = new Pusher('3e97c3f16351fdefca9e', {
                cluster: 'eu'
            });

            const channel = pusher.subscribe('admin-channel');
            channel.bind('new-order', async function(data: any) {
                // Yeni siparişte tam veri çek (nadir olduğu için kabul edilebilir).
                let db = await fetchAdminData(true);
                // Eşzamanlı bir poll yüzünden fetch atlandıysa kısa bekleyip tekrar dene.
                if (!db) {
                    await new Promise(r => setTimeout(r, 600));
                    db = await fetchAdminData(true);
                }
                // Canlı sunucu main branch'ta kaldıysa siparişler bekleyende kalır;
                // autoApprove açıksa front-end'den onayla.
                const autoApprove = (db?.settings ?? settingsRef.current)?.autoApprove;
                if (autoApprove && data?.orderId) {
                    await fetch('/api/admin', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ action: 'approve_order', orderId: data.orderId })
                    });
                    await fetchAdminData(true);
                }
            });

            // 'refresh-admin' kanalini dinleyip listeyi guncelle (debounce'lu)
            channel.bind('refresh-admin', function() {
                scheduleAdminRefresh();
            });

            // Check saved theme
            if (localStorage.getItem('theme') === 'dark') {
                setDarkMode(true);
            }
            if (localStorage.getItem('volume') !== null) {
                const parsedVol = parseFloat(localStorage.getItem('volume')!);
                if (Number.isFinite(parsedVol) && parsedVol >= 0 && parsedVol <= 1) {
                    setVolume(parsedVol);
                    volumeRef.current = parsedVol;
                }
            }
            const savedAlarmSound = localStorage.getItem('alarm_sound');
            const savedAlarmName = localStorage.getItem('alarm_sound_name');
            if (
                savedAlarmSound === '/order-alarm.wav' ||
                savedAlarmSound === '/notification.mp3' ||
                (savedAlarmSound && savedAlarmSound.startsWith('data:audio/'))
            ) {
                setAlarmSound(savedAlarmSound);
                alarmSoundRef.current = savedAlarmSound;
                if (savedAlarmSound.startsWith('data:audio/') && savedAlarmName) {
                    setCustomAlarmName(savedAlarmName);
                }
            }
            
            // Pusher tetiklemesi sessizce başarısız olabildiği için yedek yoklamayı
            // Web Worker zamanlayıcı ile arka planda da kesintisiz çalıştırıyoruz.
            let tableWorker: Worker | null = null;
            let fallbackInterval: ReturnType<typeof setInterval> | null = null;
            if (typeof Worker !== 'undefined') {
                try {
                    const blob = new Blob([`setInterval(() => postMessage(1), 15000);`], { type: 'application/javascript' });
                    const blobUrl = URL.createObjectURL(blob);
                    tableWorker = new Worker(blobUrl);
                    URL.revokeObjectURL(blobUrl);
                    tableWorker.onmessage = () => fetchAdminData();
                } catch {
                    fallbackInterval = setInterval(() => fetchAdminData(), 15000);
                }
            } else {
                fallbackInterval = setInterval(() => fetchAdminData(), 15000);
            }

            const onVisibilityChange = () => {
                if (!document.hidden) fetchAdminData();
            };
            document.addEventListener('visibilitychange', onVisibilityChange);
            window.addEventListener('focus', onVisibilityChange);

            return () => {
                cancelled = true;
                tableWorker?.terminate();
                if (fallbackInterval) clearInterval(fallbackInterval);
                document.removeEventListener('visibilitychange', onVisibilityChange);
                window.removeEventListener('focus', onVisibilityChange);
                if (adminDebounceRef.current) clearTimeout(adminDebounceRef.current);
                pusher.unsubscribe('admin-channel');
            };
        }
    }, [isAuthenticated]);

    const toggleDarkMode = () => {
        const newMode = !darkMode;
        setDarkMode(newMode);
        localStorage.setItem('theme', newMode ? 'dark' : 'light');
    };

    const handleCategoryTitleChange = (categoryKey: string, newTitle: string) => {
        const newData = { ...menuData };
        newData[categoryKey].title = newTitle;
        setMenuData(newData);
    };

    const handleItemNameChange = (categoryKey: string, itemIndex: number, newName: string) => {
        const newData = { ...menuData };
        newData[categoryKey].items[itemIndex].name = newName;
        setMenuData(newData);
    };

    const handleItemDescChange = (categoryKey: string, itemIndex: number, newDesc: string) => {
        const newData = { ...menuData };
        newData[categoryKey].items[itemIndex].desc = newDesc;
        setMenuData(newData);
    };

    const handlePriceChange = (categoryKey: string, itemIndex: number, newPrice: string) => {
        const newData = { ...menuData };
        newData[categoryKey].items[itemIndex].price = newPrice;
        setMenuData(newData);
    };

    const handleToggleOneHalf = (categoryKey: string, itemIndex: number, newValue: boolean) => {
        const newData = { ...menuData };
        newData[categoryKey].items[itemIndex].allowOneHalf = newValue;
        setMenuData(newData);
    };

    const handleToggleSpicyOption = (categoryKey: string, itemIndex: number, newValue: boolean) => {
        const newData = { ...menuData };
        newData[categoryKey].items[itemIndex].askSpicy = newValue;
        setMenuData(newData);
    };

    const handleToggleDurumOption = (categoryKey: string, itemIndex: number, newValue: boolean) => {
        const newData = { ...menuData };
        newData[categoryKey].items[itemIndex].askDurum = newValue;
        setMenuData(newData);
    };

    const handleAddCategory = () => {
        const title = prompt('Yeni kategori adı (Örn: İçecekler)');
        if (!title) return;
        const key = title.toLowerCase().replace(/[^a-z0-9ğüşöçi]/g, '');
        if (menuData[key]) return alert('Bu kategori anahtarı zaten kullanılıyor!');
        setMenuData({ ...menuData, [key]: { title, items: [] } });
    };

    const handleAddItem = (categoryKey: string) => {
        const name = prompt('Yemek adı');
        if (!name) return;
        const desc = prompt('Açıklaması (İsteğe bağlı)');
        const price = prompt('Fiyat (İsteğe bağlı)');
        
        const newData = { ...menuData };
        newData[categoryKey].items.push({ name, desc: desc || '', price: price || '', allowOneHalf: false });
        setMenuData(newData);
    };

    const handleToggleShortcut = (categoryKey: string, itemIndex: number, newValue: boolean) => {
        const newData = { ...menuData };
        newData[categoryKey].items[itemIndex].isShortcut = newValue;
        setMenuData(newData);
    };

    const handleToggleHidden = (categoryKey: string, itemIndex: number, newValue: boolean) => {
        const newData = { ...menuData };
        newData[categoryKey].items[itemIndex].isHidden = newValue;
        setMenuData(newData);
    };
    
    const compressImageForUpload = async (file: File): Promise<File | Blob> => {
        if (
            typeof window === 'undefined' ||
            typeof document === 'undefined' ||
            file.size < 90 * 1024 ||
            file.type === 'image/gif' ||
            file.type === 'image/svg+xml'
        ) {
            return file;
        }
        try {
            const bitmapUrl = URL.createObjectURL(file);
            try {
                const img = await new Promise<HTMLImageElement>((resolve, reject) => {
                    const el = new Image();
                    el.onload = () => resolve(el);
                    el.onerror = reject;
                    el.src = bitmapUrl;
                });
                const maxEdge = 960;
                const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || maxEdge, img.naturalHeight || maxEdge));
                const targetW = Math.max(1, Math.round((img.naturalWidth || maxEdge) * scale));
                const targetH = Math.max(1, Math.round((img.naturalHeight || maxEdge) * scale));
                const canvas = document.createElement('canvas');
                canvas.width = targetW;
                canvas.height = targetH;
                const ctx = canvas.getContext('2d');
                if (!ctx) return file;
                ctx.drawImage(img, 0, 0, targetW, targetH);

                const tryEncode = (mime: string, q: number) =>
                    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, q));

                const webpBlob = await tryEncode('image/webp', 0.82);
                const jpegBlob = !webpBlob || webpBlob.size >= file.size ? await tryEncode('image/jpeg', 0.82) : null;
                const best =
                    webpBlob && webpBlob.size < file.size
                        ? webpBlob
                        : jpegBlob && jpegBlob.size < file.size
                          ? jpegBlob
                          : null;
                if (!best) return file;
                const ext = best.type === 'image/webp' ? 'webp' : 'jpg';
                const baseName = file.name.replace(/\.[^.]+$/, '') || 'menu-image';
                return new File([best], `${baseName}.${ext}`, { type: best.type });
            } finally {
                URL.revokeObjectURL(bitmapUrl);
            }
        } catch {
            return file;
        }
    };

    const uploadImageToImgbb = async (uploadKey: string, file: File): Promise<string | null> => {
        if (!file) return null;
        setUploadingImage(uploadKey);

        try {
            const optimized = await compressImageForUpload(file);
            const formData = new FormData();
            formData.append('image', optimized);

            const res = await fetch('https://api.imgbb.com/1/upload?key=934ed831ffbaef0dc38e4bea721370fb', {
                method: 'POST',
                body: formData
            });
            const data = await res.json();

            if (data.success && data.data?.url) {
                return data.data.url as string;
            }
            alert('Fotoğraf yüklenemedi: ' + (data.error?.message || 'Bilinmeyen hata'));
            return null;
        } catch (e) {
            console.error(e);
            alert('Fotoğraf yüklenirken bir hata oluştu.');
            return null;
        } finally {
            setUploadingImage(null);
        }
    };

    const handleImageUpload = async (categoryKey: string, itemIndex: number, file: File) => {
        const url = await uploadImageToImgbb(`${categoryKey}-${itemIndex}`, file);
        if (!url) return;
        const newData = { ...menuData };
        newData[categoryKey].items[itemIndex].image = url;
        setMenuData(newData);
    };

    const handleRemoveImage = (categoryKey: string, itemIndex: number) => {
        if (!confirm('Görseli kaldırmak istediğinize emin misiniz?')) return;
        const newData = { ...menuData };
        delete newData[categoryKey].items[itemIndex].image;
        setMenuData(newData);
    };

    const handleToggleShortcutQuick = async (categoryKey: string, itemIndex: number, newValue: boolean) => {
        const newData = { ...menuData };
        newData[categoryKey].items[itemIndex].isShortcut = newValue;
        setMenuData(newData);
        try {
            await fetch('/api/menu', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newData)
            });
        } catch (e) {
            console.error(e);
        }
    };

    const handleDeleteItem = (categoryKey: string, itemIndex: number) => {
        if (!confirm('Bu yemeği silmek istediğinize emin misiniz?')) return;
        const newData = { ...menuData };
        newData[categoryKey].items.splice(itemIndex, 1);
        setMenuData(newData);
    };

    const handleDeleteCategory = (categoryKey: string) => {
        if (!confirm('Tüm kategoriyi ve içindeki yemekleri silmek istediğinize emin misiniz?')) return;
        const newData = { ...menuData };
        delete newData[categoryKey];
        setMenuData(newData);
    };

    const moveItem = (categoryKey: string, index: number, direction: number) => {
        const newData = { ...menuData };
        const items = newData[categoryKey].items;
        if (index + direction >= 0 && index + direction < items.length) {
            const temp = items[index];
            items[index] = items[index + direction];
            items[index + direction] = temp;
            setMenuData(newData);
        }
    };

    const handleSaveMenu = async () => {
        setSaving(true);
        setMessage('');
        try {
            const res = await fetch('/api/menu', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(menuData)
            });
            if (res.ok) {
                setMessage('✅ Fiyatlar başarıyla kaydedildi!');
            } else {
                const json = await res.json().catch(() => ({}));
                setMessage(`❌ ${json?.message || json?.error || 'Kaydedilemedi. Lütfen tekrar deneyin.'}`);
            }
        } catch (error) {
            setMessage('❌ Sunucuya ulaşılamadı.');
        }
        setSaving(false);
        setTimeout(() => setMessage(''), 4000);
    };

    const handleAction = async (action: string, data: any): Promise<boolean> => {
        try {
            const res = await fetch('/api/admin', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action, ...data })
            });
            const json = await res.json().catch(() => ({} as any));
            if (!res.ok || json?.error) {
                alert(json?.message || json?.error || 'İşlem kaydedilemedi. Lütfen tekrar deneyin.');
                // Veriyi yine de tazele (başka bir sekme değiştirmiş olabilir).
                await fetchAdminData(true);
                return false;
            }
            await fetchAdminData(true);
            return true;
        } catch (e) {
            console.error('handleAction error:', e);
            alert('Bağlantı hatası. İşlem kaydedilemedi.');
            return false;
        }
    };

    const connectSerialPort = async () => {
        try {
            setSerialErrorMsg('');
            setSerialStatus('connecting');
            if (!('serial' in navigator)) {
                throw new Error('Tarayıcınız Web Serial desteği sunmuyor! Lütfen Google Chrome veya Microsoft Edge kullanın.');
            }
            const port = await (navigator as any).serial.requestPort();
            await port.open({ baudRate: serialBaudRate || 9600 });
            serialPortRef.current = port;
            setSerialStatus('connected');
            localStorage.setItem('preferred_print_method', 'serial');
            setPrintMethod('serial');

            port.addEventListener('disconnect', () => {
                serialPortRef.current = null;
                setSerialStatus('disconnected');
            });
        } catch (e: any) {
            console.error('Serial port error:', e);
            if (e?.name !== 'NotFoundError') {
                setSerialErrorMsg(e?.message || e?.toString() || 'Bağlantı hatası');
                setSerialStatus('error');
            } else {
                setSerialStatus('disconnected');
            }
        }
    };

    const disconnectSerialPort = async () => {
        try {
            if (serialPortRef.current) {
                await serialPortRef.current.close();
                serialPortRef.current = null;
            }
        } catch (e) {
            console.error(e);
        }
        setSerialStatus('disconnected');
    };

    const printWithQZTray = async (tableId: string, items: any, orderId: string, note?: string) => {
        const isSerial = printMethod === 'serial' || (serialPortRef.current && qzStatus !== 'connected');
        const qz = qzRef.current || (window as any).qz;
        const printer = selectedPrinter || localStorage.getItem('qz_printer') || '';
        if (!isSerial) {
            if (!qz) { console.error('QZ Tray yüklü değil.'); return; }
            if (!qz.websocket.isActive()) {
                console.warn('QZ Tray bağlı değil, yazdırma atlandı.');
                return;
            }
            if (!printer) {
                if (orderId === 'TEST' || orderId === 'MANUEL' || orderId === 'ADİSYON') {
                    alert('Lütfen Ayarlar > Yazıcı bölümünden bir yazıcı seçin veya elle girin.');
                } else {
                    console.warn('Yazıcı seçilmediği için arka planda otomatik yazdırma atlandı.');
                }
                return;
            }
        }

        const ESC = '\x1B';
        const GS  = '\x1D';
        const LF  = '\n';
        const BOLD_ON  = ESC + 'E\x01';
        const BOLD_OFF = ESC + 'E\x00';
        const BIG_ON   = GS  + '!\x11'; // double width + height
        const BIG_OFF  = GS  + '!\x00';
        const CENTER   = ESC + 'a\x01';
        const LEFT     = ESC + 'a\x00';
        const CUT      = GS  + 'V\x42\x00';
        const LINE_WIDTH = 32; // 58mm yazıcılar için güvenli genişlik
        const SEP      = '-'.repeat(LINE_WIDTH) + LF;

        const normalizeForPrinter = (text: string) => {
            return text
                .replace(/ğ/g, 'g').replace(/Ğ/g, 'G')
                .replace(/ü/g, 'u').replace(/Ü/g, 'U')
                .replace(/ş/g, 's').replace(/Ş/g, 'S')
                .replace(/ı/g, 'i').replace(/İ/g, 'I')
                .replace(/ö/g, 'o').replace(/Ö/g, 'O')
                .replace(/ç/g, 'c').replace(/Ç/g, 'C');
        };

        const biz = normalizeForPrinter(businessName || localStorage.getItem('qz_business') || 'SB Aspava');
        const now = new Date();
        const timeStr = now.toLocaleString('tr-TR', { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit' });
        const total = items.reduce((s: number, i: any) => s + (i.price || 0) * i.qty, 0);

        let lines: string[] = [];
        lines.push(CENTER);
        lines.push(BIG_ON + BOLD_ON + biz + BOLD_OFF + BIG_OFF + LF);
        lines.push(BOLD_ON + 'MASA ' + tableId + BOLD_OFF + LF);
        lines.push(timeStr + LF);
        if (orderId === 'ADİSYON') {
            lines.push(BOLD_ON + '--- GENEL ADISYON ---' + BOLD_OFF + LF);
        } else if (orderId !== 'MANUEL') {
            lines.push('Siparis #' + orderId + LF);
        }
        lines.push(CENTER);
        lines.push(SEP);
        items.forEach((item: any) => {
            const itemName = normalizeForPrinter(item.name);
            const itemTotal = ((item.price || 0) * item.qty).toFixed(2);
            lines.push(`${item.qty}x ${itemName} = ${itemTotal} TL` + LF);
            
            // Ürüne ait not varsa hemen altına yaz
            if (item.note && item.note.trim()) {
                const itemNote = normalizeForPrinter(item.note.trim());
                lines.push(`(${itemNote})` + LF);
            }
        });
        if (note) {
            const generalNote = normalizeForPrinter(note);
            lines.push(LF);
            lines.push(BOLD_ON + 'GENEL NOT: ' + BOLD_OFF + generalNote + LF);
        }
        lines.push(SEP);
        lines.push(CENTER + BOLD_ON + `TOPLAM: ${total.toFixed(2)} TL` + BOLD_OFF + LF);
        lines.push(LF + LF);
        lines.push(CUT);

        if (isSerial) {
            if (!serialPortRef.current) {
                if (orderId === 'TEST' || orderId === 'MANUEL' || orderId === 'ADİSYON') {
                    alert('Lütfen önce Ayarlar > Yazıcı bölümünden "🔌 USB/COM Yazıcıya Bağlan" butonuna basarak yazıcınızı bağlayın.');
                } else {
                    console.warn('Web Serial bağlı olmadığı için otomatik yazdırma atlandı.');
                }
                return;
            }
            try {
                const rawStr = lines.join('');
                const bytes = new Uint8Array(rawStr.length);
                for (let i = 0; i < rawStr.length; i++) {
                    bytes[i] = rawStr.charCodeAt(i) & 0xFF;
                }
                const writer = serialPortRef.current.writable.getWriter();
                await writer.write(bytes);
                writer.releaseLock();
                if (orderId === 'TEST') {
                    alert('Web Serial üzerinden test fişi başarıyla yazdırıldı! ✓');
                }
                return;
            } catch (e: any) {
                console.error('Web Serial yazdırma hatası:', e);
                const errStr = e?.message || e?.toString() || 'Yazdırma hatası';
                setSerialErrorMsg(errStr);
                setSerialStatus('error');
                if (orderId === 'TEST' || orderId === 'MANUEL' || orderId === 'ADİSYON') {
                    alert('Web Serial Yazdırma Hatası: ' + errStr);
                }
                return;
            }
        }

        const config = qz.configs.create(printer);
        const data = [{ type: 'raw', format: 'plain', data: lines.join('') }];
        try {
            if (qz && qz.security) {
                qz.security.setCertificatePromise((resolve: any, reject: any) => {
                    fetch('/api/qz/cert', { cache: 'no-store' }).then(res => res.text()).then(resolve).catch(() => resolve());
                });
                qz.security.setSignatureAlgorithm('SHA512');
                qz.security.setSignaturePromise((toSign: any) => (resolve: any, reject: any) => {
                    fetch('/api/qz/sign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request: toSign }) }).then(res => res.text()).then(resolve).catch(() => resolve());
                });
            }
            await qz.print(config, data);
        } catch (e: any) {
            const errStr = e?.message || e?.toString() || 'Bilinmeyen yazdırma hatası';
            console.error('QZ Tray yazdırma hatası:', e);
            setQzErrorMsg(`Yazdırma Hatası (${printer}): ${errStr}`);
            setQzStatus('error');
        }
    };

    // Eski lokal sunucu fonksiyonunu koru (artık kullanılmıyor ama referans için)
    const printToLocalServer = async (tableId: string, items: any, orderId: string) => {
        await printWithQZTray(tableId, items, orderId);
    };

    const printAppOrder = async (order: any) => {
        const isSerial = printMethod === 'serial' || (serialPortRef.current && qzStatus !== 'connected');
        const qz = qzRef.current || (window as any).qz;
        const printer = selectedPrinter || localStorage.getItem('qz_printer') || '';
        if (isSerial && !serialPortRef.current) {
            alert('Lütfen önce Ayarlar > Yazıcı bölümünden USB/COM yazıcıyı bağlayın.');
            return;
        }
        if (!isSerial && (!qz || !qz.websocket.isActive() || !printer)) {
            alert('Lütfen Ayarlar > Yazıcı bölümünden yazıcı bağlantısını kontrol edin.');
            return;
        }

        const ESC = '\x1B';
        const GS = '\x1D';
        const LF = '\n';
        const BOLD_ON = ESC + 'E\x01';
        const BOLD_OFF = ESC + 'E\x00';
        const BIG_ON = GS + '!\x11';
        const BIG_OFF = GS + '!\x00';
        const CENTER = ESC + 'a\x01';
        const LEFT = ESC + 'a\x00';
        const CUT = GS + 'V\x42\x00';
        const SEP = '-'.repeat(32) + LF;
        const norm = (text: string) =>
            String(text || '')
                .replace(/ğ/g, 'g').replace(/Ğ/g, 'G')
                .replace(/ü/g, 'u').replace(/Ü/g, 'U')
                .replace(/ş/g, 's').replace(/Ş/g, 'S')
                .replace(/ı/g, 'i').replace(/İ/g, 'I')
                .replace(/ö/g, 'o').replace(/Ö/g, 'O')
                .replace(/ç/g, 'c').replace(/Ç/g, 'C');

        const escPosQr = (payload: string, moduleSize = 6) => {
            const safe = String(payload || '');
            const storeLen = safe.length + 3;
            const pL = String.fromCharCode(storeLen & 0xff);
            const pH = String.fromCharCode((storeLen >> 8) & 0xff);
            const sizeChar = String.fromCharCode(Math.max(3, Math.min(10, moduleSize)));
            return (
                GS + '(k\x04\x00\x31\x41\x32\x00' + // QR Model 2
                GS + `(k\x03\x00\x31\x43${sizeChar}` + // Modul boyutu
                GS + '(k\x03\x00\x31\x45\x31' + // Hata duzeltme M
                GS + `(k${pL}${pH}\x31\x50\x30${safe}` + // Veriyi yukle
                GS + '(k\x03\x00\x31\x51\x30' // QR yazdir
            );
        };

        const biz = norm(businessName || localStorage.getItem('qz_business') || 'SB Aspava');
        const createdStr = new Date(order.createdAt).toLocaleString('tr-TR', {
            day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
        });
        const isDelivery = order.type === 'delivery';
        const lines: string[] = [
            CENTER,
            BIG_ON + BOLD_ON + biz + BOLD_OFF + BIG_OFF + LF,
            BOLD_ON + (isDelivery ? '*** PAKET SERVIS ***' : '*** GEL AL ***') + BOLD_OFF + LF,
            norm(`Siparis #${order.id}`) + LF,
            createdStr + LF,
            SEP,
            LEFT,
            BOLD_ON + norm(order.customer?.name || 'Isimsiz musteri') + BOLD_OFF + LF,
            ...(order.customer?.phone ? [norm(`Tel: ${formatPhone(order.customer.phone)}`) + LF] : []),
            ...(isDelivery
                ? [norm(`Adres: ${order.customer?.address || 'Adres silinmis'}`) + LF]
                : [norm(`Alim: ${order.customer?.pickupTime || order.pickupTime ? new Date(order.customer?.pickupTime || order.pickupTime).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : 'En kisa surede'}`) + LF]),
            SEP,
        ];

        for (const item of order.items || []) {
            const qty = Number(item.quantity ?? item.qty ?? 1);
            const lineTotal = Number(item.lineTotal ?? Number(item.price || 0) * qty).toFixed(2);
            lines.push(`${qty}x ${norm(item.name)} = ${lineTotal} TL` + LF);
            if (Array.isArray(item.extras) && item.extras.length > 0) {
                lines.push(norm(`  + ${item.extras.map((e: any) => e.name).join(', ')}`) + LF);
            }
            if (Array.isArray(item.removals) && item.removals.length > 0) {
                lines.push(norm(`  - ${item.removals.join(', ')} cikar`) + LF);
            }
            if (item.note) {
                lines.push(norm(`  (${item.note})`) + LF);
            }
        }

        if (order.note) {
            lines.push(LF + BOLD_ON + 'NOT: ' + BOLD_OFF + norm(order.note) + LF);
        }

        lines.push(SEP);
        lines.push(norm(`Odeme: ${paymentLabel(order.payment)}`) + LF);
        if (Number(order.discount) > 0 || order.promoCode || (isDelivery && Number(order.deliveryFee) > 0)) {
            lines.push(`Ara Toplam: ${Number(order.subtotal || 0).toFixed(2)} TL` + LF);
        }
        if (Number(order.discount) > 0) {
            const discTag = order.promoCode
                ? ` (${norm(order.promoCode)})`
                : order.type === 'pickup'
                    ? ' (Gel Al %10)'
                    : ' (Kampanya)';
            lines.push(norm(`Indirim${discTag}: -${Number(order.discount).toFixed(2)} TL`) + LF);
        } else if (order.promoCode) {
            lines.push(norm(`Kod: ${order.promoCode}`) + LF);
        }
        if (isDelivery && Number(order.deliveryFee) > 0) {
            lines.push(`Teslimat: ${Number(order.deliveryFee).toFixed(2)} TL` + LF);
        }
        lines.push(CENTER + BOLD_ON + `TOPLAM: ${Number(order.total || 0).toFixed(2)} TL` + BOLD_OFF + LF);

        const loc = order.customer?.location;
        const hasRawCoords =
            loc &&
            loc.latitude !== null &&
            loc.latitude !== undefined &&
            loc.latitude !== '' &&
            loc.longitude !== null &&
            loc.longitude !== undefined &&
            loc.longitude !== '';
        const lat = hasRawCoords ? Number(loc.latitude) : NaN;
        const lng = hasRawCoords ? Number(loc.longitude) : NaN;
        if (isDelivery && Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
            const coord = `${lat.toFixed(6)},${lng.toFixed(6)}`;
            const mapUrl = `https://maps.google.com/?q=${coord}`;
            const distLabel = typeof order.distanceKm === 'number' ? ` (${order.distanceKm} km)` : '';
            lines.push(SEP);
            lines.push(CENTER + BOLD_ON + `KONUM QR${distLabel}` + BOLD_OFF + LF);
            lines.push(escPosQr(mapUrl, 6) + LF);
            lines.push('Haritada acmak icin okutun' + LF);
        }

        lines.push(LF + LF + CUT);

        if (isSerial) {
            try {
                const rawStr = lines.join('');
                const bytes = new Uint8Array(rawStr.length);
                for (let i = 0; i < rawStr.length; i++) bytes[i] = rawStr.charCodeAt(i) & 0xFF;
                const writer = serialPortRef.current.writable.getWriter();
                await writer.write(bytes);
                writer.releaseLock();
            } catch (e: any) {
                alert('Web Serial Yazdırma Hatası: ' + (e?.message || e?.toString() || 'Bilinmeyen hata'));
            }
            return;
        }

        try {
            const config = qz.configs.create(printer);
            await qz.print(config, [{ type: 'raw', format: 'plain', data: lines.join('') }]);
        } catch (e: any) {
            alert('QZ Tray Yazdırma Hatası: ' + (e?.message || e?.toString() || 'Bilinmeyen hata'));
        }
    };

    if (isAuthenticated === null) return <div className="p-10 text-center text-xl">Kontrol ediliyor...</div>;

    if (isAuthenticated === false) {
        return (
            <div className="min-h-screen bg-brand-light flex items-center justify-center p-4">
                <div className="bg-white p-8 rounded-2xl shadow-xl w-full max-w-md border-t-4 border-brand-red">
                    <a href="/" className="block w-full text-center hover:scale-105 transition-transform">
                        <h1 className="text-3xl sm:text-4xl font-logo text-center text-brand-red mb-6 tracking-wide" style={{ textShadow: '-1px -1px 0 #fff, 1px -1px 0 #fff, -1px 1px 0 #fff, 1px 1px 0 #fff, 2px 2px 0 #000', letterSpacing: '1px' }}>SB Aspava Panel</h1>
                    </a>
                    <form onSubmit={handleLogin} className="space-y-4">
                        <div>
                            <label className="block text-sm font-bold text-gray-700 mb-1">Yönetici Şifresi</label>
                            <input 
                                type="password" 
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                className="w-full bg-gray-50 border border-gray-300 text-gray-900 rounded-xl p-3 font-bold"
                                placeholder="Şifrenizi giriniz..."
                            />
                        </div>
                        {loginError && <p className="text-brand-red font-bold text-sm">{loginError}</p>}
                        <button type="submit" className="w-full bg-brand-red text-white font-bold py-3 rounded-xl hover:bg-brand-dark transition-colors">
                            Giriş Yap
                        </button>
                    </form>
                </div>
            </div>
        );
    }

    if (menuLoading || !adminData) {
        return (
            <div className="text-center text-xl flex flex-col items-center justify-center h-screen gap-4 px-6">
                {adminLoadError ? (
                    <>
                        <i className="fa-solid fa-triangle-exclamation text-4xl text-brand-red"></i>
                        <p className="text-gray-700 font-bold max-w-md">{adminLoadError}</p>
                        <button
                            onClick={() => { setAdminLoadError(null); adminFailCountRef.current = 0; fetchAdminData(true); }}
                            className="bg-brand-red text-white font-bold px-6 py-3 rounded-xl shadow-md hover:bg-brand-dark transition-colors"
                        >
                            Tekrar Dene
                        </button>
                    </>
                ) : (
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-red"></div>
                )}
            </div>
        );
    }

    return (
        <div className={`min-h-screen overflow-x-hidden py-0 sm:py-2 px-0 sm:px-4 transition-colors duration-300 ${darkMode ? 'midnight-dark' : 'bg-gray-50'}`}>
            <div className="max-w-7xl mx-auto panel-container rounded-none sm:rounded-2xl shadow-sm border-0 sm:border p-3 sm:p-6 md:p-8 transition-colors duration-300">
                
                <div className="mb-5 lg:mb-7 border-b pb-4 space-y-3.5 panel-header">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <a href="/" className="inline-block hover:scale-105 transition-transform shrink-0">
                            <h1 className="text-2xl sm:text-4xl font-logo text-brand-red tracking-wide whitespace-nowrap" style={{ textShadow: '-1px -1px 0 #fff, 1px -1px 0 #fff, -1px 1px 0 #fff, 1px 1px 0 #fff, 2px 2px 0 #000', letterSpacing: '1px' }}>SB Aspava Panel</h1>
                        </a>
                        <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-3 w-full sm:w-auto flex-wrap">
                            <div onClick={() => void unlockAudio(true)} className={`flex items-center gap-2 rounded-lg px-2.5 py-2 panel-tabs h-10 shadow-inner cursor-pointer transition-colors ${audioBlocked ? 'bg-red-100 animate-pulse border border-red-300' : !audioEnabled ? 'bg-red-100 animate-pulse border border-red-200' : totalUnackedCount > 0 && volume > 0 ? 'bg-amber-100 border border-amber-300' : 'bg-gray-100'}`} title="Sipariş Bildirim Sesi (Test etmek için tıklayın)">
                                <i className={`fa-solid ${audioBlocked || !audioEnabled || volume === 0 ? 'fa-volume-xmark text-brand-red' : totalUnackedCount > 0 ? 'fa-bell text-amber-600 animate-bounce' : 'fa-volume-high text-gray-500'} w-4 text-center shrink-0`}></i>
                                {audioBlocked ? (
                                    <span className="text-xs font-black text-brand-red px-1 select-none whitespace-nowrap">Sesi Aç (Tıkla)</span>
                                ) : audioEnabled ? (
                                    <input 
                                        type="range" 
                                        min="0" max="1" step="0.1" 
                                        value={volume} 
                                        onClick={(e) => e.stopPropagation()}
                                        onChange={(e) => {
                                            const v = parseFloat(e.target.value);
                                            setVolume(v);
                                            volumeRef.current = v;
                                            localStorage.setItem('volume', v.toString());
                                            if (v > 0) void playNotification(v);
                                        }}
                                        className="w-24 sm:w-24 accent-brand-red cursor-pointer shrink-0"
                                    />
                                ) : (
                                    <span className="text-xs font-bold text-brand-red px-2 select-none whitespace-nowrap">Sesi Aç</span>
                                )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                {browserNotifPermission === 'default' && (
                                    <button
                                        type="button"
                                        onClick={() => void requestBrowserNotifications()}
                                        className="px-2.5 h-10 rounded-full bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-sm"
                                        title="Arka planda masaüstü/mobil tarayıcı bildirimi al"
                                    >
                                        <i className="fa-solid fa-bell"></i>
                                        <span className="hidden sm:inline">Bildirim Aç</span>
                                    </button>
                                )}
                                <button onClick={() => setActiveTab('settings')} className={`shrink-0 w-10 h-10 rounded-full flex items-center justify-center transition-colors shadow-sm ${activeTab === 'settings' ? 'bg-brand-red text-white' : 'bg-gray-800 text-white hover:bg-gray-700'}`} title="Ayarlar">
                                    <i className="fa-solid fa-gear"></i>
                                </button>
                                <button
                                    onClick={async () => {
                                        if (!confirm('Panelden çıkış yapmak istiyor musunuz? Ortak kullanılan cihazlarda müşteri verilerinin görünmemesi için önerilir.')) return;
                                        try {
                                            if (DIRECT_APP_API && getAppToken()) {
                                                await fetch(`${DIRECT_APP_API}/api/admin/logout`, {
                                                    method: 'POST',
                                                    headers: directHeaders(false),
                                                }).catch(() => {});
                                            }
                                            await fetch('/api/auth', { method: 'DELETE' });
                                        } catch {
                                            // yoksay
                                        }
                                        setAppToken('');
                                        setAppAuthNeeded(false);
                                        setIsAuthenticated(false);
                                    }}
                                    className="shrink-0 w-10 h-10 rounded-full flex items-center justify-center transition-colors shadow-sm bg-gray-100 text-gray-600 hover:bg-gray-200"
                                    title="Çıkış yap"
                                    aria-label="Çıkış yap"
                                >
                                    <i className="fa-solid fa-arrow-right-from-bracket"></i>
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="w-full overflow-x-auto no-scrollbar overscroll-x-contain">
                        <div className="flex bg-gray-100 p-1 rounded-xl panel-tabs glass-tabs w-max min-w-full sm:min-w-0 sm:w-max">
                            <button 
                                onClick={() => setActiveTab('orders')}
                                className={`whitespace-nowrap px-3.5 lg:px-5 py-2 text-[13px] lg:text-sm font-bold rounded-lg transition-all duration-200 ${activeTab === 'orders' ? 'bg-white shadow text-brand-red active-tab' : 'text-gray-500 hover:text-gray-700'}`}
                            >
                                Masalar & Siparişler
                            </button>
                            <button
                                onClick={() => { setActiveTab('app'); setNewAppOrderCount(0); }}
                                className={`whitespace-nowrap px-3.5 lg:px-5 py-2 text-[13px] lg:text-sm font-bold rounded-lg transition-all duration-200 flex items-center gap-1.5 sm:gap-2 ${activeTab === 'app' ? 'bg-white shadow text-brand-red active-tab' : 'text-gray-500 hover:text-gray-700'}`}
                            >
                                <i className="fa-solid fa-mobile-screen-button"></i>
                                Uygulama Siparişleri
                                {(() => {
                                    const activeCount = appOrders.filter(isAppOrderActive).length;
                                    return activeCount > 0 ? (
                                        <span className={`text-white text-xs font-black px-2 py-0.5 rounded-full ${newAppOrderCount > 0 ? 'bg-brand-red animate-pulse' : 'bg-brand-red/80'}`}>
                                            {activeCount}
                                        </span>
                                    ) : null;
                                })()}
                            </button>
                            <button 
                                onClick={() => setActiveTab('menu')}
                                className={`whitespace-nowrap px-3.5 lg:px-5 py-2 text-[13px] lg:text-sm font-bold rounded-lg transition-all duration-200 ${activeTab === 'menu' ? 'bg-white shadow text-brand-red active-tab' : 'text-gray-500 hover:text-gray-700'}`}
                            >
                                Menü Fiyatları
                            </button>
                            <button 
                                onClick={() => setActiveTab('feedbacks')}
                                className={`whitespace-nowrap px-3.5 lg:px-5 py-2 text-[13px] lg:text-sm font-bold rounded-lg transition-all duration-200 ${activeTab === 'feedbacks' ? 'bg-white shadow text-brand-red active-tab' : 'text-gray-500 hover:text-gray-700'}`}
                            >
                                Değerlendirmeler
                            </button>
                        </div>
                    </div>
                </div>

                {adminData?.readOnly && (
                    <div className="mb-4 sm:mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
                        <i className="fa-solid fa-lock mt-0.5"></i>
                        <div className="text-sm leading-snug">
                            <p className="font-bold">Panel salt okunur modda çalışıyor.</p>
                            <p className="opacity-80">
                                Canlı veritabanı korunuyor: siparişler ve menü görüntülenir, hiçbir değişiklik kaydedilmez.
                                Yazma iznini açmak için <code className="font-mono text-xs bg-amber-100 px-1 rounded">REDIS_READONLY=1</code> satırını kaldırın.
                            </p>
                        </div>
                    </div>
                )}

                {activeTab === 'settings' && (
                    <div className="space-y-6 animate-fade-in">
                        <div className="bg-white p-4 sm:p-6 rounded-xl border border-gray-200 shadow-sm">
                            <h2 className="text-xl sm:text-2xl font-bold text-gray-800 mb-5 sm:mb-6 flex items-center gap-2">
                                <i className="fa-solid fa-cog"></i> Genel Ayarlar
                            </h2>
                            <div className="flex flex-col gap-4">
                                <div className="flex items-center justify-between gap-3 p-4 bg-gray-50 rounded-lg border border-gray-100">
                                    <div className="min-w-0 flex-1">
                                        <h3 className="font-bold text-gray-900 text-base sm:text-lg leading-snug">Siparişleri Otomatik Onayla & Yazdır</h3>
                                        <p className="text-xs sm:text-sm text-gray-500 mt-0.5">QR menüden gelen siparişler manuel onaya düşmeden direkt mutfak fişine gönderilir.</p>
                                    </div>
                                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                                        <input 
                                            type="checkbox" 
                                            className="sr-only peer" 
                                            checked={adminData.settings?.autoApprove || false}
                                            onChange={(e) => handleAction('update_settings', { settings: { autoApprove: e.target.checked } })}
                                        />
                                        <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-500"></div>
                                    </label>
                                </div>
                                <div className="flex items-center justify-between gap-3 p-4 bg-gray-50 rounded-lg border border-gray-100">
                                    <div className="min-w-0 flex-1">
                                        <h3 className="font-bold text-gray-900 text-base sm:text-lg leading-snug">Karanlık Mod (Dark Mode)</h3>
                                        <p className="text-xs sm:text-sm text-gray-500 mt-0.5">Panelin görünümünü koyu temaya geçirir.</p>
                                    </div>
                                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                                        <input 
                                            type="checkbox" 
                                            className="sr-only peer" 
                                            checked={darkMode}
                                            onChange={toggleDarkMode}
                                        />
                                        <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-gray-800"></div>
                                    </label>
                                </div>
                                <div className="p-4 bg-gray-50 rounded-lg border border-gray-100 space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div>
                                            <h3 className="font-bold text-gray-900 text-lg">Sipariş Bildirim Sesi</h3>
                                            <p className="text-sm text-gray-500">Yeni masa veya uygulama siparişi geldiğinde çalacak zil sesini seçip doğrudan buradan dinleyebilirsiniz.</p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={async () => {
                                                setAlarmTestMsg(null);
                                                const ok = await playNotification(Math.max(0.5, volume || 1));
                                                setAlarmTestMsg(ok ? '🔊 Zil çalındı.' : '⚠️ Tarayıcı ses oynatmayı engelledi; aşağıdaki oynatıcıdan oynatın.');
                                            }}
                                            className="bg-brand-red hover:bg-brand-dark text-white text-xs font-bold px-4 py-2 rounded-lg transition-colors shrink-0"
                                        >
                                            <i className="fa-solid fa-play mr-1.5"></i>
                                            Zil Sesini Dinle
                                        </button>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-3">
                                        <select
                                            value={alarmSound}
                                            onChange={(e) => {
                                                const next = e.target.value;
                                                setAlarmSound(next);
                                                alarmSoundRef.current = next;
                                                localStorage.setItem('alarm_sound', next);
                                                setAlarmTestMsg(null);
                                            }}
                                            className="w-full sm:w-auto max-w-full min-w-0 bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                        >
                                            <option value="/order-alarm.wav">Yemeksepeti / Tablet Zili (Yüksek Sesli)</option>
                                            <option value="/notification.mp3">Klasik Bildirim Zili</option>
                                            {customAlarmName && alarmSound.startsWith('data:audio/') && (
                                                <option value={alarmSound}>Özel Ses: {customAlarmName}</option>
                                            )}
                                        </select>
                                        <label className="cursor-pointer bg-gray-800 hover:bg-gray-900 text-white text-xs font-bold px-3.5 py-2 rounded-lg transition-colors shrink-0 inline-flex items-center gap-1.5">
                                            <i className="fa-solid fa-upload"></i>
                                            <span>Kendi Sesini Yükle</span>
                                            <input
                                                type="file"
                                                accept="audio/*"
                                                className="hidden"
                                                onChange={(e) => {
                                                    const file = e.target.files?.[0];
                                                    e.target.value = '';
                                                    if (!file) return;
                                                    if (!file.type.startsWith('audio/')) {
                                                        setAlarmTestMsg('⚠️ Lütfen geçerli bir ses dosyası (.mp3, .wav, .ogg) seçin.');
                                                        return;
                                                    }
                                                    if (file.size > 1_800_000) {
                                                        setAlarmTestMsg('⚠️ Ses dosyası 1.8 MB boyutundan küçük olmalıdır.');
                                                        return;
                                                    }
                                                    const reader = new FileReader();
                                                    reader.onload = () => {
                                                        const result = typeof reader.result === 'string' ? reader.result : '';
                                                        if (!result.startsWith('data:audio/')) {
                                                            setAlarmTestMsg('⚠️ Ses dosyası okunamadı.');
                                                            return;
                                                        }
                                                        try {
                                                            localStorage.setItem('alarm_sound', result);
                                                            localStorage.setItem('alarm_sound_name', file.name);
                                                            setAlarmSound(result);
                                                            alarmSoundRef.current = result;
                                                            setCustomAlarmName(file.name);
                                                            setAlarmTestMsg(`✅ "${file.name}" yüklendi ve aktif edildi.`);
                                                            void playNotification(Math.max(0.5, volume || 1));
                                                        } catch {
                                                            setAlarmTestMsg('⚠️ Tarayıcı depolama alanı doldu; daha küçük bir dosya seçin.');
                                                        }
                                                    };
                                                    reader.readAsDataURL(file);
                                                }}
                                            />
                                        </label>
                                        {customAlarmName && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const fallback = '/order-alarm.wav';
                                                    localStorage.setItem('alarm_sound', fallback);
                                                    localStorage.removeItem('alarm_sound_name');
                                                    setCustomAlarmName(null);
                                                    setAlarmSound(fallback);
                                                    alarmSoundRef.current = fallback;
                                                    setAlarmTestMsg('Varsayılan zile dönüldü.');
                                                }}
                                                className="text-xs font-bold text-gray-500 hover:text-brand-red px-2.5 py-2 rounded-lg hover:bg-red-50 transition-colors"
                                            >
                                                Özel Sesi Kaldır
                                            </button>
                                        )}
                                        <audio key={alarmSound} controls src={alarmSound} preload="auto" className="h-10 w-full sm:w-auto max-w-full" />
                                    </div>
                                    {alarmTestMsg && (
                                        <p className="text-xs font-bold text-gray-700">{alarmTestMsg}</p>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* KVKK Bilgilendirmesi */}
                        <div className="bg-white p-4 sm:p-6 rounded-xl border border-gray-200 shadow-sm">
                            <h2 className="text-xl sm:text-2xl font-bold text-gray-800 mb-2 flex items-center gap-2">
                                <i className="fa-solid fa-shield-halved text-green-600"></i> Müşteri Verileri (KVKK)
                            </h2>
                            <ul className="text-sm text-gray-600 space-y-2 leading-relaxed list-disc pl-5">
                                <li>
                                    Uygulama siparişlerindeki ad, telefon ve adres bilgileri yalnızca siparişin hazırlanması ve
                                    teslimi için kullanılır; pazarlama amacıyla kullanılmaz.
                                </li>
                                <li>
                                    Bu bilgiler sipariş teslim edildikten sonra 1 hafta (veya aşağıdaki saklama süresi) dolduğunda otomatik olarak silinir (anonimleştirilir).
                                    Erken silmek için sipariş kartındaki <strong>Verileri sil</strong> düğmesini kullanın.
                                </li>
                                <li>
                                    Paneli yalnızca yetkili kişiler kullanmalıdır. Ortak kullanılan bir bilgisayarda işiniz
                                    bitince sağ üstteki <strong>Çıkış</strong> düğmesine basın.
                                </li>
                                <li>
                                    Sipariş bildirim e-postaları kişisel veri içermez; müşteri bilgileri yalnızca bu panelde görünür.
                                </li>
                            </ul>

                            {DIRECT_APP_API && appAuthNeeded && (
                                <DirectAppAuthCard
                                    password={appAuthPassword}
                                    onChangePassword={setAppAuthPassword}
                                    loading={appAuthLoading}
                                    error={appAuthError}
                                    className="mt-4"
                                    onSubmit={async () => {
                                        const ok = await loginDirectAppApi(appAuthPassword);
                                        if (ok) {
                                            fetchAppOrders();
                                            fetchAppAdmin();
                                        }
                                    }}
                                />
                            )}

                            {appSettingsDraft && (
                                <div className="mt-5 pt-5 border-t border-gray-200 space-y-4">
                                    <div className="flex flex-wrap gap-3 text-xs">
                                        <span className={`px-3 py-1.5 rounded-full font-bold border ${appSystemInfo?.sms?.configured ? 'bg-green-50 text-green-700 border-green-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
                                            SMS Sağlayıcı: {appSystemInfo?.sms?.label || 'Mock'} ({appSystemInfo?.sms?.configured ? 'Hazır' : 'Anahtar Eksik'})
                                        </span>
                                        <span className={`px-3 py-1.5 rounded-full font-bold border ${appSystemInfo?.emailConfigured ? 'bg-green-50 text-green-700 border-green-200' : 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                                            E-posta Bildirimi: {appSystemInfo?.emailConfigured ? 'SMTP Hazır' : 'Konsol Modu'}
                                        </span>
                                    </div>
                                    <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                                        <div className="flex-1">
                                            <label className="block text-xs font-bold text-gray-700 mb-1">
                                                Teslim sonrası kişisel veri saklama süresi (1–168 saat / varsayılan 1 hafta)
                                            </label>
                                            <input
                                                type="number"
                                                min={1}
                                                max={168}
                                                value={appSettingsDraft.retentionHours}
                                                onChange={(e) => setAppSettingsDraft({ ...appSettingsDraft, retentionHours: Math.min(168, Math.max(1, Number(e.target.value) || 168)) })}
                                                className="w-full sm:w-44 bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                            />
                                        </div>
                                        <button
                                            onClick={saveAppRetention}
                                            disabled={appAdminSaving}
                                            className="bg-gray-800 hover:bg-gray-900 text-white font-bold px-4 py-2 rounded-lg text-sm transition-colors disabled:opacity-50"
                                        >
                                            Süreyi Kaydet
                                        </button>
                                        <button
                                            onClick={purgeAppPersonalData}
                                            disabled={appAdminSaving}
                                            className="bg-red-50 hover:bg-red-100 text-brand-red border border-red-200 font-bold px-4 py-2 rounded-lg text-sm transition-colors disabled:opacity-50"
                                        >
                                            Bekleyen Kişisel Verileri Şimdi Sil
                                        </button>
                                    </div>
                                    {appSettingsDraft.lastPurgeAt && (
                                        <p className="text-xs text-gray-500">
                                            Son otomatik temizlik: {new Date(appSettingsDraft.lastPurgeAt).toLocaleString('tr-TR')} ({appSettingsDraft.lastPurgeCount ?? 0} kayıt)
                                        </p>
                                    )}
                                    {appAdminMsg && (
                                        <p className="text-sm font-bold text-green-700">{appAdminMsg}</p>
                                    )}
                                </div>
                            )}
                        </div>


                        <div className="bg-white p-4 sm:p-6 rounded-xl border border-gray-200 shadow-sm">
                            <h2 className="text-xl sm:text-2xl font-bold text-gray-800 mb-2 flex items-center gap-2">
                                <i className="fa-solid fa-print"></i> Yazıcı Bağlantı Ayarları
                            </h2>
                            <p className="text-sm text-gray-500 mb-6">Restoranınızdaki termal fiş yazıcılarına nasıl bağlanacağını seçin.</p>

                            {/* Yöntem Seçimi Tabs */}
                            <div className="flex flex-wrap gap-3 mb-6 border-b pb-4">
                                <button
                                    onClick={() => {
                                        setPrintMethod('serial');
                                        localStorage.setItem('preferred_print_method', 'serial');
                                    }}
                                    className={`px-4 py-2.5 rounded-lg font-bold text-sm flex items-center gap-2 transition-all ${
                                        printMethod === 'serial'
                                            ? 'bg-brand-red text-white shadow-md'
                                            : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                                    }`}
                                >
                                    <i className="fa-solid fa-plug-circle-bolt"></i>
                                    Web Serial API (Sıfır Kurulum & Sertifikasız)
                                    <span className="bg-yellow-400 text-black text-[10px] px-1.5 py-0.5 rounded font-black ml-1">ÖNERİLEN</span>
                                </button>
                                <button
                                    onClick={() => {
                                        setPrintMethod('qz');
                                        localStorage.setItem('preferred_print_method', 'qz');
                                    }}
                                    className={`px-4 py-2.5 rounded-lg font-bold text-sm flex items-center gap-2 transition-all ${
                                        printMethod === 'qz'
                                            ? 'bg-brand-red text-white shadow-md'
                                            : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                                    }`}
                                >
                                    <i className="fa-solid fa-desktop"></i>
                                    QZ Tray Uygulaması ile
                                </button>
                            </div>

                            {/* İşletme Adı (Ortak) */}
                            <div className="flex flex-col gap-1 mb-6 bg-gray-50 p-4 rounded-lg border">
                                <label className="text-sm font-bold text-gray-700">İşletme Adı (Fiş en üst başlığı)</label>
                                <input
                                    type="text"
                                    value={businessName}
                                    onChange={(e) => {
                                        setBusinessName(e.target.value);
                                        localStorage.setItem('qz_business', e.target.value);
                                    }}
                                    placeholder="SB Aspava"
                                    className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-brand-red bg-white max-w-md"
                                />
                            </div>

                            {/* WEB SERIAL TAB CONTENT */}
                            {printMethod === 'serial' && (
                                <div className="space-y-5 animate-fadeIn">
                                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-900">
                                        <b className="flex items-center gap-1.5 text-blue-800 mb-1">
                                            <i className="fa-solid fa-circle-info"></i> Nasıl Çalışır?
                                        </b>
                                        Bilgisayarınıza hiçbir aracı program (QZ Tray, JSPrintManager vb.) veya sertifika yüklemenize gerek yoktur. Google Chrome veya Edge tarayıcınız doğrudan USB / COM portuna bağlı POS yazıcınızla haberleşir.
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-4 bg-gray-50 p-4 rounded-xl border">
                                        <div className="flex items-center gap-3">
                                            <div className={`w-3.5 h-3.5 rounded-full flex-shrink-0 ${
                                                serialStatus === 'connected' ? 'bg-green-500 animate-pulse' :
                                                serialStatus === 'connecting' ? 'bg-yellow-400 animate-pulse' :
                                                serialStatus === 'error' ? 'bg-red-500' : 'bg-gray-300'
                                            }`}></div>
                                            <div>
                                                <div className="font-bold text-sm text-gray-800">
                                                    {serialStatus === 'connected' ? 'USB / COM Yazıcı Bağlandı ✓' :
                                                     serialStatus === 'connecting' ? 'Bağlanıyor...' :
                                                     serialStatus === 'error' ? 'Bağlantı Hatası' : 'Yazıcı Bağlı Değil'}
                                                </div>
                                                <div className="text-xs text-gray-500">
                                                    {serialStatus === 'connected' ? 'Adisyonlar doğrudan tarayıcıdan yazdırılacak.' : 'Yazıcınızı bağlamak için butona basın.'}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2">
                                            {serialStatus !== 'connected' && serialStatus !== 'connecting' ? (
                                                <button
                                                    onClick={connectSerialPort}
                                                    className="bg-brand-red hover:bg-brand-dark text-white text-sm font-bold px-5 py-2.5 rounded-lg transition-colors shadow-sm flex items-center gap-2"
                                                >
                                                    <i className="fa-solid fa-plug"></i> USB / COM Yazıcıya Bağlan
                                                </button>
                                            ) : serialStatus === 'connected' ? (
                                                <button
                                                    onClick={disconnectSerialPort}
                                                    className="bg-gray-200 hover:bg-gray-300 text-gray-700 text-sm font-bold px-4 py-2 rounded-lg transition-colors"
                                                >
                                                    Bağlantıyı Kes
                                                </button>
                                            ) : null}
                                        </div>
                                    </div>

                                    {serialStatus === 'error' && serialErrorMsg && (
                                        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-800">
                                            <b>Hata:</b> {serialErrorMsg}
                                        </div>
                                    )}

                                    <div className="flex flex-wrap items-end justify-between gap-4 pt-2">
                                        <div className="flex flex-col gap-1 w-full sm:w-auto min-w-0">
                                            <label className="text-xs font-bold text-gray-600">Yazıcı Bağlantı Hızı (Baud Rate)</label>
                                            <select
                                                value={serialBaudRate}
                                                onChange={(e) => setSerialBaudRate(Number(e.target.value))}
                                                className="w-full sm:w-auto max-w-full border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white font-medium focus:outline-none focus:border-brand-red"
                                            >
                                                <option value={9600}>9600 (Standart POS Yazıcılar)</option>
                                                <option value={19200}>19200</option>
                                                <option value={38400}>38400</option>
                                                <option value={115200}>115200 (Yüksek Hız)</option>
                                            </select>
                                        </div>

                                        <div className="w-full sm:w-auto">
                                            <button
                                                onClick={() => printWithQZTray('TEST', [{name: 'Test Ürünü (Web Serial)', price: 25, qty: 2}], 'TEST', 'Web Serial test fişi')}
                                                disabled={serialStatus !== 'connected'}
                                                className="w-full sm:w-auto justify-center bg-gray-800 hover:bg-gray-900 text-white text-sm font-bold px-5 py-2.5 rounded-lg transition-colors disabled:opacity-40 flex items-center gap-2 shadow-sm"
                                            >
                                                <i className="fa-solid fa-receipt"></i> Test Fişi Yazdır (Web Serial)
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* QZ TRAY TAB CONTENT */}
                            {printMethod === 'qz' && (
                                <div className="space-y-5 animate-fadeIn">
                                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900">
                                        <b>Not:</b> QZ Tray uygulamasının bilgisayarda yüklü, çalışıyor ve sertifika izninin verilmiş olması gerekir.
                                    </div>

                                    {/* Baglanma Durumu */}
                                    <div className="flex flex-col">
                                        <div className="flex flex-wrap items-center gap-3 bg-gray-50 p-4 rounded-xl border">
                                            <div className={`w-3 h-3 rounded-full flex-shrink-0 ${
                                                qzStatus === 'connected' ? 'bg-green-500 animate-pulse' :
                                                qzStatus === 'connecting' ? 'bg-yellow-400 animate-pulse' :
                                                qzStatus === 'error' ? 'bg-red-500' : 'bg-gray-300'
                                            }`}></div>
                                            <span className={`font-bold text-sm min-w-0 flex-1 ${
                                                qzStatus === 'connected' ? 'text-green-600' :
                                                qzStatus === 'connecting' ? 'text-yellow-600' :
                                                qzStatus === 'error' ? 'text-red-600' : 'text-gray-500'
                                            }`}>
                                                {qzStatus === 'connected' ? 'QZ Tray Bağlandı ✓' :
                                                 qzStatus === 'connecting' ? 'Bağlanıyor...' :
                                                 qzStatus === 'error' ? 'Bağlantı Hatası — QZ Tray açık mı?' : 'Bağlı Değil'}
                                            </span>
                                            {qzStatus !== 'connected' && qzStatus !== 'connecting' && (
                                                <button
                                                    onClick={connectQZ}
                                                    className="shrink-0 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold px-4 py-1.5 rounded-lg transition-colors"
                                                >
                                                    <i className="fa-solid fa-plug mr-1"></i> Bağlan
                                                </button>
                                            )}
                                            {qzStatus === 'connected' && (
                                                <button
                                                    onClick={disconnectQZ}
                                                    className="shrink-0 bg-gray-200 hover:bg-gray-300 text-gray-700 text-sm font-bold px-4 py-1.5 rounded-lg transition-colors"
                                                >
                                                    Bağlantıyı Kes
                                                </button>
                                            )}
                                        </div>
                                        {qzStatus === 'error' && qzErrorMsg && (
                                            <div className="bg-red-50 border border-red-200 rounded-lg p-2.5 text-xs text-red-800 mt-3">
                                                <b>Hata Detayı:</b> {qzErrorMsg}
                                            </div>
                                        )}
                                        {qzStatus === 'connecting' && (
                                            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-2.5 text-xs text-yellow-800 mt-3 flex items-start gap-2">
                                                <i className="fa-solid fa-bell text-yellow-600 mt-0.5 flex-shrink-0"></i>
                                                <span>
                                                    <b>Önemli:</b> Windows görev çubuğunda QZ Tray'in onay penceresi açılmış olabilir. Lütfen yanıp sönen QZ Tray simgesine tıklayıp <b>"Allow"</b> butonuna basın.
                                                </span>
                                            </div>
                                        )}
                                    </div>

                                    {/* Yazıcı Seçimi */}
                                    <div className="flex flex-col gap-2">
                                        <div className="flex items-center justify-between">
                                            <label className="text-sm font-bold text-gray-700">Yazıcı</label>
                                            {qzStatus === 'connected' && (
                                                <button
                                                    onClick={() => fetchPrinters(qzRef.current || (window as any).qz)}
                                                    className="text-xs text-blue-600 hover:text-blue-800 font-bold flex items-center gap-1"
                                                >
                                                    <i className="fa-solid fa-rotate-right text-xs"></i> Listeyi Yenile
                                                </button>
                                            )}
                                        </div>
                                        {qzStatus === 'connected' && qzPrinters.length > 0 ? (
                                            <select
                                                value={selectedPrinter}
                                                onChange={(e) => {
                                                    setSelectedPrinter(e.target.value);
                                                    localStorage.setItem('qz_printer', e.target.value);
                                                }}
                                                className="w-full max-w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-brand-red"
                                            >
                                                {qzPrinters.map(p => (
                                                    <option key={p} value={p}>{p}</option>
                                                ))}
                                            </select>
                                        ) : (
                                            <input
                                                type="text"
                                                value={selectedPrinter}
                                                onChange={(e) => {
                                                    setSelectedPrinter(e.target.value);
                                                    localStorage.setItem('qz_printer', e.target.value);
                                                }}
                                                placeholder={qzStatus === 'connected' ? 'Yazıcı adını elle girin' : 'Önce QZ Tray\'e bağlanın'}
                                                className="w-full max-w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-brand-red"
                                            />
                                        )}
                                        {qzStatus === 'connected' && qzPrinters.length === 0 && (
                                            <p className="text-xs text-orange-600 font-medium">
                                                <i className="fa-solid fa-triangle-exclamation mr-1"></i>
                                                Yazıcı listesi alınamadı. "Listeyi Yenile"ye basın veya yazıcı adını elle girin.
                                            </p>
                                        )}
                                    </div>

                                    {/* Test Fişi ve Sertifika İndirme */}
                                    <div className="flex flex-wrap gap-3 mt-2">
                                        <button
                                            onClick={() => printWithQZTray('TEST', [{name: 'Test Ürünü', price: 25, qty: 2}], 'TEST', 'QZ Tray test fişi')}
                                            disabled={qzStatus !== 'connected' || !selectedPrinter}
                                            className="bg-gray-800 hover:bg-gray-900 text-white text-sm font-bold px-5 py-2 rounded-lg transition-colors disabled:opacity-40 flex items-center gap-2"
                                        >
                                            <i className="fa-solid fa-receipt"></i> Test Fişi Yazdır (QZ Tray)
                                        </button>
                                        <a
                                            href="/sbaspava-qz.crt"
                                            download="sbaspava-qz.crt"
                                            className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold px-4 py-2 rounded-lg transition-colors flex items-center gap-2 shadow-sm"
                                        >
                                            <i className="fa-solid fa-shield-halved"></i> Sertifikayı İndir (.crt)
                                        </a>
                                    </div>
                                    {qzStatus !== 'connected' && (
                                        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800">
                                            <b>QZ Tray kurulu değil mi?</b> <a href="https://qz.io/download/" target="_blank" rel="noreferrer" className="underline font-bold">qz.io/download</a> adresinden indirip kurun.
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === 'menu' && (
                    <div className="space-y-8 animate-fade-in">
                        {message && (
                            <div className="mb-6 p-4 rounded-lg bg-green-50 text-green-800 font-medium border border-green-200">
                                {message}
                            </div>
                        )}
                        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-4">
                            <button onClick={handleAddCategory} className="w-full sm:w-auto bg-gray-800 text-white font-bold py-2.5 px-5 rounded-lg hover:bg-gray-900 transition-colors">
                                + Yeni Kategori Ekle
                            </button>
                            <button onClick={handleSaveMenu} disabled={saving} className="w-full sm:w-auto bg-brand-red text-white font-bold py-2.5 px-5 rounded-lg hover:bg-brand-dark transition-colors">
                                {saving ? 'Kaydediliyor...' : 'Tüm Değişiklikleri Kaydet'}
                            </button>
                        </div>
                        {Object.keys(menuData).map((categoryKey) => {
                            const category = menuData[categoryKey];
                            return (
                                <div key={categoryKey} className="bg-gray-50 p-4 sm:p-6 rounded-xl border border-gray-200">
                                    <div className="flex items-center justify-between gap-2 mb-5 border-b pb-2">
                                        <input 
                                            type="text" 
                                            value={category.title} 
                                            onChange={(e) => handleCategoryTitleChange(categoryKey, e.target.value)}
                                            className="min-w-0 flex-1 text-xl sm:text-2xl font-bold text-gray-800 bg-transparent border border-transparent hover:border-gray-200 focus:border-brand-red outline-none w-full rounded px-2 -ml-2 focus:ring-0"
                                            placeholder="Kategori Adı"
                                        />
                                        <button onClick={() => handleDeleteCategory(categoryKey)} className="shrink-0 text-red-500 hover:text-red-700 font-bold text-xs sm:text-sm px-2 py-1 rounded hover:bg-red-50 transition-colors">
                                            Kategoriyi Sil
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                                        {category.items.map((item: any, index: number) => (
                                            <div key={index} className={`flex flex-col sm:flex-row justify-between items-stretch sm:items-start gap-3 bg-white p-3.5 sm:p-4 rounded-lg shadow-sm border ${item.isHidden ? 'border-red-200 bg-red-50/20 opacity-75' : 'border-gray-100'} relative group`}>
                                                <div className="min-w-0 flex-1 sm:pr-4 flex flex-col gap-1">
                                                    <input 
                                                        type="text"
                                                        value={item.name}
                                                        onChange={(e) => handleItemNameChange(categoryKey, index, e.target.value)}
                                                        className="font-bold text-gray-900 bg-transparent border border-transparent hover:border-gray-200 focus:border-brand-red outline-none w-full rounded px-1 -ml-1"
                                                        placeholder="Ürün Adı"
                                                    />
                                                    <textarea 
                                                        value={item.desc}
                                                        onChange={(e) => handleItemDescChange(categoryKey, index, e.target.value)}
                                                        className="text-xs text-gray-500 bg-transparent border border-transparent hover:border-gray-200 focus:border-brand-red outline-none w-full rounded px-1 -ml-1 resize-y min-h-[40px] leading-tight"
                                                        placeholder="Açıklama / İçindekiler"
                                                    />
                                                    
                                                    {/* Görsel Ekleme Alanı */}
                                                    <div className="flex gap-2 items-center mb-2 mt-1">
                                                        {item.image ? (
                                                            <div className="relative group/img flex-shrink-0">
                                                                <img src={item.image} alt={item.name} loading="lazy" decoding="async" className="w-14 h-14 object-cover rounded-lg border border-gray-200 shadow-sm" />
                                                                <button 
                                                                    onClick={() => handleRemoveImage(categoryKey, index)}
                                                                    className="absolute -top-2 -right-2 bg-red-500 text-white w-5 h-5 rounded-full opacity-90 sm:opacity-0 sm:group-hover/img:opacity-100 transition-opacity flex items-center justify-center text-[10px] shadow-sm hover:bg-red-600"
                                                                    title="Görseli Kaldır"
                                                                >
                                                                    <i className="fa-solid fa-xmark"></i>
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <label className="cursor-pointer bg-gray-50 border border-dashed border-gray-300 text-gray-500 hover:text-brand-red hover:bg-red-50 hover:border-brand-red/50 transition-colors w-14 h-14 rounded-lg flex flex-col items-center justify-center text-[10px] text-center p-1 shadow-sm flex-shrink-0">
                                                                {uploadingImage === `${categoryKey}-${index}` ? (
                                                                    <i className="fa-solid fa-circle-notch fa-spin text-brand-red"></i>
                                                                ) : (
                                                                    <>
                                                                        <i className="fa-solid fa-camera mb-0.5 text-xs"></i>
                                                                        <span>Görsel</span>
                                                                    </>
                                                                )}
                                                                <input 
                                                                    type="file" 
                                                                    accept="image/*" 
                                                                    className="hidden" 
                                                                    disabled={uploadingImage === `${categoryKey}-${index}`}
                                                                    onChange={(e) => {
                                                                        if(e.target.files && e.target.files[0]) handleImageUpload(categoryKey, index, e.target.files[0]);
                                                                    }} 
                                                                />
                                                            </label>
                                                        )}
                                                        <div className="text-[10px] text-gray-400 leading-tight">
                                                            {item.image ? 'Görsel eklendi.' : 'QR menüde göstermek için isteğe bağlı bir fotoğraf ekleyin.'}
                                                        </div>
                                                    </div>

                                                    <div className="flex gap-4 mb-2 mt-2 flex-wrap">
                                                        <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-gray-700 bg-gray-50 border border-gray-200 px-3 py-1.5 rounded-lg hover:bg-gray-100 transition-colors">
                                                            <input
                                                                type="checkbox"
                                                                checked={item.allowOneHalf}
                                                                onChange={(e) => handleToggleOneHalf(categoryKey, index, e.target.checked)}
                                                                className="w-4 h-4 text-brand-red rounded focus:ring-brand-red"
                                                            />
                                                            <span>1.5 Porsiyon Seçeneği</span>
                                                        </label>
                                                        
                                                        <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-gray-700 bg-gray-50 border border-gray-200 px-3 py-1.5 rounded-lg hover:bg-gray-100 transition-colors">
                                                            <input
                                                                type="checkbox"
                                                                checked={item.isShortcut || false}
                                                                onChange={(e) => handleToggleShortcut(categoryKey, index, e.target.checked)}
                                                                className="w-4 h-4 text-brand-red rounded focus:ring-brand-red"
                                                            />
                                                            <span>Hızlı Sipariş Butonu Yap</span>
                                                        </label>

                                                        <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-gray-700 bg-gray-50 border border-gray-200 px-3 py-1.5 rounded-lg hover:bg-gray-100 transition-colors">
                                                            <input
                                                                type="checkbox"
                                                                checked={item.isHidden || false}
                                                                onChange={(e) => handleToggleHidden(categoryKey, index, e.target.checked)}
                                                                className="w-4 h-4 text-brand-red rounded focus:ring-brand-red"
                                                            />
                                                            <span>Ana Menüden Gizle</span>
                                                        </label>
                                                    </div>
                                                    <div className="flex gap-4 flex-wrap mt-1">
                                                        <label className="flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer">
                                                            <input 
                                                                type="checkbox" 
                                                                checked={!!item.askSpicy} 
                                                                onChange={(e) => handleToggleSpicyOption(categoryKey, index, e.target.checked)}
                                                                className="w-4 h-4 text-brand-red rounded border-gray-300 focus:ring-brand-red"
                                                            />
                                                            Acılı/Acısız Seçimi Aktif
                                                        </label>
                                                        <label className="flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer">
                                                            <input 
                                                                type="checkbox" 
                                                                checked={!!item.askDurum} 
                                                                onChange={(e) => handleToggleDurumOption(categoryKey, index, e.target.checked)}
                                                                className="w-4 h-4 text-brand-red rounded border-gray-300 focus:ring-brand-red"
                                                            />
                                                            Tabak/Dürüm Seçimi Aktif
                                                        </label>
                                                    </div>
                                                </div>
                                                <div className="w-full sm:w-36 flex items-center justify-between sm:justify-start gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-gray-100 shrink-0">
                                                    <input 
                                                        type="number" 
                                                        value={item.price || ''}
                                                        onChange={(e) => handlePriceChange(categoryKey, index, e.target.value)}
                                                        placeholder="Fiyat"
                                                        className="w-full bg-gray-50 border border-gray-300 text-gray-900 rounded-lg p-2 text-sm font-bold"
                                                    />
                                                    <button onClick={() => handleDeleteItem(categoryKey, index)} className="text-red-400 hover:text-red-600 text-xl font-bold" title="Sil">×</button>
                                                    <div className="flex flex-col border-l pl-2 border-gray-200 justify-center h-full gap-1">
                                                        <button onClick={() => moveItem(categoryKey, index, -1)} disabled={index === 0} className="text-gray-400 hover:text-gray-800 disabled:opacity-20 leading-none" title="Yukarı Taşı"><i className="fa-solid fa-chevron-up text-xs"></i></button>
                                                        <button onClick={() => moveItem(categoryKey, index, 1)} disabled={index === category.items.length - 1} className="text-gray-400 hover:text-gray-800 disabled:opacity-20 leading-none" title="Aşağı Taşı"><i className="fa-solid fa-chevron-down text-xs"></i></button>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                    <button onClick={() => handleAddItem(categoryKey)} className="w-full border-2 border-dashed border-gray-300 text-gray-500 font-bold py-3 rounded-lg hover:bg-gray-100 transition-colors">
                                        + Bu Kategoriye Yeni Yemek Ekle
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                )}

                {activeTab === 'app' && (
                    <div className="space-y-5 animate-fade-in">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-1">
                            <div className="min-w-0">
                                <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
                                    <i className="fa-solid fa-mobile-screen-button text-brand-red"></i>
                                    Uygulama Siparişleri
                                </h2>
                                <p className="text-sm text-gray-500 mt-1">
                                    Mobil uygulamadan gelen paket servis ve gel al siparişleri. Masa siparişlerinden ayrıdır.
                                </p>
                            </div>
                            <div className="w-full lg:w-auto shrink-0 overflow-x-auto no-scrollbar">
                                <div className="flex bg-gray-100 p-1 rounded-lg w-max">
                                    <button
                                        onClick={() => setAppSubTab('orders')}
                                        className={`whitespace-nowrap px-3 py-1.5 text-sm font-bold rounded-md transition-colors ${appSubTab === 'orders' ? 'bg-white shadow text-brand-red' : 'text-gray-500 hover:text-gray-700'}`}
                                    >
                                        Siparişler
                                    </button>
                                    <button
                                        onClick={() => { setAppSubTab('branch'); if (!appBranchDraft) fetchAppAdmin(); }}
                                        className={`whitespace-nowrap px-3 py-1.5 text-sm font-bold rounded-md transition-colors ${appSubTab === 'branch' ? 'bg-white shadow text-brand-red' : 'text-gray-500 hover:text-gray-700'}`}
                                    >
                                        Şube &amp; Ücretler
                                    </button>
                                    <button
                                        onClick={() => { setAppSubTab('menu'); if (!appMenuDraft) fetchAppAdmin(); }}
                                        className={`whitespace-nowrap px-3 py-1.5 text-sm font-bold rounded-md transition-colors ${appSubTab === 'menu' ? 'bg-white shadow text-brand-red' : 'text-gray-500 hover:text-gray-700'}`}
                                    >
                                        Uygulama Menüsü
                                    </button>
                                    <button
                                        onClick={() => { setAppSubTab('campaigns'); if (!appMenuDraft) fetchAppAdmin(); }}
                                        className={`whitespace-nowrap px-3 py-1.5 text-sm font-bold rounded-md transition-colors ${appSubTab === 'campaigns' ? 'bg-white shadow text-brand-red' : 'text-gray-500 hover:text-gray-700'}`}
                                    >
                                        Kampanyalar
                                    </button>
                                    <button
                                        onClick={() => { setAppSubTab('codes'); if (!appMenuDraft) fetchAppAdmin(); }}
                                        className={`whitespace-nowrap px-3 py-1.5 text-sm font-bold rounded-md transition-colors ${appSubTab === 'codes' ? 'bg-white shadow text-brand-red' : 'text-gray-500 hover:text-gray-700'}`}
                                    >
                                        İndirim Kodları
                                    </button>
                                </div>
                            </div>
                        </div>

                        {appSubTab === 'orders' && (
                            <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-gray-200 rounded-xl px-4 py-2.5 shadow-sm">
                                <div className="flex items-center gap-2 text-xs font-bold text-gray-500">
                                    {unackedAppCount > 0 ? (
                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                                            <i className="fa-solid fa-bell animate-bounce text-amber-600"></i>
                                            {unackedAppCount} yeni sipariş onay bekliyor
                                        </span>
                                    ) : (
                                        <span>Tüm gelen siparişler işleme alındı</span>
                                    )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="flex bg-gray-100 p-1 rounded-lg">
                                        <button
                                            onClick={() => { setAppFilter('active'); setAppOrdersPage(1); }}
                                            className={`px-3 py-1.5 text-sm font-bold rounded-md transition-colors ${appFilter === 'active' ? 'bg-white shadow text-brand-red' : 'text-gray-500 hover:text-gray-700'}`}
                                        >
                                            Aktif
                                        </button>
                                        <button
                                            onClick={() => { setAppFilter('all'); setAppOrdersPage(1); }}
                                            className={`px-3 py-1.5 text-sm font-bold rounded-md transition-colors ${appFilter === 'all' ? 'bg-white shadow text-brand-red' : 'text-gray-500 hover:text-gray-700'}`}
                                        >
                                            Tümü
                                        </button>
                                    </div>
                                    <button
                                        onClick={fetchAppOrders}
                                        disabled={appOrdersLoading}
                                        className="bg-gray-100 hover:bg-gray-200 text-gray-700 px-3.5 py-2 rounded-lg font-bold text-sm transition-colors disabled:opacity-50"
                                        title="Yenile"
                                    >
                                        <i className={`fa-solid fa-rotate ${appOrdersLoading ? 'fa-spin' : ''}`}></i>
                                    </button>
                                    {appFilter === 'all' && appOrders.some((o: any) => isAppOrderAnonymized(o) || o.status === 'delivered' || o.status === 'cancelled') && (
                                        <button
                                            onClick={cleanupFinishedAppOrders}
                                            className="px-2 py-1 rounded text-[11px] font-medium text-gray-400 hover:text-red-600 hover:bg-red-50 border border-gray-200 transition-colors"
                                            title="Teslim edilen, iptal edilen ve silinmiş tüm geçmiş kayıtlarını kalıcı olarak sil"
                                        >
                                            <i className="fa-solid fa-trash-can mr-1 text-[10px]"></i>
                                            Temizle
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}

                        {DIRECT_APP_API && appAuthNeeded && (
                            <DirectAppAuthCard
                                password={appAuthPassword}
                                onChangePassword={setAppAuthPassword}
                                loading={appAuthLoading}
                                error={appAuthError}
                                onSubmit={async () => {
                                    const ok = await loginDirectAppApi(appAuthPassword);
                                    if (ok) {
                                        fetchAppOrders();
                                        fetchAppAdmin();
                                    }
                                }}
                            />
                        )}

                        {appAdminMsg && (
                            <div className="bg-green-50 border border-green-200 text-green-800 rounded-xl px-4 py-3 text-sm font-bold">
                                {appAdminMsg}
                            </div>
                        )}

                        {appSubTab === 'branch' && (
                            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-5 shadow-sm animate-fade-in">
                                {appAdminLoading && !appBranchDraft ? (
                                    <p className="text-sm text-gray-500">Şube ayarları yükleniyor...</p>
                                ) : appBranchDraft ? (
                                    <>
                                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                            <div>
                                                <label className="block text-xs font-bold text-gray-600 mb-1">Sipariş Alım Durumu</label>
                                                <select
                                                    value={appBranchDraft.statusMode || 'auto'}
                                                    onChange={(e) => setAppBranchDraft({ ...appBranchDraft, statusMode: e.target.value })}
                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                                >
                                                    <option value="auto">Otomatik (Saatlere göre)</option>
                                                    <option value="open">Açık (Her zaman al)</option>
                                                    <option value="closed">Kapalı (Geçici kapalı)</option>
                                                </select>
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-gray-600 mb-1">Açılış Saati (24s)</label>
                                                <input
                                                    type="time"
                                                    required
                                                    value={isValidTimeHHMM(appBranchDraft.hours?.open || '') ? appBranchDraft.hours.open : ''}
                                                    onChange={(e) => {
                                                        setAppBranchError(null);
                                                        setAppBranchDraft({ ...appBranchDraft, hours: { ...(appBranchDraft.hours || {}), open: e.target.value } });
                                                    }}
                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-gray-600 mb-1">Kapanış Saati (24s)</label>
                                                <input
                                                    type="time"
                                                    required
                                                    value={isValidTimeHHMM(appBranchDraft.hours?.close || '') ? appBranchDraft.hours.close : ''}
                                                    onChange={(e) => {
                                                        setAppBranchError(null);
                                                        setAppBranchDraft({ ...appBranchDraft, hours: { ...(appBranchDraft.hours || {}), close: e.target.value } });
                                                    }}
                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-gray-600 mb-1">Teslimat Ücreti (TL)</label>
                                                <input
                                                    type="number"
                                                    value={appBranchDraft.deliveryFee ?? 0}
                                                    onChange={(e) => setAppBranchDraft({ ...appBranchDraft, deliveryFee: Number(e.target.value) })}
                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-gray-600 mb-1">Minimum Sepet (TL)</label>
                                                <input
                                                    type="number"
                                                    value={appBranchDraft.minOrder ?? 0}
                                                    onChange={(e) => setAppBranchDraft({ ...appBranchDraft, minOrder: Number(e.target.value) })}
                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-gray-600 mb-1">Ücretsiz Teslimat Eşiği (TL)</label>
                                                <input
                                                    type="number"
                                                    value={appBranchDraft.freeDeliveryOver ?? 0}
                                                    onChange={(e) => setAppBranchDraft({ ...appBranchDraft, freeDeliveryOver: Number(e.target.value) })}
                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-gray-600 mb-1">Tahmini Paket Süresi (dk)</label>
                                                <input
                                                    type="text"
                                                    value={appBranchDraft.deliveryEtaMinutes || ''}
                                                    onChange={(e) => setAppBranchDraft({ ...appBranchDraft, deliveryEtaMinutes: e.target.value })}
                                                    placeholder="35-45"
                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-gray-600 mb-1">Gel Al Hazırlık (dk)</label>
                                                <input
                                                    type="number"
                                                    value={appBranchDraft.pickupReadyMinutes ?? 20}
                                                    onChange={(e) => setAppBranchDraft({ ...appBranchDraft, pickupReadyMinutes: Number(e.target.value) })}
                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-gray-600 mb-1">Şube Telefonu</label>
                                                <input
                                                    type="text"
                                                    value={appBranchDraft.phone || ''}
                                                    onChange={(e) => setAppBranchDraft({ ...appBranchDraft, phone: e.target.value })}
                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                                />
                                            </div>
                                            <div className="md:col-span-2">
                                                <label className="block text-xs font-bold text-gray-600 mb-1">Tam Adres</label>
                                                <input
                                                    type="text"
                                                    value={appBranchDraft.address || ''}
                                                    onChange={(e) => setAppBranchDraft({ ...appBranchDraft, address: e.target.value })}
                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-gray-600 mb-1">Ana Sayfa Kısa Adres</label>
                                                <input
                                                    type="text"
                                                    value={appBranchDraft.shortAddress || ''}
                                                    onChange={(e) => setAppBranchDraft({ ...appBranchDraft, shortAddress: e.target.value })}
                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                                />
                                            </div>
                                            <div className="md:col-span-2">
                                                <label className="block text-xs font-bold text-gray-600 mb-1">Durum Notu (Müşteriye görünür)</label>
                                                <input
                                                    type="text"
                                                    value={appBranchDraft.statusNote || ''}
                                                    onChange={(e) => setAppBranchDraft({ ...appBranchDraft, statusNote: e.target.value })}
                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-gray-600 mb-1">Bildirim E-postası</label>
                                                <input
                                                    type="email"
                                                    value={appBranchDraft.orderEmail || ''}
                                                    onChange={(e) => setAppBranchDraft({ ...appBranchDraft, orderEmail: e.target.value })}
                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                                />
                                            </div>
                                        </div>

                                        <div className="border-t border-gray-200 pt-5 space-y-4">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div>
                                                    <h3 className="text-base font-black text-gray-800">Mesafeye Göre Bölge Alt Limitleri</h3>
                                                    <p className="text-xs text-gray-500">Müşterinin haritadaki konumuna göre uygulanacak minimum sepet tutarları.</p>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const zones = Array.isArray(appBranchDraft.deliveryZones) ? [...appBranchDraft.deliveryZones] : [];
                                                        zones.push({ maxKm: null, minOrder: 400, label: 'Yeni bölge' });
                                                        setAppBranchDraft({ ...appBranchDraft, deliveryZones: zones });
                                                    }}
                                                    className="bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold text-xs px-3 py-2 rounded-lg transition-colors"
                                                >
                                                    <i className="fa-solid fa-plus mr-1"></i>
                                                    Bölge Ekle
                                                </button>
                                            </div>
                                            <div className="space-y-2.5">
                                                {(Array.isArray(appBranchDraft.deliveryZones) ? appBranchDraft.deliveryZones : []).map((zone: any, zIdx: number) => (
                                                    <div key={zIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-gray-50 border border-gray-200 rounded-lg p-3">
                                                        <div className="sm:col-span-5">
                                                            <label className="block text-[11px] font-bold text-gray-500 mb-1">Bölge Etiketi</label>
                                                            <input
                                                                type="text"
                                                                value={zone.label || ''}
                                                                onChange={(e) => {
                                                                    const zones = [...(appBranchDraft.deliveryZones || [])];
                                                                    zones[zIdx] = { ...zones[zIdx], label: e.target.value };
                                                                    setAppBranchDraft({ ...appBranchDraft, deliveryZones: zones });
                                                                }}
                                                                placeholder="Örn. Yakın çevre (0 – 1 km)"
                                                                className="w-full bg-white border border-gray-300 rounded-lg px-3 py-1.5 text-sm font-bold text-gray-900"
                                                            />
                                                        </div>
                                                        <div className="sm:col-span-3">
                                                            <label className="block text-[11px] font-bold text-gray-500 mb-1">Maks. Mesafe (km, boş=son)</label>
                                                            <input
                                                                type="number"
                                                                step="0.1"
                                                                min="0.1"
                                                                value={zone.maxKm ?? ''}
                                                                onChange={(e) => {
                                                                    const raw = e.target.value;
                                                                    const zones = [...(appBranchDraft.deliveryZones || [])];
                                                                    zones[zIdx] = { ...zones[zIdx], maxKm: raw === '' ? null : Number(raw) };
                                                                    setAppBranchDraft({ ...appBranchDraft, deliveryZones: zones });
                                                                }}
                                                                placeholder="Sınır yok"
                                                                className="w-full bg-white border border-gray-300 rounded-lg px-3 py-1.5 text-sm font-bold text-gray-900"
                                                            />
                                                        </div>
                                                        <div className="sm:col-span-3">
                                                            <label className="block text-[11px] font-bold text-gray-500 mb-1">Min. Sipariş (TL)</label>
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                step="50"
                                                                value={zone.minOrder ?? 0}
                                                                onChange={(e) => {
                                                                    const zones = [...(appBranchDraft.deliveryZones || [])];
                                                                    zones[zIdx] = { ...zones[zIdx], minOrder: Number(e.target.value) };
                                                                    setAppBranchDraft({ ...appBranchDraft, deliveryZones: zones });
                                                                }}
                                                                className="w-full bg-white border border-gray-300 rounded-lg px-3 py-1.5 text-sm font-bold text-gray-900"
                                                            />
                                                        </div>
                                                        <div className="sm:col-span-1 flex justify-end">
                                                            <button
                                                                type="button"
                                                                disabled={(appBranchDraft.deliveryZones || []).length <= 1}
                                                                onClick={() => {
                                                                    const zones = (appBranchDraft.deliveryZones || []).filter((_: any, i: number) => i !== zIdx);
                                                                    setAppBranchDraft({ ...appBranchDraft, deliveryZones: zones });
                                                                }}
                                                                className="text-gray-400 hover:text-brand-red p-2 disabled:opacity-30"
                                                                title="Bölgeyi sil"
                                                            >
                                                                <i className="fa-solid fa-trash"></i>
                                                            </button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>

                                            <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3.5 space-y-3">
                                                <div>
                                                    <h4 className="text-sm font-black text-amber-950">Uzak Mesafe Kademe Artışı</h4>
                                                    <p className="text-xs text-amber-800">
                                                        {appBranchDraft.distanceStep?.afterKm ?? 3} km sonrası her {appBranchDraft.distanceStep?.stepMeters ?? 100} m için +{appBranchDraft.distanceStep?.addMinOrder ?? 100} TL eklenir.
                                                    </p>
                                                </div>
                                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                    <div>
                                                        <label className="block text-[11px] font-bold text-amber-900 mb-1">Başlangıç (km)</label>
                                                        <input
                                                            type="number"
                                                            step="0.5"
                                                            min="0.5"
                                                            value={appBranchDraft.distanceStep?.afterKm ?? 3}
                                                            onChange={(e) => setAppBranchDraft({
                                                                ...appBranchDraft,
                                                                distanceStep: { ...(appBranchDraft.distanceStep || { stepMeters: 100, addMinOrder: 100 }), afterKm: Number(e.target.value) },
                                                            })}
                                                            className="w-full bg-white border border-amber-300 rounded-lg px-3 py-1.5 text-sm font-bold text-gray-900"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-[11px] font-bold text-amber-900 mb-1">Her Adım (metre)</label>
                                                        <input
                                                            type="number"
                                                            step="10"
                                                            min="10"
                                                            value={appBranchDraft.distanceStep?.stepMeters ?? 100}
                                                            onChange={(e) => setAppBranchDraft({
                                                                ...appBranchDraft,
                                                                distanceStep: { ...(appBranchDraft.distanceStep || { afterKm: 3, addMinOrder: 100 }), stepMeters: Number(e.target.value) },
                                                            })}
                                                            className="w-full bg-white border border-amber-300 rounded-lg px-3 py-1.5 text-sm font-bold text-gray-900"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-[11px] font-bold text-amber-900 mb-1">Eklenen Tutar (TL)</label>
                                                        <input
                                                            type="number"
                                                            step="25"
                                                            min="0"
                                                            value={appBranchDraft.distanceStep?.addMinOrder ?? 100}
                                                            onChange={(e) => setAppBranchDraft({
                                                                ...appBranchDraft,
                                                                distanceStep: { ...(appBranchDraft.distanceStep || { afterKm: 3, stepMeters: 100 }), addMinOrder: Number(e.target.value) },
                                                            })}
                                                            className="w-full bg-white border border-amber-300 rounded-lg px-3 py-1.5 text-sm font-bold text-gray-900"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        {appBranchError && (
                                            <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3.5 py-2.5 text-xs sm:text-sm font-bold flex items-center gap-2">
                                                <i className="fa-solid fa-circle-exclamation shrink-0"></i>
                                                <span>{appBranchError}</span>
                                            </div>
                                        )}

                                        <div className="flex justify-end">
                                            <button
                                                onClick={saveAppRestaurant}
                                                disabled={appAdminSaving}
                                                className="bg-brand-red hover:bg-brand-dark text-white font-bold px-6 py-2.5 rounded-lg text-sm transition-colors disabled:opacity-50"
                                            >
                                                {appAdminSaving ? 'Kaydediliyor...' : 'Şube Ayarlarını Kaydet'}
                                            </button>
                                        </div>
                                    </>
                                ) : (
                                    <p className="text-sm text-red-600 font-bold">Uygulama sunucusuna bağlanılamadı.</p>
                                )}
                            </div>
                        )}

                        {appSubTab === 'codes' && (
                            <div className="space-y-4 animate-fade-in">
                                <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                                    <div>
                                        <p className="text-sm font-bold text-gray-800">İndirim &amp; Hediye Kodları</p>
                                        <p className="text-xs text-gray-500 mt-0.5">
                                            Ana sayfada kampanya kartı açmadan bağımsız kod oluşturabilir, mevcut kodları düzenleyip kapatabilirsiniz.
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        <button
                                            type="button"
                                            disabled={!appMenuDraft || (appMenuDraft.campaigns?.length || 0) >= 20}
                                            onClick={() => {
                                                if (!appMenuDraft) return;
                                                const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
                                                let suffix = '';
                                                for (let i = 0; i < 4; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
                                                const code = `SB-${suffix}`;
                                                const newCodeEntry = {
                                                    id: `kod-${Date.now().toString(36)}`,
                                                    title: `İndirim Kodu ${code}`,
                                                    subtitle: 'Sepette geçerli özel indirim kodu',
                                                    badge: code,
                                                    image: '/images/promo-acilis-10.jpg',
                                                    type: 'promo',
                                                    targetId: '',
                                                    code,
                                                    discountType: 'percent',
                                                    discountValue: 10,
                                                    minSubtotal: 0,
                                                    active: true,
                                                    hiddenFromHome: true,
                                                };
                                                setAppMenuDraft({
                                                    ...appMenuDraft,
                                                    campaigns: [newCodeEntry, ...(appMenuDraft.campaigns || [])],
                                                });
                                            }}
                                            className="bg-gray-800 hover:bg-gray-900 text-white font-bold px-4 py-2 rounded-lg text-sm transition-colors disabled:opacity-50"
                                        >
                                            <i className="fa-solid fa-plus mr-1.5"></i>
                                            Yeni Kod Oluştur
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => saveAppMenu()}
                                            disabled={appAdminSaving || !appMenuDraft}
                                            className="bg-brand-red hover:bg-brand-dark text-white font-bold px-5 py-2 rounded-lg text-sm transition-colors disabled:opacity-50"
                                        >
                                            {appAdminSaving ? 'Kaydediliyor...' : 'Kodları Kaydet'}
                                        </button>
                                    </div>
                                </div>

                                {appMenuDraft ? (() => {
                                    const codeEntries = (appMenuDraft.campaigns || [])
                                        .map((camp: any, idx: number) => ({ camp, idx }))
                                        .filter(({ camp }) => Boolean(camp.code) || Boolean(camp.hiddenFromHome));

                                    if (codeEntries.length === 0) {
                                        return (
                                            <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-sm text-gray-500">
                                                Henüz indirim kodu yok. Yukarıdan <strong>Yeni Kod Oluştur</strong> düğmesine basabilirsiniz.
                                            </div>
                                        );
                                    }

                                    return (
                                        <div className="space-y-3">
                                            {codeEntries.map(({ camp, idx }) => {
                                                const updateCodeItem = (patch: Record<string, unknown>) => {
                                                    const next = [...(appMenuDraft.campaigns || [])];
                                                    next[idx] = { ...next[idx], ...patch };
                                                    setAppMenuDraft({ ...appMenuDraft, campaigns: next });
                                                };
                                                const regenCode = () => {
                                                    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
                                                    let suffix = '';
                                                    for (let i = 0; i < 4; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
                                                    const nextCode = `SB-${suffix}`;
                                                    updateCodeItem({
                                                        code: nextCode,
                                                        ...(camp.hiddenFromHome ? { title: `İndirim Kodu ${nextCode}`, badge: nextCode } : {}),
                                                    });
                                                };
                                                return (
                                                    <div key={camp.id || idx} className={`bg-white border rounded-xl p-4 shadow-sm space-y-3 ${camp.active === false ? 'border-gray-200 opacity-70' : 'border-gray-200'}`}>
                                                        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
                                                            <div className="flex flex-wrap items-center gap-2.5">
                                                                <span className="font-mono font-black text-sm px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200">
                                                                    {camp.code || 'KODSUZ'}
                                                                </span>
                                                                {camp.hiddenFromHome ? (
                                                                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                                                                        Sadece Kod (Ana sayfada gizli)
                                                                    </span>
                                                                ) : (
                                                                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-orange-50 text-brand-red">
                                                                        Kampanya: {camp.title}
                                                                    </span>
                                                                )}
                                                                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-700 cursor-pointer">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={camp.active !== false}
                                                                        onChange={(e) => updateCodeItem({ active: e.target.checked })}
                                                                        className="accent-brand-red"
                                                                    />
                                                                    Aktif
                                                                </label>
                                                            </div>
                                                            <div className="flex items-center gap-2">
                                                                {camp.code && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            navigator.clipboard?.writeText(String(camp.code)).catch(() => {});
                                                                            flashAppMsg(`📋 ${camp.code} panoya kopyalandı.`);
                                                                        }}
                                                                        className="text-xs font-bold text-gray-600 hover:text-gray-900 px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 transition-colors"
                                                                    >
                                                                        <i className="fa-regular fa-copy mr-1"></i>
                                                                        Kopyala
                                                                    </button>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        if (!confirm(`"${camp.code || camp.title}" kodu silinsin mi?`)) return;
                                                                        setAppMenuDraft({
                                                                            ...appMenuDraft,
                                                                            campaigns: (appMenuDraft.campaigns || []).filter((_: any, i: number) => i !== idx),
                                                                        });
                                                                    }}
                                                                    className="text-xs font-bold text-gray-500 hover:text-brand-red px-2.5 py-1 rounded-lg hover:bg-red-50 transition-colors"
                                                                >
                                                                    <i className="fa-solid fa-trash mr-1"></i>
                                                                    Sil
                                                                </button>
                                                            </div>
                                                        </div>

                                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                                            <div>
                                                                <label className="block text-[11px] font-bold text-gray-500 mb-1">Kod</label>
                                                                <div className="flex gap-1.5">
                                                                    <input
                                                                        type="text"
                                                                        maxLength={24}
                                                                        value={camp.code || ''}
                                                                        onChange={(e) => {
                                                                            const val = e.target.value.toUpperCase().replace(/[^A-Z0-9-_]/g, '');
                                                                            updateCodeItem({
                                                                                code: val,
                                                                                ...(camp.hiddenFromHome ? { title: `İndirim Kodu ${val}`, badge: val.slice(0, 12) } : {}),
                                                                            });
                                                                        }}
                                                                        placeholder="Örn. SB10"
                                                                        className="flex-1 min-w-0 bg-gray-50 border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm font-black text-gray-900 uppercase"
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={regenCode}
                                                                        className="bg-gray-800 hover:bg-gray-900 text-white text-xs font-bold px-2.5 py-1.5 rounded-lg shrink-0"
                                                                        title="Rastgele kod üret"
                                                                    >
                                                                        Üret
                                                                    </button>
                                                                </div>
                                                            </div>
                                                            <div>
                                                                <label className="block text-[11px] font-bold text-gray-500 mb-1">İndirim Tipi</label>
                                                                <select
                                                                    value={camp.discountType || 'percent'}
                                                                    onChange={(e) => updateCodeItem({ discountType: e.target.value })}
                                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm font-bold text-gray-900"
                                                                >
                                                                    <option value="percent">% Yüzde İndirim</option>
                                                                    <option value="fixed">TL Sabit İndirim</option>
                                                                </select>
                                                            </div>
                                                            <div>
                                                                <label className="block text-[11px] font-bold text-gray-500 mb-1">İndirim Değeri</label>
                                                                <input
                                                                    type="number"
                                                                    min="0"
                                                                    value={camp.discountValue ?? 0}
                                                                    onChange={(e) => updateCodeItem({ discountValue: Number(e.target.value) })}
                                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm font-bold text-gray-900"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-[11px] font-bold text-gray-500 mb-1">Min. Sepet Tutarı (TL)</label>
                                                                <input
                                                                    type="number"
                                                                    min="0"
                                                                    step="50"
                                                                    value={camp.minSubtotal ?? 0}
                                                                    onChange={(e) => updateCodeItem({ minSubtotal: Number(e.target.value) })}
                                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm font-bold text-gray-900"
                                                                />
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    );
                                })() : (
                                    <div className="bg-white border border-gray-200 rounded-xl p-6 text-center text-sm text-gray-500">
                                        {appAdminLoading ? 'Kodlar yükleniyor...' : 'Uygulama sunucusuna bağlanılamadı.'}
                                    </div>
                                )}
                            </div>
                        )}

                        {appSubTab === 'campaigns' && (
                            <div className="space-y-4 animate-fade-in">
                                <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                                    <p className="text-sm text-gray-600">
                                        Ana sayfada görünen kampanya kartlarını ve sepette geçerli indirim kodlarını yönetin.
                                    </p>
                                    <div className="flex flex-wrap gap-2">
                                        <button
                                            type="button"
                                            disabled={!appMenuDraft || (appMenuDraft.campaigns?.length || 0) >= 20}
                                            onClick={() => {
                                                if (!appMenuDraft) return;
                                                const randomSuffix = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, '9');
                                                const newCampaign = {
                                                    id: `kampanya-${Date.now().toString(36)}`,
                                                    title: 'Yeni Kampanya',
                                                    subtitle: 'Uygulamaya özel fırsat',
                                                    badge: '%10',
                                                    image: '/images/promo-acilis-10.jpg',
                                                    type: 'promo',
                                                    targetId: '',
                                                    code: `SB${randomSuffix}`,
                                                    discountType: 'percent',
                                                    discountValue: 10,
                                                    minSubtotal: 0,
                                                    details: '',
                                                    terms: '',
                                                    active: true,
                                                };
                                                setAppMenuDraft({
                                                    ...appMenuDraft,
                                                    campaigns: [newCampaign, ...(appMenuDraft.campaigns || [])],
                                                });
                                            }}
                                            className="bg-gray-800 hover:bg-gray-900 text-white font-bold px-4 py-2 rounded-lg text-sm transition-colors disabled:opacity-50"
                                        >
                                            <i className="fa-solid fa-plus mr-1.5"></i>
                                            Kampanya / Kod Ekle
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => saveAppMenu()}
                                            disabled={appAdminSaving || !appMenuDraft}
                                            className="bg-brand-red hover:bg-brand-dark text-white font-bold px-5 py-2 rounded-lg text-sm transition-colors disabled:opacity-50"
                                        >
                                            {appAdminSaving ? 'Kaydediliyor...' : 'Kampanyaları Kaydet'}
                                        </button>
                                    </div>
                                </div>

                                {appMenuDraft ? (
                                    (appMenuDraft.campaigns || []).filter((c: any) => !c.hiddenFromHome).length === 0 ? (
                                        <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-sm text-gray-500">
                                            Henüz ana sayfa kampanyası yok. Yukarıdan yeni kampanya ekleyebilirsiniz (bağımsız kodlar için <strong>İndirim Kodları</strong> sekmesini kullanın).
                                        </div>
                                    ) : (
                                        <div className="space-y-4">
                                            {(appMenuDraft.campaigns || []).map((camp: any, cIdx: number) => {
                                                if (camp.hiddenFromHome) return null;
                                                const updateCamp = (patch: Record<string, unknown>) => {
                                                    const next = [...(appMenuDraft.campaigns || [])];
                                                    next[cIdx] = { ...next[cIdx], ...patch };
                                                    setAppMenuDraft({ ...appMenuDraft, campaigns: next });
                                                };
                                                const generateCode = () => {
                                                    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
                                                    let code = 'SB-';
                                                    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
                                                    updateCamp({ code, badge: camp.badge || code });
                                                };
                                                return (
                                                    <div key={camp.id || cIdx} className={`bg-white border rounded-xl p-4 shadow-sm space-y-3 ${camp.active === false ? 'border-gray-200 opacity-70' : 'border-gray-200'}`}>
                                                        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
                                                            <div className="flex items-center gap-3">
                                                                <span className="font-black text-gray-800 text-sm">{camp.title || 'Kampanya'}</span>
                                                                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-700 cursor-pointer">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={camp.active !== false}
                                                                        onChange={(e) => updateCamp({ active: e.target.checked })}
                                                                        className="accent-brand-red"
                                                                    />
                                                                    Aktif
                                                                </label>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    if (!confirm(`"${camp.title || camp.id}" kampanyası silinsin mi?`)) return;
                                                                    setAppMenuDraft({
                                                                        ...appMenuDraft,
                                                                        campaigns: (appMenuDraft.campaigns || []).filter((_: any, i: number) => i !== cIdx),
                                                                    });
                                                                }}
                                                                className="text-xs font-bold text-gray-500 hover:text-brand-red px-2.5 py-1 rounded-lg hover:bg-red-50 transition-colors"
                                                            >
                                                                <i className="fa-solid fa-trash mr-1"></i>
                                                                Kaldır
                                                            </button>
                                                        </div>

                                                        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                                                            <div>
                                                                <label className="block text-[11px] font-bold text-gray-500 mb-1">Başlık</label>
                                                                <input
                                                                    type="text"
                                                                    maxLength={40}
                                                                    value={camp.title || ''}
                                                                    onChange={(e) => updateCamp({ title: e.target.value })}
                                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-1.5 text-sm font-bold text-gray-900"
                                                                />
                                                            </div>
                                                            <div className="md:col-span-2">
                                                                <label className="block text-[11px] font-bold text-gray-500 mb-1">Alt Başlık</label>
                                                                <input
                                                                    type="text"
                                                                    maxLength={60}
                                                                    value={camp.subtitle || ''}
                                                                    onChange={(e) => updateCamp({ subtitle: e.target.value })}
                                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-1.5 text-sm font-bold text-gray-900"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-[11px] font-bold text-gray-500 mb-1">Rozet (ör. SB10)</label>
                                                                <input
                                                                    type="text"
                                                                    maxLength={12}
                                                                    value={camp.badge || ''}
                                                                    onChange={(e) => updateCamp({ badge: e.target.value })}
                                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-1.5 text-sm font-bold text-gray-900"
                                                                />
                                                            </div>
                                                        </div>

                                                        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                                                            <div>
                                                                <label className="block text-[11px] font-bold text-gray-500 mb-1">Tür</label>
                                                                <select
                                                                    value={camp.type || 'promo'}
                                                                    onChange={(e) => {
                                                                        const nextType = e.target.value;
                                                                        const fallbackTarget = nextType === 'category'
                                                                            ? (appMenuDraft.categories[0]?.id || '')
                                                                            : nextType === 'product'
                                                                                ? (appMenuDraft.products[0]?.id || '')
                                                                                : '';
                                                                        updateCamp({ type: nextType, targetId: fallbackTarget });
                                                                    }}
                                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-1.5 text-sm font-bold text-gray-900"
                                                                >
                                                                    <option value="promo">Bilgi / Kod Kartı</option>
                                                                    <option value="category">Kategoriye Yönlendir</option>
                                                                    <option value="product">Ürüne Yönlendir</option>
                                                                </select>
                                                            </div>
                                                            {camp.type === 'category' && (
                                                                <div>
                                                                    <label className="block text-[11px] font-bold text-gray-500 mb-1">Hedef Kategori</label>
                                                                    <select
                                                                        value={camp.targetId || ''}
                                                                        onChange={(e) => updateCamp({ targetId: e.target.value })}
                                                                        className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-1.5 text-sm font-bold text-gray-900"
                                                                    >
                                                                        {appMenuDraft.categories.map((cat: any) => (
                                                                            <option key={cat.id} value={cat.id}>{cat.name}</option>
                                                                        ))}
                                                                    </select>
                                                                </div>
                                                            )}
                                                            {camp.type === 'product' && (
                                                                <div>
                                                                    <label className="block text-[11px] font-bold text-gray-500 mb-1">Hedef Ürün</label>
                                                                    <select
                                                                        value={camp.targetId || ''}
                                                                        onChange={(e) => updateCamp({ targetId: e.target.value })}
                                                                        className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-1.5 text-sm font-bold text-gray-900"
                                                                    >
                                                                        {appMenuDraft.products.map((prod: any) => (
                                                                            <option key={prod.id} value={prod.id}>{prod.name}</option>
                                                                        ))}
                                                                    </select>
                                                                </div>
                                                            )}
                                                            <div className="md:col-span-2">
                                                                <label className="block text-[11px] font-bold text-gray-500 mb-1">Görsel Yolu / Hazır Görsel</label>
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    {camp.image && (
                                                                        <img
                                                                            key={camp.image}
                                                                            src={camp.image}
                                                                            alt={camp.title || 'Kampanya görseli'}
                                                                            loading="lazy"
                                                                            decoding="async"
                                                                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                                                            className="w-8 h-8 rounded-lg object-cover border border-gray-200 shrink-0 bg-gray-100"
                                                                        />
                                                                    )}
                                                                    <select
                                                                        value={['/images/promo-acilis-10.jpg', '/images/promo-ucretsiz-teslimat.jpg', '/images/promo-gel-al.jpg', '/images/kampanya-ogle.jpg', '/images/kampanya-aile.jpg'].includes(camp.image) ? camp.image : 'custom'}
                                                                        onChange={(e) => { if (e.target.value !== 'custom') updateCamp({ image: e.target.value }); }}
                                                                        className="bg-gray-50 border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-gray-900"
                                                                    >
                                                                        <option value="/images/promo-acilis-10.jpg">Açılış %10</option>
                                                                        <option value="/images/promo-ucretsiz-teslimat.jpg">Ücretsiz Teslimat</option>
                                                                        <option value="/images/promo-gel-al.jpg">Gel Al</option>
                                                                        <option value="/images/kampanya-ogle.jpg">Öğle Fırsatı</option>
                                                                        <option value="/images/kampanya-aile.jpg">Aile Menü</option>
                                                                        <option value="custom">Özel URL / Yüklenen</option>
                                                                    </select>
                                                                    <input
                                                                        type="text"
                                                                        value={camp.image || ''}
                                                                        onChange={(e) => updateCamp({ image: e.target.value })}
                                                                        placeholder="/images/promo-acilis-10.jpg"
                                                                        className="flex-1 min-w-[140px] bg-gray-50 border border-gray-300 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-900"
                                                                    />
                                                                    <label className="cursor-pointer bg-gray-800 hover:bg-gray-900 text-white text-xs font-bold px-3 py-1.5 rounded-lg shrink-0 inline-flex items-center gap-1.5">
                                                                        {uploadingImage === `campaign-${camp.id || cIdx}` ? (
                                                                            <>
                                                                                <i className="fa-solid fa-circle-notch fa-spin"></i>
                                                                                <span>Yükleniyor</span>
                                                                            </>
                                                                        ) : (
                                                                            <>
                                                                                <i className="fa-solid fa-camera"></i>
                                                                                <span>Görsel Yükle</span>
                                                                            </>
                                                                        )}
                                                                        <input
                                                                            type="file"
                                                                            accept="image/*"
                                                                            className="hidden"
                                                                            disabled={uploadingImage === `campaign-${camp.id || cIdx}`}
                                                                            onChange={async (e) => {
                                                                                const file = e.target.files?.[0];
                                                                                e.target.value = '';
                                                                                if (!file) return;
                                                                                const url = await uploadImageToImgbb(`campaign-${camp.id || cIdx}`, file);
                                                                                if (url) updateCamp({ image: url });
                                                                            }}
                                                                        />
                                                                    </label>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-gray-50 border border-gray-200 rounded-lg p-3">
                                                            <div>
                                                                <label className="block text-[11px] font-bold text-gray-500 mb-1">İndirim Kodu (opsiyonel)</label>
                                                                <div className="flex gap-1.5">
                                                                    <input
                                                                        type="text"
                                                                        maxLength={24}
                                                                        value={camp.code || ''}
                                                                        onChange={(e) => updateCamp({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9-_]/g, '') })}
                                                                        placeholder="Örn. SB10"
                                                                        className="flex-1 min-w-0 bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm font-black text-gray-900 uppercase"
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={generateCode}
                                                                        className="bg-gray-800 hover:bg-gray-900 text-white text-xs font-bold px-2.5 py-1.5 rounded-lg shrink-0"
                                                                        title="Rastgele kod üret"
                                                                    >
                                                                        Üret
                                                                    </button>
                                                                </div>
                                                            </div>
                                                            <div>
                                                                <label className="block text-[11px] font-bold text-gray-500 mb-1">İndirim Tipi</label>
                                                                <select
                                                                    value={camp.discountType || 'percent'}
                                                                    onChange={(e) => updateCamp({ discountType: e.target.value })}
                                                                    className="w-full bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm font-bold text-gray-900"
                                                                >
                                                                    <option value="percent">% Yüzde İndirim</option>
                                                                    <option value="fixed">TL Sabit İndirim</option>
                                                                </select>
                                                            </div>
                                                            <div>
                                                                <label className="block text-[11px] font-bold text-gray-500 mb-1">İndirim Değeri</label>
                                                                <input
                                                                    type="number"
                                                                    min="0"
                                                                    value={camp.discountValue ?? 0}
                                                                    onChange={(e) => updateCamp({ discountValue: Number(e.target.value) })}
                                                                    className="w-full bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm font-bold text-gray-900"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-[11px] font-bold text-gray-500 mb-1">Min. Sepet (TL)</label>
                                                                <input
                                                                    type="number"
                                                                    min="0"
                                                                    step="50"
                                                                    value={camp.minSubtotal ?? 0}
                                                                    onChange={(e) => updateCamp({ minSubtotal: Number(e.target.value) })}
                                                                    className="w-full bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm font-bold text-gray-900"
                                                                />
                                                            </div>
                                                        </div>

                                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                            <div>
                                                                <label className="block text-[11px] font-bold text-gray-500 mb-1">Detay Açıklaması</label>
                                                                <textarea
                                                                    rows={2}
                                                                    maxLength={400}
                                                                    value={camp.details || ''}
                                                                    onChange={(e) => updateCamp({ details: e.target.value })}
                                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-1.5 text-xs font-medium text-gray-900"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-[11px] font-bold text-gray-500 mb-1">Koşullar</label>
                                                                <textarea
                                                                    rows={2}
                                                                    maxLength={240}
                                                                    value={camp.terms || ''}
                                                                    onChange={(e) => updateCamp({ terms: e.target.value })}
                                                                    className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-1.5 text-xs font-medium text-gray-900"
                                                                />
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )
                                ) : (
                                    <div className="bg-white border border-gray-200 rounded-xl p-6 text-center text-sm text-gray-500">
                                        {appAdminLoading ? 'Kampanyalar yükleniyor...' : 'Uygulama sunucusuna bağlanılamadı.'}
                                    </div>
                                )}
                            </div>
                        )}

                        {appSubTab === 'menu' && (
                            <div className="space-y-4 animate-fade-in">
                                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                                    <div className="space-y-1 min-w-0">
                                        <p className="text-sm text-gray-600">
                                            Mobil uygulama kategorilerini, ürünlerini, fiyatlarını, <strong>Ekstra / Seçenek Kutucuklarını</strong> ve <strong>Çok Sevilenler</strong> vitrinini buradan yönetin.
                                        </p>
                                        {appMenuDraft && (
                                            <p className="text-xs font-bold text-amber-700">
                                                <i className="fa-solid fa-star text-amber-500 mr-1"></i>
                                                Çok Sevilen seçili: {(appMenuDraft.products || []).filter((p: any) => p.featured).length} ürün (en fazla ilk 8 görünür)
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        <button
                                            type="button"
                                            disabled={!appMenuDraft || (appMenuDraft.categories?.length || 0) >= 30}
                                            onClick={() => setAddingCategoryOpen((v) => !v)}
                                            className="bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold px-3.5 py-2 rounded-lg text-xs sm:text-sm transition-colors disabled:opacity-50"
                                        >
                                            <i className="fa-solid fa-folder-plus mr-1.5"></i>
                                            Yeni Kategori
                                        </button>
                                        {appMenuDraft?.categories?.length > 0 && (
                                            <button
                                                type="button"
                                                disabled={(appMenuDraft.products?.length || 0) >= 300}
                                                onClick={() => handleAddAppProduct(appMenuDraft.categories[0].id)}
                                                className="bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold px-3.5 py-2 rounded-lg text-xs sm:text-sm transition-colors disabled:opacity-50"
                                            >
                                                <i className="fa-solid fa-plus mr-1.5"></i>
                                                Yeni Ürün Ekle
                                            </button>
                                        )}
                                        {menuData && (
                                            <button
                                                onClick={syncFromWebMenu}
                                                disabled={appAdminSaving || !appMenuDraft}
                                                className="bg-gray-800 hover:bg-gray-900 text-white font-bold px-3.5 py-2 rounded-lg text-xs sm:text-sm transition-colors disabled:opacity-50"
                                                title="sbaspava.com QR menüsündeki yeni ürün ve fiyatları mevcut opsiyonları bozmadan aktar"
                                            >
                                                <i className="fa-solid fa-arrows-rotate mr-1.5"></i>
                                                QR Menüden Eşitle
                                            </button>
                                        )}
                                        <button
                                            onClick={() => saveAppMenu()}
                                            disabled={appAdminSaving || !appMenuDraft}
                                            className="bg-brand-red hover:bg-brand-dark text-white font-bold px-5 py-2 rounded-lg text-xs sm:text-sm transition-colors disabled:opacity-50"
                                        >
                                            {appAdminSaving ? 'Kaydediliyor...' : 'Menüyü Kaydet'}
                                        </button>
                                    </div>
                                </div>

                                {addingCategoryOpen && appMenuDraft && (
                                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-2.5">
                                        <input
                                            type="text"
                                            value={newCategoryName}
                                            onChange={(e) => setNewCategoryName(e.target.value)}
                                            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddAppCategory(); } }}
                                            placeholder="Yeni kategori adı (Örn: Salatalar, Soğuk İçecekler)"
                                            className="flex-1 min-w-0 bg-white border border-amber-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                                        />
                                        <div className="flex items-center gap-2 shrink-0">
                                            <button
                                                type="button"
                                                onClick={handleAddAppCategory}
                                                className="bg-brand-red hover:bg-brand-dark text-white font-bold px-4 py-2 rounded-lg text-xs sm:text-sm"
                                            >
                                                Ekle
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => { setAddingCategoryOpen(false); setNewCategoryName(''); }}
                                                className="bg-white border border-gray-300 text-gray-600 font-bold px-3 py-2 rounded-lg text-xs sm:text-sm"
                                            >
                                                Vazgeç
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {appMenuDraft ? (
                                    <div className="space-y-4">
                                        {appMenuDraft.categories.map((cat: any, cIdx: number) => {
                                            const items = appMenuDraft.products.filter((p: any) => p.categoryId === cat.id);
                                            const updateCat = (patch: Record<string, unknown>) => {
                                                setAppMenuDraft({
                                                    ...appMenuDraft,
                                                    categories: appMenuDraft.categories.map((c: any) =>
                                                        c.id === cat.id ? { ...c, ...patch } : c
                                                    ),
                                                });
                                            };
                                            const updateProd = (prodId: string, patch: Record<string, unknown>) => {
                                                setAppMenuDraft({
                                                    ...appMenuDraft,
                                                    products: appMenuDraft.products.map((p: any) =>
                                                        p.id === prodId ? { ...p, ...patch } : p
                                                    ),
                                                });
                                            };

                                            return (
                                                <div key={cat.id} className="bg-white border border-gray-200 rounded-xl p-3.5 sm:p-4 shadow-sm space-y-3">
                                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b pb-3">
                                                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                            {cat.image && (
                                                                <img
                                                                    src={cat.image}
                                                                    alt={cat.name}
                                                                    loading="lazy"
                                                                    decoding="async"
                                                                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                                                    className="w-10 h-10 rounded-lg object-cover border border-gray-200 shrink-0 bg-gray-100"
                                                                />
                                                            )}
                                                            <div className="min-w-0 flex-1 space-y-1">
                                                                <div className="flex items-center gap-2">
                                                                    <input
                                                                        type="text"
                                                                        value={cat.name || ''}
                                                                        onChange={(e) => updateCat({ name: e.target.value, shortName: e.target.value.slice(0, 24) })}
                                                                        className="min-w-0 flex-1 text-base sm:text-lg font-black text-gray-800 bg-gray-50 border border-gray-200 focus:border-brand-red outline-none rounded-lg px-2.5 py-1"
                                                                        placeholder="Kategori Adı"
                                                                    />
                                                                    <label className="inline-flex items-center gap-1 text-xs font-bold text-gray-600 cursor-pointer shrink-0">
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={cat.active !== false}
                                                                            onChange={(e) => updateCat({ active: e.target.checked })}
                                                                            className="accent-brand-red"
                                                                        />
                                                                        Aktif
                                                                    </label>
                                                                </div>
                                                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                                                    <input
                                                                        type="text"
                                                                        value={cat.image || ''}
                                                                        onChange={(e) => updateCat({ image: e.target.value })}
                                                                        placeholder="/images/kebaplar.jpg"
                                                                        className="flex-1 min-w-[140px] bg-gray-50 border border-gray-200 rounded px-2 py-1 text-[11px] font-semibold text-gray-700"
                                                                    />
                                                                    <label className="cursor-pointer bg-gray-800 hover:bg-gray-900 text-white font-bold px-2.5 py-1 rounded inline-flex items-center gap-1 shrink-0">
                                                                        {uploadingImage === `app-cat-${cat.id}` ? (
                                                                            <i className="fa-solid fa-circle-notch fa-spin"></i>
                                                                        ) : (
                                                                            <i className="fa-solid fa-camera"></i>
                                                                        )}
                                                                        <span>Kategori Görseli</span>
                                                                        <input
                                                                            type="file"
                                                                            accept="image/*"
                                                                            className="hidden"
                                                                            disabled={uploadingImage === `app-cat-${cat.id}`}
                                                                            onChange={async (e) => {
                                                                                const file = e.target.files?.[0];
                                                                                e.target.value = '';
                                                                                if (!file) return;
                                                                                const url = await uploadImageToImgbb(`app-cat-${cat.id}`, file);
                                                                                if (url) updateCat({ image: url });
                                                                            }}
                                                                        />
                                                                    </label>
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleAddAppProduct(cat.id)}
                                                                className="bg-brand-red/10 hover:bg-brand-red/20 text-brand-red font-bold text-xs px-2.5 py-1.5 rounded-lg transition-colors"
                                                            >
                                                                + Ürün Ekle
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={cIdx === 0}
                                                                onClick={() => moveAppCategory(cIdx, -1)}
                                                                className="w-7 h-7 bg-gray-100 hover:bg-gray-200 rounded text-gray-600 text-xs disabled:opacity-30"
                                                                title="Yukarı taşı"
                                                            >
                                                                <i className="fa-solid fa-chevron-up"></i>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={cIdx === appMenuDraft.categories.length - 1}
                                                                onClick={() => moveAppCategory(cIdx, 1)}
                                                                className="w-7 h-7 bg-gray-100 hover:bg-gray-200 rounded text-gray-600 text-xs disabled:opacity-30"
                                                                title="Aşağı taşı"
                                                            >
                                                                <i className="fa-solid fa-chevron-down"></i>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteAppCategory(cat)}
                                                                className="w-7 h-7 bg-transparent hover:bg-red-50 text-gray-400 hover:text-red-600 rounded text-xs"
                                                                title="Kategoriyi sil"
                                                            >
                                                                <i className="fa-solid fa-trash-can"></i>
                                                            </button>
                                                        </div>
                                                    </div>

                                                    {items.length === 0 ? (
                                                        <div className="text-center py-4 bg-gray-50 rounded-lg border border-dashed border-gray-200 text-xs text-gray-500">
                                                            Bu kategoride henüz ürün yok. Yukarıdan <strong>+ Ürün Ekle</strong> ile ekleyebilirsiniz.
                                                        </div>
                                                    ) : (
                                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                            {items.map((prod: any) => {
                                                                const isExpanded = expandedAppProductId === prod.id;
                                                                const extras: any[] = Array.isArray(prod.extras) ? prod.extras : [];
                                                                const removals: string[] = Array.isArray(prod.removals) ? prod.removals : [];
                                                                const draftEx = newExtraDraft[prod.id] || { name: '', price: '' };
                                                                const draftRem = newRemovalDraft[prod.id] || '';
                                                                const addQuickExtra = (idHint: string, name: string, price: number) => {
                                                                    if (extras.some((ex) => ex.id === idHint || normalizeText(ex.name) === normalizeText(name))) return;
                                                                    updateProd(prod.id, { extras: [...extras, { id: idHint, name, price }] });
                                                                };

                                                                return (
                                                                    <div key={prod.id} className={`p-3 rounded-lg border space-y-2.5 ${prod.active === false ? 'bg-gray-50 opacity-75 border-gray-200' : 'bg-gray-50/70 border-gray-200'} ${isExpanded ? 'md:col-span-2 ring-1 ring-brand-red/30 bg-white' : ''}`}>
                                                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                                                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                                                                <img
                                                                                    src={prod.image || '/images/adana.jpg'}
                                                                                    alt={prod.name}
                                                                                    loading="lazy"
                                                                                    decoding="async"
                                                                                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                                                                    className="w-12 h-12 rounded-lg object-cover border border-gray-200 shrink-0 bg-gray-100"
                                                                                />
                                                                                <div className="min-w-0 flex-1">
                                                                                    <p className="font-bold text-gray-900 break-words sm:truncate">{prod.name}</p>
                                                                                    <div className="flex flex-wrap items-center gap-2 mt-1">
                                                                                        <label className="inline-flex items-center gap-1 text-xs text-gray-600 cursor-pointer">
                                                                                            <input
                                                                                                type="checkbox"
                                                                                                checked={prod.active !== false}
                                                                                                onChange={(e) => updateProd(prod.id, { active: e.target.checked })}
                                                                                                className="accent-brand-red"
                                                                                            />
                                                                                            Satışta
                                                                                        </label>
                                                                                        <label className={`inline-flex items-center gap-1 text-xs font-bold cursor-pointer px-2 py-0.5 rounded-full border ${prod.featured ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-white text-gray-500 border-gray-200'}`}>
                                                                                            <input
                                                                                                type="checkbox"
                                                                                                checked={Boolean(prod.featured)}
                                                                                                onChange={(e) => updateProd(prod.id, { featured: e.target.checked })}
                                                                                                className="accent-amber-500"
                                                                                            />
                                                                                            <i className={`fa-solid fa-star text-[10px] ${prod.featured ? 'text-amber-500' : 'text-gray-400'}`}></i>
                                                                                            Çok Sevilen
                                                                                        </label>
                                                                                        <span className="text-[11px] font-semibold text-gray-500">
                                                                                            {extras.length} seçenek · {removals.length} çıkarılacak
                                                                                        </span>
                                                                                    </div>
                                                                                </div>
                                                                            </div>

                                                                            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
                                                                                <div className="flex items-center gap-1.5">
                                                                                    <input
                                                                                        type="number"
                                                                                        min="1"
                                                                                        value={prod.price ?? ''}
                                                                                        onChange={(e) => {
                                                                                            const val = Number(e.target.value);
                                                                                            updateProd(prod.id, { price: Number.isFinite(val) ? val : 0 });
                                                                                        }}
                                                                                        className="w-20 sm:w-24 bg-white border border-gray-300 rounded-lg px-2 py-1.5 text-sm font-bold text-gray-900"
                                                                                    />
                                                                                    <span className="text-xs font-bold text-gray-500">TL</span>
                                                                                </div>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => setExpandedAppProductId(isExpanded ? null : prod.id)}
                                                                                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${isExpanded ? 'bg-brand-red text-white border-brand-red' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'}`}
                                                                                >
                                                                                    <i className={`fa-solid ${isExpanded ? 'fa-chevron-up' : 'fa-sliders'} mr-1`}></i>
                                                                                    {isExpanded ? 'Kapat' : 'Düzenle & Opsiyon'}
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => handleDeleteAppProduct(prod)}
                                                                                    className="p-1.5 text-gray-400 hover:text-red-600 rounded"
                                                                                    title="Ürünü Sil"
                                                                                >
                                                                                    <i className="fa-solid fa-trash-can text-xs"></i>
                                                                                </button>
                                                                            </div>
                                                                        </div>

                                                                        {isExpanded && (
                                                                            <div className="pt-3 border-t border-gray-200 space-y-4">
                                                                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                                                                    <div>
                                                                                        <label className="block text-[11px] font-bold text-gray-500 mb-1">Ürün Adı</label>
                                                                                        <input
                                                                                            type="text"
                                                                                            value={prod.name || ''}
                                                                                            onChange={(e) => updateProd(prod.id, { name: e.target.value })}
                                                                                            className="w-full bg-gray-50 border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm font-bold text-gray-900"
                                                                                        />
                                                                                    </div>
                                                                                    <div>
                                                                                        <label className="block text-[11px] font-bold text-gray-500 mb-1">Kategori</label>
                                                                                        <select
                                                                                            value={prod.categoryId || ''}
                                                                                            onChange={(e) => updateProd(prod.id, { categoryId: e.target.value })}
                                                                                            className="w-full bg-gray-50 border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm font-bold text-gray-900"
                                                                                        >
                                                                                            {appMenuDraft.categories.map((c: any) => (
                                                                                                <option key={c.id} value={c.id}>{c.name}</option>
                                                                                            ))}
                                                                                        </select>
                                                                                    </div>
                                                                                    <div>
                                                                                        <label className="block text-[11px] font-bold text-gray-500 mb-1">Rozet (İsteğe bağlı)</label>
                                                                                        <input
                                                                                            type="text"
                                                                                            value={prod.badge || ''}
                                                                                            onChange={(e) => updateProd(prod.id, { badge: e.target.value || null })}
                                                                                            placeholder="Şefin Seçimi / Çok Satan"
                                                                                            className="w-full bg-gray-50 border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm font-bold text-gray-900"
                                                                                        />
                                                                                    </div>
                                                                                    <div className="sm:col-span-2">
                                                                                        <label className="block text-[11px] font-bold text-gray-500 mb-1">Açıklama</label>
                                                                                        <textarea
                                                                                            rows={2}
                                                                                            value={prod.description || ''}
                                                                                            onChange={(e) => updateProd(prod.id, { description: e.target.value })}
                                                                                            placeholder="İçerik ve servis bilgisi..."
                                                                                            className="w-full bg-gray-50 border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs font-medium text-gray-800"
                                                                                        />
                                                                                    </div>
                                                                                    <div className="grid grid-cols-3 gap-2">
                                                                                        <div>
                                                                                            <label className="block text-[11px] font-bold text-gray-500 mb-1">Eski Fiyat</label>
                                                                                            <input
                                                                                                type="number"
                                                                                                value={prod.oldPrice ?? ''}
                                                                                                onChange={(e) => updateProd(prod.id, { oldPrice: e.target.value ? Number(e.target.value) : null })}
                                                                                                placeholder="Yok"
                                                                                                className="w-full bg-gray-50 border border-gray-300 rounded-lg px-2 py-1.5 text-xs font-bold text-gray-900"
                                                                                            />
                                                                                        </div>
                                                                                        <div>
                                                                                            <label className="block text-[11px] font-bold text-gray-500 mb-1">Hazırlık (dk)</label>
                                                                                            <input
                                                                                                type="number"
                                                                                                min="1"
                                                                                                value={prod.prepMinutes ?? 20}
                                                                                                onChange={(e) => updateProd(prod.id, { prepMinutes: Number(e.target.value) || 20 })}
                                                                                                className="w-full bg-gray-50 border border-gray-300 rounded-lg px-2 py-1.5 text-xs font-bold text-gray-900"
                                                                                            />
                                                                                        </div>
                                                                                        <div>
                                                                                            <label className="block text-[11px] font-bold text-gray-500 mb-1">Kalori</label>
                                                                                            <input
                                                                                                type="number"
                                                                                                value={prod.calories ?? ''}
                                                                                                onChange={(e) => updateProd(prod.id, { calories: e.target.value ? Number(e.target.value) : null })}
                                                                                                placeholder="—"
                                                                                                className="w-full bg-gray-50 border border-gray-300 rounded-lg px-2 py-1.5 text-xs font-bold text-gray-900"
                                                                                            />
                                                                                        </div>
                                                                                    </div>
                                                                                    <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-2">
                                                                                        <label className="inline-flex items-center gap-1.5 text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-2.5 py-1.5 rounded-lg cursor-pointer shrink-0">
                                                                                            <input
                                                                                                type="checkbox"
                                                                                                checked={Boolean(prod.spicy)}
                                                                                                onChange={(e) => updateProd(prod.id, { spicy: e.target.checked })}
                                                                                                className="accent-brand-red"
                                                                                            />
                                                                                            <i className="fa-solid fa-fire"></i> Acılı Ürün İşareti
                                                                                        </label>
                                                                                        <input
                                                                                            type="text"
                                                                                            value={prod.image || ''}
                                                                                            onChange={(e) => updateProd(prod.id, { image: e.target.value })}
                                                                                            placeholder="Görsel URL veya /images/adana.jpg"
                                                                                            className="flex-1 min-w-[160px] bg-gray-50 border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-gray-800"
                                                                                        />
                                                                                        <label className="cursor-pointer bg-gray-800 hover:bg-gray-900 text-white text-xs font-bold px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 shrink-0">
                                                                                            {uploadingImage === `app-prod-${prod.id}` ? (
                                                                                                <i className="fa-solid fa-circle-notch fa-spin"></i>
                                                                                            ) : (
                                                                                                <i className="fa-solid fa-camera"></i>
                                                                                            )}
                                                                                            <span>Görsel Yükle</span>
                                                                                            <input
                                                                                                type="file"
                                                                                                accept="image/*"
                                                                                                className="hidden"
                                                                                                disabled={uploadingImage === `app-prod-${prod.id}`}
                                                                                                onChange={async (e) => {
                                                                                                    const file = e.target.files?.[0];
                                                                                                    e.target.value = '';
                                                                                                    if (!file) return;
                                                                                                    const url = await uploadImageToImgbb(`app-prod-${prod.id}`, file);
                                                                                                    if (url) updateProd(prod.id, { image: url });
                                                                                                }}
                                                                                            />
                                                                                        </label>
                                                                                    </div>
                                                                                </div>

                                                                                {/* Alt Kutucuklar #1: Ekstra / Tercih Seçenekleri */}
                                                                                <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 space-y-2.5">
                                                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                                                        <span className="text-xs font-black text-gray-800">
                                                                                            <i className="fa-solid fa-square-check text-brand-red mr-1.5"></i>
                                                                                            Ekstra / Tercih Kutucukları (0 TL = Ücretsiz seçim)
                                                                                        </span>
                                                                                        <div className="flex flex-wrap gap-1.5">
                                                                                            <button
                                                                                                type="button"
                                                                                                onClick={() => addQuickExtra('porsiyon-15', '1.5 Porsiyon', Math.round((Number(prod.price) || 0) * 0.5))}
                                                                                                className="text-[11px] font-bold bg-white hover:bg-gray-100 border border-gray-300 px-2 py-1 rounded"
                                                                                            >
                                                                                                + 1.5 Porsiyon
                                                                                            </button>
                                                                                            <button
                                                                                                type="button"
                                                                                                onClick={() => addQuickExtra('acili', 'Acılı olsun', 0)}
                                                                                                className="text-[11px] font-bold bg-white hover:bg-gray-100 border border-gray-300 px-2 py-1 rounded"
                                                                                            >
                                                                                                + Acılı
                                                                                            </button>
                                                                                            <button
                                                                                                type="button"
                                                                                                onClick={() => addQuickExtra('durum', 'Dürüm olarak hazırla', 0)}
                                                                                                className="text-[11px] font-bold bg-white hover:bg-gray-100 border border-gray-300 px-2 py-1 rounded"
                                                                                            >
                                                                                                + Dürüm
                                                                                            </button>
                                                                                            <button
                                                                                                type="button"
                                                                                                onClick={() => addQuickExtra('ekstra-lavas', 'Ekstra sıcak lavaş', 20)}
                                                                                                className="text-[11px] font-bold bg-white hover:bg-gray-100 border border-gray-300 px-2 py-1 rounded"
                                                                                            >
                                                                                                + Lavaş
                                                                                            </button>
                                                                                        </div>
                                                                                    </div>
                                                                                    {extras.length > 0 && (
                                                                                        <div className="space-y-1.5">
                                                                                            {extras.map((ex: any, exIdx: number) => (
                                                                                                <div key={`${ex.id}-${exIdx}`} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                                                                                                    <input
                                                                                                        type="text"
                                                                                                        value={ex.name || ''}
                                                                                                        onChange={(e) => {
                                                                                                            const nextExtras = extras.map((entry, idx) =>
                                                                                                                idx === exIdx ? { ...entry, name: e.target.value } : entry
                                                                                                            );
                                                                                                            updateProd(prod.id, { extras: nextExtras });
                                                                                                        }}
                                                                                                        placeholder="Seçenek adı"
                                                                                                        className="flex-1 min-w-[140px] bg-white border border-gray-300 rounded px-2.5 py-1 text-xs font-bold text-gray-800"
                                                                                                    />
                                                                                                    <div className="flex items-center gap-1 shrink-0">
                                                                                                        <input
                                                                                                            type="number"
                                                                                                            min="0"
                                                                                                            value={ex.price ?? 0}
                                                                                                            onChange={(e) => {
                                                                                                                const val = Math.max(0, Number(e.target.value) || 0);
                                                                                                                const nextExtras = extras.map((entry, idx) =>
                                                                                                                    idx === exIdx ? { ...entry, price: val } : entry
                                                                                                                );
                                                                                                                updateProd(prod.id, { extras: nextExtras });
                                                                                                            }}
                                                                                                            className="w-20 bg-white border border-gray-300 rounded px-2 py-1 text-xs font-bold text-gray-800"
                                                                                                        />
                                                                                                        <span className="text-[11px] font-bold text-gray-500">TL</span>
                                                                                                        <button
                                                                                                            type="button"
                                                                                                            onClick={() => updateProd(prod.id, { extras: extras.filter((_, idx) => idx !== exIdx) })}
                                                                                                            className="text-red-500 hover:text-red-700 px-1.5 py-1 text-xs font-bold"
                                                                                                            title="Seçeneği sil"
                                                                                                        >
                                                                                                            ×
                                                                                                        </button>
                                                                                                    </div>
                                                                                                </div>
                                                                                            ))}
                                                                                        </div>
                                                                                    )}
                                                                                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-1">
                                                                                        <input
                                                                                            type="text"
                                                                                            value={draftEx.name}
                                                                                            onChange={(e) => setNewExtraDraft({ ...newExtraDraft, [prod.id]: { ...draftEx, name: e.target.value } })}
                                                                                            placeholder="Yeni seçenek (Örn: Kaşar peynirli)"
                                                                                            className="flex-1 min-w-[140px] bg-white border border-gray-300 rounded px-2.5 py-1.5 text-xs font-semibold text-gray-800"
                                                                                        />
                                                                                        <input
                                                                                            type="number"
                                                                                            min="0"
                                                                                            value={draftEx.price}
                                                                                            onChange={(e) => setNewExtraDraft({ ...newExtraDraft, [prod.id]: { ...draftEx, price: e.target.value } })}
                                                                                            placeholder="Ek TL (0=ücretsiz)"
                                                                                            className="w-28 bg-white border border-gray-300 rounded px-2.5 py-1.5 text-xs font-semibold text-gray-800"
                                                                                        />
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => {
                                                                                                const nm = draftEx.name.trim();
                                                                                                if (!nm) return;
                                                                                                const pr = Math.max(0, Number(draftEx.price) || 0);
                                                                                                let exId = slugifyAppId(nm);
                                                                                                if (extras.some((ex) => ex.id === exId)) exId = `${exId}-${extras.length + 1}`;
                                                                                                updateProd(prod.id, { extras: [...extras, { id: exId, name: nm, price: pr }] });
                                                                                                setNewExtraDraft({ ...newExtraDraft, [prod.id]: { name: '', price: '' } });
                                                                                            }}
                                                                                            className="bg-gray-800 hover:bg-gray-900 text-white font-bold px-3 py-1.5 rounded text-xs shrink-0"
                                                                                        >
                                                                                            + Ekle
                                                                                        </button>
                                                                                    </div>
                                                                                </div>

                                                                                {/* Alt Kutucuklar #2: Çıkarılabilir Malzemeler */}
                                                                                <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 space-y-2.5">
                                                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                                                        <span className="text-xs font-black text-gray-800">
                                                                                            <i className="fa-solid fa-ban text-gray-500 mr-1.5"></i>
                                                                                            Çıkarılabilecek Malzemeler
                                                                                        </span>
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => {
                                                                                                const merged = Array.from(new Set([...removals, 'Soğan', 'Domates', 'Maydanoz', 'Biber']));
                                                                                                updateProd(prod.id, { removals: merged });
                                                                                            }}
                                                                                            className="text-[11px] font-bold bg-white hover:bg-gray-100 border border-gray-300 px-2 py-1 rounded"
                                                                                        >
                                                                                            + Standart Garnitür Ekle
                                                                                        </button>
                                                                                    </div>
                                                                                    {removals.length > 0 && (
                                                                                        <div className="flex flex-wrap gap-1.5">
                                                                                            {removals.map((rem, rIdx) => (
                                                                                                <span key={`${rem}-${rIdx}`} className="inline-flex items-center gap-1.5 bg-white border border-gray-300 rounded-full px-2.5 py-0.5 text-xs font-bold text-gray-700">
                                                                                                    {rem}
                                                                                                    <button
                                                                                                        type="button"
                                                                                                        onClick={() => updateProd(prod.id, { removals: removals.filter((_, idx) => idx !== rIdx) })}
                                                                                                        className="text-red-500 hover:text-red-700 font-black"
                                                                                                        title="Kaldır"
                                                                                                    >
                                                                                                        ×
                                                                                                    </button>
                                                                                                </span>
                                                                                            ))}
                                                                                        </div>
                                                                                    )}
                                                                                    <div className="flex items-center gap-2">
                                                                                        <input
                                                                                            type="text"
                                                                                            value={draftRem}
                                                                                            onChange={(e) => setNewRemovalDraft({ ...newRemovalDraft, [prod.id]: e.target.value })}
                                                                                            onKeyDown={(e) => {
                                                                                                if (e.key === 'Enter') {
                                                                                                    e.preventDefault();
                                                                                                    const val = draftRem.trim();
                                                                                                    if (!val) return;
                                                                                                    if (!removals.some((r) => normalizeText(r) === normalizeText(val))) {
                                                                                                        updateProd(prod.id, { removals: [...removals, val] });
                                                                                                    }
                                                                                                    setNewRemovalDraft({ ...newRemovalDraft, [prod.id]: '' });
                                                                                                }
                                                                                            }}
                                                                                            placeholder="Çıkarılacak malzeme adı (Örn: Turşu, Sos)"
                                                                                            className="flex-1 min-w-0 bg-white border border-gray-300 rounded px-2.5 py-1.5 text-xs font-semibold text-gray-800"
                                                                                        />
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => {
                                                                                                const val = draftRem.trim();
                                                                                                if (!val) return;
                                                                                                if (!removals.some((r) => normalizeText(r) === normalizeText(val))) {
                                                                                                    updateProd(prod.id, { removals: [...removals, val] });
                                                                                                }
                                                                                                setNewRemovalDraft({ ...newRemovalDraft, [prod.id]: '' });
                                                                                            }}
                                                                                            className="bg-gray-800 hover:bg-gray-900 text-white font-bold px-3 py-1.5 rounded text-xs shrink-0"
                                                                                        >
                                                                                            + Ekle
                                                                                        </button>
                                                                                    </div>
                                                                                </div>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="bg-white border border-gray-200 rounded-xl p-6 text-center text-sm text-gray-500">
                                        {appAdminLoading ? 'Uygulama menüsü yükleniyor...' : 'Uygulama sunucusuna bağlanılamadı.'}
                                    </div>
                                )}
                            </div>
                        )}

                        {appSubTab === 'orders' && appOrdersError && (
                            <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 flex items-start gap-3">
                                <i className="fa-solid fa-triangle-exclamation mt-0.5"></i>
                                <div className="text-sm">
                                    <p className="font-bold">Uygulama siparişleri alınamadı.</p>
                                    <p className="opacity-80">{appOrdersError}</p>
                                </div>
                            </div>
                        )}

                        {appSubTab === 'orders' && (() => {
                            const visible = appOrders
                                .filter((order: any) => appFilter === 'all' || isAppOrderActive(order))
                                .slice()
                                .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

                            if (appOrdersLoading && appOrders.length === 0) {
                                return (
                                    <div className="flex flex-col items-center justify-center py-16 text-gray-400 gap-3">
                                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-red"></div>
                                        <span className="text-sm font-bold">Siparişler yükleniyor...</span>
                                    </div>
                                );
                            }

                            if (visible.length === 0) {
                                return (
                                    <div className="bg-white border border-gray-200 rounded-xl p-10 text-center">
                                        <i className="fa-solid fa-mobile-screen-button text-3xl text-gray-300"></i>
                                        <p className="font-bold text-gray-600 mt-3">
                                            {appFilter === 'active' ? 'Şu an aktif uygulama siparişi yok.' : 'Henüz uygulama siparişi yok.'}
                                        </p>
                                        <p className="text-sm text-gray-400 mt-1">
                                            Uygulamadan yeni bir sipariş geldiğinde otomatik olarak burada görünür.
                                        </p>
                                    </div>
                                );
                            }

                            const PAGE_SIZE = 10;
                            const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
                            const currentPage = Math.min(Math.max(1, appOrdersPage), totalPages);
                            const startIdx = (currentPage - 1) * PAGE_SIZE;
                            const paginated = visible.slice(startIdx, startIdx + PAGE_SIZE);

                            return (
                                <div key={`orders-${appFilter}-p${currentPage}`} className="space-y-4 animate-fade-in">
                                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                                    {paginated.map((order: any) => {
                                        const isAnonymized = isAppOrderAnonymized(order);
                                        const status = isAnonymized
                                            ? { label: 'Veriler Silindi', chip: 'bg-gray-100 text-gray-600 border-gray-200', dot: 'bg-gray-400' }
                                            : (APP_STATUS[order.status] || APP_STATUS.received);
                                        const next = isAnonymized ? null : appNextStatus(order);
                                        const isDelivery = order.type === 'delivery';
                                        const itemCount = (order.items || []).reduce((sum: number, item: any) => sum + Number(item.quantity ?? item.qty ?? 0), 0);
                                        const created = new Date(order.createdAt);
                                        const minutesAgo = Math.max(0, Math.round((Date.now() - created.getTime()) / 60000));
                                        return (
                                            <div key={order.id} className={`glass-card bg-white rounded-xl border shadow-sm overflow-hidden flex flex-col ${isAnonymized || order.status === 'delivered' || order.status === 'cancelled' ? 'border-gray-200 opacity-90' : 'border-gray-200 border-l-4 border-l-brand-red'}`}>
                                                <div className="flex items-start justify-between gap-2 p-4 pb-3">
                                                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                                                        <span className={`shrink-0 text-xs font-black px-2.5 py-1 rounded-full flex items-center gap-1.5 ${isDelivery ? 'bg-brand-red/10 text-brand-red' : 'bg-blue-50 text-blue-700'}`}>
                                                            <i className={`fa-solid ${isDelivery ? 'fa-motorcycle' : 'fa-bag-shopping'}`}></i>
                                                            {isDelivery ? 'Paket Servis' : 'Gel Al'}
                                                        </span>
                                                        <span className="text-xs font-bold text-gray-400 break-all">{order.id}</span>
                                                    </div>
                                                    <span className={`shrink-0 text-xs font-black px-2.5 py-1 rounded-full border flex items-center gap-1.5 ${status.chip}`}>
                                                        <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`}></span>
                                                        {status.label}
                                                    </span>
                                                </div>

                                                <div className="px-4 pb-3 space-y-1">
                                                    <div className="flex items-center justify-between gap-3">
                                                        {isAnonymized ? (
                                                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500 bg-gray-100 border border-gray-200 px-2.5 py-1 rounded-lg">
                                                                <i className="fa-solid fa-shield-halved text-gray-400"></i>
                                                                Kişisel veriler silindi (Anonim)
                                                            </span>
                                                        ) : (
                                                            <span className="font-black text-gray-900 truncate">{order.customer?.name || 'Müşteri bilgisi yok'}</span>
                                                        )}
                                                        <span className="text-xs font-bold text-gray-400 shrink-0" title={created.toLocaleString('tr-TR')}>
                                                            {created.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
                                                            {minutesAgo > 0 ? ` · ${minutesAgo} dk` : ' · yeni'}
                                                        </span>
                                                    </div>
                                                    {isAnonymized ? (
                                                        order.anonymizedAt ? (
                                                            <p className="text-xs text-gray-400">
                                                                Silinme: {new Date(order.anonymizedAt).toLocaleString('tr-TR')}
                                                            </p>
                                                        ) : null
                                                    ) : (
                                                        <>
                                                            {order.customer?.phone ? (
                                                                <a href={`tel:${order.customer.phone}`} className="text-sm font-bold text-gray-600 hover:text-brand-red transition-colors inline-flex items-center gap-1.5">
                                                                    <i className="fa-solid fa-phone text-xs"></i>
                                                                    {formatPhone(order.customer.phone)}
                                                                </a>
                                                            ) : null}
                                                            {isDelivery ? (
                                                                <div className="space-y-1">
                                                                    <p className="text-sm text-gray-600 flex items-start gap-1.5 leading-snug">
                                                                        <i className="fa-solid fa-location-dot text-xs text-gray-400 mt-1 shrink-0"></i>
                                                                        <span className="min-w-0 flex-1 break-words">{order.customer?.address || 'Adres belirtilmemiş'}</span>
                                                                    </p>
                                                                    {order.customer?.location &&
                                                                        Number.isFinite(Number(order.customer.location.latitude)) &&
                                                                        Number.isFinite(Number(order.customer.location.longitude)) ? (
                                                                        <a
                                                                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${Number(order.customer.location.latitude)},${Number(order.customer.location.longitude)}`)}`}
                                                                            target="_blank"
                                                                            rel="noopener noreferrer"
                                                                            className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-red hover:underline"
                                                                        >
                                                                            <i className="fa-solid fa-map-pin"></i>
                                                                            Haritada Aç
                                                                            {typeof order.distanceKm === 'number' ? ` (${order.distanceKm} km)` : ''}
                                                                        </a>
                                                                    ) : null}
                                                                </div>
                                                            ) : (
                                                                <p className="text-sm text-gray-600 flex items-start gap-1.5 leading-snug">
                                                                    <i className="fa-solid fa-clock text-xs text-gray-400 mt-1"></i>
                                                                    <span>
                                                                        {order.customer?.pickupTime || order.pickupTime
                                                                            ? `Alım saati: ${new Date(order.customer?.pickupTime || order.pickupTime).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`
                                                                            : 'En kısa sürede gel alacak'}
                                                                    </span>
                                                                </p>
                                                            )}
                                                        </>
                                                    )}
                                                </div>

                                                <div className="mx-4 border-t border-dashed border-gray-200"></div>

                                                <div className="px-4 py-3 flex-1">
                                                    <ul className="space-y-1.5">
                                                        {(order.items || []).map((item: any, index: number) => (
                                                            <li key={index} className="flex items-start justify-between gap-3 text-sm">
                                                                <span className="min-w-0 flex-1 break-words text-gray-700 font-semibold">
                                                                    <span className="text-brand-red font-black">{item.quantity ?? item.qty}x</span> {item.name}
                                                                    {Array.isArray(item.extras) && item.extras.length > 0 ? (
                                                                        <span className="block text-xs text-gray-500 font-normal pl-6">
                                                                            + {item.extras.map((e: any) => e.name).join(', ')}
                                                                        </span>
                                                                    ) : null}
                                                                    {Array.isArray(item.removals) && item.removals.length > 0 ? (
                                                                        <span className="block text-xs text-gray-500 font-normal pl-6">
                                                                            {item.removals.join(', ')} çıkarılsın
                                                                        </span>
                                                                    ) : null}
                                                                    {item.note ? (
                                                                        <span className="block text-xs text-yellow-700 font-normal pl-6">“{item.note}”</span>
                                                                    ) : null}
                                                                </span>
                                                                <span className="text-gray-500 shrink-0">
                                                                    ₺{Number(item.lineTotal ?? Number(item.price || 0) * Number(item.quantity ?? item.qty ?? 0)).toFixed(2)}
                                                                </span>
                                                            </li>
                                                        ))}
                                                    </ul>
                                                    {order.note ? (
                                                        <div className="mt-3 flex items-start gap-2 bg-yellow-50 border-l-4 border-yellow-400 px-3 py-2 rounded-r-lg">
                                                            <i className="fa-solid fa-comment-dots text-yellow-500 mt-0.5 shrink-0"></i>
                                                            <span className="text-sm text-yellow-900 font-semibold leading-snug">{order.note}</span>
                                                        </div>
                                                    ) : null}
                                                </div>

                                                <div className="px-4 py-3 bg-gray-50 border-t border-gray-200 space-y-1.5">
                                                    <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-gray-500 font-semibold">
                                                        <span>{itemCount} ürün · {paymentLabel(order.payment)}</span>
                                                        <span>{isDelivery && Number(order.deliveryFee) > 0 ? `Teslimat ₺${Number(order.deliveryFee).toFixed(2)}` : isDelivery ? 'Teslimat ücretsiz' : 'Gel Al'}</span>
                                                    </div>
                                                    {(Number(order.discount) > 0 || order.promoCode) && (
                                                        <>
                                                            <div className="flex justify-between items-center text-xs text-gray-600 font-semibold">
                                                                <span>Ara Toplam</span>
                                                                <span>₺{Number(order.subtotal || 0).toFixed(2)}</span>
                                                            </div>
                                                            <div className="flex flex-wrap justify-between items-center gap-2 text-xs font-bold text-green-700">
                                                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-green-100 text-green-800 border border-green-200">
                                                                    <i className="fa-solid fa-tag text-[10px]"></i>
                                                                    {order.promoCode
                                                                        ? `Kod: ${order.promoCode}`
                                                                        : order.type === 'pickup'
                                                                            ? 'Gel Al %10 İndirimi'
                                                                            : 'Kampanya İndirimi'}
                                                                </span>
                                                                <span className="shrink-0">−₺{Number(order.discount || 0).toFixed(2)}</span>
                                                            </div>
                                                        </>
                                                    )}
                                                    <div className="flex justify-between items-center pt-0.5">
                                                        <span className="font-bold text-gray-600">Toplam</span>
                                                        <span className="font-black text-xl text-brand-red">₺{Number(order.total || 0).toFixed(2)}</span>
                                                    </div>
                                                </div>

                                                <div className="px-4 py-3 border-t border-gray-200 flex flex-wrap items-center gap-2">
                                                    {next ? (
                                                        <button
                                                            onClick={() => updateAppOrder(order.id, next)}
                                                            className="w-full sm:w-auto sm:flex-1 bg-brand-red hover:bg-brand-dark active:scale-[0.99] text-white font-bold px-4 py-3 sm:py-2.5 rounded-lg text-sm transition-all"
                                                        >
                                                            {next === 'delivered' ? 'Teslim Edildi' : `${appStatusLabel(next)} olarak işaretle`}
                                                        </button>
                                                    ) : (
                                                        <span className="w-full sm:w-auto sm:flex-1 text-center text-sm font-bold text-gray-400 py-2.5">
                                                            {isAnonymized
                                                                ? 'Kişisel veriler silindi'
                                                                : order.status === 'cancelled'
                                                                    ? 'Sipariş iptal edildi'
                                                                    : 'Sipariş tamamlandı'}
                                                        </span>
                                                    )}
                                                    {!isAnonymized && order.status !== 'cancelled' && order.status !== 'delivered' && (
                                                        <button
                                                            onClick={() => { if (confirm('Bu siparişi iptal etmek istediğinize emin misiniz?')) updateAppOrder(order.id, 'cancelled'); }}
                                                            className="flex-1 sm:flex-none whitespace-nowrap bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold px-3 py-2.5 rounded-lg text-xs sm:text-sm transition-colors"
                                                        >
                                                            İptal
                                                        </button>
                                                    )}
                                                    {!isAnonymized && (
                                                        <button
                                                            onClick={() => printAppOrder(order)}
                                                            title="Termal yazıcıdan fiş yazdır"
                                                            className="flex-1 sm:flex-none whitespace-nowrap bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold px-3 py-2.5 rounded-lg text-xs sm:text-sm transition-colors"
                                                        >
                                                            <i className="fa-solid fa-print mr-1.5"></i>
                                                            Yazdır
                                                        </button>
                                                    )}
                                                    <button
                                                        onClick={() => anonymizeAppOrder(order.id)}
                                                        disabled={isAnonymized}
                                                        title="Ad, telefon ve adresi kalıcı olarak sil"
                                                        className="flex-1 sm:flex-none whitespace-nowrap bg-transparent hover:bg-red-50 text-gray-500 hover:text-brand-red border border-gray-200 font-bold px-3 py-2.5 rounded-lg text-xs sm:text-sm transition-colors disabled:opacity-40 disabled:hover:bg-transparent"
                                                    >
                                                        <i className="fa-solid fa-eraser mr-1.5"></i>
                                                        {isAnonymized ? 'Silindi' : 'Verileri sil'}
                                                    </button>
                                                    {(isAnonymized || order.status === 'delivered' || order.status === 'cancelled') && (
                                                        <button
                                                            onClick={() => deleteAppOrder(order.id)}
                                                            title="Bu kaydı geçmişten kalıcı olarak kaldır"
                                                            className="sm:flex-none bg-transparent hover:bg-red-50 text-gray-400 hover:text-red-600 border border-gray-200 font-medium px-2.5 py-2 rounded-lg text-xs transition-colors"
                                                        >
                                                            <i className="fa-solid fa-trash-can mr-1 text-[11px]"></i>
                                                            Sil
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                                {visible.length > PAGE_SIZE && (
                                    <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-gray-200 rounded-xl px-4 py-3 shadow-sm">
                                        <span className="text-xs font-bold text-gray-500">
                                            Gösterilen: {startIdx + 1}–{Math.min(startIdx + PAGE_SIZE, visible.length)} / Toplam {visible.length} kayıt (Sayfa {currentPage} / {totalPages})
                                        </span>
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                disabled={currentPage <= 1}
                                                onClick={() => setAppOrdersPage((p) => Math.max(1, p - 1))}
                                                className="px-3 py-1.5 rounded-lg text-xs font-bold border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 disabled:opacity-40"
                                            >
                                                <i className="fa-solid fa-chevron-left mr-1"></i>
                                                Önceki
                                            </button>
                                            <button
                                                type="button"
                                                disabled={currentPage >= totalPages}
                                                onClick={() => setAppOrdersPage((p) => Math.min(totalPages, p + 1))}
                                                className="px-3 py-1.5 rounded-lg text-xs font-bold border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 disabled:opacity-40"
                                            >
                                                Sonraki
                                                <i className="fa-solid fa-chevron-right ml-1"></i>
                                            </button>
                                        </div>
                                    </div>
                                )}
                                </div>
                            );
                        })()}
                    </div>
                )}

                {activeTab === 'orders' && (
                    <div className="space-y-8 animate-fade-in">
                        {/* Pending Orders */}
                        <div className="bg-orange-50 p-4 sm:p-6 rounded-xl border border-orange-100">
                            <h2 className="text-xl sm:text-2xl font-bold text-orange-800 mb-4 flex items-center gap-2">
                                <i className="fa-solid fa-bell"></i>Yeni Siparişler
                            </h2>
                            {adminData.pendingOrders.filter((o:any) => o.status === 'bekliyor').length === 0 ? (
                                <p className="text-orange-600 font-medium">Şu an sipariş yok.</p>
                            ) : (
                                <div className="space-y-4">
                                    {adminData.pendingOrders.filter((o:any) => o.status === 'bekliyor').map((order: any) => (
                                        <div key={order.id} className="bg-white p-4 rounded-lg shadow border-l-4 border-brand-red">
                                            <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
                                                <span className="font-black text-lg">Masa {order.tableId}</span>
                                                <span className="text-sm text-gray-400 shrink-0">{new Date(order.timestamp).toLocaleTimeString('tr-TR')}</span>
                                            </div>
                                            <ul className="mb-3 space-y-1">
                                                {order.items.map((item:any, idx:number) => (
                                                    <li key={idx} className="font-bold text-gray-700 flex justify-between items-start gap-2">
                                                        <span className="min-w-0 flex-1 break-words">{item.qty}x {item.name}</span>
                                                        <span className="text-gray-500 font-normal text-sm shrink-0">₺{((item.price || 0) * item.qty).toFixed(2)}</span>
                                                    </li>
                                                ))}
                                                <div className="flex justify-between font-black text-lg pt-2 mt-2 border-t border-gray-200">
                                                    <span>Toplam:</span>
                                                    <span className="text-brand-red">₺{order.items.reduce((s:number, i:any) => s + (i.price || 0) * i.qty, 0).toFixed(2)}</span>
                                                </div>
                                            </ul>
                                            {order.note && (
                                                <div className="mb-3 flex items-start gap-2 bg-yellow-50 border-l-4 border-yellow-400 px-3 py-2 rounded-r-lg">
                                                    <i className="fa-solid fa-comment-dots text-yellow-500 mt-0.5 flex-shrink-0"></i>
                                                    <span className="min-w-0 flex-1 break-words text-sm text-yellow-900 font-semibold leading-snug">{order.note}</span>
                                                </div>
                                            )}
                                            <div className="flex flex-wrap gap-2">
                                                <button 
                                                    onClick={() => {
                                                        handleAction('approve_order', { orderId: order.id });
                                                    }} 
                                                    className="bg-green-500 hover:bg-green-600 text-white px-4 py-2 rounded-lg font-bold"
                                                >
                                                    Onayla
                                                </button>
                                                <button onClick={() => { if(window.confirm('Bu siparişi iptal etmek istediğinize emin misiniz?')) handleAction('cancel_order', { orderId: order.id }) }} className="bg-gray-200 hover:bg-gray-300 text-gray-800 px-4 py-2 rounded-lg font-bold">İptal Et</button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Active Tables */}
                        <div>
                            <div className="flex flex-wrap justify-between items-center gap-2 mb-5 sm:mb-6">
                                <h2 className="text-xl sm:text-2xl font-bold text-gray-800">Açık Masalar</h2>
                                <button
                                    onClick={() => handleAction('add_table', {})}
                                    className="bg-gray-100 hover:bg-brand-red hover:text-white text-gray-700 text-xs sm:text-sm font-bold px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-lg transition-all shadow-sm border border-gray-200 hover:border-brand-red flex items-center gap-2 active:scale-95 shrink-0"
                                >
                                    <i className="fa-solid fa-plus"></i> Yeni Masa Ekle
                                </button>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {Object.keys(adminData.tables).sort((a, b) => Number(a) - Number(b)).map((tableId) => {
                                    const table = adminData.tables[tableId];
                                    const isActive = !!table.sessionId;
                                    return (
                                        <div key={tableId} className={`p-4 sm:p-5 rounded-xl border-2 transition-colors ${isActive ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200 opacity-60'}`}>
                                            <div className="flex justify-between items-center mb-4">
                                                <h3 className="text-xl font-black">Masa {tableId}</h3>
                                                {isActive ? (
                                                    <div className="flex items-center gap-2">
                                                        <span className="bg-green-100 text-green-700 px-3 py-1 rounded-full text-sm font-bold">Dolu</span>
                                                        <button
                                                            onClick={() => {
                                                                const allItems: any[] = [];
                                                                const allNotes: string[] = [];
                                                                table.orders.forEach((o: any) => {
                                                                    if (o.status !== 'iptal') {
                                                                        if (o.items && Array.isArray(o.items)) {
                                                                            o.items.forEach((item: any) => allItems.push(item));
                                                                        }
                                                                        if (o.note && o.note.trim()) {
                                                                            allNotes.push(o.note.trim());
                                                                        }
                                                                    }
                                                                });
                                                                if (allItems.length === 0) {
                                                                    alert('Bu masada yazdırılacak aktif ürün yok!');
                                                                    return;
                                                                }
                                                                printWithQZTray(tableId, allItems, 'ADİSYON', allNotes.join(' | '));
                                                            }}
                                                            title="Tüm Adisyonu Yazdır"
                                                            className="bg-gray-800 hover:bg-gray-900 text-white w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shadow-sm transition-colors"
                                                        >
                                                            Y
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <span className="bg-gray-200 text-gray-600 px-3 py-1 rounded-full text-sm font-bold">Boş</span>
                                                )}
                                            </div>
                                            
                                            {!isActive && (
                                                <div className="mt-4 flex gap-2">
                                                    <button 
                                                        onClick={() => handleAction('open_table', { tableId })}
                                                        className="flex-1 bg-brand-red text-white text-sm font-bold px-4 py-3 rounded-lg hover:bg-brand-dark transition-colors shadow-sm flex items-center justify-center gap-2"
                                                    >
                                                        <i className="fa-solid fa-play"></i> Masayı Aç
                                                    </button>
                                                    {Number(tableId) > 6 && (
                                                        <button 
                                                            onClick={() => {
                                                                if(window.confirm(`Masa ${tableId}'yi silmek istediğinize emin misiniz?`)) {
                                                                    handleAction('remove_table', { tableId });
                                                                }
                                                            }}
                                                            className="bg-gray-100 text-red-500 hover:bg-red-50 hover:border-red-200 border border-transparent text-sm font-bold px-4 py-3 rounded-lg transition-colors shadow-sm flex items-center justify-center"
                                                            title="Masayı Sil"
                                                        >
                                                            <i className="fa-solid fa-trash"></i>
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                            
                                            {isActive && (
                                                <>
                                                    <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
                                                        <div className="text-[12px] font-mono text-gray-400 rounded min-w-0 truncate">
                                                            {table.sessionId}
                                                        </div>
                                                        <div className="font-black text-sm sm:text-base text-brand-red bg-red-50 px-2 py-1 rounded shrink-0">
                                                            Toplam: ₺{table.orders.reduce((t: number, o: any) => o.status === 'iptal' ? t : t + o.items.reduce((s: number, i: any) => s + (i.price || 0) * i.qty, 0), 0).toFixed(2)}
                                                        </div>
                                                    </div>
                                                    <div className="space-y-2 mb-4 bg-white p-3 rounded-lg border border-green-100 min-h-[60px]">
                                                        {table.orders.map((order: any, idx: number) => (
                                                            <div key={idx} className="border-b last:border-0 pb-2 last:pb-0">
                                                                <div className="flex justify-between text-xs mb-1">
                                                                    <span className={order.status === 'bekliyor' ? 'text-orange-500 font-bold' : (order.status === 'iptal' ? 'text-red-500 line-through' : 'text-green-600 font-bold')}>
                                                                        Durum: {order.status.toUpperCase()}
                                                                    </span>
                                                                    <span className="text-gray-400">{new Date(order.timestamp).toLocaleTimeString('tr-TR')}</span>
                                                                </div>
                                                            <div className={order.status === 'iptal' ? 'opacity-50 line-through' : ''}>
                                                                {order.items.map((i:any, iIdx:number) => (
                                                                    <div key={iIdx} className="font-medium text-sm text-gray-800 flex justify-between items-center gap-2 py-1.5 border-b border-dashed border-gray-100 last:border-0 group">
                                                                        <div className="flex items-center gap-2 min-w-0 flex-1">
                                                                            <span className="break-words">• {i.qty}x {i.name}</span>
                                                                        </div>
                                                                        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                                                                            <span className="text-gray-500 font-normal text-xs">₺{((i.price || 0) * i.qty).toFixed(2)}</span>
                                                                            {order.status !== 'iptal' && (
                                                                                <div className="flex items-center gap-0.5 bg-gray-50 border border-gray-200 rounded p-0.5 shadow-sm">
                                                                                    <button 
                                                                                        onClick={() => {
                                                                                            const newItems = JSON.parse(JSON.stringify(order.items));
                                                                                            if (newItems[iIdx].qty > 1) {
                                                                                                newItems[iIdx].qty--;
                                                                                            } else {
                                                                                                newItems.splice(iIdx, 1);
                                                                                            }
                                                                                            if (newItems.length === 0) {
                                                                                                if(window.confirm('Bu siparişteki son ürünü de siliyorsunuz. Tüm sipariş iptal edilsin mi?')) {
                                                                                                    handleAction('update_table_order', { tableId, orderId: order.id, status: 'iptal' });
                                                                                                }
                                                                                            } else {
                                                                                                handleAction('edit_order_item', { tableId, orderId: order.id, items: newItems });
                                                                                            }
                                                                                        }}
                                                                                        className="w-6 h-6 flex items-center justify-center text-red-500 hover:bg-red-100 rounded transition-colors active:scale-95"
                                                                                    ><i className="fa-solid fa-minus text-[11px]"></i></button>
                                                                                    <div className="w-px h-4 bg-gray-200 mx-0.5"></div>
                                                                                    <button 
                                                                                        onClick={() => {
                                                                                            const newItems = JSON.parse(JSON.stringify(order.items));
                                                                                            newItems[iIdx].qty++;
                                                                                            handleAction('edit_order_item', { tableId, orderId: order.id, items: newItems });
                                                                                        }}
                                                                                        className="w-6 h-6 flex items-center justify-center text-green-500 hover:bg-green-100 rounded transition-colors active:scale-95"
                                                                                    ><i className="fa-solid fa-plus text-[11px]"></i></button>
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                            {order.note && order.status !== 'iptal' && (
                                                                <div className="mt-1.5 mb-1 flex items-start gap-1.5 bg-yellow-50 border-l-4 border-yellow-400 px-2 py-1.5 rounded-r text-xs">
                                                                    <i className="fa-solid fa-comment-dots text-yellow-500 mt-0.5 flex-shrink-0"></i>
                                                                    <span className="text-yellow-900 font-semibold leading-snug">{order.note}</span>
                                                                </div>
                                                            )}
                                                            {order.note && order.status === 'iptal' && (
                                                                <div className="mt-1.5 mb-1 flex items-start gap-1.5 bg-gray-50 border-l-4 border-gray-300 px-2 py-1.5 rounded-r text-xs opacity-50">
                                                                    <i className="fa-solid fa-comment-dots text-gray-400 mt-0.5 flex-shrink-0"></i>
                                                                    <span className="text-gray-600 font-semibold line-through leading-snug">{order.note}</span>
                                                                </div>
                                                            )}
                                                                {order.status !== 'iptal' && (
                                                                    <div className="flex gap-2 mt-2 pt-2 border-t border-gray-100">
                                                                        {order.status === 'onaylandi' && (
                                                                            <button onClick={() => handleAction('update_table_order', { tableId, orderId: order.id, status: 'hazir' })} className="text-xs bg-green-500 hover:bg-green-600 text-white px-3 py-1.5 rounded font-bold shadow-sm">Hazır</button>
                                                                        )}
                                                                        <button onClick={() => { if(window.confirm('Bu siparişi iptal etmek istediğinize emin misiniz?')) handleAction('update_table_order', { tableId, orderId: order.id, status: 'iptal' }) }} className="text-xs bg-red-100 hover:bg-red-200 text-red-700 px-3 py-1.5 rounded font-bold shadow-sm">İptal Et</button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ))}
                                                        {table.orders.length === 0 && <span className="text-sm text-gray-400">Henüz sipariş yok. Menüye bakıyorlar...</span>}
                                                    </div>
                                                    {menuData && (() => {
                                                        let shortcutItems: {name: string, price: string, cKey: string, iIdx: number, image?: string}[] = [];
                                                        Object.keys(menuData).forEach(catKey => {
                                                            menuData[catKey].items.forEach((item: any, iIdx: number) => {
                                                                if (item.isShortcut) {
                                                                    shortcutItems.push({name: item.name, price: item.price, cKey: catKey, iIdx, image: item.image});
                                                                }
                                                            });
                                                        });
                                                        return (
                                                            <div className="mb-4 bg-gray-50 p-2 rounded-lg border border-gray-100 flex flex-wrap gap-2">
                                                                {shortcutItems.map((sc, i) => (
                                                                    <button
                                                                        key={i}
                                                                        onClick={() => {
                                                                            handleAction('add_to_table', { tableId, items: [{ name: sc.name, price: parseFloat(sc.price || '0'), qty: 1, note: '' }] });
                                                                        }}
                                                                        className="bg-white border border-gray-200 rounded shadow-sm hover:border-brand-red active:scale-95 transition-all overflow-hidden relative flex items-center justify-center shrink-0"
                                                                        style={{ width: '56px', height: '56px' }}
                                                                        title={sc.name}
                                                                    >
                                                                        {sc.image ? (
                                                                            <img src={sc.image} alt={sc.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                                                                        ) : (
                                                                            <span className="text-[10px] font-bold text-gray-700 leading-tight text-center px-1 line-clamp-3">{sc.name}</span>
                                                                        )}
                                                                    </button>
                                                                ))}
                                                                <button
                                                                    onClick={() => setManagingShortcuts(true)}
                                                                    className="bg-gray-100 border border-dashed border-gray-300 text-gray-400 font-bold rounded hover:bg-gray-200 hover:text-gray-600 active:scale-95 transition-all flex items-center justify-center shrink-0"
                                                                    style={{ width: '56px', height: '56px' }}
                                                                    title="Kısayol Düzenle"
                                                                >
                                                                    <i className="fa-solid fa-plus text-lg"></i>
                                                                </button>
                                                            </div>
                                                        );
                                                    })()}
                                                    <div className="flex gap-2 flex-wrap">
                                                        <button 
                                                            onClick={() => setAddingToTable(tableId)}
                                                            className="flex-1 sm:flex-none justify-center bg-brand-red text-white text-sm font-bold px-4 py-2.5 rounded-lg hover:bg-brand-dark transition-colors shadow-sm flex items-center gap-2"
                                                        >
                                                            <i className="fa-solid fa-plus"></i> Ürün Ekle
                                                        </button>
                                                        <button 
                                                            onClick={() => {
                                                                const target = prompt(`Masa ${tableId} hangi masaya taşınsın? (1-10 arası bir masa numarası giriniz)`);
                                                                if(target && target !== tableId) {
                                                                    handleAction('move_table', { fromTableId: tableId, toTableId: target });
                                                                }
                                                            }}
                                                            className="flex-1 sm:flex-none justify-center bg-blue-600 text-white text-sm font-bold px-4 py-2.5 rounded-lg hover:bg-blue-700 transition-colors shadow-sm flex items-center gap-2"
                                                        >
                                                            <i className="fa-solid fa-arrow-right-arrow-left"></i> Taşı
                                                        </button>
                                                        <button 
                                                            onClick={() => { if(confirm(`Masa ${tableId} adisyonunu kapatmak istediğine emin misin?`)) handleAction('close_table', { tableId }) }}
                                                            className="w-full sm:w-auto sm:flex-1 bg-gray-800 text-white font-bold px-4 py-2.5 rounded-lg hover:bg-gray-900 transition-colors shadow-sm"
                                                        >
                                                            Adisyonu Kapat
                                                        </button>
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                )}

            {/* Shortcut Manager Modal */}
            {managingShortcuts && menuData && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
                    <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh] animate-fade-in">
                        <div className="p-5 border-b border-gray-200 flex justify-between items-center bg-gray-50 rounded-t-2xl">
                            <div>
                                <h2 className="text-xl font-black text-gray-800">Kısayol Yöneticisi</h2>
                                <p className="text-xs text-gray-500 mt-1">Masalarda hızlı sipariş için görünecek ürünleri seçin.</p>
                            </div>
                            <button onClick={() => { setManagingShortcuts(false); setShortcutSearch(''); }} className="text-gray-500 hover:text-gray-700 w-8 h-8 flex items-center justify-center bg-gray-200 rounded-full transition-colors">
                                <i className="fa-solid fa-xmark"></i>
                            </button>
                        </div>
                        <div className="p-4 border-b border-gray-100 bg-white">
                            <div className="relative">
                                <i className="fa-solid fa-search absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i>
                                <input 
                                    type="text" 
                                    placeholder="Ürün ara..." 
                                    value={shortcutSearch}
                                    onChange={(e) => setShortcutSearch(e.target.value)}
                                    autoFocus
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 pl-10 pr-4 focus:ring-2 focus:ring-brand-red text-gray-800 font-medium outline-none transition-all"
                                />
                            </div>
                        </div>
                        <div className="flex-1 overflow-y-auto p-5 space-y-6 bg-gray-50">
                            {Object.keys(menuData).map((catKey) => {
                                const category = menuData[catKey];
                                const filtered = category.items.filter((item: any) => normalizeText(item.name).includes(normalizeText(shortcutSearch)));
                                if (filtered.length === 0) return null;
                                return (
                                    <div key={catKey}>
                                        <h3 className="font-bold text-gray-700 text-sm mb-3 border-b pb-1">{category.title}</h3>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                            {category.items.map((item: any, iIdx: number) => {
                                                if (!normalizeText(item.name).includes(normalizeText(shortcutSearch))) return null;
                                                const isSelected = !!item.isShortcut;
                                                return (
                                                    <div 
                                                        key={iIdx} 
                                                        onClick={() => handleToggleShortcutQuick(catKey, iIdx, !isSelected)}
                                                        className={`cursor-pointer p-2 rounded-lg border-2 flex items-center justify-between transition-all ${isSelected ? 'border-brand-red bg-red-50/50' : 'border-gray-200 bg-white hover:border-gray-300'}`}
                                                    >
                                                        <div className="flex flex-col min-w-0 pr-2">
                                                            <span className={`text-xs font-bold leading-tight ${isSelected ? 'text-brand-red' : 'text-gray-700'}`}>{item.name}</span>
                                                        </div>
                                                        <div className={`w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center ${isSelected ? 'bg-brand-red text-white' : 'bg-gray-100 text-transparent border border-gray-300'}`}>
                                                            <i className="fa-solid fa-check text-[10px]"></i>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}

            {/* Add to Table Modal - outside panel-container */}
            {addingToTable && menuData && (() => {
                // Popüler ürünler artık büyük orderLog yerine küçük stats hash'inden gelir.
                const stats: Record<string, number | string> = adminData?.stats || {};
                const findPrice = (name: string) => {
                    let fallback = 0;
                    for (const catKey of Object.keys(menuData)) {
                        const cat = menuData[catKey];
                        if (!cat?.items) continue;
                        for (const mi of cat.items) {
                            if (mi.name === name) return Number(mi.price) || 0;
                            if (name.startsWith(mi.name)) fallback = fallback || Number(mi.price) || 0;
                        }
                    }
                    return fallback;
                };
                const popularItems = Object.entries(stats)
                    .map(([name, count]) => ({ name, price: findPrice(name), count: Number(count) || 0 }))
                    .sort((a, b) => b.count - a.count)
                    .slice(0, 20);

                return (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2.5 sm:p-4">
                    <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh] animate-fade-in">
                        <div className="p-4 sm:p-5 border-b border-gray-200 flex justify-between items-center gap-2 bg-gray-50 rounded-t-2xl">
                            <h2 className="text-lg sm:text-xl font-black text-gray-800 min-w-0 truncate">Masa {addingToTable} - Ürün Ekle</h2>
                            <button onClick={() => { setAddingToTable(null); setAdminCart([]); setAdminSearchQuery(''); setAdminModalTab('popular'); }} className="shrink-0 text-gray-500 hover:text-gray-700 w-8 h-8 flex items-center justify-center bg-gray-200 rounded-full transition-colors">
                                <i className="fa-solid fa-xmark"></i>
                            </button>
                        </div>
                        <div className="px-4 sm:px-5 pt-3 pb-2 border-b border-gray-100 bg-white space-y-2">
                            {/* Sekmeler */}
                            <div className="flex gap-2">
                                <button
                                    onClick={() => setAdminModalTab('popular')}
                                    className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-bold transition-colors ${
                                        adminModalTab === 'popular' ? 'bg-brand-red text-white shadow' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                                    }`}
                                >
                                    <i className="fa-solid fa-fire"></i> Popüler
                                </button>
                                <button
                                    onClick={() => setAdminModalTab('all')}
                                    className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-bold transition-colors ${
                                        adminModalTab === 'all' ? 'bg-brand-red text-white shadow' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                                    }`}
                                >
                                    <i className="fa-solid fa-list"></i> Tüm Menü
                                </button>
                            </div>
                            {/* Arama — sadece Tüm Menü sekmesinde göster */}
                            {adminModalTab === 'all' && (
                                <div className="relative">
                                    <i className="fa-solid fa-search absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i>
                                    <input 
                                        type="text" 
                                        placeholder="Ürün ara..." 
                                        value={adminSearchQuery}
                                        onChange={(e) => setAdminSearchQuery(e.target.value)}
                                        autoFocus
                                        className="w-full bg-gray-100 border border-gray-200 rounded-xl py-2.5 pl-10 pr-4 focus:ring-2 focus:ring-brand-red text-gray-800 font-medium outline-none transition-all"
                                    />
                                </div>
                            )}
                        </div>
                        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-5 sm:space-y-6">
                            {adminModalTab === 'popular' ? (
                                popularItems.length === 0 ? (
                                    <div className="text-center text-gray-400 py-12">
                                        <i className="fa-solid fa-fire text-4xl mb-3 block opacity-30"></i>
                                        <p className="font-bold">Henüz sipariş verisi yok.</p>
                                        <p className="text-sm">Siparişler geldikçe popüler ürünler burada görünecek.</p>
                                    </div>
                                ) : (
                                    <div>
                                        <p className="text-xs text-gray-400 font-medium mb-3">Tüm zamanların en çok tercih edilen ürünleri</p>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            {popularItems.map((item, idx) => {
                                                const cartItem = adminCart.find(c => c.name === item.name);
                                                return (
                                                    <div key={idx} className="flex justify-between items-center gap-2.5 bg-orange-50 border border-orange-200 p-3 rounded-lg shadow-sm">
                                                        <div className="min-w-0 flex-1">
                                                            <div className="font-bold text-gray-800 text-sm flex items-center gap-2">
                                                                <span className="shrink-0 bg-brand-red text-white text-[10px] font-black px-1.5 py-0.5 rounded-full">🔥</span>
                                                                <span className="break-words">{item.name}</span>
                                                            </div>
                                                            <div className="text-brand-red font-black text-xs mt-0.5">{item.price > 0 ? `${item.price} TL` : '—'}</div>
                                                        </div>
                                                        <div className="shrink-0 flex items-center gap-2 bg-white rounded shadow-sm p-1">
                                                            <button 
                                                                onClick={() => {
                                                                    setAdminCart(prev => {
                                                                        const existing = prev.find(c => c.name === item.name);
                                                                        if(existing && existing.qty > 1) {
                                                                            return prev.map(c => c.name === item.name ? {...c, qty: c.qty - 1} : c);
                                                                        }
                                                                        return prev.filter(c => c.name !== item.name);
                                                                    });
                                                                }}
                                                                className="w-7 h-7 flex items-center justify-center bg-gray-100 text-brand-red rounded active:scale-95"
                                                            ><i className="fa-solid fa-minus text-xs"></i></button>
                                                            <span className="w-5 text-center font-bold text-gray-800 text-sm">{cartItem ? cartItem.qty : 0}</span>
                                                            <button 
                                                                onClick={() => {
                                                                    setAdminCart(prev => {
                                                                        const existing = prev.find(c => c.name === item.name);
                                                                        if(existing) {
                                                                            return prev.map(c => c.name === item.name ? {...c, qty: c.qty + 1} : c);
                                                                        }
                                                                        return [...prev, { name: item.name, price: item.price, qty: 1 }];
                                                                    });
                                                                }}
                                                                className="w-7 h-7 flex items-center justify-center bg-brand-red text-white rounded active:scale-95"
                                                            ><i className="fa-solid fa-plus text-xs"></i></button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )
                            ) : (
                                Object.keys(menuData).map((catKey) => {
                                    const category = menuData[catKey];
                                    let filteredItems: any[] = [];
                                    category.items.forEach((item: any) => {
                                        let generatedOptions = [{ suffix: '' }];

                                        if (item.askDurum) {
                                            generatedOptions = [
                                                { suffix: '' },
                                                { suffix: ' Dürüm' }
                                            ];
                                        }

                                        if (item.askSpicy) {
                                            const spicyVariants = [' (Acılı)', ' (Acısız)'];
                                            if (generatedOptions.length === 1 && generatedOptions[0].suffix === '') {
                                                generatedOptions = spicyVariants.map(s => ({ suffix: s }));
                                            } else {
                                                let combined: { suffix: string }[] = [];
                                                for (let base of generatedOptions) {
                                                    for (let spicy of spicyVariants) {
                                                        combined.push({ suffix: base.suffix + spicy });
                                                    }
                                                }
                                                generatedOptions = combined;
                                            }
                                        }

                                        generatedOptions.forEach(opt => {
                                            const finalName = item.name + opt.suffix;
                                            if (normalizeText(finalName).includes(normalizeText(adminSearchQuery))) {
                                                filteredItems.push({ ...item, name: finalName, price: item.price, allowOneHalf: item.allowOneHalf });
                                            }
                                        });
                                    });
                                    if (filteredItems.length === 0) return null;

                                    return (
                                    <div key={catKey}>
                                        <h3 className="font-bold text-gray-700 text-lg mb-3 border-b pb-1">{category.title}</h3>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            {filteredItems.map((item: any, idx: number) => {
                                                const cartItem = adminCart.find(c => c.name === item.name);
                                                const halfName = item.name + ' (1.5 Porsiyon)';
                                                const halfPrice = (parseFloat(item.price || '0') * 1.5).toString();
                                                const cartHalfItem = adminCart.find(c => c.name === halfName);
                                                
                                                return (
                                                    <div key={idx} className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 bg-gray-50 border border-gray-200 p-2.5 rounded-lg shadow-sm">
                                                        <div className="flex-1 min-w-0">
                                                            <div className="font-bold text-gray-800 text-sm leading-tight break-words">{item.name}</div>
                                                            {!item.allowOneHalf && <div className="text-brand-red font-black text-xs mt-0.5">{item.price} TL</div>}
                                                        </div>
                                                        <div className="flex flex-col gap-1 items-end shrink-0">
                                                            {/* 1 Porsiyon Kontrolleri */}
                                                            <div className="flex items-center gap-1.5 bg-white rounded shadow-sm border border-gray-100 p-0.5">
                                                                {item.allowOneHalf && <span className="text-[10px] font-bold text-gray-500 mr-1 ml-1">{item.price} ₺</span>}
                                                                <button 
                                                                    onClick={() => {
                                                                        setAdminCart(prev => {
                                                                            const existing = prev.find(c => c.name === item.name);
                                                                            if(existing && existing.qty > 1) {
                                                                                return prev.map(c => c.name === item.name ? {...c, qty: c.qty - 1} : c);
                                                                            }
                                                                            return prev.filter(c => c.name !== item.name);
                                                                        });
                                                                    }}
                                                                    className="w-6 h-6 flex items-center justify-center bg-gray-100 text-brand-red rounded active:scale-95"
                                                                ><i className="fa-solid fa-minus text-[10px]"></i></button>
                                                                <span className="w-4 text-center font-bold text-gray-800 text-xs">{cartItem ? cartItem.qty : 0}</span>
                                                                <button 
                                                                    onClick={() => {
                                                                        setAdminCart(prev => {
                                                                            const existing = prev.find(c => c.name === item.name);
                                                                            if(existing) return prev.map(c => c.name === item.name ? {...c, qty: c.qty + 1} : c);
                                                                            return [...prev, { name: item.name, price: parseFloat(item.price || '0'), qty: 1 }];
                                                                        });
                                                                    }}
                                                                    className="w-6 h-6 flex items-center justify-center bg-brand-red text-white rounded active:scale-95"
                                                                ><i className="fa-solid fa-plus text-[10px]"></i></button>
                                                                {item.allowOneHalf && <span className="text-[10px] font-bold text-gray-500 ml-1 mr-1">1 Prs</span>}
                                                            </div>
                                                            
                                                            {/* 1.5 Porsiyon Kontrolleri */}
                                                            {item.allowOneHalf && (
                                                                <div className="flex items-center gap-1.5 bg-white rounded shadow-sm border border-gray-100 p-0.5">
                                                                    <span className="text-[10px] font-bold text-gray-500 mr-1 ml-1">{halfPrice} ₺</span>
                                                                    <button 
                                                                        onClick={() => {
                                                                            setAdminCart(prev => {
                                                                                const existing = prev.find(c => c.name === halfName);
                                                                                if(existing && existing.qty > 1) {
                                                                                    return prev.map(c => c.name === halfName ? {...c, qty: c.qty - 1} : c);
                                                                                }
                                                                                return prev.filter(c => c.name !== halfName);
                                                                            });
                                                                        }}
                                                                        className="w-6 h-6 flex items-center justify-center bg-gray-100 text-brand-red rounded active:scale-95"
                                                                    ><i className="fa-solid fa-minus text-[10px]"></i></button>
                                                                    <span className="w-4 text-center font-bold text-gray-800 text-xs">{cartHalfItem ? cartHalfItem.qty : 0}</span>
                                                                    <button 
                                                                        onClick={() => {
                                                                            setAdminCart(prev => {
                                                                                const existing = prev.find(c => c.name === halfName);
                                                                                if(existing) return prev.map(c => c.name === halfName ? {...c, qty: c.qty + 1} : c);
                                                                                return [...prev, { name: halfName, price: parseFloat(halfPrice), qty: 1 }];
                                                                            });
                                                                        }}
                                                                        className="w-6 h-6 flex items-center justify-center bg-brand-red text-white rounded active:scale-95"
                                                                    ><i className="fa-solid fa-plus text-[10px]"></i></button>
                                                                    <span className="text-[10px] font-bold text-gray-500 ml-1 mr-1">1.5 Prs</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    </div>
                                    );
                                })
                            )}
                        </div>
                        <div className="p-4 sm:p-5 border-t border-gray-200 bg-gray-50 rounded-b-2xl">
                            <div className="flex justify-between items-center gap-2 mb-3 sm:mb-4">
                                <span className="font-bold text-gray-600 text-sm sm:text-base">Toplam Tutarı:</span>
                                <span className="text-xl sm:text-2xl font-black text-brand-red shrink-0">{adminCart.reduce((s, c) => s + (c.price * c.qty), 0).toFixed(2)} TL</span>
                            </div>
                            <button 
                                onClick={async () => {
                                    if (adminCart.length === 0 || addingToTableBusy) return;
                                    setAddingToTableBusy(true);
                                    const ok = await handleAction('add_to_table', { tableId: addingToTable, items: adminCart });
                                    setAddingToTableBusy(false);
                                    // SADECE başarılıysa kapat ve sepeti temizle.
                                    if (ok) {
                                        setAddingToTable(null);
                                        setAdminCart([]);
                                        setAdminSearchQuery('');
                                    }
                                }}
                                disabled={adminCart.length === 0 || addingToTableBusy}
                                className="w-full bg-brand-red text-white font-bold py-3 rounded-xl shadow-md hover:bg-brand-dark transition-colors disabled:opacity-50"
                            >
                                {addingToTableBusy ? 'Ekleniyor...' : 'Masaya Ekle'}
                            </button>
                        </div>
                    </div>
                </div>
                );
            })()}
            
            <audio id="notificationSound" src={alarmSound} preload="auto"></audio>

            {activeTab === 'feedbacks' && (() => {
                const feedbacks: any[] = Array.isArray(adminData?.feedbacks) ? adminData.feedbacks : [];
                const avgRating = feedbacks.length > 0 ? (feedbacks.reduce((s: number, f: any) => s + (f.rating || 0), 0) / feedbacks.length).toFixed(1) : null;
                const ratingCounts = [5,4,3,2,1].map(r => ({ star: r, count: feedbacks.filter((f:any) => f.rating === r).length }));
                return (
                    <div className="space-y-4 animate-fade-in">
                        <div className="bg-white p-4 sm:p-6 rounded-xl border border-gray-200 shadow-sm">
                            <h2 className="text-xl sm:text-2xl font-bold text-gray-800 mb-4 flex items-center gap-2">
                                <i className="fa-solid fa-star text-yellow-400"></i> Müşteri Değerlendirmeleri
                            </h2>
                            {feedbacks.length === 0 ? (
                                <div className="text-center py-12">
                                    <i className="fa-regular fa-star text-5xl text-gray-200 mb-3 block"></i>
                                    <p className="text-gray-400 font-medium">Henüz değerlendirme yok.</p>
                                    <p className="text-gray-300 text-sm mt-1">Masalar kapandıkça müşterilerden gelecek.</p>
                                </div>
                            ) : (
                                <>
                                    <div className="flex flex-col sm:flex-row gap-5 sm:gap-6 mb-6 p-4 sm:p-5 bg-yellow-50 border border-yellow-200 rounded-xl">
                                        <div className="flex items-center gap-4 shrink-0">
                                            <div className="text-5xl sm:text-6xl font-black text-yellow-500 leading-none">{avgRating}</div>
                                            <div>
                                                <div className="flex gap-1 mb-1">
                                                    {[1,2,3,4,5].map(s => (
                                                        <i key={s} className={`fa-solid fa-star text-xl ${parseFloat(avgRating!) >= s ? 'text-yellow-400' : 'text-gray-200'}`}></i>
                                                    ))}
                                                </div>
                                                <p className="text-sm text-gray-500 font-medium">{feedbacks.length} değerlendirme</p>
                                            </div>
                                        </div>
                                        <div className="flex-1 space-y-1.5">
                                            {ratingCounts.map(({ star, count }) => (
                                                <div key={star} className="flex items-center gap-2 text-sm">
                                                    <span className="w-3 text-right text-gray-500 font-bold shrink-0">{star}</span>
                                                    <i className="fa-solid fa-star text-yellow-400 text-xs shrink-0"></i>
                                                    <div className="flex-1 bg-gray-200 rounded-full h-2">
                                                        <div
                                                            className="bg-yellow-400 h-2 rounded-full transition-all duration-500"
                                                            style={{ width: feedbacks.length > 0 ? `${(count / feedbacks.length) * 100}%` : '0%' }}
                                                        />
                                                    </div>
                                                    <span className="min-w-[1.5rem] text-right text-gray-400 text-xs shrink-0">{count}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="space-y-3">
                                        {feedbacks.map((f: any, i: number) => (
                                            <div key={i} className="p-4 bg-gray-50 rounded-xl border border-gray-100 hover:border-gray-200 transition-colors">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex flex-wrap items-center gap-2 mb-2">
                                                            <div className="flex gap-0.5">
                                                                {[1,2,3,4,5].map(s => (
                                                                    <i key={s} className={`fa-solid fa-star text-sm ${f.rating >= s ? 'text-yellow-400' : 'text-gray-200'}`}></i>
                                                                ))}
                                                            </div>
                                                            {f.tableId && <span className="text-xs font-bold bg-gray-200 px-2 py-0.5 rounded-full text-gray-600">Masa {f.tableId}</span>}
                                                            <span className="text-xs text-gray-400 ml-auto">{new Date(f.timestamp).toLocaleString('tr-TR')}</span>
                                                        </div>
                                                        {f.comment
                                                            ? <p className="text-sm text-gray-700 break-words">"{f.comment}"</p>
                                                            : <p className="text-sm text-gray-300 italic">Yorum yapılmamış</p>
                                                        }
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                );
            })()}
            </div>
            
            <style dangerouslySetInnerHTML={{__html: `
                .animate-fade-in { animation: fadeIn 0.3s ease-in-out; }
                @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }

                /* Liquid glass: sekmeler ve kartlar için hafif buzlu cam */
                .glass-tabs {
                    background: rgba(255, 255, 255, 0.55) !important;
                    backdrop-filter: blur(14px) saturate(170%);
                    -webkit-backdrop-filter: blur(14px) saturate(170%);
                    border: 1px solid rgba(255, 255, 255, 0.75);
                    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.95), 0 1px 3px rgba(15, 23, 42, 0.06);
                }
                .glass-card {
                    background: rgba(255, 255, 255, 0.72) !important;
                    backdrop-filter: blur(16px) saturate(160%);
                    -webkit-backdrop-filter: blur(16px) saturate(160%);
                    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 1px 2px rgba(15, 23, 42, 0.05);
                }
                .midnight-dark .glass-tabs,
                .midnight-dark .glass-card {
                    background: rgba(30, 41, 59, 0.72) !important;
                    border-color: rgba(148, 163, 184, 0.22) !important;
                    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 3px rgba(0, 0, 0, 0.35) !important;
                }
                @media (prefers-reduced-transparency: reduce) {
                    .glass-tabs, .glass-card { backdrop-filter: none; -webkit-backdrop-filter: none; background: #fff !important; }
                }
                
                /* Midnight Blue Dark Mode */
                .midnight-dark { background-color: #0b1120 !important; color: #f8fafc !important; }
                .midnight-dark .panel-container { background-color: #0f172a !important; border-color: #1e293b !important; }
                .midnight-dark .bg-white, .midnight-dark .bg-gray-50, .midnight-dark .bg-gray-100 { background-color: #1e293b !important; border-color: #334155 !important; color: #e2e8f0 !important; }
                .midnight-dark input { background-color: #0f172a !important; color: #f8fafc !important; border-color: #334155 !important; }
                .midnight-dark input::placeholder { color: #64748b !important; }
                .midnight-dark h2, .midnight-dark h3, .midnight-dark .text-gray-900, .midnight-dark .text-gray-800 { color: #f8fafc !important; }
                .midnight-dark h1.text-brand-red { color: #b91c1c !important; }
                .midnight-dark .bg-gray-200, .midnight-dark .panel-tabs { background-color: #0b1120 !important; color: #94a3b8 !important; }
                .midnight-dark .active-tab { background-color: #1e293b !important; color: #f87171 !important; box-shadow: 0 1px 3px rgba(0,0,0,0.3) !important; }
                .midnight-dark .border-gray-200, .midnight-dark .border-gray-100, .midnight-dark .panel-header { border-color: #334155 !important; }
                .midnight-dark .text-gray-500, .midnight-dark .text-gray-400 { color: #94a3b8 !important; }
                .midnight-dark .text-gray-700 { color: #cbd5e1 !important; }
                .midnight-dark .bg-orange-50 { background-color: #431407 !important; border-color: #7c2d12 !important; color: #fed7aa !important; }
                .midnight-dark .text-orange-800, .midnight-dark .text-orange-600 { color: #fdba74 !important; }
                .midnight-dark .bg-green-50 { background-color: #064e3b !important; border-color: #065f46 !important; }
                .midnight-dark .text-green-700 { color: #6ee7b7 !important; }
                .midnight-dark .bg-green-100 { background-color: #047857 !important; color: #a7f3d0 !important; }
                .midnight-dark .border-green-200, .midnight-dark .border-green-100 { border-color: #065f46 !important; }
                .midnight-dark .dark-toggle { background-color: #1e293b !important; border: 1px solid #334155; }
            `}} />
        </div>
    );
}
