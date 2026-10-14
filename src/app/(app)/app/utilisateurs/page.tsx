import { getTranslations } from "next-intl/server";
import { CreateUserForm } from "@/components/app/create-user-form";
import { PageHeader } from "@/components/app/page-header";
import { UserList } from "@/components/app/user-list";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listUsers } from "@/lib/users/service";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Utilisateurs" };

export default async function Page() {
  const user = await requireRole([Role.ADMIN], { next: "/app/utilisateurs" });
  const t = await getTranslations("App.users");
  await connectDb();
  const users = JSON.parse(JSON.stringify(await listUsers(user, {})));
  return (
    <div className="grid max-w-4xl gap-6">
      <PageHeader title={t("title")} lead={t("lead")} className="mb-0" />
      <CreateUserForm />
      <UserList users={users} mode="admin" currentUserId={user.id} />
    </div>
  );
}
