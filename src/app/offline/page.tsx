import { getTranslations } from 'next-intl/server';
import { CAMPAIGNS_SNAPSHOT_KEY } from "@/components/campaigns/offline-store";
import { SNAPSHOT_KEY } from "@/components/logistics/offline-store";

export const metadata = { title: "Hors ligne" };

// Opening the installed app offline (its start URL, or "/"): a brand with campaigns kept on the phone goes straight to its
// offline campaigns page (its home is the campaigns dashboard), else to its offline logistics page when it has equipment
// kept. Other pages keep this message. Inline on purpose, it runs before (and without) any app script.
const toLogistics = `try{if(location.pathname==="/"||/source=pwa/.test(location.search)){if(localStorage.getItem(${JSON.stringify(CAMPAIGNS_SNAPSHOT_KEY)}))location.replace("/offline/campagnes");else if(localStorage.getItem(${JSON.stringify(SNAPSHOT_KEY)}))location.replace("/offline/logistique")}}catch(e){}`;

// Precached by the service worker and shown when a page can't be loaded without a connection.
export default async function OfflinePage() {
  const t = await getTranslations('Twin.offline');
  const tc = await getTranslations('Campaigns.offline');
  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: "1.5rem", textAlign: "center" }}>
      <script dangerouslySetInnerHTML={{ __html: toLogistics }} />
      <div style={{ maxWidth: 420 }}>
        <h1 style={{ fontSize: "1.5rem", marginBottom: "0.5rem" }}>Vous êtes hors ligne</h1>
        <p style={{ marginBottom: "1.25rem", opacity: 0.8 }}>
          Impossible de joindre ThirdEye pour le moment. Votre session reste ouverte : retrouvez du réseau pour continuer.
        </p>
        <p><a href="/offline/campagnes" style={{ display: "inline-block", padding: "0.75rem", minHeight: 44 }}>{tc('title')}</a></p>
        <p><a href="/offline/plans" style={{ display: "inline-block", padding: "0.75rem", minHeight: 44 }}>{t('title')}</a></p>
        {/* Plain anchor on purpose: a full reload is the right retry when the connection comes back. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" style={{ display: "inline-block", padding: "0.75rem 1.25rem", borderRadius: 10, border: "1px solid currentColor", minHeight: 44 }}>
          Réessayer
        </a>
      </div>
    </main>
  );
}
