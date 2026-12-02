import React, { useState } from 'react';
import { Home, Plus, Compass, X, Users, MessageCircle, Sparkles, User as UserIcon, Hash, Music } from 'lucide-react';
import { apiFetch, uploadFile } from '../../utils/api.ts';
import type { Community } from '../../types/index.ts';

interface SidebarCommunitiesProps {
  communities: Community[];
  discover: any[];
  activeMode: 'home' | 'community' | 'music';
  activeCommunityId: string | null;
  onSelectHome: () => void;
  onSelectCommunity: (id: string) => void;
  onSelectMusic: () => void;
  isMusicPlaying?: boolean;
  onCommunitiesChanged: (selectCommunityId?: string) => void;
}

export const SidebarCommunities: React.FC<SidebarCommunitiesProps> = ({
  communities,
  discover,
  activeMode,
  activeCommunityId,
  onSelectHome,
  onSelectCommunity,
  onSelectMusic,
  isMusicPlaying = false,
  onCommunitiesChanged,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [tab, setTab] = useState<'create' | 'join' | 'discover'>('create');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [accentColor, setAccentColor] = useState('#34d399');
  const [rules, setRules] = useState('Be respectful, protect privacy, and keep the atmosphere calm.');
  const [inviteCode, setInviteCode] = useState('');
  const [iconUrl, setIconUrl] = useState('/src/assets/images/avatar_architect.jpg');
  const [bannerUrl, setBannerUrl] = useState('/src/assets/images/community_observatory.jpg');
  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>, target: 'icon' | 'banner') => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const up = await uploadFile(file);
      if (target === 'icon') setIconUrl(up.fileUrl);
      else setBannerUrl(up.fileUrl);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ id: string }>('/api/communities', {
        method: 'POST',
        body: JSON.stringify({ name, description, accentColor, rules, inviteCode, iconUrl, bannerUrl }),
      });
      setModalOpen(false);
      setName('');
      setDescription('');
      setInviteCode('');
      onCommunitiesChanged(res.id);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async (codeOrId: { inviteCode?: string; communityId?: string }) => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ communityId: string }>('/api/communities/join', {
        method: 'POST',
        body: JSON.stringify(codeOrId),
      });
      setModalOpen(false);
      setJoinCode('');
      onCommunitiesChanged(res.communityId);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <nav
        aria-label="Communities"
        className="hidden md:flex flex-col items-center w-[72px] shrink-0 py-3 gap-2.5 border-r border-white/[0.08] bg-[#060a16]/75 backdrop-blur-xl justify-between"
      >
        <div className="flex flex-col items-center gap-2.5 overflow-y-auto w-full px-2">
          <button
            type="button"
            onClick={onSelectHome}
            title="Home Hub & Direct Messages"
            aria-label="Home Hub and Direct Messages"
            className={`w-12 h-12 shrink-0 rounded-2xl flex items-center justify-center transition-all cursor-pointer ${
              activeMode === 'home'
                ? 'bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/20'
                : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.12] hover:text-white'
            }`}
          >
            <Home className="w-5 h-5" />
          </button>

          <div className="w-8 h-px bg-white/10 my-0.5 shrink-0" />

          {communities.map((c) => {
            const isActive = activeMode === 'community' && activeCommunityId === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectCommunity(c.id)}
                title={c.name}
                aria-label={c.name}
                className={`relative w-12 h-12 shrink-0 rounded-2xl overflow-hidden transition-all cursor-pointer border ${
                  isActive ? 'scale-105 border-white/60 shadow-lg' : 'border-white/10 opacity-80 hover:opacity-100 hover:rounded-xl'
                }`}
                style={isActive ? { boxShadow: `0 0 0 2px ${c.accent_color}` } : undefined}
              >
                {c.icon_url ? (
                  <img src={c.icon_url} alt={c.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full bg-slate-800 flex items-center justify-center text-sm font-semibold text-white">
                    {c.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => { setTab('create'); setModalOpen(true); setError(null); }}
            title="Create or Join Community"
            aria-label="Create or Join Community"
            className="w-12 h-12 shrink-0 rounded-2xl bg-white/[0.04] hover:bg-emerald-400/20 border border-dashed border-white/20 text-emerald-300 flex items-center justify-center transition-colors cursor-pointer"
          >
            <Plus className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => { setTab('discover'); setModalOpen(true); setError(null); }}
            title="Discover Communities"
            aria-label="Discover Communities"
            className="w-12 h-12 shrink-0 rounded-2xl bg-white/[0.04] hover:bg-white/[0.1] text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
          >
            <Compass className="w-5 h-5" />
          </button>
        </div>

        {/* Permanent Bottom-Left Music Button */}
        <div className="pt-2 border-t border-white/[0.08] w-full flex flex-col items-center shrink-0">
          <button
            type="button"
            onClick={onSelectMusic}
            title="My Music Profile"
            aria-label="My Music Profile"
            className={`relative w-12 h-12 rounded-2xl flex items-center justify-center transition-all cursor-pointer ${
              activeMode === 'music'
                ? 'bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/25'
                : 'bg-white/[0.06] text-emerald-300 hover:bg-white/[0.12] hover:text-white'
            }`}
          >
            <Music className="w-5 h-5" />
            {isMusicPlaying && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />
            )}
          </button>
        </div>
      </nav>

      {/* Create / Join / Discover Community Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#090e1c]/95 backdrop-blur-2xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
              <h2 className="text-lg font-semibold text-white">Communities</h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] mb-4">
              {(['create', 'join', 'discover'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => { setTab(t); setError(null); }}
                  className={`flex-1 py-2 text-xs font-medium rounded-lg capitalize transition-colors cursor-pointer ${
                    tab === t ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {error && <div className="mb-3 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">{error}</div>}

            {tab === 'create' && (
              <form onSubmit={handleCreate} className="space-y-3.5">
                <p className="text-xs text-slate-400">Every member can create a community with full features — no tiers or paywalls.</p>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Community Name</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Borealis Sound Sanctuary"
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white focus:outline-none focus:border-emerald-400/60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="What gathers people here?"
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Custom Invite Code</label>
                    <input
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      placeholder="AURORA-SKY"
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs font-mono text-white uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Accent Color</label>
                    <input
                      type="color"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      className="w-full h-9 rounded-xl bg-transparent cursor-pointer"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="px-3 py-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-xs text-slate-200 text-center cursor-pointer">
                    Upload Community PFP
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUpload(e, 'icon')} />
                  </label>
                  <label className="px-3 py-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-xs text-slate-200 text-center cursor-pointer">
                    Upload Banner
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUpload(e, 'banner')} />
                  </label>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Rules</label>
                  <textarea
                    rows={2}
                    value={rules}
                    onChange={(e) => setRules(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-sm cursor-pointer"
                >
                  {loading ? 'Creating...' : 'Create Community'}
                </button>
              </form>
            )}

            {tab === 'join' && (
              <div className="space-y-3">
                <label className="block text-xs font-medium text-slate-300">Enter Invite Code</label>
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="e.g. AETHER-NIGHT"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm font-mono uppercase text-white"
                />
                <button
                  type="button"
                  disabled={loading || !joinCode.trim()}
                  onClick={() => handleJoin({ inviteCode: joinCode.trim() })}
                  className="w-full py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-sm cursor-pointer disabled:opacity-50"
                >
                  Join Community
                </button>
              </div>
            )}

            {tab === 'discover' && (
              <div className="space-y-2.5">
                {discover.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">You have already joined all public communities.</p>
                ) : (
                  discover.map((d) => (
                    <div key={d.id} className="p-3 rounded-xl border border-white/10 bg-white/[0.03] flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <img src={d.icon_url || '/src/assets/images/avatar_architect.jpg'} alt={d.name} referrerPolicy="no-referrer" className="w-10 h-10 rounded-xl object-cover shrink-0" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-white truncate">{d.name}</div>
                          <div className="text-xs text-slate-400 truncate">{d.description}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleJoin({ communityId: d.id })}
                        className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        Join
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};

interface MobileBottomNavProps {
  mobilePane: 'nav' | 'chat' | 'members' | 'stories' | 'music';
  onChangePane: (pane: 'nav' | 'chat' | 'members' | 'stories' | 'music') => void;
  onOpenSettings: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ mobilePane, onChangePane, onOpenSettings }) => {
  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 h-14 z-40 border-t border-white/10 bg-[#070b17]/95 backdrop-blur-xl grid grid-cols-6 items-center">
      <button
        type="button"
        onClick={() => onChangePane('nav')}
        className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] ${
          mobilePane === 'nav' ? 'text-emerald-400' : 'text-slate-400'
        }`}
      >
        <Hash className="w-4 h-4" />
        <span>Spaces</span>
      </button>
      <button
        type="button"
        onClick={() => onChangePane('chat')}
        className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] ${
          mobilePane === 'chat' ? 'text-emerald-400' : 'text-slate-400'
        }`}
      >
        <MessageCircle className="w-4 h-4" />
        <span>Chat</span>
      </button>
      <button
        type="button"
        onClick={() => onChangePane('stories')}
        className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] ${
          mobilePane === 'stories' ? 'text-emerald-400' : 'text-slate-400'
        }`}
      >
        <Sparkles className="w-4 h-4" />
        <span>Stories</span>
      </button>
      <button
        type="button"
        onClick={() => onChangePane('music')}
        className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] ${
          mobilePane === 'music' ? 'text-emerald-400' : 'text-slate-400'
        }`}
      >
        <Music className="w-4 h-4" />
        <span>Music</span>
      </button>
      <button
        type="button"
        onClick={() => onChangePane('members')}
        className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] ${
          mobilePane === 'members' ? 'text-emerald-400' : 'text-slate-400'
        }`}
      >
        <Users className="w-4 h-4" />
        <span>Members</span>
      </button>
      <button
        type="button"
        onClick={onOpenSettings}
        className="h-full flex flex-col items-center justify-center gap-0.5 text-[10px] text-slate-400"
      >
        <UserIcon className="w-4 h-4" />
        <span>Profile</span>
      </button>
    </nav>
  );
};
