import React, { useState, useRef, useEffect } from 'react';
import {
  Phone,
  Video,
  Send,
  Paperclip,
  Smile,
  BarChart2,
  Reply,
  Edit2,
  Trash2,
  Flag,
  X,
  Star,
  UserCog,
  Sparkles,
  Image as ImageIcon,
  FileText,
  Users,
  Check,
  CheckCheck,
  Bot,
} from 'lucide-react';
import { apiFetch, uploadFile } from '../../utils/api.ts';
import type { ChatMessage, Community, CommunityMember, UserAccount } from '../../types/index.ts';

interface ChatAreaProps {
  scopeType: 'channel' | 'dm' | 'group';
  scopeId: string;
  title: string;
  subtitle?: string;
  community: Community | null;
  groupInfo?: any;
  members: CommunityMember[];
  messages: ChatMessage[];
  typingUsers: string[];
  currentUser: UserAccount;
  onStartCall: (callType: 'voice' | 'video') => void;
  onSendMessage: (payload: {
    content: string;
    gifUrl?: string;
    replyToId?: string | null;
    attachments?: any[];
    poll?: { question: string; options: string[]; allowMultiple: boolean; isAnonymous: boolean } | null;
  }) => Promise<void>;
  onTyping: (isTyping: boolean) => void;
  onOpenUserCard: (userId: string) => void;
  onLoadOlder: () => void;
  onRefreshMessages: () => void;
  onRefreshCommunities: () => void;
}

const STICKER_STYLES: Record<string, { label: string; bg: string; symbol: string }> = {
  aurora_wave: { label: 'Aurora Wave', bg: 'from-emerald-900/70 via-teal-900/50 to-indigo-900/70', symbol: '🌌' },
  midnight_rain: { label: 'Midnight Rain', bg: 'from-slate-900 via-sky-900/60 to-indigo-950', symbol: '🌧️' },
  thunder_pulse: { label: 'Thunderstorm', bg: 'from-indigo-950 via-violet-900/60 to-slate-900', symbol: '⚡' },
  snow_drift: { label: 'Cryo Snow', bg: 'from-slate-800 via-sky-900/40 to-slate-900', symbol: '❄️' },
  starlight: { label: 'Starlight Greet', bg: 'from-violet-950 via-indigo-900/60 to-emerald-950', symbol: '✨' },
  coffee_night: { label: 'Late Night Brew', bg: 'from-amber-950/70 via-stone-900 to-slate-950', symbol: '☕' },
};

