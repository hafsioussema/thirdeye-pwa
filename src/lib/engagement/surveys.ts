import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { EngagementResponse } from '@/models/EngagementResponse';
import { EngagementSession } from '@/models/EngagementSession';
import { EngagementSurvey, type EngagementSurveyDoc } from '@/models/EngagementSurvey';
import { ownCampaign } from './adapters';
import type { SessionStatus, SurveyLocale, SurveyStatus } from './constants';
import { companyScope, NOT_FOUND, oid, validId } from './scope';
import { assertImagesOwned } from './images';
import { type Question, surveyIssues } from './survey-schema';

/** Sessions in these states still need their pinned survey version to stay available. */
const LIVE_SESSION_STATES: SessionStatus[] = ['draft', 'scheduled', 'live', 'paused'];

export interface SurveyView {
  id: string;
  seriesId: string;
  version: number;
  campaignId: string | null;
  title: string;
  description: string;
  locale: SurveyLocale;
  questions: Question[];
  status: SurveyStatus;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const toSurvey = (s: EngagementSurveyDoc): SurveyView => ({
  id: String(s._id),
  seriesId: String(s.seriesId),
  version: s.version,
  campaignId: s.campaignId ? String(s.campaignId) : null,
  title: s.title,
  description: s.description,
  locale: s.locale,
  questions: s.questions,
  status: s.status,
  publishedAt: s.publishedAt?.toISOString() ?? null,
  archivedAt: s.archivedAt?.toISOString() ?? null,
  createdAt: s.createdAt.toISOString(),
  updatedAt: s.updatedAt.toISOString(),
});

export async function findOwnSurvey(user: Principal, id: string): Promise<EngagementSurveyDoc> {
  if (!validId(id)) throw NOT_FOUND();
  const s = await EngagementSurvey.findOne({ $and: [{ _id: id }, companyScope(user)] }).lean();
  if (!s) throw NOT_FOUND();
  return s;
}

/** A conditional update matched nothing: 404 if it is not the caller's, else the given 409. */
async function conflict(user: Principal, id: string, message: string, code: string): Promise<never> {
  await findOwnSurvey(user, id);
  throw new HttpError(409, message, code);
}

export interface SurveySeriesRow {
  seriesId: string;
  head: SurveyView;
  versions: { id: string; version: number; status: SurveyStatus }[];
}

/** One row per survey (series), showing its latest version. */
export async function listSurveys(user: Principal, q: { status?: SurveyStatus; campaignId?: string }): Promise<SurveySeriesRow[]> {
  const rows = await EngagementSurvey.find(companyScope(user)).sort({ updatedAt: -1 }).limit(500).lean();
  const bySeries = new Map<string, EngagementSurveyDoc[]>();
  for (const r of rows) bySeries.set(String(r.seriesId), [...(bySeries.get(String(r.seriesId)) ?? []), r]);
  const out: SurveySeriesRow[] = [];
  for (const [seriesId, versions] of bySeries) {
    const head = versions.reduce((a, b) => (b.version > a.version ? b : a));
    if (q.status && head.status !== q.status) continue;
    if (q.campaignId && String(head.campaignId) !== q.campaignId) continue;
    out.push({
      seriesId,
      head: toSurvey(head),
      versions: versions.sort((a, b) => b.version - a.version).map((v) => ({ id: String(v._id), version: v.version, status: v.status })),
    });
  }
  return out.sort((a, b) => b.head.updatedAt.localeCompare(a.head.updatedAt));
}

export async function surveyDetail(user: Principal, id: string) {
  const s = await findOwnSurvey(user, id);
  const [sessions, responses, versions] = await Promise.all([
    EngagementSession.countDocuments({ $and: [{ surveyId: s._id }, companyScope(user)] }),
    EngagementResponse.countDocuments({ $and: [{ surveyId: s._id }, companyScope(user)] }),
    EngagementSurvey.find({ $and: [{ seriesId: s.seriesId }, companyScope(user)] }).sort({ version: -1 }).select('version status').lean(),
  ]);
  return { ...toSurvey(s), usage: { sessions, responses }, versions: versions.map((v) => ({ id: String(v._id), version: v.version, status: v.status })) };
}

async function checkCampaign(user: Principal, campaignId: string | null | undefined) {
  if (campaignId) await ownCampaign(user, campaignId);
}

export async function createSurvey(user: Principal, b: { title: string; description: string; locale: SurveyLocale; campaignId: string | null; questions: Question[] }) {
  await checkCampaign(user, b.campaignId);
  await assertImagesOwned(user, b.questions);
  const id = new Types.ObjectId();
  const doc = await EngagementSurvey.create({
    _id: id,
    seriesId: id,
    version: 1,
    companyId: oid(user.id),
    createdBy: oid(user.id),
    title: b.title,
    description: b.description,
    locale: b.locale,
    campaignId: b.campaignId ? oid(b.campaignId) : null,
    questions: b.questions,
    status: 'draft',
  });
  audit('engagement.survey.create', { actorId: user.id, surveyId: String(doc._id) });
  return toSurvey(doc.toObject());
}

/** Edits a DRAFT. A published or archived version is immutable: 409 SURVEY_IMMUTABLE (create a new draft with /revise). */
export async function updateSurvey(user: Principal, id: string, b: { title?: string; description?: string; locale?: SurveyLocale; campaignId?: string | null; questions?: Question[] }) {
  await findOwnSurvey(user, id);
  if (b.campaignId !== undefined) await checkCampaign(user, b.campaignId);
  if (b.questions) await assertImagesOwned(user, b.questions);
  const set: Record<string, unknown> = {};
  for (const k of ['title', 'description', 'locale', 'questions'] as const) if (b[k] !== undefined) set[k] = b[k];
  if (b.campaignId !== undefined) set.campaignId = b.campaignId ? oid(b.campaignId) : null;
  const row = await EngagementSurvey.findOneAndUpdate({ $and: [{ _id: id, status: 'draft' }, companyScope(user)] }, { $set: set }, { returnDocument: 'after' }).lean();
  if (!row) return conflict(user, id, 'A published version cannot be edited: create a new draft version', 'SURVEY_IMMUTABLE');
  return toSurvey(row);
}

/** Draft -> published. The structure is validated here, so a published version is always well-formed. */
export async function publishSurvey(user: Principal, id: string) {
  const s = await findOwnSurvey(user, id);
  if (s.status !== 'draft') throw new HttpError(409, 'Only a draft can be published', 'SURVEY_NOT_DRAFT');
  await assertImagesOwned(user, s.questions);
  const issues = surveyIssues(s.questions);
  if (issues.length) throw new HttpError(422, `Survey is not publishable: ${issues.map((i) => `${i.path}: ${i.message}`).join('; ')}`, 'SURVEY_INVALID');
  const row = await EngagementSurvey.findOneAndUpdate(
    { $and: [{ _id: id, status: 'draft' }, companyScope(user)] },
    { $set: { status: 'published', publishedAt: new Date() } },
    { returnDocument: 'after' },
  ).lean();
  if (!row) return conflict(user, id, 'Only a draft can be published', 'SURVEY_NOT_DRAFT');
  audit('engagement.survey.publish', { actorId: user.id, surveyId: id, version: row.version });
  return toSurvey(row);
}

/** New draft version from a published or archived one. If the series already has a draft, that draft is returned. */
export async function reviseSurvey(user: Principal, id: string) {
  const src = await findOwnSurvey(user, id);
  if (src.status === 'draft') return toSurvey(src);
  const existing = await EngagementSurvey.findOne({ $and: [{ seriesId: src.seriesId, status: 'draft' }, companyScope(user)] }).lean();
  if (existing) return toSurvey(existing);
  const last = await EngagementSurvey.findOne({ $and: [{ seriesId: src.seriesId }, companyScope(user)] }).sort({ version: -1 }).lean();
  try {
    const doc = await EngagementSurvey.create({
      seriesId: src.seriesId,
      version: (last?.version ?? src.version) + 1,
      companyId: src.companyId,
      createdBy: oid(user.id),
      title: src.title,
      description: src.description,
      locale: src.locale,
      campaignId: src.campaignId ?? null,
      questions: src.questions,
      status: 'draft',
    });
    audit('engagement.survey.revise', { actorId: user.id, surveyId: String(doc._id), version: doc.version });
    return toSurvey(doc.toObject());
  } catch (e) {
    if ((e as { code?: number }).code !== 11000) throw e;
    // A concurrent revise created the draft first: that is the one to edit.
    const winner = await EngagementSurvey.findOne({ $and: [{ seriesId: src.seriesId, status: 'draft' }, companyScope(user)] }).lean();
    if (!winner) throw e;
    return toSurvey(winner);
  }
}

export async function duplicateSurvey(user: Principal, id: string) {
  const src = await findOwnSurvey(user, id);
  return createSurvey(user, {
    title: `${src.title} (copie)`.slice(0, 120),
    description: src.description,
    locale: src.locale,
    campaignId: src.campaignId ? String(src.campaignId) : null,
    questions: src.questions,
  });
}

/** Published -> archived, unless a session that is not finished still uses this version. */
export async function archiveSurvey(user: Principal, id: string) {
  const s = await findOwnSurvey(user, id);
  if (s.status !== 'published') throw new HttpError(409, 'Only a published version can be archived', 'SURVEY_NOT_PUBLISHED');
  const inUse = await EngagementSession.countDocuments({ $and: [{ $or: [{ surveyId: s._id }, { 'experiment.surveyId': s._id }], status: { $in: LIVE_SESSION_STATES } }, companyScope(user)] });
  if (inUse > 0) throw new HttpError(409, 'A session that is not finished still uses this version', 'SURVEY_IN_USE');
  const row = await EngagementSurvey.findOneAndUpdate(
    { $and: [{ _id: id, status: 'published' }, companyScope(user)] },
    { $set: { status: 'archived', archivedAt: new Date() } },
    { returnDocument: 'after' },
  ).lean();
  if (!row) return conflict(user, id, 'Only a published version can be archived', 'SURVEY_NOT_PUBLISHED');
  audit('engagement.survey.archive', { actorId: user.id, surveyId: id });
  return toSurvey(row);
}

/** Deletes a draft that nothing can depend on (drafts can never be pinned by a session or answered). */
export async function deleteSurvey(user: Principal, id: string) {
  const res = await EngagementSurvey.deleteOne({ $and: [{ _id: id, status: 'draft' }, companyScope(user)] });
  if (res.deletedCount === 0) return conflict(user, id, 'Only an unused draft can be deleted', 'SURVEY_NOT_DELETABLE');
  audit('engagement.survey.delete', { actorId: user.id, surveyId: id });
}

/** Every published version the brand can pin to a session (a series with a newer draft still offers its published one). */
export async function publishedSurveyOptions(user: Principal) {
  const rows = await EngagementSurvey.find({ $and: [{ status: 'published' }, companyScope(user)] }).sort({ updatedAt: -1 }).limit(300).select('title version campaignId').lean();
  return rows.map((s) => ({ id: String(s._id), title: s.title, version: s.version, campaignId: s.campaignId ? String(s.campaignId) : null }));
}
