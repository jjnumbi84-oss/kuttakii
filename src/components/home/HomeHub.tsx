import React from 'react';
import {
  Palette,
  Lock,
  Bell,
  Phone,
  Music,
  Users,
  Compass,
  MessageSquare,
  Play,
  Pause,
  Sparkles,
} from 'lucide-react';
import type {
  Community,
  MusicProfile,
  PresenceState,
  UserAccount,
  UserProfile,
} from '../../types/index.ts';

interface HomeHubProps {
  user: UserAccount;
  profile: UserProfile;
  communities: Community[];
  dms: any[];
  groups: any[];
  friendships: any[];
  musicProfile: MusicProfile;
  activeTrackId: string | null;
  isPlayingMusic: boolean;
  onPresenceChange: (presence: PresenceState) => void;
  onOpenSettingsTab: (tab: 'identity' | 'appearance' | 'audio' | 'privacy' | 'security') => void;
  onOpenNotifications: () => void;
  onOpenMusic: () => void;
  onPlayTrack: (trackId: string) => void;
  onSelectCommunity: (communityId: string) => void;
  onSelectDm: (dmId: string) => void;
  onSelectGroup: (groupId: string) => void;
}

const PRESENCE_DOT: Record<string, string> = {
  online: 'bg-emerald-400',
  idle: 'bg-amber-400',
  dnd: 'bg-rose-400',
  offline: 'bg-slate-500',
  invisible: 'bg-indigo-400',
};

