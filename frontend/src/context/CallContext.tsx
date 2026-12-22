import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { CallSummary, ChatUser } from "../services/chatService";
import { startRingtone, stopRingtone } from "../utils/ringtone";
import { useChat, useChatEvents } from "./ChatContext";

export type CallPhase = "idle" | "outgoing" | "incoming" | "active";

export interface RemoteParticipant {
  user: ChatUser;
  stream: MediaStream | null;
  audio: boolean;
  video: boolean;
  connection: RTCPeerConnectionState | "new";
}

interface CallContextValue {
  phase: CallPhase;
  call: CallSummary | null;
  incoming: CallSummary | null;
  localStream: MediaStream | null;
  remotes: Record<number, RemoteParticipant>;
  micOn: boolean;
  camOn: boolean;
  sharingScreen: boolean;
  startedAt: number | null;
  notice: string | null;
  minimized: boolean;
  setMinimized: (value: boolean) => void;
  startCall: (conversationId: number, media: "video" | "audio") => Promise<void>;
  acceptCall: (asAudioOnly?: boolean) => Promise<void>;
  declineCall: () => void;
  joinActiveCall: (call: CallSummary) => Promise<void>;
  hangUp: () => void;
  toggleMic: () => void;
  toggleCam: () => void;
  toggleScreenShare: () => Promise<void>;
  clearNotice: () => void;
}

const CallContext = createContext<CallContextValue | undefined>(undefined);

type Signal =
  | { type: "offer" | "answer"; sdp: string }
  | { type: "candidate"; candidate: RTCIceCandidateInit };

function mediaErrorMessage(error: unknown): string {
  if (!navigator.mediaDevices?.getUserMedia) {
    return "Calls need a secure connection. Open E-Bayad with https:// (or on localhost) to use the camera and microphone.";
  }
  const name = (error as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Camera and microphone access is blocked. Allow it in your browser's site settings, then try again.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "No microphone was found on this device.";
  }
  if (name === "NotReadableError") {
    return "Your camera or microphone is being used by another app. Close it and try again.";
  }
  return "Couldn't start the camera or microphone.";
}

async function getMedia(media: "video" | "audio"): Promise<{ stream: MediaStream; video: boolean }> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("insecure");
  }
  if (media === "video") {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
      });
      return { stream, video: true };
    } catch (error) {
      const name = (error as { name?: string })?.name;
      // No camera (or it's busy): fall back to a voice call instead of failing.
      if (name !== "NotFoundError" && name !== "OverconstrainedError" && name !== "NotReadableError") {
        throw error;
      }
    }
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
    video: false,
  });
  return { stream, video: false };
}

