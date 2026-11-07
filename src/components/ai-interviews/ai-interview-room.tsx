"use client";

import { Camera, CheckCircle2, Mic, Square, Volume2 } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import type { CandidateAiInterview } from "@/lib/ai-interviews/schemas";

type Question = { index: number; total: number; text: string; prepSeconds: number; answerSeconds: number; elapsedSeconds: number };
type Phase = "intro" | "check" | "prep" | "record" | "sending" | "done" | "closed";

/** The browser's speech recognition (Chrome, Edge, Android): what the agent says, live, as a free fallback transcript. */
type Recognition = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onerror: (() => void) | null };
const recognitionClass = () =>
  typeof window === "undefined" ? undefined : ((window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition);

/** Opus in WebM (Chrome, Firefox, Android) or AAC in MP4 (Safari, iPhone): both are read by Whisper. */
const pick = (types: string[]) => (typeof MediaRecorder === "undefined" ? null : types.find((t) => MediaRecorder.isTypeSupported(t)) ?? "");
/** VP8 and Opus in WebM (Chrome, Firefox, Android) or H.264 and AAC in MP4 (Safari, iPhone): Whisper reads both. */
const videoType = () => pick(["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]);
const audioType = () => pick(["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]);
/** Vercel takes 4.5 MB per request: past this size the audio copy is sent instead of the video. */
const MAX_UPLOAD = 3.9 * 1024 * 1024;

/** Records one stream into a Blob. */
function record(source: MediaStream, type: string, bits: { audioBitsPerSecond: number; videoBitsPerSecond?: number }) {
  const parts: Blob[] = [];
  const rec = new MediaRecorder(source, { ...(type ? { mimeType: type } : {}), ...bits });
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  rec.start(1000);
  return {
    stop: () =>
      new Promise<Blob>((resolve) => {
        rec.onstop = () => resolve(new Blob(parts, { type: rec.mimeType || type }));
        rec.stop();
      }),
  };
}

/** Reads the question aloud with a French voice of the device (Web Speech API, free, no key). */
function speak(text: string, onSpeaking?: (speaking: boolean) => void) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "fr-FR";
  u.rate = 0.95;
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang.startsWith("fr"));
  if (voice) u.voice = voice;
  u.onstart = () => onSpeaking?.(true);
  u.onend = u.onerror = () => onSpeaking?.(false);
  window.speechSynthesis.speak(u);
}

const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;

/**
 * The agent's video interview: consent, camera and microphone check, then for each question the AI reads it, a minute
 * to think, two minutes to answer on camera. The video (about 230 kbit/s, 3.5 MB for two minutes) goes to the project
 * manager; an audio copy recorded at the same time replaces it if it is too large, and is the whole recording when
 * there is no camera. The AI only scores what is said, never the face or the voice.
 */
export function AiInterviewRoom({ interview }: { interview: CandidateAiInterview }) {
  const t = useTranslations("aiInterview.room");
  const locale = useLocale();
  const closed = interview.status === "EXPIRED" || interview.status === "ANALYZED";
  const [phase, setPhase] = React.useState<Phase>(closed ? "closed" : "intro");
  const [consent, setConsent] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [question, setQuestion] = React.useState<Question | null>(null);
  const [left, setLeft] = React.useState(0);
  const [cameraOff, setCameraOff] = React.useState(false);
  const room = React.useRef<HTMLElement>(null);
  // True while the device reads the question aloud.
  const [speaking, setSpeaking] = React.useState(false);

  const video = React.useRef<HTMLVideoElement>(null);
  const stream = React.useRef<MediaStream | null>(null);
  const recorders = React.useRef<{ video?: ReturnType<typeof record>; audio?: ReturnType<typeof record> }>({});
  const recognition = React.useRef<Recognition | null>(null);
  const heard = React.useRef("");
  const startedAt = React.useRef(0);
  const deadline = React.useRef(0);
  const phaseRef = React.useRef<Phase>(phase);
  phaseRef.current = phase;

  // Free the camera and microphone when leaving the page.
  React.useEffect(
    () => () => {
      stream.current?.getTracks().forEach((track) => track.stop());
      if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    },
    [],
  );

  // Keep the preview attached whatever the phase (the <video> is re-mounted between screens).
  React.useEffect(() => {
    if (video.current && stream.current && video.current.srcObject !== stream.current) video.current.srcObject = stream.current;
  });

  async function openDevices() {
    setError(null);
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true, video: { width: 640, height: 480, facingMode: "user" } });
    } catch {
      try {
        // No camera (or refused): an audio-only interview still works.
        stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
        setCameraOff(true);
      } catch {
        return setError(t("errors.microphone"));
      }
    }
    setPhase("check");
  }

  const loadNext = React.useCallback(async () => {
    const r = await api<{ done: true } | ({ done: false } & Question)>(`/api/ai-interviews/${interview.id}/next`, { method: "POST" });
    if (!r.ok || !r.data) return setError(r.status === 409 ? t("errors.closed") : t("errors.network"));
    if (r.data.done) {
      stream.current?.getTracks().forEach((track) => track.stop());
      return setPhase("done");
    }
    const q = r.data;
    setQuestion(q);
    if (q.elapsedSeconds < q.prepSeconds) {
      deadline.current = Date.now() + (q.prepSeconds - q.elapsedSeconds) * 1000;
      setLeft(q.prepSeconds - q.elapsedSeconds);
      setPhase("prep");
      speak(q.text, setSpeaking);
    } else {
      // Back after a reload during the answer: record the time that is left.
      startRecording(q, q.answerSeconds - (q.elapsedSeconds - q.prepSeconds));
    }
  }, [interview.id, t]);

  async function begin() {
    const r = await api(`/api/ai-interviews/${interview.id}/start`, { method: "POST", body: { consent: true } });
    if (!r.ok) return setError(r.status === 409 ? t("errors.closed") : t("errors.network"));
    await loadNext();
  }

  function startRecording(q: Question, seconds: number) {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
    heard.current = "";
    startedAt.current = Date.now();
    recorders.current = {};
    const audio = stream.current?.getAudioTracks() ?? [];
    const videoTracks = stream.current?.getVideoTracks() ?? [];
    const vType = videoType();
    const aType = audioType();
    try {
      if (videoTracks.length && audio.length && vType !== null) {
        recorders.current.video = record(new MediaStream([...videoTracks, ...audio]), vType, { videoBitsPerSecond: 200_000, audioBitsPerSecond: 32_000 });
      }
      if (audio.length && aType !== null) recorders.current.audio = record(new MediaStream(audio), aType, { audioBitsPerSecond: 32_000 });
    } catch {
      // A browser that refuses a format: the answer is still sent with what was recorded and the browser transcript.
    }
    const Speech = recognitionClass();
    if (Speech) {
      const sr = new Speech();
      sr.lang = "fr-FR";
      sr.continuous = true;
      sr.interimResults = false;
      sr.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) heard.current += `${e.results[i][0].transcript} `;
      };
      sr.onerror = () => undefined; // no network or refused: Whisper still transcribes the audio
      try {
        sr.start();
        recognition.current = sr;
      } catch {
        recognition.current = null;
      }
    }
    setQuestion(q);
    deadline.current = Date.now() + Math.max(1, Math.round(seconds)) * 1000;
    setLeft(Math.max(1, Math.round(seconds)));
    setPhase("record");
  }

  const stopAndSend = React.useCallback(async () => {
    if (phaseRef.current !== "record" || !question) return;
    setPhase("sending");
    recognition.current?.stop();
    const { video: v, audio: a } = recorders.current;
    const [videoBlob, audioBlob] = await Promise.all([v?.stop(), a?.stop()]);
    recorders.current = {};
    const form = new FormData();
    if (videoBlob?.size && videoBlob.size <= MAX_UPLOAD) {
      form.append("media", videoBlob, "answer");
      form.append("kind", "video");
    } else if (audioBlob?.size) {
      form.append("media", audioBlob, "answer");
      form.append("kind", "audio");
    }
    form.append("durationSeconds", String(Math.round((Date.now() - startedAt.current) / 1000)));
    form.append("transcript", heard.current.trim());
    const r = await api<{ done: boolean }>(`/api/ai-interviews/${interview.id}/answers/${question.index}`, { method: "POST", body: form });
    if (!r.ok) {
      setError(r.status === 409 ? t("errors.timeUp") : t("errors.send"));
      return loadNext();
    }
    if (r.data?.done) {
      stream.current?.getTracks().forEach((track) => track.stop());
      return setPhase("done");
    }
    await loadNext();
  }, [interview.id, loadNext, question, t]);

  // Each new question: bring the question, the camera and the buttons into view (the page title scrolls away on a phone).
  const questionIndex = question?.index;
  React.useEffect(() => {
    if (questionIndex !== undefined) room.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [questionIndex]);

  // What happens when the clock reaches zero: thinking time ends into recording, answering time ends into sending.
  const timeUp = React.useRef<() => void>(() => undefined);
  React.useEffect(() => {
    timeUp.current = () => {
      if (phase === "prep" && question) startRecording(question, question.answerSeconds);
      else if (phase === "record") void stopAndSend();
    };
  });

  // One clock for both countdowns, from a deadline (not a tick count), so a slow device does not drift.
  React.useEffect(() => {
    if (phase !== "prep" && phase !== "record") return;
    const id = window.setInterval(() => {
      const remain = Math.ceil((deadline.current - Date.now()) / 1000);
      setLeft(Math.max(0, remain));
      if (remain <= 0) {
        window.clearInterval(id);
        timeUp.current();
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [phase]);

  const preview = (
    <div className="relative mx-auto aspect-[4/3] max-h-[26dvh] w-full overflow-hidden rounded-lg bg-muted sm:max-h-[40dvh] lg:max-h-none">
      {cameraOff ? (
        <div className="grid h-full place-items-center text-muted-foreground"><Mic className="size-10" aria-hidden="true" /></div>
      ) : (
        <video ref={video} autoPlay playsInline muted className="h-full w-full -scale-x-100 object-cover" aria-label={t("preview")} />
      )}
      {phase === "record" && (
        <span className="absolute start-3 top-3 inline-flex items-center gap-2 rounded-pill bg-danger px-3 py-1 text-sm font-semibold text-white">
          <span className="size-2 rounded-full bg-white motion-safe:animate-pulse" aria-hidden="true" />
          {t("recording")}
        </span>
      )}
    </div>
  );

  return (
    <div className="mx-auto grid max-w-5xl gap-5 [&>section:not(.room)]:mx-auto [&>section:not(.room)]:w-full [&>section:not(.room)]:max-w-2xl">
      {error && <p role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      {phase === "closed" && (
        <section className="grid gap-3 rounded-lg border border-border bg-card p-6 text-center">
          <p className="text-lg font-semibold">{interview.status === "ANALYZED" ? t("alreadyDone") : t("expired")}</p>
          <Button asChild variant="outline" className="justify-self-center"><Link href="/app/mes-candidatures">{t("backToApplications")}</Link></Button>
        </section>
      )}

      {phase === "intro" && (
        <section className="grid gap-4 rounded-lg border border-border bg-card p-6">
          <h2 className="text-xl font-bold">{t("introTitle", { title: interview.offerTitle ?? "" })}</h2>
          <ul className="grid list-disc gap-2 ps-5 text-sm">
            <li>{t("rule1", { count: interview.questionCount })}</li>
            <li>{t("rule2", { prep: interview.prepSeconds, answer: Math.round(interview.answerSeconds / 60) })}</li>
            <li>{t("rule3")}</li>
            <li>{t("rule4")}</li>
            <li>{t("rule5")}</li>
          </ul>
          <p className="text-sm text-muted-foreground">{t("deadline", { date: new Date(interview.expiresAt).toLocaleString(locale === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) })}</p>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-input p-3 text-sm">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-5 accent-primary" />
            <span>{t("consent")}</span>
          </label>
          <Button disabled={!consent} onClick={openDevices}><Camera />{t("checkDevices")}</Button>
        </section>
      )}

      {phase === "check" && (
        <section className="grid gap-4 rounded-lg border border-border bg-card p-6">
          <h2 className="text-xl font-bold">{t("checkTitle")}</h2>
          {preview}
          <p className="text-sm text-muted-foreground">{cameraOff ? t("audioOnly") : t("checkHint")}</p>
          <Button onClick={begin}>{t("start")}</Button>
        </section>
      )}

      {(phase === "prep" || phase === "record" || phase === "sending") && question && (
        // Phone: question, camera, then the clock. Wide screen: question and clock on the left, camera on the right, so
        // the question stays in sight while the agent thinks and answers.
        <section ref={room} className="room grid scroll-mt-20 gap-4 rounded-lg border border-border bg-card p-4 sm:p-6 lg:grid-cols-2 lg:items-start lg:gap-6">
          <div className="grid gap-3 rounded-lg border border-info bg-info-soft/40 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-info">{t("progress", { n: question.index + 1, total: question.total })}</p>
              {speaking && (
                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-info" role="status">
                  <Volume2 className="size-4 motion-safe:animate-pulse" aria-hidden="true" />
                  {t("reading")}
                </span>
              )}
            </div>
            <h2 className="text-xl font-bold leading-snug sm:text-2xl">{question.text}</h2>
            {phase === "prep" && (
              <Button variant="outline" size="sm" className="justify-self-start" onClick={() => speak(question.text, setSpeaking)}><Volume2 />{t("listenAgain")}</Button>
            )}
          </div>

          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">{preview}</div>

          <div className="grid gap-3" aria-live="polite">
            {phase === "prep" && (
              <>
                <p className="text-center text-3xl font-bold tabular-nums" aria-label={t("thinkLeft", { time: mmss(left) })}>{mmss(left)}</p>
                <p className="text-center text-sm text-muted-foreground">{t("thinkHint")}</p>
                <Button className="justify-self-center" onClick={() => startRecording(question, question.answerSeconds)}><Mic />{t("answerNow")}</Button>
              </>
            )}
            {phase === "record" && (
              <>
                <p className="text-center text-3xl font-bold tabular-nums text-danger" aria-label={t("answerLeft", { time: mmss(left) })}>{mmss(left)}</p>
                <p className="text-center text-sm text-muted-foreground">{t("recordHint")}</p>
                <Button variant="destructive" className="justify-self-center" onClick={() => void stopAndSend()}><Square />{t("finish")}</Button>
              </>
            )}
            {phase === "sending" && <p className="text-center text-sm text-muted-foreground">{t("sending")}</p>}
          </div>
        </section>
      )}

      {phase === "done" && (
        <section className="grid justify-items-center gap-3 rounded-lg border border-success bg-card p-6 text-center">
          <CheckCircle2 className="size-12 text-success" aria-hidden="true" />
          <h2 className="text-xl font-bold">{t("doneTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("doneHint")}</p>
          <Button asChild variant="outline"><Link href="/app/mes-candidatures">{t("backToApplications")}</Link></Button>
        </section>
      )}
    </div>
  );
}
