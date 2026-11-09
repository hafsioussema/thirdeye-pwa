import { MAX_ANALYSIS_SIDE, type Floor, type Namer, type PlanAnalysis, type PlanPixels } from './plan-analysis';
import { MAX_MODEL_SIDE } from './plan-tiles';

export interface AnalyseDeps {
  pixels(dataUrl: string, maxSide: number): Promise<PlanPixels>;
  model(pixels: PlanPixels, floor: Floor, name: Namer): Promise<PlanAnalysis>;
  rules(pixels: PlanPixels, floor: Floor, name: Namer): PlanAnalysis;
}

/** The trained model first; the rule detector if the model cannot load or run. Unreadable images still throw. */
export async function analyseBlueprint(dataUrl: string, floor: Floor, name: Namer, deps: AnalyseDeps): Promise<{ analysis: PlanAnalysis; usedModel: boolean }> {
  const large = await deps.pixels(dataUrl, MAX_MODEL_SIDE);
  try {
    return { analysis: await deps.model(large, floor, name), usedModel: true };
  } catch {
    return { analysis: deps.rules(await deps.pixels(dataUrl, MAX_ANALYSIS_SIDE), floor, name), usedModel: false };
  }
}
