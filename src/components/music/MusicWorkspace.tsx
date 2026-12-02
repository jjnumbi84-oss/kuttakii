import React, { useState } from 'react';
import {
  Music,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Upload,
  Eye,
  EyeOff,
  Radio,
  Check,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { apiFetch, uploadFile } from '../../utils/api.ts';
import type { MusicProfile, MusicTrack } from '../../types/index.ts';

interface MusicWorkspaceProps {
  musicProfile: MusicProfile;
  activeTrackId: string | null;
  isPlaying: boolean;
  progressSec: number;
  durationSec: number;
  volume: number;
  onPlayTrack: (trackId: string) => void;
  onTogglePlayPause: () => void;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (vol: number) => void;
  onMusicProfileUpdated: (mp: MusicProfile) => void;
}

const AMBIENT_SYNTH_PRESETS = [
  { label: 'Aurora Horizon Drift (Ambient)', audioUrl: 'synth://aurora_drift', durationSec: 210 },
  { label: 'Obsidian Pulse (Downtempo)', audioUrl: 'synth://obsidian_pulse', durationSec: 184 },
  { label: 'Starlight Echoes (Chill)', audioUrl: 'synth://starlight_echo', durationSec: 196 },
  { label: 'Midnight Horizon (Synth Pad)', audioUrl: 'synth://midnight_horizon', durationSec: 205 },
  { label: 'Solar Wind (Atmospheric)', audioUrl: 'synth://solar_wind', durationSec: 190 },
];

function formatTime(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

export const MusicWorkspace: React.FC<MusicWorkspaceProps> = ({
  musicProfile,
  activeTrackId,
  isPlaying,
  progressSec,
  durationSec,
  volume,
  onPlayTrack,
  onTogglePlayPause,
  onNextTrack,
  onPrevTrack,
  onSeek,
  onVolumeChange,
  onMusicProfileUpdated,
}) => {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [audioUrl, setAudioUrl] = useState(AMBIENT_SYNTH_PRESETS[0].audioUrl);
  const [trackDuration, setTrackDuration] = useState(180);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeTrack =
    musicProfile.tracks.find((t) => t.id === (activeTrackId || musicProfile.currentlyPlayingTrackId)) ||
    musicProfile.tracks[0] ||
    null;

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const res = await uploadFile(file);
      setAudioUrl(res.fileUrl);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^/.]+$/, '').slice(0, 72));
      }
    } catch (err: any) {
      setError(err.message || 'Audio upload failed.');
    }
  };

  const handleSubmitTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!rightsConfirmed) {
      setError('Confirm you own or have permission to share this audio track.');
      return;
    }
    setBusy(true);
    try {
      const endpoint = editingTrackId ? `/api/music/tracks/${editingTrackId}` : '/api/music/tracks';
      const method = editingTrackId ? 'PUT' : 'POST';
      const res = await apiFetch<{ musicProfile: MusicProfile }>(endpoint, {
        method,
        body: JSON.stringify({
          title: title.trim(),
          artist: artist.trim() || 'Independent Artist',
          audioUrl,
          durationSec: trackDuration,
          rightsConfirmed,
        }),
      });
      onMusicProfileUpdated(res.musicProfile);
      setTitle('');
      setArtist('');
      setEditingTrackId(null);
      setRightsConfirmed(false);
    } catch (err: any) {
      setError(err.message || 'Could not save track.');
    } finally {
      setBusy(false);
    }
  };

  const handleReorder = async (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= musicProfile.tracks.length) return;
    const list = [...musicProfile.tracks];
    const [item] = list.splice(index, 1);
    list.splice(nextIdx, 0, item);
    const res = await apiFetch<{ musicProfile: MusicProfile }>('/api/music/tracks/reorder', {
      method: 'PUT',
      body: JSON.stringify({ trackIds: list.map((t) => t.id) }),
    });
    onMusicProfileUpdated(res.musicProfile);
  };

  const handleDelete = async (trackId: string) => {
    const res = await apiFetch<{ musicProfile: MusicProfile }>(`/api/music/tracks/${trackId}`, {
      method: 'DELETE',
    });
    onMusicProfileUpdated(res.musicProfile);
  };

  const handleToggleSetting = async (patch: Partial<{ isPublic: boolean; showPresence: boolean }>) => {
    const res = await apiFetch<{ musicProfile: MusicProfile }>('/api/music/profile', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    onMusicProfileUpdated(res.musicProfile);
  };

  const startReplace = (t: MusicTrack) => {
    setEditingTrackId(t.id);
    setTitle(t.title);
    setArtist(t.artist);
    setAudioUrl(t.audioUrl);
    setTrackDuration(t.durationSec);
    setRightsConfirmed(true);
    setError(null);
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-7 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold text-white flex items-center gap-2.5">
            <Music className="w-5 h-5 text-emerald-400" />
            <span>MY MUSIC</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Curate up to 5 favourite tracks for your profile card and live Music Presence.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleToggleSetting({ isPublic: !musicProfile.isPublic })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs border cursor-pointer ${
              musicProfile.isPublic
                ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200'
                : 'border-white/10 bg-white/[0.04] text-slate-300'
            }`}
          >
            {musicProfile.isPublic ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{musicProfile.isPublic ? 'Profile Music: Public' : 'Profile Music: Private'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleToggleSetting({ showPresence: !musicProfile.showPresence })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs border cursor-pointer ${
              musicProfile.showPresence
                ? 'border-indigo-400/40 bg-indigo-400/10 text-indigo-200'
                : 'border-white/10 bg-white/[0.04] text-slate-300'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>{musicProfile.showPresence ? 'Music Presence: ON' : 'Music Presence: OFF'}</span>
          </button>
        </div>
      </div>

      {/* Persistent Player Controller */}
      <div className="rounded-2xl border border-white/15 bg-[#090e1c]/85 backdrop-blur-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[11px] font-mono uppercase text-emerald-400">
              {activeTrack ? (isPlaying ? 'Now Playing' : 'Ready to Play') : 'No Track Selected'}
            </div>
            <div className="text-lg font-semibold text-white truncate">
              {activeTrack ? activeTrack.title : 'Add a track below to begin listening'}
            </div>
            <div className="text-xs text-slate-400 truncate">
              {activeTrack ? activeTrack.artist : 'Supports uploaded MP3/WAV/OGG or built-in ambient synth'}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!activeTrack}
              onClick={onPrevTrack}
              aria-label="Previous track"
              className="p-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 disabled:opacity-40 cursor-pointer"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!activeTrack}
              onClick={onTogglePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-11 h-11 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 flex items-center justify-center disabled:opacity-40 cursor-pointer"
            >
              {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
            </button>
            <button
              type="button"
              disabled={!activeTrack}
              onClick={onNextTrack}
              aria-label="Next track"
              className="p-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 disabled:opacity-40 cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Seek & Volume */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-8 flex items-center gap-3">
            <span className="font-mono text-[11px] text-slate-400 w-10 text-right">{formatTime(progressSec)}</span>
            <input
              type="range"
              aria-label="Seek track position"
              min={0}
              max={Math.max(1, durationSec || activeTrack?.durationSec || 180)}
              value={Math.min(progressSec, durationSec || activeTrack?.durationSec || 180)}
              onChange={(e) => onSeek(Number(e.target.value))}
              className="flex-1"
            />
            <span className="font-mono text-[11px] text-slate-400 w-10">
              {formatTime(durationSec || activeTrack?.durationSec || 180)}
            </span>
          </div>

          <div className="md:col-span-4 flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="range"
              aria-label="Music Volume"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              className="flex-1"
            />
            <span className="font-mono text-[11px] text-slate-400 w-9 text-right">{Math.round(volume * 100)}%</span>
          </div>
        </div>
      </div>

      {/* Main Split: Top 5 Songs List & Add/Replace Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Track List (01..05) */}
        <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#090e1c]/70 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Favourite Songs ({musicProfile.tracks.length} / 5)</h2>
          </div>

          {musicProfile.tracks.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">
              Your Music Profile is empty. Add your first song on the right.
            </p>
          ) : (
            <div className="space-y-2">
              {musicProfile.tracks.map((t, idx) => {
                const isCurrent = activeTrack?.id === t.id;
                return (
                  <div
                    key={t.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                      isCurrent
                        ? 'border-emerald-400/45 bg-emerald-400/10'
                        : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-xs text-slate-400 w-6">0{idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => (isCurrent ? onTogglePlayPause() : onPlayTrack(t.id))}
                        className="w-8 h-8 rounded-lg bg-white/10 hover:bg-emerald-400 hover:text-slate-950 text-white flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        {isCurrent && isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                      </button>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">{t.title}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {t.artist} · {formatTime(t.durationSec)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleReorder(idx, -1)}
                        title="Move Up"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === musicProfile.tracks.length - 1}
                        onClick={() => handleReorder(idx, 1)}
                        title="Move Down"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startReplace(t)}
                        title="Edit / Replace"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-300 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(t.id)}
                        title="Remove Track"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Add / Replace Track Form */}
        <form onSubmit={handleSubmitTrack} className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#090e1c]/70 p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-emerald-400" />
              <span>{editingTrackId ? 'Replace / Edit Song' : 'Add Song to Profile'}</span>
            </h2>
            {editingTrackId && (
              <button
                type="button"
                onClick={() => {
                  setEditingTrackId(null);
                  setTitle('');
                  setArtist('');
                  setRightsConfirmed(false);
                }}
                className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Song Title</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Track title"
              className="w-full px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-400/60"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Artist Name</label>
            <input
              required
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              placeholder="Artist or creator"
              className="w-full px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-400/60"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-300">Audio Source</label>
            <select
              value={audioUrl.startsWith('synth://') ? audioUrl : '__custom__'}
              onChange={(e) => {
                if (e.target.value !== '__custom__') {
                  const found = AMBIENT_SYNTH_PRESETS.find((p) => p.audioUrl === e.target.value);
                  setAudioUrl(e.target.value);
                  if (found) setTrackDuration(found.durationSec);
                }
              }}
              className="w-full px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white"
            >
              {AMBIENT_SYNTH_PRESETS.map((p) => (
                <option key={p.audioUrl} value={p.audioUrl} className="bg-slate-900">
                  {p.label}
                </option>
              ))}
              {!audioUrl.startsWith('synth://') && (
                <option value="__custom__" className="bg-slate-900">Uploaded Audio ({audioUrl})</option>
              )}
            </select>

            <label className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-dashed border-white/20 bg-white/[0.03] hover:bg-white/[0.07] text-xs text-slate-200 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-emerald-400" />
              <span>Upload Audio File (.mp3, .wav, .ogg, .webm)</span>
              <input type="file" accept="audio/*" className="hidden" onChange={handleAudioUpload} />
            </label>
          </div>

          <label className="flex items-start gap-2 text-[11px] text-slate-300 p-2.5 rounded-xl bg-white/[0.03] border border-white/10 cursor-pointer">
            <input
              type="checkbox"
              checked={rightsConfirmed}
              onChange={(e) => setRightsConfirmed(e.target.checked)}
              className="mt-0.5"
            />
            <span>I confirm I own the rights or have permission to upload and share this audio track on my profile.</span>
          </label>

          <button
            type="submit"
            disabled={busy || (!editingTrackId && musicProfile.tracks.length >= 5)}
            className="w-full py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>
              {busy
                ? 'Saving...'
                : editingTrackId
                ? 'Update Track'
                : musicProfile.tracks.length >= 5
                ? 'Maximum 5 Tracks Reached'
                : 'Add Favourite Song'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};
