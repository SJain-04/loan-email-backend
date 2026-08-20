require('dotenv').config();
const express = require('express');
const rateLimit = require('express-rate-limit');
const nodemailer = require('nodemailer');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const APP_SHARED_SECRET = process.env.APP_SHARED_SECRET;

// Fixed recipient for every enquiry. Not something the client can override —
// deliberately read only from server-side env, with a hardcoded fallback,
// so a malicious request body can never redirect enquiries elsewhere.
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'jainshresth15@gmail.com';

const SMTP_HOST = process.env.SMTP_HOST;
const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
const SMTP_SECURE = process.env.SMTP_SECURE === 'true'; // true for port 465
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
// The address that actually appears in the "From" header. Most providers
// (Gmail included) require this to be the same mailbox you authenticated
// as, or a domain you've verified — you generally CANNOT put an arbitrary
// user's email here. The user's email instead goes in "Reply-To" below, so
// hitting Reply in the admin's inbox goes straight to the applicant.
const SMTP_FROM = process.env.SMTP_FROM || SMTP_USER;

if (!APP_SHARED_SECRET) {
  console.error('[startup] Missing APP_SHARED_SECRET in environment (.env).');
}
if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
  console.error('[startup] Missing SMTP_HOST / SMTP_USER / SMTP_PASS in environment (.env).');
}

const transporter = nodemailer.createTransport({
  host: SMTP_HOST,
  port: SMTP_PORT,
  secure: SMTP_SECURE,
  auth: { user: SMTP_USER, pass: SMTP_PASS },
});

// --- Abuse protection ---------------------------------------------------
// This endpoint spends your SMTP send quota and lands in someone's inbox,
// so it must not be left open to the whole internet. Two layers: a shared
// secret the app sends, and a rate limit per IP.
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 requests per IP per window
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/notify-admin-email', limiter);

function requireAppSecret(req, res, next) {
  const secret = req.header('X-App-Secret');
  if (!APP_SHARED_SECRET || secret !== APP_SHARED_SECRET) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }
  next();
}

// --- Helpers -------------------------------------------------------------
function formatIndianRupees(amount) {
  const isNegative = amount < 0;
  const digits = Math.abs(amount).toString();
  let formatted;
  if (digits.length <= 3) {
    formatted = digits;
  } else {
    const lastThree = digits.slice(-3);
    let rest = digits.slice(0, -3);
    const groups = [];
    while (rest.length > 2) {
      groups.unshift(rest.slice(-2));
      rest = rest.slice(0, -2);
    }
    if (rest) groups.unshift(rest);
    formatted = `${groups.join(',')},${lastThree}`;
  }
  return `${isNegative ? '-' : ''}\u20B9${formatted}`;
}

function isValidIndianMobile(number) {
  return /^[6-9][0-9]{9}$/.test(String(number || '').trim());
}

