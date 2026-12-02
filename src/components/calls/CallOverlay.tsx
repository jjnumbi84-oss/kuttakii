import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  PhoneOff,
  Maximize2,
  Minimize2,
  Settings2,
  PhoneIncoming,
  X,
  History,
} from 'lucide-react';
import { apiFetch } from '../../utils/api.ts';
import type { ActiveCall } from '../../types/index.ts';
import type { RemoteStreamEntry } from '../../hooks/useWebRTC.ts';

interface CallOverlayProps {
  activeCall: ActiveCall | null;
  incomingCall: { call: ActiveCall; callerName: string; callerAvatar: string } | null;
  myUserId: string;
  localStream: MediaStream | null;
  remoteStreams: RemoteStreamEntry[];
  micMuted: boolean;
  cameraOn: boolean;
  screenSharing: boolean;
  mediaError: string | null;
  devices: { audioInputs: MediaDeviceInfo[]; videoInputs: MediaDeviceInfo[]; audioOutputs: MediaDeviceInfo[] };
  selectedAudioIn: string;
  selectedVideoIn: string;
  selectedAudioOut: string;
  onAcceptIncoming: (withVideo: boolean) => void;
  onDeclineIncoming: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare: () => void;
  onSwitchAudio: (id: string) => void;
  onSwitchVideo: (id: string) => void;
  onSwitchAudioOut: (id: string) => void;
  onLeaveCall: () => void;
  onClearError: () => void;
}

const VideoTile: React.FC<{
  stream: MediaStream | null;
  label: string;
  muted?: boolean;
  avatarUrl?: string;
  sinkId?: string;
}> = ({ stream, label, muted = false, avatarUrl, sinkId }) => {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (ref.current && stream) {
      ref.current.srcObject = stream;
    }
  }, [stream]);

  useEffect(() => {
    if (!muted && ref.current && sinkId && typeof (ref.current as any).setSinkId === 'function') {
      (ref.current as any).setSinkId(sinkId).catch(() => {});
    }
  }, [sinkId, muted]);

  const hasVideo = Boolean(stream && stream.getVideoTracks().some((t) => t.enabled && t.readyState === 'live'));

  return (
    <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#0b1120] aspect-video flex items-center justify-center">
      {stream && (
        <video
          ref={ref}
          autoPlay
          playsInline
          muted={muted}
          className={`w-full h-full object-cover ${hasVideo ? 'block' : 'hidden'}`}
        />
      )}
      {!hasVideo && (
        <div className="flex flex-col items-center gap-2">
          <img
            src={avatarUrl || '/src/assets/images/avatar_voyager.jpg'}
            alt={label}
            referrerPolicy="no-referrer"
            className="w-14 h-14 rounded-full object-cover border border-white/20"
          />
          <span className="text-xs text-slate-300">{label}</span>
        </div>
      )}
      <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/65 text-[11px] text-white">
        {label}
      </div>
    </div>
  );
};

