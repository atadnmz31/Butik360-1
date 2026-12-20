import { ArrowRight, Check, Lock } from 'lucide-react';
import { PLAN_DEFINITIONS } from '../../shared/plans';
import { SubscriptionPlanId } from '../types/butikos';

interface FeatureLockedCardProps {
  title: string;
  description: string;
  requiredPlan: SubscriptionPlanId;
  currentPlan: SubscriptionPlanId;
  onOpenSubscription: () => void;
}

export function FeatureLockedCard({
  title,
  description,
  requiredPlan,
  currentPlan,
  onOpenSubscription,
}: FeatureLockedCardProps) {
  const reqDef = PLAN_DEFINITIONS[requiredPlan];
  const curDef = PLAN_DEFINITIONS[currentPlan];

  return (
    <div className="max-w-2xl mx-auto py-8 sm:py-12">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-amber-700">
              {reqDef.name} Paket Özelliği · Mevcut Paketiniz: {curDef.name}
            </div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              {title}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {description}
            </p>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
          <div className="text-xs font-semibold text-slate-700">
            {reqDef.name} paketine geçtiğinizde açılan avantajlar:
          </div>
          <ul className="space-y-2">
            {reqDef.highlights.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2 text-xs sm:text-sm text-slate-700"
              >
                <Check className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <span className="text-xs text-slate-500">
            Mevcut verileriniz yükseltme sonrasında eksiksiz olarak korunur.
          </span>
          <button
            type="button"
            onClick={onOpenSubscription}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
          >
            <span>Üyelik ve Paketleri İncele</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
