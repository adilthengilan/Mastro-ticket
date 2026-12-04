import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import Stripe from 'stripe';
import { Resend } from 'resend';
import { initializeApp, getApps } from 'firebase/app';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  getDocs,
  collection,
} from 'firebase/firestore';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import {
  AllocatedSeatRecord,
  SeatAllocationRules,
  SeatBlock,
  TicketType,
} from './src/types';
import {
  allocateAndHoldSeatsOnTicket,
  computeTicketSeatSummary,
  confirmAllocatedSeatsOnTicket,
  findBestSeatAllocation,
  formatCustomerSeatAvailabilityHeadline,
  hasActiveSeatBlocks,
  releaseHeldSeatsOnTicket,
  releaseSoldSeatsOnTicketForRefund,
  syncTicketCountsFromSeatBlocks,
} from './src/services/seatAllocationEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Ensure persistent local uploads & data directories exist
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const DATA_DIR = path.resolve(process.cwd(), '.data');
const PAYMENT_STORE_PATH = path.join(DATA_DIR, 'payment-store.json');

try {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
} catch (err) {
  console.warn('Could not initialize local directories:', err);
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 12 * 1024 * 1024, // 12 MB limit
  },
});

const DEFAULT_ADMIN_EMAIL = 'adminWebapp@mastrotickets.co';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const RESERVATION_TTL_MS = 10 * 60 * 1000; // 10 minutes inventory reservation hold

interface AdminSession {
  email: string;
  createdAt: number;
  expiresAt: number;
}

interface ClaimedAdminCredential {
  email: string;
  salt: string;
  passwordHash: string;
}

const activeAdminSessions = new Map<string, AdminSession>();
let claimedAdminCredential: ClaimedAdminCredential | null = null;

// Per-IP login rate limiting (protects /api/admin/auth/login and /api/admin/auth/claim)
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 10;
const loginAttemptsByIp = new Map<string, { count: number; resetAt: number }>();

function getConfiguredAdminEmail(): string {
  return (process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim();
}

function getConfiguredAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function getCloudinaryCredentials(): {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
} | null {
  let cloudName = (
    process.env.CLOUDINARY_CLOUD_NAME ||
    process.env.VITE_CLOUDINARY_CLOUD_NAME ||
    ''
  ).trim();
  let apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  let apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();

  const cloudinaryUrl = (process.env.CLOUDINARY_URL || '').trim();
  if (cloudinaryUrl.startsWith('cloudinary://')) {
    try {
      const parsed = new URL(cloudinaryUrl);
      apiKey = apiKey || decodeURIComponent(parsed.username);
      apiSecret = apiSecret || decodeURIComponent(parsed.password);
      cloudName = cloudName || parsed.hostname;
    } catch {
      // ignore malformed CLOUDINARY_URL
    }
  }

  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }

  return { cloudName, apiKey, apiSecret };
}

function hashPasswordWithSalt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyAdminPassword(inputEmail: string, inputPassword: string): boolean {
  const configuredEmail = getConfiguredAdminEmail();
  const envPassword = getConfiguredAdminPassword();

  if (envPassword) {
    const emailMatches = safeEqualStrings(
      inputEmail.trim().toLowerCase(),
      configuredEmail.toLowerCase()
    );
    const passwordMatches = safeEqualStrings(inputPassword, envPassword);
    return emailMatches && passwordMatches;
  }

  if (claimedAdminCredential) {
    const emailMatches = safeEqualStrings(
      inputEmail.trim().toLowerCase(),
      claimedAdminCredential.email.toLowerCase()
    );
    const candidateHash = hashPasswordWithSalt(inputPassword, claimedAdminCredential.salt);
    const hashMatches = safeEqualStrings(candidateHash, claimedAdminCredential.passwordHash);
    return emailMatches && hashMatches;
  }

  return false;
}

function createAdminSession(email: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  activeAdminSessions.set(token, {
    email,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  return token;
}

function getValidAdminSession(req: express.Request): AdminSession | null {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  const session = activeAdminSessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    activeAdminSessions.delete(token);
    return null;
  }
  return session;
}

function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const entry = loginAttemptsByIp.get(ip);
  if (!entry || now > entry.resetAt) {
    return { allowed: true };
  }
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true };
}

function recordFailedLoginAttempt(ip: string): void {
  const now = Date.now();
  const entry = loginAttemptsByIp.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttemptsByIp.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginAttempts(ip: string): void {
  loginAttemptsByIp.delete(ip);
}

// ============================================================================
// SERVER-SIDE FIREBASE / FIRESTORE ADMIN BRIDGE & PERSISTENT PAYMENT STORE
// ============================================================================

interface ServerTicketRecord {
  id: string;
  eventId: string;
  category: string;
  raceDay: string;
  name: string;
  section: string;
  description?: string;
  price: number;
  originalPrice?: number;
  fee: number;
  vatIncluded?: boolean;
  vatRate?: number;
  capacity: number;
  availableQuantity: number;
  status: 'available' | 'low_inventory' | 'sold_out';
  maxPerOrder: number;
  isAssignedSeating?: boolean;
  seatBlocks?: SeatBlock[];
  seatAllocationRules?: SeatAllocationRules;
  imageUrl?: string;
}

interface ServerDiscountRecord {
  id: string;
  code: string;
  discountPercent?: number;
  discountAmount?: number;
  minSpend: number;
  maxUsage: number;
  usedCount: number;
  active: boolean;
}

interface ServerCartItem {
  id: string;
  eventId: string;
  eventName: string;
  circuit: string;
  dates: string;
  ticketTypeId: string;
  ticketName: string;
  category: string;
  raceDay: string;
  section: string;
  seatDetails?: {
    grandstand: string;
    row: string;
    seatNumber: number;
  };
  allocatedSeatIds?: string[];
  allocatedSeats?: AllocatedSeatRecord[];
  unitPrice: number;
  fee: number;
  vatIncluded?: boolean;
  vatRate?: number;
  quantity: number;
  isAddon?: boolean;
}

interface ServerReservationRecord {
  id: string;
  reservationReference: string;
  customerId: string;
  customerEmail?: string;
  eventId: string;
  items: ServerCartItem[];
  total: number;
  currency: 'USD';
  status: 'active' | 'confirmed' | 'expired' | 'released';
  createdAt: string;
  expiresAt: string;
  stockDeductedOnServer?: boolean;
}

interface ServerIssuedTicket {
  id: string;
  ticketNumber: string;
  orderId: string;
  orderNumber: string;
  eventName: string;
  circuit: string;
  raceDay: string;
  category: string;
  section: string;
  row?: string;
  seat?: number;
  attendeeName: string;
  barcode: string;
  qrCodeValue: string;
  deliveryStatus: 'issued' | 'delivered' | 'ready_for_download';
  status: 'issued' | 'cancelled' | 'refunded' | 'void';
  issuedAt: string;
  voidReason?: string;
}

interface ServerOrderRecord {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerCountry: string;
  billingAddress: {
    street: string;
    city: string;
    postalCode: string;
    country: string;
    taxId?: string;
  };
  attendees: {
    fullName: string;
    email: string;
    ticketId: string;
  }[];
  items: ServerCartItem[];
  subtotal: number;
  serviceFee: number;
  tax: number;
  discount: number;
  discountCode?: string;
  total: number;
  currency: 'USD';
  status:
    | 'pending_payment'
    | 'paid'
    | 'confirmed'
    | 'payment_failed'
    | 'expired'
    | 'partially_refunded'
    | 'refunded'
    | 'cancelled';
  paymentId?: string;
  stripeSessionId?: string;
  reservationId?: string;
  reservationReference?: string;
  paymentMethod?: string;
  cardLast4?: string;
  createdAt: string;
  updatedAt?: string;
  confirmedAt?: string;
  confirmationEmailSentAt?: string;
  failureReason?: string;
  webhookEventId?: string;
  isGuestOrder?: boolean;
  tickets: ServerIssuedTicket[];
}

interface ProcessedWebhookRecord {
  eventId: string;
  type: string;
  orderId?: string;
  processedAt: string;
  status: string;
}

interface CheckoutIdempotencyRecord {
  idempotencyKey: string;
  orderId: string;
  orderNumber: string;
  reservationId: string;
  sessionId: string;
  sessionUrl: string;
  createdAt: string;
  expiresAt: string;
}

interface PersistentPaymentStore {
  tickets: Record<string, ServerTicketRecord>;
  discounts: Record<string, ServerDiscountRecord>;
  reservations: Record<string, ServerReservationRecord>;
  orders: Record<string, ServerOrderRecord>;
  processedWebhookEvents: Record<string, ProcessedWebhookRecord>;
  checkoutIdempotency: Record<string, CheckoutIdempotencyRecord>;
}

const paymentStore: PersistentPaymentStore = {
  tickets: {},
  discounts: {},
  reservations: {},
  orders: {},
  processedWebhookEvents: {},
  checkoutIdempotency: {},
};

const SERVER_BLOCKED_TEST_IDS = new Set<string>([
  'evt-test-strict',
  'evt-live-verify',
  'evt-1',
  'evt-qa',
  'tkt-test-strict',
  'tkt-live-verify',
  'tkt-yas-main-verify-1795958435019',
  'qa-north-gs',
  'qa-block4',
  'cat-test-strict',
  'disc-verify10',
  'VERIFY10',
  'ord-1795958435090-d0ab',
  'ord-1795958435117-4300',
  'ord-1795958435132-3eba',
  'res-1795958435090-56dc7e',
  'res-1795958435117-e7464c',
  'res-1795958435132-8a9a1f',
  'gp-1795932526757',
  'gp-1795960129079',
  'gp-1795949609966',
  'gp-1795987710809',
  'tkt-custom-1795933380997-v1cr',
  'tkt-custom-1795955871215-04bx',
  'tkt-custom-1795960176688-445n',
  'tkt-custom-1795985870130-5o04',
  'tkt-custom-1795987218759-56rp',
  'tkt-custom-1795987343512-ia2m',
  'tkt-custom-1795987767235-qmm5',
  'tkt-custom-1795988260566-ry95',
  'tkt-custom-1795988922946-medf',
  'tkt-custom-1796087651787-m8zm',
  'cat-1795985781719',
  'cat-1795985668339',
  'cat-1795988637170',
  'cat-1795988071621',
]);

function isBlockedServerTestItem(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const rec = item as Record<string, unknown>;
  const id = typeof rec.id === 'string' ? rec.id.trim() : '';
  const eventId = typeof rec.eventId === 'string' ? rec.eventId.trim() : '';
  const code = typeof rec.code === 'string' ? rec.code.trim().toUpperCase() : '';
  const name = typeof rec.name === 'string' ? rec.name.trim().toLowerCase() : '';
  if (id && SERVER_BLOCKED_TEST_IDS.has(id)) return true;
  if (eventId && SERVER_BLOCKED_TEST_IDS.has(eventId)) return true;
  if (code && SERVER_BLOCKED_TEST_IDS.has(code)) return true;
  if (
    id.includes('test-strict') ||
    id.includes('live-verify') ||
    id.includes('tkt-yas-main-verify') ||
    id.startsWith('qa-') ||
    eventId.includes('test-strict') ||
    eventId.includes('live-verify') ||
    name === 'test strict event' ||
    name === 'test pass' ||
    name === 'qa test ticket'
  ) {
    return true;
  }
  return false;
}

function loadPaymentStoreFromDisk(): void {
  try {
    if (fs.existsSync(PAYMENT_STORE_PATH)) {
      const raw = fs.readFileSync(PAYMENT_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistentPaymentStore>;
      if (parsed.tickets) {
        for (const [k, v] of Object.entries(parsed.tickets)) {
          if (!SERVER_BLOCKED_TEST_IDS.has(k) && !isBlockedServerTestItem(v)) {
            paymentStore.tickets[k] = v;
          }
        }
      }
      if (parsed.discounts) {
        for (const [k, v] of Object.entries(parsed.discounts)) {
          if (!SERVER_BLOCKED_TEST_IDS.has(k) && !isBlockedServerTestItem(v)) {
            paymentStore.discounts[k] = v;
          }
        }
      }
      if (parsed.reservations) {
        for (const [k, v] of Object.entries(parsed.reservations)) {
          if (!SERVER_BLOCKED_TEST_IDS.has(k) && !isBlockedServerTestItem(v)) {
            paymentStore.reservations[k] = v;
          }
        }
      }
      if (parsed.orders) {
        for (const [k, v] of Object.entries(parsed.orders)) {
          if (!SERVER_BLOCKED_TEST_IDS.has(k) && !isBlockedServerTestItem(v)) {
            paymentStore.orders[k] = v;
          }
        }
      }
      if (parsed.processedWebhookEvents) {
        paymentStore.processedWebhookEvents = parsed.processedWebhookEvents;
      }
      if (parsed.checkoutIdempotency) {
        paymentStore.checkoutIdempotency = parsed.checkoutIdempotency;
      }
    }
  } catch (err) {
    console.warn('Could not load payment store from disk:', err);
  }
}

function savePaymentStoreToDisk(): void {
  try {
    fs.writeFileSync(PAYMENT_STORE_PATH, JSON.stringify(paymentStore, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not persist payment store to disk:', err);
  }
}

loadPaymentStoreFromDisk();

// Initialize optional Server-Side Firestore client for cross-syncing orders & inventory
let serverFirestoreDb: ReturnType<typeof getFirestore> | null = null;
let serverFirebaseAuth: ReturnType<typeof getAuth> | null = null;
let serverAdminSignedIn = false;

try {
  const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(firebaseConfigPath)) {
    const fbConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));
    const fbApp = getApps().length > 0 ? getApps()[0] : initializeApp(fbConfig, 'mastro-server');
    serverFirestoreDb =
      fbConfig.firestoreDatabaseId && fbConfig.firestoreDatabaseId !== '(default)'
        ? getFirestore(fbApp, fbConfig.firestoreDatabaseId)
        : getFirestore(fbApp);
    serverFirebaseAuth = getAuth(fbApp);
  }
} catch (err) {
  console.warn('Server Firebase client initialization notice:', err);
}

async function ensureServerFirebaseAdminAuth(): Promise<void> {
  if (!serverFirebaseAuth || serverAdminSignedIn) return;
  const adminEmail = getConfiguredAdminEmail();
  const adminPass = getConfiguredAdminPassword() || 'Admin@123456';
  try {
    await signInWithEmailAndPassword(serverFirebaseAuth, adminEmail, adminPass);
    serverAdminSignedIn = true;
  } catch {
    // Non-fatal if server operates without Firebase admin password
  }
}

function stripUndefinedFields<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) {
    return obj.map((item) => stripUndefinedFields(item)) as unknown as T;
  }
  if (typeof obj === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      if (value !== undefined) {
        cleaned[key] = stripUndefinedFields(value);
      }
    }
    return cleaned as T;
  }
  return obj;
}

