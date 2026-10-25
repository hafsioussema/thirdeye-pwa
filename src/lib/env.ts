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
    // Optional: booking contracts on Sepolia (blockchain/). All three are needed, else contract generation is hidden.
    // The owner key is the account that deployed BookingContract: the app registers contracts and relays signatures with it.
    bookingContractAddress: process.env.BOOKING_CONTRACT_ADDRESS || undefined,
    sepoliaRpcUrl: process.env.SEPOLIA_RPC_URL || undefined,
    contractOwnerKey: process.env.CONTRACT_OWNER_PRIVATE_KEY || undefined,
    // Sample marketplace only: a test wallet that signs for the sample hypermarkets. Never a real wallet.
    sampleHypermarketKey: process.env.SAMPLE_HYPERMARKET_PRIVATE_KEY || undefined,
    // Vercel Blob read-write token for 3D store scans (added by Vercel when a Blob store is linked to the project).
    // Without it, development keeps scans on the local disk (.data/scans) and production can't take uploads.
    blobToken: process.env.BLOB_READ_WRITE_TOKEN || undefined,
  };
}

let cached: ReturnType<typeof load> | undefined;
export const env = () => (cached ??= load());
