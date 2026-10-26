import { Suspense } from "react";
import { ParticipationApp } from "@/components/engagement/participation-app";

export const metadata = { title: "Votre avis", robots: { index: false, follow: false } };

/** Public customer page opened from a session's QR (no account). A shell with no data: the survey is fetched with the link's token. */
export default function Page() {
  return <Suspense><ParticipationApp /></Suspense>;
}
