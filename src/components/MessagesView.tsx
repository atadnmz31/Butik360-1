import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  Copy,
  Instagram,
  Link2,
  MessageCircle,
  MessageSquare,
  Plus,
  Search,
  Send,
  ShoppingBag,
  X,
} from 'lucide-react';
import { useStore, WebhookConnectionInfo } from '../context/StoreContext';
import {
  ConversationStatus,
  ConversationThread,
  MessageChannel,
  MessageDirection,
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

export function MessagesView({
  externalOpenCreate,
  onConsumeExternalCreate,
  onCreateOrderFromMessage,
}: MessagesViewProps) {
  const {
    messages: threads,
    recordMessage,
    replyToThread,
    markThreadRead,
    updateThreadStatus,
    fetchWebhookInfo,
    reloadStore,
  } = useStore();

  const [channelFilter, setChannelFilter] = useState<'all' | MessageChannel>('all');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedThreadId, setSelectedThreadId] = useState('');

  // Reply composer
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  // New incoming message modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newChannel, setNewChannel] = useState<MessageChannel>('WhatsApp');
  const [newDirection, setNewDirection] = useState<MessageDirection>('incoming');
  const [newSenderName, setNewSenderName] = useState('');
  const [newSenderContact, setNewSenderContact] = useState('');
  const [newText, setNewText] = useState('');
  const [creatingMsg, setCreatingMsg] = useState(false);

  // Webhook connection modal
  const [webhookModalOpen, setWebhookModalOpen] = useState(false);
  const [webhookInfo, setWebhookInfo] = useState<WebhookConnectionInfo | null>(null);
  const [copiedKey, setCopiedKey] = useState<'url' | 'token' | null>(null);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [webhookTestMsg, setWebhookTestMsg] = useState<string | null>(null);

  useEffect(() => {
    if (externalOpenCreate) {
      setCreateModalOpen(true);
      onConsumeExternalCreate();
    }
  }, [externalOpenCreate, onConsumeExternalCreate]);

  const sortedThreads = useMemo(
    () =>
      [...threads].sort(
        (a, b) =>
          new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
      ),
    [threads]
  );

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedThreads.filter((t) => {
      if (channelFilter !== 'all' && t.channel !== channelFilter) return false;
      if (onlyUnread && t.unreadCount === 0) return false;
      if (!q) return true;
      const inMessages = t.messages.some((m) => m.text.toLowerCase().includes(q));
      return (
        t.senderName.toLowerCase().includes(q) ||
        t.senderContact.toLowerCase().includes(q) ||
        inMessages
      );
    });
  }, [sortedThreads, channelFilter, onlyUnread, search]);

  const activeThread =
    sortedThreads.find((t) => t.id === selectedThreadId) ?? filteredThreads[0] ?? null;

  const stats = useMemo(() => {
    let whatsappUnread = 0;
    let instagramUnread = 0;
    for (const t of threads) {
      if (t.channel === 'WhatsApp') whatsappUnread += t.unreadCount;
      else instagramUnread += t.unreadCount;
    }
    return {
      totalThreads: threads.length,
      whatsappUnread,
      instagramUnread,
    };
  }, [threads]);

  const handleSelectThread = (thread: ConversationThread) => {
    setSelectedThreadId(thread.id);
    if (thread.unreadCount > 0) {
      markThreadRead(thread.id);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyText.trim() || sendingReply) return;
    setSendingReply(true);
    const ok = await replyToThread(activeThread.id, replyText.trim());
    setSendingReply(false);
    if (ok) {
      setReplyText('');
    }
  };

  const handleCreateMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSenderName.trim() || !newSenderContact.trim() || !newText.trim()) return;
    setCreatingMsg(true);
    const ok = await recordMessage({
      channel: newChannel,
      senderName: newSenderName.trim(),
      senderContact: newSenderContact.trim(),
      text: newText.trim(),
      direction: newDirection,
    });
    setCreatingMsg(false);
    if (ok) {
      setCreateModalOpen(false);
      setNewSenderName('');
      setNewSenderContact('');
      setNewText('');
    }
  };

  const handleOpenWebhookModal = async () => {
    setWebhookModalOpen(true);
    setWebhookTestMsg(null);
    if (!webhookInfo) {
      const info = await fetchWebhookInfo();
      if (info) setWebhookInfo(info);
    }
  };

  const handleCopy = async (text: string, key: 'url' | 'token') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleTestLiveWebhook = async () => {
    if (!webhookInfo || testingWebhook) return;
    setTestingWebhook(true);
    setWebhookTestMsg(null);
    try {
      const res = await fetch(webhookInfo.webhookPath, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Token': webhookInfo.webhookToken,
        },
        body: JSON.stringify({
          channel: 'WhatsApp',
          senderName: 'Test Müşteri',
          senderContact: '0555 000 36 00',
          text: 'Merhaba, son eklediğiniz keten takımın S bedeni stokta mevcut mu?',
        }),
      });
      if (res.ok) {
        await reloadStore();
        setWebhookTestMsg('Test mesajı canlı webhook üzerinden gelen kutusuna iletildi.');
      } else {
        setWebhookTestMsg('Webhook testi başarısız oldu.');
      }
    } catch {
      setWebhookTestMsg('Webhook isteği gönderilemedi.');
    } finally {
      setTestingWebhook(false);
    }
  };

  const buildOrderPrefillFromThread = (thread: ConversationThread): OrderPrefill => {
    const isWhatsApp = thread.channel === 'WhatsApp';
    const lastIncoming =
      [...thread.messages].reverse().find((m) => m.direction === 'incoming')?.text ?? '';
    return {
      customerName: thread.senderName,
      customerPhone: isWhatsApp ? thread.senderContact : '',
      instagramHandle: !isWhatsApp ? thread.senderContact : '',
      channel: thread.channel,
      notes: lastIncoming ? `${thread.channel} mesajından: ${lastIncoming.slice(0, 120)}` : undefined,
    };
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            WhatsApp &amp; Instagram Mesajları
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Müşterilerden WhatsApp ve Instagram DM üzerinden gelen mesajları tek gelen kutusunda görün ve doğrudan siparişe çevirin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => void handleOpenWebhookModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors"
          >
            <Link2 className="w-4 h-4 text-teal-700" />
            <span>WhatsApp / IG Bağlantısı</span>
          </button>
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Mesaj Ekle</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Toplam Konuşma</div>
          <div className="mt-1 font-display text-2xl font-bold font-mono tabular-nums text-slate-900">
            {stats.totalThreads}
          </div>
        </div>
        <div className="p-4 sm:p-5 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">Okunmamış WhatsApp</div>
            <div className="mt-1 font-display text-2xl font-bold font-mono tabular-nums text-emerald-700">
              {stats.whatsappUnread}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
            <MessageCircle className="w-4 h-4" />
          </div>
        </div>
        <div className="p-4 sm:p-5 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">Okunmamış Instagram DM</div>
            <div className="mt-1 font-display text-2xl font-bold font-mono tabular-nums text-rose-700">
              {stats.instagramUnread}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-700">
            <Instagram className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-white border border-slate-200 rounded-lg p-1 gap-1">
            {(
              [
                { id: 'all', label: 'Tümü' },
                { id: 'WhatsApp', label: 'WhatsApp' },
                { id: 'Instagram', label: 'Instagram' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setChannelFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  channelFilter === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOnlyUnread((v) => !v)}
            className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
              onlyUnread
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Sadece Okunmamışlar
          </button>
        </div>

        <div className="relative w-full md:max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Müşteri, numara veya mesaj ara..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
          />
        </div>
      </div>

      {/* Inbox Two-Pane Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Conversation List */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between text-xs font-medium text-slate-600">
            <span>Konuşmalar ({filteredThreads.length})</span>
            <span>En Yeni Üstte</span>
          </div>

          {filteredThreads.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div className="text-sm font-medium text-slate-900">
                {threads.length === 0
                  ? 'Henüz WhatsApp veya Instagram mesajı yok'
                  : 'Filtreye uygun konuşma bulunamadı'}
              </div>
              <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                WhatsApp veya Instagram webhook bağlantınızı kurabilir ya da gelen müşteri mesajını manuel olarak buraya ekleyebilirsiniz.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleOpenWebhookModal()}
                  className="px-3 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-lg"
                >
                  Webhook Bağlantısı
                </button>
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(true)}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg"
                >
                  Yeni Mesaj Ekle
                </button>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
              {filteredThreads.map((t) => {
                const isSelected = activeThread?.id === t.id;
                const lastMsg = t.messages[t.messages.length - 1];
                const isWA = t.channel === 'WhatsApp';

                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectThread(t)}
                      className={`w-full text-left p-4 transition-colors space-y-1.5 ${
                        isSelected ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border shrink-0 ${
                              isWA
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            {isWA ? (
                              <MessageCircle className="w-3 h-3" />
                            ) : (
                              <Instagram className="w-3 h-3" />
                            )}
                            <span>{t.channel}</span>
                          </span>
                          <span className="font-semibold text-sm text-slate-900 truncate">
                            {t.senderName}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {t.unreadCount > 0 && (
                            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[11px] font-mono font-bold text-white bg-teal-700 rounded-full">
                              {t.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-mono truncate">{t.senderContact}</span>
                        <span className="text-[11px] shrink-0">
                          {formatDateTime(t.lastMessageAt)}
                        </span>
                      </div>

                      {lastMsg && (
                        <p
                          className={`text-xs line-clamp-2 ${
                            t.unreadCount > 0
                              ? 'font-medium text-slate-900'
                              : 'text-slate-600'
                          }`}
                        >
                          {lastMsg.direction === 'outgoing' ? 'Siz: ' : ''}
                          {lastMsg.text}
                        </p>
                      )}

                      <div className="flex items-center justify-between pt-0.5">
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded border ${
                            t.status === 'Siparişe Dönüştü'
                              ? 'bg-teal-50 text-teal-700 border-teal-200'
                              : t.status === 'Arşivlendi'
                                ? 'bg-slate-100 text-slate-600 border-slate-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {t.status}
                          {t.linkedOrderNo ? ` · ${t.linkedOrderNo}` : ''}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Active Conversation Pane */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[500px]">
          {activeThread ? (
            <>
              {/* Thread Header */}
              <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-base sm:text-lg font-bold text-slate-900">
                      {activeThread.senderName}
                    </h3>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border ${
                        activeThread.channel === 'WhatsApp'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {activeThread.channel}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 font-mono mt-0.5">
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
                    className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    aria-label="Konuşma durumu"
                  >
                    {THREAD_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      onCreateOrderFromMessage(
                        buildOrderPrefillFromThread(activeThread),
                        activeThread
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>Siparişe Dönüştür</span>
                  </button>
                </div>
              </div>

              {/* Message Timeline */}
              <div className="flex-1 p-4 sm:p-5 space-y-3 overflow-y-auto max-h-[420px] bg-slate-50/50">
                {activeThread.messages.map((msg) => {
                  const isOutgoing = msg.direction === 'outgoing';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        isOutgoing ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`max-w-[85%] sm:max-w-[75%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                          isOutgoing
                            ? 'bg-slate-900 text-white'
                            : 'bg-white border border-slate-200 text-slate-800'
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                      </div>
                      <div className="flex items-center gap-1 mt-1 text-[11px] text-slate-400">
                        <span>{formatDateTime(msg.createdAt)}</span>
                        {isOutgoing && <CheckCheck className="w-3.5 h-3.5 text-teal-600" />}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Reply Composer */}
              <form
                onSubmit={handleSendReply}
                className="p-3.5 sm:p-4 border-t border-slate-200 bg-white rounded-b-xl flex items-center gap-2"
              >
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`${activeThread.senderName} için yanıt veya görüşme notu yazın...`}
                  className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
                <button
                  type="submit"
                  disabled={!replyText.trim() || sendingReply}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">Gönder</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-sm text-slate-500">
              Mesaj geçmişini görüntülemek ve yanıtlamak için sol taraftan bir konuşma seçin.
            </div>
          )}
        </section>
      </div>

      {/* New Message Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">
                Yeni WhatsApp / Instagram Mesajı Ekle
              </h3>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateMessage} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kanal *
                  </label>
                  <select
                    value={newChannel}
                    onChange={(e) => setNewChannel(e.target.value as MessageChannel)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="WhatsApp">WhatsApp</option>
                    <option value="Instagram">Instagram</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Yön
                  </label>
                  <select
                    value={newDirection}
                    onChange={(e) => setNewDirection(e.target.value as MessageDirection)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="incoming">Gelen Mesaj</option>
                    <option value="outgoing">Giden Mesaj</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Müşteri Adı *
                </label>
                <input
                  type="text"
                  required
                  value={newSenderName}
                  onChange={(e) => setNewSenderName(e.target.value)}
                  placeholder="Örn: Selin Kaya"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {newChannel === 'WhatsApp' ? 'Telefon Numarası *' : 'Instagram Kullanıcı Adı *'}
                </label>
                <input
                  type="text"
                  required
                  value={newSenderContact}
                  onChange={(e) => setNewSenderContact(e.target.value)}
                  placeholder={newChannel === 'WhatsApp' ? '05XX XXX XX XX' : '@kullanici'}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mesaj İçeriği *
                </label>
                <textarea
                  rows={3}
                  required
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  placeholder="Müşterinin ürün, beden veya sipariş mesajı..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 border border-slate-200 rounded-lg"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  disabled={creatingMsg}
                  className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg"
                >
                  {creatingMsg ? 'Kaydediliyor...' : 'Gelen Kutusuna Kaydet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Webhook & Channel Integration Modal */}
      {webhookModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  WhatsApp &amp; Instagram Canlı Webhook Bağlantısı
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Meta WhatsApp Business Cloud API veya Instagram DM webhook ayarlarınıza aşağıdaki bilgileri girin.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWebhookModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {webhookInfo ? (
              <div className="space-y-3 text-xs">
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
                  <div className="font-medium text-slate-600">Webhook Geri Çağrı URL (Callback URL)</div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 font-mono text-[11px] bg-white border border-slate-200 px-2.5 py-1.5 rounded break-all text-slate-800">
                      {typeof window !== 'undefined'
                        ? `${window.location.origin}${webhookInfo.webhookPath}`
                        : webhookInfo.webhookPath}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          `${window.location.origin}${webhookInfo.webhookPath}`,
                          'url'
                        )
                      }
                      className="px-2.5 py-1.5 bg-white border border-slate-200 rounded hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedKey === 'url' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedKey === 'url' ? 'Kopyalandı' : 'Kopyala'}</span>
                    </button>
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
                  <div className="font-medium text-slate-600">
                    Doğrulama Anahtarı (X-Webhook-Token / Verify Token)
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 font-mono text-[11px] bg-white border border-slate-200 px-2.5 py-1.5 rounded break-all text-slate-800">
                      {webhookInfo.webhookToken}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopy(webhookInfo.webhookToken, 'token')}
                      className="px-2.5 py-1.5 bg-white border border-slate-200 rounded hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedKey === 'token' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedKey === 'token' ? 'Kopyalandı' : 'Kopyala'}</span>
                    </button>
                  </div>
                </div>

                {webhookTestMsg && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">
                    {webhookTestMsg}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => void handleTestLiveWebhook()}
                    disabled={testingWebhook}
                    className="px-3.5 py-2 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg"
                  >
                    {testingWebhook ? 'Gönderiliyor...' : 'Canlı Test Mesajı Gönder'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setWebhookModalOpen(false)}
                    className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
                  >
                    Kapat
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-slate-500">
                Bağlantı bilgileri yükleniyor...
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
