import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface AdminLoginViewProps {
  onBackToStorefront: () => void;
  onLoginSuccess: () => void;
}

export function AdminLoginView({
  onBackToStorefront,
  onLoginSuccess,
}: AdminLoginViewProps) {
  const { setupRequired, envMissing, login, setupFirstRun } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Lütfen e-posta adresinizi ve şifrenizi girin.');
      return;
    }

    if (setupRequired) {
      if (password.length < 8) {
        setError('Yönetici şifresi en az 8 karakter olmalıdır.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Girilen şifreler birbiriyle eşleşmiyor.');
        return;
      }
      setSubmitting(true);
      const res = await setupFirstRun(trimmedEmail, password);
      setSubmitting(false);
      if (!res.ok) {
        setError(res.error || 'Kurulum tamamlanamadı.');
        return;
      }
      onLoginSuccess();
      return;
    }

    setSubmitting(true);
    const res = await login(trimmedEmail, password);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Giriş başarısız.');
      return;
    }
    onLoginSuccess();
  };

  return (
    <div className="min-h-dvh bg-slate-50 flex flex-col justify-between px-4 py-8 sm:px-6">
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={onBackToStorefront}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Müşteri Vitrinine Dön</span>
        </button>
      </div>

      <main className="max-w-md w-full mx-auto my-8">
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          {/* Brand lockup */}
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <svg viewBox="0 0 28 28" className="w-7 h-7 shrink-0" aria-hidden="true">
                <rect width="28" height="28" rx="6" fill="#0F766E" />
                <path
                  d="M9 8.5h5.2a3.3 3.3 0 0 1 0 6.6H9V8.5Zm0 6.6h6a3.4 3.4 0 0 1 0 6.8H9v-6.8Z"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="font-display text-lg font-bold tracking-tight text-slate-900">
                BUTIKOS
              </span>
            </div>

            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                {setupRequired
                  ? 'Yönetici Şifresini Belirleyin'
                  : 'Yönetici Paneli Girişi'}
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                {setupRequired
                  ? 'İlk kurulum için yalnızca yetkili yönetici e-posta adresinizle güvenli şifre oluşturun.'
                  : 'İşletme paneline erişmek için yetkili yönetici hesabınızla oturum açın.'}
              </p>
            </div>
          </div>

          {envMissing && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1.5 leading-relaxed">
              <div className="font-semibold">Sunucu Şifre Yapılandırması Bekleniyor</div>
              <p>
                Vercel veya Netlify ortamında yönetici girişini etkinleştirmek için
                proje ayarlarındaki Environment Variables bölümünden{' '}
                <span className="font-mono font-semibold">ADMIN_PASSWORD</span> (veya{' '}
                <span className="font-mono font-semibold">ADMIN_PASSWORD_HASH</span>) ile{' '}
                <span className="font-mono font-semibold">SESSION_SECRET</span> ortam
                değişkenlerini tanımlayıp yeniden yayınlayın.
              </p>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-email"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Yönetici E-posta Adresi
              </label>
              <input
                id="admin-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ornek@hotmail.com"
                className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                {setupRequired ? 'Yeni Yönetici Şifresi (en az 8 karakter)' : 'Şifre'}
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={setupRequired ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-3.5 pr-10 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700"
                  aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {setupRequired && (
              <div>
                <label
                  htmlFor="admin-password-confirm"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Şifreyi Onayla
                </label>
                <input
                  id="admin-password-confirm"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || envMissing}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors min-h-[44px]"
            >
              {setupRequired ? (
                <ShieldCheck className="w-4 h-4 shrink-0" />
              ) : (
                <Lock className="w-4 h-4 shrink-0" />
              )}
              <span>
                {submitting
                  ? 'Doğrulanıyor...'
                  : setupRequired
                    ? 'Şifreyi Kaydet ve Panele Gir'
                    : 'Yönetici Girişi Yap'}
              </span>
            </button>
          </form>

          <div className="pt-4 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
            Bu alan yalnızca yetkili butik yöneticisi içindir. Yetkisiz erişim denemeleri sunucu tarafından engellenir.
          </div>
        </div>
      </main>

      <footer className="max-w-md w-full mx-auto text-center text-xs text-slate-400">
        ButikOS Güvenli Yönetim Altyapısı
      </footer>
    </div>
  );
}
