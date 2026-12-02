import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Eye,
  EyeOff,
  MapPin,
  Mic,
  Video,
  Bell,
  Upload,
  Check,
  AlertCircle,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Volume2,
  Music,
} from 'lucide-react';
import { apiFetch, setAuthToken, uploadFile } from '../../utils/api.ts';
import type { HydratedAuthSession, WeatherCondition } from '../../types/index.ts';

interface AuthOnboardingProps {
  onAuthenticated: (session: HydratedAuthSession, coords?: { lat: number; lon: number }) => void;
}

interface OnboardingFlowProps {
  session: HydratedAuthSession;
  onCompleted: (session: HydratedAuthSession, coords?: { lat: number; lon: number }) => void;
}

const ACCENT_PRESETS = ['#34d399', '#818cf8', '#38bdf8', '#a78bfa', '#fb7185', '#f59e0b'];

const AVATAR_PRESETS = [
  '/src/assets/images/avatar_voyager.jpg',
  '/src/assets/images/avatar_architect.jpg',
  '/src/assets/images/avatar_nexus_ai.jpg',
];

const STARTER_TRACKS = [
  { title: 'Aurora Horizon Drift', artist: 'AURORA//NEXUS Ambient', audioUrl: 'synth://aurora_drift' },
  { title: 'Obsidian Pulse', artist: 'AURORA//NEXUS Ambient', audioUrl: 'synth://obsidian_pulse' },
  { title: 'Starlight Echoes', artist: 'AURORA//NEXUS Ambient', audioUrl: 'synth://starlight_echo' },
];

