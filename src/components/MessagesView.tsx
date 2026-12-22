import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  ExternalLink,
  Instagram,
  MessageCircle,
  MessageSquare,
  Plus,
  Search,
  Send,
  ShoppingBag,
  Smartphone,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import {
  ConversationStatus,
  ConversationThread,
  MessageChannel,
} from '../types/butikos';
import { formatDateTime } from '../utils/formatters';
import { OrderPrefill } from './NewOrderModal';

interface MessagesViewProps {
  externalOpenCreate: boolean;
  onConsumeExternalCreate: () => void;
  onCreateOrderFromMessage: (prefill: OrderPrefill, thread: ConversationThread) => void;
}

const THREAD_STATUSES: ConversationStatus[] = [
  'Açık',
  'Siparişe Dönüştü',
  'Arşivlendi',
];

function sanitizeWhatsAppDigits(rawContact: string): string | null {
  let digits = rawContact.replace(/\D/g, '');
  if (!digits || digits.length < 10 || digits.length > 15) return null;
  if (digits.startsWith('0') && digits.length === 11) {
    digits = `90${digits.slice(1)}`;
  } else if (digits.length === 10 && digits.startsWith('5')) {
    digits = `90${digits}`;
  }
  return digits;
}

function buildSafeWhatsAppUrl(rawContact: string, text?: string): string {
  const digits = sanitizeWhatsAppDigits(rawContact);
  if (digits) {
    const base = `https://wa.me/${digits}`;
    return text?.trim() ? `${base}?text=${encodeURIComponent(text.trim())}` : base;
  }
  // No specific customer phone -> open the active WhatsApp account on the user's phone/device
  return 'https://api.whatsapp.com/send';
}

