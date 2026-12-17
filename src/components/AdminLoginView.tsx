import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types/butikos';

interface AdminLoginViewProps {
  initialMode?: 'login' | 'register';
  onLoginSuccess: (role: UserRole) => void;
}

export function AdminLoginView({
  initialMode = 'login',
  onLoginSuccess,
}: AdminLoginViewProps) {
  const { setupRequired, envMissing, login, register, setupFirstRun } = useAuth();

  const [mode, setMode] = useState<'login' | 'register' | 'adminSetup'>(
    initialMode === 'register' ? 'register' : 'login'
  );

  // Shared login fields
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Registration extra fields
  const [businessName, setBusinessName] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [instagramHandle, setInstagramHandle] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // First-run admin setup fields
  const [setupUsername, setSetupUsername] = useState('atadnmz');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const switchMode = (next: 'login' | 'register' | 'adminSetup') => {
    setMode(next);
    setError('');
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setError('Lütfen kullanıcı adınızı ve parolanızı girin.');
      return;
    }

    setSubmitting(true);
    const res = await login(trimmedUser, password);
    setSubmitting(false);
    if (!res.ok || !res.role) {
      setError(res.error || 'Giriş başarısız.');
      return;
    }
    onLoginSuccess(res.role);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!fullName.trim() || !phone.trim() || !username.trim() || !password) {
      setError('Lütfen tüm zorunlu alanları doldurun.');
      return;
    }
    if (password.length < 6) {
      setError('Parola en az 6 karakter olmalıdır.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Girilen parolalar birbiriyle eşleşmiyor.');
      return;
    }

    setSubmitting(true);
    const res = await register({
      businessName: businessName.trim() || undefined,
      fullName: fullName.trim(),
      phone: phone.trim(),
      username: username.trim(),
      password,
      city: city.trim() || undefined,
      instagramHandle: instagramHandle.trim() || undefined,
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Üyelik oluşturulamadı.');
      return;
    }
    onLoginSuccess('customer');
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (setupPassword.length < 8) {
      setError('Yönetici parolası en az 8 karakter olmalıdır.');
      return;
    }
    if (setupPassword !== setupConfirm) {
      setError('Girilen parolalar birbiriyle eşleşmiyor.');
      return;
    }

    setSubmitting(true);
    const res = await setupFirstRun(setupUsername.trim(), setupPassword);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Kurulum tamamlanamadı.');
      return;
    }
    onLoginSuccess('admin');
  };

  return (
    <div className="min-h-dvh bg-slate-50 flex flex-col justify-center px-4 py-8 sm:px-6">
      <main className="max-w-md w-full mx-auto my-4">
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
                BUTIK360
              </span>
            </div>

            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                {mode === 'register'
                  ? 'Yeni İşletme Üyeliği'
                  : mode === 'adminSetup'
                    ? 'Platform Yönetici Parolasını Etkinleştir'
                    : 'Butik360 Giriş Ekranı'}
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                {mode === 'register'
                  ? 'Butik360 işletme hesabınızı oluşturarak stok, WhatsApp/Instagram siparişleri, kâr ve müşteri yönetimine başlayın.'
                  : mode === 'adminSetup'
                    ? 'Platform yöneticisi (atadnmz) için sunucu parolasını tek seferlik tanımlayın.'
                    : 'Üye işletmeler ve platform yöneticisi kullanıcı adı ve parolasıyla buradan giriş yapabilir.'}
              </p>
            </div>
          </div>

          {/* Mode tabs */}
          {mode !== 'adminSetup' && (
            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Giriş Yap
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Üye Ol
              </button>
            </div>
          )}

          {envMissing && mode === 'login' && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1 leading-relaxed">
              <div className="font-semibold">Yönetici Girişi İçin Ortam Ayarı Gerekli</div>
              <p>
                Müşteri üyeliği ve girişi çalışır; yönetici (atadnmz) girişinin aktif olması için Vercel veya Netlify Environment Variables alanına{' '}
                <span className="font-mono font-semibold">ADMIN_PASSWORD</span> ve{' '}
                <span className="font-mono font-semibold">SESSION_SECRET</span> ekleyin.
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

          {mode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-username"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Kullanıcı Adı
                </label>
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Kullanıcı adınızı girin"
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Parola
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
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
                    aria-label={showPassword ? 'Parolayı gizle' : 'Parolayı göster'}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors min-h-[44px]"
              >
                <Lock className="w-4 h-4 shrink-0" />
                <span>{submitting ? 'Doğrulanıyor...' : 'Giriş Yap'}</span>
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="reg-business"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  İşletme / Butik Adı
                </label>
                <input
                  id="reg-business"
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Örn: Mila Butik"
                  className="w-full px-3.5 py-2 text-base sm:text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-fullname"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Yetkili Ad Soyad *
                </label>
                <input
                  id="reg-fullname"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Adınız ve soyadınız"
                  className="w-full px-3.5 py-2 text-base sm:text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-phone"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Telefon Numarası *
                </label>
                <input
                  id="reg-phone"
                  type="text"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="05XX XXX XX XX"
                  className="w-full px-3.5 py-2 text-base sm:text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="reg-city"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Şehir
                  </label>
                  <input
                    id="reg-city"
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="İstanbul"
                    className="w-full px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label
                    htmlFor="reg-instagram"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Instagram
                  </label>
                  <input
                    id="reg-instagram"
                    type="text"
                    value={instagramHandle}
                    onChange={(e) => setInstagramHandle(e.target.value)}
                    placeholder="@kullanici"
                    className="w-full px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-username"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Kullanıcı Adı *
                </label>
                <input
                  id="reg-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ornek.musteri"
                  className="w-full px-3.5 py-2 text-base sm:text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Parola (en az 6 karakter) *
                </label>
                <div className="relative">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-3.5 pr-10 py-2 text-base sm:text-sm border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700"
                    aria-label={showPassword ? 'Parolayı gizle' : 'Parolayı göster'}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-confirm"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Parola Tekrar *
                </label>
                <input
                  id="reg-confirm"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2 text-base sm:text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors min-h-[44px]"
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                <span>{submitting ? 'Kaydediliyor...' : 'Üye Ol ve Devam Et'}</span>
              </button>
            </form>
          )}

          {mode === 'adminSetup' && (
            <form onSubmit={handleSetupSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="setup-username"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Yetkili Yönetici Kullanıcı Adı
                </label>
                <input
                  id="setup-username"
                  type="text"
                  required
                  value={setupUsername}
                  onChange={(e) => setSetupUsername(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm font-mono border border-slate-300 rounded-lg bg-slate-50"
                />
              </div>

              <div>
                <label
                  htmlFor="setup-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Yönetici Parolası (en az 8 karakter)
                </label>
                <input
                  id="setup-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label
                  htmlFor="setup-confirm"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Parolayı Onayla
                </label>
                <input
                  id="setup-confirm"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={setupConfirm}
                  onChange={(e) => setSetupConfirm(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg"
                >
                  Geri
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors min-h-[44px]"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>{submitting ? 'Kaydediliyor...' : 'Kaydet ve Panele Gir'}</span>
                </button>
              </div>
            </form>
          )}

          {setupRequired && mode === 'login' && (
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">Yönetici parolası henüz tanımlı değil.</span>
              <button
                type="button"
                onClick={() => switchMode('adminSetup')}
                className="font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
              >
                İlk Kurulumu Tamamla
              </button>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
            Üye olan işletmeler kendi özel yönetim paneline (sipariş bildirimleri, stok, maliyet ve müşteri takibi), platform yöneticisi ise üye işletmeler ve üyelik iptali yönetimine yönlendirilir.
          </div>
        </div>
      </main>

      <footer className="max-w-md w-full mx-auto text-center text-xs text-slate-400">
        Butik360 Güvenli Giriş ve Yönetim Altyapısı
      </footer>
    </div>
  );
}
