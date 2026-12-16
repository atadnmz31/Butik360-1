import { useEffect, useMemo, useState } from 'react';
import { Check, SlidersHorizontal } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Product } from '../types/butikos';
import {
  getProductProfitMargin,
  getProductUnitExtraCosts,
  getProductUnitNetProfit,
  getProductUnitTotalCost,
} from '../utils/calculations';
import { formatNumber, formatPercent, formatTRY } from '../utils/formatters';
import { ProductThumbnail } from './ProductThumbnail';

export function ProfitabilityView() {
  const { products, orders, updateProductCosts } = useStore();
  const [selectedId, setSelectedId] = useState<string>(products[0]?.id ?? '');

  const selectedProduct =
    products.find((p) => p.id === selectedId) ?? products[0] ?? null;

  const [draftPurchase, setDraftPurchase] = useState<string>(
    String(selectedProduct?.purchasePrice ?? 0)
  );
  const [draftSale, setDraftSale] = useState<string>(
    String(selectedProduct?.salePrice ?? 0)
  );
  const [draftShipping, setDraftShipping] = useState<string>(
    String(selectedProduct?.costs.shippingCost ?? 0)
  );
  const [draftPackaging, setDraftPackaging] = useState<string>(
    String(selectedProduct?.costs.packagingCost ?? 0)
  );
  const [draftCommission, setDraftCommission] = useState<string>(
    String(selectedProduct?.costs.commissionCost ?? 0)
  );
  const [draftAd, setDraftAd] = useState<string>(
    String(selectedProduct?.costs.adCost ?? 0)
  );
  const [draftOther, setDraftOther] = useState<string>(
    String(selectedProduct?.costs.otherCost ?? 0)
  );
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!selectedProduct) return;
    setDraftPurchase(String(selectedProduct.purchasePrice));
    setDraftSale(String(selectedProduct.salePrice));
    setDraftShipping(String(selectedProduct.costs.shippingCost));
    setDraftPackaging(String(selectedProduct.costs.packagingCost));
    setDraftCommission(String(selectedProduct.costs.commissionCost));
    setDraftAd(String(selectedProduct.costs.adCost));
    setDraftOther(String(selectedProduct.costs.otherCost));
  }, [
    selectedProduct?.id,
    selectedProduct?.purchasePrice,
    selectedProduct?.salePrice,
    selectedProduct?.costs.shippingCost,
    selectedProduct?.costs.packagingCost,
    selectedProduct?.costs.commissionCost,
    selectedProduct?.costs.adCost,
    selectedProduct?.costs.otherCost,
  ]);

  const selectProductForEdit = (p: Product) => {
    setSelectedId(p.id);
    setDraftPurchase(String(p.purchasePrice));
    setDraftSale(String(p.salePrice));
    setDraftShipping(String(p.costs.shippingCost));
    setDraftPackaging(String(p.costs.packagingCost));
    setDraftCommission(String(p.costs.commissionCost));
    setDraftAd(String(p.costs.adCost));
    setDraftOther(String(p.costs.otherCost));
    setSavedNotice(false);
  };

  // Realized sales per product from valid orders
  const productRows = useMemo(() => {
    const soldMap = new Map<string, { units: number; realizedProfit: number }>();

    for (const o of orders) {
      if (o.status === 'İptal Edildi') continue;
      for (const item of o.items) {
        const prev = soldMap.get(item.productId) ?? { units: 0, realizedProfit: 0 };
        const profit =
          (item.unitPrice - item.unitPurchaseCost - item.unitExtraCosts) *
          item.quantity;
        prev.units += item.quantity;
        prev.realizedProfit += profit;
        soldMap.set(item.productId, prev);
      }
    }

    return products.map((p) => {
      const unitExtra = getProductUnitExtraCosts(p);
      const unitTotal = getProductUnitTotalCost(p);
      const unitNet = getProductUnitNetProfit(p);
      const margin = getProductProfitMargin(p);
      const sold = soldMap.get(p.id) ?? { units: 0, realizedProfit: 0 };
      return {
        product: p,
        unitExtra,
        unitTotal,
        unitNet,
        margin,
        soldUnits: sold.units,
        realizedProfit: sold.realizedProfit,
      };
    });
  }, [products, orders]);

  const overview = useMemo(() => {
    if (productRows.length === 0) {
      return { avgMargin: 0, avgNet: 0, totalRealized: 0, bestProduct: '-' };
    }
    const avgMargin =
      productRows.reduce((s, r) => s + r.margin, 0) / productRows.length;
    const avgNet =
      productRows.reduce((s, r) => s + r.unitNet, 0) / productRows.length;
    const totalRealized = productRows.reduce((s, r) => s + r.realizedProfit, 0);
    const best = [...productRows].sort((a, b) => b.unitNet - a.unitNet)[0];
    return {
      avgMargin,
      avgNet,
      totalRealized,
      bestProduct: best?.product.name ?? '-',
    };
  }, [productRows]);

  const simPurchase = Math.max(0, Number(draftPurchase) || 0);
  const simSale = Math.max(0, Number(draftSale) || 0);
  const simShipping = Math.max(0, Number(draftShipping) || 0);
  const simPackaging = Math.max(0, Number(draftPackaging) || 0);
  const simCommission = Math.max(0, Number(draftCommission) || 0);
  const simAd = Math.max(0, Number(draftAd) || 0);
  const simOther = Math.max(0, Number(draftOther) || 0);

  const simTotalCost =
    simPurchase + simShipping + simPackaging + simCommission + simAd + simOther;
  const simNetProfit = simSale - simTotalCost;
  const simMargin = simSale > 0 ? (simNetProfit / simSale) * 100 : 0;

  const handleSaveCosts = () => {
    if (!selectedProduct) return;
    updateProductCosts(selectedProduct.id, simPurchase, simSale, {
      shippingCost: simShipping,
      packagingCost: simPackaging,
      commissionCost: simCommission,
      adCost: simAd,
      otherCost: simOther,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
          Ürün Maliyeti ve Kâr / Zarar Yönetimi
        </h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Alış maliyeti, kargo, paketleme, komisyon ve reklam giderlerini girerek gerçek net kazancınızı hesaplayın.
        </p>
      </div>

      {/* Overview strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Ortalama Kâr Marjı</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-emerald-700">
            {formatPercent(overview.avgMargin)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Ürün Başına Ort. Net Kâr</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatTRY(overview.avgNet)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Toplam Gerçekleşen Net Kâr</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-emerald-700">
            {formatTRY(overview.totalRealized)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Birim Kârı En Yüksek Ürün</div>
          <div className="mt-1 text-sm font-semibold text-slate-900 truncate">
            {overview.bestProduct}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Cost Ledger Table */}
        <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Ürün Bazlı Kârlılık Tablosu
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Maliyet kalemlerini düzenlemek istediğiniz ürüne tıklayın.
            </p>
          </div>

          <div className="w-full overflow-x-auto overscroll-x-contain">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Ürün</th>
                  <th className="py-3 px-3 text-right">Alış</th>
                  <th className="py-3 px-3 text-right">Satış</th>
                  <th className="py-3 px-3 text-right">Ek Giderler</th>
                  <th className="py-3 px-3 text-right">Birim Net Kâr</th>
                  <th className="py-3 px-3 text-right">Marj</th>
                  <th className="py-3 px-4 text-right">Toplam Kâr</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {productRows.map((row) => {
                  const isSelected = selectedProduct?.id === row.product.id;
                  return (
                    <tr
                      key={row.product.id}
                      onClick={() => selectProductForEdit(row.product)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-slate-100/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[180px]">
                          <ProductThumbnail
                            src={row.product.imageUrl}
                            alt={row.product.name}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate max-w-[180px]">
                              {row.product.name}
                            </div>
                            <div className="text-xs text-slate-500 font-mono tabular-nums">
                              {formatNumber(row.soldUnits)} adet satıldı
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatTRY(row.product.purchasePrice)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {formatTRY(row.product.salePrice)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatTRY(row.unitExtra)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          row.unitNet >= 0 ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {formatTRY(row.unitNet)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatPercent(row.margin)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatTRY(row.realizedProfit)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cost Editor & Simulator */}
        <section className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-4">
            <SlidersHorizontal className="w-4 h-4 text-slate-700" />
            <div className="min-w-0">
              <h3 className="font-display text-base font-semibold text-slate-900 truncate">
                Maliyet Düzenleyici
              </h3>
              <p className="text-xs text-slate-500 truncate">
                {selectedProduct ? selectedProduct.name : 'Ürün seçin'}
              </p>
            </div>
          </div>

          {selectedProduct ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Alış Maliyeti (TL)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={draftPurchase}
                    onChange={(e) => setDraftPurchase(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Satış Fiyatı (TL)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={draftSale}
                    onChange={(e) => setDraftSale(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-3 border-t border-slate-100 pt-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Kargo Gideri</label>
                    <input
                      type="number"
                      min="0"
                      value={draftShipping}
                      onChange={(e) => setDraftShipping(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Paketleme Gideri
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={draftPackaging}
                      onChange={(e) => setDraftPackaging(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Komisyon / POS
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={draftCommission}
                      onChange={(e) => setDraftCommission(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Reklam Gideri</label>
                    <input
                      type="number"
                      min="0"
                      value={draftAd}
                      onChange={(e) => setDraftAd(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Diğer Giderler</label>
                  <input
                    type="number"
                    min="0"
                    value={draftOther}
                    onChange={(e) => setDraftOther(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Visual Cost Breakdown Bar */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Toplam Birim Maliyet</span>
                  <span className="font-mono tabular-nums font-medium text-slate-800">
                    {formatTRY(simTotalCost)}
                  </span>
                </div>
                <div className="flex justify-between items-baseline">
                  <span className="text-sm font-semibold text-slate-900">Net Kazanç</span>
                  <span
                    className={`font-display text-xl font-bold font-mono tabular-nums ${
                      simNetProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {formatTRY(simNetProfit)}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Kâr Marjı</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {formatPercent(simMargin)}
                  </span>
                </div>

                {/* Stacked distribution bar */}
                {simSale > 0 && (
                  <div className="w-full h-2.5 bg-slate-100 rounded-sm overflow-hidden flex">
                    <div
                      className="bg-slate-800 h-full"
                      style={{
                        width: `${Math.min(100, (simPurchase / simSale) * 100)}%`,
                      }}
                      title="Alış Maliyeti"
                    />
                    <div
                      className="bg-amber-500 h-full"
                      style={{
                        width: `${Math.min(
                          100,
                          ((simTotalCost - simPurchase) / simSale) * 100
                        )}%`,
                      }}
                      title="Operasyonel Giderler"
                    />
                    {simNetProfit > 0 && (
                      <div
                        className="bg-emerald-600 h-full"
                        style={{
                          width: `${Math.min(100, (simNetProfit / simSale) * 100)}%`,
                        }}
                        title="Net Kazanç"
                      />
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Koyu: Alış</span>
                  <span>Sarı: Giderler</span>
                  <span>Yeşil: Net Kâr</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSaveCosts}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
              >
                {savedNotice ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Maliyetler Güncellendi</span>
                  </>
                ) : (
                  <span>Maliyet ve Fiyatı Kaydet</span>
                )}
              </button>
            </>
          ) : (
            <div className="text-sm text-slate-500">Kayıtlı ürün bulunamadı.</div>
          )}
        </section>
      </div>
    </div>
  );
}
