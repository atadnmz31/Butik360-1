import React, { useState } from 'react';
import { Plus, Trash2, Upload, X } from 'lucide-react';
import { PRESET_PRODUCT_IMAGES } from '../data/seedData';
import { Product, ProductVariant } from '../types/butikos';
import { formatPercent, formatTRY, generateId } from '../utils/formatters';
import { ProductThumbnail } from './ProductThumbnail';

interface ProductModalProps {
  initialProduct?: Product | null;
  onClose: () => void;
  onSave: (product: Omit<Product, 'id' | 'createdAt'>, existingId?: string) => void;
}

const CATEGORIES = ['Takım', 'Elbise', 'Dış Giyim', 'Triko', 'Üst Giyim', 'Alt Giyim', 'Çanta', 'Aksesuar'];

export function ProductModal({ initialProduct, onClose, onSave }: ProductModalProps) {
  const [name, setName] = useState(initialProduct?.name ?? '');
  const [description, setDescription] = useState(initialProduct?.description ?? '');
  const [category, setCategory] = useState(initialProduct?.category ?? 'Elbise');
  const [imageUrl, setImageUrl] = useState(
    initialProduct?.imageUrl ?? PRESET_PRODUCT_IMAGES[0].url
  );
  const [purchasePrice, setPurchasePrice] = useState<string>(
    String(initialProduct?.purchasePrice ?? 500)
  );
  const [salePrice, setSalePrice] = useState<string>(
    String(initialProduct?.salePrice ?? 1490)
  );
  const [shippingCost, setShippingCost] = useState<string>(
    String(initialProduct?.costs.shippingCost ?? 85)
  );
  const [packagingCost, setPackagingCost] = useState<string>(
    String(initialProduct?.costs.packagingCost ?? 30)
  );
  const [commissionCost, setCommissionCost] = useState<string>(
    String(initialProduct?.costs.commissionCost ?? 45)
  );
  const [adCost, setAdCost] = useState<string>(
    String(initialProduct?.costs.adCost ?? 100)
  );
  const [otherCost, setOtherCost] = useState<string>(
    String(initialProduct?.costs.otherCost ?? 20)
  );

  const [variants, setVariants] = useState<ProductVariant[]>(
    initialProduct?.variants.length
      ? initialProduct.variants
      : [
          {
            id: generateId('var'),
            size: 'S',
            color: 'Siyah',
            stock: 8,
            criticalThreshold: 3,
            sku: 'URN-S-SYH',
          },
          {
            id: generateId('var'),
            size: 'M',
            color: 'Siyah',
            stock: 10,
            criticalThreshold: 3,
            sku: 'URN-M-SYH',
          },
        ]
  );

  const [error, setError] = useState('');

  const pPurchase = Number(purchasePrice) || 0;
  const pSale = Number(salePrice) || 0;
  const totalUnitCost =
    pPurchase +
    (Number(shippingCost) || 0) +
    (Number(packagingCost) || 0) +
    (Number(commissionCost) || 0) +
    (Number(adCost) || 0) +
    (Number(otherCost) || 0);
  const unitNet = pSale - totalUnitCost;
  const unitMargin = pSale > 0 ? (unitNet / pSale) * 100 : 0;

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 480;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setImageUrl(canvas.toDataURL('image/jpeg', 0.82));
        }
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const addVariantRow = () => {
    setVariants((prev) => [
      ...prev,
      {
        id: generateId('var'),
        size: 'L',
        color: 'Bej',
        stock: 5,
        criticalThreshold: 3,
        sku: `URN-${prev.length + 1}`,
      },
    ]);
  };

  const updateVariantField = <K extends keyof ProductVariant>(
    id: string,
    key: K,
    value: ProductVariant[K]
  ) => {
    setVariants((prev) => prev.map((v) => (v.id === id ? { ...v, [key]: value } : v)));
  };

  const removeVariantRow = (id: string) => {
    if (variants.length <= 1) return;
    setVariants((prev) => prev.filter((v) => v.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Lütfen ürün adını girin.');
      return;
    }
    if (pSale <= 0) {
      setError('Satış fiyatı sıfırdan büyük olmalıdır.');
      return;
    }
    if (variants.some((v) => !v.size.trim() || !v.color.trim())) {
      setError('Tüm varyantlar için beden ve renk bilgisi doldurulmalıdır.');
      return;
    }

    onSave(
      {
        name: name.trim(),
        description: description.trim(),
        category: category.trim() || 'Diğer',
        imageUrl: imageUrl.trim(),
        purchasePrice: Math.max(0, pPurchase),
        salePrice: Math.max(0, pSale),
        costs: {
          shippingCost: Math.max(0, Number(shippingCost) || 0),
          packagingCost: Math.max(0, Number(packagingCost) || 0),
          commissionCost: Math.max(0, Number(commissionCost) || 0),
          adCost: Math.max(0, Number(adCost) || 0),
          otherCost: Math.max(0, Number(otherCost) || 0),
        },
        variants: variants.map((v) => ({
          ...v,
          size: v.size.trim(),
          color: v.color.trim(),
          stock: Math.max(0, Number(v.stock) || 0),
          criticalThreshold: Math.max(0, Number(v.criticalThreshold) || 0),
          sku: v.sku.trim() || `${v.size.toUpperCase()}-${v.color.slice(0, 3).toUpperCase()}`,
        })),
      },
      initialProduct?.id
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-modal-title"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <h2 id="product-modal-title" className="font-display text-lg font-bold text-slate-900">
            {initialProduct ? 'Ürünü Düzenle' : 'Yeni Ürün Ekle'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg">
              {error}
            </div>
          )}

          {/* Photo + Basic Info */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5">
            <div className="sm:col-span-4 space-y-3">
              <div className="text-xs font-medium text-slate-700">Ürün Fotoğrafı</div>
              <div className="flex items-center gap-3">
                <ProductThumbnail src={imageUrl} alt={name || 'Ürün önizleme'} size="lg" />
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Fotoğraf Yükle</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="sr-only"
                  />
                </label>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 mb-1.5">Hazır Stüdyo Görselleri</div>
                <div className="grid grid-cols-6 gap-1.5">
                  {PRESET_PRODUCT_IMAGES.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setImageUrl(preset.url)}
                      title={preset.label}
                      className={`rounded-md overflow-hidden border transition-all ${
                        imageUrl === preset.url
                          ? 'border-slate-900 ring-2 ring-slate-900/20'
                          : 'border-slate-200 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={preset.url}
                        alt={preset.label}
                        className="w-full aspect-square object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="sm:col-span-8 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Ürün Adı
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Örn: Milano Keten Blazer Takım"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kategori
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ürün Açıklaması
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Kumaş bilgisi, kalıp ve önemli özellikler..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Alış Fiyatı (TL)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Satış Fiyatı (TL)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={salePrice}
                    onChange={(e) => setSalePrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Operational Unit Costs */}
          <div className="border-t border-slate-200 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Birim Operasyonel Giderler (TL)
                </h3>
                <p className="text-xs text-slate-500">
                  Net kazanç hesaplamasında ürün başına otomatik düşülür.
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-700">
                Tahmini Net Kâr:{' '}
                <span className={unitNet >= 0 ? 'text-emerald-700 font-semibold' : 'text-red-600 font-semibold'}>
                  {formatTRY(unitNet)} ({formatPercent(unitMargin)})
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Kargo</label>
                <input
                  type="number"
                  min="0"
                  value={shippingCost}
                  onChange={(e) => setShippingCost(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Paketleme</label>
                <input
                  type="number"
                  min="0"
                  value={packagingCost}
                  onChange={(e) => setPackagingCost(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Komisyon</label>
                <input
                  type="number"
                  min="0"
                  value={commissionCost}
                  onChange={(e) => setCommissionCost(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Reklam</label>
                <input
                  type="number"
                  min="0"
                  value={adCost}
                  onChange={(e) => setAdCost(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Diğer</label>
                <input
                  type="number"
                  min="0"
                  value={otherCost}
                  onChange={(e) => setOtherCost(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Variants Matrix */}
          <div className="border-t border-slate-200 pt-5">
            <div className="flex items-center justify-between gap-4 mb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Beden & Renk Stok Seçenekleri
                </h3>
                <p className="text-xs text-slate-500">
                  Her beden ve renk için ayrı stok miktarı ve kritik uyarı eşiği belirleyin.
                </p>
              </div>
              <button
                type="button"
                onClick={addVariantRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Varyant Ekle</span>
              </button>
            </div>

            <div className="space-y-2">
              <div className="hidden sm:grid grid-cols-12 gap-2 text-xs font-medium text-slate-500 px-1">
                <div className="col-span-2">Beden</div>
                <div className="col-span-3">Renk</div>
                <div className="col-span-2">Stok Adedi</div>
                <div className="col-span-2">Kritik Eşik</div>
                <div className="col-span-2">Stok Kodu</div>
                <div className="col-span-1" />
              </div>

              {variants.map((v) => (
                <div
                  key={v.id}
                  className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center p-2 sm:p-1 bg-slate-50 sm:bg-transparent rounded-lg"
                >
                  <input
                    type="text"
                    value={v.size}
                    onChange={(e) => updateVariantField(v.id, 'size', e.target.value)}
                    placeholder="Beden"
                    className="sm:col-span-2 px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    type="text"
                    value={v.color}
                    onChange={(e) => updateVariantField(v.id, 'color', e.target.value)}
                    placeholder="Renk"
                    className="sm:col-span-3 px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    type="number"
                    min="0"
                    value={v.stock}
                    onChange={(e) =>
                      updateVariantField(v.id, 'stock', Math.max(0, Number(e.target.value) || 0))
                    }
                    placeholder="Stok"
                    className="sm:col-span-2 px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    type="number"
                    min="0"
                    value={v.criticalThreshold}
                    onChange={(e) =>
                      updateVariantField(
                        v.id,
                        'criticalThreshold',
                        Math.max(0, Number(e.target.value) || 0)
                      )
                    }
                    placeholder="Eşik"
                    className="sm:col-span-2 px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    type="text"
                    value={v.sku}
                    onChange={(e) => updateVariantField(v.id, 'sku', e.target.value)}
                    placeholder="SKU"
                    className="sm:col-span-2 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  />
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => removeVariantRow(v.id)}
                      disabled={variants.length <= 1}
                      className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 rounded-md"
                      aria-label="Varyantı sil"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </form>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200 rounded-lg transition-colors"
          >
            İptal
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="px-5 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
          >
            {initialProduct ? 'Değişiklikleri Kaydet' : 'Ürünü Kaydet'}
          </button>
        </div>
      </div>
    </div>
  );
}