function isValidEmail(email) {
  return /^[\w.+-]+@[\w-]+\.[A-Za-z]{2,}$/.test(String(email || '').trim());
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// --- Routes ----------------------------------------------------------------
app.get('/health', (req, res) => res.json({ ok: true }));

app.post('/notify-admin-email', requireAppSecret, async (req, res) => {
  try {
    const {
      name,
      businessName,
      phone,
      from, // applicant's email — used as Reply-To
      hasGst,
      gstNumber,
      licenseType,
      licenseNumber,
      loanLimit,
    } = req.body || {};

    if (
      !name ||
      !businessName ||
      !phone ||
      !from ||
      typeof loanLimit !== 'number'
    ) {
      return res.status(400).json({ ok: false, error: 'Missing required fields' });
    }
    if (!isValidIndianMobile(phone)) {
      return res.status(400).json({ ok: false, error: 'Invalid phone number' });
    }
    if (!isValidEmail(from)) {
      return res.status(400).json({ ok: false, error: 'Invalid applicant email' });
    }

    const identifierLine = hasGst
      ? `GST Number: ${gstNumber || '-'}`
      : `${licenseType === 'food' ? 'Food License (FSSAI)' : 'Drug License'} Number: ${licenseNumber || '-'}`;

    const subject = `New Business Registration: ${businessName}`;

    const text =
      `New business registration submitted:\n\n` +
      `Name: ${name}\n` +
      `Business Name: ${businessName}\n` +
      `Phone Number: ${phone}\n` +
      `Applicant Email: ${from}\n` +
      `${identifierLine}\n` +
      `Requested Loan Limit: ${formatIndianRupees(loanLimit)}\n`;

    const html =
      `<p>New business registration submitted:</p>` +
      `<table cellpadding="4" cellspacing="0">` +
      `<tr><td><strong>Name</strong></td><td>${escapeHtml(name)}</td></tr>` +
      `<tr><td><strong>Business Name</strong></td><td>${escapeHtml(businessName)}</td></tr>` +
      `<tr><td><strong>Phone Number</strong></td><td>${escapeHtml(phone)}</td></tr>` +
      `<tr><td><strong>Applicant Email</strong></td><td>${escapeHtml(from)}</td></tr>` +
      `<tr><td><strong>${escapeHtml(identifierLine.split(':')[0])}</strong></td><td>${escapeHtml(identifierLine.split(':').slice(1).join(':').trim())}</td></tr>` +
      `<tr><td><strong>Requested Loan Limit</strong></td><td>${escapeHtml(formatIndianRupees(loanLimit))}</td></tr>` +
      `</table>`;

    await transporter.sendMail({
      from: SMTP_FROM,
      to: ADMIN_EMAIL,
      replyTo: from,
      subject,
      text,
      html,
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error('[notify-admin-email] error:', err.message);
    return res.status(500).json({ ok: false, error: 'Internal error' });
  }
});

app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
//require('dotenv').config();
//const express = require('express');
//const rateLimit = require('express-rate-limit');
//const axios = require('axios');
//
//const app = express();
//app.use(express.json());
//
//const PORT = process.env.PORT || 3000;
//const FAST2SMS_API_KEY = process.env.FAST2SMS_API_KEY;
//const APP_SHARED_SECRET = process.env.APP_SHARED_SECRET;
//
//if (!FAST2SMS_API_KEY) {
//  console.error('[startup] Missing FAST2SMS_API_KEY in environment (.env).');
//}
//if (!APP_SHARED_SECRET) {
//  console.error('[startup] Missing APP_SHARED_SECRET in environment (.env).');
//}
//
//// --- Abuse protection ---------------------------------------------------
//// This endpoint spends your (free-tier) SMS quota, so it must not be left
//// open to the whole internet. Two layers: a shared secret the app sends,
//// and a rate limit per IP.
//const limiter = rateLimit({
//  windowMs: 15 * 60 * 1000, // 15 minutes
//  max: 10, // 10 requests per IP per window
//  standardHeaders: true,
//  legacyHeaders: false,
//});
//app.use('/notify-admin', limiter);
//
//function requireAppSecret(req, res, next) {
//  const secret = req.header('X-App-Secret');
//  if (!APP_SHARED_SECRET || secret !== APP_SHARED_SECRET) {
//    return res.status(401).json({ ok: false, error: 'Unauthorized' });
//  }
//  next();
//}
//
//// --- Helpers -------------------------------------------------------------
//function formatIndianRupees(amount) {
//  const isNegative = amount < 0;
//  const digits = Math.abs(amount).toString();
//  let formatted;
//  if (digits.length <= 3) {
//    formatted = digits;
//  } else {
//    const lastThree = digits.slice(-3);
//    let rest = digits.slice(0, -3);
//    const groups = [];
//    while (rest.length > 2) {
//      groups.unshift(rest.slice(-2));
//      rest = rest.slice(0, -2);
//    }
//    if (rest) groups.unshift(rest);
//    formatted = `${groups.join(',')},${lastThree}`;
//  }
//  return `${isNegative ? '-' : ''}\u20B9${formatted}`;
//}
//
//function isValidIndianMobile(number) {
//  return /^[6-9][0-9]{9}$/.test(String(number || '').trim());
//}
//
//// --- Routes ----------------------------------------------------------------
//app.get('/health', (req, res) => res.json({ ok: true }));
//
//app.post('/notify-admin', requireAppSecret, async (req, res) => {
//  try {
//    const {
//      name,
//      businessName,
//      phone,
//      hasGst,
//      gstNumber,
//      licenseType,
//      licenseNumber,
//      loanLimit,
//      adminPhone,
//    } = req.body || {};
//
//    if (
//      !name ||
//      !businessName ||
//      !phone ||
//      !adminPhone ||
//      typeof loanLimit !== 'number'
//    ) {
//      return res.status(400).json({ ok: false, error: 'Missing required fields' });
//    }
//    if (!isValidIndianMobile(phone) || !isValidIndianMobile(adminPhone)) {
//      return res.status(400).json({ ok: false, error: 'Invalid phone number' });
//    }
//
//    const identifierLine = hasGst
//      ? `GST: ${gstNumber || '-'}`
//      : `${licenseType === 'food' ? 'Food Lic' : 'Drug Lic'}: ${licenseNumber || '-'}`;
//
//    const message =
//      `New registration: ${businessName} (${name}), Ph: ${phone}, ` +
//      `${identifierLine}, Loan: ${formatIndianRupees(loanLimit)}`;
//
//    // Fast2SMS "q" (Quick SMS) route: free tier, no DLT template required.
//    // Caveat: carriers may block this route for numbers with DND active.
//    // For guaranteed delivery to DND numbers, switch to Fast2SMS's paid
//    // DLT-registered transactional route (needs a business PAN/GST and a
//    // pre-approved message template) and swap the params below.
//    const response = await axios.get('https://www.fast2sms.com/dev/bulkV2', {
//      params: {
//        authorization: FAST2SMS_API_KEY,
//        route: 'q',
//        message,
//        language: 'english',
//        flash: 0,
//        numbers: adminPhone,
//      },
//      timeout: 10000,
//    });
//
//    if (response.data && response.data.return === true) {
//      return res.json({ ok: true });
//    }
//    console.error('[notify-admin] Fast2SMS did not confirm delivery:', response.data);
//    return res.status(502).json({ ok: false, error: response.data });
//  } catch (err) {
//    console.error('[notify-admin] error:', err.message);
//    return res.status(500).json({ ok: false, error: 'Internal error' });
//  }
//});
//
//app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
