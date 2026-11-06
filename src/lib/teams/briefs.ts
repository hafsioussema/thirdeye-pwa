import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { Notification, NotificationType } from '@/models/Notification';
import { TeamAssignment } from '@/models/TeamAssignment';
import { TeamBrief, type TeamBriefDoc } from '@/models/TeamBrief';
import { User } from '@/models/User';
import { addDays, today } from './days';
import { noticeId } from './notices';
import type { Brief, BriefBody, MyBrief } from './schemas';
import { scopeFor } from './service';

/** How far back the lists go. */
const SHOWN_DAYS = 30;

const short = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Sends a brief. Who receives it is worked out here, from the caller's current assignments (today or later), never
 * taken from the request: the whole team, the promoters of one of their stores, or one promoter of their team (404
 * otherwise). Each recipient gets a notification.
 */
export async function sendBrief(pm: Principal, b: BriefBody) {
  const current = { cancelledAt: null, endsAt: { $gte: today() } };
  let filter: Record<string, unknown> = current;
  let storeName: string | undefined;
  if (b.target === 'store') {
    const [name, lat, lng] = b.store!.split('|');
    storeName = name;
    filter = { ...current, storeName: name, 'location.lat': Number(lat), 'location.lng': Number(lng) };
  } else if (b.target === 'promoter') {
    filter = { ...current, promoterId: new Types.ObjectId(b.promoterId) };
  }
  const ids = await TeamAssignment.distinct('promoterId', { $and: [scopeFor(pm), filter] });
  if (!ids.length) throw new HttpError(404, b.target === 'team' ? 'Nobody in your team now' : 'Not Found');

  const brief = await TeamBrief.create({ projectManagerId: pm.id, target: b.target, ...(storeName && { storeName }), text: b.text, recipients: ids.map((promoterId) => ({ promoterId })) });
  audit('team.brief_sent', { actorId: pm.id, briefId: String(brief._id), target: b.target, recipients: ids.length });
  const from = (await User.findById(pm.id, { name: 1 }).lean())?.name ?? 'Your project manager';
  await Promise.all(
    ids.map((promoterId) =>
      Notification.updateOne(
        { userId: promoterId, applicationId: brief._id, type: NotificationType.TEAM_BRIEF },
        { $setOnInsert: { title: `Brief from ${from}`, message: short(b.text, 300), link: '/app/missions', read: false } },
        { upsert: true },
      ),
    ),
  ).catch(() => {});
  return (await toBriefs([brief.toObject()]))[0];
}

/** Briefs + recipients' names in two queries. */
async function toBriefs(rows: TeamBriefDoc[]): Promise<Brief[]> {
  const people = new Map((await User.find({ _id: { $in: rows.flatMap((r) => r.recipients.map((x) => x.promoterId)) } }, { name: 1 }).lean()).map((u) => [String(u._id), u.name]));
  return rows.map((r) => ({
    id: String(r._id),
    target: r.target,
    storeName: r.storeName ?? null,
    text: r.text,
    sentAt: r.createdAt.toISOString(),
    recipients: r.recipients.map((x) => ({
      id: String(x.promoterId),
      name: people.get(String(x.promoterId)) ?? '',
      readAt: x.readAt?.toISOString() ?? null,
      reply: x.reply ?? null,
      repliedAt: x.repliedAt?.toISOString() ?? null,
    })),
  }));
}

/** The caller's briefs of the last 30 days, latest first, with who read and answered. Only their own. */
export async function listBriefs(pm: Principal) {
  const rows = await TeamBrief.find({ $and: [scopeFor(pm), { createdAt: { $gte: addDays(today(), -SHOWN_DAYS) } }] }).sort({ createdAt: -1 }).limit(100).lean();
  return toBriefs(rows);
}

/** The briefs a promoter received in the last 30 days, unread first, then latest first. */
export async function myBriefs(sp: Principal): Promise<MyBrief[]> {
  const rows = await TeamBrief.find({ 'recipients.promoterId': sp.id, createdAt: { $gte: addDays(today(), -SHOWN_DAYS) } }).sort({ createdAt: -1 }).limit(50).lean();
  const managers = new Map((await User.find({ _id: { $in: rows.map((r) => r.projectManagerId) } }, { name: 1 }).lean()).map((u) => [String(u._id), u.name]));
  return rows
    .map((r) => {
      const me = r.recipients.find((x) => String(x.promoterId) === sp.id)!;
      return { id: String(r._id), from: managers.get(String(r.projectManagerId)) ?? '', text: r.text, sentAt: r.createdAt.toISOString(), readAt: me.readAt?.toISOString() ?? null, reply: me.reply ?? null };
    })
    .sort((a, b) => Number(Boolean(a.readAt)) - Number(Boolean(b.readAt)) || b.sentAt.localeCompare(a.sentAt));
}

/** The promoter's own line of a brief they received, or 404. */
async function mine(sp: Principal, id: string) {
  const brief = await TeamBrief.findOne({ _id: id, 'recipients.promoterId': sp.id }).lean();
  if (!brief) throw new HttpError(404, 'Not Found');
  return brief;
}

const toMine = (r: TeamBriefDoc, sp: Principal, from: string): MyBrief => {
  const me = r.recipients.find((x) => String(x.promoterId) === sp.id)!;
  return { id: String(r._id), from, text: r.text, sentAt: r.createdAt.toISOString(), readAt: me.readAt?.toISOString() ?? null, reply: me.reply ?? null };
};

/** "Bien reçu": the promoter read the brief (once; reading again keeps the first time). */
export async function readBrief(sp: Principal, id: string) {
  await mine(sp, id);
  const r = await TeamBrief.findOneAndUpdate(
    { _id: id, recipients: { $elemMatch: { promoterId: sp.id, readAt: null } } },
    { $set: { 'recipients.$.readAt': new Date() } },
    { returnDocument: 'after' },
  ).lean();
  const brief = r ?? (await TeamBrief.findById(id).lean())!;
  const from = (await User.findById(brief.projectManagerId, { name: 1 }).lean())?.name ?? '';
  return toMine(brief, sp, from);
}

/** The promoter answers (and so has read it); answering again replaces the answer. The project manager is told. */
export async function replyBrief(sp: Principal, id: string, text: string) {
  const before = await mine(sp, id);
  const now = new Date();
  const me = before.recipients.find((x) => String(x.promoterId) === sp.id)!;
  const brief = (await TeamBrief.findOneAndUpdate(
    { _id: id, 'recipients.promoterId': sp.id },
    { $set: { 'recipients.$.reply': text, 'recipients.$.repliedAt': now, 'recipients.$.readAt': me.readAt ?? now } },
    { returnDocument: 'after' },
  ).lean())!;
  audit('team.brief_replied', { actorId: sp.id, briefId: id });
  const name = (await User.findById(sp.id, { name: 1 }).lean())?.name ?? 'A promoter';
  await Notification.updateOne(
    { userId: brief.projectManagerId, applicationId: noticeId('brief-reply', id, sp.id, text), type: NotificationType.TEAM_BRIEF },
    { $setOnInsert: { title: `${name} answered your brief`, message: `"${short(text, 200)}" (to: "${short(brief.text, 60)}")`, link: '/app/teams/briefs', read: false } },
    { upsert: true },
  ).catch(() => {});
  const from = (await User.findById(brief.projectManagerId, { name: 1 }).lean())?.name ?? '';
  return toMine(brief, sp, from);
}
