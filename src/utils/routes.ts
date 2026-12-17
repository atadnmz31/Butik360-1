import { NavSection } from '../types/butikos';

export type StorefrontTab = 'catalog' | 'tracking' | 'account';

export type AppViewMode =
  | { kind: 'storefront'; tab: StorefrontTab }
  | { kind: 'login'; initialMode?: 'login' | 'register' }
  | { kind: 'admin'; section: NavSection };

export interface RouteMeta {
  path: string;
  title: string;
  description: string;
}

export const PUBLIC_ROUTES: Record<
  'catalog' | 'tracking' | 'account' | 'login',
  RouteMeta
> = {
  catalog: {
    path: '/magaza',
    title: 'Atölye Moda Butik — Koleksiyon & Online Sipariş | Butik360',
    description:
      'Özenle seçilmiş keten takımlar, saten elbiseler, dış giyim ve aksesuar koleksiyonumuzu inceleyin, kolayca sipariş verin.',
  },
  tracking: {
    path: '/siparis-takip',
    title: 'Sipariş Takibi | Butik360',
    description:
      'Sipariş numaranız ve telefon numaranız ile siparişinizin hazırlanma ve kargo durumunu anlık sorgulayın.',
  },
  account: {
    path: '/hesabim',
    title: 'Siparişlerim | Butik360',
    description:
      'Üye hesabınızla verdiğiniz siparişleri ve güncel kargo durumlarını görüntüleyin.',
  },
  login: {
    path: '/',
    title: 'Butik360 — Giriş Yap & Üye Ol',
    description:
      'Butik360 üye müşteri ve yönetici giriş ekranı. Kullanıcı adı ve parolanızla oturum açın veya hemen üye olun.',
  },
};

export const ROUTES: Record<NavSection, RouteMeta & { section: NavSection }> = {
  dashboard: {
    section: 'dashboard',
    path: '/yonetici',
    title: 'Ana Yönetim Paneli | Butik360',
    description:
      'Instagram, WhatsApp ve web satışlarınızı, beden-renk stoklarınızı, maliyetlerinizi ve kâr marjınızı Butik360 ile tek panelden yönetin.',
  },
  products: {
    section: 'products',
    path: '/yonetici/urunler',
    title: 'Ürün ve Stok Yönetimi | Butik360',
    description:
      'Butik ürünlerinizi, beden ve renk bazlı stok adetlerini ve kritik stok uyarılarını Butik360 ile anlık yönetin.',
  },
  orders: {
    section: 'orders',
    path: '/yonetici/siparisler',
    title: 'Sipariş Yönetimi | Butik360',
    description:
      'Instagram, WhatsApp ve web sitesinden gelen tüm butik siparişlerinizi ve kargo süreçlerinizi tek ekrandan takip edin.',
  },
  profitability: {
    section: 'profitability',
    path: '/yonetici/maliyet-kar',
    title: 'Maliyet ve Kâr Analizi | Butik360',
    description:
      'Ürün alış maliyeti, kargo, paketleme, komisyon ve reklam giderlerini hesaplayarak gerçek net kazancınızı görün.',
  },
  returns: {
    section: 'returns',
    path: '/yonetici/iadeler',
    title: 'İade Yönetimi | Butik360',
    description:
      'Müşteri iade taleplerini, iade nedenlerini, geri ödemeleri ve stoka geri alma işlemlerini düzenli takip edin.',
  },
  customers: {
    section: 'customers',
    path: '/yonetici/musteriler',
    title: 'Müşteri Yönetimi | Butik360',
    description:
      'Butik müşterilerinizin iletişim bilgilerini, sipariş geçmişlerini ve toplam harcama tutarlarını yönetin.',
  },
};

export function resolveRouteFromPath(pathname: string): AppViewMode {
  const clean = pathname.replace(/\/+$/, '') || '/';
  switch (clean) {
    case '/':
    case '/giris':
    case '/yonetici-giris':
    case '/login':
      return { kind: 'login', initialMode: 'login' };
    case '/uye-ol':
    case '/kayit':
      return { kind: 'login', initialMode: 'register' };
    case '/magaza':
    case '/koleksiyon':
      return { kind: 'storefront', tab: 'catalog' };
    case '/siparis-takip':
      return { kind: 'storefront', tab: 'tracking' };
    case '/hesabim':
      return { kind: 'storefront', tab: 'account' };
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
      return { kind: 'login', initialMode: 'login' };
  }
}
