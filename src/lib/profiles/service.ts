import { Types, type QueryFilter } from 'mongoose';
import { audit } from '@/lib/auth/audit';
import { newRefreshToken, sha256 } from '@/lib/auth/tokens';
import type { Principal } from '@/lib/auth/principal';
import { HttpError } from '@/lib/http/errors';
import { CareerLevelKey } from '@/lib/career/levels';
import { ProfessionalProfile, type ProfessionalProfileDoc, type ProfileStats } from '@/models/ProfessionalProfile';
import { Skill, normalizeSkillName, type SkillCategory } from '@/models/Skill';
import { User, type UserDoc, toPublicUser } from '@/models/User';
import { profileScopeFor, revealContactFor } from './scope';

export type ProfilePatch = {
  headline?: string;
  bio?: string;
  phone?: string;
  city?: string;
  location?: { type: 'Point'; coordinates: [number, number] };
  skillIds?: string[];
  experiences?: Array<{ title: string; organization: string; startDate: Date; endDate?: Date; description?: string }>;
  availability?: { days: string[]; from: string; to: string };
};

export type LegacyProfilePatch = {
  name?: string;
  phone?: string;
  bio?: string;
  skills?: string[];
};

type ProfileSkill = { _id: Types.ObjectId; name: string; category: SkillCategory };
type ProfileUser = Pick<UserDoc, '_id' | 'email' | 'name'>;
type ProfileView = ProfessionalProfileDoc & { user?: ProfileUser; skillDocs?: ProfileSkill[] };

const levelOrder = [CareerLevelKey.BEGINNER, CareerLevelKey.CONFIRMED, CareerLevelKey.SENIOR, CareerLevelKey.PROJECT_MANAGER] as const;

function asIso(value?: Date | null) {
  return value ? new Date(value).toISOString() : null;
}

function publicStats(stats: ProfileStats) {
  return {
    missions: stats.missions,
    hours: stats.hours,
    brands: [...stats.brands],
    campaigns: [...stats.campaigns],
    ratingAvg: stats.ratingAvg,
    ratingCount: stats.ratingCount,
    reliability: stats.reliability,
  };
}

/** The only profile serializer. Contact fields are omitted unless explicitly revealed. */
export function toPublicProfile(profile: ProfileView, options: { revealContact: boolean }) {
  const skillDocs = profile.skillDocs ?? [];
  return {
    id: String(profile.userId),
    name: profile.user?.name ?? null,
    headline: profile.headline ?? null,
    bio: profile.bio ?? null,
    city: profile.city ?? null,
    location: profile.location ?? null,
    skills: skillDocs.map((skill) => ({ id: String(skill._id), name: skill.name, category: skill.category })),
    experiences: profile.experiences.map((experience) => ({
      title: experience.title,
      organization: experience.organization,
      startDate: asIso(experience.startDate),
      endDate: asIso(experience.endDate),
      description: experience.description ?? null,
    })),
    availability: profile.availability ?? null,
    careerLevel: profile.careerLevel,
    stats: publicStats(profile.stats),
    ...(options.revealContact ? { email: profile.user?.email ?? null, phone: profile.phone ?? null } : {}),
  };
}

async function skillDocsFor(ids: Types.ObjectId[]) {
  if (!ids.length) return [];
  const skills = await Skill.find({ _id: { $in: ids }, isActive: true }).lean();
  const byId = new Map(skills.map((skill) => [String(skill._id), skill]));
  return ids.flatMap((id) => {
    const skill = byId.get(String(id));
    return skill ? [{ _id: skill._id, name: skill.name, category: skill.category }] : [];
  });
}

async function viewFor(profile: ProfessionalProfileDoc, user: ProfileUser): Promise<ProfileView> {
  return { ...profile, user, skillDocs: await skillDocsFor(profile.skills) };
}

