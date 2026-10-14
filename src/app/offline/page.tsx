export const metadata = { title: "Hors ligne" };

// Precached by the service worker and shown when a page can't be loaded without a connection.
export default function OfflinePage() {
  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: "1.5rem", textAlign: "center" }}>
      <div style={{ maxWidth: 420 }}>
        <h1 style={{ fontSize: "1.5rem", marginBottom: "0.5rem" }}>Vous êtes hors ligne</h1>
        <p style={{ marginBottom: "1.25rem", opacity: 0.8 }}>
          Impossible de joindre ThirdEye pour le moment. Vos données ne sont jamais conservées hors ligne : reconnectez-vous pour continuer.
        </p>
        {/* Plain anchor on purpose: a full reload is the right retry when the connection comes back. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" style={{ display: "inline-block", padding: "0.75rem 1.25rem", borderRadius: 10, border: "1px solid currentColor", minHeight: 44 }}>
          Réessayer
        </a>
      </div>
    </main>
  );
}
