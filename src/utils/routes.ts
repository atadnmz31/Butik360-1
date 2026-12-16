import { NavSection } from '../types/butikos';

export type AppViewMode =
  | { kind: 'storefront'; tab: 'catalog' | 'tracking' }
  | { kind: 'login' }
  | { kind: 'admin'; section: NavSection };

export interface RouteMeta {
  path: string;
  title: string;
  description: string;
}

export const PUBLIC_ROUTES: Record<'catalog' | 'tracking' | 'login', RouteMeta> = {
  catalog: {
    path: '/',
    title: 'Atölye Moda Butik — Koleksiyon & Online Sipariş | ButikOS',
    description:
      'Özenle seçilmiş keten takımlar, saten elbiseler, dış giyim ve aksesuar koleksiyonumuzu inceleyin, kolayca sipariş verin.',
  },
  tracking: {
    path: '/siparis-takip',
    title: 'Sipariş Takibi | Atölye Moda Butik',
    description:
      'Sipariş numaranız ve telefon numaranız ile siparişinizin hazırlanma ve kargo durumunu anlık sorgulayın.',
  },
  login: {
    path: '/yonetici-giris',
    title: 'Yönetici Girişi | ButikOS',
    description:
      'ButikOS yetkili yönetici giriş ekranı. Ürün, stok, sipariş, maliyet ve müşteri yönetimi için oturum açın.',
  },
};

export const ROUTES: Record<NavSection, RouteMeta & { section: NavSection }> = {
  dashboard: {
    section: 'dashboard',
    path: '/yonetici',
    title: 'Ana Yönetim Paneli | ButikOS',
    description:
      'Instagram, WhatsApp ve web satışlarınızı, beden-renk stoklarınızı, maliyetlerinizi ve kâr marjınızı ButikOS ile tek panelden yönetin.',
  },
  products: {
    section: 'products',
    path: '/yonetici/urunler',
    title: 'Ürün ve Stok Yönetimi | ButikOS',
    description:
      'Butik ürünlerinizi, beden ve renk bazlı stok adetlerini ve kritik stok uyarılarını ButikOS ile anlık yönetin.',
  },
  orders: {
    section: 'orders',
    path: '/yonetici/siparisler',
    title: 'Sipariş Yönetimi | ButikOS',
    description:
      'Instagram, WhatsApp ve web sitesinden gelen tüm butik siparişlerinizi ve kargo süreçlerinizi tek ekrandan takip edin.',
  },
  profitability: {
    section: 'profitability',
    path: '/yonetici/maliyet-kar',
    title: 'Maliyet ve Kâr Analizi | ButikOS',
    description:
      'Ürün alış maliyeti, kargo, paketleme, komisyon ve reklam giderlerini hesaplayarak gerçek net kazancınızı görün.',
  },
  returns: {
    section: 'returns',
    path: '/yonetici/iadeler',
    title: 'İade Yönetimi | ButikOS',
    description:
      'Müşteri iade taleplerini, iade nedenlerini, geri ödemeleri ve stoka geri alma işlemlerini düzenli takip edin.',
  },
  customers: {
    section: 'customers',
    path: '/yonetici/musteriler',
    title: 'Müşteri Yönetimi | ButikOS',
    description:
      'Butik müşterilerinizin iletişim bilgilerini, sipariş geçmişlerini ve toplam harcama tutarlarını yönetin.',
  },
};

export function resolveRouteFromPath(pathname: string): AppViewMode {
  const clean = pathname.replace(/\/+$/, '') || '/';
  switch (clean) {
    case '/':
    case '/magaza':
      return { kind: 'storefront', tab: 'catalog' };
    case '/siparis-takip':
      return { kind: 'storefront', tab: 'tracking' };
    case '/yonetici-giris':
    case '/giris':
    case '/login':
      return { kind: 'login' };
    case '/yonetici':
    case '/panel':
    case '/admin':
      return { kind: 'admin', section: 'dashboard' };
    case '/yonetici/urunler':
    case '/urunler':
    case '/stok':
      return { kind: 'admin', section: 'products' };
    case '/yonetici/siparisler':
    case '/siparisler':
      return { kind: 'admin', section: 'orders' };
    case '/yonetici/maliyet-kar':
    case '/maliyet-kar':
    case '/kar-zarar':
      return { kind: 'admin', section: 'profitability' };
    case '/yonetici/iadeler':
    case '/iadeler':
      return { kind: 'admin', section: 'returns' };
    case '/yonetici/musteriler':
    case '/musteriler':
      return { kind: 'admin', section: 'customers' };
    default:
      return { kind: 'storefront', tab: 'catalog' };
  }
}
