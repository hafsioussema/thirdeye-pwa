import { Readable } from 'node:stream';
import mongoose, { Types } from 'mongoose';
import { audit } from '@/lib/auth/audit';
import type { Principal } from '@/lib/auth/principal';
import { HttpError } from '@/lib/http/errors';
import { AiInterview, AiInterviewStatus, TranscriptSource, type AiAnswer, type AiInterviewDoc } from '@/models/AiInterview';
import { Application, ApplicationStatus } from '@/models/Application';
import { JobOffer } from '@/models/JobOffer';
import { Notification, NotificationType } from '@/models/Notification';
import { Skill } from '@/models/Skill';
import { analyzeAnswers, generateQuestions, transcribe, type OfferFacts } from './ai';

/** Three questions, a minute to think, two minutes to answer (about 8 minutes in all). */
export const PREP_SECONDS = 60;
export const ANSWER_SECONDS = 120;
/** Upload margin and network slack on top of the time limits. */
const GRACE_MS = 90_000;
/** The agent has three days, and never past the start of the mission. */
const DEADLINE_MS = 3 * 86_400_000;
/**
 * Under Vercel's 4.5 MB request limit. The browser records two minutes of video at about 230 kbit/s (3.5 MB); a longer
 * or heavier video is replaced by the audio-only copy recorded at the same time.
 */
export const MAX_MEDIA_BYTES = 4 * 1024 * 1024;

const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db!, { bucketName: 'aiInterviewAnswers' });

/** The container from its first bytes (WebM, Ogg, MP4, MP3): the browser's label is not trusted. */
export function sniffAudio(b: Uint8Array): string | null {
  const at = (sig: number[], off = 0) => sig.every((x, i) => b[off + i] === x);
  if (at([0x1a, 0x45, 0xdf, 0xa3])) return 'audio/webm';
  if (at([0x4f, 0x67, 0x67, 0x53])) return 'audio/ogg';
  if (at([0x66, 0x74, 0x79, 0x70], 4)) return 'audio/mp4';
  if (at([0x49, 0x44, 0x33]) || at([0xff, 0xfb]) || at([0xff, 0xf3])) return 'audio/mpeg';
  return null;
}

async function saveMedia(bytes: Uint8Array, type: string) {
  const id = new Types.ObjectId();
  await new Promise<void>((resolve, reject) => {
    Readable.from([bytes]).pipe(bucket().openUploadStreamWithId(id, 'answer', { metadata: { type } })).on('finish', () => resolve()).on('error', reject);
  });
  return id;
}

async function offerFacts(offerId: Types.ObjectId | string): Promise<OfferFacts & { ownerId: string; startDate: Date }> {
  const offer = await JobOffer.findById(offerId, { title: 1, description: 1, requiredSkills: 1, minLevel: 1, ownerId: 1, startDate: 1 }).lean();
  if (!offer) throw new HttpError(404, 'Not Found');
  const skills = await Skill.find({ _id: { $in: offer.requiredSkills } }, { name: 1 }).lean();
  return { title: offer.title, description: offer.description, skills: skills.map((s) => s.name), minLevel: offer.minLevel, ownerId: String(offer.ownerId), startDate: offer.startDate };
}

/** Past the deadline before the end: EXPIRED, saved on the way (no scheduled job). */
async function withExpiry(row: AiInterviewDoc): Promise<AiInterviewDoc> {
  const open = row.status === AiInterviewStatus.INVITED || row.status === AiInterviewStatus.IN_PROGRESS;
  if (!open || row.expiresAt.getTime() > Date.now()) return row;
  await AiInterview.updateOne({ _id: row._id, status: row.status }, { $set: { status: AiInterviewStatus.EXPIRED } });
  return { ...row, status: AiInterviewStatus.EXPIRED };
}

/** What the agent sees: the questions already opened only, never the analysis. */
function candidateView(row: AiInterviewDoc, offerTitle: string | null) {
  return {
    id: String(row._id),
    applicationId: String(row.applicationId),
    offerId: String(row.offerId),
    offerTitle,
    status: row.status,
    expiresAt: row.expiresAt.toISOString(),
    questionCount: row.questions.length,
    answered: row.answers.filter((a) => a.answeredAt).length,
    prepSeconds: row.questions[0]?.prepSeconds ?? PREP_SECONDS,
    answerSeconds: row.questions[0]?.answerSeconds ?? ANSWER_SECONDS,
  };
}