export const ChatArea: React.FC<ChatAreaProps> = ({
  scopeType,
  scopeId,
  title,
  subtitle,
  community,
  groupInfo,
  members,
  messages,
  typingUsers,
  currentUser,
  onStartCall,
  onSendMessage,
  onTyping,
  onOpenUserCard,
  onLoadOlder,
  onRefreshMessages,
  onRefreshCommunities,
}) => {
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [attachments, setAttachments] = useState<any[]>([]);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  // Pickers
  const [gifOpen, setGifOpen] = useState(false);
  const [gifTab, setGifTab] = useState<'search' | 'favorites'>('search');
  const [gifQuery, setGifQuery] = useState('');
  const [gifResults, setGifResults] = useState<any[]>([]);
  const [gifNote, setGifNote] = useState<string | null>(null);
  const [favoriteGifs, setFavoriteGifs] = useState<any[]>([]);

  const [emojiOpen, setEmojiOpen] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollMultiple, setPollMultiple] = useState(false);
  const [pollAnon, setPollAnon] = useState(false);

  // Community-specific identity modal
  const [identityOpen, setIdentityOpen] = useState(false);
  const [commNickname, setCommNickname] = useState('');
  const [commAvatarUrl, setCommAvatarUrl] = useState('');

  // Group members modal
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [newMemberId, setNewMemberId] = useState('');

  // Optional NexusAI Community Assistant
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiReply, setAiReply] = useState<string | null>(null);

  // @Mention autocomplete
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, scopeId]);

  useEffect(() => {
    if (community) {
      setCommNickname(community.my_nickname || '');
      setCommAvatarUrl(community.my_avatar_url || '');
    }
  }, [community?.id]);

  // Search GIFs when picker opens
  useEffect(() => {
    if (!gifOpen) return;
    const t = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/gifs/search?q=${encodeURIComponent(gifQuery)}`);
        setGifResults(res.gifs || []);
        setGifNote(res.note || null);
        const favs = await apiFetch('/api/gifs/favorites');
        setFavoriteGifs(favs.favorites || []);
      } catch {
        setGifResults([]);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [gifOpen, gifQuery]);

  const handleDraftChange = (val: string) => {
    setDraft(val);
    onTyping(true);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => onTyping(false), 1800);

    const match = val.match(/@([a-zA-Z0-9_.-]*)$/);
    if (match) setMentionQuery(match[1].toLowerCase());
    else setMentionQuery(null);
  };

  const mentionCandidates =
    mentionQuery !== null
      ? members
          .filter(
            (m) =>
              m.username.toLowerCase().includes(mentionQuery) ||
              m.displayName.toLowerCase().includes(mentionQuery)
          )
          .slice(0, 6)
      : [];

  const insertMention = (username: string) => {
    setDraft((prev) => prev.replace(/@([a-zA-Z0-9_.-]*)$/, `@${username} `));
    setMentionQuery(null);
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setSendError(null);
    for (const f of files.slice(0, 4)) {
      try {
        const uploaded = await uploadFile(f);
        setAttachments((prev) => [...prev, uploaded]);
      } catch (err: any) {
        setSendError(err.message);
      }
    }
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() && attachments.length === 0) return;
    setSendError(null);
    setSending(true);
    try {
      await onSendMessage({
        content: draft.trim(),
        replyToId: replyTo?.id || null,
        attachments,
      });
      setDraft('');
      setReplyTo(null);
      setAttachments([]);
      onTyping(false);
    } catch (err: any) {
      setSendError(err.message || 'Unable to send message. Check your connection and try again.');
    } finally {
      setSending(false);
    }
  };

  const handleSendGif = async (url: string) => {
    setGifOpen(false);
    try {
      await onSendMessage({ content: '', gifUrl: url, replyToId: replyTo?.id || null });
      setReplyTo(null);
    } catch (err: any) {
      setSendError(err.message);
    }
  };

  const handleToggleFavGif = async (gif: any) => {
    const existing = favoriteGifs.find((f) => f.gif_url === gif.url);
    if (existing) {
      await apiFetch(`/api/gifs/favorites/${existing.id}`, { method: 'DELETE' });
    } else {
      await apiFetch('/api/gifs/favorites', {
        method: 'POST',
        body: JSON.stringify({ url: gif.url, title: gif.title, preview: gif.preview }),
      });
    }
    const favs = await apiFetch('/api/gifs/favorites');
    setFavoriteGifs(favs.favorites || []);
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || cleanOpts.length < 2) return;
    setPollOpen(false);
    try {
      await onSendMessage({
        content: '',
        poll: { question: pollQuestion.trim(), options: cleanOpts, allowMultiple: pollMultiple, isAnonymous: pollAnon },
      });
      setPollQuestion('');
      setPollOptions(['', '']);
    } catch (err: any) {
      setSendError(err.message);
    }
  };

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!community) return;
    await apiFetch(`/api/communities/${community.id}/identity`, {
      method: 'PUT',
      body: JSON.stringify({ nickname: commNickname, avatarUrl: commAvatarUrl }),
    });
    setIdentityOpen(false);
    onRefreshCommunities();
    onRefreshMessages();
  };

  const handleAskAssistant = async (action: 'chat' | 'summarize' | 'rules' | 'welcome' | 'draft_poll' | 'draft_event', customPrompt?: string) => {
    if (!community || scopeType !== 'channel') return;
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await apiFetch<{ reply: string }>(`/api/communities/${community.id}/assistant`, {
        method: 'POST',
        body: JSON.stringify({
          channelId: scopeId,
          action,
          prompt: customPrompt !== undefined ? customPrompt : aiPrompt,
        }),
      });
      setAiReply(res.reply);
      if (action === 'chat') setAiPrompt('');
    } catch (err: any) {
      setAiError(err.message || 'NexusAI assistant request failed.');
    } finally {
      setAiBusy(false);
    }
  };

  const renderContentWithMentions = (text: string) => {
    const parts = text.split(/(@[a-zA-Z0-9_.-]+)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('@') && part.length > 1) {
        return (
          <span key={idx} className="px-1 py-0.5 rounded bg-emerald-400/15 text-emerald-300 font-medium">
            {part}
          </span>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  const renderStickerOrGif = (gifUrl: string) => {
    if (gifUrl.startsWith('sticker://')) {
      const key = gifUrl.replace('sticker://', '');
      const stk = STICKER_STYLES[key] || STICKER_STYLES.aurora_wave;
      return (
        <div className={`mt-2 w-44 p-4 rounded-2xl bg-gradient-to-br ${stk.bg} border border-white/15 flex items-center gap-3`}>
          <span className="text-3xl">{stk.symbol}</span>
          <span className="text-xs font-medium text-white">{stk.label}</span>
        </div>
      );
    }
    return (
      <img
        src={gifUrl}
        alt="GIF attachment"
        referrerPolicy="no-referrer"
        className="mt-2 max-w-[260px] max-h-[220px] rounded-xl border border-white/10 object-cover"
      />
    );
  };

  const quickEmojis = community?.customEmojis?.length ? community.customEmojis : ['🌌', '❄️', '⚡', '🎧', '🔥', '❤️', '👍', '✨'];

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
      {/* Chat Header */}
      <div className="h-13 shrink-0 px-4 border-b border-white/[0.08] bg-[#070b17]/50 backdrop-blur-md flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-white truncate">{title}</h2>
            {subtitle && <span className="hidden sm:inline text-xs text-slate-400 truncate">· {subtitle}</span>}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {scopeType === 'channel' && community && Boolean(community.ai_assistant_enabled) && (
            <button
              type="button"
              onClick={() => { setAiOpen((v) => !v); setAiError(null); }}
              title="NexusAI Community Assistant"
              className={`px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 cursor-pointer ${
                aiOpen ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/40' : 'bg-white/[0.05] hover:bg-white/[0.1] text-slate-200'
              }`}
            >
              <Bot className="w-3.5 h-3.5 text-indigo-300" />
              <span className="hidden md:inline">NexusAI</span>
            </button>
          )}
          {scopeType === 'channel' && community && (
            <button
              type="button"
              onClick={() => setIdentityOpen(true)}
              title="Set community-specific nickname & PFP"
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserCog className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden md:inline">Identity</span>
            </button>
          )}
          {scopeType === 'group' && groupInfo && (
            <button
              type="button"
              onClick={() => setGroupModalOpen(true)}
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-indigo-300" />
              <span>{groupInfo.members?.length || 0}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onStartCall('voice')}
            title="Start Voice Call"
            aria-label="Start Voice Call"
            className="p-2 rounded-lg bg-white/[0.05] hover:bg-emerald-400/20 text-slate-200 hover:text-emerald-300 transition-colors cursor-pointer"
          >
            <Phone className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onStartCall('video')}
            title="Start Video Call"
            aria-label="Start Video Call"
            className="p-2 rounded-lg bg-white/[0.05] hover:bg-indigo-400/20 text-slate-200 hover:text-indigo-300 transition-colors cursor-pointer"
          >
            <Video className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onLoadOlder}
            className="text-[11px] text-slate-400 hover:text-slate-200 py-1 px-3 rounded-lg hover:bg-white/[0.04] cursor-pointer"
          >
            Load earlier messages
          </button>
        </div>

        {messages.length === 0 && (
          <div className="py-12 text-center space-y-2">
            <Sparkles className="w-6 h-6 text-emerald-400/70 mx-auto" />
            <p className="text-sm text-slate-300">Quiet night in {title}.</p>
            <p className="text-xs text-slate-500">
              Send a message, GIF, poll, or file to begin.
            </p>
          </div>
        )}

        {messages.map((m) => {
          const isMine = m.sender?.id === currentUser.id;
          const canDelete = isMine || currentUser.role === 'admin' || Boolean(community && (community.owner_id === currentUser.id || community.my_is_moderator));
          return (
            <div
              key={m.id}
              className={`group relative flex gap-3 px-2.5 py-2 rounded-xl hover:bg-white/[0.03] transition-colors ${
                m.effectTrigger ? 'ring-1 ring-emerald-400/25 bg-emerald-400/[0.03]' : ''
              }`}
            >
              <button
                type="button"
                onClick={() => m.sender && onOpenUserCard(m.sender.id)}
                className="shrink-0 mt-0.5 cursor-pointer"
              >
                <img
                  src={m.sender?.avatarUrl || '/src/assets/images/avatar_voyager.jpg'}
                  alt={m.sender?.displayName || 'User'}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover border border-white/10"
                />
              </button>

              <div className="min-w-0 flex-1">
                {m.replyTo && (
                  <div className="text-[11px] text-slate-400 mb-1 flex items-center gap-1.5">
                    <Reply className="w-3 h-3 text-slate-500" />
                    <span className="font-medium text-slate-300">{m.replyTo.senderName}</span>
                    <span className="truncate max-w-xs opacity-75">{m.replyTo.content}</span>
                  </div>
                )}

                <div className="flex items-baseline gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => m.sender && onOpenUserCard(m.sender.id)}
                    className="text-xs font-semibold text-white hover:underline cursor-pointer"
                  >
                    {m.sender?.displayName || 'Unknown'}
                  </button>
                  {m.sender?.isBot && (
                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-[9px] font-mono text-indigo-300">
                      AI
                    </span>
                  )}
                  <span className="font-mono text-[10px] text-slate-500">
                    {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  {isMine && !m.isDeleted && (
                    <span
                      title={m.isRead ? 'Read' : 'Sent'}
                      className={`inline-flex items-center gap-0.5 text-[10px] ${m.isRead ? 'text-emerald-300' : 'text-slate-500'}`}
                    >
                      {m.isRead ? <CheckCheck className="w-3 h-3" /> : <Check className="w-3 h-3" />}
                    </span>
                  )}
                  {m.isEdited && !m.isDeleted && <span className="text-[10px] text-slate-500">(edited)</span>}
                  {m.effectTrigger && <span className="text-[10px] text-emerald-300">✨ {m.effectTrigger.replace('_', ' ')}</span>}
                </div>

                {m.isDeleted ? (
                  <p className="text-xs italic text-slate-500 mt-0.5">Message removed</p>
                ) : editingId === m.id ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await apiFetch(`/api/messages/${m.id}`, {
                        method: 'PUT',
                        body: JSON.stringify({ content: editDraft }),
                      });
                      setEditingId(null);
                      onRefreshMessages();
                    }}
                    className="mt-1 flex gap-2"
                  >
                    <input
                      autoFocus
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-white/[0.06] border border-white/15 text-xs text-white"
                    />
                    <button type="submit" className="px-2.5 py-1 rounded-lg bg-emerald-400 text-slate-950 text-xs font-semibold cursor-pointer">
                      Save
                    </button>
                    <button type="button" onClick={() => setEditingId(null)} className="px-2 py-1 text-xs text-slate-400 cursor-pointer">
                      Cancel
                    </button>
                  </form>
                ) : (
                  <>
                    {m.content && (
                      <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap break-words mt-0.5">
                        {renderContentWithMentions(m.content)}
                      </p>
                    )}

                    {m.gifUrl && renderStickerOrGif(m.gifUrl)}

                    {m.attachments?.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {m.attachments.map((att) => {
                          if (att.mime_type.startsWith('image/')) {
                            return (
                              <img
                                key={att.id}
                                src={att.file_url}
                                alt={att.file_name}
                                referrerPolicy="no-referrer"
                                className="max-w-xs max-h-60 rounded-xl border border-white/10 object-cover"
                              />
                            );
                          }
                          if (att.mime_type.startsWith('video/')) {
                            return (
                              <video key={att.id} src={att.file_url} controls className="max-w-xs max-h-60 rounded-xl border border-white/10" />
                            );
                          }
                          if (att.mime_type.startsWith('audio/')) {
                            return <audio key={att.id} src={att.file_url} controls className="max-w-xs" />;
                          }
                          return (
                            <a
                              key={att.id}
                              href={att.file_url}
                              download={att.file_name}
                              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-emerald-300 hover:bg-white/[0.09]"
                            >
                              <FileText className="w-4 h-4" />
                              <span>{att.file_name}</span>
                            </a>
                          );
                        })}
                      </div>
                    )}

                    {m.poll && (
                      <div className="mt-2 max-w-md p-3.5 rounded-2xl border border-white/10 bg-white/[0.04] space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs font-semibold text-white">{m.poll.question}</div>
                          <span className="text-[10px] text-slate-400">
                            {m.poll.isClosed ? 'Closed' : m.poll.isAnonymous ? 'Anonymous' : 'Live'} · {m.poll.totalVotes} votes
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {m.poll.options.map((opt, idx) => {
                            const pct = m.poll!.totalVotes > 0 ? Math.round((opt.count / m.poll!.totalVotes) * 100) : 0;
                            return (
                              <button
                                key={idx}
                                type="button"
                                disabled={m.poll!.isClosed}
                                onClick={async () => {
                                  await apiFetch(`/api/polls/${m.poll!.id}/vote`, {
                                    method: 'POST',
                                    body: JSON.stringify({ optionIndex: idx }),
                                  });
                                }}
                                className={`relative w-full text-left px-3 py-2 rounded-xl border overflow-hidden transition-colors cursor-pointer ${
                                  opt.votedByMe ? 'border-emerald-400/60 bg-emerald-400/10' : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.06]'
                                }`}
                              >
                                <div
                                  className="absolute inset-y-0 left-0 bg-emerald-400/15 transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                                <div className="relative flex items-center justify-between text-xs">
                                  <span className="text-slate-100">{opt.label}</span>
                                  <span className="font-mono text-[11px] text-slate-300 tabular-nums">{pct}%</span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                        {!m.poll.isClosed && (m.poll.creatorId === currentUser.id || currentUser.role === 'admin') && (
                          <button
                            type="button"
                            onClick={() => apiFetch(`/api/polls/${m.poll!.id}/close`, { method: 'POST' })}
                            className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                          >
                            Close poll
                          </button>
                        )}
                      </div>
                    )}

                    {m.reactions?.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {m.reactions.map((rx) => (
                          <button
                            key={rx.emoji}
                            type="button"
                            onClick={() => apiFetch(`/api/messages/${m.id}/react`, { method: 'POST', body: JSON.stringify({ emoji: rx.emoji }) })}
                            className={`px-2 py-0.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                              rx.byMe ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-200' : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
                            }`}
                          >
                            {rx.emoji} <span className="font-mono text-[10px] tabular-nums">{rx.count}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Hover Action Toolbar */}
              {!m.isDeleted && (
                <div className="hidden group-hover:flex items-center gap-0.5 absolute right-2 top-1.5 px-1.5 py-1 rounded-xl border border-white/10 bg-[#0b1120]/95 shadow-lg">
                  {quickEmojis.slice(0, 3).map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => apiFetch(`/api/messages/${m.id}/react`, { method: 'POST', body: JSON.stringify({ emoji: em }) })}
                      className="p-1 rounded-lg hover:bg-white/10 text-xs cursor-pointer"
                    >
                      {em}
                    </button>
                  ))}
                  <button
                    type="button"
                    title="Reply"
                    onClick={() => setReplyTo(m)}
                    className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
                  >
                    <Reply className="w-3.5 h-3.5" />
                  </button>
                  {isMine && (
                    <button
                      type="button"
                      title="Edit"
                      onClick={() => { setEditingId(m.id); setEditDraft(m.content); }}
                      className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      title="Delete"
                      onClick={() => apiFetch(`/api/messages/${m.id}`, { method: 'DELETE' })}
                      className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {!isMine && (
                    <button
                      type="button"
                      title="Report Message"
                      onClick={() =>
                        apiFetch('/api/reports', {
                          method: 'POST',
                          body: JSON.stringify({ entityType: 'message', entityId: m.id, reason: 'Reported message from chat' }),
                        })
                      }
                      className="p-1.5 rounded-lg hover:bg-amber-500/20 text-amber-300 cursor-pointer"
                    >
                      <Flag className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Typing Indicator + Error + Pending Reply/Attachments */}
      <div className="px-4 space-y-1.5 shrink-0">
        {typingUsers.length > 0 && (
          <div className="text-[11px] text-emerald-300/90">
            {typingUsers.join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing...
          </div>
        )}

        {sendError && (
          <div className="p-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 flex items-center justify-between">
            <span>{sendError}</span>
            <button onClick={() => setSendError(null)} className="text-rose-300 hover:text-white"><X className="w-3.5 h-3.5" /></button>
          </div>
        )}

        {replyTo && (
          <div className="px-3 py-1.5 rounded-xl bg-white/[0.05] border border-white/10 flex items-center justify-between text-xs">
            <span className="text-slate-300 truncate">
              Replying to <strong className="text-white">{replyTo.sender?.displayName}</strong>: {replyTo.content}
            </span>
            <button onClick={() => setReplyTo(null)} className="text-slate-400 hover:text-white cursor-pointer"><X className="w-3.5 h-3.5" /></button>
          </div>
        )}

        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {attachments.map((a, i) => (
              <div key={i} className="px-2.5 py-1 rounded-lg bg-white/[0.07] border border-white/10 text-xs text-emerald-300 flex items-center gap-2">
                <span className="truncate max-w-[160px]">{a.fileName}</span>
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((_, idx) => idx !== i))}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
        {aiOpen && scopeType === 'channel' && community && Boolean(community.ai_assistant_enabled) && (
          <div className="p-3 rounded-2xl border border-indigo-400/25 bg-indigo-950/35 backdrop-blur-xl space-y-2.5 mb-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-indigo-200">
                <Bot className="w-4 h-4 text-indigo-300" />
                <span>NexusAI Assistant · Scoped to #{title.replace(/^#/, '')}</span>
              </div>
              <button type="button" onClick={() => setAiOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'summarize', label: 'Summarize Chat' },
                { id: 'rules', label: 'Explain Rules' },
                { id: 'welcome', label: 'Welcome Note' },
                { id: 'draft_poll', label: 'Draft Poll' },
                { id: 'draft_event', label: 'Draft Event' },
              ].map((q) => (
                <button
                  key={q.id}
                  type="button"
                  disabled={aiBusy}
                  onClick={() => handleAskAssistant(q.id as any, '')}
                  className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-indigo-500/25 text-[11px] text-slate-200 cursor-pointer disabled:opacity-50"
                >
                  {q.label}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && aiPrompt.trim()) {
                    e.preventDefault();
                    handleAskAssistant('chat');
                  }
                }}
                placeholder="Ask NexusAI about this channel, rules, or draft ideas..."
                className="flex-1 px-3 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white focus:outline-none"
              />
              <button
                type="button"
                disabled={aiBusy || !aiPrompt.trim()}
                onClick={() => handleAskAssistant('chat')}
                className="px-3 py-1.5 rounded-xl bg-indigo-400 text-slate-950 font-semibold text-xs disabled:opacity-40 cursor-pointer"
              >
                {aiBusy ? 'Thinking...' : 'Ask'}
              </button>
            </div>
            {aiError && <p className="text-xs text-rose-300">{aiError}</p>}
            {aiReply && (
              <div className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-2">
                <p className="text-xs text-slate-100 whitespace-pre-wrap leading-relaxed">{aiReply}</p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => { setDraft(aiReply); setAiOpen(false); }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-400/20 text-emerald-200 text-[11px] cursor-pointer"
                  >
                    Insert into message
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiReply(null)}
                    className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-300 text-[11px] cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Composer Bar */}
      <div className="relative p-3 md:p-4 border-t border-white/[0.08] bg-[#070b17]/75 backdrop-blur-xl shrink-0">
        {/* @Mention Autocomplete */}
        {mentionCandidates.length > 0 && (
          <div className="absolute bottom-full left-4 mb-2 w-64 rounded-xl border border-white/15 bg-[#0b1120]/95 shadow-2xl p-1.5 z-30">
            {mentionCandidates.map((m) => (
              <button
                key={m.userId}
                type="button"
                onClick={() => insertMention(m.username)}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-left cursor-pointer"
              >
                <img src={m.avatarUrl} alt={m.displayName} referrerPolicy="no-referrer" className="w-6 h-6 rounded-full object-cover" />
                <div className="min-w-0">
                  <div className="text-xs text-white truncate">{m.displayName}</div>
                  <div className="text-[10px] text-slate-400">@{m.username}</div>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Tenor GIF & Sticker Picker */}
        {gifOpen && (
          <div className="absolute bottom-full right-4 mb-2 w-80 sm:w-96 rounded-2xl border border-white/15 bg-[#090e1c]/95 backdrop-blur-2xl p-3.5 shadow-2xl z-30 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setGifTab('search')}
                  className={`px-2.5 py-1 rounded-lg text-xs ${gifTab === 'search' ? 'bg-white/10 text-white' : 'text-slate-400'}`}
                >
                  Tenor / Stickers
                </button>
                <button
                  type="button"
                  onClick={() => setGifTab('favorites')}
                  className={`px-2.5 py-1 rounded-lg text-xs ${gifTab === 'favorites' ? 'bg-white/10 text-white' : 'text-slate-400'}`}
                >
                  Saved ({favoriteGifs.length})
                </button>
              </div>
              <button type="button" onClick={() => setGifOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {gifTab === 'search' ? (
              <>
                <input
                  value={gifQuery}
                  onChange={(e) => setGifQuery(e.target.value)}
                  placeholder="Search Tenor GIFs..."
                  className="w-full px-3 py-1.5 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white focus:outline-none"
                />
                {gifNote && <p className="text-[10px] text-slate-400">{gifNote}</p>}
                <div className="grid grid-cols-2 gap-2 max-h-52 overflow-y-auto">
                  {gifResults.map((g) => {
                    const isFav = favoriteGifs.some((f) => f.gif_url === g.url);
                    if (String(g.url).startsWith('sticker://')) {
                      const stk = STICKER_STYLES[g.preview] || STICKER_STYLES.aurora_wave;
                      return (
                        <div key={g.id} className="relative group">
                          <button
                            type="button"
                            onClick={() => handleSendGif(g.url)}
                            className={`w-full p-3 rounded-xl bg-gradient-to-br ${stk.bg} border border-white/10 hover:border-emerald-400/50 text-left cursor-pointer`}
                          >
                            <div className="text-xl mb-1">{stk.symbol}</div>
                            <div className="text-[11px] font-medium text-white truncate">{stk.label}</div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleFavGif(g)}
                            className={`absolute top-1.5 right-1.5 p-1 rounded-lg bg-black/50 ${isFav ? 'text-amber-300' : 'text-slate-400 hover:text-white'}`}
                          >
                            <Star className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    }
                    return (
                      <div key={g.id} className="relative group">
                        <button type="button" onClick={() => handleSendGif(g.url)} className="w-full h-24 rounded-xl overflow-hidden border border-white/10 cursor-pointer">
                          <img src={g.preview} alt={g.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleFavGif(g)}
                          className={`absolute top-1.5 right-1.5 p-1 rounded-lg bg-black/60 ${isFav ? 'text-amber-300' : 'text-slate-300'}`}
                        >
                          <Star className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto">
                {favoriteGifs.length === 0 ? (
                  <p className="col-span-2 text-xs text-slate-400 text-center py-6">Star any GIF or sticker to save it here.</p>
                ) : (
                  favoriteGifs.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => handleSendGif(f.gif_url)}
                      className="p-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-xs text-white truncate cursor-pointer"
                    >
                      {f.gif_url.startsWith('sticker://') ? f.title : <img src={f.preview_url || f.gif_url} alt={f.title} referrerPolicy="no-referrer" className="w-full h-20 object-cover rounded-lg" />}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* Emoji Picker */}
        {emojiOpen && (
          <div className="absolute bottom-full right-16 mb-2 p-2.5 rounded-2xl border border-white/15 bg-[#090e1c]/95 shadow-2xl z-30 flex flex-wrap gap-1.5 max-w-xs">
            {quickEmojis.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => { setDraft((d) => d + em); setEmojiOpen(false); }}
                className="w-8 h-8 rounded-lg hover:bg-white/10 text-base flex items-center justify-center cursor-pointer"
              >
                {em}
              </button>
            ))}
          </div>
        )}

        {/* Poll Creator */}
        {pollOpen && (
          <form onSubmit={handleCreatePoll} className="absolute bottom-full left-4 right-4 sm:left-auto sm:right-4 mb-2 sm:w-96 rounded-2xl border border-white/15 bg-[#090e1c]/95 p-4 shadow-2xl z-30 space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-white">Create Live Poll</h4>
              <button type="button" onClick={() => setPollOpen(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <input
              required
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="Ask a question..."
              className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
            />
            {pollOptions.map((opt, idx) => (
              <input
                key={idx}
                value={opt}
                onChange={(e) => setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                placeholder={`Option ${idx + 1}`}
                className="w-full px-3 py-1.5 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
              />
            ))}
            {pollOptions.length < 5 && (
              <button type="button" onClick={() => setPollOptions((p) => [...p, ''])} className="text-[11px] text-emerald-400 hover:underline cursor-pointer">
                + Add option
              </button>
            )}
            <div className="flex items-center gap-4 text-[11px] text-slate-300">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={pollMultiple} onChange={(e) => setPollMultiple(e.target.checked)} />
                Multiple choice
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={pollAnon} onChange={(e) => setPollAnon(e.target.checked)} />
                Anonymous
              </label>
            </div>
            <button type="submit" className="w-full py-2 rounded-xl bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer">
              Post Poll
            </button>
          </form>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <label
            title="Attach image, video, audio, or document"
            className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <Paperclip className="w-4 h-4" />
            <input type="file" multiple className="hidden" onChange={handleFilePick} />
          </label>

          <input
            type="text"
            value={draft}
            onChange={(e) => handleDraftChange(e.target.value)}
            placeholder={`Message ${title}... (type @ to mention)`}
            className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400/50"
          />

          <button
            type="button"
            onClick={() => { setPollOpen((v) => !v); setGifOpen(false); setEmojiOpen(false); }}
            title="Create Poll"
            className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 hover:text-white cursor-pointer shrink-0"
          >
            <BarChart2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => { setGifOpen((v) => !v); setEmojiOpen(false); setPollOpen(false); }}
            title="GIFs & Stickers"
            className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 hover:text-white cursor-pointer shrink-0"
          >
            <ImageIcon className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => { setEmojiOpen((v) => !v); setGifOpen(false); setPollOpen(false); }}
            title="Emoji"
            className="hidden sm:flex p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 hover:text-white cursor-pointer shrink-0"
          >
            <Smile className="w-4 h-4" />
          </button>

          <button
            type="submit"
            disabled={sending || (!draft.trim() && attachments.length === 0)}
            aria-label="Send message"
            className="p-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 transition-colors disabled:opacity-40 cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* Community-Specific Identity Modal */}
      {identityOpen && community && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSaveIdentity} className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#090e1c]/95 p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Identity in {community.name}</h3>
              <button type="button" onClick={() => setIdentityOpen(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs text-slate-400">Override your global display name and profile picture inside this community only.</p>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Community Nickname</label>
              <input
                value={commNickname}
                onChange={(e) => setCommNickname(e.target.value)}
                placeholder="Leave blank to use global name"
                className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Community Profile Picture</label>
              <div className="flex items-center gap-2">
                <input
                  value={commAvatarUrl}
                  onChange={(e) => setCommAvatarUrl(e.target.value)}
                  placeholder="Optional custom avatar URL"
                  className="flex-1 px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
                />
                <label className="px-3 py-2 rounded-xl bg-white/10 text-xs text-white cursor-pointer">
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const res = await uploadFile(f);
                      setCommAvatarUrl(res.fileUrl);
                    }}
                  />
                </label>
              </div>
            </div>
            <button type="submit" className="w-full py-2 rounded-xl bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer">
              Save Community Identity
            </button>
          </form>
        </div>
      )}

      {/* Group Members Modal */}
      {groupModalOpen && groupInfo && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#090e1c]/95 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">{groupInfo.name} Members</h3>
              <button onClick={() => setGroupModalOpen(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <div className="max-h-52 overflow-y-auto space-y-2">
              {(groupInfo.members || []).map((gm: any) => (
                <div key={gm.user_id} className="flex items-center justify-between text-xs text-slate-200">
                  <span>{gm.display_name} (@{gm.username})</span>
                  {groupInfo.my_is_admin && gm.user_id !== currentUser.id && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/groups/${groupInfo.id}/members`, {
                          method: 'POST',
                          body: JSON.stringify({ userId: gm.user_id, action: 'remove' }),
                        });
                        onRefreshCommunities();
                      }}
                      className="text-rose-400 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
            {groupInfo.my_is_admin && (
              <div className="flex gap-2 pt-2 border-t border-white/10">
                <input
                  value={newMemberId}
                  onChange={(e) => setNewMemberId(e.target.value)}
                  placeholder="Paste user ID to invite"
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-white/[0.05] border border-white/10 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!newMemberId.trim()) return;
                    await apiFetch(`/api/groups/${groupInfo.id}/members`, {
                      method: 'POST',
                      body: JSON.stringify({ userId: newMemberId.trim(), action: 'add' }),
                    });
                    setNewMemberId('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer"
                >
                  Add
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
