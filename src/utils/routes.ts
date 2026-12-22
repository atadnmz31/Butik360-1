import { NavSection } from '../types/butikos';

export type AppViewMode =
  | { kind: 'login'; initialMode?: 'login' | 'register' }
  | { kind: 'workspace'; section: NavSection }
  | { kind: 'admin' };

export interface RouteMeta {
  path: string;
  title: string;
  description: string;
}

export const PUBLIC_ROUTES: Record<'login' | 'register', RouteMeta> = {
  login: {
    path: '/',
    title: 'Butik360 — İşletme Girişi & Üyelik',
    description:
      'Butik360 üye işletme ve platform yönetici giriş ekranı. Kullanıcı adı ve parolanızla oturum açın veya işletme üyeliği oluşturun.',
  },
  register: {
    path: '/uye-ol',
    title: 'İşletme Üyeliği Oluştur | Butik360',
    description:
      'Butik360 işletme hesabınızı oluşturun; WhatsApp, Instagram ve web siparişlerinizi, stoklarınızı ve kâr marjınızı tek panelden yönetin.',
  },
};

export const ADMIN_ROUTE: RouteMeta = {
  path: '/yonetici',
  title: 'Platform Yönetici Paneli | Butik360',
  description:
    'Butik360 yetkili platform yönetici paneli: kayıtlı üye işletmelerin bilgileri, kullanım özeti ve üyelik iptali işlemleri.',
};

export const ROUTES: Record<NavSection, RouteMeta & { section: NavSection }> = {
  dashboard: {
    section: 'dashboard',
    path: '/panel',
    title: 'Ana Yönetim Paneli | Butik360',
    description:
      'Instagram, WhatsApp ve web satışlarınızı, beden-renk stoklarınızı, maliyetlerinizi ve kâr marjınızı Butik360 ile tek panelden yönetin.',
  },
  products: {
    section: 'products',
    path: '/panel/urunler',
    title: 'Ürün ve Stok Yönetimi | Butik360',
    description:
      'Butik ürünlerinizi, beden ve renk bazlı stok adetlerini ve kritik stok uyarılarını Butik360 ile anlık yönetin.',
  },
  orders: {
    section: 'orders',
    path: '/panel/siparisler',
    title: 'Sipariş Yönetimi | Butik360',
    description:
      'Instagram, WhatsApp ve web sitesinden gelen tüm butik siparişlerinizi ve kargo süreçlerinizi tek ekrandan takip edin.',
  },
  messages: {
    section: 'messages',
    path: '/panel/mesajlar',
    title: 'WhatsApp & Instagram Mesajları | Butik360',
    description:
      'WhatsApp ve Instagram DM üzerinden müşterilerden gelen mesajları tek gelen kutusunda görün, yanıtlayın ve anında siparişe dönüştürün.',
  },
  profitability: {
    section: 'profitability',
    path: '/panel/maliyet-kar',
    title: 'Maliyet ve Kâr Analizi | Butik360',
    description:
      'Ürün alış maliyeti, kargo, paketleme, komisyon ve reklam giderlerini hesaplayarak gerçek net kazancınızı görün.',
  },
  returns: {
    section: 'returns',
    path: '/panel/iadeler',
    title: 'İade Yönetimi | Butik360',
    description:
      'Müşteri iade taleplerini, iade nedenlerini, geri ödemeleri ve stoka geri alma işlemlerini düzenli takip edin.',
  },
  customers: {
    section: 'customers',
    path: '/panel/musteriler',
    title: 'Müşteri Yönetimi | Butik360',
    description:
      'Butik müşterilerinizin tüm bilgilerini, sipariş geçmişlerini ve toplam harcamalarını yönetin.',
  },
  subscription: {
    section: 'subscription',
    path: '/panel/uyelik',
    title: 'Üyelik ve Paketler | Butik360',
    description:
      'Standart (299 TL), Gold (499 TL) ve Platinium (799 TL) paket özelliklerini karşılaştırın, deneme sürenizi ve limit kullanımınızı takip edin.',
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
    case '/yonetici':
    case '/admin':
      return { kind: 'admin' };
    case '/panel':
    case '/hesabim':
      return { kind: 'workspace', section: 'dashboard' };
    case '/panel/urunler':
    case '/urunler':
    case '/stok':
      return { kind: 'workspace', section: 'products' };
    case '/panel/siparisler':
    case '/siparisler':
      return { kind: 'workspace', section: 'orders' };
    case '/panel/mesajlar':
    case '/mesajlar':
      return { kind: 'workspace', section: 'messages' };
    case '/panel/maliyet-kar':
    case '/maliyet-kar':
    case '/kar-zarar':
      return { kind: 'workspace', section: 'profitability' };
    case '/panel/iadeler':
    case '/iadeler':
      return { kind: 'workspace', section: 'returns' };
    case '/panel/musteriler':
    case '/musteriler':
      return { kind: 'workspace', section: 'customers' };
    case '/panel/uyelik':
    case '/uyelik':
    case '/paketler':
    case '/abonelik':
      return { kind: 'workspace', section: 'subscription' };
    default:
      return { kind: 'login', initialMode: 'login' };
  }
}
