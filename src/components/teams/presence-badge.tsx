import { CalendarClock, CalendarX, CircleCheck, Clock, Hourglass, TriangleAlert, UserX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Presence } from "@/lib/teams/attendance";

const tone = { present: "success", late: "warning", missing: "danger", reported: "warning", absent: "danger", due: "neutral", upcoming: "info" } as const;
const icon = { present: <CircleCheck />, late: <Clock />, missing: <TriangleAlert />, reported: <CalendarX />, absent: <UserX />, due: <Hourglass />, upcoming: <CalendarClock /> };

/** Attendance of one day: icon and words, never colour alone. */
export function PresenceBadge({ presence, label }: { presence: Presence; label: string }) {
  return <Badge tone={tone[presence]} icon={icon[presence]}>{label}</Badge>;
}