export function CallProvider({ children }: { children: ReactNode }) {
  const { bootstrap, send } = useChat();
  const [phase, setPhase] = useState<CallPhase>("idle");
  const [call, setCall] = useState<CallSummary | null>(null);
  const [incoming, setIncoming] = useState<CallSummary | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remotes, setRemotes] = useState<Record<number, RemoteParticipant>>({});
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [sharingScreen, setSharingScreen] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [minimized, setMinimized] = useState(false);

  const peers = useRef(new Map<number, RTCPeerConnection>());
  const pendingCandidates = useRef(new Map<number, RTCIceCandidateInit[]>());
  const localRef = useRef<MediaStream | null>(null);
  const screenTrackRef = useRef<MediaStreamTrack | null>(null);
  const callRef = useRef<CallSummary | null>(null);
  const phaseRef = useRef<CallPhase>("idle");
  const pendingStart = useRef<{ media: "video" | "audio" } | null>(null);
  const micRef = useRef(true);
  const camRef = useRef(true);

  useEffect(() => {
    callRef.current = call;
  }, [call]);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const iceServers = useMemo(
    () => bootstrap?.ice_servers ?? [{ urls: ["stun:stun.l.google.com:19302"] }],
    [bootstrap],
  );

  const resetCall = useCallback((message?: string) => {
    stopRingtone();
    peers.current.forEach((pc) => pc.close());
    peers.current.clear();
    pendingCandidates.current.clear();
    localRef.current?.getTracks().forEach((t) => t.stop());
    screenTrackRef.current?.stop();
    screenTrackRef.current = null;
    localRef.current = null;
    pendingStart.current = null;
    setLocalStream(null);
    setRemotes({});
    setCall(null);
    callRef.current = null;
    setPhase("idle");
    phaseRef.current = "idle";
    setSharingScreen(false);
    setStartedAt(null);
    setMinimized(false);
    setMicOn(true);
    setCamOn(true);
    micRef.current = true;
    camRef.current = true;
    if (message) setNotice(message);
  }, []);

  const sendSignal = useCallback(
    (to: number, data: Signal) => {
      const current = callRef.current;
      if (current) send({ type: "rtc.signal", call_id: current.call_id, to, data });
    },
    [send],
  );

  const ensurePeer = useCallback(
    (user: ChatUser): RTCPeerConnection => {
      const existing = peers.current.get(user.id);
      if (existing) return existing;
      const pc = new RTCPeerConnection({ iceServers });
      peers.current.set(user.id, pc);
      localRef.current?.getTracks().forEach((track) => {
        pc.addTrack(track, localRef.current!);
      });
      // Answered a video call with audio only (or no camera): still receive
      // the other side's video.
      if (callRef.current?.media === "video" && !localRef.current?.getVideoTracks().length) {
        pc.addTransceiver("video", { direction: "recvonly" });
      }
      if (screenTrackRef.current) {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        void sender?.replaceTrack(screenTrackRef.current);
      }
      pc.onicecandidate = (event) => {
        if (event.candidate) sendSignal(user.id, { type: "candidate", candidate: event.candidate.toJSON() });
      };
      pc.ontrack = (event) => {
        const stream = event.streams[0] ?? new MediaStream([event.track]);
        setRemotes((current) => ({
          ...current,
          [user.id]: { ...(current[user.id] ?? { user, audio: true, video: true, connection: "new" }), user, stream },
        }));
      };
      pc.onconnectionstatechange = () => {
        setRemotes((current) =>
          current[user.id]
            ? { ...current, [user.id]: { ...current[user.id], connection: pc.connectionState } }
            : current,
        );
      };
      setRemotes((current) => ({
        ...current,
        [user.id]: current[user.id] ?? { user, stream: null, audio: true, video: true, connection: "new" },
      }));
      return pc;
    },
    [iceServers, sendSignal],
  );

  const flushCandidates = useCallback(async (userId: number, pc: RTCPeerConnection) => {
    const queued = pendingCandidates.current.get(userId) ?? [];
    pendingCandidates.current.delete(userId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(candidate);
      } catch {
        // Stale candidates are harmless.
      }
    }
  }, []);

  const announceMedia = useCallback(() => {
    const current = callRef.current;
    if (current) {
      send({ type: "call.media", call_id: current.call_id, audio: micRef.current, video: camRef.current });
    }
  }, [send]);

  const acquireMedia = useCallback(async (media: "video" | "audio") => {
    const { stream, video } = await getMedia(media);
    localRef.current = stream;
    setLocalStream(stream);
    camRef.current = video;
    setCamOn(video);
    micRef.current = true;
    setMicOn(true);
    return stream;
  }, []);

  const startCall = useCallback(
    async (conversationId: number, media: "video" | "audio") => {
      if (phaseRef.current !== "idle") return;
      setNotice(null);
      try {
        await acquireMedia(media);
      } catch (error) {
        setNotice(mediaErrorMessage(error));
        return;
      }
      pendingStart.current = { media };
      setPhase("outgoing");
      phaseRef.current = "outgoing";
      if (!send({ type: "call.start", conversation_id: conversationId, media })) {
        resetCall("You're offline right now. Check your connection and try again.");
      }
    },
    [acquireMedia, resetCall, send],
  );

  const joinCall = useCallback(
    async (target: CallSummary, asAudioOnly: boolean) => {
      stopRingtone();
      setNotice(null);
      try {
        await acquireMedia(asAudioOnly ? "audio" : target.media);
      } catch (error) {
        setNotice(mediaErrorMessage(error));
        send({ type: "call.decline", call_id: target.call_id });
        setIncoming(null);
        return;
      }
      setIncoming(null);
      setCall(target);
      callRef.current = target;
      setPhase("active");
      phaseRef.current = "active";
      setStartedAt(Date.now());
      send({ type: "call.join", call_id: target.call_id });
    },
    [acquireMedia, send],
  );

  const acceptCall = useCallback(
    async (asAudioOnly = false) => {
      if (incoming) await joinCall(incoming, asAudioOnly);
    },
    [incoming, joinCall],
  );

  const joinActiveCall = useCallback(
    async (target: CallSummary) => {
      if (phaseRef.current !== "idle") return;
      await joinCall(target, false);
    },
    [joinCall],
  );

  const declineCall = useCallback(() => {
    if (incoming) send({ type: "call.decline", call_id: incoming.call_id });
    stopRingtone();
    setIncoming(null);
  }, [incoming, send]);

  const hangUp = useCallback(() => {
    const current = callRef.current;
    if (current) send({ type: "call.leave", call_id: current.call_id });
    resetCall();
  }, [resetCall, send]);

  const toggleMic = useCallback(() => {
    const next = !micRef.current;
    micRef.current = next;
    localRef.current?.getAudioTracks().forEach((t) => (t.enabled = next));
    setMicOn(next);
    announceMedia();
  }, [announceMedia]);

  const toggleCam = useCallback(() => {
    const tracks = localRef.current?.getVideoTracks() ?? [];
    if (!tracks.length) {
      setNotice("No camera is available for this call.");
      return;
    }
    const next = !camRef.current;
    camRef.current = next;
    tracks.forEach((t) => (t.enabled = next));
    setCamOn(next);
    announceMedia();
  }, [announceMedia]);

  const stopScreenShare = useCallback(() => {
    const cameraTrack = localRef.current?.getVideoTracks()[0] ?? null;
    peers.current.forEach((pc) => {
      const sender = pc.getSenders().find((s) => s.track?.kind === "video" || s.track === screenTrackRef.current);
      void sender?.replaceTrack(cameraTrack);
    });
    screenTrackRef.current?.stop();
    screenTrackRef.current = null;
    setSharingScreen(false);
  }, []);

  const toggleScreenShare = useCallback(async () => {
    if (screenTrackRef.current) {
      stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setNotice("Screen sharing isn't supported on this device.");
      return;
    }
    if (!localRef.current?.getVideoTracks().length) {
      setNotice("Screen sharing is available in video calls.");
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = display.getVideoTracks()[0];
      screenTrackRef.current = track;
      peers.current.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        void sender?.replaceTrack(track);
      });
      track.onended = () => stopScreenShare();
      setSharingScreen(true);
    } catch {
      // The person cancelled the picker.
    }
  }, [stopScreenShare]);

  // Incoming ringtone while a call is ringing for us.
  useEffect(() => {
    if (incoming && phase === "idle") startRingtone("incoming");
    else if (phase === "outgoing") startRingtone("outgoing");
    else stopRingtone();
  }, [incoming, phase]);

  useEffect(() => () => stopRingtone(), []);

  useChatEvents(async (event) => {
    const me = bootstrap?.me.id;
    switch (event.type) {
      case "ready": {
        const ringing = (event.ringing as CallSummary[]) ?? [];
        if (phaseRef.current === "idle" && ringing.length) setIncoming(ringing[0]);
        break;
      }
      case "call.started": {
        const started = event.call as CallSummary;
        if (pendingStart.current) {
          pendingStart.current = null;
          setCall(started);
          callRef.current = started;
        }
        break;
      }
      case "call.exists": {
        const existing = event.call as CallSummary;
        if (phaseRef.current === "outgoing" && !callRef.current) {
          // Someone already started a call here: join it instead.
          pendingStart.current = null;
          setCall(existing);
          callRef.current = existing;
          setPhase("active");
          phaseRef.current = "active";
          setStartedAt(Date.now());
          send({ type: "call.join", call_id: existing.call_id });
        }
        break;
      }
      case "call.error": {
        if (phaseRef.current === "outgoing" && !callRef.current) resetCall(String(event.message ?? "Couldn't start the call."));
        else setNotice(String(event.message ?? "Something went wrong with the call."));
        break;
      }
      case "call.incoming": {
        const ringing = event.call as CallSummary;
        if (ringing.caller.id === me) break;
        if (phaseRef.current !== "idle") {
          // Already on a call: let the caller know we're busy.
          send({ type: "call.decline", call_id: ringing.call_id });
          break;
        }
        setIncoming(ringing);
        break;
      }
      case "call.answered_elsewhere": {
        setIncoming((current) => (current?.call_id === event.call_id ? null : current));
        break;
      }
      case "call.joined": {
        // We're the newcomer: we send the offers to everyone already there.
        const participants = (event.participants as ChatUser[]) ?? [];
        for (const user of participants) {
          const pc = ensurePeer(user);
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendSignal(user.id, { type: "offer", sdp: offer.sdp ?? "" });
          } catch (error) {
            console.error("Offer failed", error);
          }
        }
        announceMedia();
        break;
      }
      case "call.participant_joined": {
        const user = event.user as ChatUser;
        if (phaseRef.current === "outgoing") {
          setPhase("active");
          phaseRef.current = "active";
          setStartedAt(Date.now());
        }
        ensurePeer(user);
        announceMedia();
        break;
      }
      case "rtc.signal": {
        const from = event.from as number;
        const data = event.data as Signal;
        const current = callRef.current;
        if (!current || event.call_id !== current.call_id) break;
        let pc = peers.current.get(from);
        if (!pc) {
          // Offer from someone we haven't set up yet - we know them from the
          // participant_joined event, but be defensive.
          pc = ensurePeer({ id: from, name: "Participant", avatar_url: null, role: "client", subtitle: null });
        }
        try {
          if (data.type === "offer") {
            await pc.setRemoteDescription({ type: "offer", sdp: data.sdp });
            await flushCandidates(from, pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendSignal(from, { type: "answer", sdp: answer.sdp ?? "" });
          } else if (data.type === "answer") {
            await pc.setRemoteDescription({ type: "answer", sdp: data.sdp });
            await flushCandidates(from, pc);
          } else if (data.type === "candidate") {
            if (pc.remoteDescription) await pc.addIceCandidate(data.candidate);
            else
              pendingCandidates.current.set(from, [
                ...(pendingCandidates.current.get(from) ?? []),
                data.candidate,
              ]);
          }
        } catch (error) {
          console.error("Signal handling failed", error);
        }
        break;
      }
      case "call.media": {
        const userId = event.user_id as number;
        setRemotes((current) =>
          current[userId]
            ? {
                ...current,
                [userId]: { ...current[userId], audio: Boolean(event.audio), video: Boolean(event.video) },
              }
            : current,
        );
        break;
      }
      case "call.participant_left": {
        const userId = event.user_id as number;
        peers.current.get(userId)?.close();
        peers.current.delete(userId);
        setRemotes((current) => {
          const next = { ...current };
          delete next[userId];
          return next;
        });
        break;
      }
      case "call.declined": {
        const user = event.user as ChatUser;
        if (callRef.current?.conversation_kind === "group") setNotice(`${user.name} declined the call.`);
        break;
      }
      case "call.ended": {
        if (incoming?.call_id === event.call_id) {
          stopRingtone();
          setIncoming(null);
        }
        if (callRef.current?.call_id === event.call_id) {
          const reason = String(event.reason ?? "");
          resetCall(
            reason === "declined"
              ? "The call was declined."
              : reason === "missed"
                ? "No answer."
                : "Call ended.",
          );
        }
        break;
      }
      case "call.unavailable": {
        if (callRef.current?.call_id === event.call_id) resetCall("That call has already ended.");
        setIncoming(null);
        break;
      }
      case "disconnected": {
        if (phaseRef.current !== "idle") resetCall("Connection lost. The call ended.");
        break;
      }
    }
  });

  // Hang up cleanly if the tab closes mid-call.
  useEffect(() => {
    const onUnload = () => {
      const current = callRef.current;
      if (current) send({ type: "call.leave", call_id: current.call_id });
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [send]);

  // Auto-dismiss notices.
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(id);
  }, [notice]);

  const value = useMemo<CallContextValue>(
    () => ({
      phase,
      call,
      incoming,
      localStream,
      remotes,
      micOn,
      camOn,
      sharingScreen,
      startedAt,
      notice,
      minimized,
      setMinimized,
      startCall,
      acceptCall,
      declineCall,
      joinActiveCall,
      hangUp,
      toggleMic,
      toggleCam,
      toggleScreenShare,
      clearNotice: () => setNotice(null),
    }),
    [
      phase,
      call,
      incoming,
      localStream,
      remotes,
      micOn,
      camOn,
      sharingScreen,
      startedAt,
      notice,
      minimized,
      startCall,
      acceptCall,
      declineCall,
      joinActiveCall,
      hangUp,
      toggleMic,
      toggleCam,
      toggleScreenShare,
    ],
  );

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}

export function useCall(): CallContextValue {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error("useCall must be used within CallProvider");
  return ctx;
}
