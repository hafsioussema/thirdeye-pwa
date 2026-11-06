import Link from "next/link";
import { cn } from "@/lib/utils";

/** "My team" / "Week planner" / "Briefs" switch at the top of the team pages: links, the current one marked for screen readers too. */
export function TeamTabs({ current, labels }: { current: "team" | "week" | "briefs"; labels: { label: string; team: string; week: string; briefs: string } }) {
  const tabs = [
    { key: "team", href: "/app/teams", label: labels.team },
    { key: "week", href: "/app/teams/week", label: labels.week },
    { key: "briefs", href: "/app/teams/briefs", label: labels.briefs },
  ] as const;
  return (
    <nav aria-label={labels.label} className="flex gap-1 rounded-md border border-border bg-card p-1 sm:w-fit">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={current === tab.key ? "page" : undefined}
          className={cn(
            "inline-flex min-h-11 flex-1 items-center justify-center rounded-sm px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:flex-none",
            current === tab.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