export const HomeHub: React.FC<HomeHubProps> = ({
  user,
  profile,
  communities,
  dms,
  groups,
  friendships,
  musicProfile,
  activeTrackId,
  isPlayingMusic,
  onPresenceChange,
  onOpenSettingsTab,
  onOpenNotifications,
  onOpenMusic,
  onPlayTrack,
  onSelectCommunity,
  onSelectDm,
  onSelectGroup,
}) => {
  const acceptedFriends = friendships.filter((f) => f.status === 'accepted');
  const currentTrack =
    musicProfile.tracks.find((t) => t.id === (activeTrackId || musicProfile.currentlyPlayingTrackId)) ||
    musicProfile.tracks[0];

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-7 space-y-6">
      {/* Identity Hero Banner */}
      <div className="rounded-3xl border border-white/10 bg-[#090e1c]/80 backdrop-blur-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-start sm:items-center gap-4 min-w-0">
          <div className="relative shrink-0">
            <img
              src={profile.avatar_url || '/src/assets/images/avatar_voyager.jpg'}
              alt={profile.display_name}
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-full object-cover border-2"
              style={{ borderColor: profile.accent_color }}
            />
            <span
              className={`absolute bottom-0.5 right-0.5 w-4 h-4 rounded-full border-2 border-[#090e1c] ${
                PRESENCE_DOT[user.presence]
              }`}
            />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl md:text-2xl font-semibold text-white truncate">{profile.display_name}</h1>
              <span className="font-mono text-xs text-slate-400">@{user.username}</span>
            </div>
            <p className="text-xs text-slate-300 max-w-xl leading-relaxed">
              {profile.bio || 'No bio yet — customize your profile and atmosphere in Personalization.'}
            </p>
            {profile.show_activity && profile.current_activity && (
              <div className="inline-flex items-center gap-1.5 text-[11px] text-emerald-300">
                <Sparkles className="w-3 h-3" />
                <span>{profile.current_activity}</span>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Status selector"
            value={user.presence}
            onChange={(e) => onPresenceChange(e.target.value as PresenceState)}
            className="px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white focus:outline-none cursor-pointer"
          >
            <option value="online" className="bg-slate-900">Status: Online</option>
            <option value="idle" className="bg-slate-900">Status: Idle</option>
            <option value="dnd" className="bg-slate-900">Status: Do Not Disturb</option>
            <option value="offline" className="bg-slate-900">Status: Offline</option>
            {user.role === 'admin' && <option value="invisible" className="bg-slate-900">Status: Invisible (Admin)</option>}
          </select>

          <button
            type="button"
            onClick={() => onOpenSettingsTab('appearance')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-950 cursor-pointer"
            style={{ backgroundColor: profile.accent_color }}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Personalize</span>
          </button>
        </div>
      </div>

      {/* Quick Control Shortcuts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onOpenSettingsTab('appearance')}
          className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-left transition-colors cursor-pointer space-y-1.5"
        >
          <Palette className="w-4 h-4 text-emerald-400" />
          <div className="text-xs font-semibold text-white">Personalization</div>
          <div className="text-[11px] text-slate-400">Colours, sky, sounds &amp; weather</div>
        </button>

        <button
          type="button"
          onClick={() => onOpenSettingsTab('privacy')}
          className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-left transition-colors cursor-pointer space-y-1.5"
        >
          <Lock className="w-4 h-4 text-sky-400" />
          <div className="text-xs font-semibold text-white">Privacy &amp; Safety</div>
          <div className="text-[11px] text-slate-400">DMs, stories, presence &amp; blocks</div>
        </button>

        <button
          type="button"
          onClick={onOpenNotifications}
          className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-left transition-colors cursor-pointer space-y-1.5"
        >
          <Bell className="w-4 h-4 text-amber-400" />
          <div className="text-xs font-semibold text-white">Notifications</div>
          <div className="text-[11px] text-slate-400">Mentions, replies &amp; alerts</div>
        </button>

        <button
          type="button"
          onClick={() => onOpenSettingsTab('privacy')}
          className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-left transition-colors cursor-pointer space-y-1.5"
        >
          <Phone className="w-4 h-4 text-violet-400" />
          <div className="text-xs font-semibold text-white">Call Settings</div>
          <div className="text-[11px] text-slate-400">Voice/video permissions &amp; audio</div>
        </button>
      </div>

      {/* Main Grid: Friends, Communities, Music Overview, Direct & Group Chats */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Music Overview */}
        <div className="xl:col-span-5 rounded-2xl border border-white/10 bg-[#090e1c]/70 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Music className="w-4 h-4 text-emerald-400" />
              <span>Music Profile ({musicProfile.tracks.length}/5)</span>
            </div>
            <button
              type="button"
              onClick={onOpenMusic}
              className="text-xs text-emerald-300 hover:text-emerald-200 font-medium cursor-pointer"
            >
              Open Music Studio →
            </button>
          </div>

          {currentTrack ? (
            <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] font-mono uppercase text-emerald-300">
                  {isPlayingMusic ? 'Currently Playing' : 'Featured Track'}
                </div>
                <div className="text-sm font-medium text-white truncate">{currentTrack.title}</div>
                <div className="text-xs text-slate-400 truncate">{currentTrack.artist}</div>
              </div>
              <button
                type="button"
                onClick={() => onPlayTrack(currentTrack.id)}
                className="w-10 h-10 rounded-xl bg-emerald-400 text-slate-950 flex items-center justify-center shrink-0 cursor-pointer"
                aria-label={isPlayingMusic && activeTrackId === currentTrack.id ? 'Pause track' : 'Play track'}
              >
                {isPlayingMusic && activeTrackId === currentTrack.id ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4 ml-0.5" />
                )}
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-xl border border-dashed border-white/15 text-xs text-slate-400">
              No favourite tracks added yet. Curate up to 5 tracks in your Music Studio.
            </div>
          )}

          {musicProfile.tracks.length > 0 && (
            <div className="space-y-1.5">
              {musicProfile.tracks.map((t, idx) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onPlayTrack(t.id)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-white/[0.05] text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-[11px] text-slate-500">0{idx + 1}</span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">{t.title}</div>
                      <div className="text-[11px] text-slate-400 truncate">{t.artist}</div>
                    </div>
                  </div>
                  <span className="text-[11px] text-emerald-300">
                    {isPlayingMusic && activeTrackId === t.id ? 'Playing' : 'Play'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Communities Grid */}
        <div className="xl:col-span-7 rounded-2xl border border-white/10 bg-[#090e1c]/70 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Compass className="w-4 h-4 text-indigo-400" />
              <span>Your Communities ({communities.length})</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {communities.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectCommunity(c.id)}
                className="p-3.5 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-left flex items-center gap-3 transition-colors cursor-pointer"
              >
                <img
                  src={c.icon_url || '/src/assets/images/avatar_architect.jpg'}
                  alt={c.name}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl object-cover shrink-0 border border-white/10"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-white truncate">{c.name}</div>
                  <div className="text-[11px] text-slate-400 truncate">{c.description}</div>
                  <div className="text-[10px] text-emerald-300 mt-0.5">{c.memberCount} members</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Friends & Direct/Group Chats */}
        <div className="xl:col-span-6 rounded-2xl border border-white/10 bg-[#090e1c]/70 p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Users className="w-4 h-4 text-emerald-400" />
            <span>Friends ({acceptedFriends.length})</span>
          </div>
          {acceptedFriends.length === 0 ? (
            <p className="text-xs text-slate-400 py-3">Add friends from the Friends tab in the left sidebar.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {acceptedFriends.slice(0, 6).map((f) => (
                <div key={f.id} className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <img src={f.user.avatarUrl} alt={f.user.displayName} referrerPolicy="no-referrer" className="w-8 h-8 rounded-full object-cover" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">{f.user.displayName}</div>
                      <div className="text-[10px] text-slate-400 capitalize">{f.user.presence}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="xl:col-span-6 rounded-2xl border border-white/10 bg-[#090e1c]/70 p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <MessageSquare className="w-4 h-4 text-sky-400" />
            <span>Recent DMs &amp; Group Chats</span>
          </div>
          {dms.length === 0 && groups.length === 0 ? (
            <p className="text-xs text-slate-400 py-3">Start a direct message or group chat from the left sidebar.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {dms.slice(0, 4).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSelectDm(d.id)}
                  className="p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 flex items-center gap-2.5 text-left cursor-pointer"
                >
                  <img src={d.peer?.avatar_url || '/src/assets/images/avatar_voyager.jpg'} alt={d.peer?.display_name} referrerPolicy="no-referrer" className="w-8 h-8 rounded-full object-cover" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white truncate">{d.peer?.display_name}</div>
                    <div className="text-[10px] text-slate-400">Direct Message</div>
                  </div>
                </button>
              ))}
              {groups.slice(0, 4).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onSelectGroup(g.id)}
                  className="p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 flex items-center gap-2.5 text-left cursor-pointer"
                >
                  <img src={g.avatar_url || '/src/assets/images/avatar_nexus_ai.jpg'} alt={g.name} referrerPolicy="no-referrer" className="w-8 h-8 rounded-xl object-cover" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white truncate">{g.name}</div>
                    <div className="text-[10px] text-slate-400">{g.members?.length || 1} members</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
