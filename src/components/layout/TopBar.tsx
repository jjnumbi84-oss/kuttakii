import React, { useState, useEffect } from 'react';
import { Search, Bell, Shield, Settings, X, CloudLightning, Sparkles } from 'lucide-react';
import { apiFetch } from '../../utils/api.ts';
import type { AtmosphereState, NotificationItem, UserAccount, UserProfile, WeatherPreferences } from '../../types/index.ts';

interface TopBarProps {
  user: UserAccount;
  profile: UserProfile;
  atmosphere: AtmosphereState;
  weather: WeatherPreferences;
  notifications: NotificationItem[];
  onRefreshNotifications: () => void;
  onNavigateScope: (scopeType: string, scopeId: string) => void;
  onOpenUserCard: (userId: string) => void;
  onOpenSettings: () => void;
  onOpenAdmin: () => void;
}

export const GlobalSearchModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onNavigateScope: (scopeType: string, scopeId: string) => void;
  onOpenUserCard: (userId: string) => void;
}> = ({ open, onClose, onNavigateScope, onOpenUserCard }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any>(null);

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
        setResults(res);
      } catch {
        setResults(null);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query, open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-start justify-center pt-20 p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#090e1c]/95 backdrop-blur-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/10">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search users, communities, channels, messages, events, knowledge..."
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
          />
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="max-h-[65vh] overflow-y-auto p-4 space-y-5">
          {!results ? (
            <p className="text-xs text-slate-400 text-center py-6">Type at least 2 characters to search across AURORA//NEXUS.</p>
          ) : (
            <>
              {results.users?.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">People</div>
                  <div className="space-y-1">
                    {results.users.map((u: any) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => { onClose(); onOpenUserCard(u.id); }}
                        className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-white/[0.06] text-left cursor-pointer"
                      >
                        <img src={u.avatar_url || '/src/assets/images/avatar_voyager.jpg'} alt={u.display_name} referrerPolicy="no-referrer" className="w-7 h-7 rounded-full object-cover" />
                        <div>
                          <div className="text-xs font-medium text-white">{u.display_name}</div>
                          <div className="text-[11px] text-slate-400">@{u.username}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.communities?.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">Communities</div>
                  <div className="space-y-1">
                    {results.communities.map((c: any) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => { onClose(); onNavigateScope('community', c.id); }}
                        className="w-full flex items-center justify-between p-2 rounded-xl hover:bg-white/[0.06] text-left cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-medium text-white">{c.name}</div>
                          <div className="text-[11px] text-slate-400 line-clamp-1">{c.description}</div>
                        </div>
                        <span className="font-mono text-[11px] text-emerald-400">{c.invite_code}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.channels?.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">Channels</div>
                  <div className="space-y-1">
                    {results.channels.map((ch: any) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => { onClose(); onNavigateScope('channel', ch.id); }}
                        className="w-full flex items-center justify-between p-2 rounded-xl hover:bg-white/[0.06] text-left cursor-pointer"
                      >
                        <span className="text-xs text-white">#{ch.name}</span>
                        <span className="text-[11px] text-slate-400">{ch.community_name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.messages?.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">Messages</div>
                  <div className="space-y-1">
                    {results.messages.map((m: any) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => { onClose(); onNavigateScope(m.scope_type, m.scope_id); }}
                        className="w-full p-2 rounded-xl hover:bg-white/[0.06] text-left cursor-pointer"
                      >
                        <div className="text-xs font-medium text-emerald-300">{m.sender_name}</div>
                        <div className="text-xs text-slate-200 line-clamp-1">{m.content}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.events?.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">Events</div>
                  <div className="space-y-1">
                    {results.events.map((ev: any) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => { onClose(); onNavigateScope('community_events', ev.community_id); }}
                        className="w-full flex items-center justify-between p-2 rounded-xl hover:bg-white/[0.06] text-left cursor-pointer"
                      >
                        <span className="text-xs text-white">{ev.title}</span>
                        <span className="font-mono text-[11px] text-slate-400">{ev.event_date} {ev.event_time}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.knowledge?.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">Knowledge Base</div>
                  <div className="space-y-1">
                    {results.knowledge.map((k: any) => (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => { onClose(); onNavigateScope('community_knowledge', k.community_id); }}
                        className="w-full flex items-center justify-between p-2 rounded-xl hover:bg-white/[0.06] text-left cursor-pointer"
                      >
                        <span className="text-xs text-white">{k.title}</span>
                        <span className="text-[11px] text-slate-400">{k.community_name} · {k.category}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export const NotificationsModal: React.FC<{
  open: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  onRefreshNotifications: () => void;
  onNavigateScope: (scopeType: string, scopeId: string) => void;
}> = ({ open, onClose, notifications, onRefreshNotifications, onNavigateScope }) => {
  if (!open) return null;
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    onRefreshNotifications();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0b1120]/95 backdrop-blur-2xl shadow-2xl p-4">
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
          <h3 className="text-sm font-semibold text-white">Notifications</h3>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button type="button" onClick={markAllRead} className="text-[11px] text-emerald-400 hover:text-emerald-300 cursor-pointer">
                Mark all read
              </button>
            )}
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="max-h-96 overflow-y-auto divide-y divide-white/[0.06] mt-1">
          {notifications.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">You are all caught up.</p>
          ) : (
            notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/notifications/${n.id}/read`, { method: 'POST' });
                  onRefreshNotifications();
                  if (n.link_scope_type && n.link_scope_id) {
                    onNavigateScope(n.link_scope_type, n.link_scope_id);
                  }
                  onClose();
                }}
                className={`w-full text-left py-3 px-2 rounded-lg hover:bg-white/[0.04] transition-colors cursor-pointer ${
                  n.is_read ? 'opacity-70' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">{n.title}</span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-0.5 line-clamp-2">{n.body}</p>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

const WEATHER_LABELS: Record<string, string> = {
  clear_night: 'Clear Sky',
  cloudy: 'Cloudy',
  rain: 'Rain',
  heavy_rain: 'Heavy Rain',
  thunderstorm: 'Thunderstorm',
  snow: 'Snow',
};

export const TopBar: React.FC<TopBarProps> = ({
  user,
  profile,
  atmosphere,
  weather,
  notifications,
  onRefreshNotifications,
  onNavigateScope,
  onOpenUserCard,
  onOpenSettings,
  onOpenAdmin,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    onRefreshNotifications();
  };

  return (
    <>
      <header className="h-14 shrink-0 border-b border-white/[0.08] bg-[#070b17]/75 backdrop-blur-xl px-4 md:px-6 flex items-center justify-between gap-4 z-30">
        {/* Zone 1: Brand Wordmark + Quiet Sky Context */}
        <div className="flex items-center gap-4 min-w-0">
          <span className="font-display text-base md:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            AURORA//NEXUS
          </span>
          <div className="hidden lg:flex items-center gap-2 text-xs text-slate-400 whitespace-nowrap">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span className="tabular-nums">Aurora Activity {atmosphere.auroraActivity}%</span>
            <span aria-hidden="true">·</span>
            {atmosphere.worldStormActive ? (
              <span className="inline-flex items-center gap-1 text-indigo-300 font-medium">
                <CloudLightning className="w-3.5 h-3.5" />
                World Storm Active
              </span>
            ) : (
              <span>
                {WEATHER_LABELS[weather.last_condition] || 'Clear Sky'}
                {typeof weather.last_temp_c === 'number' ? ` ${Math.round(weather.last_temp_c)}°C` : ''}
              </span>
            )}
          </div>
        </div>

        {/* Zone 2: Global Search Trigger */}
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-slate-400 min-w-0 flex-1 max-w-[280px] transition-colors cursor-pointer"
        >
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate flex-1 text-left">Search communities, people, messages...</span>
          <span className="hidden sm:inline font-mono text-[10px] text-slate-500">⌘K</span>
        </button>

        {/* Zone 3: Primary Actions (Notifications, Admin Board, Profile/Settings) */}
        <div className="flex items-center gap-1.5 shrink-0 relative">
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            aria-label="Notifications"
            className="relative p-2 rounded-xl hover:bg-white/[0.07] text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-400 text-slate-950 font-mono text-[10px] font-bold flex items-center justify-center">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenAdmin}
            aria-label="Admin Panel"
            title="Open Admin Panel"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 hover:bg-indigo-500/30 hover:text-white transition-colors cursor-pointer text-xs font-medium"
          >
            <Shield className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
            <span>Admin Panel</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings and Profile"
            className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-xl hover:bg-white/[0.07] transition-colors cursor-pointer"
          >
            <img
              src={profile.avatar_url || '/src/assets/images/avatar_voyager.jpg'}
              alt={profile.display_name}
              referrerPolicy="no-referrer"
              className="w-6 h-6 rounded-full object-cover border border-white/15"
            />
            <span className="hidden sm:inline text-xs font-medium text-slate-200 max-w-[100px] truncate">
              {profile.display_name}
            </span>
            <Settings className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {/* Notifications Popover */}
          {notifOpen && (
            <div className="absolute right-0 top-12 w-80 sm:w-96 rounded-2xl border border-white/10 bg-[#0b1120]/95 backdrop-blur-2xl shadow-2xl p-4 z-50">
              <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
                <h3 className="text-sm font-semibold text-white">Notifications</h3>
                <div className="flex items-center gap-2">
                  {unreadCount > 0 && (
                    <button onClick={markAllRead} className="text-[11px] text-emerald-400 hover:text-emerald-300 cursor-pointer">
                      Mark all read
                    </button>
                  )}
                  <button onClick={() => setNotifOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.06] mt-1">
                {notifications.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">You are all caught up.</p>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      onClick={async () => {
                        await apiFetch(`/api/notifications/${n.id}/read`, { method: 'POST' });
                        onRefreshNotifications();
                        if (n.link_scope_type && n.link_scope_id) {
                          onNavigateScope(n.link_scope_type, n.link_scope_id);
                        }
                        setNotifOpen(false);
                      }}
                      className={`w-full text-left py-3 px-2 rounded-lg hover:bg-white/[0.04] transition-colors cursor-pointer ${
                        n.is_read ? 'opacity-70' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">{n.title}</span>
                        <span className="font-mono text-[10px] text-slate-500">
                          {new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-0.5 line-clamp-2">{n.body}</p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigateScope={onNavigateScope}
        onOpenUserCard={onOpenUserCard}
      />
    </>
  );
};