async function createOrLoadProfile(user: UserDoc): Promise<ProfessionalProfileDoc> {
  const existing = await ProfessionalProfile.findOne({ userId: user._id }).lean();
  if (existing) return existing;

  const legacyNames = user.skills ?? [];
  const legacyKeys = legacyNames.map(normalizeSkillName);
  const legacySkills = legacyKeys.length ? await Skill.find({ nameKey: { $in: legacyKeys }, isActive: true }).select({ _id: 1, nameKey: 1 }).lean() : [];
  const knownKeys = new Set(legacySkills.map((skill) => skill.nameKey));
  const ignoredCount = legacyKeys.filter((key) => !knownKeys.has(key)).length;
  if (ignoredCount) console.log(JSON.stringify({ level: 'info', event: 'profile.legacy_skills_ignored', count: ignoredCount }));

  try {
    return (await ProfessionalProfile.findOneAndUpdate(
      { userId: user._id },
      {
        $setOnInsert: {
          userId: user._id,
          phone: user.phone,
          bio: user.bio,
          skills: legacySkills.map((skill) => skill._id),
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    ).lean())!;
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    return (await ProfessionalProfile.findOne({ userId: user._id }).lean())!;
  }
}

async function userByIdInScope(actor: Principal, id: string) {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Not Found');
  const scope = await profileScopeFor(actor);
  const user = await User.findOne({ $and: [{ _id: id }, scope] }).lean();
  if (!user) throw new HttpError(404, 'Not Found');
  return user;
}

async function ownUser(actor: Principal) {
  const user = await User.findById(actor.id).lean();
  if (!user) throw new HttpError(404, 'Not Found');
  return user;
}

async function activeSkillsByIds(ids: string[]) {
  const invalid = ids.filter((id) => !Types.ObjectId.isValid(id));
  const validIds = ids.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
  const skills = validIds.length ? await Skill.find({ _id: { $in: validIds }, isActive: true }).select({ _id: 1 }).lean() : [];
  const found = new Set(skills.map((skill) => String(skill._id)));
  invalid.push(...validIds.filter((id) => !found.has(String(id))).map(String));
  if (invalid.length) throw new HttpError(400, `Unknown or inactive skill IDs: ${invalid.join(', ')}`, 'UNKNOWN_SKILLS');
  return validIds;
}

async function activeSkillsByNames(names: string[]) {
  const keys = names.map(normalizeSkillName);
  const skills = keys.length ? await Skill.find({ nameKey: { $in: keys }, isActive: true }).lean() : [];
  const byKey = new Map(skills.map((skill) => [skill.nameKey, skill]));
  const unknown = names.filter((name, index) => !byKey.has(keys[index]));
  if (unknown.length) throw new HttpError(400, `Unknown skills: ${unknown.join(', ')}`, 'UNKNOWN_SKILLS');
  return keys.map((key) => byKey.get(key)!._id);
}

function patchFields(body: ProfilePatch, skills: Types.ObjectId[] | undefined) {
  const update: Record<string, unknown> = {};
  for (const field of ['headline', 'bio', 'phone', 'city', 'location', 'experiences', 'availability'] as const) {
    if (body[field] !== undefined) update[field] = body[field];
  }
  if (skills) update.skills = skills;
  return update;
}

/**
 * The onboarding a sales promoter must finish before their space opens (by CV import or by hand, on /profil):
 * phone, city, a bio of 20+ characters and at least one skill. Same rules as the profile wizard.
 */
export async function isProfileComplete(userId: string) {
  const p = await ProfessionalProfile.findOne({ userId }).select({ phone: 1, city: 1, bio: 1, skills: 1 }).lean();
  return !!p && (p.phone ?? '').replace(/\D/g, '').length >= 8 && !!p.city?.trim() && (p.bio ?? '').trim().length >= 20 && p.skills.length > 0;
}

export async function getOwnProfile(actor: Principal) {
  const user = await ownUser(actor);
  const profile = await createOrLoadProfile(user);
  return toPublicProfile(await viewFor(profile, user), { revealContact: true });
}

export async function updateOwnProfile(actor: Principal, body: ProfilePatch) {
  const user = await ownUser(actor);
  await createOrLoadProfile(user);
  const skills = body.skillIds === undefined ? undefined : await activeSkillsByIds(body.skillIds);
  const profile = (await ProfessionalProfile.findOneAndUpdate(
    { userId: actor.id },
    { $set: patchFields(body, skills) },
    { returnDocument: 'after', runValidators: true },
  ).lean())!;
  return toPublicProfile(await viewFor(profile, user), { revealContact: true });
}

export async function updateLegacyProfile(actor: Principal, body: LegacyProfilePatch) {
  const user = await ownUser(actor);
  await createOrLoadProfile(user);
  const skillIds = body.skills === undefined ? undefined : await activeSkillsByNames(body.skills);
  if (body.name !== undefined) await User.updateOne({ _id: actor.id }, { $set: { name: body.name } });
  const profile = (await ProfessionalProfile.findOneAndUpdate(
    { userId: actor.id },
    { $set: patchFields({ bio: body.bio, phone: body.phone }, skillIds) },
    { returnDocument: 'after', runValidators: true },
  ).lean())!;
  const nextUser = body.name === undefined ? user : { ...user, name: body.name };
  return toLegacyUser(nextUser, profile);
}

export async function getProfile(actor: Principal, targetId: string) {
  const user = await userByIdInScope(actor, targetId);
  const profile = await createOrLoadProfile(user);
  return toPublicProfile(await viewFor(profile, user), { revealContact: await revealContactFor(actor, targetId) });
}

export async function listProfiles(actor: Principal, query: { skill?: string; city?: string; minLevel?: CareerLevelKey; near?: [number, number]; maxKm?: number; cursor?: string }) {
  const scope = await profileScopeFor(actor);
  const users = await User.find(scope).select({ _id: 1, email: 1, name: 1 }).lean();
  const profiles = await Promise.all(users.map(async (user) => ({ user, profile: await createOrLoadProfile(user as UserDoc) })));
  const filters: QueryFilter<ProfessionalProfileDoc>[] = [{ userId: { $in: profiles.map(({ user }) => user._id) } }];
  if (query.city) filters.push({ city: new RegExp(query.city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') });
  if (query.minLevel) filters.push({ careerLevel: { $in: levelOrder.slice(levelOrder.indexOf(query.minLevel)) } });
  if (query.skill) {
    if (!Types.ObjectId.isValid(query.skill)) throw new HttpError(400, 'Invalid skill id', 'INVALID_SKILL');
    filters.push({ skills: new Types.ObjectId(query.skill) });
  }
  if (query.cursor) {
    if (!Types.ObjectId.isValid(query.cursor)) throw new HttpError(400, 'Invalid cursor', 'INVALID_CURSOR');
    filters.push({ _id: { $gt: new Types.ObjectId(query.cursor) } });
  }
  if (query.near) {
    filters.push({ location: { $near: { $geometry: { type: 'Point', coordinates: query.near }, $maxDistance: (query.maxKm ?? 25) * 1000 } } });
  }
  const rows = await ProfessionalProfile.find({ $and: filters }).sort({ _id: 1 }).limit(51).lean();
  const byUser = new Map(profiles.map(({ user, profile }) => [String(user._id), { user, profile }]));
  const page = rows.slice(0, 50).map((profile) => {
    const context = byUser.get(String(profile.userId))!;
    return toPublicProfile({ ...profile, user: context.user as ProfileUser, skillDocs: [] }, { revealContact: true });
  });
  for (let index = 0; index < page.length; index++) {
    const context = byUser.get(page[index].id)!;
    page[index] = toPublicProfile(await viewFor(context.profile, context.user as ProfileUser), { revealContact: true });
  }
  return { items: page, nextCursor: rows.length > 50 ? String(rows[49]._id) : null };
}

export async function enableShare(actor: Principal) {
  const user = await ownUser(actor);
  await createOrLoadProfile(user);
  const token = newRefreshToken();
  await ProfessionalProfile.updateOne({ userId: actor.id }, { $set: { shareToken: sha256(token), shareEnabled: true } });
  audit('profile.share_enabled', { userId: actor.id });
  return { shareUrl: `/api/cv/${token}` };
}

export async function disableShare(actor: Principal) {
  await ownUser(actor);
  await ProfessionalProfile.updateOne({ userId: actor.id }, { $set: { shareToken: null, shareEnabled: false } });
  audit('profile.share_disabled', { userId: actor.id });
}

export async function publicCv(token: string) {
  const profile = await ProfessionalProfile.findOne({ shareToken: sha256(token), shareEnabled: true }).lean();
  if (!profile) throw new HttpError(404, 'Not Found');
  const user = await User.findById(profile.userId).select({ _id: 1, name: 1 }).lean();
  if (!user) throw new HttpError(404, 'Not Found');
  const view = toPublicProfile(await viewFor(profile, user as ProfileUser), { revealContact: false });
  return { id: view.id, name: view.name, headline: view.headline, skills: view.skills, experiences: view.experiences, careerLevel: view.careerLevel, stats: view.stats };
}

export async function toLegacyUser(user: UserDoc | ProfileUser, profile: ProfessionalProfileDoc) {
  const view = toPublicProfile(await viewFor(profile, user), { revealContact: true });
  return {
    ...toPublicUser(user as UserDoc),
    phone: view.phone ?? null,
    bio: view.bio ?? null,
    city: view.city ?? null,
    careerLevel: view.careerLevel ?? null,
    skills: view.skills.map((skill) => skill.name),
  };
}

export async function toLegacyUsers(users: UserDoc[]) {
  return Promise.all(users.map(async (user) => toLegacyUser(user, await createOrLoadProfile(user))));
}

export async function getLegacyUser(user: UserDoc) {
  return toLegacyUser(user, await createOrLoadProfile(user));
}