function sanitizeInstagramHandle(rawContact: string): string | null {
  const clean = rawContact.trim().replace(/^@/, '').split(/[/?#\s]/)[0];
  if (clean && !clean.startsWith('ig_') && /^[a-zA-Z0-9._]{2,30}$/.test(clean)) {
    return clean;
  }
  return null;
}

function buildSafeInstagramDmUrl(rawContact?: string): string {
  const handle = rawContact ? sanitizeInstagramHandle(rawContact) : null;
  if (handle) {
    return `https://ig.me/m/${encodeURIComponent(handle)}`;
  }
  return 'https://www.instagram.com/direct/inbox/';
}

function buildSafeInstagramProfileUrl(rawContact?: string): string {
  const handle = rawContact ? sanitizeInstagramHandle(rawContact) : null;
  if (handle) {
    return `https://www.instagram.com/${encodeURIComponent(handle)}/`;
  }
  return 'https://www.instagram.com/direct/inbox/';
}

function detectInitialNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export function MessagesView({
  externalOpenCreate,
  onConsumeExternalCreate,
  onCreateOrderFromMessage,
}: MessagesViewProps) {
  const { phone: memberPhone, instagramHandle: memberInstagram } = useAuth();
  const {
    messages,
    recordMessage,
    replyToThread,
    markThreadRead,
    updateThreadStatus,
  } = useStore();

  const [channelFilter, setChannelFilter] = useState<'Tümü' | MessageChannel>('Tümü');
  const [statusFilter, setStatusFilter] = useState<'Tümü' | ConversationStatus>('Tümü');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replyBridgeFeedback, setReplyBridgeFeedback] = useState<{
    channel: MessageChannel;
    url: string;
    label: string;
  } | null>(null);

  // Notification permission state (redirects alerts to phone/browser when messages aren't visible)
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(
    detectInitialNotificationPermission
  );
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);
  const lastUnreadRef = useRef<number>(
    messages.reduce((sum, t) => sum + t.unreadCount, 0)
  );

  // Quick note / notification modal state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newChannel, setNewChannel] = useState<MessageChannel>('WhatsApp');
  const [newName, setNewName] = useState('');
  const [newContact, setNewContact] = useState('');
  const [newText, setNewText] = useState('');
  const [submittingNew, setSubmittingNew] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (externalOpenCreate) {
      setCreateModalOpen(true);
      onConsumeExternalCreate();
    }
  }, [externalOpenCreate, onConsumeExternalCreate]);

  // Trigger browser/phone notification when new unread message arrives
  useEffect(() => {
    const currentUnread = messages.reduce((sum, t) => sum + t.unreadCount, 0);
    if (
      currentUnread > lastUnreadRef.current &&
      notifPerm === 'granted' &&
      typeof window !== 'undefined' &&
      'Notification' in window
    ) {
      const latest = messages[0];
      if (latest) {
        try {
          new window.Notification(
            `Butik360 · Yeni ${latest.channel} Mesajı`,
            {
              body: `${latest.senderName}: Yanıtlamak için ${latest.channel} uygulamanıza geçin.`,
            }
          );
        } catch {
          // Ignore environments that restrict Notification constructor
        }
      }
    }
    lastUnreadRef.current = currentUnread;
  }, [messages, notifPerm]);

  const handleEnableNotifications = async () => {
    setNotifFeedback(null);
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifPerm('unsupported');
      setNotifFeedback(
        'Bu tarayıcı cihaz bildirimlerini desteklemiyor. Doğrudan WhatsApp veya Instagram butonlarıyla hesaplarınıza geçebilirsiniz.'
      );
      return;
    }

    try {
      const result = await window.Notification.requestPermission();
      setNotifPerm(result);
      if (result === 'granted') {
        setNotifFeedback(
          'Bildirim yönlendirme açıldı. Yeni bir mesaj kaydı veya bildirimi düştüğünde telefonunuza/tarayıcınıza bildirim iletilecektir.'
        );
        try {
          new window.Notification('Butik360 Bildirimleri Aktif', {
            body: 'WhatsApp ve Instagram mesaj bildirimleri bu cihaza yönlendirilecek.',
          });
        } catch {
          // ignore constructor errors on mobile WebViews
        }
      } else if (result === 'denied') {
        setNotifFeedback(
          'Bildirim izni kapatıldı. Tarayıcı ayarlarından izin verebilir veya doğrudan uygulama yönlendirme butonlarını kullanabilirsiniz.'
        );
      }
    } catch {
      setNotifFeedback(
        'Bildirim izni alınamadı. Aşağıdaki WhatsApp ve Instagram butonlarıyla uygulamalarınıza doğrudan geçebilirsiniz.'
      );
    }
  };

  const ownWhatsAppOpenUrl = 'https://api.whatsapp.com/send';
  const ownWhatsAppWebUrl = 'https://web.whatsapp.com/';
  const ownInstagramInboxUrl = 'https://www.instagram.com/direct/inbox/';
  const ownInstagramProfileUrl = memberInstagram
    ? buildSafeInstagramProfileUrl(memberInstagram)
    : ownInstagramInboxUrl;

  const sortedThreads = useMemo(
    () =>
      [...messages].sort(
        (a, b) =>
          new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
      ),
    [messages]
  );

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedThreads.filter((t) => {
      if (channelFilter !== 'Tümü' && t.channel !== channelFilter) return false;
      if (statusFilter !== 'Tümü' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.senderName.toLowerCase().includes(q) ||
        t.senderContact.toLowerCase().includes(q) ||
        t.messages.some((m) => m.text.toLowerCase().includes(q))
      );
    });
  }, [sortedThreads, channelFilter, statusFilter, search]);

  const activeThread = useMemo(() => {
    if (selectedId) {
      const exact = sortedThreads.find((t) => t.id === selectedId);
      if (exact) return exact;
    }
    return filteredThreads[0] ?? null;
  }, [selectedId, sortedThreads, filteredThreads]);

  const stats = useMemo(() => {
    let unread = 0;
    let wa = 0;
    let ig = 0;
    for (const t of messages) {
      unread += t.unreadCount;
      if (t.channel === 'WhatsApp') wa += 1;
      else ig += 1;
    }
    return { total: messages.length, unread, wa, ig };
  }, [messages]);

  const handleSelectThread = (thread: ConversationThread) => {
    setSelectedId(thread.id);
    setReplyBridgeFeedback(null);
    if (thread.unreadCount > 0) {
      markThreadRead(thread.id);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyText.trim() || sendingReply) return;
    const textToSave = replyText.trim();
    setSendingReply(true);
    setReplyBridgeFeedback(null);
    try {
      const ok = await replyToThread(activeThread.id, textToSave);
      if (ok) {
        const url =
          activeThread.channel === 'WhatsApp'
            ? buildSafeWhatsAppUrl(activeThread.senderContact, textToSave)
            : buildSafeInstagramDmUrl(activeThread.senderContact);
        setReplyBridgeFeedback({
          channel: activeThread.channel,
          url,
          label:
            activeThread.channel === 'WhatsApp'
              ? "Yanıtı WhatsApp'ta Gönder"
              : "Yanıtı Instagram'da Gönder",
        });
        setReplyText('');
      }
    } finally {
      setSendingReply(false);
    }
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!newName.trim() || !newContact.trim() || !newText.trim()) {
      setFormError('Lütfen müşteri adı, telefon/Instagram bilgisi ve mesaj notunu doldurun.');
      return;
    }
    setSubmittingNew(true);
    try {
      const ok = await recordMessage({
        channel: newChannel,
        senderName: newName.trim(),
        senderContact: newContact.trim(),
        text: newText.trim(),
        direction: 'incoming',
      });
      if (!ok) {
        setFormError('Mesaj notu kaydedilemedi.');
        return;
      }
      setCreateModalOpen(false);
      setNewName('');
      setNewContact('');
      setNewText('');
    } finally {
      setSubmittingNew(false);
    }
  };

  const handleCreateOrderClick = (thread: ConversationThread) => {
    const cleanPhone =
      thread.channel === 'WhatsApp'
        ? thread.senderContact
        : sanitizeWhatsAppDigits(thread.senderContact)
          ? thread.senderContact
          : '';
    const igHandle =
      thread.channel === 'Instagram'
        ? `@${thread.senderContact.replace(/^@/, '')}`
        : undefined;
    onCreateOrderFromMessage(
      {
        customerName: thread.senderName,
        customerPhone: cleanPhone,
        channel: thread.channel,
        instagramHandle: igHandle,
        notes: `${thread.channel} mesajı üzerinden oluşturuldu`,
      },
      thread
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 tracking-tight">
            WhatsApp &amp; Instagram Mesaj Merkezi
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Telefonunuzda açık olan WhatsApp ve Instagram hesaplarınıza tek tıkla yönlendirilin, görünür mesajları takip edin ve bildirim alın.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => void handleEnableNotifications()}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors ${
              notifPerm === 'granted'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-200'
            }`}
          >
            {notifPerm === 'granted' ? (
              <Bell className="w-4 h-4 text-emerald-700" />
            ) : (
              <BellOff className="w-4 h-4 text-slate-500" />
            )}
            <span>
              {notifPerm === 'granted'
                ? 'Bildirim Yönlendirme Açık'
                : 'Bildirimleri Aç'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Mesaj / Bildirim Notu</span>
          </button>
        </div>
      </div>

      {/* Direct Redirect Cards for Phone's Active Accounts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <MessageCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  WhatsApp Hesabım
                </h3>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Telefonunuzda açık olan WhatsApp hesabına gider. Müşteri mesajlarına doğrudan kendi WhatsApp uygulamanızdan dönüş yapın.
                </p>
                {memberPhone && (
                  <div className="mt-1.5 text-[11px] font-mono text-emerald-800">
                    Kayıtlı hat: {memberPhone}
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={ownWhatsAppOpenUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors"
            >
              <Smartphone className="w-4 h-4" />
              <span>WhatsApp&apos;a Yönlendir</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href={ownWhatsAppWebUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-emerald-800 bg-white hover:bg-emerald-50 border border-emerald-200 rounded-xl transition-colors"
            >
              <span>WhatsApp Web</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                <Instagram className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Instagram Hesabım
                </h3>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Telefonunuzda açık olan Instagram DM gelen kutusunu açar. Mesajlara doğrudan kendi Instagram hesabınızdan yanıt verin.
                </p>
                {memberInstagram && (
                  <div className="mt-1.5 text-[11px] font-mono text-rose-800">
                    Kayıtlı hesap: {memberInstagram}
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={ownInstagramInboxUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors"
            >
              <Smartphone className="w-4 h-4" />
              <span>Instagram&apos;a Yönlendir</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            {memberInstagram && (
              <a
                href={ownInstagramProfileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-rose-800 bg-white hover:bg-rose-50 border border-rose-200 rounded-xl transition-colors"
              >
                <span>Profilim</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Feedback Banner for Notification Status */}
      {notifFeedback && (
        <div className="flex items-center justify-between gap-3 bg-sky-50 border border-sky-200 text-sky-900 rounded-xl px-4 py-3 text-xs sm:text-sm">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 shrink-0 text-sky-700" />
            <span>{notifFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotifFeedback(null)}
            className="text-sky-700 hover:text-sky-950"
            aria-label="Kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Visibility & Notification Guidance Bar */}
      <div className="bg-slate-900 text-slate-100 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs sm:text-sm">
        <div className="flex items-start sm:items-center gap-2.5">
          <Bell className="w-4 h-4 text-teal-400 shrink-0 mt-0.5 sm:mt-0" />
          <span>
            {stats.total > 0
              ? `Gelen kutusunda ${stats.total} görüşme kaydı (${stats.unread} okunmamış) görüntüleniyor. Doğrudan yanıtlamak için sohbet içindeki WhatsApp veya Instagram yönlendirme butonlarını kullanın.`
              : 'Gizlilik nedeniyle telefonunuzdaki özel sohbetler otomatik okunmaz. Bildirimleri açarak gelen taleplerde uyarı alabilir ve yukarıdaki butonlarla doğrudan açık WhatsApp / Instagram hesabınıza geçebilirsiniz.'}
          </span>
        </div>
        {notifPerm !== 'granted' && (
          <button
            type="button"
            onClick={() => void handleEnableNotifications()}
            className="px-3 py-1.5 text-xs font-semibold bg-teal-500 hover:bg-teal-400 text-slate-950 rounded-lg shrink-0 self-start sm:self-auto"
          >
            Bildirimi Yönlendir
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-xs text-slate-500">Görünen Görüşme</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-slate-900">
            {stats.total}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Okunmamış Bildirim</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-teal-700">
            {stats.unread}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">WhatsApp</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-emerald-700">
            {stats.wa}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Instagram</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-rose-700">
            {stats.ig}
          </div>
        </div>
      </div>

      {/* Messages Inbox (Shows messages if available; shows clean redirect state otherwise) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Thread List */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 space-y-2.5 bg-slate-50/70">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Müşteri, numara, @instagram veya mesaj ara..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex bg-white border border-slate-200 rounded-lg p-0.5 gap-0.5">
                {(['Tümü', 'WhatsApp', 'Instagram'] as const).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setChannelFilter(ch)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                      channelFilter === ch
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {ch}
                  </button>
                ))}
              </div>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'Tümü' | ConversationStatus)
                }
                className="px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="Tümü">Tüm Durumlar</option>
                {THREAD_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredThreads.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div className="text-sm font-medium text-slate-800">
                Henüz görünen mesaj kaydı yok
              </div>
              <p className="text-xs text-slate-500 leading-relaxed max-w-xs mx-auto">
                Müşterilerinizden gelen mesajları kendi telefonunuzdaki WhatsApp ve Instagram uygulamalarından açabilir veya hızlı not olarak buraya ekleyebilirsiniz.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <a
                  href={ownWhatsAppOpenUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp&apos;a Yönlendir</span>
                </a>
                <a
                  href={ownInstagramInboxUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
                >
                  <Instagram className="w-3.5 h-3.5" />
                  <span>Instagram&apos;a Yönlendir</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {filteredThreads.map((t) => {
                const isSelected = activeThread?.id === t.id;
                const lastMsg = t.messages[t.messages.length - 1];
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelectThread(t)}
                    className={`w-full text-left p-4 transition-colors ${
                      isSelected ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            t.channel === 'WhatsApp' ? 'bg-emerald-500' : 'bg-rose-500'
                          }`}
                        />
                        <span className="font-semibold text-sm text-slate-900 truncate">
                          {t.senderName}
                        </span>
                        <span
                          className={`text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0 ${
                            t.channel === 'WhatsApp'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {t.channel}
                        </span>
                      </div>
                      {t.unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-teal-600 text-white rounded-full shrink-0">
                          {t.unreadCount}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                      {t.senderContact}
                    </div>
                    {lastMsg && (
                      <p className="text-xs text-slate-600 mt-1.5 line-clamp-2">
                        {lastMsg.direction === 'outgoing' ? 'Siz: ' : ''}
                        {lastMsg.text}
                      </p>
                    )}
                    <div className="flex items-center justify-between gap-2 mt-2 text-[10px] text-slate-400">
                      <span>{t.status}</span>
                      <span className="font-mono">{formatDateTime(t.lastMessageAt)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Active Conversation Detail & Redirect Controls */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col min-h-[420px]">
          {activeThread ? (
            <>
              <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {activeThread.senderName}
                      </h3>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded ${
                          activeThread.channel === 'WhatsApp'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {activeThread.channel}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-slate-500 mt-0.5">
                      {activeThread.senderContact}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={activeThread.status}
                      onChange={(e) =>
                        updateThreadStatus(
                          activeThread.id,
                          e.target.value as ConversationStatus
                        )
                      }
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                    >
                      {THREAD_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleCreateOrderClick(activeThread)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>Siparişe Dönüştür</span>
                    </button>
                  </div>
                </div>

                {/* Always-active direct redirect buttons to the customer's chat on the phone */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80">
                  <a
                    href={buildSafeWhatsAppUrl(
                      activeThread.senderContact,
                      replyText.trim() || undefined
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp&apos;a Yönlendir</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>

                  <a
                    href={buildSafeInstagramDmUrl(activeThread.senderContact)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors"
                  >
                    <Instagram className="w-3.5 h-3.5" />
                    <span>Instagram&apos;a Yönlendir</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {/* Message History */}
              <div className="flex-1 p-4 space-y-3 max-h-[380px] overflow-y-auto bg-slate-50/40">
                {activeThread.messages.map((m) => {
                  const isOut = m.direction === 'outgoing';
                  return (
                    <div
                      key={m.id}
                      className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm shadow-xs ${
                          isOut
                            ? 'bg-slate-900 text-white rounded-br-sm'
                            : 'bg-white border border-slate-200 text-slate-900 rounded-bl-sm'
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words leading-relaxed">
                          {m.text}
                        </p>
                        <div
                          className={`mt-1 flex items-center justify-end gap-1 text-[10px] font-mono ${
                            isOut ? 'text-slate-300' : 'text-slate-400'
                          }`}
                        >
                          <span>{formatDateTime(m.createdAt)}</span>
                          {isOut &&
                            (m.deliveryStatus === 'sent_api' ? (
                              <CheckCheck className="w-3 h-3 text-teal-400" />
                            ) : (
                              <Check className="w-3 h-3" />
                            ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Reply Note + Instant App Redirect */}
              <form
                onSubmit={(e) => void handleSendReply(e)}
                className="p-4 border-t border-slate-200 bg-white space-y-2.5"
              >
                {replyBridgeFeedback && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
                    <span>Yanıt notunuz kaydedildi. Müşteriye iletmek için uygulamaya geçin:</span>
                    <a
                      href={replyBridgeFeedback.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1.5 px-3 py-1 font-semibold text-white rounded-md ${
                        replyBridgeFeedback.channel === 'WhatsApp'
                          ? 'bg-emerald-600 hover:bg-emerald-700'
                          : 'bg-rose-600 hover:bg-rose-700'
                      }`}
                    >
                      <span>{replyBridgeFeedback.label}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={`Yanıtınızı yazın, kaydedip ${activeThread.channel}'a yönlendirelim...`}
                    className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  />
                  <button
                    type="submit"
                    disabled={sendingReply || !replyText.trim()}
                    className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white rounded-xl transition-colors disabled:opacity-50 shrink-0 ${
                      activeThread.channel === 'WhatsApp'
                        ? 'bg-emerald-600 hover:bg-emerald-700'
                        : 'bg-rose-600 hover:bg-rose-700'
                    }`}
                  >
                    <Send className="w-4 h-4" />
                    <span>{sendingReply ? 'Kaydediliyor...' : 'Yanıtı Kaydet'}</span>
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className="flex-1 p-8 flex flex-col items-center justify-center text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center">
                <Smartphone className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Telefonunuzdaki Açık Hesaplara Hızlı Geçiş
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                  Gelen kutusunda mesaj gözükmüyorsa müşterilerinize doğrudan telefonunuzda açık olan WhatsApp veya Instagram uygulaması üzerinden dönüş yapabilirsiniz.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <a
                  href={ownWhatsAppOpenUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp&apos;a Yönlendir</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <a
                  href={ownInstagramInboxUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors"
                >
                  <Instagram className="w-4 h-4" />
                  <span>Instagram&apos;a Yönlendir</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Quick Add Message / Notification Note Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-md w-full p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Yeni Mesaj / Bildirim Notu
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Telefonunuza gelen bir mesajı takip etmek ve tek tıkla geri dönmek için kaydedin.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2 text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={(e) => void handleCreateNote(e)} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2">
                {(['WhatsApp', 'Instagram'] as const).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setNewChannel(ch)}
                    className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors flex items-center justify-center gap-1.5 ${
                      newChannel === ch
                        ? ch === 'WhatsApp'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {ch === 'WhatsApp' ? (
                      <MessageCircle className="w-3.5 h-3.5" />
                    ) : (
                      <Instagram className="w-3.5 h-3.5" />
                    )}
                    <span>{ch}</span>
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Müşteri Adı
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Örn: Zeynep Yılmaz"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {newChannel === 'WhatsApp'
                    ? 'Telefon Numarası'
                    : 'Instagram Kullanıcı Adı'}
                </label>
                <input
                  type="text"
                  value={newContact}
                  onChange={(e) => setNewContact(e.target.value)}
                  placeholder={
                    newChannel === 'WhatsApp' ? '05XX XXX XX XX' : '@kullaniciadi'
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Gelen Mesaj / Not Özeti
                </label>
                <textarea
                  rows={3}
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  placeholder="Örn: Siyah elbise M beden stok soruldu."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  disabled={submittingNew}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg"
                >
                  {submittingNew ? 'Kaydediliyor...' : 'Kaydet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