/** What the project manager sees: questions, transcripts, the recorded answers, and the analysis. */
function ownerView(row: AiInterviewDoc) {
  return {
    ...candidateView(row, null),
    candidateId: String(row.candidateId),
    consentAt: row.consentAt?.toISOString() ?? null,
    questions: row.questions.map((q, index) => {
      const a = row.answers.find((x) => x.index === index);
      return {
        index,
        text: q.text,
        answeredAt: a?.answeredAt?.toISOString() ?? null,
        durationSeconds: a?.durationSeconds ?? null,
        transcript: a?.transcript ?? null,
        transcriptSource: a?.transcriptSource ?? null,
        hasMedia: Boolean(a?.mediaFileId),
        mediaType: a?.mediaFileId ? (a.mimeType ?? 'audio/webm') : null,
      };
    }),
    analysis: row.analysis
      ? { ...row.analysis, analyzedAt: row.analysis.analyzedAt.toISOString() }
      : null,
  };
}

async function notify(userId: Types.ObjectId | string, applicationId: Types.ObjectId | string, offerId: Types.ObjectId | string, type: NotificationType, title: string, message: string, link: string) {
  await Notification.updateOne({ userId, applicationId, type }, { $set: { title, message, link, offerId, read: false } }, { upsert: true });
}

/**
 * An application the caller may invite: on one of their offers (404 otherwise), not decided yet, and with no interview
 * still open (a new one only after expiry).
 */
async function invitableApplication(actor: Principal, applicationId: string) {
  if (!Types.ObjectId.isValid(applicationId)) throw new HttpError(404, 'Not Found');
  const application = await Application.findById(applicationId).lean();
  if (!application) throw new HttpError(404, 'Not Found');
  const offer = await offerFacts(application.offerId);
  if (offer.ownerId !== actor.id) throw new HttpError(404, 'Not Found');
  if (application.status !== ApplicationStatus.APPLIED && application.status !== ApplicationStatus.SHORTLISTED) {
    throw new HttpError(409, 'The application is already decided', 'INVALID_STATUS');
  }
  const previous = await AiInterview.findOne({ applicationId }).sort({ createdAt: -1 }).lean();
  if (previous && (await withExpiry(previous)).status !== AiInterviewStatus.EXPIRED) throw new HttpError(409, 'Already invited', 'ALREADY_INVITED');
  return { application, offer };
}

/** Questions written by AI for this application's offer, for the project manager to read and edit. Nothing is saved. */
export async function previewQuestions(actor: Principal, applicationId: string) {
  const { offer } = await invitableApplication(actor, applicationId);
  return generateQuestions(offer);
}

/**
 * The project manager who owns the application's offer invites the agent, with the questions they reviewed (or AI
 * questions written now when none are given). One open interview per application.
 */
export async function inviteAiInterview(actor: Principal, applicationId: string, reviewed?: string[]) {
  const { application, offer } = await invitableApplication(actor, applicationId);
  const questions = reviewed?.length ? reviewed : (await generateQuestions(offer)).questions;
  const latest = Math.min(Date.now() + DEADLINE_MS, offer.startDate.getTime());
  const row = await AiInterview.create({
    applicationId,
    offerId: application.offerId,
    candidateId: application.applicantId,
    invitedBy: actor.id,
    questions: questions.map((text) => ({ text, prepSeconds: PREP_SECONDS, answerSeconds: ANSWER_SECONDS })),
    // At least two hours, even for a mission that starts very soon.
    expiresAt: new Date(Math.max(latest, Date.now() + 2 * 3_600_000)),
  });
  await notify(
    application.applicantId,
    application._id,
    application.offerId,
    NotificationType.AI_INTERVIEW_INVITED,
    'Video interview to take',
    `For the mission "${offer.title}", answer ${questions.length} questions on video (about 8 minutes, in French) before ${row.expiresAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Africa/Tunis' })}.`,
    `/app/entretien-ia/${row._id}`,
  );
  audit('ai_interview.invited', { actorId: actor.id, applicationId, interviewId: String(row._id) });
  return ownerView(row.toObject());
}

