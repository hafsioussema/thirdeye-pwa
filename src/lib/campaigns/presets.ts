import { Types } from 'mongoose';
import { CampaignPreset, type CampaignPresetDoc } from '@/models/CampaignPreset';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import type { PresetBody, PresetListView, PresetView } from './schemas';

// A brand's own objectives and missions, offered again in its next campaigns (CampaignPreset). Always scoped to the
// caller: a brand never sees or deletes another brand's list.

/** At most this many of each kind per brand. */
export const MAX_PRESETS = 30;

const keyOf = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase();

const toPreset = (p: CampaignPresetDoc): PresetView => ({ id: String(p._id), kind: p.kind, label: p.label, baseType: p.baseType ?? null });

export async function listPresets(company: Principal): Promise<PresetListView> {
  const rows = await CampaignPreset.find({ companyId: new Types.ObjectId(company.id) }).sort({ createdAt: 1, _id: 1 }).lean();
  return { objectives: rows.filter((r) => r.kind === 'objective').map(toPreset), missions: rows.filter((r) => r.kind === 'mission').map(toPreset) };
}

/**
 * Adds an objective or a mission to the brand's list. The same wording (case and spaces ignored) gives back the one
 * already there, updated with the new closest type for a mission. 409 `PRESET_LIMIT` past MAX_PRESETS of a kind.
 */
export async function createPreset(company: Principal, b: PresetBody): Promise<{ preset: PresetView; created: boolean }> {
  const companyId = new Types.ObjectId(company.id);
  const label = b.label.trim().replace(/\s+/g, ' ');
  const key = keyOf(label);
  const existing = await CampaignPreset.findOneAndUpdate(
    { companyId, kind: b.kind, key },
    { $set: { label, ...(b.kind === 'mission' && { baseType: b.baseType }) } },
    { returnDocument: 'after' },
  ).lean();
  if (existing) return { preset: toPreset(existing), created: false };
  if ((await CampaignPreset.countDocuments({ companyId, kind: b.kind })) >= MAX_PRESETS) {
    throw new HttpError(409, `Au plus ${MAX_PRESETS} ${b.kind === 'mission' ? 'missions' : 'objectifs'} personnalisés`, 'PRESET_LIMIT');
  }
  try {
    const row = await CampaignPreset.create({ companyId, kind: b.kind, label, key, baseType: b.kind === 'mission' ? b.baseType : null });
    audit('campaign.preset_created', { actorId: company.id, kind: b.kind, presetId: String(row._id) });
    return { preset: toPreset(row.toObject()), created: true };
  } catch (e) {
    // Two tabs adding the same wording at once: the unique index keeps one, which is returned.
    if ((e as { code?: number }).code !== 11000) throw e;
    const row = (await CampaignPreset.findOne({ companyId, kind: b.kind, key }).lean())!;
    return { preset: toPreset(row), created: false };
  }
}

/** Removes one of the brand's own entries; campaigns that used it keep their copy of the label. 404 if not its own. */
export async function deletePreset(company: Principal, id: string): Promise<void> {
  const res = await CampaignPreset.deleteOne({ _id: id, companyId: new Types.ObjectId(company.id) });
  if (res.deletedCount === 0) throw new HttpError(404, 'Introuvable');
  audit('campaign.preset_deleted', { actorId: company.id, presetId: id });
}
