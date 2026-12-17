import type { ButikosStoreData } from '../types/butikos.ts';

export const PRESET_PRODUCT_IMAGES = [
  { label: 'Keten Takım', url: '/src/assets/images/butik_keten_takim_1797427231038.jpg' },
  { label: 'Saten Elbise', url: '/src/assets/images/butik_saten_elbise_1797427228964.jpg' },
  { label: 'Gabardin Trençkot', url: '/src/assets/images/butik_trenckot_1797427229556.jpg' },
  { label: 'Triko Kazak', url: '/src/assets/images/butik_triko_kazak_1797427231396.jpg' },
  { label: 'Deri Çanta', url: '/src/assets/images/butik_deri_canta_1797427232492.jpg' },
  { label: 'İpek Gömlek', url: '/src/assets/images/butik_ipek_gomlek_1797427231860.jpg' },
];

export function createEmptyStoreData(): ButikosStoreData {
  return {
    products: [],
    orders: [],
    returns: [],
    customers: [],
    members: [],
    cancelledMembers: [],
  };
}
