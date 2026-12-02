import React, { useState } from 'react';
import {
  Hash,
  Volume2,
  Video,
  Plus,
  Users,
  Calendar,
  BookOpen,
  Gamepad2,
  Settings,
  UserPlus,
  Check,
  X,
  Ban,
  Copy,
  MessageSquare,
  Search,
  Bell,
  Home,
} from 'lucide-react';
import { apiFetch } from '../../utils/api.ts';
import type { Community, UserAccount, UserProfile, PresenceState } from '../../types/index.ts';

interface ChannelSidebarProps {
  mode: 'home' | 'community' | 'music';
  user: UserAccount;
  profile: UserProfile;
  community: Community | null;
  communities: Community[];
  activeChannelId: string | null;
  communitySubView: 'chat' | 'events' | 'knowledge' | 'games';
  dms: any[];
  groups: any[];
  friendships: any[];
  activeDmId: string | null;
  activeGroupId: string | null;
  onSelectHomeHub?: () => void;
  onSelectChannel: (channelId: string) => void;
  onSelectCommunitySubView: (view: 'chat' | 'events' | 'knowledge' | 'games') => void;
  onSelectDm: (dmId: string) => void;
  onSelectGroup: (groupId: string) => void;
  onSelectCommunityMobile: (commId: string) => void;
  onOpenCommunitySettings: () => void;
  onOpenUserCard: (userId: string) => void;
  onOpenSettings: () => void;
  onRefreshSocial: () => void;
  onRefreshCommunities: () => void;
  onPresenceChange: (presence: PresenceState) => void;
  showUtilityIcons?: boolean;
  unreadNotifications?: number;
  onOpenSearch?: () => void;
  onOpenNotifications?: () => void;
}

const PRESENCE_DOT: Record<string, string> = {
  online: 'bg-emerald-400',
  idle: 'bg-amber-400',
  dnd: 'bg-rose-400',
  offline: 'bg-slate-500',
  invisible: 'bg-indigo-400',
};

