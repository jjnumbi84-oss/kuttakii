import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Play, Pause, SkipForward, Music as MusicIcon } from 'lucide-react';
import { apiFetch, setAuthToken } from './utils/api.ts';
import { soundEngine } from './utils/sound.ts';
import { useWebSocket } from './hooks/useWebSocket.ts';
import { useWebRTC } from './hooks/useWebRTC.ts';
import { AuroraBackdrop } from './components/environment/AuroraBackdrop.tsx';
import { AuthOnboarding, OnboardingFlow } from './components/auth/AuthOnboarding.tsx';
import { TopBar, GlobalSearchModal, NotificationsModal } from './components/layout/TopBar.tsx';
import { SidebarCommunities, MobileBottomNav } from './components/layout/SidebarCommunities.tsx';
import { ChannelSidebar } from './components/layout/ChannelSidebar.tsx';
import { HomeHub } from './components/home/HomeHub.tsx';
import { MusicWorkspace } from './components/music/MusicWorkspace.tsx';
import { StoryBarAndViewer } from './components/stories/StoryBarAndViewer.tsx';
import { ChatArea } from './components/chat/ChatArea.tsx';
import { MembersSidebar } from './components/chat/MembersSidebar.tsx';
import { CommunityWorkspace, CommunitySettingsModal } from './components/community/CommunityWorkspace.tsx';
import { ProfileCardModal } from './components/profile/ProfileCardModal.tsx';
import { SettingsModal, type SettingsTabId } from './components/settings/SettingsModal.tsx';
import { CallOverlay } from './components/calls/CallOverlay.tsx';
import { AdminControlBoard } from './components/admin/AdminControlBoard.tsx';
import type {
  ActiveCall,
  AtmosphereState,
  ChatMessage,
  Community,
  CommunityMember,
  HydratedAuthSession,
  MusicProfile,
  MusicTrack,
  NotificationItem,
  PresenceState,
  StoryItem,
} from './types/index.ts';

const EMPTY_MUSIC_PROFILE: MusicProfile = {
  isPublic: true,
  showPresence: true,
  currentlyPlayingTrackId: null,
  tracks: [],
};

