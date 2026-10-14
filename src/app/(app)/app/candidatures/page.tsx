import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { UserList } from "@/components/app/user-list";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listUsers } from "@/lib/users/service";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Candidatures" };

export default async function Page() {
  const user = await requireRole([Role.HR_MANAGER], { next: "/app/candidatures" });
  const t = await getTranslations("App.hr");
  await connectDb();
  const applicants = JSON.parse(JSON.stringify(await listUsers(user, { hired: false })));
  return (
    <div className="max-w-4xl">
      <PageHeader title={t("title")} lead={t("lead")} />
      <UserList users={applicants} mode="hire" />
    </div>
  );
}
