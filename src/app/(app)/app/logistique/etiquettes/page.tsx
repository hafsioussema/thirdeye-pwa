import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import QRCode from "qrcode";
import { PrintButton } from "@/components/logistics/print-button";
import { Button } from "@/components/ui/button";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listAssets } from "@/lib/logistics/assets";
import { codeFrom } from "@/lib/logistics/codes";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Étiquettes QR" };

/**
 * A printable A4 sheet of QR labels: each QR is the URL of the piece's passport, so the phone's own camera opens it.
 * The URL uses the address this page was opened from (print from http://<mac>.local:3001 to test with a phone).
 * `?codes=A,B` prints only those pieces, `?placeId=` the pieces in one place; otherwise every piece (first 200).
 */
export default async function Page({ searchParams }: PageProps<"/app/logistique/etiquettes">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique/etiquettes" });
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.logistics" });
  const sp = await searchParams;
  const raw = sp.codes;
  const wanted = new Set(String(Array.isArray(raw) ? raw.join(",") : (raw ?? "")).split(",").flatMap((c) => codeFrom(c) ?? []));
  const placeId = typeof sp.placeId === "string" && /^[a-f\d]{24}$/i.test(sp.placeId) ? sp.placeId : undefined;
  await connectDb();
  const assets = (await listAssets(user, { placeId })).filter((a) => wanted.size === 0 || wanted.has(a.code));

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.includes(".local") || /^\d/.test(host) ? "http" : "https");
  const origin = `${proto}://${host}`;
  // The SVG comes from the qrcode library and encodes our own URL with a validated code: safe to inline.
  const labels = await Promise.all(
    assets.map(async (a) => ({ ...a, svg: await QRCode.toString(`${origin}/app/logistique/m/${a.code}`, { type: "svg", margin: 1, errorCorrectionLevel: "M" }) })),
  );

  return (
    <div className="grid max-w-5xl gap-6 print:max-w-none print:gap-0">
      <div className="grid gap-4 print:hidden">
        <Button variant="ghost" asChild className="-ms-3 justify-self-start"><Link href="/app/logistique"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("labels.back")}</Link></Button>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid gap-1">
            <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{t("labels.title")}</h1>
            <p className="max-w-[60ch] text-muted-foreground">{t("labels.lead")}</p>
          </div>
          {labels.length > 0 && <PrintButton label={t("labels.print")} />}
        </div>
        <p className="text-sm text-muted-foreground">{t("labels.target", { origin })}</p>
      </div>

      {labels.length === 0 ? (
        <p className="text-muted-foreground">{t("labels.none")}</p>
      ) : (
        // Labels are always black on white, in both themes: that is what scanners read best and what gets printed.
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-3 print:gap-0">
          {labels.map((a) => (
            <li key={a.id} className="grid break-inside-avoid justify-items-center gap-1 rounded-md border border-dashed border-input bg-white p-3 text-center text-black print:rounded-none">
              <div className="size-32 [&_svg]:size-full" aria-hidden="true" dangerouslySetInnerHTML={{ __html: a.svg }} />
              <p className="font-mono text-lg font-bold tracking-[0.2em]">{a.code}</p>
              <p className="line-clamp-2 text-xs">{a.name}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
