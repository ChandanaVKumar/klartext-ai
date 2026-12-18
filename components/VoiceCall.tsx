"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, MonitorUp, Phone, PhoneOff, VideoOff } from "lucide-react";
import type { Room } from "livekit-client";

export type CallContext = "letter" | "move" | "formation" | "vehicle";

const CONTEXT_LABEL: Record<CallContext, string> = {
  letter: "Understanding a letter",
  move: "Moving home",
  formation: "Starting a business",
  vehicle: "A vehicle task",
};

interface CompanionStatus {
  configured?: boolean;
  started?: number | null;
  ended?: number | null;
  status?: string;
  caption?: string;
  reservationsUsed?: number;
  reservationsLimit?: number;
  offline?: boolean;
  error?: string;
}

export type Phase = "idle" | "connecting" | "live" | "ending";

async function api(body?: object): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const response = await fetch("/api/voice/call", body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : { cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, data };
}

function clock(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * In-app Mazed Percept-1 voice + vision call. The browser joins a LiveKit room minted
 * by the local companion; audio and any explicitly shared camera/screen go to Mazed.
 */
export function VoiceCall({ context: initialContext = "letter", lockContext = false, compact = false, onPhaseChange, brief }: {
  context?: CallContext;
  lockContext?: boolean;
  compact?: boolean;
  /** Lets a host (such as a dialog) avoid closing while a call is connecting or live. */
  onPhaseChange?: (phase: Phase) => void;
  /** Masked case brief (Klara's plan) so the voice agent answers from the same plan. */
  brief?: string;
}) {
  const [context, setContext] = useState<CallContext>(initialContext);
  const [status, setStatus] = useState<CompanionStatus | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [consent, setConsent] = useState(false);
  const [message, setMessage] = useState("");
  const [caption, setCaption] = useState("");
  const [remaining, setRemaining] = useState(120);
  const [sharing, setSharing] = useState<"camera" | "screen" | null>(null);
  const room = useRef<Room | null>(null);
  const stopToken = useRef("");
  const endsAt = useRef(0);
  const audioHost = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLVideoElement>(null);
  const ending = useRef(false);

  useEffect(() => { if (phase === "idle") setContext(initialContext); }, [initialContext, phase]);
  useEffect(() => { onPhaseChange?.(phase); }, [phase, onPhaseChange]);

  const refresh = useCallback(async () => {
    const { data } = await api().catch(() => ({ data: { offline: true } as Record<string, unknown> }));
    setStatus(data as CompanionStatus);
    return data as CompanionStatus;
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const stopSharing = useCallback(async () => {
    const local = room.current?.localParticipant;
    if (local) await Promise.allSettled([local.setCameraEnabled(false), local.setScreenShareEnabled(false)]);
    if (preview.current) preview.current.srcObject = null;
    setSharing(null);
  }, []);

  const end = useCallback(async (note = "Call ended. Audio and video stopped.") => {
    if (ending.current) return;
    ending.current = true;
    setPhase("ending");
    await stopSharing();
    await room.current?.disconnect().catch(() => undefined);
    room.current = null;
    if (stopToken.current) await api({ action: "stop", token: stopToken.current }).catch(() => undefined);
    stopToken.current = "";
    if (audioHost.current) audioHost.current.replaceChildren();
    setPhase("idle");
    setMessage(note);
    await refresh();
    ending.current = false;
  }, [refresh, stopSharing]);

  // Countdown + companion status polling while a call is live.
  useEffect(() => {
    if (phase !== "live") return;
    const tick = setInterval(() => {
      const left = Math.max(0, Math.ceil((endsAt.current - Date.now()) / 1000));
      setRemaining(left);
      if (!left) void end("Two-minute limit reached. Call ended.");
    }, 500);
    const poll = setInterval(async () => {
      const current = await refresh().catch(() => null);
      if (!current) return;
      if (current.status) setMessage(current.status);
      setCaption(current.caption ?? "");
      if (current.ended) void end();
    }, 1500);
    return () => { clearInterval(tick); clearInterval(poll); };
  }, [phase, end, refresh]);

  // Never leave a room or a reservation running when the user navigates away.
  useEffect(() => {
    const leave = () => {
      if (stopToken.current) navigator.sendBeacon("/api/voice/call", new Blob([JSON.stringify({ action: "stop", token: stopToken.current })], { type: "application/json" }));
      void room.current?.disconnect();
    };
    addEventListener("pagehide", leave);
    return () => { removeEventListener("pagehide", leave); leave(); };
  }, []);

  async function start() {
    if (phase !== "idle" || !consent) return;
    setPhase("connecting");
    setCaption("");
    setMessage("Waiting for microphone permission…");
    try {
      const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
      probe.getTracks().forEach((track) => track.stop());
      setMessage("Connecting to Percept-1…");
      const { ok, data } = await api({ action: "start", context, ...(brief ? { brief: brief.slice(0, 2400) } : {}) });
      if (!ok) throw new Error(String(data.error ?? "Call unavailable."));
      stopToken.current = String(data.stopToken);
      endsAt.current = Date.now() + Number(data.maxSeconds ?? 120) * 1000;
      setRemaining(Number(data.maxSeconds ?? 120));
      const { Room, RoomEvent } = await import("livekit-client");
      const next = new Room();
      room.current = next;
      next.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === "audio") audioHost.current?.append(track.attach());
      });
      next.on(RoomEvent.Disconnected, () => { if (!ending.current) void end(); });
      await next.connect(String(data.url), String(data.token));
      await next.startAudio();
      await next.localParticipant.setMicrophoneEnabled(true);
      setPhase("live");
      setMessage("Connected. Speak in English; sharing video is optional.");
    } catch (error) {
      await end(error instanceof Error ? error.message : "Call failed. No automatic retry.");
    }
  }

  async function share(kind: "camera" | "screen") {
    const local = room.current?.localParticipant;
    if (!local || phase !== "live") return;
    if (!window.confirm("This sends the selected video to Mazed without local masking. Use a fictional or redacted letter and hide other personal information. Continue?")) return;
    try {
      await stopSharing();
      const publication = kind === "camera"
        ? await local.setCameraEnabled(true, { resolution: { width: 1280, height: 720, frameRate: 5 } })
        : await local.setScreenShareEnabled(true, { audio: false });
      const track = publication?.track?.mediaStreamTrack;
      if (track && preview.current) {
        preview.current.srcObject = new MediaStream([track]);
        setSharing(kind);
      }
    } catch {
      setMessage("Video was not shared. You can continue with audio.");
    }
  }

  const offline = status?.offline;
  const exhausted = (status?.reservationsUsed ?? 0) >= (status?.reservationsLimit ?? Infinity);
  const busyElsewhere = phase === "idle" && Boolean(status?.started && !status?.ended);
  const canStart = phase === "idle" && consent && status?.configured && !exhausted && !busyElsewhere && !offline;
  const live = phase === "live";

  const idleNote = offline
    ? "Voice companion is not running. Start it with `pnpm voice`, then refresh."
    : status && !status.configured
      ? "Voice is disabled or keys are missing. No call can start."
      : busyElsewhere
        ? "A call is active in another tab. End it there first."
        : exhausted
          ? "Local call budget used up. No provider request will be made."
          : "Ready. Nothing is being shared.";

  return (
    <div className={`voice-call ${compact ? "voice-call--compact" : ""} voice-call--${phase}`}>
      <div className="voice-call__head">
        <span className={`voice-call__dot ${live ? "is-live" : ""}`} aria-hidden />
        <strong>{live ? "Live with Klara" : phase === "connecting" ? "Connecting…" : "Voice & vision"}</strong>
        <span className="voice-call__timer" aria-label="Time remaining">{clock(live ? remaining : 120)}</span>
      </div>

      {!lockContext && (
        <label className="field">Topic
          <select value={context} disabled={phase !== "idle"} onChange={(event) => setContext(event.target.value as CallContext)}>
            {(Object.keys(CONTEXT_LABEL) as CallContext[]).map((key) => <option key={key} value={key}>{CONTEXT_LABEL[key]}</option>)}
          </select>
        </label>
      )}
      {lockContext && <p className="muted">Topic: {CONTEXT_LABEL[context]}{brief ? " · knows Klara's plan for this case" : ""}</p>}

      <video ref={preview} className="voice-call__preview" autoPlay playsInline muted hidden={!sharing} />

      {caption && <p className="voice-call__caption" aria-live="polite">{caption}</p>}
      <p className="voice-call__status" role="status">{phase === "idle" && !message ? idleNote : message || idleNote}</p>

      {phase === "idle" && (
        <label className="voice-call__consent">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          <span>I agree to share my microphone audio with Mazed for this call. Video is only sent if I choose to share it.</span>
        </label>
      )}

      <div className="voice-call__controls">
        {!live && phase !== "ending" && (
          <button className="btn-primary" type="button" disabled={!canStart} onClick={() => void start()}>
            <Phone size={16} aria-hidden /> {phase === "connecting" ? "Connecting…" : "Start call"}
          </button>
        )}
        {live && <>
          <button className="btn-secondary" type="button" onClick={() => void share("camera")} aria-pressed={sharing === "camera"}><Camera size={16} aria-hidden /> Camera</button>
          <button className="btn-secondary" type="button" onClick={() => void share("screen")} aria-pressed={sharing === "screen"}><MonitorUp size={16} aria-hidden /> Share screen</button>
          {sharing && <button className="btn-quiet" type="button" onClick={() => void stopSharing()}><VideoOff size={16} aria-hidden /> Stop video</button>}
          <button className="btn-danger" type="button" onClick={() => void end()}><PhoneOff size={16} aria-hidden /> End call</button>
        </>}
      </div>

      <div ref={audioHost} hidden />
      {!compact && status && !offline && (
        <p className="muted voice-call__meta">
          English · two-minute limit · {status.reservationsUsed ?? 0}/{status.reservationsLimit ?? "?"} local calls used · live media is not masked, use a fictional or redacted letter. Calls never change your case automatically.
        </p>
      )}
    </div>
  );
}
