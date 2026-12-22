import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useCall, type RemoteParticipant } from "../../context/CallContext";
import { useAuth } from "../../context/AuthContext";
import { Avatar } from "../Avatar";

function useElapsed(startedAt: number | null): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);
  if (!startedAt) return "";
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

function StreamVideo({
  stream,
  muted,
  mirror,
  className = "",
}: {
  stream: MediaStream | null;
  muted?: boolean;
  mirror?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) {
      ref.current.srcObject = stream;
    }
  }, [stream]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`${className} ${mirror ? "-scale-x-100" : ""}`}
    />
  );
}

function RemoteTile({ remote, large }: { remote: RemoteParticipant; large: boolean }) {
  const hasVideo =
    remote.video && remote.stream && remote.stream.getVideoTracks().some((t) => t.readyState === "live");
  const connecting = remote.connection === "new" || remote.connection === "connecting";
  const failed = remote.connection === "failed" || remote.connection === "disconnected";
  return (
    <div className="relative flex h-full min-h-0 w-full items-center justify-center overflow-hidden rounded-2xl bg-slate-800">
      {/* Always render the media element so audio plays even when video is off. */}
      <StreamVideo
        stream={remote.stream}
        className={`h-full w-full ${large ? "object-contain" : "object-cover"} ${hasVideo ? "" : "hidden"}`}
      />
      {!hasVideo && (
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="rounded-full ring-4 ring-white/10">
            <Avatar name={remote.user.name} avatarUrl={remote.user.avatar_url} size="lg" />
          </div>
          <p className="text-sm text-white/70">
            {failed ? "Connection problem…" : connecting ? "Connecting…" : remote.video ? "" : "Camera off"}
          </p>
        </div>
      )}
      <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-black/45 px-3 py-1 text-sm font-medium text-white backdrop-blur">
        {!remote.audio && <MicOff className="h-3.5 w-3.5 text-rose-300" aria-label="Muted" />}
        {remote.user.name}
      </div>
    </div>
  );
}

function ControlButton({
  label,
  onClick,
  active = true,
  danger = false,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={!danger ? !active : undefined}
      className={`inline-flex h-14 w-14 items-center justify-center rounded-full transition-all active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
        danger
          ? "bg-rose-600 text-white hover:bg-rose-700"
          : active
            ? "bg-white/15 text-white hover:bg-white/25"
            : "bg-white text-slate-900 hover:bg-white/90"
      }`}
    >
      {children}
    </button>
  );
}