export const CallOverlay: React.FC<CallOverlayProps> = ({
  activeCall,
  incomingCall,
  myUserId,
  localStream,
  remoteStreams,
  micMuted,
  cameraOn,
  screenSharing,
  mediaError,
  devices,
  selectedAudioIn,
  selectedVideoIn,
  selectedAudioOut,
  onAcceptIncoming,
  onDeclineIncoming,
  onToggleMute,
  onToggleCamera,
  onToggleScreenShare,
  onSwitchAudio,
  onSwitchVideo,
  onSwitchAudioOut,
  onLeaveCall,
  onClearError,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [callHistory, setCallHistory] = useState<any[]>([]);
  const [speakerView, setSpeakerView] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!activeCall) {
      setElapsedSec(0);
      setHistoryOpen(false);
      return;
    }
    const start = activeCall.started_at || Date.now();
    const timer = setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [activeCall?.id]);

  const loadHistory = async () => {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (next) {
      try {
        const res = await apiFetch<{ history: any[] }>('/api/calls/history');
        setCallHistory(res.history || []);
      } catch {
        setCallHistory([]);
      }
    }
  };

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  return (
    <>
      {/* Incoming Call Notification Banner */}
      {incomingCall && !activeCall && (
        <div className="fixed top-16 right-4 z-50 w-80 rounded-2xl border border-emerald-400/35 bg-[#090e1c]/95 backdrop-blur-2xl p-4 shadow-2xl space-y-3">
          <div className="flex items-center gap-3">
            <img
              src={incomingCall.callerAvatar || '/src/assets/images/avatar_voyager.jpg'}
              alt={incomingCall.callerName}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-full object-cover"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-white truncate">{incomingCall.callerName}</div>
              <div className="text-[11px] text-emerald-300 flex items-center gap-1">
                <PhoneIncoming className="w-3 h-3" />
                Incoming {incomingCall.call.call_type} call
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onAcceptIncoming(incomingCall.call.call_type === 'video')}
              className="flex-1 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-xs cursor-pointer"
            >
              Join Call
            </button>
            <button
              type="button"
              onClick={onDeclineIncoming}
              className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-xs cursor-pointer"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {/* Active Call Dock / Grid */}
      {activeCall && (
        <div
          className={`fixed z-40 transition-all ${
            expanded
              ? 'inset-4 md:inset-10 rounded-3xl border border-white/15 bg-[#070b17]/95 backdrop-blur-2xl shadow-2xl flex flex-col'
              : 'bottom-16 md:bottom-4 right-4 w-80 rounded-2xl border border-white/15 bg-[#070b17]/95 backdrop-blur-2xl shadow-2xl flex flex-col'
          }`}
        >
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-white capitalize">{activeCall.call_type} Room</span>
              <span className="font-mono text-xs text-emerald-300 tabular-nums">{mins}:{secs}</span>
              <span className="text-xs text-slate-400">· {activeCall.participants.length} in call</span>
            </div>
            <div className="flex items-center gap-1.5">
              {expanded && (
                <>
                  <button
                    type="button"
                    onClick={loadHistory}
                    className={`px-2.5 py-1 rounded-lg text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                      historyOpen ? 'bg-indigo-500/25 text-indigo-200' : 'bg-white/[0.06] text-slate-200'
                    }`}
                  >
                    <History className="w-3 h-3" /> History
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpeakerView((v) => !v)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.06] text-[11px] text-slate-200 cursor-pointer"
                  >
                    {speakerView ? 'Grid View' : 'Speaker View'}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-label="Toggle call size"
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {mediaError && (
            <div className="mx-4 mt-3 p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 flex items-center justify-between">
              <span>{mediaError}</span>
              <button onClick={onClearError} className="text-rose-300 hover:text-white"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}

          {historyOpen && expanded && (
            <div className="mx-4 mt-3 p-3 rounded-xl border border-white/10 bg-black/40 max-h-40 overflow-y-auto space-y-1.5 text-xs">
              <div className="font-semibold text-slate-300">Recent Call History</div>
              {callHistory.length === 0 ? (
                <p className="text-slate-400">No previous calls recorded.</p>
              ) : (
                callHistory.map((h) => (
                  <div key={h.id} className="flex items-center justify-between text-slate-300 py-1 border-b border-white/[0.05]">
                    <span className="capitalize">{h.call_type} · {h.scope_type}</span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {new Date(h.started_at).toLocaleString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {expanded && (
            <div className="flex-1 p-4 overflow-y-auto">
              <div className={`grid gap-3 ${speakerView ? 'grid-cols-1 max-w-3xl mx-auto' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'}`}>
                <VideoTile stream={localStream} label="You" muted />
                {activeCall.participants
                  .filter((p) => p.user_id !== myUserId)
                  .map((p) => {
                    const remote = remoteStreams.find((r) => r.userId === p.user_id);
                    return (
                      <VideoTile
                        key={p.user_id}
                        stream={remote?.stream || null}
                        label={p.display_name}
                        avatarUrl={p.avatar_url}
                        sinkId={selectedAudioOut}
                      />
                    );
                  })}
              </div>
            </div>
          )}

          {devicesOpen && (
            <div className="mx-4 mb-2 p-3 rounded-xl border border-white/10 bg-black/40 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Microphone</label>
                <select
                  value={selectedAudioIn}
                  onChange={(e) => onSwitchAudio(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white/[0.06] border border-white/10 text-white"
                >
                  {devices.audioInputs.map((d) => (
                    <option key={d.deviceId} value={d.deviceId} className="bg-slate-900">
                      {d.label || 'Microphone'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Speaker Output</label>
                <select
                  value={selectedAudioOut}
                  onChange={(e) => onSwitchAudioOut(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white/[0.06] border border-white/10 text-white"
                >
                  <option value="" className="bg-slate-900">System Default Speaker</option>
                  {devices.audioOutputs.map((d) => (
                    <option key={d.deviceId} value={d.deviceId} className="bg-slate-900">
                      {d.label || 'Speaker Output'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Camera</label>
                <select
                  value={selectedVideoIn}
                  onChange={(e) => onSwitchVideo(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white/[0.06] border border-white/10 text-white"
                >
                  {devices.videoInputs.map((d) => (
                    <option key={d.deviceId} value={d.deviceId} className="bg-slate-900">
                      {d.label || 'Camera'}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Call Controls */}
          <div className="px-4 py-3 border-t border-white/10 flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`p-2.5 rounded-xl transition-colors cursor-pointer ${
                micMuted ? 'bg-rose-500/20 text-rose-300' : 'bg-white/[0.08] text-white hover:bg-white/[0.15]'
              }`}
            >
              {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onToggleCamera}
              aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'}
              className={`p-2.5 rounded-xl transition-colors cursor-pointer ${
                cameraOn ? 'bg-emerald-400/20 text-emerald-300' : 'bg-white/[0.08] text-white hover:bg-white/[0.15]'
              }`}
            >
              {cameraOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onToggleScreenShare}
              aria-label="Toggle screen share"
              className={`p-2.5 rounded-xl transition-colors cursor-pointer ${
                screenSharing ? 'bg-indigo-400/25 text-indigo-300' : 'bg-white/[0.08] text-white hover:bg-white/[0.15]'
              }`}
            >
              <MonitorUp className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setDevicesOpen((v) => !v)}
              aria-label="Switch audio and video devices"
              className="p-2.5 rounded-xl bg-white/[0.08] text-white hover:bg-white/[0.15] cursor-pointer"
            >
              <Settings2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onLeaveCall}
              aria-label="Leave call"
              className="px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Leave</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
