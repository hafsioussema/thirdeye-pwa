import { audit } from '../../auth/audit';
import type { Principal } from '../../auth/principal';
import { HttpError } from '../../http/errors';
import { dayString } from '../../teams/days';
import { EngagementIncentive } from '@/models/EngagementIncentive';
import { EngagementProposal, type EngagementProposalDoc, type ProposalStatus } from '@/models/EngagementProposal';
import { EngagementSurvey } from '@/models/EngagementSurvey';
import { createIncentive } from '../incentives';
import { companyScope, NOT_FOUND, oid, validId } from '../scope';
import { reviseSurvey, updateSurvey } from '../surveys';
import { surveyIssues } from '../survey-schema';

/**
 * Approving a suggestion is a SEPARATE, authenticated action by the brand. It re-reads the current state and rights, and
 * the only thing it can ever do is create a DRAFT: a new survey version or a new offer. It never publishes, never edits
 * an active offer, never touches another module. If the world moved on since the suggestion, it becomes `stale`.
 */
export interface ProposalView {
  id: string;
  runId: string;
  kind: string;
  title: string;
  rationale: string;
  evidence: string[];
  status: ProposalStatus;
  surveyId: string | null;
  incentiveId: string | null;
  question: EngagementProposalDoc['question'];
  variant: EngagementProposalDoc['variant'];
  createdRef: { kind: string; id: string } | null;
  createdAt: string;
}

const toView = (p: EngagementProposalDoc): ProposalView => ({
  id: String(p._id),
  runId: String(p.runId),
  kind: p.kind,
  title: p.title,
  rationale: p.rationale,
  evidence: p.evidence,
  status: p.status,
  surveyId: p.surveyId ? String(p.surveyId) : null,
  incentiveId: p.incentiveId ? String(p.incentiveId) : null,
  question: p.question ?? null,
  variant: p.variant ?? null,
  createdRef: p.createdRef ? { kind: p.createdRef.kind, id: String(p.createdRef.id) } : null,
  createdAt: p.createdAt.toISOString(),
});

export async function listProposals(user: Principal, q: { status?: ProposalStatus; runId?: string }) {
  const filters: Record<string, unknown>[] = [companyScope(user)];
  if (q.status) filters.push({ status: q.status });
  if (q.runId) filters.push({ runId: oid(q.runId) });
  return (await EngagementProposal.find({ $and: filters }).sort({ createdAt: -1 }).limit(100).lean()).map(toView);
}

async function own(user: Principal, id: string) {
  if (!validId(id)) throw NOT_FOUND();
  const p = await EngagementProposal.findOne({ $and: [{ _id: id }, companyScope(user)] }).lean();
  if (!p) throw NOT_FOUND();
  return p;
}

async function markStale(user: Principal, id: string, why: string): Promise<never> {
  await EngagementProposal.updateOne({ $and: [{ _id: id, status: 'proposed' }, companyScope(user)] }, { $set: { status: 'stale', decidedAt: new Date() } });
  throw new HttpError(409, why, 'PROPOSAL_STALE');
}

export async function approveProposal(user: Principal, id: string): Promise<ProposalView> {
  const p = await own(user, id);
  if (p.status !== 'proposed') throw new HttpError(409, `This suggestion is already ${p.status}`, 'PROPOSAL_DECIDED');

  // 1. Re-validate against the CURRENT state, before anything is created.
  let build: () => Promise<{ kind: 'survey' | 'incentive'; id: string } | null>;
  if (p.kind === 'survey_question') {
    const sv = p.surveyId ? await EngagementSurvey.findOne({ $and: [{ _id: p.surveyId }, companyScope(user)] }).lean() : null;
    if (!sv || !p.question) return markStale(user, id, 'The target survey no longer exists');
    const newer = await EngagementSurvey.findOne({ $and: [{ seriesId: sv.seriesId, status: { $in: ['published', 'archived'] }, version: { $gt: sv.version } }, companyScope(user)] }).lean();
    if (newer) return markStale(user, id, 'The survey changed since this suggestion was made');
    const question = p.question;
    build = async () => {
      const draft = await reviseSurvey(user, String(sv._id)); // the series' draft, or a new one from this version
      const taken = new Set(draft.questions.map((q) => q.id));
      let qid = question.id;
      for (let n = 2; taken.has(qid); n++) qid = `${question.id.slice(0, 28)}_${n}`;
      const questions = [...draft.questions, { ...question, id: qid }];
      const issues = surveyIssues(questions);
      if (issues.length) throw new HttpError(409, `The question does not fit the survey: ${issues[0].message}`, 'PROPOSAL_INVALID');
      await updateSurvey(user, draft.id, { questions });
      return { kind: 'survey', id: draft.id };
    };
  } else if (p.kind === 'incentive_variant') {
    const o = p.incentiveId ? await EngagementIncentive.findOne({ $and: [{ _id: p.incentiveId }, companyScope(user)] }).lean() : null;
    if (!o || o.status === 'archived' || !p.variant) return markStale(user, id, 'The target offer no longer exists or is archived');
    const v = p.variant;
    build = async () => {
      const copy = await createIncentive(user, {
        campaignId: String(o.campaignId),
        title: (v.title ?? `${o.title} (variante)`).slice(0, 120),
        description: o.description,
        redemptionInstructions: o.redemptionInstructions,
        productLabel: o.productLabel,
        discount: v.discount ?? o.discount,
        validFrom: dayString(o.validFrom),
        validTo: dayString(o.validTo),
        maxQuantity: v.maxQuantity ?? o.maxQuantity,
        eligibility: { couponValidDays: o.eligibility?.couponValidDays ?? null },
      });
      return { kind: 'incentive', id: copy.id };
    };
  } else {
    build = async () => null;
  }

  // 2. Claim the decision once (a double click or two tabs create one draft), then create the draft.
  const claim = await EngagementProposal.updateOne({ $and: [{ _id: id, status: 'proposed' }, companyScope(user)] }, { $set: { status: 'accepted', decidedBy: oid(user.id), decidedAt: new Date() } });
  if (claim.modifiedCount === 0) throw new HttpError(409, 'This suggestion was just decided', 'PROPOSAL_DECIDED');
  try {
    const ref = await build();
    if (ref) await EngagementProposal.updateOne({ _id: id }, { $set: { createdRef: { kind: ref.kind, id: oid(ref.id) } } });
  } catch (e) {
    await EngagementProposal.updateOne({ _id: id, status: 'accepted' }, { $set: { status: 'proposed', decidedBy: null, decidedAt: null } }); // nothing was created: it can be retried
    throw e;
  }
  audit('engagement.ai.approve', { actorId: user.id, proposalId: id, kind: p.kind });
  return toView((await own(user, id)) as EngagementProposalDoc);
}

export async function dismissProposal(user: Principal, id: string): Promise<ProposalView> {
  await own(user, id);
  const row = await EngagementProposal.findOneAndUpdate({ $and: [{ _id: id, status: 'proposed' }, companyScope(user)] }, { $set: { status: 'dismissed', decidedBy: oid(user.id), decidedAt: new Date() } }, { returnDocument: 'after' }).lean();
  if (!row) throw new HttpError(409, 'This suggestion was already decided', 'PROPOSAL_DECIDED');
  return toView(row);
}
