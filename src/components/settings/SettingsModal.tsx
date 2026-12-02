import React, { useEffect, useState } from 'react';
import { X, Upload, Volume2, Shield, Eye, MapPin, LogOut, Laptop, Palette, Sparkles } from 'lucide-react';
import { apiFetch, uploadFile } from '../../utils/api.ts';
import { soundEngine } from '../../utils/sound.ts';
import type { UserAccount, UserPreferences, UserProfile, WeatherCondition, WeatherPreferences } from '../../types/index.ts';

export type SettingsTabId = 'identity' | 'appearance' | 'audio' | 'privacy' | 'security';

interface SettingsModalProps {
  user: UserAccount;
  profile: UserProfile;
  preferences: UserPreferences;
  weather: WeatherPreferences;
  initialTab?: SettingsTabId;
  onClose: () => void;
  onUpdated: (payload: { user: UserAccount; profile: UserProfile; preferences: UserPreferences; weather: WeatherPreferences }) => void;
  onWeatherSynced: (weather: WeatherPreferences) => void;
  onLogout: () => void;
}

const ACCENT_SWATCHES = ['#34d399', '#38bdf8', '#818cf8', '#a78bfa', '#f472b6', '#fbbf24'];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  user,
  profile,
  preferences,
  weather,
  initialTab = 'identity',
  onClose,
  onUpdated,
  onWeatherSynced,
  onLogout,
}) => {
  const [tab, setTab] = useState<SettingsTabId>(initialTab);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sessions, setSessions] = useState<any[]>([]);

  // Draft Identity
  const [username, setUsername] = useState(user.username);
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url);
  const [bio, setBio] = useState(profile.bio);
  const [accentColor, setAccentColor] = useState(profile.accent_color);
  const [profileEffect, setProfileEffect] = useState(profile.profile_effect);
  const [currentActivity, setCurrentActivity] = useState(profile.current_activity);
  const [showActivity, setShowActivity] = useState(Boolean(profile.show_activity));

  // Draft Preferences
  const [prefs, setPrefs] = useState<UserPreferences>({ ...preferences });
  const [fallbackWeather, setFallbackWeather] = useState<WeatherCondition>(weather.fallback_condition);
  const [weatherStatus, setWeatherStatus] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadSessions = async () => {
    const res = await apiFetch('/api/auth/sessions');
    setSessions(res.sessions || []);
  };

  useEffect(() => {
    if (tab === 'security') loadSessions();
  }, [tab]);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const updated = await apiFetch('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          username,
          display_name: displayName,
          avatar_url: avatarUrl,
          bio,
          accent_color: accentColor,
          profile_effect: profileEffect,
          current_activity: currentActivity,
          show_activity: showActivity,
          preferences: prefs,
        }),
      });
      soundEngine.setVolumes({
        master: prefs.master_volume,
        ambient: prefs.ambient_volume,
        message: prefs.message_volume,
        notification: prefs.notification_volume,
      });
      onUpdated(updated);
      setStatusMsg('Changes saved.');
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleWeatherFallback = async (cond: WeatherCondition) => {
    setFallbackWeather(cond);
    const res = await apiFetch('/api/weather/sync', {
      method: 'POST',
      body: JSON.stringify({ fallbackCondition: cond }),
    });
    onWeatherSynced(res.weather);
  };

  const handleRequestGeo = () => {
    if (!navigator.geolocation) {
      setWeatherStatus('Location is unavailable in this browser. Using selected fallback weather.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const res = await apiFetch('/api/weather/sync', {
          method: 'POST',
          body: JSON.stringify({ lat: pos.coords.latitude, lon: pos.coords.longitude, locationEnabled: true }),
        });
        onWeatherSynced(res.weather);
        setWeatherStatus('Live local sky conditions synced privately.');
      },
      () => {
        setWeatherStatus('Location permission was denied. Weather effects will use your selected fallback settings.');
      }
    );
  };

  const themePreviewBg =
    prefs.theme === 'obsidian_eclipse'
      ? '#090b12'
      : prefs.theme === 'crimson_nebula'
      ? '#160a18'
      : prefs.theme === 'violet_pulse'
      ? '#120d26'
      : '#060a16';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-4xl h-[88vh] rounded-3xl border border-white/15 bg-[#090e1c]/95 backdrop-blur-2xl overflow-hidden shadow-2xl flex flex-col md:flex-row">
        {/* Sidebar Tabs */}
        <div className="w-full md:w-56 shrink-0 border-b md:border-b-0 md:border-r border-white/10 p-4 flex md:flex-col gap-1 overflow-x-auto">
          <div className="hidden md:block text-xs font-semibold text-slate-400 px-2 pb-2">PERSONALIZATION</div>
          {[
            { id: 'identity', label: 'Identity & Preview' },
            { id: 'appearance', label: 'Appearance & Sky' },
            { id: 'audio', label: 'Audio & Sounds' },
            { id: 'privacy', label: 'Privacy & Calls' },
            { id: 'security', label: 'Security & Devices' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as SettingsTabId)}
              className={`px-3 py-2 rounded-xl text-xs font-medium text-left whitespace-nowrap cursor-pointer ${
                tab === t.id ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
          <div className="hidden md:block mt-auto pt-4 border-t border-white/10">
            <button
              type="button"
              onClick={onLogout}
              className="w-full px-3 py-2 rounded-xl text-xs text-rose-300 hover:bg-rose-500/15 inline-flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" /> Sign Out
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between shrink-0">
            <h2 className="text-base font-semibold text-white">Personalization &amp; Account</h2>
            <div className="flex items-center gap-3">
              {statusMsg && <span className="text-xs text-emerald-300">{statusMsg}</span>}
              {errorMsg && <span className="text-xs text-rose-300">{errorMsg}</span>}
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-xs cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
              <button type="button" onClick={onClose} aria-label="Close settings" className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {tab === 'identity' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 space-y-3.5">
                  <div className="flex items-center gap-4">
                    <img
                      src={avatarUrl || '/src/assets/images/avatar_voyager.jpg'}
                      alt={displayName}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-2xl object-cover border border-white/15"
                    />
                    <label className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs text-white inline-flex items-center gap-2 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" /> Change Profile Picture
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            const u = await uploadFile(f);
                            setAvatarUrl(u.fileUrl);
                          }
                        }}
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Display Name</label>
                      <input
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Username</label>
                      <input
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Profile Colour</label>
                      <div className="flex items-center gap-2">
                        {ACCENT_SWATCHES.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setAccentColor(c)}
                            aria-label={`Select accent colour ${c}`}
                            className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                              accentColor.toLowerCase() === c.toLowerCase() ? 'border-white scale-110' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                        <input
                          type="color"
                          value={accentColor}
                          onChange={(e) => setAccentColor(e.target.value)}
                          className="w-8 h-8 rounded-lg bg-transparent cursor-pointer"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Profile Card Effect</label>
                      <select
                        value={profileEffect}
                        onChange={(e) => setProfileEffect(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
                      >
                        <option value="aurora_shimmer" className="bg-slate-900">Aurora Shimmer</option>
                        <option value="starlight_border" className="bg-slate-900">Starlight Border</option>
                        <option value="obsidian_frost" className="bg-slate-900">Obsidian Frost</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Bio</label>
                    <textarea
                      rows={2}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Write a short bio..."
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
                    />
                  </div>
                  <div className="p-3.5 rounded-xl border border-white/10 bg-white/[0.02] space-y-2.5">
                    <label className="flex items-center justify-between text-xs text-white cursor-pointer">
                      <span>Show Current Activity</span>
                      <input type="checkbox" checked={showActivity} onChange={(e) => setShowActivity(e.target.checked)} />
                    </label>
                    <input
                      value={currentActivity}
                      onChange={(e) => setCurrentActivity(e.target.value)}
                      placeholder="Current activity"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white/[0.05] border border-white/10 text-xs text-white"
                    />
                  </div>
                </div>

                {/* Live Profile Preview Card */}
                <div className="lg:col-span-5">
                  <div className="text-xs font-semibold text-slate-400 mb-2">LIVE PREVIEW</div>
                  <div
                    className="rounded-2xl border border-white/15 overflow-hidden shadow-xl"
                    style={{ backgroundColor: themePreviewBg }}
                  >
                    <div className="h-20" style={{ background: `linear-gradient(135deg, ${accentColor}55, #0f172a)` }} />
                    <div className="px-5 pb-5 -mt-9 space-y-3">
                      <img
                        src={avatarUrl || '/src/assets/images/avatar_voyager.jpg'}
                        alt="Preview"
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-2xl object-cover border-4 border-[#060a16]"
                      />
                      <div>
                        <div className="text-base font-semibold text-white">{displayName || username}</div>
                        <div className="text-xs text-slate-400 font-mono">@{username}</div>
                      </div>
                      {bio && <p className="text-xs text-slate-300 leading-relaxed">{bio}</p>}
                      {showActivity && currentActivity && (
                        <div className="text-xs text-slate-400 inline-flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-slate-200">{currentActivity}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'appearance' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Interface Theme</label>
                      <select
                        value={prefs.theme}
                        onChange={(e) => setPrefs({ ...prefs, theme: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
                      >
                        <option value="deep_night" className="bg-slate-900">Deep Night</option>
                        <option value="obsidian_eclipse" className="bg-slate-900">Obsidian Eclipse</option>
                        <option value="crimson_nebula" className="bg-slate-900">Crimson Nebula</option>
                        <option value="violet_pulse" className="bg-slate-900">Violet Pulse</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Interface Text Size</label>
                      <select
                        value={prefs.text_size}
                        onChange={(e) => setPrefs({ ...prefs, text_size: e.target.value as any })}
                        className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
                      >
                        <option value="sm" className="bg-slate-900">Compact</option>
                        <option value="md" className="bg-slate-900">Standard</option>
                        <option value="lg" className="bg-slate-900">Large</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-300 mb-1">
                      <span>Aurora Light Intensity</span>
                      <span className="font-mono">{prefs.aurora_intensity}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={prefs.aurora_intensity}
                      onChange={(e) => setPrefs({ ...prefs, aurora_intensity: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-300 mb-1">
                      <span>Background Depth Intensity</span>
                      <span className="font-mono">{prefs.bg_intensity}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={prefs.bg_intensity}
                      onChange={(e) => setPrefs({ ...prefs, bg_intensity: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-300 mb-1">
                      <span>Animation Intensity</span>
                      <span className="font-mono">{prefs.animation_intensity}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={prefs.animation_intensity}
                      onChange={(e) => setPrefs({ ...prefs, animation_intensity: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>

                  <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white">Local Weather Atmosphere</span>
                      <button
                        type="button"
                        onClick={handleRequestGeo}
                        className="px-3 py-1.5 rounded-lg bg-emerald-400/20 text-emerald-300 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" /> Sync Location
                      </button>
                    </div>
                    {weatherStatus && <p className="text-xs text-slate-300">{weatherStatus}</p>}
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Fallback / Manual Sky Weather</label>
                      <select
                        value={fallbackWeather}
                        onChange={(e) => handleWeatherFallback(e.target.value as WeatherCondition)}
                        className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
                      >
                        <option value="clear_night" className="bg-slate-900">Clear Night Sky</option>
                        <option value="cloudy" className="bg-slate-900">Cloudy</option>
                        <option value="rain" className="bg-slate-900">Rain</option>
                        <option value="heavy_rain" className="bg-slate-900">Heavy Rain</option>
                        <option value="thunderstorm" className="bg-slate-900">Thunderstorm</option>
                        <option value="snow" className="bg-slate-900">Snow</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-200">
                    {[
                      { key: 'particle_effects', label: 'Starfield & Particle Effects' },
                      { key: 'weather_effects_enabled', label: 'Environmental Weather Effects' },
                      { key: 'rain_effects', label: 'Rain Drops' },
                      { key: 'thunder_effects', label: 'Thunder Audio' },
                      { key: 'lightning_effects', label: 'Lightning Flashes' },
                      { key: 'ambience_enabled', label: 'Background Ambience' },
                      { key: 'reduced_motion', label: 'Reduced Motion Mode' },
                      { key: 'low_perf_mode', label: 'Low-Performance Mode' },
                      { key: 'high_contrast', label: 'High Contrast Mode' },
                    ].map((opt) => (
                      <label key={opt.key} className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] cursor-pointer">
                        <span>{opt.label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean((prefs as any)[opt.key])}
                          onChange={(e) => setPrefs({ ...prefs, [opt.key]: e.target.checked ? 1 : 0 })}
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Live Appearance Preview */}
                <div className="lg:col-span-5">
                  <div className="text-xs font-semibold text-slate-400 mb-2 flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5 text-emerald-400" />
                    <span>LIVE ENVIRONMENT PREVIEW</span>
                  </div>
                  <div
                    className="rounded-2xl border border-white/15 p-5 space-y-4 relative overflow-hidden"
                    style={{
                      background: `radial-gradient(circle at 50% 0%, ${accentColor}30, ${themePreviewBg} 75%)`,
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white capitalize">{prefs.theme.replace('_', ' ')}</span>
                      <span className="font-mono text-[11px] text-emerald-300 capitalize">{fallbackWeather.replace('_', ' ')}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-black/35 border border-white/10 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: accentColor }} />
                        <span className="text-xs font-medium text-white">{displayName}</span>
                      </div>
                      <p className="text-xs text-slate-300">
                        Aurora {prefs.aurora_intensity}% · Motion {prefs.reduced_motion ? 'Reduced' : `${prefs.animation_intensity}%`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-950" style={{ backgroundColor: accentColor }}>
                        Primary Accent
                      </span>
                      <span className="text-[11px] text-slate-300">
                        {prefs.particle_effects ? 'Particles On' : 'Particles Off'} · {prefs.rain_effects ? 'Rain On' : 'Rain Off'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'audio' && (
              <div className="space-y-4 max-w-xl">
                {[
                  { key: 'master_volume', label: 'Master Volume' },
                  { key: 'ambient_volume', label: 'Weather & Ambient Sound' },
                  { key: 'message_volume', label: 'Message Sounds' },
                  { key: 'notification_volume', label: 'Notification & Call Sounds' },
                ].map((v) => (
                  <div key={v.key}>
                    <div className="flex justify-between text-xs text-slate-300 mb-1">
                      <span>{v.label}</span>
                      <span className="font-mono">{Math.round((prefs as any)[v.key] * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={(prefs as any)[v.key]}
                      onChange={(e) => setPrefs({ ...prefs, [v.key]: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                ))}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Message Sound</label>
                    <select
                      value={prefs.message_sound}
                      onChange={(e) => setPrefs({ ...prefs, message_sound: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
                    >
                      <option value="crystalline" className="bg-slate-900">Crystalline</option>
                      <option value="soft_drop" className="bg-slate-900">Soft Drop</option>
                      <option value="starlight_pluck" className="bg-slate-900">Starlight Pluck</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Mention Sound</label>
                    <select
                      value={prefs.mention_sound}
                      onChange={(e) => setPrefs({ ...prefs, mention_sound: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
                    >
                      <option value="aurora_chime" className="bg-slate-900">Aurora Chime</option>
                      <option value="crystal_ping" className="bg-slate-900">Crystal Ping</option>
                      <option value="soft_bell" className="bg-slate-900">Soft Bell</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Notification Sound</label>
                    <select
                      value={prefs.notification_sound}
                      onChange={(e) => setPrefs({ ...prefs, notification_sound: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
                    >
                      <option value="soft_pulse" className="bg-slate-900">Soft Pulse</option>
                      <option value="star_ping" className="bg-slate-900">Star Ping</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Call Ringtone</label>
                    <select
                      value={prefs.call_sound}
                      onChange={(e) => setPrefs({ ...prefs, call_sound: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
                    >
                      <option value="orbital_ring" className="bg-slate-900">Orbital Ring</option>
                      <option value="pulse_tone" className="bg-slate-900">Pulse Tone</option>
                      <option value="soft_chime" className="bg-slate-900">Soft Chime</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Ambient Soundscape</label>
                    <select
                      value={prefs.ambient_sound}
                      onChange={(e) => setPrefs({ ...prefs, ambient_sound: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
                    >
                      <option value="cosmic_rain" className="bg-slate-900">Cosmic Rain</option>
                      <option value="deep_space_hum" className="bg-slate-900">Deep Space Hum</option>
                      <option value="night_wind" className="bg-slate-900">Night Wind</option>
                    </select>
                  </div>

                  <div className="flex items-end gap-2">
                    <button
                      type="button"
                      onClick={() => soundEngine.playMessageSound(prefs.message_sound)}
                      className="flex-1 py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Volume2 className="w-4 h-4 text-emerald-400" /> Test Message
                    </button>
                    <button
                      type="button"
                      onClick={() => soundEngine.playNotificationSound('notification')}
                      className="flex-1 py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Volume2 className="w-4 h-4 text-sky-400" /> Test Alert
                    </button>
                  </div>
                </div>
              </div>
            )}

            {tab === 'privacy' && (
              <div className="space-y-3 max-w-xl text-xs">
                <div className="flex items-center gap-2 text-slate-300 mb-2">
                  <Eye className="w-4 h-4 text-emerald-400" /> Control who can interact with you across AURORA//NEXUS.
                </div>
                {[
                  { key: 'dm_privacy', label: 'Who can send Direct Messages', opts: ['everyone', 'friends', 'none'] },
                  { key: 'friend_req_privacy', label: 'Who can send Friend Requests', opts: ['everyone', 'none'] },
                  { key: 'presence_privacy', label: 'Who can see Online Status', opts: ['everyone', 'friends', 'nobody'] },
                  { key: 'story_privacy', label: 'Who can view your 24h Stories', opts: ['everyone', 'friends'] },
                  { key: 'mention_privacy', label: 'Who can @mention you', opts: ['everyone', 'friends'] },
                  { key: 'call_privacy', label: 'Who can start Voice / Video calls with you', opts: ['everyone', 'friends', 'none'] },
                ].map((item) => (
                  <div key={item.key} className="flex items-center justify-between p-3 rounded-xl border border-white/10 bg-white/[0.03]">
                    <span className="text-slate-200">{item.label}</span>
                    <select
                      value={(prefs as any)[item.key]}
                      onChange={(e) => setPrefs({ ...prefs, [item.key]: e.target.value })}
                      className="px-2.5 py-1.5 rounded-lg bg-white/[0.07] border border-white/10 text-white capitalize"
                    >
                      {item.opts.map((o) => (
                        <option key={o} value={o} className="bg-slate-900 capitalize">
                          {o}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}

            {tab === 'security' && (
              <div className="space-y-5 max-w-xl">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                      <Shield className="w-4 h-4 text-emerald-400" /> Active Devices
                    </h3>
                    <p className="text-xs text-slate-400">Manage signed-in sessions across browsers and devices.</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch('/api/auth/sessions/others', { method: 'DELETE' });
                      loadSessions();
                      setStatusMsg('Logged out of all other devices.');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-xs cursor-pointer"
                  >
                    Log out of all other devices
                  </button>
                </div>

                <div className="space-y-2">
                  {sessions.map((s) => (
                    <div key={s.id} className="p-3.5 rounded-xl border border-white/10 bg-white/[0.03] flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <Laptop className="w-4 h-4 text-slate-400" />
                        <div>
                          <div className="text-xs font-medium text-white">
                            {s.device_label} {s.isCurrent ? '· Current device' : ''}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            Last active: {s.isCurrent ? 'now' : new Date(s.last_active_at).toLocaleString()}
                          </div>
                        </div>
                      </div>
                      {!s.isCurrent && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/auth/sessions/${s.id}`, { method: 'DELETE' });
                            loadSessions();
                          }}
                          className="text-xs text-rose-300 hover:underline cursor-pointer"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