export const AuthOnboarding: React.FC<AuthOnboardingProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register' | 'recover'>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Login state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);

  // Simple Registration state (strictly username, password, confirm password)
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPass, setShowRegPass] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);

  // Admin-assisted Password Recovery state
  const [recStage, setRecStage] = useState<'request' | 'redeem'>('request');
  const [recUsername, setRecUsername] = useState('');
  const [recNote, setRecNote] = useState('');
  const [recRequestSent, setRecRequestSent] = useState<string | null>(null);
  const [recCode, setRecCode] = useState('');
  const [recNewPassword, setRecNewPassword] = useState('');
  const [recConfirmPassword, setRecConfirmPassword] = useState('');
  const [showRecPass, setShowRecPass] = useState(false);
  const [recCompletedMsg, setRecCompletedMsg] = useState<string | null>(null);

  const switchMode = (next: 'login' | 'register' | 'recover') => {
    setMode(next);
    setError(null);
    setRecRequestSent(null);
    setRecCompletedMsg(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await apiFetch<HydratedAuthSession>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: loginUsername.trim(), password: loginPassword }),
      });
      setAuthToken(data.token || null);
      onAuthenticated(data);
    } catch (err: any) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (regUsername.trim().length < 3) {
      setError('Username must be at least 3 characters.');
      return;
    }
    if (regPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const data = await apiFetch<HydratedAuthSession>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username: regUsername.trim(),
          password: regPassword,
          confirmPassword: regConfirmPassword,
        }),
      });
      setAuthToken(data.token || null);
      onAuthenticated(data);
    } catch (err: any) {
      setError(err.message || 'Account creation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecoveryRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRecRequestSent(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/recovery-request', {
        method: 'POST',
        body: JSON.stringify({ username: recUsername.trim(), note: recNote.trim() }),
      });
      setRecRequestSent(res.message);
    } catch (err: any) {
      setError(err.message || 'Could not submit reset request.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecoveryRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (recNewPassword !== recConfirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/recover', {
        method: 'POST',
        body: JSON.stringify({
          username: recUsername.trim(),
          recoveryCode: recCode.trim(),
          newPassword: recNewPassword,
          confirmPassword: recConfirmPassword,
        }),
      });
      setRecCompletedMsg(res.message);
      setLoginUsername(recUsername.trim());
    } catch (err: any) {
      setError(err.message || 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 md:p-8">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden border border-white/10 bg-[#090e1c]/80 backdrop-blur-2xl shadow-2xl"
      >
        {/* Left Atmospheric Panel */}
        <div className="lg:col-span-5 relative min-h-[210px] lg:min-h-[560px] flex flex-col justify-between p-8 overflow-hidden">
          <img
            src="/src/assets/images/aurora_horizon_hero.jpg"
            alt="Futuristic night horizon with glowing aurora ribbons"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#050811] via-[#050811]/55 to-[#050811]/30" />

          <div className="relative z-10 flex items-center justify-between">
            <span className="font-display text-lg font-bold tracking-tight text-white">AURORA//NEXUS</span>
          </div>

          <div className="relative z-10 space-y-3 mt-10">
            <h1 className="text-2xl md:text-3xl font-semibold text-white leading-tight [text-wrap:balance]">
              Enter a living digital night world built for real-time connection.
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Sign in with just your username and password — real-time communities, stories, music profiles, weather ambience, and WebRTC voice &amp; video await.
            </p>
          </div>
        </div>

        {/* Right Interactive Auth Flow */}
        <div className="lg:col-span-7 p-6 md:p-10 flex flex-col justify-center">
          <div className="flex items-center gap-2 p-1 rounded-xl bg-white/[0.04] border border-white/[0.06] mb-6 w-fit">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'login' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'register' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => switchMode('recover')}
              className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'recover' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Admin Recovery
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h2 className="text-xl font-semibold text-white mb-1">Welcome Back</h2>
                <p className="text-xs text-slate-400">Enter your username and password to resume your session.</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Username</label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="your_username"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400/60"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
                <div className="relative">
                  <input
                    type={showLoginPass ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400/60 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPass(!showLoginPass)}
                    aria-label={showLoginPass ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showLoginPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-sm tracking-wide transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loading ? 'ENTERING...' : 'ENTER →'}
              </button>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="text-emerald-300 hover:text-emerald-200 font-medium cursor-pointer"
                >
                  New here? Create Account
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('recover')}
                  className="text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <h2 className="text-xl font-semibold text-white mb-1">Create Account</h2>
                <p className="text-xs text-slate-400">
                  Choose a unique username and password. No email, phone number, or external login required.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Username</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={32}
                  autoComplete="username"
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  placeholder="your_handle (letters, numbers, _ . -)"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400/60"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Password (min. 6 characters)</label>
                <div className="relative">
                  <input
                    type={showRegPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400/60 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPass(!showRegPass)}
                    aria-label={showRegPass ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showRegPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Confirm Password</label>
                <div className="relative">
                  <input
                    type={showRegConfirm ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400/60 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegConfirm(!showRegConfirm)}
                    aria-label={showRegConfirm ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showRegConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-sm transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loading ? 'Creating Account...' : 'Create Account'}
              </button>

              <p className="text-xs text-slate-400 text-center">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-emerald-300 hover:text-emerald-200 font-medium cursor-pointer"
                >
                  Sign In
                </button>
              </p>
            </form>
          )}

          {mode === 'recover' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-semibold text-white mb-1 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-indigo-400" />
                  <span>Administrator-Assisted Password Reset</span>
                </h2>
                <p className="text-xs text-slate-400">
                  Request a one-time reset code from an administrator, or redeem the code an administrator issued to you.
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setRecStage('request'); setError(null); }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                    recStage === 'request'
                      ? 'border-indigo-400/50 bg-indigo-500/15 text-indigo-200'
                      : 'border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  1. Request Reset
                </button>
                <button
                  type="button"
                  onClick={() => { setRecStage('redeem'); setError(null); }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                    recStage === 'redeem'
                      ? 'border-indigo-400/50 bg-indigo-500/15 text-indigo-200'
                      : 'border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  2. Enter Reset Code
                </button>
              </div>

              {recStage === 'request' ? (
                <form onSubmit={handleRecoveryRequest} className="space-y-3.5">
                  {recRequestSent && (
                    <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 space-y-2">
                      <p>{recRequestSent}</p>
                      <button
                        type="button"
                        onClick={() => setRecStage('redeem')}
                        className="text-emerald-300 underline font-medium cursor-pointer"
                      >
                        Already received your code? Enter Reset Code
                      </button>
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">Username</label>
                    <input
                      type="text"
                      required
                      value={recUsername}
                      onChange={(e) => setRecUsername(e.target.value)}
                      placeholder="Your account username"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-400/60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">Note for Administrator (optional)</label>
                    <input
                      type="text"
                      value={recNote}
                      onChange={(e) => setRecNote(e.target.value)}
                      placeholder="Briefly describe how the admin can verify your request"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-400/60"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-xl bg-indigo-400 hover:bg-indigo-300 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
                  >
                    {loading ? 'Submitting Request...' : 'Request Admin Reset Code'}
                  </button>
                </form>
              ) : recCompletedMsg ? (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-3">
                  <p className="text-xs text-emerald-200 leading-relaxed">{recCompletedMsg}</p>
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="w-full py-2.5 rounded-xl bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer"
                  >
                    Return to Sign In
                  </button>
                </div>
              ) : (
                <form onSubmit={handleRecoveryRedeem} className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Username</label>
                    <input
                      type="text"
                      required
                      value={recUsername}
                      onChange={(e) => setRecUsername(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-400/60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Administrator Reset Code</label>
                    <input
                      type="text"
                      required
                      value={recCode}
                      onChange={(e) => setRecCode(e.target.value)}
                      placeholder="AUR-XXXX-XXXX"
                      className="w-full px-3.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-sm font-mono text-white focus:outline-none focus:border-indigo-400/60"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">New Password</label>
                      <div className="relative">
                        <input
                          type={showRecPass ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={recNewPassword}
                          onChange={(e) => setRecNewPassword(e.target.value)}
                          className="w-full px-3.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white pr-9 focus:outline-none focus:border-indigo-400/60"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRecPass(!showRecPass)}
                          aria-label={showRecPass ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                        >
                          {showRecPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">Confirm New Password</label>
                      <input
                        type={showRecPass ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={recConfirmPassword}
                        onChange={(e) => setRecConfirmPassword(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-400/60"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
                  >
                    {loading ? 'Updating Password...' : 'Reset Password'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({ session, onCompleted }) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Visual & Functional Personalization state
  const [displayName, setDisplayName] = useState(session.profile.display_name || session.user.username);
  const [avatarUrl, setAvatarUrl] = useState(session.profile.avatar_url || AVATAR_PRESETS[0]);
  const [bio, setBio] = useState(session.profile.bio || '');
  const [accentColor, setAccentColor] = useState(session.profile.accent_color || '#34d399');
  const [theme, setTheme] = useState(session.preferences.theme || 'deep_night');
  const [auroraIntensity, setAuroraIntensity] = useState(session.preferences.aurora_intensity ?? 80);
  const [bgIntensity, setBgIntensity] = useState(session.preferences.bg_intensity ?? 75);
  const [particleEffects, setParticleEffects] = useState(Boolean(session.preferences.particle_effects ?? 1));
  const [weatherEffectsEnabled, setWeatherEffectsEnabled] = useState(Boolean(session.preferences.weather_effects_enabled ?? 1));
  const [rainEffects, setRainEffects] = useState(Boolean(session.preferences.rain_effects ?? 1));
  const [thunderEffects, setThunderEffects] = useState(Boolean(session.preferences.thunder_effects ?? 1));
  const [lightningEffects, setLightningEffects] = useState(Boolean(session.preferences.lightning_effects ?? 1));
  const [ambienceEnabled, setAmbienceEnabled] = useState(Boolean(session.preferences.ambience_enabled ?? 1));
  const [ambientVolume, setAmbientVolume] = useState(session.preferences.ambient_volume ?? 0.4);
  const [messageSound, setMessageSound] = useState(session.preferences.message_sound || 'crystalline');
  const [notificationSound, setNotificationSound] = useState(session.preferences.notification_sound || 'soft_bell');
  const [ambientSound, setAmbientSound] = useState(session.preferences.ambient_sound || 'cosmic_rain');
  const [dmPrivacy, setDmPrivacy] = useState(session.preferences.dm_privacy || 'everyone');
  const [callPrivacy, setCallPrivacy] = useState(session.preferences.call_privacy || 'everyone');
  const [selectedStarterIdx, setSelectedStarterIdx] = useState<number>(0);

  const [fallbackCondition, setFallbackCondition] = useState<WeatherCondition>(
    session.weather.fallback_condition || 'clear_night'
  );
  const [locationEnabled, setLocationEnabled] = useState(Boolean(session.weather.location_enabled));
  const [coords, setCoords] = useState<{ lat: number; lon: number } | undefined>(undefined);
  const [permNotices, setPermNotices] = useState<{ location?: string; notif?: string; mic?: string; cam?: string }>({});

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const res = await uploadFile(file);
      setAvatarUrl(res.fileUrl);
    } catch (err: any) {
      setError(err.message || 'Could not upload avatar image.');
    }
  };

  const requestLocationPermission = () => {
    if (!navigator.geolocation) {
      setPermNotices((p) => ({
        ...p,
        location: 'Geolocation unavailable. Weather effects will use your selected fallback sky.',
      }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocationEnabled(true);
        setCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        setPermNotices((p) => ({
          ...p,
          location: 'Location enabled privately. Only your local sky weather will update automatically.',
        }));
      },
      () => {
        setLocationEnabled(false);
        setPermNotices((p) => ({
          ...p,
          location: 'Location permission was declined. Using your selected fallback weather sky.',
        }));
      },
      { timeout: 8000 }
    );
  };

  const requestNotifPermission = async () => {
    if (!('Notification' in window)) {
      setPermNotices((p) => ({ ...p, notif: 'In-app real-time notifications are active.' }));
      return;
    }
    try {
      const status = await Notification.requestPermission();
      setPermNotices((p) => ({
        ...p,
        notif: status === 'granted' ? 'Desktop & in-app notifications enabled.' : 'Desktop notifications muted; in-app alerts remain active.',
      }));
    } catch {
      setPermNotices((p) => ({ ...p, notif: 'In-app real-time notifications active.' }));
    }
  };

  const requestDevicePermission = async (kind: 'mic' | 'cam') => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermNotices((p) => ({ ...p, [kind]: 'Media devices unavailable in this frame.' }));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia(kind === 'mic' ? { audio: true } : { video: true });
      stream.getTracks().forEach((t) => t.stop());
      setPermNotices((p) => ({
        ...p,
        [kind]: kind === 'mic' ? 'Microphone ready for voice channels.' : 'Camera ready for video calls.',
      }));
    } catch {
      setPermNotices((p) => ({
        ...p,
        [kind]: kind === 'cam' ? 'Camera permission declined; can be enabled later.' : 'Microphone permission declined.',
      }));
    }
  };

  const submitOnboarding = async (skip = false) => {
    setError(null);
    setSaving(true);
    try {
      const starterTrack = selectedStarterIdx >= 0 ? STARTER_TRACKS[selectedStarterIdx] : null;
      const updated = await apiFetch<HydratedAuthSession>('/api/auth/onboarding', {
        method: 'POST',
        body: JSON.stringify(
          skip
            ? { skip: true }
            : {
                displayName: displayName.trim() || session.user.username,
                avatarUrl,
                bio,
                accentColor,
                theme,
                auroraIntensity,
                bgIntensity,
                particleEffects,
                weatherEffectsEnabled,
                rainEffects,
                thunderEffects,
                lightningEffects,
                ambienceEnabled,
                ambientVolume,
                messageSound,
                notificationSound,
                ambientSound,
                dmPrivacy,
                callPrivacy,
                locationEnabled,
                fallbackCondition,
                starterTrack,
              }
        ),
      });
      onCompleted({ ...session, ...updated }, coords);
    } catch (err: any) {
      setError(err.message || 'Could not save personalization settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 md:p-8">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-3xl rounded-3xl border border-white/10 bg-[#090e1c]/85 backdrop-blur-2xl p-6 md:p-9 shadow-2xl space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-300 mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Welcome, @{session.user.username}</span>
            </div>
            <h1 className="text-xl md:text-2xl font-semibold text-white">Personalize Your Experience</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Step {step} of 2 · {step === 1 ? 'Profile, Appearance & Background' : 'Audio, Weather, Privacy & Music'}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => submitOnboarding(true)}
            className="text-xs text-slate-400 hover:text-white px-3 py-1.5 rounded-lg border border-white/10 hover:bg-white/5 cursor-pointer"
          >
            Skip for now
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            {/* Avatar & Display Name */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              <div className="md:col-span-5 space-y-2">
                <label className="block text-xs font-medium text-slate-300">Profile Picture</label>
                <div className="flex items-center gap-3 flex-wrap">
                  <img
                    src={avatarUrl}
                    alt="Selected avatar"
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-full object-cover border-2"
                    style={{ borderColor: accentColor }}
                  />
                  <div className="flex items-center gap-2">
                    {AVATAR_PRESETS.map((src, i) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() => setAvatarUrl(src)}
                        className={`w-10 h-10 rounded-full overflow-hidden border-2 transition-all cursor-pointer ${
                          avatarUrl === src ? 'border-emerald-400 scale-105' : 'border-white/15 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img src={src} alt={`Avatar option ${i + 1}`} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs text-slate-200 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Photo</span>
                    <input type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
                  </label>
                </div>
              </div>

              <div className="md:col-span-7 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Display Name</label>
                  <input
                    type="text"
                    maxLength={48}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="How friends see you"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white focus:outline-none focus:border-emerald-400/60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Bio (optional)</label>
                  <input
                    type="text"
                    maxLength={200}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Share what you are into"
                    className="w-full px-3.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-400/60"
                  />
                </div>
              </div>
            </div>

            {/* Preferred Colour + Interface Appearance */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-2">Profile Colour</label>
                <div className="flex items-center gap-2.5 flex-wrap">
                  {ACCENT_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAccentColor(c)}
                      aria-label={`Accent ${c}`}
                      className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                        accentColor === c ? 'border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="Custom colour"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="w-7 h-7 rounded-full bg-transparent border-0 cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-2">Interface Appearance</label>
                <select
                  value={theme}
                  onChange={(e) => setTheme(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white focus:outline-none"
                >
                  <option value="deep_night" className="bg-slate-900">Deep Night</option>
                  <option value="obsidian_eclipse" className="bg-slate-900">Obsidian Eclipse</option>
                  <option value="crimson_nebula" className="bg-slate-900">Crimson Nebula</option>
                  <option value="violet_pulse" className="bg-slate-900">Violet Pulse</option>
                </select>
              </div>
            </div>

            {/* Background Preferences */}
            <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
                  <span>Aurora Ribbon Glow</span>
                  <span className="font-mono">{auroraIntensity}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={auroraIntensity}
                  onChange={(e) => setAuroraIntensity(Number(e.target.value))}
                  className="w-full"
                />
              </div>
              <div>
                <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
                  <span>Background Depth</span>
                  <span className="font-mono">{bgIntensity}%</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={100}
                  value={bgIntensity}
                  onChange={(e) => setBgIntensity(Number(e.target.value))}
                  className="w-full"
                />
              </div>
              <label className="sm:col-span-2 inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={particleEffects}
                  onChange={(e) => setParticleEffects(e.target.checked)}
                />
                <span>Enable starfield &amp; atmospheric particles</span>
              </label>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm text-slate-950 cursor-pointer"
                style={{ backgroundColor: accentColor }}
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <p className="text-xs text-slate-400">
              Permissions are private and optional. Your coordinates are never shared with other users.
            </p>

            {/* Location + Notifications + Devices */}
            <div className="space-y-2.5">
              <div className="p-3.5 rounded-xl border border-white/10 bg-white/[0.03] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div>
                    <div className="text-xs font-medium text-white">Location Permission (Private Weather Sky)</div>
                    <div className="text-[11px] text-slate-400">Sync background lights, rain, clouds, and snow to local weather</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={requestLocationPermission}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-white whitespace-nowrap cursor-pointer"
                >
                  {locationEnabled ? (
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <Check className="w-3.5 h-3.5" /> Enabled
                    </span>
                  ) : (
                    'Allow Location'
                  )}
                </button>
              </div>
              {permNotices.location && <p className="text-[11px] text-slate-300 px-1">{permNotices.location}</p>}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={requestNotifPermission}
                  className="p-2.5 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] flex items-center gap-2 text-left cursor-pointer"
                >
                  <Bell className="w-4 h-4 text-indigo-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white">Notifications</div>
                    <div className="text-[10px] text-slate-400 truncate">{permNotices.notif || 'Allow alerts'}</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => requestDevicePermission('mic')}
                  className="p-2.5 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] flex items-center gap-2 text-left cursor-pointer"
                >
                  <Mic className="w-4 h-4 text-sky-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white">Microphone</div>
                    <div className="text-[10px] text-slate-400 truncate">{permNotices.mic || 'Ready voice'}</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => requestDevicePermission('cam')}
                  className="p-2.5 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] flex items-center gap-2 text-left cursor-pointer"
                >
                  <Video className="w-4 h-4 text-violet-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white">Camera</div>
                    <div className="text-[10px] text-slate-400 truncate">{permNotices.cam || 'Ready video'}</div>
                  </div>
                </button>
              </div>
            </div>

            {/* Sounds & Privacy Settings */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Message Sound</label>
                <select value={messageSound} onChange={(e) => setMessageSound(e.target.value)} className="w-full px-2.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white">
                  <option value="crystalline" className="bg-slate-900">Crystalline</option>
                  <option value="soft_drop" className="bg-slate-900">Soft Drop</option>
                  <option value="starlight_pluck" className="bg-slate-900">Starlight Pluck</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Notification Sound</label>
                <select value={notificationSound} onChange={(e) => setNotificationSound(e.target.value)} className="w-full px-2.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white">
                  <option value="soft_bell" className="bg-slate-900">Soft Bell</option>
                  <option value="chime_high" className="bg-slate-900">Harmonic Chime</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Ambient Sound</label>
                <select value={ambientSound} onChange={(e) => setAmbientSound(e.target.value)} className="w-full px-2.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white">
                  <option value="cosmic_rain" className="bg-slate-900">Cosmic Rain</option>
                  <option value="deep_space_hum" className="bg-slate-900">Deep Space Hum</option>
                  <option value="night_wind" className="bg-slate-900">Night Wind</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Fallback Sky</label>
                <select
                  value={fallbackCondition}
                  onChange={(e) => setFallbackCondition(e.target.value as WeatherCondition)}
                  className="w-full px-2.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white"
                >
                  <option value="clear_night" className="bg-slate-900">Clear Night</option>
                  <option value="cloudy" className="bg-slate-900">Drifting Clouds</option>
                  <option value="rain" className="bg-slate-900">Gentle Rain</option>
                  <option value="heavy_rain" className="bg-slate-900">Heavy Rain</option>
                  <option value="thunderstorm" className="bg-slate-900">Thunderstorm</option>
                  <option value="snow" className="bg-slate-900">Snowfall</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Direct Messages Privacy</label>
                <select value={dmPrivacy} onChange={(e) => setDmPrivacy(e.target.value as any)} className="w-full px-2.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white">
                  <option value="everyone" className="bg-slate-900">Everyone</option>
                  <option value="friends" className="bg-slate-900">Friends Only</option>
                  <option value="none" className="bg-slate-900">Nobody</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Call Privacy</label>
                <select value={callPrivacy} onChange={(e) => setCallPrivacy(e.target.value as any)} className="w-full px-2.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white">
                  <option value="everyone" className="bg-slate-900">Everyone</option>
                  <option value="friends" className="bg-slate-900">Friends Only</option>
                  <option value="none" className="bg-slate-900">Disable Incoming Calls</option>
                </select>
              </div>
            </div>

            {/* Weather toggles + Ambient Volume + Starter Music Track */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl border border-white/10 bg-white/[0.03]">
              <div className="space-y-2 text-xs text-slate-300">
                <div className="font-medium text-white">Weather &amp; Effects</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={weatherEffectsEnabled} onChange={(e) => setWeatherEffectsEnabled(e.target.checked)} />
                    <span>Weather Sky</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={rainEffects} onChange={(e) => setRainEffects(e.target.checked)} />
                    <span>Rain</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={lightningEffects} onChange={(e) => setLightningEffects(e.target.checked)} />
                    <span>Lightning</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={thunderEffects && ambienceEnabled} onChange={(e) => { setThunderEffects(e.target.checked); setAmbienceEnabled(e.target.checked); }} />
                    <span>Thunder &amp; Audio</span>
                  </label>
                </div>
                <div className="pt-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1"><Volume2 className="w-3 h-3" /> Ambient Volume</span>
                    <span>{Math.round(ambientVolume * 100)}%</span>
                  </div>
                  <input type="range" min={0} max={1} step={0.05} value={ambientVolume} onChange={(e) => setAmbientVolume(Number(e.target.value))} className="w-full" />
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-white flex items-center gap-1.5">
                  <Music className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Starter Music Profile Track</span>
                </div>
                <select
                  value={selectedStarterIdx}
                  onChange={(e) => setSelectedStarterIdx(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white"
                >
                  {STARTER_TRACKS.map((t, i) => (
                    <option key={t.audioUrl} value={i} className="bg-slate-900">
                      {t.title} — {t.artist}
                    </option>
                  ))}
                  <option value={-1} className="bg-slate-900">Skip starter track (add later in Music)</option>
                </select>
                <p className="text-[11px] text-slate-400">
                  Manage up to 5 favourite tracks anytime from the bottom-left Music button.
                </p>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-white/10 text-xs text-slate-300 hover:bg-white/5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => submitOnboarding(false)}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl font-semibold text-sm text-slate-950 transition-colors cursor-pointer"
                style={{ backgroundColor: accentColor }}
              >
                <span>{saving ? 'Entering...' : 'Enter AURORA//NEXUS'}</span>
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
};
