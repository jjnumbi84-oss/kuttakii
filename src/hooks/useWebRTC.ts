import { useCallback, useEffect, useRef, useState } from 'react';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }],
};

export interface RemoteStreamEntry {
  userId: string;
  stream: MediaStream;
}

export function useWebRTC(
  myUserId: string | null,
  activeCallId: string | null,
  wsSend: (payload: unknown) => void
) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<RemoteStreamEntry[]>([]);
  const [micMuted, setMicMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [devices, setDevices] = useState<{ audioInputs: MediaDeviceInfo[]; videoInputs: MediaDeviceInfo[]; audioOutputs: MediaDeviceInfo[] }>({
    audioInputs: [],
    videoInputs: [],
    audioOutputs: [],
  });
  const [selectedAudioIn, setSelectedAudioIn] = useState<string>('');
  const [selectedVideoIn, setSelectedVideoIn] = useState<string>('');
  const [selectedAudioOut, setSelectedAudioOut] = useState<string>('');

  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices({
        audioInputs: list.filter((d) => d.kind === 'audioinput'),
        videoInputs: list.filter((d) => d.kind === 'videoinput'),
        audioOutputs: list.filter((d) => d.kind === 'audiooutput'),
      });
    } catch {
      // ignore enumeration failures
    }
  }, []);

  const stopLocalMedia = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setLocalStream(null);
    setScreenSharing(false);
    for (const pc of peersRef.current.values()) {
      pc.close();
    }
    peersRef.current.clear();
    setRemoteStreams([]);
  }, []);

  const startLocalMedia = useCallback(
    async (withVideo: boolean, audioDeviceId?: string, videoDeviceId?: string) => {
      setMediaError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaError('Audio/video calling is not supported in this browser context.');
        return null;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: audioDeviceId ? { deviceId: { exact: audioDeviceId } } : true,
          video: withVideo ? (videoDeviceId ? { deviceId: { exact: videoDeviceId } } : true) : false,
        });
        localStreamRef.current?.getTracks().forEach((t) => t.stop());
        localStreamRef.current = stream;
        setLocalStream(stream);
        setMicMuted(false);
        setCameraOn(withVideo);
        await refreshDevices();

        // Attach tracks to any existing peer connections
        for (const pc of peersRef.current.values()) {
          const senders = pc.getSenders();
          stream.getTracks().forEach((track) => {
            const existingSender = senders.find((s) => s.track?.kind === track.kind);
            if (existingSender) {
              existingSender.replaceTrack(track);
            } else {
              pc.addTrack(track, stream);
            }
          });
        }
        return stream;
      } catch (err: any) {
        if (withVideo && (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError')) {
          setMediaError('Camera permission is required to start video.');
        } else if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          setMediaError('Microphone permission is required to join voice.');
        } else {
          setMediaError(err?.message || 'Unable to access microphone or camera.');
        }
        return null;
      }
    },
    [refreshDevices]
  );

  const createPeerConnection = useCallback(
    (peerUserId: string) => {
      const existing = peersRef.current.get(peerUserId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peersRef.current.set(peerUserId, pc);

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.onicecandidate = (e) => {
        if (e.candidate && activeCallId) {
          wsSend({
            type: 'webrtc:signal',
            targetUserId: peerUserId,
            callId: activeCallId,
            signal: { kind: 'ice', candidate: e.candidate },
          });
        }
      };

      pc.ontrack = (e) => {
        const stream = e.streams[0];
        if (!stream) return;
        setRemoteStreams((prev) => {
          const filtered = prev.filter((p) => p.userId !== peerUserId);
          return [...filtered, { userId: peerUserId, stream }];
        });
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          peersRef.current.delete(peerUserId);
          setRemoteStreams((prev) => prev.filter((p) => p.userId !== peerUserId));
        }
      };

      return pc;
    },
    [activeCallId, wsSend]
  );

  const initiateOfferToPeer = useCallback(
    async (peerUserId: string) => {
      if (!activeCallId || !myUserId || peerUserId === myUserId) return;
      const pc = createPeerConnection(peerUserId);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      wsSend({
        type: 'webrtc:signal',
        targetUserId: peerUserId,
        callId: activeCallId,
        signal: { kind: 'offer', sdp: pc.localDescription },
      });
    },
    [activeCallId, createPeerConnection, myUserId, wsSend]
  );

  const handleSignal = useCallback(
    async (fromUserId: string, signal: any) => {
      if (!activeCallId) return;
      const pc = createPeerConnection(fromUserId);

      try {
        if (signal.kind === 'offer' && signal.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          wsSend({
            type: 'webrtc:signal',
            targetUserId: fromUserId,
            callId: activeCallId,
            signal: { kind: 'answer', sdp: pc.localDescription },
          });
        } else if (signal.kind === 'answer' && signal.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        } else if (signal.kind === 'ice' && signal.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
        }
      } catch (err) {
        console.error('WebRTC signal error:', err);
      }
    },
    [activeCallId, createPeerConnection, wsSend]
  );

  const toggleMute = useCallback(() => {
    const next = !micMuted;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMicMuted(next);
    if (activeCallId) {
      wsSend({ type: 'call:media-state', callId: activeCallId, muted: next, videoOn: cameraOn, screenSharing });
    }
  }, [activeCallId, cameraOn, micMuted, screenSharing, wsSend]);

  const toggleCamera = useCallback(async () => {
    if (!cameraOn) {
      const stream = await startLocalMedia(true, selectedAudioIn, selectedVideoIn);
      if (stream && activeCallId) {
        wsSend({ type: 'call:media-state', callId: activeCallId, muted: micMuted, videoOn: true, screenSharing });
      }
    } else {
      localStreamRef.current?.getVideoTracks().forEach((t) => t.stop());
      setCameraOn(false);
      if (activeCallId) {
        wsSend({ type: 'call:media-state', callId: activeCallId, muted: micMuted, videoOn: false, screenSharing });
      }
    }
  }, [activeCallId, cameraOn, micMuted, screenSharing, selectedAudioIn, selectedVideoIn, startLocalMedia, wsSend]);

  const toggleScreenShare = useCallback(async () => {
    if (!screenSharing) {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        setMediaError('Screen sharing is not supported in this browser.');
        return;
      }
      try {
        const scr = await navigator.mediaDevices.getDisplayMedia({ video: true });
        screenStreamRef.current = scr;
        const videoTrack = scr.getVideoTracks()[0];
        for (const pc of peersRef.current.values()) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (sender) sender.replaceTrack(videoTrack);
          else pc.addTrack(videoTrack, scr);
        }
        videoTrack.onended = () => {
          setScreenSharing(false);
        };
        setScreenSharing(true);
        if (activeCallId) {
          wsSend({ type: 'call:media-state', callId: activeCallId, muted: micMuted, videoOn: cameraOn, screenSharing: true });
        }
      } catch {
        setMediaError('Screen share permission was cancelled.');
      }
    } else {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setScreenSharing(false);
      if (activeCallId) {
        wsSend({ type: 'call:media-state', callId: activeCallId, muted: micMuted, videoOn: cameraOn, screenSharing: false });
      }
    }
  }, [activeCallId, cameraOn, micMuted, screenSharing, wsSend]);

  const switchAudioDevice = useCallback(
    async (deviceId: string) => {
      setSelectedAudioIn(deviceId);
      await startLocalMedia(cameraOn, deviceId, selectedVideoIn);
    },
    [cameraOn, selectedVideoIn, startLocalMedia]
  );

  const switchVideoDevice = useCallback(
    async (deviceId: string) => {
      setSelectedVideoIn(deviceId);
      if (cameraOn) {
        await startLocalMedia(true, selectedAudioIn, deviceId);
      }
    },
    [cameraOn, selectedAudioIn, startLocalMedia]
  );

  const switchAudioOutput = useCallback((deviceId: string) => {
    setSelectedAudioOut(deviceId);
  }, []);

  useEffect(() => {
    if (!activeCallId) {
      stopLocalMedia();
    }
  }, [activeCallId, stopLocalMedia]);

  return {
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
    startLocalMedia,
    stopLocalMedia,
    initiateOfferToPeer,
    handleSignal,
    toggleMute,
    toggleCamera,
    toggleScreenShare,
    switchAudioDevice,
    switchVideoDevice,
    switchAudioOutput,
    setMediaError,
  };
}
