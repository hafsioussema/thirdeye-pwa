import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { Notification, NotificationType } from '@/models/Notification';
import type { TeamAssignmentDoc } from '@/models/TeamAssignment';
import { User } from '@/models/User';
import { type AbsenceReason, shiftOf } from './attendance';
import { dayString } from './days';

// What one side of a mission tells the other, as notifications in the bell. The promoter's area is French, the
// Project Manager's English. Each notice has a stable id made from what it is about, so the unique (user, record, type)
// index never sends the same one twice.

/** A stable ObjectId for "this event": the notification's record. */
export const noticeId = (...parts: string[]) => new Types.ObjectId(createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 24));

async function send(userId: Types.ObjectId | string, id: Types.ObjectId, type: NotificationType, n: { title: string; message: string; link: string }) {
  await Notification.updateOne({ userId, applicationId: id, type }, { $setOnInsert: { ...n, read: false } }, { upsert: true });
}

const frDay = (d: Date) => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const frDays = (a: Date, b: Date) => (dayString(a) === dayString(b) ? `le ${frDay(a)}` : `du ${frDay(a)} au ${frDay(b)}`);
const where = (r: Pick<TeamAssignmentDoc, 'storeName' | 'place'>) => [r.storeName, r.place].filter(Boolean).join(', ');

export type MissionEvent = 'assigned' | 'changed' | 'cancelled' | 'ended' | 'replaced';

/** Tells the promoter what their project manager just did to one of their missions. */
export async function notifyMission(event: MissionEvent, row: TeamAssignmentDoc, from?: Date) {
  const pm = (await User.findById(row.projectManagerId, { name: 1 }).lean())?.name ?? 'Votre chef de projet';
  const place = where(row) ? ` chez ${where(row)}` : '';
  const shift = shiftOf(row);
  const text: Record<MissionEvent, { title: string; message: string }> = {
    assigned: { title: 'Nouvelle mission', message: `${pm} vous a ajouté à son équipe${place}, ${frDays(row.startsAt, row.endsAt)}, de ${shift.from} à ${shift.to}.` },
    changed: { title: 'Mission modifiée', message: `${pm} a modifié votre mission${place} : ${frDays(row.startsAt, row.endsAt)}, de ${shift.from} à ${shift.to}.` },
    cancelled: { title: 'Mission annulée', message: `${pm} a annulé votre mission${place} ${frDays(row.startsAt, row.endsAt)}.` },
    ended: { title: 'Mission terminée', message: `${pm} a terminé votre mission${place} aujourd'hui. Merci pour votre travail.` },
    replaced: { title: 'Mission confiée à un autre promoteur', message: `${pm} a confié la suite de votre mission${place} à un autre promoteur à partir du ${from ? frDay(from) : ''}.` },
  };
  // Changes can happen several times: the dates and hours are part of what makes the event unique.
  const id = noticeId(event, String(row._id), dayString(row.startsAt), dayString(row.endsAt), shift.from, shift.to, row.place ?? '');
  await send(row.promoterId, id, NotificationType.MISSION_UPDATE, { ...text[event], link: '/app/missions' });
}

const REASONS: Record<AbsenceReason, string> = { sick: 'sick', transport: 'a transport problem', family: 'a family matter', other: 'another reason' };

/** Tells the project manager at once that a promoter cannot come on a day, so they can find cover. */
export async function notifyAbsence(row: TeamAssignmentDoc, day: string, reason: AbsenceReason, note?: string) {
  const name = (await User.findById(row.promoterId, { name: 1 }).lean())?.name ?? 'A promoter';
  const date = new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  await send(row.projectManagerId, noticeId('absence', String(row._id), day), NotificationType.ABSENCE_REPORTED, {
    title: `${name} cannot come on ${date}`,
    message: `${where(row) ? `${where(row)}: ` : ''}${name} reported ${REASONS[reason]}${note ? ` ("${note}")` : ''}. Find cover from Today's missions or the map.`,
    link: `/app/missions?day=${day}`,
  });
}

/** Tells the project manager at once that a promoter checked in far from their stand (the position itself is not kept). */
export async function notifyOffSite(row: TeamAssignmentDoc, day: string, distanceM: number, time: string) {
  const name = (await User.findById(row.promoterId, { name: 1 }).lean())?.name ?? 'A promoter';
  const km = distanceM >= 1000 ? `${(distanceM / 1000).toFixed(1)} km` : `${distanceM} m`;
  await send(row.projectManagerId, noticeId('off-site', String(row._id), day), NotificationType.CHECK_IN_OFF_SITE, {
    title: `${name} checked in ${km} from the stand`,
    message: `${where(row) ? `${where(row)}: ` : ''}checked in at ${time}, ${km} away from the stand's pin. Call them to check.`,
    link: `/app/missions?day=${day}`,
  });
}

/** Tells the project manager that a stand is running out, from the promoter's end-of-day report (once per level and day). */
export async function notifyStock(row: TeamAssignmentDoc, day: string, stock: 'low' | 'out', note?: string) {
  const name = (await User.findById(row.promoterId, { name: 1 }).lean())?.name ?? 'A promoter';
  const place = where(row) || 'their stand';
  await send(row.projectManagerId, noticeId('stock', String(row._id), day, stock), NotificationType.STOCK_ALERT, {
    title: stock === 'out' ? `Out of stock at ${place}` : `Stock running low at ${place}`,
    message: `${name}'s report: ${stock === 'out' ? 'no product left' : 'little product left'}${note ? ` ("${note}")` : ''}. Plan a delivery.`,
    link: `/app/rapports?tab=field`,
  });
}

const ITEMS: Record<string, string> = { stand: 'installation du stand', stock: 'produits en stock', signage: 'signalétique', promoter: 'tenue et présence' };

/**
 * After a store check, tells each promoter of a stand what to fix (once per check result): the stand's issues (set up,
 * stock, signage) go to everyone on it; "there and in uniform", when checked person by person, only to whom it concerns.
 */
export async function notifyInspection(
  inspectionId: string,
  storeName: string,
  stands: { place: string | null; checks: Record<string, string | null>; note?: string; promoterIds: Types.ObjectId[]; promoterChecks?: { promoterId: string; value: string | null }[] }[],
) {
  await Promise.all(
    stands.flatMap((s) => {
      const perPerson = Boolean(s.promoterChecks?.length);
      const own = new Map((s.promoterChecks ?? []).map((p) => [p.promoterId, p.value]));
      const common = Object.entries(s.checks)
        .filter(([k, v]) => v === 'issue' && (!perPerson || k !== 'promoter'))
        .map(([k]) => ITEMS[k] ?? k);
      return s.promoterIds.flatMap((p) => {
        const issues = perPerson && own.get(String(p)) === 'issue' ? [...common, ITEMS.promoter] : common;
        if (!issues.length) return [];
        return [
          send(p, noticeId('inspection', inspectionId, String(p), issues.join(','), s.note ?? ''), NotificationType.INSPECTION_FEEDBACK, {
            title: `Contrôle de votre stand : ${issues.length} point${issues.length > 1 ? 's' : ''} à corriger`,
            message: `${storeName}${s.place ? `, ${s.place}` : ''} : ${issues.join(', ')}.${s.note ? ` Note de votre chef de projet : « ${s.note} »` : ''}`,
            link: '/app/missions',
          }),
        ];
      });
    }),
  );
}
