import { NavSection } from '../types/butikos';

export type AppViewMode =
  | { kind: 'login'; initialMode?: 'login' | 'register' }
  | { kind: 'customer' }
  | { kind: 'admin'; section: NavSection };

export interface RouteMeta {
  path: string;
  title: string;
  description: string;
}

export const PUBLIC_ROUTES: Record<'login' | 'register' | 'customer', RouteMeta> = {
  login: {
    path: '/',
    title: 'Butik360 — Giriş Yap & Üye Ol',
    description:
      'Butik360 üye müşteri ve yönetici giriş ekranı. Kullanıcı adı ve parolanızla oturum açın veya hemen üye olun.',
  },
  register: {
    path: '/uye-ol',
    title: 'Üye Ol | Butik360',
    description:
      'Butik360 müşteri hesabınızı oluşturun, siparişlerinizi ve kargo süreçlerinizi kolayca takip edin.',
  },
  customer: {
    path: '/hesabim',
    title: 'Üye Hesabım & Siparişlerim | Butik360',
    description:
      'Üyelik bilgilerinizi görüntüleyin, geçmiş ve güncel siparişlerinizin durumunu anlık takip edin.',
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
    title: 'Müşteri ve Üyelik Yönetimi | Butik360',
    description:
      'Butik müşterilerinizin ve kayıtlı üyelerinizin tüm bilgilerini, sipariş geçmişlerini ve toplam harcamalarını yönetin.',
  },
};

export function resolveRouteFromPath(pathname: string): AppViewMode {
  const clean = pathname.replace(/\/+$/, '') || '/';
  switch (clean) {
    case '/':
    case '/giris':
    case '/yonetici-giris':
    case '/login':
    case '/magaza':
    case '/koleksiyon':
      return { kind: 'login', initialMode: 'login' };
    case '/uye-ol':
    case '/kayit':
      return { kind: 'login', initialMode: 'register' };
    case '/hesabim':
    case '/siparis-takip':
      return { kind: 'customer' };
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