/** The interviews of one of the project manager's offers (latest per application first). */
export async function listForOffer(actor: Principal, offerId: string) {
  if (!Types.ObjectId.isValid(offerId)) throw new HttpError(404, 'Not Found');
  const offer = await JobOffer.exists({ _id: offerId, ownerId: actor.id });
  if (!offer) throw new HttpError(404, 'Not Found');
  const rows = await AiInterview.find({ offerId }).sort({ createdAt: -1 }).lean();
  return { items: await Promise.all(rows.map(async (r) => ownerView(await withExpiry(r)))) };
}

/** The agent's interviews to take or taken. */
export async function listMine(actor: Principal) {
  const rows = await AiInterview.find({ candidateId: actor.id }).sort({ createdAt: -1 }).limit(20).lean();
  const offers = await JobOffer.find({ _id: { $in: rows.map((r) => r.offerId) } }, { title: 1 }).lean();
  const titles = new Map(offers.map((o) => [String(o._id), o.title]));
  return { items: await Promise.all(rows.map(async (r) => candidateView(await withExpiry(r), titles.get(String(r.offerId)) ?? null))) };
}

/** The agent's own interview; anyone else gets 404. */
async function ownInterview(actor: Principal, id: string) {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Not Found');
  const row = await AiInterview.findOne({ _id: id, candidateId: actor.id }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  return withExpiry(row);
}

export async function getMine(actor: Principal, id: string) {
  const row = await ownInterview(actor, id);
  const offer = await JobOffer.findById(row.offerId, { title: 1 }).lean();
  return candidateView(row, offer?.title ?? null);
}

/** The project manager who owns the offer, for the results. */
export async function getForOwner(actor: Principal, id: string) {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Not Found');
  const row = await AiInterview.findById(id).lean();
  if (!row || !(await JobOffer.exists({ _id: row.offerId, ownerId: actor.id }))) throw new HttpError(404, 'Not Found');
  return ownerView(await withExpiry(row));
}

function assertOpen(row: AiInterviewDoc) {
  if (row.status === AiInterviewStatus.EXPIRED) throw new HttpError(409, 'The deadline has passed', 'EXPIRED');
  if (row.status === AiInterviewStatus.ANALYZED) throw new HttpError(409, 'Already finished', 'FINISHED');
}

/** The agent agrees to be recorded and analysed: nothing is recorded before. */
export async function startInterview(actor: Principal, id: string) {
  const row = await ownInterview(actor, id);
  assertOpen(row);
  if (row.status === AiInterviewStatus.INVITED) {
    await AiInterview.updateOne({ _id: row._id, status: AiInterviewStatus.INVITED }, { $set: { status: AiInterviewStatus.IN_PROGRESS, consentAt: new Date() } });
    audit('ai_interview.started', { actorId: actor.id, interviewId: id });
  }
  return getMine(actor, id);
}

const deadlineOf = (openedAt: Date, q: { prepSeconds: number; answerSeconds: number }) => openedAt.getTime() + (q.prepSeconds + q.answerSeconds) * 1000 + GRACE_MS;

/**
 * Opens the next question (or gives back the one already open, with the time already spent, after a reload). The
 * question text is revealed here only, so the agent can't prepare all answers in advance. A question left open past
 * its time is closed with no answer.
 */
export async function nextQuestion(actor: Principal, id: string) {
  let row = await ownInterview(actor, id);
  assertOpen(row);
  if (row.status !== AiInterviewStatus.IN_PROGRESS) throw new HttpError(409, 'Give your consent first', 'NOT_STARTED');

  const open = row.answers.find((a) => !a.answeredAt);
  if (open && Date.now() > deadlineOf(open.openedAt, row.questions[open.index])) {
    await AiInterview.updateOne(
      { _id: row._id, 'answers.index': open.index },
      { $set: { 'answers.$.answeredAt': new Date(), 'answers.$.transcript': '', 'answers.$.transcriptSource': TranscriptSource.NONE, 'answers.$.durationSeconds': 0 } },
    );
    row = await ownInterview(actor, id);
    if (row.answers.every((a) => a.answeredAt) && row.answers.length === row.questions.length) return finish(row);
  } else if (open) {
    const q = row.questions[open.index];
    return { done: false, index: open.index, total: row.questions.length, text: q.text, prepSeconds: q.prepSeconds, answerSeconds: q.answerSeconds, elapsedSeconds: Math.floor((Date.now() - open.openedAt.getTime()) / 1000) };
  }

  const index = row.answers.length;
  if (index >= row.questions.length) return finish(row);
  // Guarded by the number of answers, so two tabs can't open the same question twice.
  const updated = await AiInterview.findOneAndUpdate(
    { _id: row._id, answers: { $size: index } },
    { $push: { answers: { index, openedAt: new Date() } } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) return nextQuestion(actor, id);
  const q = row.questions[index];
  return { done: false, index, total: row.questions.length, text: q.text, prepSeconds: q.prepSeconds, answerSeconds: q.answerSeconds, elapsedSeconds: 0 };
}

/**
 * One answer: the recording (a video, or audio only without a camera; optional if nothing could be recorded) and what
 * the browser heard. The recording is kept in GridFS and transcribed by Groq Whisper, which reads the sound track of
 * a video directly; the browser's transcript is the fallback. After the last answer the interview is analysed and the
 * project manager notified.
 */
export async function submitAnswer(
  actor: Principal,
  id: string,
  input: { index: number; media?: Uint8Array; video?: boolean; durationSeconds: number; browserTranscript?: string },
) {
  const row = await ownInterview(actor, id);
  assertOpen(row);
  const answer = row.answers.find((a) => a.index === input.index);
  if (!answer || answer.answeredAt) throw new HttpError(409, 'This question is not open', 'NOT_OPEN');
  const q = row.questions[input.index];
  if (Date.now() > deadlineOf(answer.openedAt, q)) throw new HttpError(409, 'Time is up for this question', 'TIME_UP');

  let mediaFileId: Types.ObjectId | undefined;
  let mimeType: string | undefined;
  let transcript = (input.browserTranscript ?? '').trim().slice(0, 6000);
  let transcriptSource: TranscriptSource = transcript ? TranscriptSource.BROWSER : TranscriptSource.NONE;
  if (input.media?.length) {
    if (input.media.length > MAX_MEDIA_BYTES) throw new HttpError(413, 'Recording too large', 'MEDIA_TOO_LARGE');
    const container = sniffAudio(input.media);
    if (!container) throw new HttpError(400, 'Unsupported recording format', 'MEDIA_FORMAT');
    // WebM and MP4 hold video or audio alike: the browser says which, an MP3 or Ogg file is always audio.
    mimeType = input.video && /webm|mp4/.test(container) ? container.replace('audio/', 'video/') : container;
    mediaFileId = await saveMedia(input.media, mimeType);
    const heard = await transcribe(input.media, mimeType);
    if (heard !== null) {
      transcript = heard;
      transcriptSource = heard ? TranscriptSource.WHISPER : TranscriptSource.NONE;
    } else if (!transcript) {
      transcriptSource = TranscriptSource.FAILED; // retried before the analysis, and by "Re-run the analysis"
    }
  }

  const saved = await AiInterview.findOneAndUpdate(
    { _id: row._id, answers: { $elemMatch: { index: input.index, answeredAt: null } } },
    {
      $set: {
        'answers.$.answeredAt': new Date(),
        'answers.$.mediaFileId': mediaFileId,
        'answers.$.mimeType': mimeType,
        'answers.$.durationSeconds': Math.max(0, Math.min(q.answerSeconds + 30, Math.round(input.durationSeconds))),
        'answers.$.transcript': transcript,
        'answers.$.transcriptSource': transcriptSource,
      },
    },
    { returnDocument: 'after' },
  ).lean();
  if (!saved) {
    if (mediaFileId) await bucket().delete(mediaFileId).catch(() => undefined);
    throw new HttpError(409, 'This question is already answered', 'NOT_OPEN');
  }
  const last = saved.answers.length === saved.questions.length && saved.answers.every((a) => a.answeredAt);
  return last ? finish(saved) : { done: false, answered: saved.answers.filter((a) => a.answeredAt).length, total: saved.questions.length };
}

/** Transcribes again the recordings picked by `redo`, from GridFS. A failure leaves the answer as it was, or FAILED. */
async function retryTranscripts(answers: AiAnswer[], redo: (a: AiAnswer) => boolean, attempts?: number) {
  return Promise.all(
    answers.map(async (a) => {
      if (!a.mediaFileId || !redo(a)) return a;
      const chunks: Buffer[] = [];
      for await (const chunk of bucket().openDownloadStream(a.mediaFileId)) chunks.push(chunk as Buffer);
      const heard = await transcribe(Buffer.concat(chunks), a.mimeType ?? 'audio/webm', attempts);
      if (heard) return { ...a, transcript: heard, transcriptSource: TranscriptSource.WHISPER };
      if (a.transcript) return a; // keep what the browser heard
      return { ...a, transcript: '', transcriptSource: heard === null ? TranscriptSource.FAILED : TranscriptSource.NONE };
    }),
  );
}

function analyze(offer: OfferFacts, row: AiInterviewDoc, answers: AiAnswer[]) {
  return analyzeAnswers(
    offer,
    row.questions.map((q, index) => {
      const a = answers.find((x) => x.index === index);
      return { index, question: q.text, transcript: a?.transcript ?? '', durationSeconds: a?.durationSeconds ?? 0, failed: a?.transcriptSource === TranscriptSource.FAILED };
    }),
  );
}

/** Analyses every answer once, then tells the project manager. */
async function finish(row: AiInterviewDoc) {
  if (row.status === AiInterviewStatus.ANALYZED) return { done: true, answered: row.questions.length, total: row.questions.length };
  const offer = await offerFacts(row.offerId);
  // One more try for the recordings that failed earlier; a single attempt each, the agent is waiting.
  const answers = await retryTranscripts(row.answers, (a) => a.transcriptSource === TranscriptSource.FAILED, 1);
  const analysis = await analyze(offer, row, answers);
  const updated = await AiInterview.findOneAndUpdate(
    { _id: row._id, status: AiInterviewStatus.IN_PROGRESS },
    { $set: { status: AiInterviewStatus.ANALYZED, analysis, answers } },
    { returnDocument: 'after' },
  ).lean();
  if (updated) {
    await notify(
      row.invitedBy,
      row.applicationId,
      row.offerId,
      NotificationType.AI_INTERVIEW_COMPLETED,
      'Video interview finished',
      analysis.incomplete
        ? `A candidate finished the video interview for "${offer.title}", but some answers could not be transcribed. Watch their videos and run the analysis again.`
        : `A candidate finished the video interview for "${offer.title}": score ${analysis.overall}/100. Watch their videos before deciding.`,
      `/app/offres/${row.offerId}`,
    );
    audit('ai_interview.analyzed', { interviewId: String(row._id), source: analysis.source });
  }
  return { done: true, answered: row.questions.length, total: row.questions.length };
}

/**
 * The project manager runs the analysis again after a failure (network, quota, AI unavailable): recordings not yet
 * transcribed by Whisper are transcribed from storage, then everything is analysed. 409 when the analysis is already
 * complete and by AI: nothing to redo, and it would spend the free quota.
 */
export async function reanalyzeInterview(actor: Principal, id: string) {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Not Found');
  const row = await AiInterview.findById(id).lean();
  if (!row || !(await JobOffer.exists({ _id: row.offerId, ownerId: actor.id }))) throw new HttpError(404, 'Not Found');
  if (row.status !== AiInterviewStatus.ANALYZED) throw new HttpError(409, 'The interview is not finished', 'NOT_FINISHED');
  if (row.analysis?.source === 'AI' && !row.analysis.incomplete) throw new HttpError(409, 'Already analysed', 'ALREADY_ANALYZED');
  const offer = await offerFacts(row.offerId);
  const answers = await retryTranscripts(row.answers, (a) => a.transcriptSource !== TranscriptSource.WHISPER);
  const analysis = await analyze(offer, row, answers);
  const updated = await AiInterview.findByIdAndUpdate(id, { $set: { answers, analysis } }, { returnDocument: 'after' }).lean();
  if (!updated) throw new HttpError(404, 'Not Found');
  audit('ai_interview.reanalyzed', { actorId: actor.id, interviewId: id, source: analysis.source, incomplete: Boolean(analysis.incomplete) });
  return ownerView(updated);
}

/** The recorded answer (video or audio), for the project manager who owns the offer. */
export async function openAnswerMedia(actor: Principal, id: string, index: number) {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Not Found');
  const row = await AiInterview.findById(id, { offerId: 1, answers: 1 }).lean();
  if (!row || !(await JobOffer.exists({ _id: row.offerId, ownerId: actor.id }))) throw new HttpError(404, 'Not Found');
  const answer = row.answers.find((a) => a.index === index);
  if (!answer?.mediaFileId) throw new HttpError(404, 'Not Found');
  const file = await bucket().find({ _id: answer.mediaFileId }).next();
  if (!file) throw new HttpError(404, 'Not Found');
  return { stream: bucket().openDownloadStream(answer.mediaFileId), mimeType: answer.mimeType ?? 'audio/webm', size: file.length };
}
