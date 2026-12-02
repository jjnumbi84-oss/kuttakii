import React, { useEffect, useState } from 'react';
import { Calendar, BookOpen, Gamepad2, Trophy, Plus, Trash2, Video, X, Award, Search, ExternalLink } from 'lucide-react';
import { apiFetch, uploadFile } from '../../utils/api.ts';
import type { Community, UserAccount } from '../../types/index.ts';

interface CommunityWorkspaceProps {
  community: Community;
  subView: 'events' | 'knowledge' | 'games';
  currentUser: UserAccount;
  onJoinLinkedChannel: (channelId: string, callType: 'voice' | 'video') => void;
}

export const CommunityWorkspace: React.FC<CommunityWorkspaceProps> = ({
  community,
  subView,
  currentUser,
  onJoinLinkedChannel,
}) => {
  const [events, setEvents] = useState<any[]>([]);
  const [knowledge, setKnowledge] = useState<any[]>([]);
  const [achievements, setAchievements] = useState<any[]>([]);
  const [games, setGames] = useState<any[]>([]);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [knowSearch, setKnowSearch] = useState('');

  // Event form
  const [evtModal, setEvtModal] = useState(false);
  const [evtTitle, setEvtTitle] = useState('');
  const [evtDesc, setEvtDesc] = useState('');
  const [evtDate, setEvtDate] = useState(new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [evtTime, setEvtTime] = useState('21:00');
  const [evtChannel, setEvtChannel] = useState('');

  // Knowledge form
  const [knowModal, setKnowModal] = useState(false);
  const [knowCat, setKnowCat] = useState('Guide');
  const [knowTitle, setKnowTitle] = useState('');
  const [knowContent, setKnowContent] = useState('');
  const [knowLink, setKnowLink] = useState('');
  const [wordLetter, setWordLetter] = useState('');
  const [chessSelected, setChessSelected] = useState<{ row: number; col: number } | null>(null);
  const [gameError, setGameError] = useState<string | null>(null);

  const canManage = community.owner_id === currentUser.id || Boolean(community.my_is_moderator) || currentUser.role === 'admin';

  const loadData = async () => {
    if (subView === 'events') {
      const res = await apiFetch(`/api/communities/${community.id}/events`);
      setEvents(res.events || []);
    } else if (subView === 'knowledge') {
      const res = await apiFetch(`/api/communities/${community.id}/knowledge`);
      setKnowledge(res.entries || []);
      setAchievements(res.achievements || []);
    } else if (subView === 'games') {
      const res = await apiFetch(`/api/communities/${community.id}/games`);
      setGames(res.games || []);
      setLeaderboard(res.leaderboard || []);
    }
  };

  useEffect(() => {
    loadData();
  }, [community.id, subView]);

  const computeCountdown = (d: string, t: string) => {
    const target = new Date(`${d}T${t}:00`).getTime();
    const diff = target - Date.now();
    if (Number.isNaN(diff)) return '';
    if (diff <= 0) return 'Live / Started';
    const hrs = Math.floor(diff / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    return `${hrs}h ${mins}m remaining`;
  };

  if (subView === 'events') {
    const voiceChannels = community.channels.filter((c) => c.type === 'voice' || c.type === 'video');
    return (
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <Calendar className="w-5 h-5 text-emerald-400" />
              Community Events
            </h2>
            <p className="text-xs text-slate-400">Schedule skywatches, voice gatherings, and community sessions.</p>
          </div>
          <button
            type="button"
            onClick={() => setEvtModal(true)}
            className="px-3.5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Create Event
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {events.map((ev) => (
            <div key={ev.id} className="p-5 rounded-2xl border border-white/10 bg-white/[0.03] space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-white">{ev.title}</h3>
                  <div className="text-xs text-emerald-300 font-mono mt-0.5">
                    {ev.event_date} · {ev.event_time} · {computeCountdown(ev.event_date, ev.event_time)}
                  </div>
                </div>
                <span className="text-xs text-slate-400 tabular-nums">{ev.attendees?.length || 0} attending</span>
              </div>
              {ev.description && <p className="text-xs text-slate-300 leading-relaxed">{ev.description}</p>}
              <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                <span className="text-[11px] text-slate-400">Hosted by {ev.organizer_name}</span>
                <div className="flex items-center gap-2">
                  {ev.linked_channel_id && (
                    <button
                      type="button"
                      onClick={() => onJoinLinkedChannel(ev.linked_channel_id, 'video')}
                      className="px-3 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 text-xs inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Video className="w-3.5 h-3.5" /> Join Room
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/events/${ev.id}/rsvp`, { method: 'POST' });
                      loadData();
                    }}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      ev.joinedByMe ? 'bg-white/10 text-white hover:bg-rose-500/20' : 'bg-emerald-400 text-slate-950'
                    }`}
                  >
                    {ev.joinedByMe ? 'Leave' : 'Join'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {evtModal && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch(`/api/communities/${community.id}/events`, {
                  method: 'POST',
                  body: JSON.stringify({ title: evtTitle, description: evtDesc, eventDate: evtDate, eventTime: evtTime, linkedChannelId: evtChannel || null }),
                });
                setEvtModal(false);
                setEvtTitle('');
                setEvtDesc('');
                loadData();
              }}
              className="w-full max-w-md rounded-2xl border border-white/15 bg-[#090e1c]/95 p-6 space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">New Community Event</h3>
                <button type="button" onClick={() => setEvtModal(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
              </div>
              <input required value={evtTitle} onChange={(e) => setEvtTitle(e.target.value)} placeholder="Event name" className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white" />
              <textarea rows={2} value={evtDesc} onChange={(e) => setEvtDesc(e.target.value)} placeholder="Description" className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white" />
              <div className="grid grid-cols-2 gap-2">
                <input type="date" required value={evtDate} onChange={(e) => setEvtDate(e.target.value)} className="px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white" />
                <input type="time" required value={evtTime} onChange={(e) => setEvtTime(e.target.value)} className="px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white" />
              </div>
              <select value={evtChannel} onChange={(e) => setEvtChannel(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white">
                <option value="" className="bg-slate-900">Optional linked voice/video room</option>
                {voiceChannels.map((c) => (
                  <option key={c.id} value={c.id} className="bg-slate-900">{c.name}</option>
                ))}
              </select>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer">
                Publish Event
              </button>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (subView === 'knowledge') {
    const filtered = knowledge.filter(
      (k) =>
        k.title.toLowerCase().includes(knowSearch.toLowerCase()) ||
        k.content.toLowerCase().includes(knowSearch.toLowerCase()) ||
        k.category.toLowerCase().includes(knowSearch.toLowerCase())
    );

    return (
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-emerald-400" />
              Community Knowledge & Milestones
            </h2>
            <p className="text-xs text-slate-400">Persistent guides, rules, FAQs, and unlocked community achievements.</p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={() => setKnowModal(true)}
              className="px-3.5 py-2 rounded-xl bg-emerald-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Entry
            </button>
          )}
        </div>

        {/* Achievements Strip */}
        {achievements.length > 0 && (
          <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] space-y-2.5">
            <div className="text-xs font-semibold text-slate-300 flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-300" />
              Unlocked Community Milestones
            </div>
            <div className="flex flex-wrap gap-3">
              {achievements.map((a) => (
                <div key={a.id} className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 flex items-center gap-2.5">
                  <span className="text-xl">{a.icon}</span>
                  <div>
                    <div className="text-xs font-medium text-white">{a.title}</div>
                    <div className="text-[11px] text-slate-400">{a.description}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Rules Card */}
        <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.03] space-y-2">
          <div className="text-xs font-semibold text-emerald-300">Community Rules</div>
          <p className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">{community.rules}</p>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={knowSearch}
            onChange={(e) => setKnowSearch(e.target.value)}
            placeholder="Search guides, FAQs, links..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white focus:outline-none"
          />
        </div>

        <div className="space-y-3">
          {filtered.map((entry) => (
            <div key={entry.id} className="p-5 rounded-2xl border border-white/10 bg-white/[0.03] space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] text-emerald-300 font-medium">{entry.category}</span>
                  <h3 className="text-sm font-semibold text-white">{entry.title}</h3>
                </div>
                {canManage && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/knowledge/${entry.id}`, { method: 'DELETE' });
                      loadData();
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">{entry.content}</p>
              {entry.link_url && (
                <a href={entry.link_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:underline">
                  <ExternalLink className="w-3 h-3" /> Open reference
                </a>
              )}
            </div>
          ))}
        </div>

        {knowModal && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch(`/api/communities/${community.id}/knowledge`, {
                  method: 'POST',
                  body: JSON.stringify({ category: knowCat, title: knowTitle, content: knowContent, linkUrl: knowLink }),
                });
                setKnowModal(false);
                setKnowTitle('');
                setKnowContent('');
                setKnowLink('');
                loadData();
              }}
              className="w-full max-w-md rounded-2xl border border-white/15 bg-[#090e1c]/95 p-6 space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Add Knowledge Entry</h3>
                <button type="button" onClick={() => setKnowModal(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
              </div>
              <select value={knowCat} onChange={(e) => setKnowCat(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white">
                <option value="Guide" className="bg-slate-900">Guide</option>
                <option value="FAQ" className="bg-slate-900">FAQ</option>
                <option value="Announcement" className="bg-slate-900">Announcement</option>
                <option value="Links" className="bg-slate-900">Important Links</option>
              </select>
              <input required value={knowTitle} onChange={(e) => setKnowTitle(e.target.value)} placeholder="Title" className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white" />
              <textarea required rows={4} value={knowContent} onChange={(e) => setKnowContent(e.target.value)} placeholder="Content..." className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white" />
              <input value={knowLink} onChange={(e) => setKnowLink(e.target.value)} placeholder="Optional URL (https://...)" className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white" />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer">Save Entry</button>
            </form>
          </div>
        )}
      </div>
    );
  }

  // Mini-Games SubView
  const activeGame = games[0] || null;
  const startGame = async (gameType: string) => {
    setGameError(null);
    setChessSelected(null);
    await apiFetch(`/api/communities/${community.id}/games/start`, {
      method: 'POST',
      body: JSON.stringify({ gameType }),
    });
    loadData();
  };

  const makeMove = async (gameId: string, payload: any) => {
    setGameError(null);
    try {
      await apiFetch(`/api/games/${gameId}/move`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setChessSelected(null);
      loadData();
    } catch (err: any) {
      setGameError(err.message || 'Move could not be played.');
    }
  };

  const CHESS_GLYPHS: Record<string, string> = {
    wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
    bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟',
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Gamepad2 className="w-5 h-5 text-emerald-400" />
            Community Mini-Games
          </h2>
          <p className="text-xs text-slate-400">Play shared live games inside {community.name}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'chess', label: 'Chess' },
            { id: 'tic_tac_toe', label: 'Tic-Tac-Toe' },
            { id: 'connect_four', label: 'Connect Four' },
            { id: 'trivia', label: 'Aurora Trivia' },
            { id: 'word_guess', label: 'Word Guess' },
          ].map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => startGame(g.id)}
              className="px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-emerald-400 hover:text-slate-950 text-xs font-medium text-white transition-colors cursor-pointer"
            >
              New {g.label}
            </button>
          ))}
        </div>
      </div>

      {gameError && (
        <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 flex items-center justify-between">
          <span>{gameError}</span>
          <button type="button" onClick={() => setGameError(null)} className="text-rose-300 hover:text-white cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 p-6 rounded-2xl border border-white/10 bg-white/[0.03] flex flex-col items-center justify-center min-h-[320px]">
          {!activeGame ? (
            <p className="text-xs text-slate-400">Launch a game above to play with community members.</p>
          ) : activeGame.game_type === 'tic_tac_toe' ? (
            <div className="space-y-4 text-center">
              <div className="text-xs font-medium text-emerald-300">
                {activeGame.status === 'active'
                  ? `Turn: ${activeGame.state.turn}`
                  : activeGame.status === 'draw'
                  ? 'Draw match'
                  : `Winner: ${activeGame.state.winnerSymbol}`}
              </div>
              <div className="grid grid-cols-3 gap-2 w-56 mx-auto">
                {activeGame.state.board.map((cell: string | null, idx: number) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => makeMove(activeGame.id, { index: idx })}
                    className="h-16 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] text-xl font-bold text-white cursor-pointer"
                  >
                    {cell || ''}
                  </button>
                ))}
              </div>
            </div>
          ) : activeGame.game_type === 'connect_four' ? (
            <div className="space-y-3 text-center">
              <div className="text-xs font-medium text-emerald-300">
                {activeGame.status === 'active'
                  ? `Turn: ${activeGame.state.turn === 'R' ? 'Emerald' : 'Indigo'}`
                  : `Winner: ${activeGame.state.winnerSymbol === 'R' ? 'Emerald' : 'Indigo'}`}
              </div>
              <div className="grid grid-cols-7 gap-1.5 p-3 rounded-2xl bg-black/40 border border-white/10">
                {activeGame.state.grid.map((row: (string | null)[], rIdx: number) =>
                  row.map((cell, cIdx) => (
                    <button
                      key={`${rIdx}-${cIdx}`}
                      type="button"
                      onClick={() => makeMove(activeGame.id, { col: cIdx })}
                      className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-white/10 cursor-pointer ${
                        cell === 'R' ? 'bg-emerald-400' : cell === 'Y' ? 'bg-indigo-400' : 'bg-white/[0.04] hover:bg-white/[0.12]'
                      }`}
                    />
                  ))
                )}
              </div>
            </div>
          ) : activeGame.game_type === 'chess' ? (
            <div className="w-full space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-medium text-emerald-300">
                  {activeGame.status === 'active'
                    ? `Turn: ${activeGame.state.turn === 'w' ? 'White' : 'Black'}${
                        activeGame.state.inCheck ? ` · ${activeGame.state.inCheck === 'w' ? 'White' : 'Black'} in Check!` : ''
                      }`
                    : activeGame.status === 'draw'
                    ? 'Stalemate / Draw'
                    : `Winner: ${activeGame.state.winnerColor === 'w' ? 'White' : 'Black'} (+25 pts)`}
                </div>
                {activeGame.status === 'active' && (
                  <button
                    type="button"
                    onClick={() => makeMove(activeGame.id, { resign: true })}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-[11px] cursor-pointer"
                  >
                    Resign
                  </button>
                )}
              </div>

              <div className="flex flex-col md:flex-row items-center md:items-start justify-center gap-5">
                <div className="grid grid-cols-8 border border-white/20 rounded-xl overflow-hidden shadow-xl">
                  {(activeGame.state.board as (string | null)[][]).map((row, rIdx) =>
                    row.map((piece, cIdx) => {
                      const dark = (rIdx + cIdx) % 2 === 1;
                      const isSel = chessSelected?.row === rIdx && chessSelected?.col === cIdx;
                      const isLast =
                        activeGame.state.lastMove &&
                        ((activeGame.state.lastMove.fromRow === rIdx && activeGame.state.lastMove.fromCol === cIdx) ||
                          (activeGame.state.lastMove.toRow === rIdx && activeGame.state.lastMove.toCol === cIdx));
                      return (
                        <button
                          key={`${rIdx}-${cIdx}`}
                          type="button"
                          onClick={() => {
                            if (activeGame.status !== 'active') return;
                            if (!chessSelected) {
                              if (piece && piece[0] === activeGame.state.turn) {
                                setChessSelected({ row: rIdx, col: cIdx });
                              }
                            } else if (chessSelected.row === rIdx && chessSelected.col === cIdx) {
                              setChessSelected(null);
                            } else if (piece && piece[0] === activeGame.state.turn) {
                              setChessSelected({ row: rIdx, col: cIdx });
                            } else {
                              makeMove(activeGame.id, {
                                fromRow: chessSelected.row,
                                fromCol: chessSelected.col,
                                toRow: rIdx,
                                toCol: cIdx,
                              });
                            }
                          }}
                          className={`w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center text-xl sm:text-2xl select-none cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-emerald-400/45 ring-2 ring-inset ring-emerald-300'
                              : isLast
                              ? 'bg-indigo-400/25'
                              : dark
                              ? 'bg-slate-800/85 hover:bg-slate-700/85'
                              : 'bg-slate-600/45 hover:bg-slate-500/50'
                          } ${piece?.startsWith('w') ? 'text-white drop-shadow' : 'text-slate-950 drop-shadow-[0_1px_1px_rgba(255,255,255,0.45)]'}`}
                        >
                          {piece ? CHESS_GLYPHS[piece] || '' : ''}
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="w-full md:w-44 space-y-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-black/30 border border-white/10">
                    <div className="text-[10px] font-semibold text-slate-400 mb-1">CAPTURED</div>
                    <div className="text-sm leading-snug text-white">
                      {(activeGame.state.captured?.w || []).map((p: string) => CHESS_GLYPHS[p]).join(' ') || '—'}
                    </div>
                    <div className="text-sm leading-snug text-slate-300 mt-1">
                      {(activeGame.state.captured?.b || []).map((p: string) => CHESS_GLYPHS[p]).join(' ') || '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/30 border border-white/10 max-h-40 overflow-y-auto">
                    <div className="text-[10px] font-semibold text-slate-400 mb-1">MOVES</div>
                    <div className="font-mono text-[11px] text-slate-300 flex flex-wrap gap-1.5">
                      {(activeGame.state.moveHistory || []).length === 0
                        ? 'Select a piece to move'
                        : activeGame.state.moveHistory.map((mv: string, i: number) => (
                            <span key={i}>{i + 1}.{mv}</span>
                          ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : activeGame.game_type === 'trivia' ? (
            <div className="w-full max-w-lg space-y-4">
              <div className="text-sm font-semibold text-white">{activeGame.state.question}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {activeGame.state.options.map((opt: string, idx: number) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => makeMove(activeGame.id, { choice: idx })}
                    className={`p-3 rounded-xl border text-left text-xs transition-colors cursor-pointer ${
                      activeGame.status !== 'active' && idx === activeGame.state.answerIndex
                        ? 'border-emerald-400 bg-emerald-400/20 text-white'
                        : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.09] text-slate-200'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
              {activeGame.status === 'finished' && (
                <div className="text-xs text-emerald-300">Correct answer found! +25 leaderboard points awarded.</div>
              )}
            </div>
          ) : (
            <div className="space-y-4 text-center">
              <div className="font-mono text-2xl tracking-[0.4em] text-white">
                {activeGame.state.word
                  .split('')
                  .map((ch: string) => (activeGame.state.guessed.includes(ch) || activeGame.status !== 'active' ? ch : '_'))
                  .join(' ')}
              </div>
              <div className="text-xs text-slate-400">
                Mistakes: {activeGame.state.wrongCount} / {activeGame.state.maxWrong} · Guessed: {activeGame.state.guessed.join(', ') || 'none'}
              </div>
              {activeGame.status === 'active' ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (wordLetter.trim()) {
                      makeMove(activeGame.id, { letter: wordLetter.trim() });
                      setWordLetter('');
                    }
                  }}
                  className="flex justify-center gap-2"
                >
                  <input
                    maxLength={1}
                    value={wordLetter}
                    onChange={(e) => setWordLetter(e.target.value)}
                    placeholder="A-Z"
                    className="w-16 text-center px-3 py-2 rounded-xl bg-white/[0.06] border border-white/15 text-sm uppercase text-white"
                  />
                  <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer">
                    Guess
                  </button>
                </form>
              ) : (
                <div className="text-xs text-emerald-300">
                  {activeGame.status === 'finished' ? 'Word solved! +25 points.' : `Out of guesses — word was ${activeGame.state.word}.`}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Community Leaderboard */}
        <div className="lg:col-span-4 p-5 rounded-2xl border border-white/10 bg-white/[0.03] space-y-3">
          <div className="text-xs font-semibold text-white flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-300" />
            Community Leaderboard
          </div>
          {leaderboard.length === 0 ? (
            <p className="text-xs text-slate-400">Win any community game to appear here.</p>
          ) : (
            <div className="space-y-2">
              {leaderboard.map((row, idx) => (
                <div key={`${row.user_id}-${row.game_type}`} className="flex items-center justify-between text-xs py-1.5 border-b border-white/[0.06]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-slate-400 w-4">{idx + 1}.</span>
                    <span className="text-white truncate">{row.display_name}</span>
                  </div>
                  <span className="font-mono text-emerald-300 tabular-nums">{row.points} pts</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface CommunitySettingsModalProps {
  community: Community;
  onClose: () => void;
  onSaved: () => void;
}

export const CommunitySettingsModal: React.FC<CommunitySettingsModalProps> = ({ community, onClose, onSaved }) => {
  const [name, setName] = useState(community.name);
  const [description, setDescription] = useState(community.description);
  const [accentColor, setAccentColor] = useState(community.accent_color);
  const [welcomeMessage, setWelcomeMessage] = useState(community.welcome_message);
  const [rules, setRules] = useState(community.rules);
  const [iconUrl, setIconUrl] = useState(community.icon_url);
  const [bannerUrl, setBannerUrl] = useState(community.banner_url);
  const [effectsEnabled, setEffectsEnabled] = useState(Boolean(community.message_effects_enabled));
  const [gamesEnabled, setGamesEnabled] = useState(Boolean(community.games_enabled));
  const [aiAssistantEnabled, setAiAssistantEnabled] = useState(Boolean(community.ai_assistant_enabled));
  const [emojisText, setEmojisText] = useState((community.customEmojis || []).join(' '));
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch(`/api/communities/${community.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name,
          description,
          accent_color: accentColor,
          welcome_message: welcomeMessage,
          rules,
          icon_url: iconUrl,
          banner_url: bannerUrl,
          message_effects_enabled: effectsEnabled,
          games_enabled: gamesEnabled,
          ai_assistant_enabled: aiAssistantEnabled,
          customEmojis: emojisText.split(/\s+/).filter(Boolean),
        }),
      });
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <form onSubmit={handleSave} className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#090e1c]/95 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h3 className="text-base font-semibold text-white">Community Personalization</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Community Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white" />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Accent Color</label>
            <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="w-full h-9 rounded-xl bg-transparent cursor-pointer" />
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1">Description</label>
          <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="px-3 py-2 rounded-xl border border-white/10 bg-white/[0.04] text-xs text-slate-200 text-center cursor-pointer">
            Update PFP
            <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const u = await uploadFile(f); setIconUrl(u.fileUrl); } }} />
          </label>
          <label className="px-3 py-2 rounded-xl border border-white/10 bg-white/[0.04] text-xs text-slate-200 text-center cursor-pointer">
            Update Banner
            <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const u = await uploadFile(f); setBannerUrl(u.fileUrl); } }} />
          </label>
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1">Welcome Message</label>
          <input value={welcomeMessage} onChange={(e) => setWelcomeMessage(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white" />
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1">Rules</label>
          <textarea rows={3} value={rules} onChange={(e) => setRules(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white" />
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1">Custom Emojis (space separated)</label>
          <input value={emojisText} onChange={(e) => setEmojisText(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white" />
        </div>

        <div className="space-y-2 text-xs text-slate-200">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={effectsEnabled} onChange={(e) => setEffectsEnabled(e.target.checked)} />
            Enable subtle message trigger effects (e.g. "happy birthday", "aurora")
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={gamesEnabled} onChange={(e) => setGamesEnabled(e.target.checked)} />
            Enable Community Mini-Games
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={aiAssistantEnabled} onChange={(e) => setAiAssistantEnabled(e.target.checked)} />
            Enable optional NexusAI Community Assistant
          </label>
        </div>

        <button type="submit" disabled={saving} className="w-full py-2.5 rounded-xl bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer">
          {saving ? 'Saving...' : 'Save Community Settings'}
        </button>
      </form>
    </div>
  );
};
