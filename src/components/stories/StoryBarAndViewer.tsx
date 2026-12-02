import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Plus, X, ChevronLeft, ChevronRight, Trash2, Eye, Send, Flag, Upload } from 'lucide-react';
import { apiFetch, uploadFile } from '../../utils/api.ts';
import type { StoryItem, UserAccount } from '../../types/index.ts';

interface StoryBarAndViewerProps {
  stories: StoryItem[];
  currentUser: UserAccount;
  onRefreshStories: () => void;
  fullPageMode?: boolean;
  openForUserId?: string | null;
  onClearOpenForUserId?: () => void;
}

const GRADIENTS = [
  'from-slate-950 via-emerald-950 to-indigo-950',
  'from-indigo-950 via-slate-900 to-violet-950',
  'from-slate-950 via-sky-950 to-teal-950',
  'from-zinc-950 via-rose-950 to-slate-950',
];

export const StoryBarAndViewer: React.FC<StoryBarAndViewerProps> = ({
  stories,
  currentUser,
  onRefreshStories,
  fullPageMode = false,
  openForUserId = null,
  onClearOpenForUserId,
}) => {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [mediaType, setMediaType] = useState<'image' | 'video' | 'audio' | 'text'>('text');
  const [mediaUrl, setMediaUrl] = useState('');
  const [textContent, setTextContent] = useState('');
  const [bgGradient, setBgGradient] = useState(GRADIENTS[0]);
  const [replyText, setReplyText] = useState('');
  const [viewersOpen, setViewersOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const activeStory = activeIndex !== null && stories[activeIndex] ? stories[activeIndex] : null;

  useEffect(() => {
    if (!openForUserId) return;
    const idx = stories.findIndex((s) => s.userId === openForUserId);
    if (idx !== -1) {
      setActiveIndex(idx);
      setViewersOpen(false);
    }
    onClearOpenForUserId?.();
  }, [openForUserId, stories]);

  useEffect(() => {
    if (!activeStory) return;
    apiFetch(`/api/stories/${activeStory.id}/view`, { method: 'POST' }).catch(() => {});
  }, [activeStory?.id]);

  useEffect(() => {
    if (activeIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveIndex(null);
      if (e.key === 'ArrowRight') setActiveIndex((i) => (i !== null && i < stories.length - 1 ? i + 1 : null));
      if (e.key === 'ArrowLeft') setActiveIndex((i) => (i !== null && i > 0 ? i - 1 : i));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, stories.length]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const res = await uploadFile(file);
      setMediaUrl(res.fileUrl);
      if (res.mimeType.startsWith('video/')) setMediaType('video');
      else if (res.mimeType.startsWith('audio/')) setMediaType('audio');
      else setMediaType('image');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleCreateStory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/stories', {
        method: 'POST',
        body: JSON.stringify({ mediaType, mediaUrl, textContent, bgGradient }),
      });
      setComposerOpen(false);
      setMediaUrl('');
      setTextContent('');
      onRefreshStories();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleReactOrReply = async (emoji = '', text = '') => {
    if (!activeStory) return;
    try {
      await apiFetch(`/api/stories/${activeStory.id}/react`, {
        method: 'POST',
        body: JSON.stringify({ emoji, replyText: text }),
      });
      setReplyText('');
      onRefreshStories();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/stories/${id}`, { method: 'DELETE' });
    setActiveIndex(null);
    onRefreshStories();
  };

  const handleReportStory = async (id: string) => {
    await apiFetch('/api/reports', {
      method: 'POST',
      body: JSON.stringify({ entityType: 'story', entityId: id, reason: 'Inappropriate 24h story content' }),
    });
    setActiveIndex(null);
  };

  return (
    <>
      <div className={`${fullPageMode ? 'p-4 space-y-4' : 'px-4 py-2.5 border-b border-white/[0.08] bg-black/20'} flex items-center gap-3 overflow-x-auto shrink-0`}>
        <button
          type="button"
          onClick={() => { setComposerOpen(true); setError(null); }}
          className="flex flex-col items-center gap-1 shrink-0 group cursor-pointer"
        >
          <div className="w-11 h-11 rounded-full border border-dashed border-emerald-400/60 bg-emerald-400/10 group-hover:bg-emerald-400/20 flex items-center justify-center text-emerald-300 transition-colors">
            <Plus className="w-4 h-4" />
          </div>
          <span className="text-[10px] text-slate-300">Add Story</span>
        </button>

        {stories.map((s, idx) => (
          <button
            key={s.id}
            type="button"
            onClick={() => { setActiveIndex(idx); setViewersOpen(false); }}
            className="flex flex-col items-center gap-1 shrink-0 group cursor-pointer"
          >
            <div
              className={`p-[2px] rounded-full transition-transform group-hover:scale-105 ${
                s.viewedByMe ? 'bg-slate-600/60' : 'bg-gradient-to-tr from-emerald-400 via-sky-400 to-indigo-400'
              }`}
            >
              <img
                src={s.avatarUrl || '/src/assets/images/avatar_voyager.jpg'}
                alt={s.displayName}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-full object-cover border-2 border-[#050811]"
              />
            </div>
            <span className="text-[10px] text-slate-300 max-w-[56px] truncate">{s.displayName}</span>
          </button>
        ))}

        {stories.length === 0 && (
          <span className="text-xs text-slate-500">No active 24h stories — share a moment above.</span>
        )}
      </div>

      {/* Full-Screen Story Viewer */}
      {activeStory && activeIndex !== null && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-2xl flex items-center justify-center p-2 sm:p-6">
          <motion.div
            key={activeStory.id}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`relative w-full max-w-md h-[86vh] rounded-3xl overflow-hidden border border-white/15 bg-gradient-to-br ${activeStory.bgGradient} flex flex-col justify-between shadow-2xl`}
          >
            {/* Progress Bars + Header */}
            <div className="relative z-20 p-4 bg-gradient-to-b from-black/75 to-transparent space-y-3">
              <div className="flex gap-1">
                {stories.map((st, idx) => (
                  <div key={st.id} className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden">
                    <div className={`h-full rounded-full ${idx <= activeIndex ? 'bg-white w-full' : 'w-0'}`} />
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <img src={activeStory.avatarUrl} alt={activeStory.displayName} referrerPolicy="no-referrer" className="w-8 h-8 rounded-full object-cover" />
                  <div>
                    <div className="text-xs font-semibold text-white">{activeStory.displayName}</div>
                    <div className="text-[10px] text-slate-300 font-mono">
                      {new Date(activeStory.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {(activeStory.userId === currentUser.id || currentUser.role === 'admin') && (
                    <>
                      <button
                        type="button"
                        onClick={() => setViewersOpen((v) => !v)}
                        className="px-2 py-1 rounded-lg bg-white/10 text-[11px] text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span className="tabular-nums">{activeStory.viewCount}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(activeStory.id)}
                        aria-label="Delete story"
                        className="p-1.5 rounded-lg bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => handleReportStory(activeStory.id)}
                    aria-label="Report story"
                    className="p-1.5 rounded-lg bg-white/10 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveIndex(null)}
                    aria-label="Close story"
                    className="p-1.5 rounded-lg bg-white/10 text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Story Media */}
            <div className="absolute inset-0 flex items-center justify-center p-6">
              {activeStory.mediaType === 'image' || activeStory.mediaType === 'gif' ? (
                <img
                  src={activeStory.mediaUrl}
                  alt={activeStory.textContent || 'Story'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : activeStory.mediaType === 'video' ? (
                <video
                  src={activeStory.mediaUrl}
                  controls
                  autoPlay
                  playsInline
                  className="w-full h-full object-contain bg-black"
                />
              ) : activeStory.mediaType === 'audio' ? (
                <div className="w-full p-6 rounded-2xl bg-black/40 border border-white/15 space-y-4 text-center z-10">
                  <div className="text-sm font-medium text-emerald-300">Audio Story</div>
                  <audio src={activeStory.mediaUrl} controls autoPlay className="w-full" />
                  {activeStory.textContent && <p className="text-sm text-white">{activeStory.textContent}</p>}
                </div>
              ) : (
                <p className="text-xl font-display font-medium text-white text-center leading-relaxed px-4">
                  {activeStory.textContent}
                </p>
              )}
            </div>

            {/* Tap Navigation Arrows */}
            {activeIndex > 0 && (
              <button
                type="button"
                onClick={() => setActiveIndex(activeIndex - 1)}
                aria-label="Previous story"
                className="absolute left-2 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-black/40 text-white hover:bg-black/65 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {activeIndex < stories.length - 1 && (
              <button
                type="button"
                onClick={() => setActiveIndex(activeIndex + 1)}
                aria-label="Next story"
                className="absolute right-2 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-black/40 text-white hover:bg-black/65 cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}

            {/* Caption + Reactions + Reply */}
            <div className="relative z-20 p-4 bg-gradient-to-t from-black/85 via-black/50 to-transparent space-y-2.5">
              {activeStory.mediaType !== 'text' && activeStory.textContent && (
                <p className="text-xs text-slate-100 text-center">{activeStory.textContent}</p>
              )}

              {viewersOpen && (
                <div className="p-3 rounded-xl bg-black/80 border border-white/15 max-h-36 overflow-y-auto space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-300">Viewed by ({activeStory.viewers.length})</div>
                  {activeStory.viewers.map((v) => (
                    <div key={v.viewer_id} className="flex items-center justify-between text-xs text-slate-200">
                      <span>{v.display_name}</span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {new Date(v.viewed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-center gap-2">
                {['🌌', '🔥', '❤️', '❄️', '✨'].map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => handleReactOrReply(em, '')}
                    className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-base flex items-center justify-center cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (replyText.trim()) handleReactOrReply('', replyText.trim());
                }}
                className="flex gap-2"
              >
                <input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Reply to story..."
                  className="flex-1 px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder-slate-400 focus:outline-none"
                />
                <button type="submit" aria-label="Send story reply" className="px-3 py-2 rounded-xl bg-emerald-400 text-slate-950 cursor-pointer">
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </motion.div>
        </div>
      )}

      {/* Story Composer Modal */}
      {composerOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleCreateStory} className="w-full max-w-md rounded-2xl border border-white/15 bg-[#090e1c]/95 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">Create 24-Hour Story</h3>
              <button type="button" onClick={() => setComposerOpen(false)} className="text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>

            {error && <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">{error}</div>}

            <label className="flex items-center justify-center gap-2 p-3 rounded-xl border border-dashed border-white/20 bg-white/[0.03] hover:bg-white/[0.06] text-xs text-slate-200 cursor-pointer">
              <Upload className="w-4 h-4 text-emerald-400" />
              <span>{uploading ? 'Uploading media...' : 'Upload Image, Video (with audio), or Audio'}</span>
              <input type="file" accept="image/*,video/*,audio/*" className="hidden" onChange={handleUpload} />
            </label>

            {mediaUrl && (
              <div className="text-xs text-emerald-300 truncate">Attached {mediaType}: {mediaUrl}</div>
            )}

            <div>
              <label className="block text-xs text-slate-300 mb-1">Caption or Story Text (supports @mentions)</label>
              <textarea
                rows={3}
                value={textContent}
                onChange={(e) => setTextContent(e.target.value)}
                placeholder="Share a sky update or @mention someone..."
                className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Sky Backdrop</label>
              <div className="flex gap-2">
                {GRADIENTS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setBgGradient(g)}
                    className={`w-10 h-8 rounded-lg bg-gradient-to-br ${g} border-2 cursor-pointer ${
                      bgGradient === g ? 'border-emerald-400' : 'border-white/10'
                    }`}
                  />
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={uploading}
              className="w-full py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-xs cursor-pointer"
            >
              Publish 24h Story
            </button>
          </form>
        </div>
      )}
    </>
  );
};
