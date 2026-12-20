import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  Copy,
  ExternalLink,
  FileUp,
  Instagram,
  Link2,
  MessageCircle,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShoppingBag,
  X,
} from 'lucide-react';
import { hasPlanFeature, resolveEffectiveSubscription } from '../../shared/plans';
import { useAuth } from '../context/AuthContext';
import { useStore, WebhookConnectionInfo } from '../context/StoreContext';
import {
  ConversationStatus,
  ConversationThread,
  MessageChannel,
  MessageDirection,
  TenantChannelStatus,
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

interface ParsedChatLine {
  sender: string;
  text: string;
  direction: MessageDirection;
}

function buildSafeWhatsAppUrl(rawContact: string, text?: string): string | null {
  let digits = rawContact.replace(/\D/g, '');
  if (!digits || digits.length < 10) return null;
  if (digits.startsWith('0') && digits.length === 11) {
    digits = `90${digits.slice(1)}`;
  } else if (digits.length === 10 && digits.startsWith('5')) {
    digits = `90${digits}`;
  }
  const base = `https://wa.me/${digits}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

function buildSafeInstagramUrl(rawContact: string): string {
  const clean = rawContact.trim().replace(/^@/, '');
  if (clean && !clean.startsWith('ig_') && /^[a-zA-Z0-9._]{2,40}$/.test(clean)) {
    return `https://www.instagram.com/${clean}/`;
  }
  return 'https://www.instagram.com/direct/inbox/';
}

function parseWhatsAppOrChatTranscript(
  rawText: string,
  ownBusinessLabel: string
): ParsedChatLine[] {
  const lines = rawText.split(/\r?\n/);
  const parsed: ParsedChatLine[] = [];
  const ownNorm = ownBusinessLabel.trim().toLowerCase();

  // Matches:
  // 17.12.2026 14:22 - Ayşe: Merhaba
  // [17.12.2026, 14:22:05] Ayşe: Merhaba
  // 12/17/26, 2:22 PM - Ayşe: Merhaba
  const waLineRe =
    /^\[?\d{1,2}[./-]\d{1,2}[./-]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?\]?\s*(?:-\s*)?([^:]{1,60}):\s*(.+)$/;
  const simpleColonRe = /^([^:]{2,40}):\s+(.+)$/;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    // Skip WhatsApp system notice lines
    if (
      line.includes('uçtan uca şifrelidir') ||
      line.includes('end-to-end encrypted')
    ) {
      continue;
    }

    const waMatch = line.match(waLineRe);
    if (waMatch) {
      const sender = waMatch[1].trim();
      const text = waMatch[2].trim();
      const isOutgoing =
        ownNorm.length > 0 && sender.toLowerCase().includes(ownNorm);
      parsed.push({
        sender,
        text,
        direction: isOutgoing ? 'outgoing' : 'incoming',
      });
      continue;
    }

    const simpleMatch = line.match(simpleColonRe);
    if (simpleMatch && !line.startsWith('http')) {
      const sender = simpleMatch[1].trim();
      const text = simpleMatch[2].trim();
      const isOutgoing =
        (ownNorm.length > 0 && sender.toLowerCase().includes(ownNorm)) ||
        ['ben', 'biz', 'mağaza', 'butik', 'siz'].includes(sender.toLowerCase());
      parsed.push({
        sender,
        text,
        direction: isOutgoing ? 'outgoing' : 'incoming',
      });
      continue;
    }

    if (parsed.length > 0) {
      parsed[parsed.length - 1].text += `\n${line}`;
    } else {
      parsed.push({
        sender: 'Müşteri',
        text: line,
        direction: 'incoming',
      });
    }
  }

  return parsed;
}

