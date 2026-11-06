import { notFound } from "next/navigation";
import { PassportView } from "@/components/logistics/views/passport-view";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { HttpError } from "@/lib/http/errors";
import { getPassport, listPlaces } from "@/lib/logistics/assets";
import { codeFrom } from "@/lib/logistics/codes";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Passeport" };

/**
 * The passport of one piece: what the QR label opens. Anything that is not one of the caller's pieces is a 404, like the
 * API. Scanned with the phone's own camera while logged out, the login page brings the person back here.
 */
export default async function Page({ params }: PageProps<"/app/logistique/m/[code]">) {
  const { code: raw } = await params;
  const user = await requireRole([Role.COMPANY], { next: `/app/logistique/m/${raw}` });
  const code = codeFrom(raw);
  if (!code) notFound();
  await connectDb();
  const [passport, places] = await Promise.all([
    getPassport(user, code).catch((e) => {
      if (e instanceof HttpError && e.status === 404) notFound();
      throw e;
    }),
    listPlaces(user),
  ]);
  return <PassportView asset={passport.asset} events={passport.events} repairs={passport.repairs} places={places} />;
}
