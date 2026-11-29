import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import path from 'path';
import multer from 'multer';
import Stripe from 'stripe';
import { Resend } from 'resend';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

const ALLOWED_FOLDERS = new Set([
  'mastrotickets/events',
  'mastrotickets/tickets',
  'mastrotickets/concerts',
  'mastrotickets/packages',
]);

function getCloudinaryCredentials(): {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
} | null {
  let cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  let apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  let apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();

  // Support standard CLOUDINARY_URL=cloudinary://api_key:api_secret@cloud_name
  const rawUrl = (process.env.CLOUDINARY_URL || '').trim();
  if ((!cloudName || !apiKey || !apiSecret) && rawUrl.startsWith('cloudinary://')) {
    try {
      const parsed = new URL(rawUrl);
      apiKey = apiKey || decodeURIComponent(parsed.username);
      apiSecret = apiSecret || decodeURIComponent(parsed.password);
      cloudName = cloudName || parsed.hostname;
    } catch {
      // Ignore malformed CLOUDINARY_URL
    }
  }

  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }

  return { cloudName, apiKey, apiSecret };
}

function signCloudinaryParams(
  params: Record<string, string | number>,
  apiSecret: string
): string {
  const sorted = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return crypto
    .createHash('sha1')
    .update(`${sorted}${apiSecret}`)
    .digest('hex');
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB max
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error('Only JPG, PNG, WebP, and AVIF images are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const DEFAULT_ADMIN_EMAIL = 'adminWebapp@mastrotickets.co';
const AUTHORIZED_ADMIN_EMAILS = new Set([
  DEFAULT_ADMIN_EMAIL.toLowerCase(),
  'adilthengilan123@gmail.com',
]);

interface ClaimedAdminCredential {
  email: string;
  salt: Buffer;
  hash: Buffer;
}

interface AdminSession {
  email: string;
  createdAt: number;
  expiresAt: number;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 10;

let claimedAdminCredential: ClaimedAdminCredential | null = null;
const adminSessions = new Map<string, AdminSession>();
const loginAttemptsByIp = new Map<string, { count: number; resetAt: number }>();

function getConfiguredAdminEmail(): string {
  const envEmail = (process.env.ADMIN_EMAIL || '').trim();
  return envEmail || DEFAULT_ADMIN_EMAIL;
}

function getConfiguredAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function verifyPasswordWithScrypt(plain: string, salt: Buffer, expectedHash: Buffer): boolean {
  const derived = crypto.scryptSync(plain, salt, 64);
  if (derived.length !== expectedHash.length) return false;
  return crypto.timingSafeEqual(derived, expectedHash);
}

function verifyConfiguredEnvPassword(plain: string, envPassword: string): boolean {
  const salt = crypto.createHash('sha256').update('mastrotickets-admin-salt-v1').digest().subarray(0, 16);
  const expectedHash = crypto.scryptSync(envPassword, salt, 64);
  return verifyPasswordWithScrypt(plain, salt, expectedHash);
}

function verifyEmailMatch(inputEmail: string, expectedEmail: string): boolean {
  const a = Buffer.from(inputEmail.trim().toLowerCase(), 'utf8');
  const b = Buffer.from(expectedEmail.trim().toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function createAdminSession(email: string): string {
  const now = Date.now();
  for (const [key, session] of adminSessions.entries()) {
    if (session.expiresAt <= now) {
      adminSessions.delete(key);
    }
  }
  const token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, {
    email,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  return token;
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

function getValidAdminSession(req: express.Request): AdminSession | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  const session = adminSessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    adminSessions.delete(token);
    return null;
  }
  return session;
}

function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = loginAttemptsByIp.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttemptsByIp.set(ip, { count: 0, resetAt: now + LOGIN_WINDOW_MS });
    return { allowed: true };
  }
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true };
}

function recordFailedLoginAttempt(ip: string): void {
  const now = Date.now();
  const entry = loginAttemptsByIp.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttemptsByIp.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginAttempts(ip: string): void {
  loginAttemptsByIp.delete(ip);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Check server-side admin authentication & configuration status
  app.get('/api/admin/auth/status', (req, res) => {
    const envPassword = getConfiguredAdminPassword();
    const configuredEmail = getConfiguredAdminEmail();
    const session = getValidAdminSession(req);
    const isClaimed = Boolean(claimedAdminCredential);
    const isEnvConfigured = Boolean(envPassword);

    res.json({
      configured: isEnvConfigured || isClaimed,
      requiresClaim: !isEnvConfigured && !isClaimed,
      defaultEmail: configuredEmail,
      authenticated: Boolean(session),
      adminEmail: session?.email || null,
    });
  });

  // First-run atomic admin credential setup/claim when ADMIN_PASSWORD is not yet set in environment secrets
  app.post('/api/admin/auth/claim', (req, res) => {
    const envPassword = getConfiguredAdminPassword();
    if (envPassword || claimedAdminCredential) {
      res.status(409).json({
        success: false,
        message: 'Admin credentials have already been configured on the server. Please sign in with your password.',
      });
      return;
    }

    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
    const configuredEmail = getConfiguredAdminEmail();

    if (!rawEmail || !rawEmail.includes('@')) {
      res.status(400).json({
        success: false,
        message: 'Please provide a valid admin email address.',
      });
      return;
    }

    if (
      !verifyEmailMatch(rawEmail, configuredEmail) &&
      !AUTHORIZED_ADMIN_EMAILS.has(rawEmail.toLowerCase())
    ) {
      res.status(403).json({
        success: false,
        message: `Admin setup is restricted to the authorized admin account (${configuredEmail}).`,
      });
      return;
    }

    if (!rawPassword || rawPassword.length < 8) {
      res.status(400).json({
        success: false,
        message: 'Admin password must be at least 8 characters long.',
      });
      return;
    }

    const salt = crypto.randomBytes(16);
    const hash = crypto.scryptSync(rawPassword, salt, 64);
    claimedAdminCredential = {
      email: rawEmail,
      salt,
      hash,
    };

    const token = createAdminSession(rawEmail);
    res.json({
      success: true,
      token,
      adminEmail: rawEmail,
      message: 'Admin credentials claimed and verified on the server.',
    });
  });

  // Server-side admin login endpoint (verifies scrypt hash; never exposes credentials to the client)
  app.post('/api/admin/auth/login', (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const rateCheck = checkLoginRateLimit(ip);
    if (!rateCheck.allowed) {
      res.status(429).json({
        success: false,
        message: `Too many failed sign-in attempts. Please wait ${rateCheck.retryAfterSec} seconds and try again.`,
      });
      return;
    }

    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!rawEmail || !rawPassword) {
      res.status(400).json({
        success: false,
        message: 'Both admin email and password are required.',
      });
      return;
    }

    const envPassword = getConfiguredAdminPassword();
    const configuredEmail = getConfiguredAdminEmail();

    if (!envPassword && !claimedAdminCredential) {
      res.status(428).json({
        success: false,
        requiresClaim: true,
        message:
          'Admin password is not configured in server secrets yet. Use the First-Run Admin Setup below to activate your password, or set ADMIN_EMAIL and ADMIN_PASSWORD in Settings → Secrets.',
      });
      return;
    }

    let isValid = false;
    let verifiedEmail = configuredEmail;

    if (envPassword) {
      const emailOk = verifyEmailMatch(rawEmail, configuredEmail);
      const passOk = verifyConfiguredEnvPassword(rawPassword, envPassword);
      isValid = emailOk && passOk;
      verifiedEmail = configuredEmail;
    } else if (claimedAdminCredential) {
      const emailOk = verifyEmailMatch(rawEmail, claimedAdminCredential.email);
      const passOk = verifyPasswordWithScrypt(
        rawPassword,
        claimedAdminCredential.salt,
        claimedAdminCredential.hash
      );
      isValid = emailOk && passOk;
      verifiedEmail = claimedAdminCredential.email;
    }

    if (!isValid) {
      recordFailedLoginAttempt(ip);
      res.status(401).json({
        success: false,
        message: 'Invalid administrator email or password.',
      });
      return;
    }

    clearLoginAttempts(ip);
    const token = createAdminSession(verifiedEmail);
    res.json({
      success: true,
      token,
      adminEmail: verifiedEmail,
      message: 'Authenticated with server-verified admin session.',
    });
  });

  let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

  async function verifyFirebaseIdToken(idToken: string): Promise<{ uid: string; email: string; emailVerified: boolean } | null> {
    try {
      const parts = idToken.split('.');
      if (parts.length !== 3) return null;
      const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
        alg?: string;
        kid?: string;
      };
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
        aud?: string;
        iss?: string;
        sub?: string;
        email?: string;
        email_verified?: boolean;
        exp?: number;
      };

      if (header.alg !== 'RS256' || !header.kid) return null;
      const projectId = (process.env.VITE_FIREBASE_PROJECT_ID || 'mastro-tickets').trim();
      const nowSec = Math.floor(Date.now() / 1000);
      if (
        payload.aud !== projectId ||
        payload.iss !== `https://securetoken.google.com/${projectId}` ||
        !payload.sub ||
        !payload.exp ||
        payload.exp <= nowSec
      ) {
        return null;
      }

      if (!cachedGoogleCerts || cachedGoogleCerts.expiresAt <= Date.now()) {
        const certRes = await fetch(
          'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
        );
        if (!certRes.ok) return null;
        const certs = (await certRes.json()) as Record<string, string>;
        cachedGoogleCerts = {
          certs,
          expiresAt: Date.now() + 60 * 60 * 1000,
        };
      }

      const cert = cachedGoogleCerts.certs[header.kid];
      if (!cert) return null;

      const verifier = crypto.createVerify('RSA-SHA256');
      verifier.update(`${parts[0]}.${parts[1]}`);
      verifier.end();
      const signatureValid = verifier.verify(cert, Buffer.from(parts[2], 'base64url'));
      if (!signatureValid) return null;

      return {
        uid: payload.sub,
        email: (payload.email || '').trim().toLowerCase(),
        emailVerified: Boolean(payload.email_verified),
      };
    } catch {
      return null;
    }
  }

  // Exchange a cryptographically verified Firebase Admin ID token for a server-side admin Bearer token
  app.post('/api/admin/auth/firebase-session', async (req, res) => {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (!idToken) {
      res.status(401).json({
        success: false,
        message: 'A valid Firebase ID token is required.',
      });
      return;
    }

    const verified = await verifyFirebaseIdToken(idToken);
    const configuredEmail = getConfiguredAdminEmail().toLowerCase();
    if (
      !verified ||
      !verified.email ||
      (!AUTHORIZED_ADMIN_EMAILS.has(verified.email) && verified.email !== configuredEmail)
    ) {
      res.status(403).json({
        success: false,
        message: 'This Firebase account is not authorized for admin operations.',
      });
      return;
    }

    const token = createAdminSession(verified.email);
    res.json({
      success: true,
      token,
      adminEmail: verified.email,
    });
  });

  // Revoke server-side admin session token
  app.post('/api/admin/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      adminSessions.delete(token);
    }
    res.json({ success: true });
  });

  // Cloudinary configuration readiness check (never exposes secrets)
  app.get('/api/uploads/cloudinary/status', (_req, res) => {
    const creds = getCloudinaryCredentials();
    res.json({ configured: Boolean(creds) });
  });

  // Server-side signed Cloudinary image upload endpoint (requires valid Admin Bearer session)
  app.post('/api/uploads/cloudinary', (req, res) => {
    const adminSession = getValidAdminSession(req);
    if (!adminSession) {
      res.status(401).json({
        success: false,
        message: 'Admin authentication required to upload catalog images.',
      });
      return;
    }

    upload.single('file')(req, res, async (multerErr) => {
      if (multerErr) {
        res.status(400).json({
          success: false,
          message: multerErr instanceof Error ? multerErr.message : 'Invalid file upload.',
        });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ success: false, message: 'No image file provided.' });
        return;
      }

      const creds = getCloudinaryCredentials();
      if (!creds) {
        res.status(503).json({
          success: false,
          message:
            'Cloudinary credentials are not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in environment secrets.',
        });
        return;
      }

      const requestedFolder = typeof req.body?.folder === 'string' ? req.body.folder.trim() : '';
      const folder = ALLOWED_FOLDERS.has(requestedFolder)
        ? requestedFolder
        : 'mastrotickets/tickets';

      try {
        const timestamp = Math.floor(Date.now() / 1000);
        const signature = signCloudinaryParams({ folder, timestamp }, creds.apiSecret);

        const base64DataUri = `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
        const form = new FormData();
        form.append('file', base64DataUri);
        form.append('api_key', creds.apiKey);
        form.append('timestamp', String(timestamp));
        form.append('folder', folder);
        form.append('signature', signature);

        const uploadUrl = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
          creds.cloudName
        )}/image/upload`;

        const cloudResponse = await fetch(uploadUrl, {
          method: 'POST',
          body: form,
        });

        const cloudData = (await cloudResponse.json()) as {
          secure_url?: string;
          public_id?: string;
          width?: number;
          height?: number;
          format?: string;
          error?: { message?: string };
        };

        if (!cloudResponse.ok || !cloudData.secure_url) {
          res.status(502).json({
            success: false,
            message: cloudData?.error?.message || 'Cloudinary rejected the image upload.',
          });
          return;
        }

        res.json({
          success: true,
          url: cloudData.secure_url,
          publicId: cloudData.public_id || '',
          width: cloudData.width,
          height: cloudData.height,
          format: cloudData.format,
        });
      } catch (err) {
        console.error('Cloudinary upload proxy error:', err);
        res.status(500).json({
          success: false,
          message: 'Failed to upload image to Cloudinary.',
        });
      }
    });
  });

  function getStripeClient(): Stripe | null {
    const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
    if (!secretKey) return null;
    return new Stripe(secretKey, { apiVersion: '2025-02-28.acacia' as any });
  }

  app.get('/api/stripe/status', (_req, res) => {
    const stripe = getStripeClient();
    res.json({ configured: Boolean(stripe) });
  });

  app.post('/api/stripe/create-payment-intent', express.json(), async (req, res) => {
    try {
      const { amount, currency = 'usd', metadata } = req.body;
      const stripe = getStripeClient();
      if (!stripe) {
        res.status(400).json({
          success: false,
          message: 'Stripe is not configured on the server. Please set STRIPE_SECRET_KEY in server secrets.',
        });
        return;
      }

      if (!amount || typeof amount !== 'number' || amount <= 0) {
        res.status(400).json({ success: false, message: 'Invalid payment amount.' });
        return;
      }

      const paymentIntent = await stripe.paymentIntents.create({
        amount: Math.round(amount),
        currency: currency.toLowerCase(),
        metadata: metadata || {},
        automatic_payment_methods: { enabled: true },
      });

      res.json({
        success: true,
        clientSecret: paymentIntent.client_secret,
        paymentIntentId: paymentIntent.id,
      });
    } catch (err: any) {
      console.error('Stripe payment intent creation error:', err);
      res.status(500).json({ success: false, message: err.message || 'Failed to create Stripe payment intent.' });
    }
  });

  function getResendClient(): Resend | null {
    const apiKey = (process.env.RESEND_API_KEY || '').trim();
    if (!apiKey) return null;
    return new Resend(apiKey);
  }

  app.get('/api/resend/status', (_req, res) => {
    const resend = getResendClient();
    res.json({ configured: Boolean(resend) });
  });

  app.post('/api/resend/send-email', express.json(), async (req, res) => {
    try {
      const { to, subject, html, from = 'MastroTickets <orders@mastrotickets.co>' } = req.body;
      const resend = getResendClient();
      if (!resend) {
        res.status(400).json({
          success: false,
          message: 'Resend is not configured on the server. Please set RESEND_API_KEY in server secrets.',
        });
        return;
      }

      if (!to || !subject || !html) {
        res.status(400).json({ success: false, message: 'Missing required email fields (to, subject, html).' });
        return;
      }

      const data = await resend.emails.send({
        from,
        to: Array.isArray(to) ? to : [to],
        subject,
        html,
      });

      res.json({
        success: true,
        data,
      });
    } catch (err: any) {
      console.error('Resend email dispatch error:', err);
      res.status(500).json({ success: false, message: err.message || 'Failed to send email via Resend.' });
    }
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MastroTickets server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MastroTickets server:', err);
  process.exit(1);
});
