import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { X, MessageSquare, UserPlus, Ban, Flag, Users, Check, Music, Play, Sparkles } from 'lucide-react';
import { apiFetch } from '../../utils/api.ts';
import type { MusicTrack } from '../../types/index.ts';

interface ProfileCardModalProps {
  userId: string;
  myUserId: string;
  onClose: () => void;
  onStartDm: (dmId: string) => void;
  onRefreshSocial: () => void;
  onOpenStory?: (userId: string) => void;
  onPlayProfileTrack?: (track: MusicTrack) => void;
}

export const ProfileCardModal: React.FC<ProfileCardModalProps> = ({
  userId,
  myUserId,
  onClose,
  onStartDm,
  onRefreshSocial,
  onOpenStory,
  onPlayProfileTrack,
}) => {
  const [card, setCard] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = async () => {
    try {
      const data = await apiFetch(`/api/users/${userId}/card`);
      setCard(data);
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, [userId]);

  const handleMessage = async () => {
    try {
      const res = await apiFetch<{ id: string }>('/api/dms/open', {
        method: 'POST',
        body: JSON.stringify({ targetUserId: userId }),
      });
      onClose();
      onStartDm(res.id);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleFriendRequest = async () => {
    try {
      await apiFetch('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      setFeedback('Friend request sent.');
      load();
      onRefreshSocial();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleBlock = async () => {
    try {
      if (card.isBlocked) {
        await apiFetch(`/api/friends/unblock/${userId}`, { method: 'POST' });
        setFeedback('User unblocked.');
      } else {
        await apiFetch(`/api/friends/block/${userId}`, { method: 'POST' });
        setFeedback('User blocked.');
      }
      load();
      onRefreshSocial();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ entityType: 'user', entityId: userId, reason: reportReason }),
      });
      setReportOpen(false);
      setFeedback('Report submitted to moderation.');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const musicTracks: MusicTrack[] = card?.musicProfile?.tracks || [];
  const activeTrackId = card?.musicProfile?.currentlyPlayingTrackId || null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-3xl border border-white/15 bg-[#090e1c]/95 backdrop-blur-2xl shadow-2xl"
      >
        {!card ? (
          <div className="p-8 text-center text-xs text-slate-400">{error || 'Loading profile...'}</div>
        ) : (
          <>
            {/* Animated Accent Header */}
            <div
              className="h-24 relative"
              style={{
                background: `linear-gradient(135deg, ${card.accentColor}44, rgba(15, 23, 42, 0.9))`,
              }}
            >
              <button
                type="button"
                onClick={onClose}
                aria-label="Close profile card"
                className="absolute top-3 right-3 p-1.5 rounded-full bg-black/40 text-slate-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 pb-6 -mt-10 space-y-4">
              <div className="flex items-end justify-between">
                <img
                  src={card.avatarUrl || '/src/assets/images/avatar_voyager.jpg'}
                  alt={card.displayName}
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-2xl object-cover border-4 border-[#090e1c] shadow-lg"
                />
                <span className="text-xs font-mono text-slate-300 capitalize">{card.presence}</span>
              </div>

              <div>
                <h3 className="text-lg font-semibold text-white">{card.displayName}</h3>
                <div className="text-xs text-slate-400">
                  @{card.username} · {card.friendsCount} friends
                </div>
              </div>

              {card.bio && <p className="text-xs text-slate-300 leading-relaxed">{card.bio}</p>}

              {card.activity && (
                <div className="text-xs text-slate-300">
                  Current activity: <span className="text-white font-medium">{card.activity}</span>
                </div>
              )}

              {/* Active 24h Stories */}
              {card.stories?.length > 0 && (
                <div className="pt-1 space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Active 24h Stories ({card.stories.length})</span>
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {card.stories.map((st: any) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          if (onOpenStory) {
                            onClose();
                            onOpenStory(card.id);
                          }
                        }}
                        className={`shrink-0 w-24 h-16 rounded-xl overflow-hidden border border-white/15 bg-gradient-to-br ${st.bgGradient} p-2 text-left relative cursor-pointer hover:border-emerald-400/60`}
                      >
                        {st.mediaUrl && (st.mediaType === 'image' || st.mediaType === 'gif') ? (
                          <img src={st.mediaUrl} alt="Story preview" className="absolute inset-0 w-full h-full object-cover opacity-80" />
                        ) : (
                          <span className="relative text-[10px] text-white line-clamp-2">{st.textContent || 'Media Story'}</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Favourite Music Profile (Up to 5 Tracks) */}
              {musicTracks.length > 0 && (
                <div className="p-3.5 rounded-2xl border border-white/10 bg-white/[0.03] space-y-2">
                  <div className="text-[11px] font-semibold text-slate-300 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Music className="w-3.5 h-3.5 text-emerald-400" />
                      Favourite Music ({musicTracks.length}/5)
                    </span>
                    {activeTrackId && <span className="text-[10px] font-mono text-emerald-300">Currently Playing</span>}
                  </div>
                  <div className="space-y-1.5">
                    {musicTracks.slice(0, 5).map((t, idx) => {
                      const isLive = activeTrackId === t.id;
                      return (
                        <div
                          key={t.id}
                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border ${
                            isLive ? 'border-emerald-400/40 bg-emerald-400/10' : 'border-white/[0.06] bg-white/[0.02]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-[10px] text-slate-500">0{idx + 1}</span>
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-white truncate">{t.title}</div>
                              <div className="text-[10px] text-slate-400 truncate">{t.artist}</div>
                            </div>
                          </div>
                          {onPlayProfileTrack && (
                            <button
                              type="button"
                              onClick={() => onPlayProfileTrack(t)}
                              aria-label={`Play ${t.title}`}
                              className="p-1.5 rounded-lg bg-white/10 hover:bg-emerald-400 hover:text-slate-950 text-white shrink-0 cursor-pointer"
                            >
                              <Play className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {card.communities?.length > 0 && (
                <div>
                  <div className="text-[11px] font-semibold text-slate-400 mb-1.5 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" /> Communities
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-300">
                    {card.communities.map((c: any) => (
                      <span key={c.id}>
                        {c.name}
                        {c.nickname ? ` (${c.nickname})` : ''}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {error && <p className="text-xs text-rose-300">{error}</p>}
              {feedback && <p className="text-xs text-emerald-300">{feedback}</p>}

              {userId !== myUserId && (
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleMessage}
                    className="flex-1 py-2 px-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Message</span>
                  </button>
                  {card.friendshipStatus === 'accepted' ? (
                    <span className="px-3 py-2 rounded-xl bg-white/[0.06] text-xs text-emerald-300 inline-flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" /> Friends
                    </span>
                  ) : card.friendshipStatus === 'pending' ? (
                    <span className="px-3 py-2 rounded-xl bg-white/[0.06] text-xs text-slate-300">Pending</span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleFriendRequest}
                      className="py-2 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleBlock}
                    title={card.isBlocked ? 'Unblock' : 'Block'}
                    className="p-2 rounded-xl bg-white/[0.06] hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 cursor-pointer"
                  >
                    <Ban className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportOpen((v) => !v)}
                    title="Report User"
                    className="p-2 rounded-xl bg-white/[0.06] hover:bg-amber-500/20 text-slate-300 hover:text-amber-300 cursor-pointer"
                  >
                    <Flag className="w-4 h-4" />
                  </button>
                </div>
              )}

              {reportOpen && (
                <form onSubmit={handleReport} className="pt-2 space-y-2 border-t border-white/10">
                  <input
                    required
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    placeholder="Reason for reporting this user..."
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
                  />
                  <button type="submit" className="w-full py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer">
                    Submit Report
                  </button>
                </form>
              )}
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
};