export const ChannelSidebar: React.FC<ChannelSidebarProps> = ({
  mode,
  user,
  profile,
  community,
  communities,
  activeChannelId,
  communitySubView,
  dms,
  groups,
  friendships,
  activeDmId,
  activeGroupId,
  onSelectHomeHub,
  onSelectChannel,
  onSelectCommunitySubView,
  onSelectDm,
  onSelectGroup,
  onSelectCommunityMobile,
  onOpenCommunitySettings,
  onOpenUserCard,
  onOpenSettings,
  onRefreshSocial,
  onRefreshCommunities,
  onPresenceChange,
  showUtilityIcons = false,
  unreadNotifications = 0,
  onOpenSearch,
  onOpenNotifications,
}) => {
  const [homeTab, setHomeTab] = useState<'dms' | 'friends'>('dms');
  const [friendUsername, setFriendUsername] = useState('');
  const [friendMsg, setFriendMsg] = useState<string | null>(null);
  const [newChannelOpen, setNewChannelOpen] = useState(false);
  const [chName, setChName] = useState('');
  const [chCategory, setChCategory] = useState('GENERAL');
  const [chType, setChType] = useState<'text' | 'voice' | 'video'>('text');

  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [grpName, setGrpName] = useState('');
  const [grpDesc, setGrpDesc] = useState('');
  const [grpSelected, setGrpSelected] = useState<string[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);

  const acceptedFriends = friendships.filter((f) => f.status === 'accepted');
  const pendingIncoming = friendships.filter((f) => f.status === 'pending' && f.direction === 'incoming');
  const blockedList = friendships.filter((f) => f.status === 'blocked' && f.direction === 'outgoing');

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    setFriendMsg(null);
    try {
      await apiFetch('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ username: friendUsername.trim() }),
      });
      setFriendUsername('');
      setFriendMsg('Friend request sent.');
      onRefreshSocial();
    } catch (err: any) {
      setFriendMsg(err.message);
    }
  };

  const handleOpenDm = async (targetUserId: string) => {
    try {
      const res = await apiFetch<{ id: string }>('/api/dms/open', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      onRefreshSocial();
      onSelectDm(res.id);
    } catch (err: any) {
      setFriendMsg(err.message);
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!community) return;
    try {
      const res = await apiFetch<{ id: string }>(`/api/communities/${community.id}/channels`, {
        method: 'POST',
        body: JSON.stringify({ name: chName, category: chCategory, type: chType }),
      });
      setNewChannelOpen(false);
      setChName('');
      onRefreshCommunities();
      onSelectChannel(res.id);
    } catch (err: any) {
      setFriendMsg(err.message);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ id: string }>('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ name: grpName, description: grpDesc, memberIds: grpSelected }),
      });
      setNewGroupOpen(false);
      setGrpName('');
      setGrpDesc('');
      setGrpSelected([]);
      onRefreshSocial();
      onSelectGroup(res.id);
    } catch (err: any) {
      setFriendMsg(err.message);
    }
  };

  const groupedChannels = community
    ? community.channels.reduce((acc, ch) => {
        const cat = ch.category || 'GENERAL';
        if (!acc[cat]) acc[cat] = [];
        acc[cat].push(ch);
        return acc;
      }, {} as Record<string, typeof community.channels>)
    : {};

  const canManageComm = Boolean(community && (community.owner_id === user.id || community.my_is_moderator || user.role === 'admin'));

  return (
    <aside className="w-full md:w-[260px] shrink-0 border-r border-white/[0.08] bg-[#070c1a]/65 backdrop-blur-xl flex flex-col h-full overflow-hidden">
      {/* Mobile Quick Community Switcher */}
      <div className="md:hidden flex items-center gap-2 px-3 py-2 border-b border-white/[0.08] overflow-x-auto shrink-0">
        <button
          type="button"
          onClick={() => onSelectCommunityMobile('home')}
          className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap ${
            mode === 'home' ? 'bg-emerald-400 text-slate-950 font-semibold' : 'bg-white/[0.06] text-slate-300'
          }`}
        >
          Home
        </button>
        {communities.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onSelectCommunityMobile(c.id)}
            className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap ${
              mode === 'community' && community?.id === c.id ? 'bg-white/15 text-white font-semibold' : 'bg-white/[0.06] text-slate-300'
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {mode === 'home' ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="p-3 border-b border-white/[0.08] space-y-2">
            {onSelectHomeHub && (
              <button
                type="button"
                onClick={onSelectHomeHub}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  !activeDmId && !activeGroupId
                    ? 'bg-emerald-400/15 border border-emerald-400/35 text-emerald-200'
                    : 'bg-white/[0.04] border border-white/10 text-slate-300 hover:bg-white/[0.08]'
                }`}
              >
                <Home className="w-3.5 h-3.5" />
                <span>Personal Home Hub</span>
              </button>
            )}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setHomeTab('dms')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  homeTab === 'dms' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Messages
              </button>
              <button
                type="button"
                onClick={() => setHomeTab('friends')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  homeTab === 'friends' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Friends {pendingIncoming.length > 0 ? `(${pendingIncoming.length})` : ''}
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            {homeTab === 'dms' ? (
              <>
                <div>
                  <div className="flex items-center justify-between px-1 mb-2">
                    <span className="text-[11px] font-semibold tracking-wide text-slate-400">DIRECT MESSAGES</span>
                  </div>
                  {dms.length === 0 ? (
                    <p className="text-xs text-slate-500 px-2">Add a friend or click any member to start a DM.</p>
                  ) : (
                    <div className="space-y-1">
                      {dms.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => onSelectDm(d.id)}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                            activeDmId === d.id ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/[0.05]'
                          }`}
                        >
                          <div className="relative shrink-0">
                            <img
                              src={d.peer?.avatar_url || '/src/assets/images/avatar_voyager.jpg'}
                              alt={d.peer?.display_name || 'User'}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover"
                            />
                            <span className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#070c1a] ${PRESENCE_DOT[d.peer?.presence || 'offline']}`} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium truncate">{d.peer?.display_name || 'Unknown'}</div>
                            <div className="text-[11px] text-slate-400 truncate">@{d.peer?.username}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between px-1 mb-2">
                    <span className="text-[11px] font-semibold tracking-wide text-slate-400">GROUP CHATS</span>
                    <button
                      type="button"
                      onClick={() => setNewGroupOpen(true)}
                      aria-label="Create Group DM"
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  {groups.length === 0 ? (
                    <p className="text-xs text-slate-500 px-2">No group chats yet.</p>
                  ) : (
                    <div className="space-y-1">
                      {groups.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => onSelectGroup(g.id)}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                            activeGroupId === g.id ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/[0.05]'
                          }`}
                        >
                          <img
                            src={g.avatar_url || '/src/assets/images/avatar_nexus_ai.jpg'}
                            alt={g.name}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-xl object-cover shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium truncate">{g.name}</div>
                            <div className="text-[11px] text-slate-400 truncate">{g.members?.length || 1} members</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="space-y-4">
                <form onSubmit={handleAddFriend} className="space-y-2">
                  <label className="block text-[11px] font-semibold text-slate-400">ADD FRIEND BY USERNAME</label>
                  <div className="flex gap-1.5">
                    <input
                      value={friendUsername}
                      onChange={(e) => setFriendUsername(e.target.value)}
                      placeholder="username"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white/[0.05] border border-white/10 text-xs text-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Send Friend Request"
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {friendMsg && <p className="text-[11px] text-emerald-300">{friendMsg}</p>}
                </form>

                {pendingIncoming.length > 0 && (
                  <div>
                    <div className="text-[11px] font-semibold text-slate-400 mb-1.5">PENDING REQUESTS</div>
                    <div className="space-y-1.5">
                      {pendingIncoming.map((f) => (
                        <div key={f.id} className="p-2 rounded-xl bg-white/[0.04] flex items-center justify-between gap-2">
                          <span className="text-xs text-white truncate">{f.user.displayName}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/friends/${f.id}/accept`, { method: 'POST' });
                                onRefreshSocial();
                              }}
                              className="p-1 rounded-lg bg-emerald-400/20 text-emerald-300 hover:bg-emerald-400/30 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/friends/${f.id}/reject`, { method: 'POST' });
                                onRefreshSocial();
                              }}
                              className="p-1 rounded-lg bg-rose-400/20 text-rose-300 hover:bg-rose-400/30 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div className="text-[11px] font-semibold text-slate-400 mb-1.5">FRIENDS ({acceptedFriends.length})</div>
                  <div className="space-y-1">
                    {acceptedFriends.map((f) => (
                      <div key={f.id} className="flex items-center justify-between p-1.5 rounded-xl hover:bg-white/[0.04]">
                        <button
                          type="button"
                          onClick={() => onOpenUserCard(f.user.id)}
                          className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                        >
                          <div className="relative shrink-0">
                            <img src={f.user.avatarUrl} alt={f.user.displayName} referrerPolicy="no-referrer" className="w-7 h-7 rounded-full object-cover" />
                            <span className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ${PRESENCE_DOT[f.user.presence]}`} />
                          </div>
                          <span className="text-xs text-slate-200 truncate">{f.user.displayName}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenDm(f.user.id)}
                          title="Message Friend"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {blockedList.length > 0 && (
                  <div>
                    <div className="text-[11px] font-semibold text-slate-400 mb-1.5">BLOCKED ({blockedList.length})</div>
                    {blockedList.map((b) => (
                      <div key={b.id} className="flex items-center justify-between p-1.5 text-xs text-slate-400">
                        <span className="flex items-center gap-1.5 truncate"><Ban className="w-3 h-3 text-rose-400" /> {b.user.displayName}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/friends/unblock/${b.user.id}`, { method: 'POST' });
                            onRefreshSocial();
                          }}
                          className="text-[11px] text-emerald-400 hover:underline cursor-pointer"
                        >
                          Unblock
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : community ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Community Banner Header */}
          <div className="relative h-24 shrink-0 overflow-hidden border-b border-white/[0.08]">
            {community.banner_url && (
              <img
                src={community.banner_url}
                alt={community.name}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-70"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#070c1a] via-[#070c1a]/60 to-transparent" />
            <div className="relative z-10 h-full p-3 flex flex-col justify-end">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white truncate">{community.name}</h2>
                {canManageComm && (
                  <button
                    type="button"
                    onClick={onOpenCommunitySettings}
                    title="Community Settings"
                    className="p-1 rounded-lg bg-black/40 text-slate-200 hover:text-white cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-300 mt-0.5">
                <span>{community.memberCount} members</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(community.invite_code);
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-300 hover:text-emerald-200 cursor-pointer"
                >
                  <Copy className="w-2.5 h-2.5" />
                  <span>{copiedCode ? 'Copied' : community.invite_code}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Community Workspace Navigation */}
          <div className="grid grid-cols-4 gap-1 p-2 border-b border-white/[0.08]">
            {[
              { id: 'chat', label: 'Chat', icon: Hash },
              { id: 'events', label: 'Events', icon: Calendar },
              { id: 'knowledge', label: 'Wiki', icon: BookOpen },
              { id: 'games', label: 'Games', icon: Gamepad2 },
            ].map((item) => {
              const Icon = item.icon;
              const active = communitySubView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectCommunitySubView(item.id as any)}
                  className={`py-1.5 rounded-lg flex flex-col items-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                    active ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Channels List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            {Object.entries(groupedChannels).map(([cat, chList]) => (
              <div key={cat}>
                <div className="flex items-center justify-between px-1 mb-1">
                  <span className="text-[10px] font-semibold tracking-wider text-slate-400">{cat}</span>
                  {canManageComm && (
                    <button
                      type="button"
                      onClick={() => { setChCategory(cat); setNewChannelOpen(true); }}
                      aria-label={`Add channel in ${cat}`}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="space-y-0.5">
                  {chList.map((ch) => {
                    const isActive = communitySubView === 'chat' && activeChannelId === ch.id;
                    const Icon = ch.type === 'voice' ? Volume2 : ch.type === 'video' ? Video : Hash;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          onSelectCommunitySubView('chat');
                          onSelectChannel(ch.id);
                        }}
                        className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                          isActive ? 'bg-white/10 text-white font-medium' : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0 opacity-75" />
                        <span className="truncate">{ch.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center p-4 text-xs text-slate-400">
          Select or create a community.
        </div>
      )}

      {/* User Status Footer */}
      <div className="p-2.5 border-t border-white/[0.08] bg-black/25 flex items-center justify-between gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex items-center gap-2 min-w-0 flex-1 text-left hover:bg-white/[0.05] p-1 rounded-lg transition-colors cursor-pointer"
        >
          <div className="relative shrink-0">
            <img
              src={profile.avatar_url || '/src/assets/images/avatar_voyager.jpg'}
              alt={profile.display_name}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover"
            />
            <span className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#070c1a] ${PRESENCE_DOT[user.presence]}`} />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-white truncate">{profile.display_name}</div>
            <div className="text-[10px] text-slate-400 truncate capitalize">
              {user.presence === 'invisible' ? 'Invisible (Admin)' : user.presence}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {showUtilityIcons && onOpenSearch && (
            <button
              type="button"
              onClick={onOpenSearch}
              title="Search (⌘K)"
              aria-label="Search"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
            </button>
          )}
          {showUtilityIcons && onOpenNotifications && (
            <button
              type="button"
              onClick={onOpenNotifications}
              title="Notifications"
              aria-label="Notifications"
              className="relative p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-3.5 px-1 rounded-full bg-emerald-400 text-slate-950 font-mono text-[9px] font-bold flex items-center justify-center">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>
          )}
          <select
            aria-label="Presence Status"
            value={user.presence}
            onChange={(e) => onPresenceChange(e.target.value as PresenceState)}
            className="bg-white/[0.06] border border-white/10 rounded-lg px-1.5 py-1 text-[11px] text-slate-200 focus:outline-none cursor-pointer"
          >
            <option value="online" className="bg-slate-900">Online</option>
            <option value="idle" className="bg-slate-900">Idle</option>
            <option value="dnd" className="bg-slate-900">DND</option>
            <option value="offline" className="bg-slate-900">Offline</option>
            {user.role === 'admin' && <option value="invisible" className="bg-slate-900">Invisible</option>}
          </select>
        </div>
      </div>

      {/* Create Channel Modal */}
      {newChannelOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleCreateChannel} className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#090e1c]/95 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Create Channel</h3>
              <button type="button" onClick={() => setNewChannelOpen(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <input
              required
              value={chName}
              onChange={(e) => setChName(e.target.value)}
              placeholder="channel-name"
              className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <select value={chCategory} onChange={(e) => setChCategory(e.target.value)} className="px-2.5 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white">
                <option value="GENERAL" className="bg-slate-900">GENERAL</option>
                <option value="VOICE" className="bg-slate-900">VOICE</option>
                <option value="SPECIAL" className="bg-slate-900">SPECIAL</option>
              </select>
              <select value={chType} onChange={(e) => setChType(e.target.value as any)} className="px-2.5 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white">
                <option value="text" className="bg-slate-900">Text</option>
                <option value="voice" className="bg-slate-900">Voice Room</option>
                <option value="video" className="bg-slate-900">Video Room</option>
              </select>
            </div>
            <button type="submit" className="w-full py-2 rounded-xl bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer">
              Create Channel
            </button>
          </form>
        </div>
      )}

      {/* Create Group DM Modal */}
      {newGroupOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleCreateGroup} className="w-full max-w-md rounded-2xl border border-white/15 bg-[#090e1c]/95 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2"><Users className="w-4 h-4 text-emerald-400" /> New Group Conversation</h3>
              <button type="button" onClick={() => setNewGroupOpen(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <input
              required
              value={grpName}
              onChange={(e) => setGrpName(e.target.value)}
              placeholder="Group name"
              className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
            />
            <input
              value={grpDesc}
              onChange={(e) => setGrpDesc(e.target.value)}
              placeholder="Short description (optional)"
              className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
            />
            <div className="max-h-36 overflow-y-auto space-y-1">
              <div className="text-[11px] text-slate-400 mb-1">Invite Friends:</div>
              {acceptedFriends.map((f) => {
                const checked = grpSelected.includes(f.user.id);
                return (
                  <label key={f.user.id} className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white/[0.04] text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setGrpSelected((prev) => (checked ? prev.filter((x) => x !== f.user.id) : [...prev, f.user.id]))
                      }
                    />
                    <span>{f.user.displayName}</span>
                  </label>
                );
              })}
            </div>
            <button type="submit" className="w-full py-2 rounded-xl bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer">
              Create Group
            </button>
          </form>
        </div>
      )}
    </aside>
  );
};
