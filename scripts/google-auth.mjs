// One-time setup for Google Meet links on HR interviews: asks the Google account that hosts the interviews for access
// to its calendar and prints the refresh token to put in .env.local as GOOGLE_REFRESH_TOKEN.
//
//   npm run google:auth
//
// Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (an OAuth client of type "Desktop app" in Google Cloud, with the
// Google Calendar API enabled). Google sends the browser back to this script on 127.0.0.1, nothing leaves the machine.
import { exec } from 'node:child_process';
import { createServer } from 'node:http';

const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
if (!clientId || !clientSecret) {
  console.error('Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local first.');
  process.exit(1);
}

const PORT = 53682;
const redirectUri = `http://127.0.0.1:${PORT}/callback`;
const authUrl =
  'https://accounts.google.com/o/oauth2/v2/auth?' +
  new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    // Create, move and delete the interview events (with their Meet link) only.
    scope: 'https://www.googleapis.com/auth/calendar.events',
    access_type: 'offline',
    prompt: 'consent', // always hands out a refresh token
  });

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', redirectUri);
  if (url.pathname !== '/callback') return res.writeHead(404).end();
  const code = url.searchParams.get('code');
  if (!code) {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }).end(`Accès refusé : ${url.searchParams.get('error') ?? 'pas de code'}`);
    return server.close();
  }
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
  });
  const data = await r.json();
  if (!r.ok || !data.refresh_token) {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }).end('Google n\'a pas renvoyé de refresh token, voir le terminal.');
    console.error('Token exchange failed:', data);
  } else {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end('C\'est bon, vous pouvez fermer cet onglet et revenir au terminal.');
    console.log('\nAdd this line to .env.local, then restart the app:\n');
    console.log(`GOOGLE_REFRESH_TOKEN=${data.refresh_token}\n`);
  }
  server.close();
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Opening Google in your browser. If it does not open, visit:\n\n${authUrl}\n`);
  exec(`${process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open'} "${authUrl}"`);
});