function IncomingCall() {
  const { incoming, acceptCall, declineCall } = useCall();
  if (!incoming) return null;
  const isVideo = incoming.media === "video";
  const title =
    incoming.conversation_kind === "group" && incoming.conversation_name
      ? incoming.conversation_name
      : incoming.caller.name;
  return (
    <div className="fixed inset-x-0 top-4 z-[130] flex justify-center px-4" role="alertdialog" aria-label="Incoming call">
      <div className="modal-panel flex w-full max-w-md items-center gap-4 rounded-3xl bg-ink/95 p-4 text-white shadow-2xl ring-1 ring-white/10 backdrop-blur">
        <div className="ring-pulse rounded-full">
          <Avatar name={incoming.caller.name} avatarUrl={incoming.caller.avatar_url} size="lg" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg font-semibold">{title}</p>
          <p className="truncate text-sm text-white/70">
            {incoming.conversation_kind === "group" ? `${incoming.caller.name} is calling the group` : "is calling you"} ·{" "}
            {isVideo ? "Video call" : "Voice call"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={declineCall}
            aria-label="Decline"
            title="Decline"
            className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-rose-600 hover:bg-rose-700"
          >
            <PhoneOff className="h-5 w-5" />
          </button>
          {isVideo && (
            <button
              type="button"
              onClick={() => void acceptCall(true)}
              aria-label="Answer with voice only"
              title="Answer with voice only"
              className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
            >
              <Phone className="h-5 w-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => void acceptCall(false)}
            aria-label={isVideo ? "Answer with video" : "Answer"}
            title={isVideo ? "Answer with video" : "Answer"}
            className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500 hover:bg-emerald-600"
          >
            {isVideo ? <Video className="h-5 w-5" /> : <Phone className="h-5 w-5" />}
          </button>
        </div>
      </div>
    </div>
  );
}

function ActiveCall() {
  const {
    phase,
    call,
    localStream,
    remotes,
    micOn,
    camOn,
    sharingScreen,
    startedAt,
    minimized,
    setMinimized,
    hangUp,
    toggleMic,
    toggleCam,
    toggleScreenShare,
  } = useCall();
  const { user } = useAuth();
  const elapsed = useElapsed(phase === "active" ? startedAt : null);

  if (phase !== "outgoing" && phase !== "active") return null;

  const remoteList = Object.values(remotes);
  const isVideo = call?.media !== "audio";
  const hasLocalVideo = Boolean(localStream?.getVideoTracks().length) && camOn;
  const title =
    call?.conversation_kind === "group" && call.conversation_name
      ? call.conversation_name
      : remoteList[0]?.user.name ?? "Calling…";
  const status = phase === "outgoing" ? "Ringing…" : remoteList.length ? elapsed : "Waiting for others…";
  const canShare = isVideo && typeof navigator.mediaDevices?.getDisplayMedia === "function";

  if (minimized) {
    const first = remoteList[0];
    return (
      <div className="fixed bottom-4 right-4 z-[120] w-72 overflow-hidden rounded-2xl bg-ink text-white shadow-2xl ring-1 ring-white/10">
        <div className="relative aspect-video bg-slate-800">
          {first ? (
            <RemoteTile remote={first} large={false} />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-white/70">{status}</div>
          )}
          {/* Keep everyone's audio playing while minimized. */}
          {remoteList.slice(1).map((r) => (
            <StreamVideo key={r.user.id} stream={r.stream} className="hidden" />
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{title}</p>
            <p className="text-xs text-white/60">{status}</p>
          </div>
          <div className="flex gap-1.5">
            <button type="button" onClick={toggleMic} aria-label={micOn ? "Mute" : "Unmute"} className="rounded-full bg-white/15 p-2 hover:bg-white/25">
              {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
            </button>
            <button type="button" onClick={() => setMinimized(false)} aria-label="Expand call" className="rounded-full bg-white/15 p-2 hover:bg-white/25">
              <Maximize2 className="h-4 w-4" />
            </button>
            <button type="button" onClick={hangUp} aria-label="Hang up" className="rounded-full bg-rose-600 p-2 hover:bg-rose-700">
              <PhoneOff className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const gridClass =
    remoteList.length <= 1
      ? "grid-cols-1"
      : remoteList.length <= 4
        ? "grid-cols-1 sm:grid-cols-2"
        : "grid-cols-2 lg:grid-cols-3";

  return (
    <div className="fixed inset-0 z-[120] flex flex-col bg-gradient-to-b from-slate-950 to-ink text-white" role="dialog" aria-label="Call">
      <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-semibold">{title}</p>
          <p className="text-sm text-white/60">
            {isVideo ? "Video call" : "Voice call"} · {status}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMinimized(true)}
          className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-sm hover:bg-white/20"
        >
          <Minimize2 className="h-4 w-4" /> Minimize
        </button>
      </div>

      <div className="relative min-h-0 flex-1 px-3 pb-3 sm:px-6">
        {remoteList.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
            <div className="ring-pulse rounded-full">
              <Avatar name={title} avatarUrl={null} size="lg" />
            </div>
            <p className="text-white/70">{status}</p>
          </div>
        ) : (
          <div className={`grid h-full auto-rows-fr gap-3 ${gridClass}`}>
            {remoteList.map((remote) => (
              <RemoteTile key={remote.user.id} remote={remote} large={remoteList.length === 1} />
            ))}
          </div>
        )}

        {isVideo && (
          <div className="absolute bottom-6 right-6 h-32 w-24 overflow-hidden rounded-xl bg-slate-700 shadow-xl ring-2 ring-white/20 sm:h-40 sm:w-56">
            {hasLocalVideo ? (
              <StreamVideo stream={localStream} muted mirror={!sharingScreen} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center">
                <Avatar name={user?.name ?? "You"} avatarUrl={user?.avatar_url} size="md" />
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-center gap-3 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2">
        <ControlButton label={micOn ? "Mute microphone" : "Unmute microphone"} onClick={toggleMic} active={micOn}>
          {micOn ? <Mic className="h-6 w-6" /> : <MicOff className="h-6 w-6" />}
        </ControlButton>
        {isVideo && (
          <ControlButton label={camOn ? "Turn camera off" : "Turn camera on"} onClick={toggleCam} active={camOn}>
            {camOn ? <Video className="h-6 w-6" /> : <VideoOff className="h-6 w-6" />}
          </ControlButton>
        )}
        {canShare && (
          <ControlButton
            label={sharingScreen ? "Stop sharing screen" : "Share screen"}
            onClick={() => void toggleScreenShare()}
            active={!sharingScreen}
          >
            <MonitorUp className="h-6 w-6" />
          </ControlButton>
        )}
        <ControlButton label="Hang up" onClick={hangUp} danger>
          <PhoneOff className="h-6 w-6" />
        </ControlButton>
      </div>
    </div>
  );
}

function CallNotice() {
  const { notice, clearNotice } = useCall();
  if (!notice) return null;
  return (
    <div className="fixed bottom-4 left-1/2 z-[140] w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2" role="status">
      <div className="modal-panel flex items-start gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-white shadow-2xl">
        <Phone className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-300" aria-hidden />
        <p className="flex-1">{notice}</p>
        <button type="button" onClick={clearNotice} aria-label="Dismiss" className="text-white/60 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/** Renders every call surface; mounted once per portal layout. */
export function CallLayer() {
  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      <IncomingCall />
      <ActiveCall />
      <CallNotice />
    </>,
    document.body,
  );
}