export function MessagesView({
  externalOpenCreate,
  onConsumeExternalCreate,
  onCreateOrderFromMessage,
}: MessagesViewProps) {
  const {
    messages: threads,
    recordMessage,
    importMessagesBatch,
    replyToThread,
    markThreadRead,
    updateThreadStatus,
    fetchWebhookInfo,
    saveChannelConfig,
    syncInstagramMessages,
    reloadStore,
  } = useStore();

  const [channelFilter, setChannelFilter] = useState<'all' | MessageChannel>('all');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedThreadId, setSelectedThreadId] = useState('');

  // Reply composer
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [lastSentText, setLastSentText] = useState<string>('');
  const [copiedReply, setCopiedReply] = useState(false);

  // Import / New Message modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [importTab, setImportTab] = useState<'transcript' | 'single'>('transcript');
  const [newChannel, setNewChannel] = useState<MessageChannel>('WhatsApp');
  const [newDirection, setNewDirection] = useState<MessageDirection>('incoming');
  const [newSenderName, setNewSenderName] = useState('');
  const [newSenderContact, setNewSenderContact] = useState('');
  const [newText, setNewText] = useState('');
  const [ownSenderKeyword, setOwnSenderKeyword] = useState('Butik');
  const [transcriptText, setTranscriptText] = useState('');
  const [creatingMsg, setCreatingMsg] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  // Channel API & Webhook modal
  const { subscription } = useAuth();
  const effSub = resolveEffectiveSubscription(subscription);
  const canUseMessagesApi = hasPlanFeature(effSub.plan, 'messagesApi');
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [connectTab, setConnectTab] = useState<'api' | 'webhook'>('api');
  const [webhookInfo, setWebhookInfo] = useState<WebhookConnectionInfo | null>(null);
  const [channelStatus, setChannelStatus] = useState<TenantChannelStatus | null>(null);
  const [waPhoneIdInput, setWaPhoneIdInput] = useState('');
  const [waTokenInput, setWaTokenInput] = useState('');
  const [igAccountIdInput, setIgAccountIdInput] = useState('');
  const [igTokenInput, setIgTokenInput] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [syncingIg, setSyncingIg] = useState(false);
  const [connectFeedback, setConnectFeedback] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'url' | 'token' | null>(null);
  const [testingWebhook, setTestingWebhook] = useState(false);

  useEffect(() => {
    if (externalOpenCreate) {
      setCreateModalOpen(true);
      onConsumeExternalCreate();
    }
  }, [externalOpenCreate, onConsumeExternalCreate]);

  useEffect(() => {
    // Load channel status silently so reply box knows whether Meta API is active
    void (async () => {
      const info = await fetchWebhookInfo();
      if (info) {
        setWebhookInfo(info);
        if (info.channelStatus) {
          setChannelStatus(info.channelStatus);
          setWaPhoneIdInput(info.channelStatus.whatsappPhoneNumberId ?? '');
          setIgAccountIdInput(info.channelStatus.instagramAccountId ?? '');
        }
      }
    })();
  }, [fetchWebhookInfo]);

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

  const parsedPreview = useMemo(
    () => parseWhatsAppOrChatTranscript(transcriptText, ownSenderKeyword),
    [transcriptText, ownSenderKeyword]
  );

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
    setLastSentText('');
    if (thread.unreadCount > 0) {
      markThreadRead(thread.id);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyText.trim() || sendingReply) return;
    const textToSend = replyText.trim();
    setSendingReply(true);
    const ok = await replyToThread(activeThread.id, textToSend);
    setSendingReply(false);
    if (ok) {
      setLastSentText(textToSend);
      setReplyText('');
    }
  };

  const handleCopyLastReply = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReply(true);
      setTimeout(() => setCopiedReply(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleTranscriptFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setTranscriptText(reader.result);
        if (!newSenderName) {
          const base = file.name.replace(/\.txt$/i, '').replace(/WhatsApp Chat (with )?/i, '');
          if (base.trim()) setNewSenderName(base.trim().slice(0, 60));
        }
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleImportTranscript = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !newSenderName.trim() ||
      !newSenderContact.trim() ||
      parsedPreview.length === 0
    ) {
      return;
    }
    setCreatingMsg(true);
    const ok = await importMessagesBatch({
      channel: newChannel,
      senderName: newSenderName.trim(),
      senderContact: newSenderContact.trim(),
      items: parsedPreview.map((p) => ({
        direction: p.direction,
        text: p.text,
      })),
    });
    setCreatingMsg(false);
    if (ok) {
      setCreateModalOpen(false);
      setTranscriptText('');
      setNewSenderName('');
      setNewSenderContact('');
      setImportFeedback(`${parsedPreview.length} mesaj sohbet kutusuna aktarıldı.`);
      setTimeout(() => setImportFeedback(null), 4000);
    }
  };

  const handleCreateSingleMessage = async (e: React.FormEvent) => {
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

  const handleOpenConnectModal = async () => {
    setConnectModalOpen(true);
    setConnectFeedback(null);
    const info = await fetchWebhookInfo();
    if (info) {
      setWebhookInfo(info);
      if (info.channelStatus) {
        setChannelStatus(info.channelStatus);
        setWaPhoneIdInput(info.channelStatus.whatsappPhoneNumberId ?? '');
        setIgAccountIdInput(info.channelStatus.instagramAccountId ?? '');
      }
    }
  };

  const handleSaveChannelApis = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConnectFeedback(null);
    const nextStatus = await saveChannelConfig({
      whatsappPhoneNumberId: waPhoneIdInput.trim() || undefined,
      whatsappAccessToken: waTokenInput.trim() || undefined,
      instagramAccountId: igAccountIdInput.trim() || undefined,
      instagramAccessToken: igTokenInput.trim() || undefined,
    });
    setSavingConfig(false);
    if (nextStatus) {
      setChannelStatus(nextStatus);
      setWaTokenInput('');
      setIgTokenInput('');
      setConnectFeedback(
        'Kanal API ayarları sunucuya güvenle kaydedildi. Artık yanıtlarınız bağlı kanallara doğrudan iletilebilir.'
      );
    } else {
      setConnectFeedback('API ayarları kaydedilemedi.');
    }
  };

  const handleSyncInstagram = async () => {
    if (syncingIg) return;
    setSyncingIg(true);
    setConnectFeedback(null);
    const res = await syncInstagramMessages();
    setSyncingIg(false);
    if (res.ok) {
      setImportFeedback(
        `Instagram DM senkronizasyonu tamamlandı (${res.syncedThreads ?? 0} konuşma güncellendi).`
      );
      setTimeout(() => setImportFeedback(null), 5000);
      setConnectFeedback(
        `Instagram'dan ${res.syncedThreads ?? 0} konuşma gelen kutusuna çekildi.`
      );
    } else {
      setConnectFeedback(res.error || 'Instagram mesajları çekilemedi.');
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
    setConnectFeedback(null);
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
        setConnectFeedback('Test mesajı canlı webhook üzerinden gelen kutusuna iletildi.');
      } else {
        setConnectFeedback('Webhook testi başarısız oldu.');
      }
    } catch {
      setConnectFeedback('Webhook isteği gönderilemedi.');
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
      notes: lastIncoming
        ? `${thread.channel} mesajından: ${lastIncoming.slice(0, 120)}`
        : undefined,
    };
  };

  const activeWhatsAppUrl = activeThread
    ? buildSafeWhatsAppUrl(
        activeThread.senderContact,
        replyText.trim() || lastSentText || undefined
      )
    : null;
  const activeInstagramUrl = activeThread
    ? buildSafeInstagramUrl(activeThread.senderContact)
    : null;

  const isActiveChannelApiConnected =
    activeThread?.channel === 'WhatsApp'
      ? Boolean(channelStatus?.whatsappConfigured)
      : activeThread?.channel === 'Instagram'
        ? Boolean(channelStatus?.instagramConfigured)
        : false;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            WhatsApp &amp; Instagram Mesajları
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Sohbet geçmişi aktararak, Instagram API senkronizasyonuyla veya webhook üzerinden mesajları buraya alıp müşteriyle doğrudan görüşün.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {channelStatus?.instagramConfigured && (
            <button
              type="button"
              onClick={() => void handleSyncInstagram()}
              disabled={syncingIg}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${syncingIg ? 'animate-spin' : ''}`} />
              <span>{syncingIg ? 'Çekiliyor...' : 'Instagram DM Çek'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleOpenConnectModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors"
          >
            <Link2 className="w-4 h-4 text-teal-700" />
            <span>Kanal Bağlantısı &amp; API</span>
          </button>
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Sohbet Aktar / Ekle</span>
          </button>
        </div>
      </div>

      {!canUseMessagesApi && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs sm:text-sm text-amber-900">
          <strong>{effSub.planName} Paket:</strong> Müşteri mesajlarını tek kutuda yönetebilir ve tek tıkla WhatsApp/Instagram üzerinden yanıtlayabilirsiniz. Toplu sohbet aktarımı (.txt), otomatik Instagram DM çekme ve Meta Cloud API entegrasyonu <strong>Premium</strong> pakette açıktır.
        </div>
      )}

      {importFeedback && (
        <div className="flex items-center justify-between gap-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-sm">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{importFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportFeedback(null)}
            className="text-emerald-700 hover:text-emerald-900"
            aria-label="Bildirimi kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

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
                WhatsApp sohbet dışa aktarma dosyasını (.txt) yükleyerek, konuşma metni yapıştırarak veya Kanal API bağlayarak mesajları buraya alabilirsiniz.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleOpenConnectModal()}
                  className="px-3 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-lg"
                >
                  API / Webhook Bağla
                </button>
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(true)}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg"
                >
                  Sohbet Aktar / Ekle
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
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[540px]">
          {activeThread ? (
            <>
              {/* Thread Header */}
              <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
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
                    {isActiveChannelApiConnected && (
                      <span className="text-[11px] font-medium text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded">
                        Canlı API Bağlı
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 font-mono mt-0.5">
                    {activeThread.senderContact}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeThread.channel === 'WhatsApp' && activeWhatsAppUrl && (
                    <a
                      href={activeWhatsAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                    >
                      <span>WhatsApp&apos;ta Aç</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {activeThread.channel === 'Instagram' && activeInstagramUrl && (
                    <a
                      href={activeInstagramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors"
                    >
                      <span>Instagram&apos;da Aç</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}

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
                      <div className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-400">
                        <span>{formatDateTime(msg.createdAt)}</span>
                        {isOutgoing && (
                          <>
                            <CheckCheck className="w-3.5 h-3.5 text-teal-600" />
                            {msg.deliveryStatus === 'sent_api' && (
                              <span className="text-emerald-700 font-medium">
                                API ile İletildi
                              </span>
                            )}
                            {msg.deliveryStatus === 'failed' && (
                              <span className="text-red-600 font-medium">
                                {msg.deliveryError || 'API Hatası'}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Instant Channel Bridge Helper when Meta API isn't configured */}
              {!isActiveChannelApiConnected && (
                <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    {lastSentText
                      ? 'Yanıt kaydedildi. Müşteriye doğrudan iletmek için:'
                      : 'Doğrudan API bağlı değil; yanıtınızı kaydedip tek tıkla müşteriye gönderebilirsiniz.'}
                  </span>
                  <div className="flex items-center gap-2">
                    {lastSentText && (
                      <button
                        type="button"
                        onClick={() => void handleCopyLastReply(lastSentText)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-200 rounded hover:bg-slate-100 text-slate-700"
                      >
                        {copiedReply ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedReply ? 'Kopyalandı' : 'Metni Kopyala'}</span>
                      </button>
                    )}
                    {activeThread.channel === 'WhatsApp' && activeWhatsAppUrl && (
                      <a
                        href={activeWhatsAppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-medium"
                      >
                        <span>WhatsApp&apos;tan Gönder</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {activeThread.channel === 'Instagram' && activeInstagramUrl && (
                      <a
                        href={activeInstagramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded font-medium"
                      >
                        <span>Instagram DM&apos;e Git</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* Reply Composer */}
              <form
                onSubmit={handleSendReply}
                className="p-3.5 sm:p-4 border-t border-slate-200 bg-white rounded-b-xl flex items-center gap-2"
              >
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={
                    isActiveChannelApiConnected
                      ? `${activeThread.senderName} kişisine ${activeThread.channel} üzerinden yanıt gönderin...`
                      : `${activeThread.senderName} için yanıt yazın...`
                  }
                  className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
                <button
                  type="submit"
                  disabled={!replyText.trim() || sendingReply}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>{sendingReply ? 'İletiliyor...' : 'Gönder'}</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-sm text-slate-500">
              Mesaj geçmişini görüntülemek ve müşteriyle görüşmek için sol taraftan bir konuşma seçin.
            </div>
          )}
        </section>
      </div>

      {/* Import / New Message Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full p-5 sm:p-6 space-y-4 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">
                WhatsApp / Instagram Sohbeti Aktar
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

            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setImportTab('transcript')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  importTab === 'transcript'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sohbet Dosyası / Metin Aktar
              </button>
              <button
                type="button"
                onClick={() => setImportTab('single')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  importTab === 'single'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tek Mesaj Kaydet
              </button>
            </div>

            {importTab === 'transcript' ? (
              <form onSubmit={handleImportTranscript} className="space-y-3.5">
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
                      Kendi İşletme Adınız (Ayrım İçin)
                    </label>
                    <input
                      type="text"
                      value={ownSenderKeyword}
                      onChange={(e) => setOwnSenderKeyword(e.target.value)}
                      placeholder="Örn: Mila Butik"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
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
                      {newChannel === 'WhatsApp' ? 'Telefon *' : 'Instagram @ *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={newSenderContact}
                      onChange={(e) => setNewSenderContact(e.target.value)}
                      placeholder={
                        newChannel === 'WhatsApp' ? '05XX XXX XX XX' : '@kullanici'
                      }
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700">
                      WhatsApp Dışa Aktarma (.txt) veya Sohbet Metni *
                    </label>
                    <label className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded cursor-pointer hover:bg-teal-100">
                      <FileUp className="w-3.5 h-3.5" />
                      <span>.txt Dosya Seç</span>
                      <input
                        type="file"
                        accept=".txt,text/plain"
                        onChange={handleTranscriptFile}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <textarea
                    rows={5}
                    required
                    value={transcriptText}
                    onChange={(e) => setTranscriptText(e.target.value)}
                    placeholder={`Örn:\n17.12.2026 14:22 - Selin: Saten elbise M beden var mı?\n17.12.2026 14:24 - Mila Butik: Evet stoklarımızda mevcut.`}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg resize-y"
                  />
                  {parsedPreview.length > 0 && (
                    <div className="text-[11px] text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
                      {parsedPreview.length} mesaj algılandı (
                      {parsedPreview.filter((p) => p.direction === 'incoming').length} gelen,{' '}
                      {parsedPreview.filter((p) => p.direction === 'outgoing').length} giden).
                    </div>
                  )}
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
                    disabled={creatingMsg || parsedPreview.length === 0}
                    className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg"
                  >
                    {creatingMsg
                      ? 'Aktarılıyor...'
                      : `${parsedPreview.length} Mesajı Aktar`}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleCreateSingleMessage} className="space-y-3.5">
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
                      onChange={(e) =>
                        setNewDirection(e.target.value as MessageDirection)
                      }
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
                    {newChannel === 'WhatsApp'
                      ? 'Telefon Numarası *'
                      : 'Instagram Kullanıcı Adı *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={newSenderContact}
                    onChange={(e) => setNewSenderContact(e.target.value)}
                    placeholder={
                      newChannel === 'WhatsApp' ? '05XX XXX XX XX' : '@kullanici'
                    }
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
            )}
          </div>
        </div>
      )}

      {/* Channel API & Webhook Integration Modal */}
      {connectModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full p-5 sm:p-6 space-y-4 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  WhatsApp &amp; Instagram Kanal Bağlantısı
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  İsterseniz doğrudan API anahtarlarınızı girerek iki yönlü yazışın, isterseniz Webhook URL ile anlık mesaj çekin.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConnectModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setConnectTab('api')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  connectTab === 'api'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                İki Yönlü API &amp; IG Senkron
              </button>
              <button
                type="button"
                onClick={() => setConnectTab('webhook')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  connectTab === 'webhook'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Otomatik Webhook
              </button>
            </div>

            {connectTab === 'api' ? (
              <form onSubmit={handleSaveChannelApis} className="space-y-4 text-xs">
                <div className="border border-slate-200 rounded-lg p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      WhatsApp Business Cloud API
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                        channelStatus?.whatsappConfigured
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {channelStatus?.whatsappConfigured ? 'Bağlı' : 'Bağlı Değil'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={waPhoneIdInput}
                      onChange={(e) => setWaPhoneIdInput(e.target.value)}
                      placeholder="Phone Number ID"
                      className="px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                    />
                    <input
                      type="password"
                      value={waTokenInput}
                      onChange={(e) => setWaTokenInput(e.target.value)}
                      placeholder={
                        channelStatus?.whatsappConfigured
                          ? 'Yeni Token (Değiştirmek için girin)'
                          : 'WhatsApp Access Token'
                      }
                      className="px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      Instagram DM Graph API
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                        channelStatus?.instagramConfigured
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {channelStatus?.instagramConfigured ? 'Bağlı' : 'Bağlı Değil'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={igAccountIdInput}
                      onChange={(e) => setIgAccountIdInput(e.target.value)}
                      placeholder="IG / Page Hesap ID"
                      className="px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                    />
                    <input
                      type="password"
                      value={igTokenInput}
                      onChange={(e) => setIgTokenInput(e.target.value)}
                      placeholder={
                        channelStatus?.instagramConfigured
                          ? 'Yeni Token (Değiştirmek için girin)'
                          : 'Instagram Access Token'
                      }
                      className="px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                    />
                  </div>
                  {channelStatus?.instagramConfigured && (
                    <button
                      type="button"
                      onClick={() => void handleSyncInstagram()}
                      disabled={syncingIg}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${syncingIg ? 'animate-spin' : ''}`}
                      />
                      <span>
                        {syncingIg
                          ? 'Instagram DM Çekiliyor...'
                          : 'Instagram Mesajlarını Şimdi Çek'}
                      </span>
                    </button>
                  )}
                </div>

                {connectFeedback && (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-800">
                    {connectFeedback}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setConnectModalOpen(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
                  >
                    Kapat
                  </button>
                  <button
                    type="submit"
                    disabled={savingConfig}
                    className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg"
                  >
                    {savingConfig ? 'Kaydediliyor...' : 'API Bilgilerini Kaydet'}
                  </button>
                </div>
              </form>
            ) : webhookInfo ? (
              <div className="space-y-3 text-xs">
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
                  <div className="font-medium text-slate-600">
                    Webhook Geri Çağrı URL (Callback URL)
                  </div>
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

                {connectFeedback && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">
                    {connectFeedback}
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
                    onClick={() => setConnectModalOpen(false)}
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
