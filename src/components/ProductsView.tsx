import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Edit3,
  Minus,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Product } from '../types/butikos';
import {
  getProductProfitMargin,
  getProductUnitNetProfit,
} from '../utils/calculations';
import { formatNumber, formatPercent, formatTRY } from '../utils/formatters';
import { ProductModal } from './ProductModal';
import { ProductThumbnail } from './ProductThumbnail';

interface ProductsViewProps {
  externalOpenCreate?: boolean;
  onConsumeExternalCreate?: () => void;
}

export function ProductsView({
  externalOpenCreate,
  onConsumeExternalCreate,
}: ProductsViewProps) {
  const { products, addProduct, updateProduct, deleteProduct, adjustVariantStock } =
    useStore();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Tümü');
  const [onlyCritical, setOnlyCritical] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(products[0]?.id ?? null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const showModal = isCreating || Boolean(externalOpenCreate) || Boolean(editingProduct);

  const closeModal = () => {
    setIsCreating(false);
    setEditingProduct(null);
    onConsumeExternalCreate?.();
  };

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return ['Tümü', ...Array.from(set)];
  }, [products]);

  const inventoryStats = useMemo(() => {
    let totalUnits = 0;
    let totalCostValue = 0;
    let totalRetailValue = 0;
    let criticalVariants = 0;

    for (const p of products) {
      for (const v of p.variants) {
        totalUnits += v.stock;
        totalCostValue += v.stock * p.purchasePrice;
        totalRetailValue += v.stock * p.salePrice;
        if (v.stock <= v.criticalThreshold) criticalVariants += 1;
      }
    }
    return { totalUnits, totalCostValue, totalRetailValue, criticalVariants };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'Tümü' && p.category !== selectedCategory) return false;
      if (onlyCritical && !p.variants.some((v) => v.stock <= v.criticalThreshold)) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.variants.some(
          (v) =>
            v.color.toLowerCase().includes(q) ||
            v.size.toLowerCase().includes(q) ||
            v.sku.toLowerCase().includes(q)
        )
      );
    });
  }, [products, search, selectedCategory, onlyCritical]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Ürün Kataloğu ve Stok Takibi
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Beden ve renk bazlı stok adetlerini anlık güncelleyin, kritik seviyeleri takip edin.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreating(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Yeni Ürün Ekle</span>
        </button>
      </div>

      {/* Inventory summary bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Aktif Ürün Çeşidi</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatNumber(products.length)} ürün
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Toplam Fiziksel Stok</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatNumber(inventoryStats.totalUnits)} adet
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Stok Maliyet Değeri</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatTRY(inventoryStats.totalCostValue)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Kritik Stoklu Varyant</div>
          <div
            className={`mt-1 font-display text-xl font-bold font-mono tabular-nums ${
              inventoryStats.criticalVariants > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {formatNumber(inventoryStats.criticalVariants)} varyant
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ürün adı, renk, beden veya stok kodu ara..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategory === cat
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOnlyCritical((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              onlyCritical
                ? 'bg-amber-50 border-amber-300 text-amber-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Kritik Stoklar</span>
          </button>
        </div>
      </div>

      {/* Products List */}
      {filteredProducts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900">
            Arama kriterlerinize uygun ürün bulunamadı.
          </p>
          <p className="text-xs text-slate-500">
            Filtreleri temizleyin veya kataloğa yeni bir ürün ekleyin.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
          {filteredProducts.map((product) => {
            const totalStock = product.variants.reduce((s, v) => s + v.stock, 0);
            const hasCritical = product.variants.some((v) => v.stock <= v.criticalThreshold);
            const unitNet = getProductUnitNetProfit(product);
            const margin = getProductProfitMargin(product);
            const isExpanded = expandedId === product.id;

            return (
              <div key={product.id} className="transition-colors">
                {/* Summary row */}
                <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70">
                  <div
                    className="flex items-start sm:items-center gap-4 min-w-0 flex-1 cursor-pointer"
                    onClick={() => setExpandedId(isExpanded ? null : product.id)}
                  >
                    <ProductThumbnail src={product.imageUrl} alt={product.name} size="lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-semibold text-slate-900 truncate">
                          {product.name}
                        </h3>
                        {hasCritical && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>Kritik Stok</span>
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {product.category} · {product.variants.length} varyant
                      </div>
                      {product.description && (
                        <p className="text-xs text-slate-500 mt-1 line-clamp-1">
                          {product.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Financial & stock figures + actions */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between lg:justify-end gap-4 sm:gap-6 shrink-0">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-5 text-left sm:text-right">
                      <div>
                        <div className="text-[11px] text-slate-500">Alış / Satış</div>
                        <div className="text-sm font-mono tabular-nums text-slate-900 font-medium mt-0.5">
                          {formatTRY(product.purchasePrice)} / {formatTRY(product.salePrice)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Birim Net Kâr</div>
                        <div
                          className={`text-sm font-mono tabular-nums font-semibold mt-0.5 ${
                            unitNet >= 0 ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {formatTRY(unitNet)} · {formatPercent(margin)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Toplam Stok</div>
                        <div className="text-sm font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                          {totalStock} adet
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingProduct(product)}
                        className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                        title="Ürünü Düzenle"
                        aria-label="Ürünü Düzenle"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>

                      {confirmDeleteId === product.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              deleteProduct(product.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2.5 py-1 text-xs font-medium bg-red-600 text-white rounded-md hover:bg-red-700"
                          >
                            Sil
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 rounded-md"
                          >
                            Vazgeç
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(product.id)}
                          className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          title="Ürünü Sil"
                          aria-label="Ürünü Sil"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : product.id)}
                        className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                        aria-label="Varyant stoklarını göster"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Expanded Variants Table */}
                {isExpanded && (
                  <div className="bg-slate-50/70 border-t border-slate-100 px-4 sm:px-6 py-4">
                    <div className="w-full overflow-x-auto overscroll-x-contain">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="text-xs font-medium text-slate-500 border-b border-slate-200">
                            <th className="py-2 pr-4">Stok Kodu</th>
                            <th className="py-2 px-4">Beden</th>
                            <th className="py-2 px-4">Renk</th>
                            <th className="py-2 px-4">Durum</th>
                            <th className="py-2 px-4 text-right">Kritik Eşik</th>
                            <th className="py-2 pl-4 text-right">Stok Yönetimi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70">
                          {product.variants.map((variant) => {
                            const isOut = variant.stock === 0;
                            const isLow =
                              variant.stock > 0 && variant.stock <= variant.criticalThreshold;
                            return (
                              <tr key={variant.id}>
                                <td className="py-2.5 pr-4 font-mono text-xs text-slate-500">
                                  {variant.sku}
                                </td>
                                <td className="py-2.5 px-4 font-medium text-slate-900">
                                  {variant.size}
                                </td>
                                <td className="py-2.5 px-4 text-slate-700">{variant.color}</td>
                                <td className="py-2.5 px-4 text-xs font-medium">
                                  {isOut ? (
                                    <span className="inline-flex items-center gap-1 text-red-600">
                                      <AlertTriangle className="w-3.5 h-3.5" />
                                      <span>Tükendi</span>
                                    </span>
                                  ) : isLow ? (
                                    <span className="inline-flex items-center gap-1 text-amber-700">
                                      <AlertTriangle className="w-3.5 h-3.5" />
                                      <span>Kritik Seviye</span>
                                    </span>
                                  ) : (
                                    <span className="text-emerald-700">Stokta Var</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-500">
                                  {variant.criticalThreshold} adet
                                </td>
                                <td className="py-2.5 pl-4">
                                  <div className="flex items-center justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        adjustVariantStock(product.id, variant.id, -1)
                                      }
                                      disabled={variant.stock === 0}
                                      className="w-8 h-8 inline-flex items-center justify-center border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 rounded-md text-slate-700"
                                      aria-label="Stok azalt"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <span className="w-10 text-center font-mono tabular-nums font-semibold text-slate-900">
                                      {variant.stock}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        adjustVariantStock(product.id, variant.id, 1)
                                      }
                                      className="w-8 h-8 inline-flex items-center justify-center border border-slate-300 bg-white hover:bg-slate-100 rounded-md text-slate-700"
                                      aria-label="Stok artır"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <ProductModal
          initialProduct={editingProduct}
          onClose={closeModal}
          onSave={(payload, existingId) => {
            if (existingId && editingProduct) {
              updateProduct({
                ...editingProduct,
                ...payload,
              });
            } else {
              addProduct(payload);
            }
            closeModal();
          }}
        />
      )}
    </div>
  );
}
