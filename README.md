# Admin Notification Backend

A tiny server with one job: receive a submission from the Flutter app and
send an SMS to the admin's phone via Fast2SMS — no app-opening step, no
tapping "send" on the user's side. This is the piece that must exist
*outside* the app, because it's the only place the real SMS provider API
key is allowed to live.

## 1. Get a free Fast2SMS API key

1. Sign up at https://www.fast2sms.com (just needs a mobile number — no
   payment).
2. Go to **Dev API** in the dashboard and copy your API key.

That's it — no business documents, no template approval, for the free
**Quick SMS** route this server uses.

**Important limitation to know up front:** the free "Quick SMS" route has
no DLT registration, and Indian carriers commonly block non-DLT messages
to numbers that have **DND (Do Not Disturb)** turned on — which is the
default for most Indian SIMs. So this will work great for testing and for
admin numbers that have DND off, but isn't guaranteed to reach every
number. If you need guaranteed delivery, Fast2SMS (and every other
provider) has a paid, DLT-registered transactional route that requires a
business PAN/GST and a pre-approved message template — swap the `route`
param in `server.js` for that route once you have one.

## 2. Configure

```bash
cd backend
cp .env.example .env
```

Edit `.env`:
- `FAST2SMS_API_KEY` — the key from step 1.
- `APP_SHARED_SECRET` — make up any long random string. This is **not**
  the SMS provider's key; it's just a shared password between the app and
  your backend so random people on the internet can't spend your SMS
  quota. Put the exact same string into
  `lib/config/app_config.dart` → `backendSharedSecret` in the Flutter app.

## 3. Run it

Locally, for testing:
```bash
npm install
npm start
```
It listens on `http://localhost:3000`. Check `http://localhost:3000/health`
in a browser — it should return `{"ok":true}`.

To test from a real phone during development, your phone and computer
need to reach the same server. Easiest options:
- Deploy it for free (step 4 below), or
- Use a tunnel like `ngrok http 3000` to get a temporary public HTTPS URL.

## 4. Deploy for free (so it's reachable from anywhere, not just your PC)

Any of these have a free tier that works for a small server like this:
- **Render.com** — "New Web Service", connect this `backend/` folder,
  build command `npm install`, start command `npm start`, add the two
  env vars from `.env` in the dashboard.
- **Railway.app** — similar flow, generous free trial credits.
- **Fly.io** — free small VM allowance.

Whichever you pick, once deployed you'll get a public HTTPS URL like
`https://your-app.onrender.com`. That's the "Backend URL" you'll enter in
the Flutter app's settings (see the main README).

## 5. Sanity-check it end to end

```bash
curl -X POST https://your-backend-url/notify-admin \
  -H "Content-Type: application/json" \
  -H "X-App-Secret: <same string as APP_SHARED_SECRET>" \
  -d '{
    "name": "Test User",
    "businessName": "Test Traders",
    "phone": "9876543210",
    "hasGst": true,
    "gstNumber": "22AAAAA0000A1Z5",
    "loanLimit": 1500000,
    "adminPhone": "9876500000"
  }'
```
A `{"ok":true}` response means the SMS was accepted by Fast2SMS. If the
admin's number doesn't receive it, it's almost always the DND issue
described above, not a bug in this server.