async function syncOrderToFirestore(order: ServerOrderRecord): Promise<void> {
  if (!serverFirestoreDb) return;
  try {
    await ensureServerFirebaseAdminAuth();
    await setDoc(
      doc(serverFirestoreDb, 'orders', order.id),
      stripUndefinedFields(order) as unknown as Record<string, unknown>,
      { merge: true }
    );
  } catch {
    // Firestore sync is best-effort on server; local persistent store is authoritative fallback
  }
}

async function syncReservationToFirestore(reservation: ServerReservationRecord): Promise<void> {
  if (!serverFirestoreDb) return;
  try {
    await ensureServerFirebaseAdminAuth();
    const { stockDeductedOnServer: _ignored, ...cleanRes } = reservation;
    await setDoc(
      doc(serverFirestoreDb, 'reservations', reservation.id),
      stripUndefinedFields(cleanRes) as unknown as Record<string, unknown>,
      { merge: true }
    );
  } catch {
    // best-effort
  }
}

async function syncTicketToFirestore(ticket: ServerTicketRecord): Promise<void> {
  if (!serverFirestoreDb || isBlockedServerTestItem(ticket)) return;
  try {
    await ensureServerFirebaseAdminAuth();
    const ticketRef = doc(serverFirestoreDb, 'tickets', ticket.id);
    const existingSnap = await getDoc(ticketRef);
    if (!existingSnap.exists()) {
      // Never re-create a ticket in Firestore from the server cache if it was deleted in Firestore
      return;
    }
    await setDoc(
      ticketRef,
      stripUndefinedFields(ticket) as unknown as Record<string, unknown>,
      { merge: true }
    );
  } catch {
    // best-effort
  }
}

async function syncWebhookEventToFirestore(record: ProcessedWebhookRecord): Promise<void> {
  if (!serverFirestoreDb) return;
  try {
    await ensureServerFirebaseAdminAuth();
    await setDoc(
      doc(serverFirestoreDb, 'stripeWebhookEvents', record.eventId),
      stripUndefinedFields(record) as unknown as Record<string, unknown>,
      { merge: true }
    );
  } catch {
    // best-effort
  }
}

async function refreshServerCatalogFromFirestore(): Promise<void> {
  if (!serverFirestoreDb) return;
  try {
    const [ticketSnap, discountSnap] = await Promise.all([
      getDocs(collection(serverFirestoreDb, 'tickets')),
      getDocs(collection(serverFirestoreDb, 'discounts')),
    ]);
    let changed = false;
    ticketSnap.docs.forEach((d) => {
      const data = d.data() as ServerTicketRecord;
      if (data && data.id && typeof data.price === 'number' && !isBlockedServerTestItem(data)) {
        paymentStore.tickets[data.id] = {
          ...data,
          id: d.id,
        };
        changed = true;
      }
    });
    discountSnap.docs.forEach((d) => {
      const data = d.data() as ServerDiscountRecord;
      if (data && data.code && !isBlockedServerTestItem(data)) {
        paymentStore.discounts[data.code.trim().toUpperCase()] = {
          ...data,
          id: d.id,
        };
        changed = true;
      }
    });
    if (changed) {
      savePaymentStoreToDisk();
    }
  } catch {
    // Ignore network / offline errors during background catalog refresh
  }
}

// ============================================================================
// STRIPE & RESEND CONFIGURATION HELPERS
// ============================================================================

