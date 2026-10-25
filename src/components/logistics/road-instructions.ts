import type { Road } from "@/lib/logistics/delivery-schemas";

// Turn-by-turn wording for the driver's view, from an OSRM step (type, modifier, roundabout exit, road name). Pure: the
// translator comes in, so French and English read naturally and this stays testable.

type Step = Road["steps"][number];
type T = (key: string, values?: Record<string, string | number>) => string;

const MODIFIERS = ["uturn", "sharp right", "right", "slight right", "straight", "slight left", "left", "sharp left"] as const;
const turn = (t: T, modifier: string | null) => t(`turn.${MODIFIERS.includes(modifier as (typeof MODIFIERS)[number]) ? modifier!.replace(" ", "_") : "straight"}`);

/** "Dans 300 m" / "Dans 1,2 km" (or "Maintenant" when it is right there). */
export function distanceText(t: T, metres: number) {
  if (metres < 30) return t("turn.now");
  if (metres < 1000) return t("turn.inM", { m: Math.round(metres / 10) * 10 });
  return t("turn.inKm", { km: (Math.round(metres / 100) / 10).toLocaleString("fr-FR") });
}

/** What to do at a step, without the distance: "tournez à droite sur Avenue Habib Bourguiba". */
export function instruction(t: T, step: Step) {
  const on = step.name ? t("turn.onto", { name: step.name }) : "";
  switch (step.type) {
    case "arrive":
      return t("turn.arrive");
    case "roundabout":
    case "rotary":
    case "roundabout turn":
      return step.exit ? `${t("turn.roundabout", { exit: step.exit })}${on}` : `${t("turn.roundaboutEnter")}${on}`;
    case "fork":
      return `${t("turn.fork", { action: turn(t, step.modifier) })}${on}`;
    case "end of road":
      return `${t("turn.endOfRoad", { action: turn(t, step.modifier) })}${on}`;
    case "on ramp":
      return `${t("turn.onRamp")}${on}`;
    case "off ramp":
      return `${t("turn.offRamp")}${on}`;
    case "merge":
      return `${t("turn.merge")}${on}`;
    default:
      return `${turn(t, step.modifier)}${on}`; // turn, new name, continue, depart, notification
  }
}

/** Upper-case first letter (a phrase may start with the distance or with the action). */
export const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
