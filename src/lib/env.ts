// Single source of truth for configuration. Read lazily (first use) so `next build` works without secrets,
// but a misconfigured server fails on its first request instead of running half-secure.
function required(key: string): string {
  const v = process.env[key];
  if (!v) throw new Error(`Missing required env var ${key}`);
  return v;
}

const int = (key: string, fallback: number) => Number(process.env[key] ?? fallback);

function load() {
  const jwtSecret = required('JWT_SECRET');
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  const isProd = process.env.NODE_ENV === 'production';
  return {
    isProd,
    mongoUri: required('MONGODB_URI'),
    jwtSecret,
    jwtIssuer: 'thirdeye-pwa',
    jwtAudience: 'thirdeye-pwa',
    accessTtlSeconds: int('ACCESS_TTL_SECONDS', 15 * 60),
    refreshIdleDays: int('REFRESH_IDLE_DAYS', 7),
    refreshAbsoluteDays: int('REFRESH_ABSOLUTE_DAYS', 30),
    // Secure cookies need HTTPS. Defaults to on in production; set COOKIE_SECURE=false to try the prod build over http://localhost.
    cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : isProd,
    // Reverse-proxy hops in front of the app (0 = none). Needed for correct client IPs behind a proxy.
    trustProxy: int('TRUST_PROXY', 0),
    // Extra origin allowed to send cookie-authenticated writes (the request's own host is always allowed).
    appOrigin: process.env.APP_ORIGIN || undefined,
    // OpenAPI docs at /api/docs: on outside production, opt in with ENABLE_SWAGGER=true
    swaggerEnabled: process.env.ENABLE_SWAGGER ? process.env.ENABLE_SWAGGER === 'true' : !isProd,
    // Optional browser key (restrict it by HTTP referrer) for Google Photorealistic 3D Tiles on the Team map.
    googleMapsKey: process.env.GOOGLE_MAPS_API_KEY || undefined,
    // Or a free Cesium ion token (limit it to the Google Photorealistic 3D Tiles asset and your domains in ion).
    cesiumIonToken: process.env.CESIUM_ION_TOKEN || undefined,
    // Optional Groq key for the AI budget explanation on campaign pages; without it the feature is hidden.
    groqApiKey: process.env.GROQ_API_KEY || undefined,
    // A Groq model that supports structured outputs (json_schema).
    groqModel: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
    // Module 6 (Engagement client): model for the AI analyst (Groq, same GROQ_API_KEY). Must support tool calling.
    engagementAiModel: process.env.ENGAGEMENT_AI_MODEL || process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
    // Secret that signs participation links and derives coupon codes. Defaults to JWT_SECRET; set it to rotate one without the other.
    engagementSecret: process.env.ENGAGEMENT_LINK_SECRET || jwtSecret,
    // Optional: booking contracts (blockchain/), one block per testnet of src/lib/campaigns/chains.ts. A chain needs its
    // three values, else it isn't offered. The owner key is the account that deployed BookingFactory there: the app
    // creates one StandAgreement per stand rental and relays signatures with it (it pays the gas).
    chains: {
      sepolia: {
        factoryAddress: process.env.BOOKING_FACTORY_ADDRESS || undefined,
        rpcUrl: process.env.SEPOLIA_RPC_URL || undefined,
        ownerKey: process.env.CONTRACT_OWNER_PRIVATE_KEY || undefined,
      },
      // Hedera testnet through its JSON-RPC relay (Hashio by default). The owner must be an ECDSA account with test HBAR.
      'hedera-testnet': {
        factoryAddress: process.env.HEDERA_BOOKING_FACTORY_ADDRESS || undefined,
        rpcUrl: process.env.HEDERA_RPC_URL || 'https://testnet.hashio.io/api',
        ownerKey: process.env.HEDERA_CONTRACT_OWNER_PRIVATE_KEY || undefined,
      },
    },
    // WalletConnect Cloud project id (free, cloud.reown.com): lets HashPack sign on Hedera. Public by nature (the
    // browser sends it), passed to client components as a prop. Without it, Hedera contracts are signed with MetaMask.
    walletConnectProjectId: process.env.WALLETCONNECT_PROJECT_ID || undefined,
    // Optional: online payment of stand invoices through Konnect (konnect.network). Both the key and the wallet are
    // needed, else the "Payer en ligne" button is hidden and invoices are paid by transfer as before.
    // PSP_MODE=mock: a simulated payment page inside the app, no Konnect account needed (demo, tests). Never in
    // production: there it is ignored, so no one can mark an invoice paid without real money.
    pspMock: process.env.PSP_MODE === 'mock' && !isProd,
    konnect: {
      apiKey: process.env.KONNECT_API_KEY || undefined,
      // The wallet that receives the money (the platform's for now; one per hypermarket later).
      walletId: process.env.KONNECT_WALLET_ID || undefined,
      // Sandbox by default: test cards, no real money. https://api.konnect.network/api/v2 in production.
      apiUrl: (process.env.KONNECT_API_URL || 'https://api.sandbox.konnect.network/api/v2').replace(/\/+$/, ''),
    },
    // Vercel Blob read-write token for 3D store scans (added by Vercel when a Blob store is linked to the project).
    // Without it, development keeps scans on the local disk (.data/scans) and production can't take uploads.
    blobToken: process.env.BLOB_READ_WRITE_TOKEN || undefined,
    // Google Calendar access of the account that hosts HR interviews: each interview gets a real Google Meet link and the
    // candidate an e-mail invitation. Set up with `npm run google:auth`. Without them, a Jitsi Meet room is used.
    googleClientId: process.env.GOOGLE_CLIENT_ID || undefined,
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || undefined,
    googleRefreshToken: process.env.GOOGLE_REFRESH_TOKEN || undefined,
    googleCalendarId: process.env.GOOGLE_CALENDAR_ID || 'primary',
    // Optional OpenAI-compatible key (Groq by default) to write the CV bio; without it a rule-based bio is used.
    aiApiKey: process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY || process.env.OPENROUTER_API_KEY || undefined,
    aiBaseUrl: process.env.GROQ_BASE_URL || process.env.OPENAI_BASE_URL || 'https://api.groq.com/openai/v1',
    // Google Gemini key for the AI helpers (reading a delivery note). Server only, never sent to the browser. Without it
    // the AI buttons are hidden and everything is done by hand.
    geminiApiKey: process.env.GEMINI_API_KEY || undefined,
    // Road routing for the live delivery map (OSRM, OpenStreetMap, no key). Empty: straight lines (the tests use that).
    osrmUrl: process.env.OSRM_URL ?? 'https://router.project-osrm.org',
    // Models tried in order: the next one takes over on a quota or server error ("high demand" happens on the free tier).
    // Free-tier defaults: the two Flash Lite (500 requests a day each), then the strongest (20 a day). Gemma is left out
    // (it thinks for over 20 s). Set GEMINI_MODELS for a paid plan.
    geminiModels: (process.env.GEMINI_MODELS || 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.8-flash')
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean),
  };
}

let cached: ReturnType<typeof load> | undefined;
export const env = () => (cached ??= load());