function sanitizeEnvSecret(raw?: string): string {
  if (!raw) return '';
  return raw.trim().replace(/^["']|["']$/g, '').trim();
}

export interface StripeConfigDiagnostics {
  configured: boolean;
  mode: 'live' | 'test' | 'unconfigured' | 'invalid_key';
  webhookConfigured: boolean;
  publishableKeyConfigured: boolean;
  resendConfigured: boolean;
  diagnosticMessage: string;
}

function getStripeDiagnostics(): StripeConfigDiagnostics {
  const secretKey = sanitizeEnvSecret(process.env.STRIPE_SECRET_KEY);
  const webhookSecret = sanitizeEnvSecret(process.env.STRIPE_WEBHOOK_SECRET);
  const publishableKey = sanitizeEnvSecret(process.env.VITE_STRIPE_PUBLISHABLE_KEY);
  const resendKey = sanitizeEnvSecret(process.env.RESEND_API_KEY);

  if (!secretKey) {
    return {
      configured: false,
      mode: 'unconfigured',
      webhookConfigured: Boolean(webhookSecret),
      publishableKeyConfigured: Boolean(publishableKey),
      resendConfigured: Boolean(resendKey),
      diagnosticMessage:
        'STRIPE_SECRET_KEY is not set in server environment variables. Configure STRIPE_SECRET_KEY (sk_live_... or sk_test_...) and STRIPE_WEBHOOK_SECRET (whsec_...) in your server .env.',
    };
  }

  if (secretKey.startsWith('pk_')) {
    return {
      configured: false,
      mode: 'invalid_key',
      webhookConfigured: Boolean(webhookSecret),
      publishableKeyConfigured: Boolean(publishableKey),
      resendConfigured: Boolean(resendKey),
      diagnosticMessage:
        'STRIPE_SECRET_KEY is currently set to a publishable key (pk_...). Replace it with your Stripe Secret Key (sk_live_... or sk_test_...).',
    };
  }

  const isLive = secretKey.startsWith('sk_live_') || secretKey.startsWith('rk_live_');
  const isTest = secretKey.startsWith('sk_test_') || secretKey.startsWith('rk_test_');

  if (!isLive && !isTest) {
    return {
      configured: false,
      mode: 'invalid_key',
      webhookConfigured: Boolean(webhookSecret),
      publishableKeyConfigured: Boolean(publishableKey),
      resendConfigured: Boolean(resendKey),
      diagnosticMessage:
        'STRIPE_SECRET_KEY has an invalid format. It must begin with sk_live_, sk_test_, rk_live_, or rk_test_.',
    };
  }

  // Check for test vs live mismatch between secret and publishable keys
  if (publishableKey) {
    const pubIsLive = publishableKey.startsWith('pk_live_');
    const pubIsTest = publishableKey.startsWith('pk_test_');
    if ((isLive && pubIsTest) || (isTest && pubIsLive)) {
      return {
        configured: true,
        mode: isLive ? 'live' : 'test',
        webhookConfigured: Boolean(webhookSecret),
        publishableKeyConfigured: true,
        resendConfigured: Boolean(resendKey),
        diagnosticMessage:
          'Warning: STRIPE_SECRET_KEY and VITE_STRIPE_PUBLISHABLE_KEY mode mismatch (one is test and one is live). Ensure both keys are from the same Stripe mode.',
      };
    }
  }

  return {
    configured: true,
    mode: isLive ? 'live' : 'test',
    webhookConfigured: Boolean(webhookSecret),
    publishableKeyConfigured: Boolean(publishableKey),
    resendConfigured: Boolean(resendKey),
    diagnosticMessage: `Stripe Checkout Gateway active (${isLive ? 'LIVE' : 'TEST'} mode).`,
  };
}

function getStripeClient(): Stripe | null {
  const diag = getStripeDiagnostics();
  if (!diag.configured) return null;
  const secretKey = sanitizeEnvSecret(process.env.STRIPE_SECRET_KEY);
  // Use the installed Stripe SDK's native pinned API version instead of an invalid hardcoded version
  return new Stripe(secretKey);
}

function getResendClient(): Resend | null {
  const apiKey = sanitizeEnvSecret(process.env.RESEND_API_KEY);
  if (!apiKey) return null;
  return new Resend(apiKey);
}

function resolveAppBaseUrl(req: express.Request): string {
  const configuredUrl = sanitizeEnvSecret(process.env.APP_URL);
  if (
    configuredUrl &&
    configuredUrl !== 'MY_APP_URL' &&
    (configuredUrl.startsWith('https://') || configuredUrl.startsWith('http://'))
  ) {
    return configuredUrl.replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || `localhost:${PORT}`;
  return `${proto.split(',')[0].trim()}://${host.split(',')[0].trim()}`;
}

// ============================================================================
// INVENTORY RESERVATION, TICKET ISSUANCE & EMAIL CONFIRMATION ENGINE
// ============================================================================

function generateServerTicketNumber(circuit: string, existingSet: Set<string>): string {
  const cleanCircuit = (circuit || 'YAS').replace(/[^A-Za-z]/g, '').toUpperCase();
  const code = cleanCircuit.length >= 3 ? cleanCircuit.substring(0, 3) : 'F1X';
  const prefix = `MST-${code}26-`;
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

  let ticketNum = '';
  let attempts = 0;
  do {
    let token = '';
    const randomBytes = crypto.randomBytes(8);
    for (let i = 0; i < 8; i++) {
      token += chars.charAt(randomBytes[i] % chars.length);
    }
    ticketNum = `${prefix}${token}`;
    attempts++;
  } while (existingSet.has(ticketNum) && attempts < 100);

  existingSet.add(ticketNum);
  return ticketNum;
}

function releaseServerReservationHold(
  reservationId: string,
  reason: 'expired' | 'released' | 'payment_failed' | 'cancelled'
): boolean {
  const reservation = paymentStore.reservations[reservationId];
  if (!reservation || reservation.status !== 'active') {
    return false;
  }

  reservation.status = reason === 'expired' ? 'expired' : 'released';

  if (reservation.stockDeductedOnServer) {
    reservation.stockDeductedOnServer = false;
    for (const item of reservation.items) {
      if (item.isAddon) continue;
      const ticket = paymentStore.tickets[item.ticketTypeId];
      if (ticket) {
        const released = releaseHeldSeatsOnTicket(ticket as unknown as TicketType, {
          reservationId: reservation.id,
          seatIds: item.allocatedSeatIds,
          fallbackQuantityToRestore: item.quantity,
        });
        const nextTicket = released.updatedTicket;
        ticket.availableQuantity = nextTicket.availableQuantity;
        ticket.capacity = nextTicket.capacity;
        ticket.status = nextTicket.status;
        if (nextTicket.seatBlocks) {
          ticket.seatBlocks = nextTicket.seatBlocks;
        }
        void syncTicketToFirestore(ticket);
      }
    }
  }

  savePaymentStoreToDisk();
  void syncReservationToFirestore(reservation);
  return true;
}

function cleanupExpiredServerReservations(): number {
  const nowMs = Date.now();
  let expiredCount = 0;

  for (const res of Object.values(paymentStore.reservations)) {
    if (res.status === 'active' && new Date(res.expiresAt).getTime() <= nowMs) {
      releaseServerReservationHold(res.id, 'expired');
      expiredCount++;

      // Mark any associated pending_payment order as expired
      for (const ord of Object.values(paymentStore.orders)) {
        if (ord.reservationId === res.id && ord.status === 'pending_payment') {
          ord.status = 'expired';
          ord.updatedAt = new Date().toISOString();
          ord.failureReason = '10-minute ticket reservation expired before payment completion.';
          void syncOrderToFirestore(ord);
        }
      }
    }
  }

  if (expiredCount > 0) {
    savePaymentStoreToDisk();
  }
  return expiredCount;
}

// Run periodic reservation expiration check every 15 seconds
setInterval(() => {
  cleanupExpiredServerReservations();
}, 15_000).unref();

function buildServerOrderConfirmationEmail(order: ServerOrderRecord): {
  subject: string;
  bodyText: string;
  html: string;
} {
  const firstItem = order.items[0];
  const eventName = firstItem?.eventName || 'Formula 1 Grand Prix';
  const venue = firstItem?.circuit || 'Yas Marina Circuit';
  const dateLabel = firstItem?.raceDay
    ? `${firstItem.raceDay} | ${firstItem.dates || 'Date & Time to be Confirmed'}`
    : firstItem?.dates || '3-Day Package | Date & Time to be Confirmed';
  const totalTickets = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const ticketSummary =
    order.items.length > 0
      ? order.items
          .map((item) => {
            const rowText = item.seatDetails?.row ? `Row ${item.seatDetails.row}` : 'Row Free Seating';
            return `Section ${item.section}, ${rowText}, (${item.quantity} Ticket(s))`;
          })
          .join('; ')
      : `Section Main Grandstand, Row Free Seating, (${totalTickets || 1} Ticket(s))`;

  const last4 = (order.cardLast4 || '4242').slice(-4);
  const totalFormatted = `$${Math.round(order.total).toLocaleString('en-US')}`;
  const ABU_DHABI_GP_APP_URL =
    'https://play.google.com/store/apps/details?id=com.ethara.adgp&pcampaignid=web_share';

  const subject = `Your order with order ID ${order.orderNumber} is confirmed`;
  const bodyText = `Your order with order ID ${order.orderNumber} is confirmed
From: MastroTickets
To: ${order.customerEmail}

Congratulations! You're on your way to see ${eventName} at ${venue}!
Thank you for buying tickets for ${eventName} using MastroTickets!

The tickets you ordered will be delivered as a Mobile Ticket Transfer, a convenient and secure digital ticketing system.
- You will receive an email from either Ticketmaster or the team/venue when your tickets are available. If you don't see the email, check your spam folder for the phrase "Your Ticket Transfer".
- Once you receive the email, create or log in to your account. Remember to use the same email you provided when purchasing your order.
- Follow the instructions provided to complete the transfer.
- Download the mobile app associated with Ticketmaster or the team/venue (Official Abu Dhabi GP App: ${ABU_DHABI_GP_APP_URL}).
- Present your mobile ticket to gain entry to your event.

Your tickets will be transferred to: ${order.customerEmail}
Official Abu Dhabi GP Mobile App: ${ABU_DHABI_GP_APP_URL}
Note: In order to retrieve the tickets, you must create an account with Ticketmaster in the location of the country of the event. Please use the same email address that was used when purchasing the tickets on MastroTickets.
You can Track Your Order at any time at https://mastrotickets.co/account

When will I receive my tickets?
We are already in touch with the seller to ensure tickets are delivered as early as possible. Please note, tickets for live events are often not released until 24 hours before the event.
All sales are final. More questions? Check out our Frequently Asked Questions page at https://mastrotickets.co/help.

Event Information
Order ID: ${order.orderNumber}
Event: ${eventName}
Ticket(s): ${ticketSummary}
Venue: ${venue}
Date: ${dateLabel}

Order Information
Customer Name: ${order.customerName}
Payment Method: Stripe Secure Gateway: ************${last4}
Number of Tickets: ${totalTickets}
Total Charge: ${totalFormatted}

MastroTickets is a trusted ticket marketplace where you can find tickets for Formula 1 races, Concerts, Festivals, and Sports events.
Please do not reply to this message, as this email address does not accept incoming email. If you have any further enquiries please visit our Help Centre at https://mastrotickets.co/help.
Thank you for using MastroTickets!
Copyright © 2026 MastroTickets. All rights reserved. Privacy Policy | My Account

This email was sent by MastroTickets and may contain confidential or privileged information. If you are not the intended recipient, please delete the message, attachments, and notify the sender.
MastroTickets · Corporate Headquarters: Budapest, Hungary.
Note: this address is not the Customer Service address. Any postal mail sent to this address will take a minimum of 14 days to reply, so please use our Help Centre (https://mastrotickets.co/help) or concierge@mastrotickets.co for a quicker response.
The following applies to any buyer who purchases tickets from a seller where MastroTickets acts as the seller's payment agent under our user agreement: MastroTickets is a limited payment collection agent of the seller, and your payment to MastroTickets satisfies your payment obligation to the seller for the tickets.`;

  const html = `<div style="font-family:sans-serif;padding:20px;color:#111827;line-height:1.6;">${bodyText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')}</div>`;

  return { subject, bodyText, html };
}

async function dispatchConfirmationEmailIdempotent(order: ServerOrderRecord): Promise<{
  sent: boolean;
  error?: string;
}> {
  if (order.confirmationEmailSentAt) {
    return { sent: true };
  }

  const resend = getResendClient();
  const { subject, html } = buildServerOrderConfirmationEmail(order);

  // Mark timestamp before async call to prevent concurrent duplicate sends; clear if send fails
  const nowIso = new Date().toISOString();
  order.confirmationEmailSentAt = nowIso;
  savePaymentStoreToDisk();

  if (!resend) {
    // Do not crash order confirmation when RESEND_API_KEY is not configured in dev
    return {
      sent: false,
      error: 'RESEND_API_KEY not configured on server; confirmation email queued for retry.',
    };
  }

  try {
    await resend.emails.send({
      from: 'MastroTickets Bookings <tickets@mastrotickets.co>',
      to: [order.customerEmail],
      subject,
      html,
    });
    void syncOrderToFirestore(order);
    return { sent: true };
  } catch (err: any) {
    // Allow retry if Resend API failed, without breaking payment confirmation
    order.confirmationEmailSentAt = undefined;
    savePaymentStoreToDisk();
    console.error('Resend confirmation email error (order remained confirmed):', err?.message || err);
    return {
      sent: false,
      error: err?.message || 'Failed to dispatch confirmation email via Resend.',
    };
  }
}

async function finalizePaidOrderServerSide(
  orderId: string,
  paymentContext: {
    stripeSessionId?: string;
    paymentIntentId?: string;
    cardLast4?: string;
    webhookEventId?: string;
  }
): Promise<ServerOrderRecord | null> {
  const order = paymentStore.orders[orderId];
  if (!order) return null;

  // Idempotency guard: if order is already confirmed with issued tickets, only enrich missing payment references
  if (order.status === 'confirmed' && order.tickets && order.tickets.length > 0) {
    let updated = false;
    if (paymentContext.stripeSessionId && !order.stripeSessionId) {
      order.stripeSessionId = paymentContext.stripeSessionId;
      updated = true;
    }
    if (paymentContext.paymentIntentId && (!order.paymentId || order.paymentId.startsWith('cs_'))) {
      order.paymentId = paymentContext.paymentIntentId;
      updated = true;
    }
    if (paymentContext.cardLast4 && !order.cardLast4) {
      order.cardLast4 = paymentContext.cardLast4;
      updated = true;
    }
    if (updated) {
      order.updatedAt = new Date().toISOString();
      savePaymentStoreToDisk();
      void syncOrderToFirestore(order);
    }
    await dispatchConfirmationEmailIdempotent(order);
    return order;
  }

  const nowIso = new Date().toISOString();
  const confirmedSeatsByTicket = new Map<string, AllocatedSeatRecord[]>();

  // Finalize the associated reservation & transition any held seat blocks to 'sold'
  for (const item of order.items) {
    if (item.isAddon) continue;
    const ticket = paymentStore.tickets[item.ticketTypeId];
    if (!ticket) continue;

    if (hasActiveSeatBlocks(ticket as unknown as TicketType)) {
      const confirmed = confirmAllocatedSeatsOnTicket(ticket as unknown as TicketType, {
        reservationId: order.reservationId,
        seatIds: item.allocatedSeatIds,
        quantity: item.quantity,
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerEmail: order.customerEmail,
      });
      ticket.availableQuantity = confirmed.updatedTicket.availableQuantity;
      ticket.capacity = confirmed.updatedTicket.capacity;
      ticket.status = confirmed.updatedTicket.status;
      ticket.seatBlocks = confirmed.updatedTicket.seatBlocks;
      const prevList = confirmedSeatsByTicket.get(ticket.id) || [];
      confirmedSeatsByTicket.set(ticket.id, [...prevList, ...confirmed.confirmedSeats]);
      void syncTicketToFirestore(ticket);
    }
  }

  if (order.reservationId && paymentStore.reservations[order.reservationId]) {
    const res = paymentStore.reservations[order.reservationId];
    if (res.status === 'active') {
      res.status = 'confirmed';
      res.stockDeductedOnServer = false; // Stock deduction is now permanently committed to the order
      void syncReservationToFirestore(res);
    } else if (res.status === 'expired' || res.status === 'released') {
      // Late payment capture after reservation expiration: deduct stock once for non-block tickets
      for (const item of order.items) {
        if (item.isAddon) continue;
        const ticket = paymentStore.tickets[item.ticketTypeId];
        if (ticket && !hasActiveSeatBlocks(ticket as unknown as TicketType)) {
          ticket.availableQuantity = Math.max(0, ticket.availableQuantity - item.quantity);
          ticket.status =
            ticket.availableQuantity <= 0
              ? 'sold_out'
              : ticket.availableQuantity < 30
                ? 'low_inventory'
                : 'available';
          void syncTicketToFirestore(ticket);
        }
      }
      res.status = 'confirmed';
      void syncReservationToFirestore(res);
    }
  }

  // Generate unique collision-resistant IssuedTicket passes with their automatically allocated seat records
  const existingTicketNumbers = new Set<string>();
  Object.values(paymentStore.orders).forEach((o) =>
    (o.tickets || []).forEach((t) => existingTicketNumbers.add(t.ticketNumber))
  );

  const issuedTickets: ServerIssuedTicket[] = [];
  let attendeeIndex = 0;
  const seatCursorByTicket = new Map<string, number>();

  order.items.forEach((item, itemIdx) => {
    const itemAllocatedSeats =
      Array.isArray(item.allocatedSeats) && item.allocatedSeats.length > 0
        ? item.allocatedSeats
        : confirmedSeatsByTicket.get(item.ticketTypeId) || [];

    for (let i = 0; i < item.quantity; i++) {
      const attendee = order.attendees[attendeeIndex] || {
        fullName: order.customerName,
        email: order.customerEmail,
        ticketId: item.ticketTypeId,
      };
      attendeeIndex++;

      const cursor = seatCursorByTicket.get(item.ticketTypeId) || 0;
      const allocatedSeat = itemAllocatedSeats[cursor];
      if (allocatedSeat) {
        seatCursorByTicket.set(item.ticketTypeId, cursor + 1);
      }

      const parsedSeatNum =
        allocatedSeat && /^\d+$/.test(String(allocatedSeat.seatNumber))
          ? parseInt(String(allocatedSeat.seatNumber), 10)
          : undefined;

      const ticketNum = generateServerTicketNumber(item.circuit, existingTicketNumbers);
      issuedTickets.push({
        id: `tkt-${Date.now()}-${itemIdx}-${i}`,
        ticketNumber: ticketNum,
        orderId: order.id,
        orderNumber: order.orderNumber,
        eventName: item.eventName,
        circuit: item.circuit,
        raceDay: item.raceDay,
        category: item.category === 'grandstand' ? `Grandstand: ${item.ticketName}` : item.ticketName,
        section: allocatedSeat
          ? `${allocatedSeat.section || item.section} (${allocatedSeat.blockName})`
          : item.section,
        row: allocatedSeat?.row || item.seatDetails?.row || 'Free Seating',
        seat: parsedSeatNum ?? item.seatDetails?.seatNumber ?? i + 1,
        attendeeName: attendee.fullName,
        barcode: `${Math.floor(1000000000000 + Math.random() * 9000000000000)}`,
        qrCodeValue: `https://mastrotickets.co/verify-ticket/${ticketNum}`,
        deliveryStatus: 'ready_for_download',
        status: 'issued',
        issuedAt: nowIso,
      });
    }
  });

  // Increment discount usage count once
  if (order.discountCode) {
    const cleanCode = order.discountCode.trim().toUpperCase();
    const disc = paymentStore.discounts[cleanCode];
    if (disc) {
      disc.usedCount = (disc.usedCount || 0) + 1;
    }
  }

  order.status = 'confirmed';
  order.confirmedAt = nowIso;
  order.updatedAt = nowIso;
  order.tickets = issuedTickets;
  if (paymentContext.stripeSessionId) {
    order.stripeSessionId = paymentContext.stripeSessionId;
  }
  if (paymentContext.paymentIntentId) {
    order.paymentId = paymentContext.paymentIntentId;
  } else if (!order.paymentId && paymentContext.stripeSessionId) {
    order.paymentId = paymentContext.stripeSessionId;
  }
  if (paymentContext.cardLast4) {
    order.cardLast4 = paymentContext.cardLast4;
  }
  if (paymentContext.webhookEventId) {
    order.webhookEventId = paymentContext.webhookEventId;
  }

  savePaymentStoreToDisk();
  await syncOrderToFirestore(order);
  await dispatchConfirmationEmailIdempotent(order);

  return order;
}

function findOrderByStripeReferences(params: {
  orderId?: string | null;
  stripeSessionId?: string | null;
  paymentIntentId?: string | null;
}): ServerOrderRecord | null {
  if (params.orderId && paymentStore.orders[params.orderId]) {
    return paymentStore.orders[params.orderId];
  }
  for (const ord of Object.values(paymentStore.orders)) {
    if (params.stripeSessionId && ord.stripeSessionId === params.stripeSessionId) {
      return ord;
    }
    if (params.paymentIntentId && ord.paymentId === params.paymentIntentId) {
      return ord;
    }
  }
  return null;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  // Best-effort initial catalog sync from Firestore on boot
  void refreshServerCatalogFromFirestore();

  // Log payment configuration readiness at startup without printing any secret values
  const bootStripeDiag = getStripeDiagnostics();
  console.log(`[MastroTickets Payment Engine] ${bootStripeDiag.diagnosticMessage}`);

  // ==========================================================================
  // PHASE 5: STRIPE WEBHOOK ENDPOINT (RAW BODY REQUIRED BEFORE express.json())
  // ==========================================================================
  const stripeWebhookHandler: express.RequestHandler = async (req, res) => {
    const signature = req.headers['stripe-signature'];
    if (!signature || typeof signature !== 'string') {
      res.status(400).json({
        received: false,
        error: 'Missing Stripe-Signature header.',
      });
      return;
    }

    if (!Buffer.isBuffer(req.body)) {
      res.status(400).json({
        received: false,
        error: 'Webhook payload must be a raw Buffer.',
      });
      return;
    }

    const webhookSecret = sanitizeEnvSecret(process.env.STRIPE_WEBHOOK_SECRET);
    if (!webhookSecret) {
      console.error('[Stripe Webhook] STRIPE_WEBHOOK_SECRET is not configured on the server.');
      res.status(400).json({
        received: false,
        error: 'Stripe webhook secret is not configured on the server.',
      });
      return;
    }

    // Use real Stripe instance or webhook verifier instance for cryptographic signature validation
    const stripeVerifier =
      getStripeClient() || new Stripe('sk_test_webhook_verifier_placeholder');

    let event: Stripe.Event;
    try {
      event = stripeVerifier.webhooks.constructEvent(req.body, signature, webhookSecret);
    } catch (err: any) {
      console.warn('[Stripe Webhook] Signature verification failed:', err?.message || 'Invalid signature');
      res.status(400).json({
        received: false,
        error: `Webhook signature verification failed: ${err?.message || 'Invalid signature'}`,
      });
      return;
    }

    // Idempotency Check: Never process the same Stripe event ID twice
    if (paymentStore.processedWebhookEvents[event.id]) {
      res.status(200).json({
        received: true,
        duplicate: true,
        eventId: event.id,
        type: event.type,
      });
      return;
    }

    let matchedOrderId: string | undefined;

    try {
      switch (event.type) {
        case 'checkout.session.completed': {
          const session = event.data.object as Stripe.Checkout.Session;
          const metaOrderId = session.metadata?.orderId || session.client_reference_id || undefined;
          const order = findOrderByStripeReferences({
            orderId: metaOrderId,
            stripeSessionId: session.id,
            paymentIntentId:
              typeof session.payment_intent === 'string' ? session.payment_intent : undefined,
          });

          if (order) {
            matchedOrderId = order.id;
            order.stripeSessionId = session.id;
            if (typeof session.payment_intent === 'string') {
              order.paymentId = session.payment_intent;
            }
            // Only finalize order when Stripe confirms payment_status === 'paid'
            if (session.payment_status === 'paid') {
              await finalizePaidOrderServerSide(order.id, {
                stripeSessionId: session.id,
                paymentIntentId:
                  typeof session.payment_intent === 'string'
                    ? session.payment_intent
                    : order.paymentId,
                webhookEventId: event.id,
              });
            } else {
              // Async payment method (e.g., bank transfer/SEPA): keep pending_payment until async_payment_succeeded
              order.status = 'pending_payment';
              order.updatedAt = new Date().toISOString();
              savePaymentStoreToDisk();
              await syncOrderToFirestore(order);
            }
          }
          break;
        }

        case 'checkout.session.async_payment_succeeded': {
          const session = event.data.object as Stripe.Checkout.Session;
          const metaOrderId = session.metadata?.orderId || session.client_reference_id || undefined;
          const order = findOrderByStripeReferences({
            orderId: metaOrderId,
            stripeSessionId: session.id,
          });
          if (order) {
            matchedOrderId = order.id;
            await finalizePaidOrderServerSide(order.id, {
              stripeSessionId: session.id,
              paymentIntentId:
                typeof session.payment_intent === 'string'
                  ? session.payment_intent
                  : order.paymentId,
              webhookEventId: event.id,
            });
          }
          break;
        }

        case 'checkout.session.async_payment_failed': {
          const session = event.data.object as Stripe.Checkout.Session;
          const metaOrderId = session.metadata?.orderId || session.client_reference_id || undefined;
          const order = findOrderByStripeReferences({
            orderId: metaOrderId,
            stripeSessionId: session.id,
          });
          if (order && order.status !== 'confirmed' && order.status !== 'paid') {
            matchedOrderId = order.id;
            order.status = 'payment_failed';
            order.updatedAt = new Date().toISOString();
            order.failureReason = 'Asynchronous payment failed in Stripe Checkout.';
            order.webhookEventId = event.id;
            if (order.reservationId) {
              releaseServerReservationHold(order.reservationId, 'payment_failed');
            }
            savePaymentStoreToDisk();
            await syncOrderToFirestore(order);
          }
          break;
        }

        case 'checkout.session.expired': {
          const session = event.data.object as Stripe.Checkout.Session;
          const metaOrderId = session.metadata?.orderId || session.client_reference_id || undefined;
          const order = findOrderByStripeReferences({
            orderId: metaOrderId,
            stripeSessionId: session.id,
          });
          if (order && order.status !== 'confirmed' && order.status !== 'paid') {
            matchedOrderId = order.id;
            order.status = 'expired';
            order.updatedAt = new Date().toISOString();
            order.failureReason = 'Stripe Checkout Session expired without completion.';
            order.webhookEventId = event.id;
            if (order.reservationId) {
              releaseServerReservationHold(order.reservationId, 'expired');
            }
            savePaymentStoreToDisk();
            await syncOrderToFirestore(order);
          } else if (session.metadata?.reservationId) {
            releaseServerReservationHold(session.metadata.reservationId, 'expired');
          }
          break;
        }

        case 'payment_intent.succeeded': {
          const pi = event.data.object as Stripe.PaymentIntent;
          const metaOrderId = pi.metadata?.orderId || undefined;
          const order = findOrderByStripeReferences({
            orderId: metaOrderId,
            paymentIntentId: pi.id,
          });
          if (order) {
            matchedOrderId = order.id;
            await finalizePaidOrderServerSide(order.id, {
              paymentIntentId: pi.id,
              webhookEventId: event.id,
            });
          }
          break;
        }

        case 'payment_intent.payment_failed': {
          const pi = event.data.object as Stripe.PaymentIntent;
          const metaOrderId = pi.metadata?.orderId || undefined;
          const order = findOrderByStripeReferences({
            orderId: metaOrderId,
            paymentIntentId: pi.id,
          });
          if (order && order.status !== 'confirmed' && order.status !== 'paid') {
            matchedOrderId = order.id;
            order.status = 'payment_failed';
            order.paymentId = pi.id;
            order.updatedAt = new Date().toISOString();
            order.failureReason =
              pi.last_payment_error?.message || 'Payment authorization was declined by the card issuer.';
            order.webhookEventId = event.id;
            if (order.reservationId) {
              releaseServerReservationHold(order.reservationId, 'payment_failed');
            }
            savePaymentStoreToDisk();
            await syncOrderToFirestore(order);
          }
          break;
        }

        default:
          break;
      }

      const processedRecord: ProcessedWebhookRecord = {
        eventId: event.id,
        type: event.type,
        orderId: matchedOrderId,
        processedAt: new Date().toISOString(),
        status: 'processed',
      };
      paymentStore.processedWebhookEvents[event.id] = processedRecord;
      savePaymentStoreToDisk();
      void syncWebhookEventToFirestore(processedRecord);

      res.status(200).json({
        received: true,
        eventId: event.id,
        type: event.type,
        orderId: matchedOrderId || null,
      });
    } catch (err: any) {
      console.error(`[Stripe Webhook] Error processing event ${event.id} (${event.type}):`, err?.message || err);
      res.status(500).json({
        received: false,
        error: 'Internal error while processing webhook event.',
      });
    }
  };

  app.post(
    '/api/v1/webhooks/stripe',
    express.raw({ type: 'application/json' }),
    stripeWebhookHandler
  );
  app.post(
    '/api/stripe/webhook',
    express.raw({ type: 'application/json' }),
    stripeWebhookHandler
  );

  // Standard JSON body parser for all non-webhook routes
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

    if (rawEmail.toLowerCase() !== configuredEmail.toLowerCase()) {
      res.status(403).json({
        success: false,
        message: `Admin account setup is restricted to the authorized administrator email (${configuredEmail}).`,
      });
      return;
    }

    if (rawPassword.length < 8) {
      res.status(400).json({
        success: false,
        message: 'Admin password must be at least 8 characters long.',
      });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPasswordWithSalt(rawPassword, salt);
    claimedAdminCredential = {
      email: configuredEmail,
      salt,
      passwordHash,
    };

    const token = createAdminSession(configuredEmail);
    res.json({
      success: true,
      token,
      adminEmail: configuredEmail,
      message: 'Admin password configured and session established.',
    });
  });

  // Verify admin credentials and issue an opaque bearer session token
  app.post('/api/admin/auth/login', (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rateCheck = checkLoginRateLimit(clientIp);
    if (!rateCheck.allowed) {
      res.status(429).json({
        success: false,
        message: `Too many failed login attempts. Please wait ${rateCheck.retryAfterSeconds} seconds before trying again.`,
      });
      return;
    }

    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!rawEmail || !rawPassword) {
      res.status(400).json({
        success: false,
        message: 'Email and password are required.',
      });
      return;
    }

    if (!getConfiguredAdminPassword() && !claimedAdminCredential) {
      res.status(412).json({
        success: false,
        requiresClaim: true,
        message: 'Admin password has not been initialized yet. Complete first-time setup or set ADMIN_PASSWORD in environment secrets.',
      });
      return;
    }

    const isValid = verifyAdminPassword(rawEmail, rawPassword);
    if (!isValid) {
      recordFailedLoginAttempt(clientIp);
      res.status(401).json({
        success: false,
        message: 'Invalid administrator email or password.',
      });
      return;
    }

    clearLoginAttempts(clientIp);
    const configuredEmail = getConfiguredAdminEmail();
    const token = createAdminSession(configuredEmail);

    res.json({
      success: true,
      token,
      adminEmail: configuredEmail,
    });
  });

  app.post('/api/admin/auth/logout', (req, res) => {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      activeAdminSessions.delete(token);
    }
    res.json({ success: true });
  });

  // Serve locally uploaded image files with fast caching
  app.use(
    '/uploads',
    express.static(UPLOADS_DIR, {
      maxAge: '30d',
      immutable: true,
    })
  );

  // Check Cloudinary server-side configuration status (never exposes secrets)
  app.get('/api/cloudinary/status', (_req, res) => {
    const creds = getCloudinaryCredentials();
    res.json({
      configured: Boolean(creds),
      localFallbackAvailable: true,
      cloudName: creds?.cloudName || process.env.VITE_CLOUDINARY_CLOUD_NAME || null,
    });
  });

  // List locally stored uploaded images so Admin Panel has a browseable Media Gallery
  app.get('/api/uploads/list', (_req, res) => {
    try {
      if (!fs.existsSync(UPLOADS_DIR)) {
        res.json({ success: true, files: [] });
        return;
      }
      const entries = fs
        .readdirSync(UPLOADS_DIR)
        .filter((name) => /\.(jpe?g|png|webp|gif|avif|svg)$/i.test(name))
        .map((name) => {
          const fullPath = path.join(UPLOADS_DIR, name);
          const stat = fs.statSync(fullPath);
          return {
            name,
            url: `/uploads/${encodeURIComponent(name)}`,
            size: stat.size,
            uploadedAt: stat.mtime.toISOString(),
          };
        })
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));

      res.json({ success: true, files: entries });
    } catch {
      res.json({ success: true, files: [] });
    }
  });

  // Server-side signed Cloudinary upload endpoint with automatic local-disk fallback
  app.post('/api/cloudinary/upload', (req, res) => {
    upload.single('file')(req, res, async (multerErr) => {
      if (multerErr) {
        res.status(400).json({
          success: false,
          message:
            multerErr instanceof Error
              ? multerErr.message
              : 'Image file exceeds the 12MB upload limit.',
        });
        return;
      }

      if (!req.file) {
        res.status(400).json({
          success: false,
          message: 'No image file provided in request.',
        });
        return;
      }

      const rawFolder = typeof req.body?.folder === 'string' ? req.body.folder.trim() : '';
      const folder = rawFolder.replace(/[^a-zA-Z0-9/_-]/g, '') || 'mastrotickets';
      const creds = getCloudinaryCredentials();

      const saveFileToLocalUploads = (): {
        secureUrl: string;
        publicId: string;
        format: string;
        bytes: number;
      } => {
        const originalName = req.file!.originalname || 'image.jpg';
        const extMatch = originalName.match(/\.([a-zA-Z0-9]{2,5})$/);
        const mimeExt = (req.file!.mimetype || 'image/jpeg').split('/')[1] || 'jpg';
        const ext = (extMatch ? extMatch[1] : mimeExt)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '') || 'jpg';

        const baseSlug = originalName
          .replace(/\.[^.]+$/, '')
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '-')
          .replace(/(^-|-$)+/g, '')
          .slice(0, 40) || 'asset';

        const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
        const fileName = `${baseSlug}-${uniqueSuffix}.${ext}`;
        const destPath = path.join(UPLOADS_DIR, fileName);

        fs.writeFileSync(destPath, req.file!.buffer);

        return {
          secureUrl: `/uploads/${encodeURIComponent(fileName)}`,
          publicId: `local/${folder}/${fileName}`,
          format: ext,
          bytes: req.file!.size,
        };
      };

      if (!creds) {
        try {
          const savedLocal = saveFileToLocalUploads();
          res.json({
            success: true,
            storage: 'local_server',
            secureUrl: savedLocal.secureUrl,
            publicId: savedLocal.publicId,
            format: savedLocal.format,
            bytes: savedLocal.bytes,
          });
          return;
        } catch (localErr) {
          console.error('Local server image upload error:', localErr);
          res.status(500).json({
            success: false,
            message: 'Failed to store uploaded image on server disk.',
          });
          return;
        }
      }

      try {
        const timestamp = Math.floor(Date.now() / 1000);
        const paramsToSign = `folder=${folder}&timestamp=${timestamp}`;
        const signature = crypto
          .createHash('sha1')
          .update(`${paramsToSign}${creds.apiSecret}`)
          .digest('hex');

        const formData = new FormData();
        const blob = new Blob([new Uint8Array(req.file.buffer)], {
          type: req.file.mimetype || 'application/octet-stream',
        });
        formData.append('file', blob, req.file.originalname || 'upload.jpg');
        formData.append('api_key', creds.apiKey);
        formData.append('timestamp', String(timestamp));
        formData.append('folder', folder);
        formData.append('signature', signature);

        const cloudinaryResponse = await fetch(
          `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/image/upload`,
          {
            method: 'POST',
            body: formData,
          }
        );

        const payload = (await cloudinaryResponse.json().catch(() => null)) as {
          secure_url?: string;
          public_id?: string;
          width?: number;
          height?: number;
          format?: string;
          bytes?: number;
          error?: { message?: string };
        } | null;

        if (!cloudinaryResponse.ok || !payload?.secure_url) {
          const savedLocal = saveFileToLocalUploads();
          res.json({
            success: true,
            storage: 'local_server',
            secureUrl: savedLocal.secureUrl,
            publicId: savedLocal.publicId,
            format: savedLocal.format,
            bytes: savedLocal.bytes,
          });
          return;
        }

        res.json({
          success: true,
          storage: 'cloudinary',
          secureUrl: payload.secure_url,
          publicId: payload.public_id || '',
          width: payload.width || 0,
          height: payload.height || 0,
          format: payload.format || '',
          bytes: payload.bytes || 0,
        });
      } catch (err) {
        try {
          const savedLocal = saveFileToLocalUploads();
          res.json({
            success: true,
            storage: 'local_server',
            secureUrl: savedLocal.secureUrl,
            publicId: savedLocal.publicId,
            format: savedLocal.format,
            bytes: savedLocal.bytes,
          });
          return;
        } catch {
          console.error('Cloudinary server upload error:', err);
          res.status(500).json({
            success: false,
            message: 'Failed to upload image to Cloudinary.',
          });
        }
      }
    });
  });

  // ==========================================================================
  // CATALOG SYNC & STRIPE CHECKOUT SESSION ARCHITECTURE (PHASES 2, 3, 4, 6, 7)
  // ==========================================================================

  app.get('/api/stripe/status', (_req, res) => {
    const diag = getStripeDiagnostics();
    res.json(diag);
  });

  app.get('/api/v1/checkout/config-status', (_req, res) => {
    const diag = getStripeDiagnostics();
    res.json(diag);
  });

  // Keep server catalog in sync with admin ticket/discount updates (including seatBlocks & allocation rules)
  app.post('/api/catalog/sync', (req, res) => {
    const tickets = Array.isArray(req.body?.tickets) ? req.body.tickets : [];
    const discounts = Array.isArray(req.body?.discounts) ? req.body.discounts : [];
    let syncedTickets = 0;
    let syncedDiscounts = 0;

    const incomingTicketIds = new Set<string>();
    for (const rawT of tickets) {
      if (
        rawT &&
        typeof rawT.id === 'string' &&
        typeof rawT.price === 'number' &&
        rawT.price >= 0 &&
        !isBlockedServerTestItem(rawT)
      ) {
        const t = syncTicketCountsFromSeatBlocks(rawT as TicketType);
        incomingTicketIds.add(t.id);
        paymentStore.tickets[t.id] = {
          id: t.id,
          eventId: String(t.eventId || ''),
          category: String(t.category || 'grandstand'),
          raceDay: String(t.raceDay || '3-Day Package'),
          name: String(t.name || 'Ticket Pass'),
          section: String(t.section || '').trim(),
          description: String(t.description || ''),
          price: Number(t.price),
          originalPrice: typeof t.originalPrice === 'number' ? t.originalPrice : undefined,
          fee: Number(t.fee || 0),
          vatIncluded: t.vatIncluded !== false,
          vatRate: typeof t.vatRate === 'number' ? t.vatRate : 5,
          capacity: Math.max(0, Number(t.capacity ?? t.availableQuantity ?? 100)),
          availableQuantity: Math.max(0, Number(t.availableQuantity ?? 0)),
          status:
            Number(t.availableQuantity ?? 0) <= 0
              ? 'sold_out'
              : Number(t.availableQuantity ?? 0) < 30
                ? 'low_inventory'
                : 'available',
          maxPerOrder: Math.max(1, Number(t.maxPerOrder || 8)),
          isAssignedSeating: t.isAssignedSeating !== false,
          ...(Array.isArray(t.seatBlocks) ? { seatBlocks: t.seatBlocks } : {}),
          ...(t.seatAllocationRules ? { seatAllocationRules: t.seatAllocationRules } : {}),
          imageUrl: String(t.imageUrl || ''),
        };
        syncedTickets++;
      }
    }

    // Prune any server-cached tickets that were deleted or blocked
    for (const existingId of Object.keys(paymentStore.tickets)) {
      if (
        isBlockedServerTestItem(paymentStore.tickets[existingId]) ||
        (tickets.length > 0 && !incomingTicketIds.has(existingId))
      ) {
        delete paymentStore.tickets[existingId];
      }
    }

    for (const d of discounts) {
      if (d && typeof d.code === 'string' && d.code.trim()) {
        const cleanCode = d.code.trim().toUpperCase();
        paymentStore.discounts[cleanCode] = {
          id: String(d.id || `disc-${cleanCode}`),
          code: cleanCode,
          discountPercent: typeof d.discountPercent === 'number' ? d.discountPercent : undefined,
          discountAmount: typeof d.discountAmount === 'number' ? d.discountAmount : undefined,
          minSpend: Math.max(0, Number(d.minSpend || 0)),
          maxUsage: Math.max(1, Number(d.maxUsage || 1000)),
          usedCount: Math.max(0, Number(d.usedCount || 0)),
          active: Boolean(d.active),
        };
        syncedDiscounts++;
      }
    }

    savePaymentStoreToDisk();
    res.json({
      success: true,
      syncedTickets,
      syncedDiscounts,
    });
  });

  // Get live seat block availability summary for a ticket (without exposing individual seat numbers to public UI)
  app.get('/api/seats/availability/:ticketId', (req, res) => {
    cleanupExpiredServerReservations();
    const ticketId = String(req.params.ticketId || '').trim();
    const requestedQuantity = Math.max(1, Math.floor(Number(req.query.quantity || 2)));
    const reservationId =
      typeof req.query.reservationId === 'string' ? req.query.reservationId.trim() : undefined;

    const ticket = paymentStore.tickets[ticketId];
    if (!ticket) {
      res.status(404).json({
        success: false,
        code: 'TICKET_NOT_FOUND',
        message: 'Ticket category not found.',
      });
      return;
    }

    const tktTyped = ticket as unknown as TicketType;
    const summary = computeTicketSeatSummary(tktTyped, { excludeReservationId: reservationId });
    const allocCheck = findBestSeatAllocation(tktTyped, requestedQuantity, {
      excludeReservationId: reservationId,
    });
    const customerDisplay = formatCustomerSeatAvailabilityHeadline(tktTyped, requestedQuantity, {
      excludeReservationId: reservationId,
    });

    res.json({
      success: true,
      ticketId: ticket.id,
      eventId: ticket.eventId,
      seatingArea: ticket.section,
      requestedQuantity,
      canAllocate: allocCheck.canAllocate,
      isSeatedTogether: allocCheck.isSeatedTogether,
      headline: customerDisplay.headline,
      sublabel: customerDisplay.sublabel,
      togetherBadges: customerDisplay.togetherBadges,
      maxTogetherQuantity: summary.maxTogetherQuantity,
      maxAllocatableQuantity: summary.maxAllocatableQuantity,
      availableSeats: summary.availableSeats,
      totalSeats: summary.totalSeats,
    });
  });

  // Authoritative Automatic Seat Block Allocation Endpoint (Backend Engine)
  app.post('/api/seats/allocate', (req, res) => {
    cleanupExpiredServerReservations();
    const {
      eventId,
      ticketId,
      requestedQuantity: rawQuantity,
      reservationId: rawReservationId,
      customerEmail,
      dryRun,
    } = req.body || {};

    const cleanTicketId = typeof ticketId === 'string' ? ticketId.trim() : '';
    const requestedQuantity = Math.floor(Number(rawQuantity || 0));

    if (!cleanTicketId || !Number.isFinite(requestedQuantity) || requestedQuantity < 1) {
      res.status(400).json({
        success: false,
        allocationStatus: 'INVALID_REQUEST',
        message: 'Valid ticketId and requestedQuantity (>= 1) are required.',
      });
      return;
    }

    const ticket = paymentStore.tickets[cleanTicketId];
    if (!ticket) {
      res.status(404).json({
        success: false,
        allocationStatus: 'TICKET_NOT_FOUND',
        message: 'Ticket category was not found in server inventory.',
      });
      return;
    }

    const tktTyped = ticket as unknown as TicketType;
    const reservationId =
      typeof rawReservationId === 'string' && rawReservationId.trim()
        ? rawReservationId.trim()
        : `res-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const reservationReference = `RES-AUTO-${Math.floor(10000 + Math.random() * 90000)}`;
    const reservationExpiry = new Date(Date.now() + RESERVATION_TTL_MS).toISOString();

    if (dryRun) {
      const check = findBestSeatAllocation(tktTyped, requestedQuantity, {
        excludeReservationId: reservationId,
      });
      res.status(check.canAllocate ? 200 : 409).json({
        success: check.canAllocate,
        eventId: eventId || ticket.eventId,
        ticketId: ticket.id,
        seatingArea: check.primaryGrandstand || ticket.section,
        section: check.primarySection || ticket.section,
        blockName: check.primaryBlockName || null,
        allocatedSeatIds: check.allocatedSeatIds,
        seatNumbers: check.allocatedSeats.map((s) => s.seatNumber),
        isSeatedTogether: check.isSeatedTogether,
        reservationId,
        reservationExpiry,
        allocationStatus: check.canAllocate ? 'ELIGIBLE' : 'UNAVAILABLE',
        message: check.reason || `${requestedQuantity} seats available together — ${ticket.section}`,
        summary: check.summary,
      });
      return;
    }

    const holdRes = allocateAndHoldSeatsOnTicket(tktTyped, requestedQuantity, {
      reservationId,
      reservationReference,
      expiresAt: reservationExpiry,
      customerEmail: typeof customerEmail === 'string' ? customerEmail : undefined,
    });

    if (!holdRes.success) {
      res.status(409).json({
        success: false,
        eventId: eventId || ticket.eventId,
        ticketId: ticket.id,
        seatingArea: ticket.section,
        section: ticket.section,
        allocatedSeatIds: [],
        seatNumbers: [],
        reservationId: null,
        reservationExpiry: null,
        allocationStatus: 'UNAVAILABLE',
        message: holdRes.error,
        summary: holdRes.summary,
      });
      return;
    }

    ticket.availableQuantity = holdRes.updatedTicket.availableQuantity;
    ticket.capacity = holdRes.updatedTicket.capacity;
    ticket.status = holdRes.updatedTicket.status;
    ticket.seatBlocks = holdRes.updatedTicket.seatBlocks;
    savePaymentStoreToDisk();
    void syncTicketToFirestore(ticket);

    res.json({
      success: true,
      eventId: eventId || ticket.eventId,
      ticketId: ticket.id,
      seatingArea: holdRes.allocatedSeats[0]?.grandstand || ticket.section,
      section: holdRes.allocatedSeats[0]?.section || ticket.section,
      blockName: holdRes.allocatedSeats[0]?.blockName || null,
      allocatedSeatIds: holdRes.allocatedSeatIds,
      seatNumbers: holdRes.allocatedSeats.map((s) => s.seatNumber),
      isSeatedTogether: holdRes.isSeatedTogether,
      reservationId,
      reservationExpiry,
      allocationStatus: 'RESERVED',
      summary: holdRes.summary,
    });
  });

  // Authoritative Stripe Checkout Session Creation Endpoint
  const createCheckoutSessionHandler: express.RequestHandler = async (req, res) => {
    cleanupExpiredServerReservations();

    const {
      items,
      customer,
      discountCode,
      reservationId: clientReservationId,
      reservationReference: clientReservationRef,
      clientStockAlreadyDeducted,
      idempotencyKey: rawIdempotencyKey,
      catalogSnapshot,
    } = req.body || {};

    // Validate required customer & cart fields
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({
        success: false,
        code: 'EMPTY_CART',
        message: 'Your cart is empty. Please select at least one ticket before proceeding to payment.',
      });
      return;
    }

    const customerName = typeof customer?.customerName === 'string' ? customer.customerName.trim() : '';
    const customerEmail = typeof customer?.customerEmail === 'string' ? customer.customerEmail.trim() : '';
    const customerPhone = typeof customer?.customerPhone === 'string' ? customer.customerPhone.trim() : '';
    const customerCountry =
      typeof customer?.customerCountry === 'string' ? customer.customerCountry.trim() : 'Hungary';
    const customerId =
      typeof customer?.customerId === 'string' && customer.customerId.trim()
        ? customer.customerId.trim()
        : 'guest';
    const isGuestOrder = Boolean(customer?.isGuestOrder ?? customerId === 'guest');

    if (!customerName || customerName.length < 2) {
      res.status(400).json({
        success: false,
        code: 'INVALID_CUSTOMER_NAME',
        message: 'Please provide a valid full name for the ticket holder.',
      });
      return;
    }

    if (!customerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
      res.status(400).json({
        success: false,
        code: 'INVALID_CUSTOMER_EMAIL',
        message: 'Please provide a valid email address for mobile ticket delivery.',
      });
      return;
    }

    // Check idempotency key to prevent duplicate checkout sessions on double-click
    const idempotencyKey =
      typeof rawIdempotencyKey === 'string' && rawIdempotencyKey.trim()
        ? rawIdempotencyKey.trim()
        : '';

    if (idempotencyKey && paymentStore.checkoutIdempotency[idempotencyKey]) {
      const cached = paymentStore.checkoutIdempotency[idempotencyKey];
      const existingOrder = paymentStore.orders[cached.orderId];
      if (
        existingOrder &&
        existingOrder.status === 'pending_payment' &&
        new Date(cached.expiresAt).getTime() > Date.now()
      ) {
        res.json({
          success: true,
          idempotentReplay: true,
          sessionId: cached.sessionId,
          sessionUrl: cached.sessionUrl,
          order: existingOrder,
          reservation: paymentStore.reservations[cached.reservationId] || null,
        });
        return;
      }
    }

    // Seed any brand-new catalog tickets/discounts from catalogSnapshot ONLY if not yet known on server
    if (Array.isArray(catalogSnapshot?.tickets)) {
      for (const snapTicket of catalogSnapshot.tickets) {
        if (
          snapTicket &&
          typeof snapTicket.id === 'string' &&
          !paymentStore.tickets[snapTicket.id] &&
          typeof snapTicket.price === 'number' &&
          snapTicket.price > 0
        ) {
          paymentStore.tickets[snapTicket.id] = {
            id: snapTicket.id,
            eventId: String(snapTicket.eventId || ''),
            category: String(snapTicket.category || 'grandstand'),
            raceDay: String(snapTicket.raceDay || '3-Day Package'),
            name: String(snapTicket.name || 'Ticket Pass'),
            section: String(snapTicket.section || 'Main Grandstand'),
            price: Number(snapTicket.price),
            fee: Number(snapTicket.fee || 0),
            vatIncluded: snapTicket.vatIncluded !== false,
            vatRate: typeof snapTicket.vatRate === 'number' ? snapTicket.vatRate : 5,
            capacity: Math.max(1, Number(snapTicket.capacity ?? snapTicket.availableQuantity ?? 100)),
            availableQuantity: Math.max(0, Number(snapTicket.availableQuantity ?? 0)),
            status: Number(snapTicket.availableQuantity ?? 0) <= 0 ? 'sold_out' : 'available',
            maxPerOrder: Math.max(1, Number(snapTicket.maxPerOrder || 8)),
            isAssignedSeating: snapTicket.isAssignedSeating !== false,
            ...(Array.isArray(snapTicket.seatBlocks) ? { seatBlocks: snapTicket.seatBlocks } : {}),
            ...(snapTicket.seatAllocationRules ? { seatAllocationRules: snapTicket.seatAllocationRules } : {}),
          };
        } else if (
          snapTicket &&
          typeof snapTicket.id === 'string' &&
          paymentStore.tickets[snapTicket.id]
        ) {
          paymentStore.tickets[snapTicket.id].vatIncluded = snapTicket.vatIncluded !== false;
          paymentStore.tickets[snapTicket.id].vatRate =
            typeof snapTicket.vatRate === 'number' ? snapTicket.vatRate : 5;
          if (Array.isArray(snapTicket.seatBlocks) && !paymentStore.tickets[snapTicket.id].seatBlocks) {
            paymentStore.tickets[snapTicket.id].seatBlocks = snapTicket.seatBlocks;
            paymentStore.tickets[snapTicket.id].seatAllocationRules = snapTicket.seatAllocationRules;
          }
        }
      }
    }
    if (Array.isArray(catalogSnapshot?.discounts)) {
      for (const snapDisc of catalogSnapshot.discounts) {
        if (snapDisc && typeof snapDisc.code === 'string') {
          const cleanCode = snapDisc.code.trim().toUpperCase();
          if (!paymentStore.discounts[cleanCode]) {
            paymentStore.discounts[cleanCode] = {
              id: String(snapDisc.id || `disc-${cleanCode}`),
              code: cleanCode,
              discountPercent:
                typeof snapDisc.discountPercent === 'number' ? snapDisc.discountPercent : undefined,
              discountAmount:
                typeof snapDisc.discountAmount === 'number' ? snapDisc.discountAmount : undefined,
              minSpend: Math.max(0, Number(snapDisc.minSpend || 0)),
              maxUsage: Math.max(1, Number(snapDisc.maxUsage || 1000)),
              usedCount: Math.max(0, Number(snapDisc.usedCount || 0)),
              active: Boolean(snapDisc.active),
            };
          }
        }
      }
    }

    // Try refreshing requested tickets from Firestore if available
    if (serverFirestoreDb) {
      for (const reqItem of items) {
        if (reqItem?.ticketTypeId && !reqItem.isAddon) {
          try {
            const snap = await getDoc(doc(serverFirestoreDb, 'tickets', String(reqItem.ticketTypeId)));
            if (snap.exists()) {
              const fsData = snap.data() as ServerTicketRecord;
              if (fsData && typeof fsData.price === 'number') {
                paymentStore.tickets[String(reqItem.ticketTypeId)] = {
                  ...fsData,
                  id: snap.id,
                };
              }
            }
          } catch {
            // Fall back to server paymentStore.tickets
          }
        }
      }
    }

    // Check if an active server reservation already holds these exact items
    const existingServerRes =
      typeof clientReservationId === 'string' && paymentStore.reservations[clientReservationId]
        ? paymentStore.reservations[clientReservationId]
        : null;
    const reuseExistingServerHold = Boolean(
      existingServerRes &&
        existingServerRes.status === 'active' &&
        new Date(existingServerRes.expiresAt).getTime() > Date.now()
    );

    // Validate items & compute authoritative server prices
    const authoritativeItems: ServerCartItem[] = [];
    const requestedTicketTotals = new Map<string, number>();

    for (const rawItem of items) {
      const ticketTypeId = String(rawItem?.ticketTypeId || '').trim();
      const quantity = Math.floor(Number(rawItem?.quantity || 0));

      if (!ticketTypeId || !Number.isFinite(quantity) || quantity < 1 || quantity > 50) {
        res.status(400).json({
          success: false,
          code: 'INVALID_QUANTITY',
          message: 'Invalid ticket selection or quantity.',
        });
        return;
      }

      if (rawItem.isAddon) {
        const addonPrice = Number(rawItem.unitPrice);
        if (!Number.isFinite(addonPrice) || addonPrice <= 0) {
          res.status(400).json({
            success: false,
            code: 'INVALID_ADDON_PRICE',
            message: 'Invalid add-on price configuration.',
          });
          return;
        }
        authoritativeItems.push({
          id: String(rawItem.id || `ci-addon-${Date.now()}`),
          eventId: String(rawItem.eventId || ''),
          eventName: String(rawItem.eventName || 'Formula 1 Grand Prix'),
          circuit: String(rawItem.circuit || 'Yas Marina Circuit'),
          dates: String(rawItem.dates || ''),
          ticketTypeId,
          ticketName: String(rawItem.ticketName || 'Hospitality Add-On'),
          category: String(rawItem.category || 'vip_hospitality'),
          raceDay: String(rawItem.raceDay || 'Weekend Pass'),
          section: String(rawItem.section || 'VIP'),
          unitPrice: addonPrice,
          fee: 0,
          quantity,
          isAddon: true,
        });
        continue;
      }

      const catalogTicket = paymentStore.tickets[ticketTypeId];
      if (!catalogTicket) {
        res.status(404).json({
          success: false,
          code: 'TICKET_NOT_FOUND',
          message: `Ticket category "${rawItem.ticketName || ticketTypeId}" was not found in the authoritative catalog.`,
        });
        return;
      }

      if (!Number.isFinite(catalogTicket.price) || catalogTicket.price <= 0) {
        res.status(400).json({
          success: false,
          code: 'INVALID_TICKET_PRICE',
          message: `Ticket "${catalogTicket.name}" has an invalid price configuration.`,
        });
        return;
      }

      const cumulativeQty = (requestedTicketTotals.get(ticketTypeId) || 0) + quantity;
      requestedTicketTotals.set(ticketTypeId, cumulativeQty);

      const maxAllowed = Math.max(1, catalogTicket.maxPerOrder || 8);
      if (cumulativeQty > maxAllowed) {
        res.status(400).json({
          success: false,
          code: 'MAX_PER_ORDER_EXCEEDED',
          message: `Maximum ${maxAllowed} tickets allowed per order for ${catalogTicket.name}.`,
        });
        return;
      }

      // If ticket uses Admin-configured seatBlocks, validate contiguous seat block allocation
      const tktTyped = catalogTicket as unknown as TicketType;
      let prevalidatedAllocatedSeats: AllocatedSeatRecord[] | undefined = Array.isArray(rawItem.allocatedSeats)
        ? rawItem.allocatedSeats
        : undefined;
      let prevalidatedAllocatedSeatIds: string[] | undefined = Array.isArray(rawItem.allocatedSeatIds)
        ? rawItem.allocatedSeatIds
        : undefined;

      if (hasActiveSeatBlocks(tktTyped)) {
        const alreadyHeldOnClient =
          clientStockAlreadyDeducted &&
          Array.isArray(prevalidatedAllocatedSeatIds) &&
          prevalidatedAllocatedSeatIds.length === quantity;

        if (!alreadyHeldOnClient) {
          const seatCheck = findBestSeatAllocation(tktTyped, cumulativeQty, {
            excludeReservationId:
              typeof clientReservationId === 'string' ? clientReservationId : undefined,
          });
          if (!seatCheck.canAllocate) {
            res.status(409).json({
              success: false,
              code: 'INSUFFICIENT_SEAT_BLOCK_INVENTORY',
              message:
                seatCheck.reason ||
                `Unable to allocate ${cumulativeQty} contiguous seat(s) for ${catalogTicket.name}.`,
            });
            return;
          }
          prevalidatedAllocatedSeats = seatCheck.allocatedSeats.slice(-quantity);
          prevalidatedAllocatedSeatIds = prevalidatedAllocatedSeats.map((s) => s.seatId);
        }
      } else {
        // Quantity-based inventory validation (General Admission or tickets without seatBlocks)
        const effectiveAvailable =
          reuseExistingServerHold || clientStockAlreadyDeducted
            ? catalogTicket.availableQuantity + cumulativeQty
            : catalogTicket.availableQuantity;

        if (effectiveAvailable < cumulativeQty) {
          res.status(409).json({
            success: false,
            code: 'INSUFFICIENT_INVENTORY',
            message: `Insufficient inventory for ${catalogTicket.name}. Available: ${Math.max(0, catalogTicket.availableQuantity)}, requested: ${cumulativeQty}.`,
          });
          return;
        }
      }

      const ticketVatIncluded = catalogTicket.vatIncluded !== false;
      const ticketVatRate =
        typeof catalogTicket.vatRate === 'number' ? Math.max(0, catalogTicket.vatRate) : 5;

      authoritativeItems.push({
        id: String(rawItem.id || `ci-${Date.now()}-${ticketTypeId}`),
        eventId: catalogTicket.eventId || String(rawItem.eventId || ''),
        eventName: String(rawItem.eventName || 'Formula 1 Grand Prix'),
        circuit: String(rawItem.circuit || 'Yas Marina Circuit'),
        dates: String(rawItem.dates || '3-Day Package'),
        ticketTypeId: catalogTicket.id,
        ticketName: catalogTicket.name,
        category: catalogTicket.category,
        raceDay: catalogTicket.raceDay,
        section: catalogTicket.section,
        seatDetails: rawItem.seatDetails,
        allocatedSeatIds: prevalidatedAllocatedSeatIds,
        allocatedSeats: prevalidatedAllocatedSeats,
        // Strictly use authoritative server price, never frontend unitPrice
        unitPrice: catalogTicket.price,
        fee: 0,
        vatIncluded: ticketVatIncluded,
        vatRate: ticketVatRate,
        quantity,
      });
    }

    // Authoritative Server-Side Pricing Calculation (USD) including VAT when vatIncluded === false
    const subtotal = authoritativeItems.reduce(
      (sum, item) => sum + item.unitPrice * item.quantity,
      0
    );
    const serviceFee = 0;
    const tax = Number(
      authoritativeItems
        .reduce((sum, item) => {
          if (!item.isAddon && item.vatIncluded === false && Number(item.vatRate || 0) > 0) {
            return sum + (item.unitPrice * item.quantity * Number(item.vatRate)) / 100;
          }
          return sum;
        }, 0)
        .toFixed(2)
    );

    let discount = 0;
    let verifiedDiscountCode: string | undefined;

    if (typeof discountCode === 'string' && discountCode.trim()) {
      const cleanCode = discountCode.trim().toUpperCase();
      const discRecord = paymentStore.discounts[cleanCode];
      if (
        discRecord &&
        discRecord.active &&
        subtotal >= discRecord.minSpend &&
        discRecord.usedCount < discRecord.maxUsage
      ) {
        if (discRecord.discountPercent && discRecord.discountPercent > 0) {
          discount = Number(((subtotal * discRecord.discountPercent) / 100).toFixed(2));
        } else if (discRecord.discountAmount && discRecord.discountAmount > 0) {
          discount = discRecord.discountAmount;
        }
        discount = Math.min(subtotal, Math.max(0, discount));
        verifiedDiscountCode = cleanCode;
      }
    }

    const total = Number(Math.max(0, subtotal + serviceFee + tax - discount).toFixed(2));
    const totalInCents = Math.round(total * 100);

    if (totalInCents < 50) {
      res.status(400).json({
        success: false,
        code: 'AMOUNT_TOO_SMALL',
        message: 'Order total must be at least $0.50 USD to process via Stripe.',
      });
      return;
    }

    // Verify Stripe configuration before mutating inventory (or roll back immediately on failure)
    const stripe = getStripeClient();
    const stripeDiag = getStripeDiagnostics();

    if (!stripe) {
      res.status(503).json({
        success: false,
        code: 'STRIPE_NOT_CONFIGURED',
        message: stripeDiag.diagnosticMessage,
      });
      return;
    }

    // Create or reuse 10-minute atomic inventory reservation on server
    const nowIso = new Date().toISOString();
    const reservationExpiresAt = new Date(Date.now() + RESERVATION_TTL_MS).toISOString();
    let reservation: ServerReservationRecord;

    if (reuseExistingServerHold && existingServerRes) {
      reservation = existingServerRes;
      reservation.expiresAt = reservationExpiresAt;
      reservation.items = authoritativeItems;
      reservation.total = total;
    } else {
      const resId =
        typeof clientReservationId === 'string' && clientReservationId.trim()
          ? clientReservationId.trim()
          : `res-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const circuitCode = (authoritativeItems[0]?.circuit || 'YAS')
        .replace(/[^A-Za-z]/g, '')
        .substring(0, 3)
        .toUpperCase() || 'YAS';
      const resRef =
        typeof clientReservationRef === 'string' && clientReservationRef.trim()
          ? clientReservationRef.trim()
          : `RES-${circuitCode}26-${Math.floor(10000 + Math.random() * 90000)}`;

      const shouldDeductServerStock = !clientStockAlreadyDeducted;
      if (shouldDeductServerStock) {
        for (const [tktId, qty] of requestedTicketTotals.entries()) {
          const tkt = paymentStore.tickets[tktId];
          if (tkt) {
            if (hasActiveSeatBlocks(tkt as unknown as TicketType)) {
              const held = allocateAndHoldSeatsOnTicket(tkt as unknown as TicketType, qty, {
                reservationId: resId,
                reservationReference: resRef,
                expiresAt: reservationExpiresAt,
                customerEmail,
              });
              if (held.success) {
                tkt.availableQuantity = held.updatedTicket.availableQuantity;
                tkt.capacity = held.updatedTicket.capacity;
                tkt.status = held.updatedTicket.status;
                tkt.seatBlocks = held.updatedTicket.seatBlocks;
                let offset = 0;
                for (const item of authoritativeItems) {
                  if (item.ticketTypeId === tktId && !item.isAddon) {
                    const slice = held.allocatedSeats.slice(offset, offset + item.quantity);
                    offset += item.quantity;
                    item.allocatedSeats = slice;
                    item.allocatedSeatIds = slice.map((s) => s.seatId);
                  }
                }
              }
            } else {
              tkt.availableQuantity = Math.max(0, tkt.availableQuantity - qty);
              tkt.status =
                tkt.availableQuantity <= 0
                  ? 'sold_out'
                  : tkt.availableQuantity < 30
                    ? 'low_inventory'
                    : 'available';
            }
            void syncTicketToFirestore(tkt);
          }
        }
      }

      reservation = {
        id: resId,
        reservationReference: resRef,
        customerId,
        customerEmail,
        eventId: authoritativeItems[0]?.eventId || '',
        items: authoritativeItems,
        total,
        currency: 'USD',
        status: 'active',
        createdAt: nowIso,
        expiresAt: reservationExpiresAt,
        stockDeductedOnServer: true,
      };
      paymentStore.reservations[resId] = reservation;
    }

    // Create Pending Order (status: 'pending_payment' — NOT confirmed until Stripe payment succeeds)
    const orderId = `ord-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const orderNumber = `MST-2026-${Math.floor(10000 + Math.random() * 90000)}`;

    const pendingOrder: ServerOrderRecord = {
      id: orderId,
      orderNumber,
      customerId,
      customerName,
      customerEmail,
      customerPhone,
      customerCountry,
      billingAddress: {
        street: String(customer?.billingAddress?.street || '').trim(),
        city: String(customer?.billingAddress?.city || '').trim(),
        postalCode: String(customer?.billingAddress?.postalCode || '').trim(),
        country: String(customer?.billingAddress?.country || customerCountry).trim(),
      },
      attendees: Array.isArray(customer?.attendees)
        ? customer.attendees.map((a: any) => ({
            fullName: String(a?.fullName || customerName).trim(),
            email: String(a?.email || customerEmail).trim(),
            ticketId: String(a?.ticketId || authoritativeItems[0]?.ticketTypeId || ''),
          }))
        : [
            {
              fullName: customerName,
              email: customerEmail,
              ticketId: authoritativeItems[0]?.ticketTypeId || '',
            },
          ],
      items: authoritativeItems,
      subtotal,
      serviceFee,
      tax,
      discount,
      discountCode: verifiedDiscountCode,
      total,
      currency: 'USD',
      status: 'pending_payment',
      paymentMethod: 'Stripe Hosted Checkout',
      reservationId: reservation.id,
      reservationReference: reservation.reservationReference,
      createdAt: nowIso,
      updatedAt: nowIso,
      isGuestOrder,
      tickets: [],
    };

    const appBaseUrl = resolveAppBaseUrl(req);
    const successUrl = `${appBaseUrl}/order-confirmed/${encodeURIComponent(orderId)}?session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = `${appBaseUrl}/checkout?status=cancelled&order_id=${encodeURIComponent(orderId)}&reservation_id=${encodeURIComponent(reservation.id)}`;

    // Build exact cent-accurate Stripe line_items so Stripe session total == totalInCents
    const totalQuantity = authoritativeItems.reduce((sum, i) => sum + i.quantity, 0);
    let remainingCentsToAllocate = totalInCents;

    const preDiscountGross = subtotal + tax;
    const stripeLineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = authoritativeItems.map(
      (item, idx) => {
        const isLast = idx === authoritativeItems.length - 1;
        const itemVatMultiplier =
          !item.isAddon && item.vatIncluded === false && Number(item.vatRate || 0) > 0
            ? 1 + Number(item.vatRate) / 100
            : 1;
        const rawLineCents = Math.round(item.unitPrice * itemVatMultiplier * 100) * item.quantity;
        const discountRatio = preDiscountGross > 0 ? total / preDiscountGross : 1;
        const discountedLineCents = isLast
          ? remainingCentsToAllocate
          : Math.max(item.quantity, Math.round(rawLineCents * discountRatio));
        const unitAmountCents = Math.max(1, Math.round(discountedLineCents / item.quantity));
        remainingCentsToAllocate = Math.max(0, remainingCentsToAllocate - unitAmountCents * item.quantity);

        const descParts = [
          `${item.eventName}${item.circuit ? ` (${item.circuit})` : ''}`,
          `${item.raceDay}${item.section ? ` · Section: ${item.section}` : ''}`,
        ];
        if (!item.isAddon && item.vatIncluded === false && Number(item.vatRate || 0) > 0) {
          descParts.push(`Includes +${item.vatRate}% VAT`);
        }
        if (verifiedDiscountCode && discount > 0) {
          descParts.push(`Promo ${verifiedDiscountCode} applied (-$${discount})`);
        }

        return {
          quantity: item.quantity,
          price_data: {
            currency: 'usd',
            unit_amount: unitAmountCents,
            product_data: {
              name: `${item.ticketName} — ${item.eventName}`,
              description: descParts.join(' | '),
              metadata: {
                ticketTypeId: item.ticketTypeId,
                eventId: item.eventId,
                raceDay: item.raceDay,
                section: item.section,
              },
            },
          },
        };
      }
    );

    const sessionMetadata: Record<string, string> = {
      orderId,
      orderNumber,
      reservationId: reservation.id,
      reservationReference: reservation.reservationReference,
      eventId: String(authoritativeItems[0]?.eventId || '').slice(0, 100),
      eventName: String(authoritativeItems[0]?.eventName || '').slice(0, 200),
      ticketIds: authoritativeItems
        .map((i) => i.ticketTypeId)
        .join(',')
        .slice(0, 450),
      quantities: authoritativeItems
        .map((i) => `${i.ticketTypeId}:${i.quantity}`)
        .join(',')
        .slice(0, 450),
      totalQuantity: String(totalQuantity),
      customerEmail: customerEmail.slice(0, 250),
      customerName: customerName.slice(0, 200),
      discountCode: verifiedDiscountCode || '',
    };

    try {
      // Stripe requires expires_at to be at least 30 minutes in the future
      const stripeExpiresAtUnix = Math.floor(Date.now() / 1000) + 30 * 60;

      const session = await stripe.checkout.sessions.create(
        {
          mode: 'payment',
          customer_email: customerEmail,
          client_reference_id: orderId,
          line_items: stripeLineItems,
          metadata: sessionMetadata,
          payment_intent_data: {
            description: `MastroTickets Order ${orderNumber} (${authoritativeItems[0]?.eventName || 'Event'})`,
            metadata: sessionMetadata,
          },
          success_url: successUrl,
          cancel_url: cancelUrl,
          expires_at: stripeExpiresAtUnix,
        },
        idempotencyKey
          ? { idempotencyKey: `mastro_cs_${idempotencyKey.slice(0, 120)}` }
          : undefined
      );

      if (!session.url) {
        throw new Error('Stripe did not return a hosted Checkout Session URL.');
      }

      const sessionId = session.id;
      const sessionUrl = session.url;

      pendingOrder.stripeSessionId = sessionId;
      pendingOrder.paymentId = sessionId;
      paymentStore.orders[orderId] = pendingOrder;

      if (idempotencyKey) {
        paymentStore.checkoutIdempotency[idempotencyKey] = {
          idempotencyKey,
          orderId,
          orderNumber,
          reservationId: reservation.id,
          sessionId,
          sessionUrl,
          createdAt: nowIso,
          expiresAt: reservation.expiresAt,
        };
      }

      savePaymentStoreToDisk();
      void syncReservationToFirestore(reservation);
      void syncOrderToFirestore(pendingOrder);

      res.json({
        success: true,
        sessionId,
        sessionUrl,
        order: pendingOrder,
        reservation,
      });
    } catch (err: any) {
      // Phase 4: If Stripe session creation fails, release the reservation immediately!
      releaseServerReservationHold(reservation.id, 'released');
      delete paymentStore.orders[orderId];
      savePaymentStoreToDisk();

      console.error('[Stripe Checkout Session Error]:', {
        type: err?.type,
        code: err?.code,
        statusCode: err?.statusCode,
        message: err?.message,
      });

      const status =
        typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;

      res.status(status).json({
        success: false,
        code: err?.code || 'STRIPE_SESSION_CREATION_FAILED',
        message:
          err?.message ||
          'Unable to initialize Stripe Checkout session. Your ticket reservation has been released; please try again.',
      });
    }
  };

  app.post('/api/stripe/create-checkout-session', createCheckoutSessionHandler);
  app.post('/api/v1/checkout/create-session', createCheckoutSessionHandler);

  // Verify Checkout Session & Order Status from Backend (Phase 7: Never assume payment succeeded from URL alone)
  const verifyCheckoutSessionHandler: express.RequestHandler = async (req, res) => {
    cleanupExpiredServerReservations();

    const sessionId =
      typeof req.query.session_id === 'string' ? req.query.session_id.trim() : '';
    const orderId =
      typeof req.query.order_id === 'string' ? req.query.order_id.trim() : '';

    let order = findOrderByStripeReferences({
      orderId: orderId || null,
      stripeSessionId: sessionId || null,
    });

    // If order isn't in memory yet, check Firestore
    if (!order && orderId && serverFirestoreDb) {
      try {
        const snap = await getDoc(doc(serverFirestoreDb, 'orders', orderId));
        if (snap.exists()) {
          order = snap.data() as ServerOrderRecord;
          paymentStore.orders[order.id] = order;
          savePaymentStoreToDisk();
        }
      } catch {
        // ignore
      }
    }

    const stripe = getStripeClient();
    let stripePaymentStatus: string | null = null;
    let stripeSessionStatus: string | null = null;

    // If Stripe is configured and we have a sessionId, verify directly with Stripe API
    if (stripe && sessionId && sessionId.startsWith('cs_')) {
      try {
        const session = await stripe.checkout.sessions.retrieve(sessionId, {
          expand: ['payment_intent'],
        });
        stripePaymentStatus = session.payment_status;
        stripeSessionStatus = session.status;

        const targetOrderId =
          order?.id || session.metadata?.orderId || session.client_reference_id || '';

        if (!order && targetOrderId && paymentStore.orders[targetOrderId]) {
          order = paymentStore.orders[targetOrderId];
        }

        const expandedPi =
          session.payment_intent && typeof session.payment_intent === 'object'
            ? (session.payment_intent as Stripe.PaymentIntent)
            : null;
        const piId =
          expandedPi?.id ||
          (typeof session.payment_intent === 'string' ? session.payment_intent : undefined);

        if (order) {
          if (session.payment_status === 'paid' && order.status !== 'confirmed') {
            order =
              (await finalizePaidOrderServerSide(order.id, {
                stripeSessionId: session.id,
                paymentIntentId: piId,
              })) || order;
          } else if (session.status === 'expired' && order.status === 'pending_payment') {
            order.status = 'expired';
            order.updatedAt = new Date().toISOString();
            if (order.reservationId) {
              releaseServerReservationHold(order.reservationId, 'expired');
            }
            savePaymentStoreToDisk();
            void syncOrderToFirestore(order);
          }
        }
      } catch (err: any) {
        console.warn('[Stripe Verify Session] Could not retrieve session from Stripe:', err?.message);
      }
    }

    if (!order) {
      res.status(404).json({
        success: false,
        verified: false,
        code: 'ORDER_NOT_FOUND',
        message: 'Order record was not found.',
      });
      return;
    }

    const isPaidAndConfirmed = order.status === 'confirmed' || order.status === 'paid';

    res.json({
      success: true,
      verified: isPaidAndConfirmed,
      status: order.status,
      paymentStatus: stripePaymentStatus || (isPaidAndConfirmed ? 'paid' : order.status),
      sessionStatus: stripeSessionStatus || (isPaidAndConfirmed ? 'complete' : 'open'),
      order,
    });
  };

  app.get('/api/stripe/verify-session', verifyCheckoutSessionHandler);
  app.get('/api/v1/checkout/verify-session', verifyCheckoutSessionHandler);

  // Cancel a pending checkout session and immediately release held inventory
  const cancelCheckoutSessionHandler: express.RequestHandler = async (req, res) => {
    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
    const reservationId =
      typeof req.body?.reservationId === 'string' ? req.body.reservationId.trim() : '';

    let releasedReservation = false;
    let cancelledOrder: ServerOrderRecord | null = null;

    if (orderId && paymentStore.orders[orderId]) {
      const ord = paymentStore.orders[orderId];
      if (ord.status === 'pending_payment') {
        ord.status = 'cancelled';
        ord.updatedAt = new Date().toISOString();
        ord.failureReason = 'Customer cancelled Stripe Checkout before completing payment.';
        cancelledOrder = ord;

        if (ord.reservationId) {
          releasedReservation = releaseServerReservationHold(ord.reservationId, 'cancelled');
        }

        // Expire open Stripe Checkout Session if possible
        const stripe = getStripeClient();
        if (stripe && ord.stripeSessionId && ord.stripeSessionId.startsWith('cs_')) {
          await stripe.checkout.sessions.expire(ord.stripeSessionId).catch(() => {});
        }

        savePaymentStoreToDisk();
        void syncOrderToFirestore(ord);
      }
    }

    if (!releasedReservation && reservationId) {
      releasedReservation = releaseServerReservationHold(reservationId, 'cancelled');
    }

    res.json({
      success: true,
      releasedReservation,
      orderStatus: cancelledOrder?.status || 'cancelled',
      message: 'Checkout cancelled and reserved ticket inventory has been released.',
    });
  };

  app.post('/api/stripe/cancel-checkout', cancelCheckoutSessionHandler);
  app.post('/api/v1/checkout/cancel', cancelCheckoutSessionHandler);

  // Retrieve authoritative server order by ID
  app.get('/api/orders/:orderId', (req, res) => {
    cleanupExpiredServerReservations();
    const orderId = String(req.params.orderId || '').trim();
    const order = paymentStore.orders[orderId];
    if (!order) {
      res.status(404).json({ success: false, message: 'Order not found.' });
      return;
    }
    res.json({
      success: true,
      order,
    });
  });

  // List all server-tracked orders & webhook logs for Admin Dashboard reconciliation
  app.get('/api/admin/stripe/orders', (_req, res) => {
    cleanupExpiredServerReservations();
    const ordersList = Object.values(paymentStore.orders).sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
    const webhooksList = Object.values(paymentStore.processedWebhookEvents).sort((a, b) =>
      (b.processedAt || '').localeCompare(a.processedAt || '')
    );
    res.json({
      success: true,
      stripeStatus: getStripeDiagnostics(),
      orders: ordersList,
      webhookEvents: webhooksList,
    });
  });

  // Admin Stripe Reconciliation Endpoint (Phase 9)
  app.post('/api/admin/stripe/reconcile', async (_req, res) => {
    const expiredCount = cleanupExpiredServerReservations();
    const stripe = getStripeClient();
    let reconciledPaid = 0;
    let reconciledExpired = 0;
    let checkedCount = 0;

    if (stripe) {
      for (const ord of Object.values(paymentStore.orders)) {
        if (
          ord.status === 'pending_payment' &&
          ord.stripeSessionId &&
          ord.stripeSessionId.startsWith('cs_')
        ) {
          checkedCount++;
          try {
            const session = await stripe.checkout.sessions.retrieve(ord.stripeSessionId);
            if (session.payment_status === 'paid') {
              await finalizePaidOrderServerSide(ord.id, {
                stripeSessionId: session.id,
                paymentIntentId:
                  typeof session.payment_intent === 'string'
                    ? session.payment_intent
                    : ord.paymentId,
              });
              reconciledPaid++;
            } else if (session.status === 'expired') {
              ord.status = 'expired';
              ord.updatedAt = new Date().toISOString();
              if (ord.reservationId) {
                releaseServerReservationHold(ord.reservationId, 'expired');
              }
              reconciledExpired++;
              void syncOrderToFirestore(ord);
            }
          } catch {
            // ignore individual session lookup errors
          }
        }
      }
      savePaymentStoreToDisk();
    }

    res.json({
      success: true,
      checkedCount,
      reconciledPaid,
      reconciledExpired: reconciledExpired + expiredCount,
      orders: Object.values(paymentStore.orders).sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || '')
      ),
      message: `Reconciliation complete: ${reconciledPaid} order(s) finalized as paid, ${reconciledExpired + expiredCount} expired hold(s) released.`,
    });
  });

  // Admin Stripe Refund Endpoint
  app.post('/api/admin/stripe/refund', async (req, res) => {
    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim()
        : 'Requested by customer';

    const order = paymentStore.orders[orderId];
    const stripe = getStripeClient();

    let stripeRefundId: string | null = null;
    if (stripe && order?.paymentId && order.paymentId.startsWith('pi_')) {
      try {
        const refund = await stripe.refunds.create({
          payment_intent: order.paymentId,
          reason: 'requested_by_customer',
          metadata: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            adminReason: reason.slice(0, 200),
          },
        });
        stripeRefundId = refund.id;
      } catch (err: any) {
        res.status(400).json({
          success: false,
          message: `Stripe refund failed: ${err?.message || 'Unable to process refund with Stripe.'}`,
        });
        return;
      }
    }

    if (order && order.status !== 'refunded') {
      order.status = 'refunded';
      order.updatedAt = new Date().toISOString();
      order.tickets = (order.tickets || []).map((t) => ({
        ...t,
        status: 'refunded',
        voidReason: `Refunded: ${reason}`,
      }));

      for (const item of order.items) {
        if (item.isAddon) continue;
        const tkt = paymentStore.tickets[item.ticketTypeId];
        if (tkt) {
          const restocked = releaseSoldSeatsOnTicketForRefund(tkt as unknown as TicketType, {
            orderId: order.id,
            orderNumber: order.orderNumber,
            fallbackQuantityToRestore: item.quantity,
          });
          tkt.availableQuantity = restocked.updatedTicket.availableQuantity;
          tkt.capacity = restocked.updatedTicket.capacity;
          tkt.status = restocked.updatedTicket.status;
          if (restocked.updatedTicket.seatBlocks) {
            tkt.seatBlocks = restocked.updatedTicket.seatBlocks;
          }
          void syncTicketToFirestore(tkt);
        }
      }

      savePaymentStoreToDisk();
      void syncOrderToFirestore(order);
    }

    res.json({
      success: true,
      stripeRefundId,
      order,
      message: stripeRefundId
        ? `Refund (${stripeRefundId}) processed via Stripe and inventory restocked.`
        : 'Order marked refunded and inventory restocked.',
    });
  });

  // Legacy PaymentIntent endpoint hardened for backward compatibility
  app.post('/api/stripe/create-payment-intent', async (req, res) => {
    try {
      const { amount, currency = 'usd', metadata } = req.body || {};
      const stripe = getStripeClient();
      const diag = getStripeDiagnostics();
      if (!stripe) {
        res.status(503).json({
          success: false,
          code: 'STRIPE_NOT_CONFIGURED',
          message: diag.diagnosticMessage,
        });
        return;
      }

      const amountInCents = Math.round(Number(amount));
      if (!Number.isFinite(amountInCents) || amountInCents < 50) {
        res.status(400).json({
          success: false,
          code: 'INVALID_AMOUNT',
          message: 'Payment amount must be at least 50 cents ($0.50 USD).',
        });
        return;
      }

      const paymentIntent = await stripe.paymentIntents.create({
        amount: amountInCents,
        currency: String(currency || 'usd').toLowerCase(),
        metadata: metadata || {},
        automatic_payment_methods: { enabled: true },
      });

      res.json({
        success: true,
        clientSecret: paymentIntent.client_secret,
        paymentIntentId: paymentIntent.id,
      });
    } catch (err: any) {
      console.error('Stripe payment intent creation error:', err?.message || err);
      res.status(err?.statusCode || 500).json({
        success: false,
        message: err?.message || 'Failed to create Stripe payment intent.',
      });
    }
  });

  // ==========================================================================
  // PHASE 8: RESEND EMAIL SERVICE ENDPOINTS
  // ==========================================================================

  app.get('/api/resend/status', (_req, res) => {
    const resend = getResendClient();
    res.json({ configured: Boolean(resend) });
  });

  app.post('/api/resend/send-email', async (req, res) => {
    try {
      const {
        to,
        subject,
        html,
        from = 'MastroTickets Bookings <tickets@mastrotickets.co>',
      } = req.body || {};
      const resend = getResendClient();
      if (!resend) {
        res.status(400).json({
          success: false,
          message:
            'Resend is not configured on the server. Please set RESEND_API_KEY in server secrets.',
        });
        return;
      }

      if (!to || !subject || !html) {
        res.status(400).json({
          success: false,
          message: 'Missing required email fields (to, subject, html).',
        });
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
      console.error('Resend email dispatch error:', err?.message || err);
      res.status(500).json({
        success: false,
        message: err?.message || 'Failed to send email via Resend.',
      });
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