export default function App() {
  const [session, setSession] = useState<HydratedAuthSession | null>(null);
  const [booting, setBooting] = useState(true);
  const [atmosphere, setAtmosphere] = useState<AtmosphereState>({ auroraActivity: 34, worldStormActive: false });
  const [communities, setCommunities] = useState<Community[]>([]);
  const [discover, setDiscover] = useState<any[]>([]);
  const [dms, setDms] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [friendships, setFriendships] = useState<any[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Navigation state
  const [mode, setMode] = useState<'home' | 'community' | 'music'>('community');
  const [activeCommunityId, setActiveCommunityId] = useState<string | null>(null);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [communitySubView, setCommunitySubView] = useState<'chat' | 'events' | 'knowledge' | 'games'>('chat');
  const [activeDmId, setActiveDmId] = useState<string | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'nav' | 'chat' | 'members' | 'stories' | 'music'>('chat');

  // Active room data
  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typingMap, setTypingMap] = useState<Record<string, number>>({});

  // Modals & Overlays
  const [profileCardUserId, setProfileCardUserId] = useState<string | null>(null);
  const [storyUserIdToOpen, setStoryUserIdToOpen] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTabId>('identity');
  const [communitySettingsOpen, setCommunitySettingsOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminMetrics, setAdminMetrics] = useState<any>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  // WebRTC Calling
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [incomingCall, setIncomingCall] = useState<{ call: ActiveCall; callerName: string; callerAvatar: string } | null>(null);

  // Persistent Music Playback State
  const [activeTrack, setActiveTrack] = useState<MusicTrack | null>(null);
  const [isMusicPlaying, setIsMusicPlaying] = useState(false);
  const [musicProgressSec, setMusicProgressSec] = useState(0);
  const [musicDurationSec, setMusicDurationSec] = useState(180);
  const [musicVolume, setMusicVolume] = useState(0.65);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);

  const musicProfile: MusicProfile = session?.musicProfile || EMPTY_MUSIC_PROFILE;

  const currentScope: { scopeType: 'channel' | 'dm' | 'group'; scopeId: string } | null =
    mode === 'community' && activeChannelId
      ? { scopeType: 'channel', scopeId: activeChannelId }
      : mode === 'home' && activeDmId
      ? { scopeType: 'dm', scopeId: activeDmId }
      : mode === 'home' && activeGroupId
      ? { scopeType: 'group', scopeId: activeGroupId }
      : null;

  const currentScopeRef = useRef(currentScope);
  currentScopeRef.current = currentScope;

  const webrtcSendRef = useRef<(payload: unknown) => void>(() => {});
  const rtc = useWebRTC(session?.user.id || null, activeCall?.id || null, (p) => webrtcSendRef.current(p));

  const fetchCommunities = useCallback(async (selectCommId?: string) => {
    const res = await apiFetch('/api/communities');
    const list: Community[] = res.communities || [];
    setCommunities(list);
    setDiscover(res.discover || []);
    if (selectCommId) {
      const found = list.find((c) => c.id === selectCommId);
      if (found) {
        setMode('community');
        setActiveCommunityId(found.id);
        setCommunitySubView('chat');
        setActiveChannelId(found.channels[0]?.id || null);
      }
    } else if (!activeCommunityId && list.length > 0) {
      setActiveCommunityId(list[0].id);
      setActiveChannelId(list[0].channels[0]?.id || null);
    }
  }, [activeCommunityId]);

  const fetchSocial = useCallback(async () => {
    const [dmRes, frRes] = await Promise.all([apiFetch('/api/dms'), apiFetch('/api/friends')]);
    setDms(dmRes.dms || []);
    setGroups(dmRes.groups || []);
    setFriendships(frRes.friendships || []);
  }, []);

  const fetchStories = useCallback(async () => {
    const res = await apiFetch('/api/stories');
    setStories(res.stories || []);
  }, []);

  const fetchNotifications = useCallback(async () => {
    const res = await apiFetch('/api/notifications');
    setNotifications(res.notifications || []);
  }, []);

  const fetchMessages = useCallback(async (scopeType: 'channel' | 'dm' | 'group', scopeId: string) => {
    const res = await apiFetch(`/api/messages?scopeType=${scopeType}&scopeId=${encodeURIComponent(scopeId)}`);
    setMessages(res.messages || []);
  }, []);

  const fetchMembers = useCallback(async (commId: string) => {
    const res = await apiFetch(`/api/communities/${commId}/members`);
    setMembers(res.members || []);
  }, []);

  // Music playback engine (persists across navigation)
  const syncMusicPresence = useCallback(
    async (trackId: string | null) => {
      if (!session) return;
      const ownsTrack = musicProfile.tracks.some((t) => t.id === trackId);
      if (!ownsTrack && trackId !== null) return;
      try {
        const res = await apiFetch<{ musicProfile: MusicProfile }>('/api/music/profile', {
          method: 'PUT',
          body: JSON.stringify({ currentlyPlayingTrackId: trackId }),
        });
        setSession((s) => (s ? { ...s, musicProfile: res.musicProfile } : s));
      } catch {
        // ignore transient errors
      }
    },
    [session?.user.id, musicProfile.tracks]
  );

  const startPlayingTrack = useCallback(
    (track: MusicTrack) => {
      soundEngine.stopSynthTrack();
      if (musicAudioRef.current) {
        musicAudioRef.current.pause();
      }
      setActiveTrack(track);
      setMusicProgressSec(0);
      setMusicDurationSec(track.durationSec || 180);
      setIsMusicPlaying(true);
      soundEngine.setMusicVolume(musicVolume);

      if (track.audioUrl.startsWith('synth://')) {
        soundEngine.startSynthTrack(track.audioUrl);
      } else if (musicAudioRef.current) {
        musicAudioRef.current.src = track.audioUrl;
        musicAudioRef.current.volume = musicVolume;
        musicAudioRef.current.play().catch(() => {});
      }

      if (musicProfile.tracks.some((t) => t.id === track.id)) {
        syncMusicPresence(track.id);
      }
    },
    [musicVolume, musicProfile.tracks, syncMusicPresence]
  );

  const handlePlayTrackById = useCallback(
    (trackId: string) => {
      const found = musicProfile.tracks.find((t) => t.id === trackId);
      if (!found) return;
      if (activeTrack?.id === found.id) {
        if (isMusicPlaying) {
          soundEngine.stopSynthTrack();
          musicAudioRef.current?.pause();
          setIsMusicPlaying(false);
        } else {
          startPlayingTrack(found);
        }
      } else {
        startPlayingTrack(found);
      }
    },
    [musicProfile.tracks, activeTrack?.id, isMusicPlaying, startPlayingTrack]
  );

  const handleTogglePlayPause = useCallback(() => {
    const target = activeTrack || musicProfile.tracks[0];
    if (!target) return;
    if (isMusicPlaying) {
      soundEngine.stopSynthTrack();
      musicAudioRef.current?.pause();
      setIsMusicPlaying(false);
    } else if (activeTrack) {
      setIsMusicPlaying(true);
      if (activeTrack.audioUrl.startsWith('synth://')) {
        soundEngine.startSynthTrack(activeTrack.audioUrl);
      } else {
        musicAudioRef.current?.play().catch(() => {});
      }
    } else {
      startPlayingTrack(target);
    }
  }, [activeTrack, musicProfile.tracks, isMusicPlaying, startPlayingTrack]);

  const handleNextTrack = useCallback(() => {
    if (musicProfile.tracks.length === 0) return;
    const idx = musicProfile.tracks.findIndex((t) => t.id === activeTrack?.id);
    const next = musicProfile.tracks[(idx + 1) % musicProfile.tracks.length];
    startPlayingTrack(next);
  }, [musicProfile.tracks, activeTrack?.id, startPlayingTrack]);

  const handlePrevTrack = useCallback(() => {
    if (musicProfile.tracks.length === 0) return;
    const idx = musicProfile.tracks.findIndex((t) => t.id === activeTrack?.id);
    const prevIdx = idx <= 0 ? musicProfile.tracks.length - 1 : idx - 1;
    startPlayingTrack(musicProfile.tracks[prevIdx]);
  }, [musicProfile.tracks, activeTrack?.id, startPlayingTrack]);

  const handleSeekMusic = useCallback(
    (sec: number) => {
      setMusicProgressSec(sec);
      if (activeTrack && !activeTrack.audioUrl.startsWith('synth://') && musicAudioRef.current) {
        musicAudioRef.current.currentTime = sec;
      }
    },
    [activeTrack]
  );

  const handleMusicVolumeChange = useCallback((vol: number) => {
    setMusicVolume(vol);
    soundEngine.setMusicVolume(vol);
    if (musicAudioRef.current) musicAudioRef.current.volume = vol;
  }, []);

  useEffect(() => {
    if (!isMusicPlaying || !activeTrack) return;
    const timer = window.setInterval(() => {
      if (activeTrack.audioUrl.startsWith('synth://')) {
        setMusicProgressSec((prev) => {
          if (prev + 1 >= (activeTrack.durationSec || 180)) {
            handleNextTrack();
            return 0;
          }
          return prev + 1;
        });
      } else if (musicAudioRef.current) {
        const cur = musicAudioRef.current.currentTime;
        const dur = musicAudioRef.current.duration;
        setMusicProgressSec(cur);
        if (Number.isFinite(dur) && dur > 0) setMusicDurationSec(dur);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [isMusicPlaying, activeTrack, handleNextTrack]);

  useEffect(() => {
    if (!session) {
      soundEngine.stopSynthTrack();
      musicAudioRef.current?.pause();
      setIsMusicPlaying(false);
    }
  }, [Boolean(session)]);

  // WebSocket event handler
  const handleWsEvent = useCallback(
    (ev: any) => {
      if (ev.type === 'session:revoked') {
        setAuthToken(null);
        setSession(null);
        return;
      }
      if (ev.type === 'atmosphere:update' && ev.atmosphere) {
        setAtmosphere(ev.atmosphere);
      }
      if (ev.type === 'admin:metrics' && ev.metrics) {
        setAdminMetrics(ev.metrics);
      }
      if (ev.type === 'stories:refresh') {
        fetchStories();
      }
      if (ev.type === 'friends:refresh' || ev.type === 'dms:refresh') {
        fetchSocial();
      }
      if (ev.type === 'community:updated' || ev.type === 'community:deleted') {
        fetchCommunities();
      }
      if (ev.type === 'community:members_refresh' && ev.communityId === activeCommunityId) {
        fetchMembers(ev.communityId);
      }
      if (ev.type === 'presence:update') {
        setMembers((prev) => prev.map((m) => (m.userId === ev.userId ? { ...m, presence: ev.presence } : m)));
        fetchSocial();
      }
      if (ev.type === 'notification:new') {
        fetchNotifications();
        if (ev.sound === 'mention') soundEngine.playNotificationSound('mention');
        else if (ev.sound === 'call') soundEngine.playNotificationSound('call');
        else soundEngine.playNotificationSound('notification');
      }
      if (ev.type === 'typing') {
        const sc = currentScopeRef.current;
        if (sc && ev.scope === `${sc.scopeType}:${sc.scopeId}`) {
          setTypingMap((prev) => {
            const next = { ...prev };
            if (ev.isTyping) next[ev.username] = Date.now();
            else delete next[ev.username];
            return next;
          });
        }
      }
      if (ev.type === 'message:new' && ev.message) {
        const sc = currentScopeRef.current;
        if (sc && ev.message.scopeType === sc.scopeType && ev.message.scopeId === sc.scopeId) {
          setMessages((prev) => (prev.some((m) => m.id === ev.message.id) ? prev : [...prev, ev.message]));
          if (ev.message.sender?.id !== session?.user.id) {
            soundEngine.playMessageSound(session?.preferences.message_sound);
          }
        }
      }
      if (ev.type === 'message:updated' && ev.message) {
        setMessages((prev) => prev.map((m) => (m.id === ev.message.id ? ev.message : m)));
      }
      if (ev.type === 'message:deleted' && ev.messageId) {
        setMessages((prev) => prev.map((m) => (m.id === ev.messageId ? { ...m, isDeleted: true, content: '', gifUrl: '', attachments: [] } : m)));
      }
      if (ev.type === 'call:incoming' && ev.call) {
        setIncomingCall({ call: ev.call, callerName: ev.callerName, callerAvatar: ev.callerAvatar });
        soundEngine.playNotificationSound('call');
      }
      if (ev.type === 'call:participants' && activeCall && ev.callId === activeCall.id) {
        setActiveCall((prev) => (prev ? { ...prev, participants: ev.participants } : null));
        for (const p of ev.participants || []) {
          if (p.user_id !== session?.user.id) {
            rtc.initiateOfferToPeer(p.user_id);
          }
        }
      }
      if (ev.type === 'webrtc:signal' && ev.fromUserId) {
        rtc.handleSignal(ev.fromUserId, ev.signal);
      }
    },
    [activeCall, activeCommunityId, fetchCommunities, fetchMembers, fetchNotifications, fetchSocial, fetchStories, rtc, session?.preferences.message_sound, session?.user.id]
  );

  const ws = useWebSocket(Boolean(session), session?.token || null, handleWsEvent);
  webrtcSendRef.current = ws.send;

  // Clean stale typing indicators
  useEffect(() => {
    const t = setInterval(() => {
      const now = Date.now();
      setTypingMap((prev) => {
        const next: Record<string, number> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (now - v < 3000) next[k] = v;
        }
        return next;
      });
    }, 1500);
    return () => clearInterval(t);
  }, []);

  // Load initial data on authentication
  const handleAuthenticated = async (authSession: HydratedAuthSession, coords?: { lat: number; lon: number }) => {
    setSession(authSession);
    soundEngine.setVolumes({
      master: authSession.preferences.master_volume,
      ambient: authSession.preferences.ambient_volume,
      message: authSession.preferences.message_volume,
      notification: authSession.preferences.notification_volume,
    });

    const [atmo] = await Promise.all([
      apiFetch('/api/atmosphere'),
      fetchCommunities(),
      fetchSocial(),
      fetchStories(),
      fetchNotifications(),
    ]);
    setAtmosphere(atmo);

    if (coords) {
      try {
        const w = await apiFetch('/api/weather/sync', {
          method: 'POST',
          body: JSON.stringify({ lat: coords.lat, lon: coords.lon, locationEnabled: true }),
        });
        setSession((s) => (s ? { ...s, weather: w.weather } : s));
      } catch {}
    } else if (authSession.weather.location_enabled && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            const w = await apiFetch('/api/weather/sync', {
              method: 'POST',
              body: JSON.stringify({ lat: pos.coords.latitude, lon: pos.coords.longitude, locationEnabled: true }),
            });
            setSession((s) => (s ? { ...s, weather: w.weather } : s));
          } catch {}
        },
        () => {}
      );
    }
  };

  // Automatically restore persistent session cookie on startup
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const me = await apiFetch<HydratedAuthSession>('/api/auth/me');
        if (active && me?.user) {
          await handleAuthenticated(me);
        }
      } catch {
        // Not signed in yet
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const isDesignatedAdmin = Boolean(
    session && session.user.role === 'admin' && session.user.username.toLowerCase() === 'spirituallymongolian'
  );

  // Global Cmd/Ctrl+K shortcut when TopBar is hidden for non-admin users
  useEffect(() => {
    if (!session || isDesignatedAdmin) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [Boolean(session), isDesignatedAdmin]);

  // Subscribe & fetch messages when active room changes
  useEffect(() => {
    if (!session || !currentScope) {
      setMessages([]);
      return;
    }
    const scopeStr = `${currentScope.scopeType}:${currentScope.scopeId}`;
    ws.subscribe(scopeStr);
    fetchMessages(currentScope.scopeType, currentScope.scopeId);
    return () => {
      ws.unsubscribe(scopeStr);
    };
  }, [session?.sessionId, currentScope?.scopeType, currentScope?.scopeId]);

  useEffect(() => {
    if (!session || mode !== 'community' || !activeCommunityId) return;
    ws.subscribe(`community:${activeCommunityId}`);
    fetchMembers(activeCommunityId);
    return () => {
      ws.unsubscribe(`community:${activeCommunityId}`);
    };
  }, [session?.sessionId, mode, activeCommunityId]);

  const startOrJoinCall = async (scopeType: 'channel' | 'dm' | 'group', scopeId: string, callType: 'voice' | 'video') => {
    await rtc.startLocalMedia(callType === 'video');
    const res = await apiFetch<{ call: ActiveCall }>('/api/calls/start', {
      method: 'POST',
      body: JSON.stringify({ scopeType, scopeId, callType }),
    });
    setActiveCall(res.call);
    ws.subscribe(`call:${res.call.id}`);
    soundEngine.playNotificationSound('join');
    for (const p of res.call.participants) {
      if (p.user_id !== session?.user.id) {
        rtc.initiateOfferToPeer(p.user_id);
      }
    }
  };

  const leaveCall = async () => {
    if (!activeCall) return;
    const cid = activeCall.id;
    ws.unsubscribe(`call:${cid}`);
    await apiFetch(`/api/calls/${cid}/leave`, { method: 'POST' });
    rtc.stopLocalMedia();
    setActiveCall(null);
    soundEngine.playNotificationSound('leave');
  };

  const openSettingsAt = (tab: SettingsTabId) => {
    setSettingsInitialTab(tab);
    setSettingsOpen(true);
  };

  const activeCommunity = communities.find((c) => c.id === activeCommunityId) || null;
  const activeChannel = activeCommunity?.channels.find((ch) => ch.id === activeChannelId) || null;
  const activeDm = dms.find((d) => d.id === activeDmId) || null;
  const activeGroup = groups.find((g) => g.id === activeGroupId) || null;

  const textSizeClass =
    session?.preferences.text_size === 'sm' ? 'text-[13px]' : session?.preferences.text_size === 'lg' ? 'text-[16px]' : 'text-[14px]';

  const navigateScope = (scopeType: string, scopeId: string) => {
    if (scopeType === 'channel') {
      const ownerComm = communities.find((c) => c.channels.some((ch) => ch.id === scopeId));
      if (ownerComm) {
        setMode('community');
        setActiveCommunityId(ownerComm.id);
        setCommunitySubView('chat');
        setActiveChannelId(scopeId);
        setMobilePane('chat');
      }
    } else if (scopeType === 'community' || scopeType === 'community_events' || scopeType === 'community_knowledge') {
      setMode('community');
      setActiveCommunityId(scopeId);
      setCommunitySubView(scopeType === 'community_events' ? 'events' : scopeType === 'community_knowledge' ? 'knowledge' : 'chat');
      setMobilePane('chat');
    } else if (scopeType === 'dm') {
      setMode('home');
      setActiveGroupId(null);
      setActiveDmId(scopeId);
      setMobilePane('chat');
    } else if (scopeType === 'group') {
      setMode('home');
      setActiveDmId(null);
      setActiveGroupId(scopeId);
      setMobilePane('chat');
    }
  };

  if (booting) {
    return (
      <>
        <AuroraBackdrop
          condition="clear_night"
          atmosphere={atmosphere}
          auroraIntensity={80}
          bgIntensity={80}
          effectsEnabled={true}
          reducedMotion={false}
          lowPerfMode={false}
        />
        <div className="min-h-screen flex items-center justify-center">
          <div className="text-center space-y-2">
            <div className="font-display text-lg font-bold tracking-wider text-white">AURORA//NEXUS</div>
            <div className="text-xs text-slate-400">Entering night sanctuary...</div>
          </div>
        </div>
      </>
    );
  }

  if (!session) {
    return (
      <>
        <AuroraBackdrop
          condition="clear_night"
          atmosphere={atmosphere}
          auroraIntensity={80}
          bgIntensity={80}
          effectsEnabled={true}
          reducedMotion={false}
          lowPerfMode={false}
        />
        <AuthOnboarding onAuthenticated={handleAuthenticated} />
      </>
    );
  }

  if (!session.user.onboarding_completed) {
    return (
      <>
        <AuroraBackdrop
          condition={session.weather.last_condition || session.weather.fallback_condition}
          atmosphere={atmosphere}
          auroraIntensity={session.preferences.aurora_intensity}
          bgIntensity={session.preferences.bg_intensity}
          effectsEnabled={Boolean(session.preferences.weather_effects_enabled)}
          particleEffects={Boolean(session.preferences.particle_effects)}
          animationIntensity={session.preferences.animation_intensity}
          rainEffects={Boolean(session.preferences.rain_effects)}
          thunderEffects={Boolean(session.preferences.thunder_effects)}
          lightningEffects={Boolean(session.preferences.lightning_effects)}
          ambienceEnabled={Boolean(session.preferences.ambience_enabled)}
          ambientSound={session.preferences.ambient_sound}
          reducedMotion={Boolean(session.preferences.reduced_motion)}
          lowPerfMode={Boolean(session.preferences.low_perf_mode)}
          accentColor={session.profile.accent_color}
          theme={session.preferences.theme}
        />
        <OnboardingFlow
          session={session}
          onCompleted={(updated, coords) => handleAuthenticated(updated, coords)}
        />
      </>
    );
  }

  const showMusicView = mode === 'music' || mobilePane === 'music';

  return (
    <div className={`h-screen w-screen flex flex-col overflow-hidden ${textSizeClass} ${session.preferences.high_contrast ? 'contrast-125' : ''}`}>
      <audio
        ref={musicAudioRef}
        onEnded={handleNextTrack}
        className="hidden"
      />

      <AuroraBackdrop
        condition={session.weather.last_condition || session.weather.fallback_condition}
        atmosphere={atmosphere}
        auroraIntensity={session.preferences.aurora_intensity}
        bgIntensity={session.preferences.bg_intensity}
        effectsEnabled={Boolean(session.preferences.weather_effects_enabled)}
        particleEffects={Boolean(session.preferences.particle_effects)}
        animationIntensity={session.preferences.animation_intensity}
        rainEffects={Boolean(session.preferences.rain_effects)}
        thunderEffects={Boolean(session.preferences.thunder_effects)}
        lightningEffects={Boolean(session.preferences.lightning_effects)}
        ambienceEnabled={Boolean(session.preferences.ambience_enabled)}
        ambientSound={session.preferences.ambient_sound}
        reducedMotion={Boolean(session.preferences.reduced_motion)}
        lowPerfMode={Boolean(session.preferences.low_perf_mode)}
        accentColor={activeCommunity?.accent_color || session.profile.accent_color}
        theme={session.preferences.theme}
      />

      {isDesignatedAdmin && (
        <TopBar
          user={session.user}
          profile={session.profile}
          atmosphere={atmosphere}
          weather={session.weather}
          notifications={notifications}
          onRefreshNotifications={fetchNotifications}
          onOpenUserCard={(uid) => setProfileCardUserId(uid)}
          onOpenSettings={() => openSettingsAt('identity')}
          onOpenAdmin={() => setAdminOpen(true)}
          onNavigateScope={navigateScope}
        />
      )}

      {/* Main 3-Column Discord-Inspired Workspace */}
      <div className="flex-1 flex overflow-hidden pb-14 md:pb-0">
        <SidebarCommunities
          communities={communities}
          discover={discover}
          activeMode={mode}
          activeCommunityId={activeCommunityId}
          onSelectHome={() => {
            setMode('home');
            setActiveDmId(null);
            setActiveGroupId(null);
            setMobilePane('chat');
          }}
          onSelectCommunity={(id) => {
            const c = communities.find((x) => x.id === id);
            setMode('community');
            setActiveCommunityId(id);
            setCommunitySubView('chat');
            setActiveChannelId(c?.channels[0]?.id || null);
            setMobilePane('chat');
          }}
          onSelectMusic={() => {
            setMode('music');
            setMobilePane('music');
          }}
          isMusicPlaying={isMusicPlaying}
          onCommunitiesChanged={(selectId) => fetchCommunities(selectId)}
        />

        {/* Navigation Sidebar (Hidden on mobile unless mobilePane === 'nav') */}
        <div className={`${mobilePane === 'nav' ? 'flex w-full' : 'hidden md:flex'} shrink-0 h-full`}>
          <ChannelSidebar
            mode={mode}
            user={session.user}
            profile={session.profile}
            community={activeCommunity}
            communities={communities}
            activeChannelId={activeChannelId}
            communitySubView={communitySubView}
            dms={dms}
            groups={groups}
            friendships={friendships}
            activeDmId={activeDmId}
            activeGroupId={activeGroupId}
            onSelectHomeHub={() => {
              setMode('home');
              setActiveDmId(null);
              setActiveGroupId(null);
              setMobilePane('chat');
            }}
            onSelectChannel={(chId) => {
              setActiveChannelId(chId);
              setMobilePane('chat');
            }}
            onSelectCommunitySubView={(view) => {
              setCommunitySubView(view);
              setMobilePane('chat');
            }}
            onSelectDm={(dmId) => {
              setMode('home');
              setActiveGroupId(null);
              setActiveDmId(dmId);
              setMobilePane('chat');
            }}
            onSelectGroup={(grpId) => {
              setMode('home');
              setActiveDmId(null);
              setActiveGroupId(grpId);
              setMobilePane('chat');
            }}
            onSelectCommunityMobile={(id) => {
              if (id === 'home') {
                setMode('home');
                setActiveDmId(null);
                setActiveGroupId(null);
              } else {
                const c = communities.find((x) => x.id === id);
                setMode('community');
                setActiveCommunityId(id);
                setCommunitySubView('chat');
                setActiveChannelId(c?.channels[0]?.id || null);
              }
            }}
            onOpenCommunitySettings={() => setCommunitySettingsOpen(true)}
            onOpenUserCard={(uid) => setProfileCardUserId(uid)}
            onOpenSettings={() => openSettingsAt('identity')}
            onRefreshSocial={fetchSocial}
            onRefreshCommunities={() => fetchCommunities()}
            onPresenceChange={async (presence: PresenceState) => {
              const res = await apiFetch('/api/profile', { method: 'PUT', body: JSON.stringify({ presence }) });
              setSession((s) => (s ? { ...s, ...res } : s));
            }}
            showUtilityIcons={!isDesignatedAdmin}
            unreadNotifications={notifications.filter((n) => !n.is_read).length}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenNotifications={() => setNotifOpen(true)}
          />
        </div>

        {/* Center Viewport */}
        <main className={`${mobilePane === 'chat' || mobilePane === 'stories' || mobilePane === 'music' ? 'flex' : 'hidden md:flex'} flex-1 flex-col min-w-0 h-full overflow-hidden bg-[#060a16]/35 relative`}>
          {mobilePane === 'stories' ? (
            <StoryBarAndViewer
              stories={stories}
              currentUser={session.user}
              onRefreshStories={fetchStories}
              fullPageMode={true}
              openForUserId={storyUserIdToOpen}
              onClearOpenForUserId={() => setStoryUserIdToOpen(null)}
            />
          ) : showMusicView ? (
            <MusicWorkspace
              musicProfile={musicProfile}
              activeTrackId={activeTrack?.id || null}
              isPlaying={isMusicPlaying}
              progressSec={musicProgressSec}
              durationSec={musicDurationSec}
              volume={musicVolume}
              onPlayTrack={handlePlayTrackById}
              onTogglePlayPause={handleTogglePlayPause}
              onNextTrack={handleNextTrack}
              onPrevTrack={handlePrevTrack}
              onSeek={handleSeekMusic}
              onVolumeChange={handleMusicVolumeChange}
              onMusicProfileUpdated={(mp) => setSession((s) => (s ? { ...s, musicProfile: mp } : s))}
            />
          ) : (
            <>
              <StoryBarAndViewer
                stories={stories}
                currentUser={session.user}
                onRefreshStories={fetchStories}
                openForUserId={storyUserIdToOpen}
                onClearOpenForUserId={() => setStoryUserIdToOpen(null)}
              />

              {mode === 'home' && !activeDmId && !activeGroupId ? (
                <HomeHub
                  user={session.user}
                  profile={session.profile}
                  communities={communities}
                  dms={dms}
                  groups={groups}
                  friendships={friendships}
                  musicProfile={musicProfile}
                  activeTrackId={activeTrack?.id || null}
                  isPlayingMusic={isMusicPlaying}
                  onPresenceChange={async (presence: PresenceState) => {
                    const res = await apiFetch('/api/profile', { method: 'PUT', body: JSON.stringify({ presence }) });
                    setSession((s) => (s ? { ...s, ...res } : s));
                  }}
                  onOpenSettingsTab={(t) => openSettingsAt(t)}
                  onOpenNotifications={() => setNotifOpen(true)}
                  onOpenMusic={() => {
                    setMode('music');
                    setMobilePane('music');
                  }}
                  onPlayTrack={handlePlayTrackById}
                  onSelectCommunity={(cid) => {
                    const c = communities.find((x) => x.id === cid);
                    setMode('community');
                    setActiveCommunityId(cid);
                    setCommunitySubView('chat');
                    setActiveChannelId(c?.channels[0]?.id || null);
                    setMobilePane('chat');
                  }}
                  onSelectDm={(dmId) => {
                    setMode('home');
                    setActiveGroupId(null);
                    setActiveDmId(dmId);
                    setMobilePane('chat');
                  }}
                  onSelectGroup={(grpId) => {
                    setMode('home');
                    setActiveDmId(null);
                    setActiveGroupId(grpId);
                    setMobilePane('chat');
                  }}
                />
              ) : mode === 'community' && activeCommunity && communitySubView !== 'chat' ? (
                <CommunityWorkspace
                  community={activeCommunity}
                  subView={communitySubView}
                  currentUser={session.user}
                  onJoinLinkedChannel={(chId, callType) => startOrJoinCall('channel', chId, callType)}
                />
              ) : currentScope ? (
                <ChatArea
                  scopeType={currentScope.scopeType}
                  scopeId={currentScope.scopeId}
                  title={
                    currentScope.scopeType === 'channel'
                      ? `#${activeChannel?.name || 'channel'}`
                      : currentScope.scopeType === 'dm'
                      ? activeDm?.peer?.display_name || 'Direct Message'
                      : activeGroup?.name || 'Group Chat'
                  }
                  subtitle={
                    currentScope.scopeType === 'channel'
                      ? activeChannel?.topic
                      : currentScope.scopeType === 'dm'
                      ? `@${activeDm?.peer?.username || ''}`
                      : activeGroup?.description
                  }
                  community={mode === 'community' ? activeCommunity : null}
                  groupInfo={activeGroup}
                  members={members}
                  messages={messages}
                  typingUsers={Object.keys(typingMap)}
                  currentUser={session.user}
                  onStartCall={(callType) => startOrJoinCall(currentScope.scopeType, currentScope.scopeId, callType)}
                  onSendMessage={async (payload) => {
                    await apiFetch('/api/messages', {
                      method: 'POST',
                      body: JSON.stringify({
                        scopeType: currentScope.scopeType,
                        scopeId: currentScope.scopeId,
                        ...payload,
                      }),
                    });
                  }}
                  onTyping={(isTyping) => {
                    ws.send({ type: 'typing', scope: `${currentScope.scopeType}:${currentScope.scopeId}`, isTyping });
                  }}
                  onOpenUserCard={(uid) => setProfileCardUserId(uid)}
                  onLoadOlder={async () => {
                    if (messages.length === 0) return;
                    const oldest = messages[0].createdAt;
                    const res = await apiFetch(
                      `/api/messages?scopeType=${currentScope.scopeType}&scopeId=${encodeURIComponent(currentScope.scopeId)}&before=${oldest}`
                    );
                    if (res.messages?.length) {
                      setMessages((prev) => [...res.messages, ...prev]);
                    }
                  }}
                  onRefreshMessages={() => fetchMessages(currentScope.scopeType, currentScope.scopeId)}
                  onRefreshCommunities={() => {
                    fetchCommunities();
                    fetchSocial();
                  }}
                />
              ) : (
                <div className="flex-1 flex items-center justify-center p-8 text-center">
                  <div className="max-w-sm space-y-2">
                    <h3 className="text-base font-semibold text-white">Select a Channel or Conversation</h3>
                    <p className="text-xs text-slate-400">
                      Open a community channel, start a direct message with a friend, or create a new group conversation.
                    </p>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Persistent Mini-Player Bar when playing outside Music Studio */}
          {activeTrack && !showMusicView && (
            <div className="px-4 py-2 border-t border-white/10 bg-[#090e1c]/90 backdrop-blur-xl flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMode('music');
                  setMobilePane('music');
                }}
                className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg bg-emerald-400/15 text-emerald-300 flex items-center justify-center shrink-0">
                  <MusicIcon className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white truncate">{activeTrack.title}</div>
                  <div className="text-[10px] text-slate-400 truncate">{activeTrack.artist}</div>
                </div>
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleTogglePlayPause}
                  aria-label={isMusicPlaying ? 'Pause music' : 'Play music'}
                  className="p-1.5 rounded-lg bg-emerald-400 text-slate-950 cursor-pointer"
                >
                  {isMusicPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={handleNextTrack}
                  aria-label="Next music track"
                  className="p-1.5 rounded-lg bg-white/10 text-slate-200 hover:text-white cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </main>

        {/* Right Members Sidebar */}
        {mode === 'community' && activeCommunity && (
          <div className={`${mobilePane === 'members' ? 'flex w-full' : 'hidden lg:flex'} shrink-0 h-full`}>
            <MembersSidebar
              community={activeCommunity}
              members={members}
              currentUser={session.user}
              onSelectUser={(uid) => setProfileCardUserId(uid)}
              onRefreshMembers={() => fetchMembers(activeCommunity.id)}
            />
          </div>
        )}
      </div>

      <MobileBottomNav
        mobilePane={mobilePane}
        onChangePane={(pane) => {
          setMobilePane(pane);
          if (pane === 'music') setMode('music');
        }}
        onOpenSettings={() => openSettingsAt('identity')}
      />

      {/* Call Overlay */}
      <CallOverlay
        activeCall={activeCall}
        incomingCall={incomingCall}
        myUserId={session.user.id}
        localStream={rtc.localStream}
        remoteStreams={rtc.remoteStreams}
        micMuted={rtc.micMuted}
        cameraOn={rtc.cameraOn}
        screenSharing={rtc.screenSharing}
        mediaError={rtc.mediaError}
        devices={rtc.devices}
        selectedAudioIn={rtc.selectedAudioIn}
        selectedVideoIn={rtc.selectedVideoIn}
        selectedAudioOut={rtc.selectedAudioOut}
        onAcceptIncoming={async (withVideo) => {
          if (!incomingCall) return;
          const c = incomingCall.call;
          setIncomingCall(null);
          await startOrJoinCall(c.scope_type, c.scope_id, withVideo ? 'video' : 'voice');
        }}
        onDeclineIncoming={() => setIncomingCall(null)}
        onToggleMute={rtc.toggleMute}
        onToggleCamera={rtc.toggleCamera}
        onToggleScreenShare={rtc.toggleScreenShare}
        onSwitchAudio={rtc.switchAudioDevice}
        onSwitchVideo={rtc.switchVideoDevice}
        onSwitchAudioOut={rtc.switchAudioOutput}
        onLeaveCall={leaveCall}
        onClearError={() => rtc.setMediaError(null)}
      />

      {/* Modals */}
      {profileCardUserId && (
        <ProfileCardModal
          userId={profileCardUserId}
          myUserId={session.user.id}
          onClose={() => setProfileCardUserId(null)}
          onStartDm={(dmId) => {
            setMode('home');
            setActiveGroupId(null);
            setActiveDmId(dmId);
            setMobilePane('chat');
            fetchSocial();
          }}
          onRefreshSocial={fetchSocial}
          onOpenStory={(uid) => setStoryUserIdToOpen(uid)}
          onPlayProfileTrack={(trk) => startPlayingTrack(trk)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          user={session.user}
          profile={session.profile}
          preferences={session.preferences}
          weather={session.weather}
          initialTab={settingsInitialTab}
          onClose={() => setSettingsOpen(false)}
          onUpdated={(payload) => setSession((s) => (s ? { ...s, ...payload } : s))}
          onWeatherSynced={(w) => setSession((s) => (s ? { ...s, weather: w } : s))}
          onLogout={async () => {
            await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
            setAuthToken(null);
            setSession(null);
            setSettingsOpen(false);
          }}
        />
      )}

      {communitySettingsOpen && activeCommunity && (
        <CommunitySettingsModal
          community={activeCommunity}
          onClose={() => setCommunitySettingsOpen(false)}
          onSaved={() => fetchCommunities()}
        />
      )}

      {adminOpen && isDesignatedAdmin && (
        <AdminControlBoard
          currentUser={session.user}
          liveMetrics={adminMetrics}
          atmosphere={atmosphere}
          onClose={() => setAdminOpen(false)}
          onElevated={(payload) => setSession((s) => (s ? { ...s, ...payload } : s))}
          onPresenceUpdated={(presence) =>
            setSession((s) => (s ? { ...s, user: { ...s.user, presence } } : s))
          }
        />
      )}

      {!isDesignatedAdmin && (
        <>
          <GlobalSearchModal
            open={searchOpen}
            onClose={() => setSearchOpen(false)}
            onOpenUserCard={(uid) => setProfileCardUserId(uid)}
            onNavigateScope={navigateScope}
          />
          <NotificationsModal
            open={notifOpen}
            onClose={() => setNotifOpen(false)}
            notifications={notifications}
            onRefreshNotifications={fetchNotifications}
            onNavigateScope={navigateScope}
          />
        </>
      )}
    </div>
  );
}
