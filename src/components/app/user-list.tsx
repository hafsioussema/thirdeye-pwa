"use client";

import { Ban, UserCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/client/api";

export type UserRow = { id: string; name: string; email: string; role: string; isActive: boolean; hiredAt: string | null; skills: string[]; bio: string | null; createdAt: string };

/** Shared list for HR (applicants, hire) and Admin (everyone, deactivate). Rows are cards on every size: they carry long free text. */
export function UserList({ users, mode, currentUserId }: { users: UserRow[]; mode: "hire" | "admin" | "staff"; currentUserId?: string }) {
  const t = useTranslations("App");
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function act(id: string, path: "hire" | "deactivate") {
    setBusy(id);
    setError(null);
    const r = await api(`/api/users/${id}/${path}`, { method: "PATCH" });
    setBusy(null);
    if (!r.ok) return setError(t("hr.error"));
    router.refresh();
  }

  if (!users.length) {
    const empty = mode === "hire" ? t("hr.empty") : mode === "staff" ? t("hr.staffEmpty") : t("users.empty");
    return <p className="rounded-lg border border-dashed border-input bg-card p-8 text-muted-foreground">{empty}</p>;
  }
  return (
    <div className="grid gap-3">
      {error && <p role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{error}</p>}
      <ul className="grid gap-3">
        {users.map((u) => (
          <li key={u.id}>
            <Card className="grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-start sm:p-5">
              <div className="grid min-w-0 gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{u.name}</p>
                  <Badge>{t(`roles.${u.role}`)}</Badge>
                  {!u.isActive && <Badge tone="danger" icon={<Ban />}>{t("users.inactive")}</Badge>}
                  {["PROJECT_MANAGER", "SALES_PROMOTER"].includes(u.role) && <Badge tone={u.hiredAt ? "success" : "warning"}>{u.hiredAt ? t("users.hired") : t("users.applicant")}</Badge>}
                </div>
                <p className="truncate text-sm text-muted-foreground">{u.email}</p>
                {mode === "hire" && (
                  <p className="text-sm"><span className="font-medium">{t("hr.skills")} : </span>{u.skills.length ? u.skills.join(", ") : <span className="text-muted-foreground">{t("hr.none")}</span>}</p>
                )}
                {mode === "hire" && u.bio && <p className="max-w-[60ch] text-sm text-muted-foreground">{u.bio}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {mode === "hire" && <Button size="sm" disabled={busy === u.id} onClick={() => act(u.id, "hire")}><UserCheck />{busy === u.id ? t("hr.hiring") : t("hr.hire")}</Button>}
                {mode !== "staff" && u.isActive && u.id !== currentUserId && <Button variant="destructive" size="sm" disabled={busy === u.id} onClick={() => act(u.id, "deactivate")}>{t("users.deactivate")}</Button>}
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
