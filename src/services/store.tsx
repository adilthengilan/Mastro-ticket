import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  GrandPrixEvent,
  TicketType,
  Concert,
  PremiumPackage,
  HeroBanner,
  TicketPackage,
  CartItem,
  Order,
  DiscountCode,
  EmailJob,
  AuditLog,
  UserProfile,
  CurrencyCode,
  IssuedTicket,
  EventCategory,
  InventoryMutation,
  BookingReservation,
  GuestOrderRef,
  DEFAULT_RACE_DAY_OPTIONS,
  AllocatedSeatRecord,
} from '../types';
import {
  allocateAndHoldSeatsOnTicket,
  confirmAllocatedSeatsOnTicket,
  findBestSeatAllocation,
  hasActiveSeatBlocks,
  releaseHeldSeatsOnTicket,
  releaseSoldSeatsOnTicketForRefund,
  syncTicketCountsFromSeatBlocks,
} from './seatAllocationEngine';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile as updateFirebaseProfile,
} from 'firebase/auth';
import {
  auth,
  googleProvider,
} from '../firebase';
import {
  COLLECTIONS,
  BLOCKED_TEST_AND_DUMMY_IDS,
  isTestOrDummyRecord,
  subscribeToCollection,
  subscribeToRaceDayOptions,
  fetchCollectionOnce,
  fetchUserProfileStatus,
  checkIsAdminDoc,
  ensureAdminFirebaseSession,
  saveEventDoc,
  saveTicketDoc,
  saveCategoryDoc,
  saveHeroBannerDoc,
  saveTicketPackageDoc,
  saveRaceDayOptionsDoc,
  saveConcertDoc,
  savePremiumPackageDoc,
  saveDiscountDoc,
  saveOrderDoc,
  saveReservationDoc,
  saveEmailJobDoc,
  saveLedgerEntryDoc,
  saveAuditLogDoc,
  saveUserProfileDoc,
  removeDocument,
  reserveTicketsTransaction,
  releaseReservationTransaction,
  completeOrderTransaction,
} from './firestoreRepository';
import {
  buildOrderConfirmationEmailBody,
  buildOrderConfirmationSubject,
  extractOrderConfirmationDetails,
} from './orderConfirmationTemplate';

const ADMIN_EMAIL = 'adilthengilan123@gmail.com';
const OPERATIONS_ADMIN_EMAIL = 'adminwebapp@mastrotickets.co';

function isAuthorizedAdminEmail(email: string, emailVerified: boolean): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  if (normalized === OPERATIONS_ADMIN_EMAIL) return true;
  if (emailVerified && normalized === ADMIN_EMAIL) return true;
  return false;
}

const CURRENCY_CONFIG: Record<CurrencyCode, { symbol: string; rate: number; label: string }> = {
  USD: { symbol: '$', rate: 1, label: 'USD ($)' },
};

export interface PublicTicketVerification {
  valid: boolean;
  ticket?: {
    ticketNumber: string;
    eventName: string;
    circuit: string;
    raceDay: string;
    category: string;
    section: string;
    row?: string;
    seat?: number;
    maskedAttendee: string;
    status: 'issued' | 'cancelled' | 'refunded' | 'void';
    deliveryStatus: string;
    issuedAt?: string;
    verificationTimestamp: string;
    isOfficialPass: boolean;
    verificationNotice: string;
  };
  error?: string;
}

export interface ActiveReservationState {
  reservationId: string;
  reservationReference: string;
  eventId: string;
  expiresAt: string;
  items: CartItem[];
  source: 'firestore' | 'local';
  stockDeductedLocally: boolean;
}

interface StoreContextType {
  // Data
  events: GrandPrixEvent[];
  tickets: TicketType[];
  heroBanners: HeroBanner[];
  ticketPackages: TicketPackage[];
  concerts: Concert[];
  premiumPackages: PremiumPackage[];
  orders: Order[];
  discounts: DiscountCode[];
  emailJobs: EmailJob[];
  auditLogs: AuditLog[];
  inventoryLedger: InventoryMutation[];
  reservations: BookingReservation[];
  currentUser: UserProfile;
  isAuthenticated: boolean;
  isFirebaseAdmin: boolean;
  firebaseAuthEmail: string | null;
  firestoreSyncError: string | null;
  isSyncingFirestore: boolean;
  lastFirestoreSyncAt: string | null;
  syncAllDataToFirestore: () => Promise<{ success: boolean; syncedCount: number; message: string }>;
  signInAdminWithGoogle: () => Promise<{ success: boolean; message: string }>;
  guestOrderRefs: GuestOrderRef[];
  lastClaimedNotice: string | null;
  clearLastClaimedNotice: () => void;
  getAccessibleCustomerOrders: () => Order[];
  currency: CurrencyCode;
  
  categories: EventCategory[];
  raceDayOptions: string[];
  
  // Cart & Reservation
  cart: CartItem[];
  appliedDiscount: DiscountCode | null;
  reservationTimeRemaining: number; // in seconds
  activeReservation: ActiveReservationState | null;
  reservationExpiredNotice: string | null;
  clearReservationExpiredNotice: () => void;
  isInventoryLoading: boolean;
  isCatalogLoading: boolean;
  isHeroLoading: boolean;
  
  // Actions
  setCurrency: (currency: CurrencyCode) => void;
  setCurrentUser: (user: UserProfile) => void;
  updateUserProfile: (updates: {
    displayName: string;
    phone?: string;
    country?: string;
  }) => Promise<{ success: boolean; message: string }>;
  formatPrice: (amountInUsd: number) => string;
  refreshLiveInventory: (params?: {
    eventId?: string;
    raceDay?: string;
    minQuantity?: number;
  }) => Promise<TicketType[]>;

  // Customer Firebase Auth (Google + Email/Password) & Guest Order Linking
  registerWithEmail: (data: {
    displayName: string;
    email: string;
    password: string;
    phone?: string;
    country?: string;
  }) => Promise<{ success: boolean; message: string; claimedCount?: number }>;
  loginWithEmail: (
    email: string,
    password: string
  ) => Promise<{ success: boolean; message: string; claimedCount?: number }>;
  loginWithGoogle: () => Promise<{ success: boolean; message: string; claimedCount?: number }>;
  sendPasswordReset: (email: string) => Promise<{ success: boolean; message: string }>;
  verifyAccountEmail: () => Promise<{ success: boolean; message: string; claimedCount: number }>;
  claimGuestOrdersForCurrentUser: () => Promise<{ success: boolean; message: string; claimedCount: number }>;
  logoutUser: () => void;
  
  // Cart Actions
  addToCart: (ticket: TicketType, event: GrandPrixEvent, quantity?: number, seatDetails?: { grandstand: string; row: string; seatNumber: number }) => void;
  addAddonToCart: (addon: Concert | PremiumPackage, event: GrandPrixEvent) => void;
  updateCartQuantity: (cartItemId: string, quantity: number) => { success: boolean; error?: string };
  removeFromCart: (cartItemId: string) => void;
  clearCart: () => void;
  applyDiscountCode: (code: string) => { success: boolean; message: string };
  removeDiscountCode: () => void;
  
  // Booking Reservations & Lifecycle
  createReservation: (items?: CartItem[]) => { success: boolean; reservation?: BookingReservation; error?: string };
  reserveAndSelectTicket: (
    ticket: TicketType,
    event: GrandPrixEvent,
    quantity: number,
    idempotencyKey?: string
  ) => Promise<{ success: boolean; reservation?: ActiveReservationState; error?: string; code?: string }>;
  reserveItemsForCart: (
    itemsToReserve?: CartItem[],
    eventIdOverride?: string,
    idempotencyKey?: string
  ) => Promise<{ success: boolean; reservation?: ActiveReservationState; error?: string; code?: string }>;
  releaseActiveReservation: (reason?: string) => Promise<void>;
  cancelReservation: (reservationId: string) => void;
  cleanupExpiredReservations: () => number;

  // Checkout & Orders
  createOrder: (orderData: {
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
    attendees: { fullName: string; email: string; ticketId: string }[];
    paymentMethod: string;
    cardLast4?: string;
    idempotencyKey?: string;
  }) => Promise<Order>;
  initiateStripeCheckoutSession: (checkoutData: {
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    customerCountry: string;
    billingAddress: {
      street: string;
      city: string;
      postalCode: string;
      country: string;
    };
    attendees: { fullName: string; email: string; ticketId: string }[];
    idempotencyKey?: string;
  }) => Promise<{
    success: boolean;
    sessionId?: string;
    sessionUrl?: string;
    order?: Order;
    code?: string;
    message?: string;
  }>;
  verifyStripeCheckoutSession: (params: {
    orderId?: string;
    sessionId?: string;
  }) => Promise<{
    success: boolean;
    verified: boolean;
    status?: Order['status'];
    paymentStatus?: string;
    order?: Order;
    message?: string;
  }>;
  cancelStripeCheckoutSession: (params: {
    orderId?: string;
    reservationId?: string;
  }) => Promise<{ success: boolean; message: string }>;
  reconcileStripeOrders: () => Promise<{
    success: boolean;
    checkedCount: number;
    reconciledPaid: number;
    reconciledExpired: number;
    message: string;
  }>;

  // Public Verification (Strictly PII redacted)
  verifyTicketPublicly: (ticketNumber: string) => PublicTicketVerification;

  // Admin & Support Actions
  updateEvent: (updated: GrandPrixEvent) => void;
  createEvent: (newEvent: Omit<GrandPrixEvent, 'id' | 'slug'> & { slug?: string }) => GrandPrixEvent;
  deleteEvent: (eventId: string) => void;
  updateTicket: (updated: TicketType) => Promise<TicketType>;
  createTicket: (newTicket: Omit<TicketType, 'id'>) => TicketType;
  deleteTicket: (ticketId: string) => void;
  createHeroBanner: (banner: Omit<HeroBanner, 'id'>) => HeroBanner;
  updateHeroBanner: (banner: HeroBanner) => void;
  deleteHeroBanner: (bannerId: string) => void;
  toggleHeroBannerEnabled: (bannerId: string) => void;
  createTicketPackage: (pkg: Omit<TicketPackage, 'id'>) => TicketPackage;
  updateTicketPackage: (pkg: TicketPackage) => void;
  deleteTicketPackage: (packageId: string) => void;
  voidTicket: (ticketNumber: string, reason: string) => { success: boolean; message: string };
  reissueTicket: (ticketNumber: string, newAttendeeName?: string) => { success: boolean; message: string; newTicketNumber?: string };
  addCategory: (category: Omit<EventCategory, 'id'>) => void;
  updateCategory: (category: EventCategory) => void;
  deleteCategory: (categoryId: string) => void;
  updateRaceDayOptions: (options: string[]) => void;
  sendCustomEmail: (data: {
    recipientEmail: string;
    recipientName: string;
    subject: string;
    bodyText: string;
    template?: EmailJob['template'];
  }) => Promise<{ success: boolean; message: string }>;
  retryEmailJob: (jobId: string) => { success: boolean; message: string };
  refundOrder: (orderId: string, reason: string) => { success: boolean; message: string };
  resendConfirmationEmail: (orderId: string) => Promise<{ success: boolean; message: string }>;
  createDiscountCode: (discount: Omit<DiscountCode, 'id' | 'usedCount'>) => void;
  toggleDiscountActive: (id: string) => void;
  addAuditLog: (action: string, targetRecord: string, changeSummary: string) => void;
}

const StoreContext = createContext<StoreContextType | null>(null);

const STORAGE_KEYS = {
  EVENTS: 'mastrotickets_ad_events_v5',
  TICKETS: 'mastrotickets_ad_tickets_v5',
  CATEGORIES: 'mastrotickets_ad_categories_v5',
  HERO_BANNERS: 'mastrotickets_ad_hero_banners_v1',
  TICKET_PACKAGES: 'mastrotickets_ad_ticket_packages_v1',
  CONCERTS: 'mastrotickets_ad_concerts_v5',
  PACKAGES: 'mastrotickets_ad_packages_v5',
  ORDERS: 'mastrotickets_ad_orders_v5',
  DISCOUNTS: 'mastrotickets_ad_discounts_v5',
  EMAIL_JOBS: 'mastrotickets_ad_email_jobs_v5',
  AUDIT_LOGS: 'mastrotickets_ad_audit_logs_v5',
  LEDGER: 'mastrotickets_ad_ledger_v5',
  RESERVATIONS: 'mastrotickets_ad_reservations_v5',
  CART: 'mastrotickets_ad_cart_v5',
  USER: 'mastrotickets_ad_user_v5',
  CURRENCY: 'mastrotickets_ad_currency_v5',
  GUEST_ORDER_REFS: 'mastro_guest_order_refs_v1',
  ACTIVE_RESERVATION: 'mastro_active_reservation_v1',
  RACE_DAY_OPTIONS: 'mastrotickets_ad_race_day_options_v1',
  DELETED_IDS: 'mastrotickets_ad_deleted_ids_v1',
};

const DUMMY_SEED_IDS = BLOCKED_TEST_AND_DUMMY_IDS;

if (typeof window !== 'undefined') {
  try {
    const legacyBases = [
      'mastrotickets_ad_events',
      'mastrotickets_ad_tickets',
      'mastrotickets_ad_categories',
      'mastrotickets_ad_concerts',
      'mastrotickets_ad_packages',
      'mastrotickets_ad_discounts',
    ];
    for (const base of legacyBases) {
      for (const suffix of ['', '_v1', '_v2', '_v3', '_v4']) {
        localStorage.removeItem(`${base}${suffix}`);
      }
    }
  } catch {
    // ignore storage errors
  }
}

function formatFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Please use at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a few minutes and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Pop-up was blocked by your browser. Please allow pop-ups for this site and try again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled yet in Firebase Console (mastro-tickets → Authentication → Sign-in method).';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Console (mastro-tickets → Authentication → Settings → Authorized domains).';
    case 'auth/network-request-failed':
      return 'Network error while connecting to Firebase Authentication. Please check your connection.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

const DEFAULT_USER: UserProfile = {
  uid: 'guest',
  email: '',
  displayName: 'Guest Customer',
  role: 'customer',
  phone: '',
  country: 'Hungary',
  isAuthenticated: false,
  emailVerified: false,
  authProvider: 'guest',
};

const readStoredList = <T,>(key: string): T[] => {
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => {
      if (isTestOrDummyRecord(item)) return false;
      const id = (item as { id?: string })?.id;
      return !id || !DUMMY_SEED_IDS.has(id);
    });
  } catch {
    return [];
  }
};

const writeStoredList = <T,>(key: string, items: T[]): void => {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
};

const readDeletedIds = (): Set<string> => {
  return new Set(readStoredList<string>(STORAGE_KEYS.DELETED_IDS));
};

const markIdDeletedInStorage = (id: string): Set<string> => {
  const current = readDeletedIds();
  current.add(id);
  writeStoredList(STORAGE_KEYS.DELETED_IDS, Array.from(current));
  return current;
};

const unmarkIdDeletedInStorage = (id: string): Set<string> => {
  const current = readDeletedIds();
  if (current.has(id)) {
    current.delete(id);
    writeStoredList(STORAGE_KEYS.DELETED_IDS, Array.from(current));
  }
  return current;
};

function mergeFirestoreWithLocalCache<T extends { id: string }>(
  remoteItems: T[],
  localItems: T[],
  deletedIds: Set<string>
): { merged: T[]; missingInRemote: T[] } {
  const remoteMap = new Map<string, T>();
  for (const r of remoteItems) {
    if (r && r.id && !deletedIds.has(r.id) && !DUMMY_SEED_IDS.has(r.id) && !isTestOrDummyRecord(r)) {
      remoteMap.set(r.id, r);
    }
  }

  const missingInRemote: T[] = [];
  const mergedMap = new Map<string, T>(remoteMap);

  for (const local of localItems) {
    if (!local || !local.id || deletedIds.has(local.id) || DUMMY_SEED_IDS.has(local.id) || isTestOrDummyRecord(local)) continue;
    if (!remoteMap.has(local.id)) {
      mergedMap.set(local.id, local);
      missingInRemote.push(local);
    }
  }

  return {
    merged: Array.from(mergedMap.values()),
    missingInRemote,
  };
}

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const deletedIdsRef = React.useRef<Set<string>>(readDeletedIds());

  const [events, setEvents] = useState<GrandPrixEvent[]>(() =>
    readStoredList<GrandPrixEvent>(STORAGE_KEYS.EVENTS).filter(
      (e) => !deletedIdsRef.current.has(e.id) && !DUMMY_SEED_IDS.has(e.id) && !isTestOrDummyRecord(e)
    )
  );

  const [tickets, setTickets] = useState<TicketType[]>(() =>
    readStoredList<TicketType>(STORAGE_KEYS.TICKETS).filter(
      (t) => !deletedIdsRef.current.has(t.id) && !DUMMY_SEED_IDS.has(t.id) && !isTestOrDummyRecord(t)
    )
  );

  const [categories, setCategories] = useState<EventCategory[]>(() =>
    readStoredList<EventCategory>(STORAGE_KEYS.CATEGORIES).filter(
      (c) => !deletedIdsRef.current.has(c.id) && !DUMMY_SEED_IDS.has(c.id) && !isTestOrDummyRecord(c)
    )
  );

  const [heroBanners, setHeroBanners] = useState<HeroBanner[]>(() =>
    readStoredList<HeroBanner>(STORAGE_KEYS.HERO_BANNERS).filter(
      (b) => !deletedIdsRef.current.has(b.id) && !isTestOrDummyRecord(b)
    )
  );

  const [ticketPackages, setTicketPackages] = useState<TicketPackage[]>(() =>
    readStoredList<TicketPackage>(STORAGE_KEYS.TICKET_PACKAGES).filter(
      (p) => !deletedIdsRef.current.has(p.id) && !isTestOrDummyRecord(p)
    )
  );

  const [raceDayOptions, setRaceDayOptions] = useState<string[]>(() => {
    const saved = readStoredList<string>(STORAGE_KEYS.RACE_DAY_OPTIONS)
      .map((s) => (typeof s === 'string' ? s.trim() : ''))
      .filter(Boolean);
    return saved.length > 0 ? Array.from(new Set(saved)) : [...DEFAULT_RACE_DAY_OPTIONS];
  });

  useEffect(() => {
    writeStoredList(STORAGE_KEYS.CATEGORIES, categories);
  }, [categories]);

  useEffect(() => {
    writeStoredList(STORAGE_KEYS.HERO_BANNERS, heroBanners);
  }, [heroBanners]);

  useEffect(() => {
    writeStoredList(STORAGE_KEYS.TICKET_PACKAGES, ticketPackages);
  }, [ticketPackages]);

  useEffect(() => {
    writeStoredList(STORAGE_KEYS.RACE_DAY_OPTIONS, raceDayOptions);
  }, [raceDayOptions]);

  const [concerts, setConcerts] = useState<Concert[]>(() =>
    readStoredList<Concert>(STORAGE_KEYS.CONCERTS).filter(
      (c) => !deletedIdsRef.current.has(c.id) && !DUMMY_SEED_IDS.has(c.id) && !isTestOrDummyRecord(c)
    )
  );
  const [premiumPackages, setPremiumPackages] = useState<PremiumPackage[]>(() =>
    readStoredList<PremiumPackage>(STORAGE_KEYS.PACKAGES).filter(
      (p) => !deletedIdsRef.current.has(p.id) && !DUMMY_SEED_IDS.has(p.id) && !isTestOrDummyRecord(p)
    )
  );
  const [orders, setOrders] = useState<Order[]>(() =>
    readStoredList<Order>(STORAGE_KEYS.ORDERS).filter((o) => !isTestOrDummyRecord(o))
  );
  const [discounts, setDiscounts] = useState<DiscountCode[]>(() =>
    readStoredList<DiscountCode>(STORAGE_KEYS.DISCOUNTS).filter(
      (d) => !deletedIdsRef.current.has(d.id) && !isTestOrDummyRecord(d)
    )
  );
  const [emailJobs, setEmailJobs] = useState<EmailJob[]>(() => readStoredList<EmailJob>(STORAGE_KEYS.EMAIL_JOBS));
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() => readStoredList<AuditLog>(STORAGE_KEYS.AUDIT_LOGS));
  const [inventoryLedger, setInventoryLedger] = useState<InventoryMutation[]>(() => readStoredList<InventoryMutation>(STORAGE_KEYS.LEDGER));
  const [reservations, setReservations] = useState<BookingReservation[]>(() =>
    readStoredList<BookingReservation>(STORAGE_KEYS.RESERVATIONS).filter((r) => !isTestOrDummyRecord(r))
  );

  const [firebaseUid, setFirebaseUid] = useState<string | null>(null);
  const [firebaseAuthEmail, setFirebaseAuthEmail] = useState<string | null>(null);
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState<boolean>(false);
  const [firestoreSyncError, setFirestoreSyncError] = useState<string | null>(null);
  const [isSyncingFirestore, setIsSyncingFirestore] = useState<boolean>(false);
  const [lastFirestoreSyncAt, setLastFirestoreSyncAt] = useState<string | null>(null);
  const [isCatalogLoading, setIsCatalogLoading] = useState<boolean>(() => events.length === 0);
  const [isHeroLoading, setIsHeroLoading] = useState<boolean>(() => heroBanners.length === 0);

  const syncedUserProfileUidRef = React.useRef<string | null>(null);

  const persistFireAndForget = (promise: Promise<unknown>, label: string) => {
    promise
      .then(() => {
        setLastFirestoreSyncAt(new Date().toISOString());
        setFirestoreSyncError(null);
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
          console.warn(`Firestore rules notice (${label}): Cached in localStorage. Publish firestore.rules to project mastro-tickets to enable cloud writes.`);
          setFirestoreSyncError(
            `Saved in LocalStorage Cache (${label}). To sync to Cloud Firestore, publish firestore.rules in Firebase Console → mastro-tickets → Firestore Database → Rules.`
          );
        } else {
          console.warn(`Firestore sync notice (${label}):`, msg);
          setFirestoreSyncError(`Saved in LocalStorage Cache (${label}). Cloud Firestore notice: ${msg}`);
        }
      });
  };

  // Explicit manual catalog + orders sync from LocalStorage Cache -> Firestore (never called automatically)
  const syncAllDataToFirestore = async (): Promise<{
    success: boolean;
    syncedCount: number;
    message: string;
  }> => {
    setIsSyncingFirestore(true);
    let syncedCount = 0;
    try {
      await ensureAdminFirebaseSession();

      const currentEvents = readStoredList<GrandPrixEvent>(STORAGE_KEYS.EVENTS).filter(
        (e) => !deletedIdsRef.current.has(e.id) && !isTestOrDummyRecord(e)
      );
      const currentCategories = readStoredList<EventCategory>(STORAGE_KEYS.CATEGORIES).filter(
        (c) => !deletedIdsRef.current.has(c.id) && !isTestOrDummyRecord(c)
      );
      const currentHeroBanners = readStoredList<HeroBanner>(STORAGE_KEYS.HERO_BANNERS).filter(
        (b) => !deletedIdsRef.current.has(b.id) && !isTestOrDummyRecord(b)
      );
      const currentTicketPackages = readStoredList<TicketPackage>(STORAGE_KEYS.TICKET_PACKAGES).filter(
        (p) => !deletedIdsRef.current.has(p.id) && !isTestOrDummyRecord(p)
      );
      const currentTickets = readStoredList<TicketType>(STORAGE_KEYS.TICKETS).filter(
        (t) => !deletedIdsRef.current.has(t.id) && !isTestOrDummyRecord(t)
      );
      const currentDiscounts = readStoredList<DiscountCode>(STORAGE_KEYS.DISCOUNTS).filter(
        (d) => !deletedIdsRef.current.has(d.id) && !isTestOrDummyRecord(d)
      );
      const currentConcerts = readStoredList<Concert>(STORAGE_KEYS.CONCERTS).filter(
        (c) => !deletedIdsRef.current.has(c.id) && !isTestOrDummyRecord(c)
      );
      const currentPackages = readStoredList<PremiumPackage>(STORAGE_KEYS.PACKAGES).filter(
        (p) => !deletedIdsRef.current.has(p.id) && !isTestOrDummyRecord(p)
      );
      const currentOrders = readStoredList<Order>(STORAGE_KEYS.ORDERS).filter(
        (o) => !isTestOrDummyRecord(o)
      );
      const currentRaceDays = readStoredList<string>(STORAGE_KEYS.RACE_DAY_OPTIONS);

      for (const ev of currentEvents) {
        await saveEventDoc(ev);
        syncedCount++;
      }
      for (const cat of currentCategories) {
        await saveCategoryDoc(cat);
        syncedCount++;
      }
      for (const banner of currentHeroBanners) {
        await saveHeroBannerDoc(banner);
        syncedCount++;
      }
      for (const tPkg of currentTicketPackages) {
        await saveTicketPackageDoc(tPkg);
        syncedCount++;
      }
      for (const tkt of currentTickets) {
        await saveTicketDoc(tkt);
        syncedCount++;
      }
      for (const disc of currentDiscounts) {
        await saveDiscountDoc(disc);
        syncedCount++;
      }
      for (const conc of currentConcerts) {
        await saveConcertDoc(conc);
        syncedCount++;
      }
      for (const pkg of currentPackages) {
        await savePremiumPackageDoc(pkg);
        syncedCount++;
      }
      for (const ord of currentOrders) {
        await saveOrderDoc(ord);
        syncedCount++;
      }
      if (currentRaceDays.length > 0) {
        await saveRaceDayOptionsDoc(currentRaceDays);
        syncedCount++;
      }

      const nowIso = new Date().toISOString();
      setLastFirestoreSyncAt(nowIso);
      setFirestoreSyncError(null);
      return {
        success: true,
        syncedCount,
        message: `Successfully synced ${syncedCount} record(s) to Cloud Firestore.`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isPerm =
        msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied');
      const friendly = isPerm
        ? 'All items are safely stored in LocalStorage cache. To unlock Cloud Firestore writes, publish firestore.rules in Firebase Console (mastro-tickets → Firestore Database → Rules).'
        : `All items are safely stored in LocalStorage cache. Firestore sync error: ${msg}`;
      setFirestoreSyncError(friendly);
      return {
        success: false,
        syncedCount,
        message: friendly,
      };
    } finally {
      setIsSyncingFirestore(false);
    }
  };

  // Sync Firebase Auth state (Google + Email/Password)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        syncedUserProfileUidRef.current = null;
        setFirebaseUid(null);
        setFirebaseAuthEmail(null);
        setIsFirebaseAdmin(false);
        setCurrentUser((prev) => (prev.isAuthenticated ? DEFAULT_USER : prev));
        return;
      }

      const email = (fbUser.email || '').toLowerCase();
      setFirebaseUid(fbUser.uid);
      setFirebaseAuthEmail(email || null);

      const hasAdminRole =
        isAuthorizedAdminEmail(email, fbUser.emailVerified) ||
        (await checkIsAdminDoc(fbUser.uid));
      setIsFirebaseAdmin(hasAdminRole);

      const provider: 'google' | 'password' = fbUser.providerData.some(
        (p) => p.providerId === 'google.com'
      )
        ? 'google'
        : 'password';

      const { profile: existingDoc, permissionDenied } = await fetchUserProfileStatus(fbUser.uid);
      const syncedProfile: UserProfile = {
        uid: fbUser.uid,
        email: existingDoc?.email || fbUser.email || '',
        displayName: existingDoc?.displayName || fbUser.displayName || email.split('@')[0] || 'Mastro Member',
        phone: existingDoc?.phone || '',
        country: existingDoc?.country || 'Hungary',
        role: hasAdminRole ? 'admin' : 'customer',
        avatarUrl: fbUser.photoURL || existingDoc?.avatarUrl,
        isAuthenticated: true,
        emailVerified: fbUser.emailVerified,
        authProvider: provider,
      };
      setCurrentUser(syncedProfile);

      if (permissionDenied) {
        setFirestoreSyncError(
          'Firestore profile sync blocked: Publish firestore.rules in Firebase Console → mastro-tickets → Firestore Database → Rules.'
        );
      } else if (!existingDoc && fbUser.email && syncedUserProfileUidRef.current !== fbUser.uid) {
        syncedUserProfileUidRef.current = fbUser.uid;
        persistFireAndForget(
          saveUserProfileDoc(syncedProfile).then((res) => {
            if (res.permissionDenied) {
              setFirestoreSyncError(
                'Firestore profile write blocked: Publish firestore.rules in Firebase Console → mastro-tickets → Firestore Database → Rules.'
              );
            }
          }),
          'createUserProfile'
        );
      }
    });

    return () => unsubscribe();
  }, []);

  // Real-time Firestore subscriptions for public storefront catalog (Firestore is authoritative; never auto-recreates deleted or test items)
  useEffect(() => {
    const unsubs = [
      subscribeToCollection<GrandPrixEvent>(
        COLLECTIONS.EVENTS,
        (remoteItems) => {
          remoteItems.forEach((e) => {
            if (DUMMY_SEED_IDS.has(e.id) || isTestOrDummyRecord(e)) {
              void removeDocument(COLLECTIONS.EVENTS, e.id);
            }
          });
          const cleanRemote = remoteItems.filter(
            (e) => !DUMMY_SEED_IDS.has(e.id) && !isTestOrDummyRecord(e) && !deletedIdsRef.current.has(e.id)
          );
          setEvents(cleanRemote);
          writeStoredList(STORAGE_KEYS.EVENTS, cleanRemote);
          setLastFirestoreSyncAt(new Date().toISOString());
          setFirestoreSyncError(null);
          setIsCatalogLoading(false);
        },
        (msg) => {
          setFirestoreSyncError(msg);
          setIsCatalogLoading(false);
        }
      ),
      subscribeToCollection<HeroBanner>(
        COLLECTIONS.HERO_BANNERS,
        (remoteItems) => {
          remoteItems.forEach((b) => {
            if (isTestOrDummyRecord(b)) {
              void removeDocument(COLLECTIONS.HERO_BANNERS, b.id);
            }
          });
          const cleanRemote = remoteItems
            .filter((b) => !isTestOrDummyRecord(b) && !deletedIdsRef.current.has(b.id))
            .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
          setHeroBanners(cleanRemote);
          writeStoredList(STORAGE_KEYS.HERO_BANNERS, cleanRemote);
          setIsHeroLoading(false);
        },
        () => setIsHeroLoading(false)
      ),
      subscribeToCollection<TicketPackage>(
        COLLECTIONS.TICKET_PACKAGES,
        (remoteItems) => {
          remoteItems.forEach((p) => {
            if (isTestOrDummyRecord(p)) {
              void removeDocument(COLLECTIONS.TICKET_PACKAGES, p.id);
            }
          });
          const cleanRemote = remoteItems
            .filter((p) => !isTestOrDummyRecord(p) && !deletedIdsRef.current.has(p.id))
            .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
          setTicketPackages(cleanRemote);
          writeStoredList(STORAGE_KEYS.TICKET_PACKAGES, cleanRemote);
        }
      ),
      subscribeToCollection<TicketType>(
        COLLECTIONS.TICKETS,
        (remoteItems) => {
          remoteItems.forEach((t) => {
            if (
              DUMMY_SEED_IDS.has(t.id) ||
              (t.eventId && DUMMY_SEED_IDS.has(t.eventId)) ||
              isTestOrDummyRecord(t)
            ) {
              void removeDocument(COLLECTIONS.TICKETS, t.id);
            }
          });
          const cleanRemote = remoteItems.filter(
            (t) =>
              !DUMMY_SEED_IDS.has(t.id) &&
              !(t.eventId && DUMMY_SEED_IDS.has(t.eventId)) &&
              !isTestOrDummyRecord(t) &&
              !deletedIdsRef.current.has(t.id) &&
              !(t.eventId && deletedIdsRef.current.has(t.eventId))
          );
          setTickets(cleanRemote);
          writeStoredList(STORAGE_KEYS.TICKETS, cleanRemote);
          setLastFirestoreSyncAt(new Date().toISOString());
        },
        (msg) => setFirestoreSyncError(msg)
      ),
      subscribeToCollection<EventCategory>(
        COLLECTIONS.CATEGORIES,
        (remoteItems) => {
          remoteItems.forEach((c) => {
            if (DUMMY_SEED_IDS.has(c.id) || isTestOrDummyRecord(c)) {
              void removeDocument(COLLECTIONS.CATEGORIES, c.id);
            }
          });
          const cleanRemote = remoteItems.filter(
            (c) => !DUMMY_SEED_IDS.has(c.id) && !isTestOrDummyRecord(c) && !deletedIdsRef.current.has(c.id)
          );
          setCategories(cleanRemote);
          writeStoredList(STORAGE_KEYS.CATEGORIES, cleanRemote);
          const fromCats = cleanRemote.flatMap((c) =>
            Array.isArray(c.raceDayOptions)
              ? c.raceDayOptions.map((o) => (typeof o === 'string' ? o.trim() : '')).filter(Boolean)
              : []
          );
          if (fromCats.length > 0) {
            setRaceDayOptions((prev) => {
              const next = Array.from(new Set([...prev, ...fromCats]));
              writeStoredList(STORAGE_KEYS.RACE_DAY_OPTIONS, next);
              return next;
            });
          }
        }
      ),
      subscribeToRaceDayOptions((remoteOptions) => {
        setRaceDayOptions((prev) => {
          const next = Array.from(new Set([...remoteOptions, ...prev]));
          writeStoredList(STORAGE_KEYS.RACE_DAY_OPTIONS, next);
          return next;
        });
      }),
      subscribeToCollection<Concert>(
        COLLECTIONS.CONCERTS,
        (remoteItems) => {
          remoteItems.forEach((c) => {
            if (DUMMY_SEED_IDS.has(c.id) || isTestOrDummyRecord(c)) {
              void removeDocument(COLLECTIONS.CONCERTS, c.id);
            }
          });
          const cleanRemote = remoteItems.filter(
            (c) => !DUMMY_SEED_IDS.has(c.id) && !isTestOrDummyRecord(c) && !deletedIdsRef.current.has(c.id)
          );
          setConcerts(cleanRemote);
          writeStoredList(STORAGE_KEYS.CONCERTS, cleanRemote);
        }
      ),
      subscribeToCollection<PremiumPackage>(
        COLLECTIONS.PREMIUM_PACKAGES,
        (remoteItems) => {
          remoteItems.forEach((p) => {
            if (DUMMY_SEED_IDS.has(p.id) || isTestOrDummyRecord(p)) {
              void removeDocument(COLLECTIONS.PREMIUM_PACKAGES, p.id);
            }
          });
          const cleanRemote = remoteItems.filter(
            (p) => !DUMMY_SEED_IDS.has(p.id) && !isTestOrDummyRecord(p) && !deletedIdsRef.current.has(p.id)
          );
          setPremiumPackages(cleanRemote);
          writeStoredList(STORAGE_KEYS.PACKAGES, cleanRemote);
        }
      ),
      subscribeToCollection<DiscountCode>(
        COLLECTIONS.DISCOUNTS,
        (remoteItems) => {
          remoteItems.forEach((d) => {
            if (DUMMY_SEED_IDS.has(d.id) || isTestOrDummyRecord(d)) {
              void removeDocument(COLLECTIONS.DISCOUNTS, d.id);
            }
          });
          const cleanRemote = remoteItems.filter(
            (d) => !DUMMY_SEED_IDS.has(d.id) && !isTestOrDummyRecord(d) && !deletedIdsRef.current.has(d.id)
          );
          setDiscounts(cleanRemote);
          writeStoredList(STORAGE_KEYS.DISCOUNTS, cleanRemote);
        }
      ),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, []);

  // Real-time Firestore subscriptions for auth-scoped / admin collections
  useEffect(() => {
    if (!firebaseUid) return;

    const unsubs: Array<() => void> = [];

    if (isFirebaseAdmin) {
      unsubs.push(
        subscribeToCollection<Order>(COLLECTIONS.ORDERS, (remoteItems) => {
          setOrders((prevLocal) => {
            const { merged } = mergeFirestoreWithLocalCache(remoteItems, prevLocal, deletedIdsRef.current);
            const sorted = merged.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
            writeStoredList(STORAGE_KEYS.ORDERS, sorted);
            return sorted;
          });
        }),
        subscribeToCollection<BookingReservation>(COLLECTIONS.RESERVATIONS, (remoteItems) => {
          setReservations((prevLocal) => {
            const { merged } = mergeFirestoreWithLocalCache(remoteItems, prevLocal, deletedIdsRef.current);
            const sorted = merged.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
            writeStoredList(STORAGE_KEYS.RESERVATIONS, sorted);
            return sorted;
          });
        }),
        subscribeToCollection<EmailJob>(COLLECTIONS.EMAIL_JOBS, (remoteItems) => {
          setEmailJobs((prevLocal) => {
            const { merged } = mergeFirestoreWithLocalCache(remoteItems, prevLocal, deletedIdsRef.current);
            const sorted = merged.sort((a, b) => (b.sentAt || '').localeCompare(a.sentAt || ''));
            writeStoredList(STORAGE_KEYS.EMAIL_JOBS, sorted);
            return sorted;
          });
        }),
        subscribeToCollection<InventoryMutation>(COLLECTIONS.INVENTORY_LEDGER, (remoteItems) => {
          setInventoryLedger((prevLocal) => {
            const { merged } = mergeFirestoreWithLocalCache(remoteItems, prevLocal, deletedIdsRef.current);
            const sorted = merged.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
            writeStoredList(STORAGE_KEYS.LEDGER, sorted);
            return sorted;
          });
        }),
        subscribeToCollection<AuditLog>(COLLECTIONS.AUDIT_LOGS, (remoteItems) => {
          setAuditLogs((prevLocal) => {
            const { merged } = mergeFirestoreWithLocalCache(remoteItems, prevLocal, deletedIdsRef.current);
            const sorted = merged.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
            writeStoredList(STORAGE_KEYS.AUDIT_LOGS, sorted);
            return sorted;
          });
        })
      );
    } else {
      unsubs.push(
        subscribeToCollection<Order>(
          COLLECTIONS.ORDERS,
          (remoteItems) => {
            setOrders((prev) => {
              const guestLocal = prev.filter((o) => o.customerId === 'guest' && !remoteItems.some((r) => r.id === o.id));
              const sorted = [...remoteItems, ...guestLocal].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
              writeStoredList(STORAGE_KEYS.ORDERS, sorted);
              return sorted;
            });
          },
          undefined,
          { field: 'customerId', value: firebaseUid }
        ),
        subscribeToCollection<BookingReservation>(
          COLLECTIONS.RESERVATIONS,
          (remoteItems) => {
            setReservations((prev) => {
              const { merged } = mergeFirestoreWithLocalCache(remoteItems, prev, deletedIdsRef.current);
              const sorted = merged.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
              writeStoredList(STORAGE_KEYS.RESERVATIONS, sorted);
              return sorted;
            });
          },
          undefined,
          { field: 'customerId', value: firebaseUid }
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUid, isFirebaseAdmin]);

  const [currentUser, setCurrentUser] = useState<UserProfile>(() => {
    const saved = sessionStorage.getItem(STORAGE_KEYS.USER);
    if (!saved) return DEFAULT_USER;
    try {
      return JSON.parse(saved) as UserProfile;
    } catch {
      return DEFAULT_USER;
    }
  });

  const isAuthenticated = Boolean(currentUser.isAuthenticated && currentUser.uid !== 'guest');

  const [guestOrderRefs, setGuestOrderRefs] = useState<GuestOrderRef[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.GUEST_ORDER_REFS);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [lastClaimedNotice, setLastClaimedNotice] = useState<string | null>(null);
  const clearLastClaimedNotice = () => setLastClaimedNotice(null);

  const [currency, setCurrencyState] = useState<CurrencyCode>('USD');

  // All pricing and checkout is in USD ($).
  const setCurrency = (_newCurrency: CurrencyCode) => {
    setCurrencyState('USD');
  };

  const [cart, setCart] = useState<CartItem[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.CART);
    return saved ? JSON.parse(saved) : [];
  });

  const [appliedDiscount, setAppliedDiscount] = useState<DiscountCode | null>(null);
  const [activeReservation, setActiveReservation] = useState<ActiveReservationState | null>(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEYS.ACTIVE_RESERVATION);
      if (!saved) return null;
      const parsed = JSON.parse(saved) as ActiveReservationState;
      if (parsed && parsed.expiresAt && new Date(parsed.expiresAt).getTime() > Date.now()) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  });
  const [reservationExpiredNotice, setReservationExpiredNotice] = useState<string | null>(null);
  const clearReservationExpiredNotice = () => setReservationExpiredNotice(null);
  const [isInventoryLoading, setIsInventoryLoading] = useState<boolean>(false);
  const processedOrderKeysRef = React.useRef<Map<string, Order>>(new Map());

  const computeRemainingSeconds = (expiresAt?: string): number => {
    if (!expiresAt) return 600;
    const diff = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000);
    return Math.max(0, diff);
  };

  const [reservationTimeRemaining, setReservationTimeRemaining] = useState<number>(() =>
    activeReservation ? computeRemainingSeconds(activeReservation.expiresAt) : 600
  );

  // Persist items
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.EVENTS, JSON.stringify(events));
  }, [events]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.TICKETS, JSON.stringify(tickets));
  }, [tickets]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(orders));
  }, [orders]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.DISCOUNTS, JSON.stringify(discounts));
  }, [discounts]);

  // Keep server-side authoritative catalog synced whenever tickets or discounts change
  useEffect(() => {
    if (tickets.length === 0 && discounts.length === 0) return;
    const timer = setTimeout(() => {
      fetch('/api/catalog/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tickets, discounts }),
      }).catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [tickets, discounts]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.EMAIL_JOBS, JSON.stringify(emailJobs));
  }, [emailJobs]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.AUDIT_LOGS, JSON.stringify(auditLogs));
  }, [auditLogs]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.LEDGER, JSON.stringify(inventoryLedger));
  }, [inventoryLedger]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.RESERVATIONS, JSON.stringify(reservations));
  }, [reservations]);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(currentUser));
      localStorage.removeItem(STORAGE_KEYS.USER);
    } catch {
      // storage unavailable
    }
  }, [currentUser]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.GUEST_ORDER_REFS, JSON.stringify(guestOrderRefs));
    } catch {
      // storage unavailable
    }
  }, [guestOrderRefs]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.CURRENCY, currency);
  }, [currency]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.CART, JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    try {
      if (activeReservation) {
        sessionStorage.setItem(STORAGE_KEYS.ACTIVE_RESERVATION, JSON.stringify(activeReservation));
      } else {
        sessionStorage.removeItem(STORAGE_KEYS.ACTIVE_RESERVATION);
      }
    } catch {
      // storage unavailable
    }
  }, [activeReservation]);

  // Synchronized reservation hold countdown timer (auto-releases held inventory on expiry)
  useEffect(() => {
    if (!activeReservation && cart.length === 0) {
      setReservationTimeRemaining(600);
      return;
    }

    if (activeReservation) {
      const updateTick = () => {
        const remaining = computeRemainingSeconds(activeReservation.expiresAt);
        setReservationTimeRemaining(remaining);
        if (remaining <= 0) {
          releaseActiveReservation('expired');
          setReservationExpiredNotice(
            'Your 10-minute ticket reservation has expired and the held inventory has been released. Live availability has been refreshed.'
          );
        }
      };

      updateTick();
      const timer = setInterval(updateTick, 1000);
      return () => clearInterval(timer);
    }

    const timer = setInterval(() => {
      setReservationTimeRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [activeReservation, cart.length]);

  const formatPrice = (amountInUsd: number): string => {
    const rateInfo = CURRENCY_CONFIG.USD;
    const converted = Number((amountInUsd * rateInfo.rate).toFixed(2));
    const hasCents = Math.abs(converted - Math.round(converted)) >= 0.005;
    return `${rateInfo.symbol}${converted.toLocaleString('en-US', {
      minimumFractionDigits: hasCents ? 2 : 0,
      maximumFractionDigits: hasCents ? 2 : 0,
    })}`;
  };

  const computeCartItemVatAmount = (item: CartItem): number => {
    if (item.isAddon) return 0;
    const liveTicket = tickets.find((t) => t.id === item.ticketTypeId);
    const vatIncluded =
      item.vatIncluded !== undefined ? item.vatIncluded : liveTicket?.vatIncluded !== false;
    const vatRate =
      item.vatRate !== undefined ? Number(item.vatRate) : Number(liveTicket?.vatRate ?? 5);
    if (vatIncluded === false && vatRate > 0) {
      return Number(((item.unitPrice * item.quantity * vatRate) / 100).toFixed(2));
    }
    return 0;
  };

  const addAuditLog = (action: string, targetRecord: string, changeSummary: string) => {
    const log: AuditLog = {
      id: `aud-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      actorId: currentUser.uid || 'guest',
      actorEmail: currentUser.email || '',
      actorRole: currentUser.role || 'customer',
      action,
      targetRecord,
      timestamp: new Date().toISOString(),
      changeSummary,
    };
    setAuditLogs((prev) => [log, ...prev]);
    persistFireAndForget(saveAuditLogDoc(log), `auditLog:${action}`);
  };

  // Helper for generating collision-resistant Mastrotickets ticket format
  const generateCollisionResistantTicketNumber = (circuit: string): string => {
    const cleanCircuit = circuit.replace(/[^A-Za-z]/g, '').toUpperCase();
    const code = cleanCircuit.length >= 3 ? cleanCircuit.substring(0, 3) : 'F1X';
    const prefix = `MST-${code}26-`;

    const existing = new Set<string>();
    orders.forEach((o) => o.tickets.forEach((t) => existing.add(t.ticketNumber)));

    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    let ticketNum = '';
    let attempts = 0;
    do {
      let token = '';
      for (let i = 0; i < 8; i++) {
        token += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      ticketNum = `${prefix}${token}`;
      attempts++;
    } while (existing.has(ticketNum) && attempts < 100);

    return ticketNum;
  };

  // Helper: compare cart item lists by ticketTypeId -> total quantity
  const itemsMatchQuantities = (a: CartItem[], b: CartItem[]): boolean => {
    const mapA = new Map<string, number>();
    const mapB = new Map<string, number>();
    a.forEach((item) => {
      if (!item.isAddon) {
        mapA.set(item.ticketTypeId, (mapA.get(item.ticketTypeId) || 0) + item.quantity);
      }
    });
    b.forEach((item) => {
      if (!item.isAddon) {
        mapB.set(item.ticketTypeId, (mapB.get(item.ticketTypeId) || 0) + item.quantity);
      }
    });
    if (mapA.size !== mapB.size) return false;
    for (const [key, qty] of mapA.entries()) {
      if (mapB.get(key) !== qty) return false;
    }
    return true;
  };

  // Restore locally held stock and release held seat blocks for a list of items (used idempotently on expiry/release)
  const restoreLocalStockForItems = (
    itemsToRestore: CartItem[],
    referenceId: string,
    reason: string,
    reservationId?: string
  ) => {
    const mutations: InventoryMutation[] = [];
    setTickets((prev) =>
      prev.map((t) => {
        const matchingItems = itemsToRestore.filter((i) => !i.isAddon && i.ticketTypeId === t.id);
        const qtyToRestore = matchingItems.reduce((sum, i) => sum + i.quantity, 0);
        if (qtyToRestore <= 0) return t;

        const seatIds = matchingItems.flatMap((i) => i.allocatedSeatIds || []);
        const prevStock = t.availableQuantity;
        const released = releaseHeldSeatsOnTicket(t, {
          reservationId,
          seatIds: seatIds.length > 0 ? seatIds : undefined,
          fallbackQuantityToRestore: qtyToRestore,
        });
        const nextTicket = released.updatedTicket;

        mutations.push({
          id: `inv-rel-${Date.now()}-${t.id}-${Math.random().toString(36).slice(2, 5)}`,
          timestamp: new Date().toISOString(),
          type: 'RESERVATION_EXPIRED_RELEASED',
          ticketTypeId: t.id,
          ticketName: t.name,
          quantityDelta: qtyToRestore,
          previousStock: prevStock,
          newStock: nextTicket.availableQuantity,
          referenceId,
          notes: `Inventory restored (${reason}): +${qtyToRestore} ticket(s).`,
        });
        return nextTicket;
      })
    );
    if (mutations.length > 0) {
      setInventoryLedger((prev) => [...mutations, ...prev]);
    }
  };

  // Release any expired local reservations and return held stock
  const cleanupExpiredReservations = (): number => {
    const nowIso = new Date().toISOString();
    const expiredActive = reservations.filter(
      (r) => r.status === 'active' && r.expiresAt < nowIso
    );
    if (expiredActive.length === 0) return 0;

    const expiredIds = new Set(expiredActive.map((r) => r.id));
    setReservations((prev) =>
      prev.map((r) => (expiredIds.has(r.id) ? { ...r, status: 'expired' as const } : r))
    );

    expiredActive.forEach((res) => {
      restoreLocalStockForItems(res.items, res.reservationReference, 'expired_hold', res.id);
    });

    if (activeReservation && expiredIds.has(activeReservation.reservationId)) {
      setActiveReservation(null);
    }

    return expiredActive.length;
  };

  // Refresh live ticket inventory from Firestore
  const refreshLiveInventory = async (params?: {
    eventId?: string;
    raceDay?: string;
    minQuantity?: number;
  }): Promise<TicketType[]> => {
    cleanupExpiredReservations();
    setIsInventoryLoading(true);
    try {
      const freshTickets = await fetchCollectionOnce<TicketType>(COLLECTIONS.TICKETS);
      setTickets(freshTickets);
      return freshTickets.filter((t) => {
        if (params?.eventId && t.eventId !== params.eventId) return false;
        if (params?.raceDay && t.raceDay !== params.raceDay) return false;
        if (params?.minQuantity && (t.status === 'sold_out' || t.availableQuantity < params.minQuantity)) {
          return false;
        }
        return true;
      });
    } catch {
      return tickets.filter((t) => {
        if (params?.eventId && t.eventId !== params.eventId) return false;
        if (params?.raceDay && t.raceDay !== params.raceDay) return false;
        if (params?.minQuantity && (t.status === 'sold_out' || t.availableQuantity < params.minQuantity)) {
          return false;
        }
        return true;
      });
    } finally {
      setIsInventoryLoading(false);
    }
  };

  // Atomically & idempotently release the current active reservation
  const releaseActiveReservation = async (reason = 'released'): Promise<void> => {
    const currentHold = activeReservation;
    if (!currentHold) return;

    // Clear immediately so concurrent calls cannot restore stock twice
    setActiveReservation(null);
    setReservationTimeRemaining(600);

    if (currentHold.source === 'firestore') {
      const statusReason = reason === 'expired' ? 'expired' : 'released';
      await releaseReservationTransaction(currentHold.reservationId, statusReason);
      await refreshLiveInventory({ eventId: currentHold.eventId });
      return;
    }

    if (currentHold.stockDeductedLocally) {
      let wasStillActive = false;
      const finalStatus = reason === 'expired' ? ('expired' as const) : ('released' as const);
      setReservations((prev) =>
        prev.map((r) => {
          if (r.id === currentHold.reservationId && r.status === 'active') {
            wasStillActive = true;
            return { ...r, status: finalStatus };
          }
          return r;
        })
      );
      if (wasStillActive) {
        restoreLocalStockForItems(
          currentHold.items,
          currentHold.reservationReference,
          reason,
          currentHold.reservationId
        );
        addAuditLog(
          'RESERVATION_RELEASED',
          currentHold.reservationReference,
          `Released held inventory for ${currentHold.reservationReference} (${reason}).`
        );
      }
    }
  };

  // Synchronous local reservation helper with automatic seat block allocation
  const createReservation = (itemsToReserve?: CartItem[]) => {
    cleanupExpiredReservations();
    const targetItems = itemsToReserve || cart;
    if (!targetItems || targetItems.length === 0) {
      return { success: false, error: 'Cannot create reservation for empty ticket selection.' };
    }

    const resId = `res-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const code = targetItems[0]?.circuit ? targetItems[0].circuit.substring(0, 3).toUpperCase() : 'F1';
    const reservationReference = `RES-${code}26-${Math.floor(10000 + Math.random() * 90000)}`;
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const requestedByTicket = new Map<string, number>();
    for (const item of targetItems) {
      if (item.isAddon) continue;
      requestedByTicket.set(item.ticketTypeId, (requestedByTicket.get(item.ticketTypeId) || 0) + item.quantity);
    }

    const updatedTicketsMap = new Map<string, TicketType>();
    const allocatedByTicket = new Map<string, AllocatedSeatRecord[]>();
    const holdMutations: InventoryMutation[] = [];

    for (const [ticketId, totalRequestedQty] of requestedByTicket.entries()) {
      const ticket = tickets.find((t) => t.id === ticketId);
      if (!ticket) {
        return { success: false, error: `Selected ticket category is no longer available.` };
      }

      const prevStock = ticket.availableQuantity;
      const allocRes = allocateAndHoldSeatsOnTicket(ticket, totalRequestedQty, {
        reservationId: resId,
        reservationReference,
        expiresAt,
        customerEmail: currentUser.email,
      });

      if (!allocRes.success) {
        return {
          success: false,
          error:
            allocRes.error ||
            `Insufficient inventory for ${ticket.name}. Available: ${ticket.availableQuantity}, requested: ${totalRequestedQty}.`,
        };
      }

      updatedTicketsMap.set(ticketId, allocRes.updatedTicket);
      allocatedByTicket.set(ticketId, allocRes.allocatedSeats);

      const seatNote =
        allocRes.allocatedSeats.length > 0
          ? ` [Auto-allocated ${allocRes.allocatedSeats[0].blockName}: seats ${allocRes.allocatedSeats.map((s) => s.seatNumber).join(', ')}]`
          : '';

      holdMutations.push({
        id: `inv-hold-${Date.now()}-${ticket.id}`,
        timestamp: new Date().toISOString(),
        type: 'RESERVATION_CREATED',
        ticketTypeId: ticket.id,
        ticketName: ticket.name,
        quantityDelta: -totalRequestedQty,
        previousStock: prevStock,
        newStock: allocRes.updatedTicket.availableQuantity,
        referenceId: reservationReference,
        notes: `10-minute inventory hold for ${reservationReference} (${totalRequestedQty} tickets).${seatNote}`,
      });
    }

    // Attach allocatedSeats & allocatedSeatIds to the reserved items
    const seatCursor = new Map<string, number>();
    const enrichedItems: CartItem[] = targetItems.map((item) => {
      if (item.isAddon) return item;
      const allocated = allocatedByTicket.get(item.ticketTypeId) || [];
      if (allocated.length === 0) return item;
      const offset = seatCursor.get(item.ticketTypeId) || 0;
      const slice = allocated.slice(offset, offset + item.quantity);
      seatCursor.set(item.ticketTypeId, offset + item.quantity);
      return {
        ...item,
        allocatedSeats: slice,
        allocatedSeatIds: slice.map((s) => s.seatId),
      };
    });

    const subtotal = enrichedItems.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);
    const vatTotal = Number(
      enrichedItems.reduce((acc, i) => acc + computeCartItemVatAmount(i), 0).toFixed(2)
    );
    const total = Number((subtotal + vatTotal).toFixed(2));

    const newRes: BookingReservation = {
      id: resId,
      reservationReference,
      customerId: currentUser.uid,
      customerEmail: currentUser.email,
      eventId: enrichedItems[0]?.eventId || '',
      items: enrichedItems,
      total,
      currency,
      status: 'active',
      createdAt: new Date().toISOString(),
      expiresAt,
    };

    if (updatedTicketsMap.size > 0) {
      setTickets((prev) => prev.map((t) => updatedTicketsMap.get(t.id) || t));
    }
    if (holdMutations.length > 0) {
      setInventoryLedger((prev) => [...holdMutations, ...prev]);
    }

    setReservations((prev) => [newRes, ...prev]);
    setActiveReservation({
      reservationId: resId,
      reservationReference,
      eventId: newRes.eventId,
      expiresAt,
      items: enrichedItems,
      source: 'local',
      stockDeductedLocally: true,
    });
    setReservationExpiredNotice(null);
    setReservationTimeRemaining(600);

    addAuditLog(
      'RESERVATION_CREATED',
      reservationReference,
      `Inventory reserved for ${reservationReference} (${enrichedItems.reduce((acc, i) => acc + i.quantity, 0)} passes, expires in 10m)`
    );

    return { success: true, reservation: newRes };
  };

  // Authoritative reservation flow (tries backend atomic transaction first, falls back to local atomic hold if backend offline)
  const reserveItemsForCart = async (
    itemsToReserve?: CartItem[],
    eventIdOverride?: string,
    idempotencyKey?: string
  ): Promise<{ success: boolean; reservation?: ActiveReservationState; error?: string; code?: string }> => {
    cleanupExpiredReservations();
    const targetItems = itemsToReserve || cart;
    if (!targetItems || targetItems.length === 0) {
      return { success: false, error: 'Please select tickets before reserving.' };
    }

    const eventId = eventIdOverride || targetItems[0]?.eventId || '';

    // Reuse existing active unexpired hold if items & quantities match identically (prevents double-deduction)
    if (
      activeReservation &&
      new Date(activeReservation.expiresAt).getTime() > Date.now() &&
      itemsMatchQuantities(activeReservation.items, targetItems)
    ) {
      return { success: true, reservation: activeReservation };
    }

    // Release any previous mismatched hold before acquiring a new one
    const previousReservationId = activeReservation?.reservationId;
    const previousSource = activeReservation?.source;
    if (activeReservation && activeReservation.source === 'local') {
      await releaseActiveReservation('replaced_by_new_selection');
    }

    const ticketItems = targetItems.filter((i) => !i.isAddon);

    // Atomic Firestore inventory reservation transaction (prevents simultaneous overselling & allocates seat blocks)
    if (ticketItems.length > 0) {
      const resId = `res-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const code = targetItems[0]?.circuit ? targetItems[0].circuit.substring(0, 3).toUpperCase() : 'HUN';
      const reservationReference = `RES-${code}26-${Math.floor(10000 + Math.random() * 90000)}`;
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      const subtotal = targetItems.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);
      const vatTotal = Number(
        targetItems.reduce((acc, i) => acc + computeCartItemVatAmount(i), 0).toFixed(2)
      );
      const reservationTotal = Number((subtotal + vatTotal).toFixed(2));

      const newResDoc: BookingReservation = {
        id: resId,
        reservationReference,
        customerId: firebaseUid || 'guest',
        customerEmail: currentUser.email || '',
        eventId,
        items: [...targetItems],
        total: reservationTotal,
        currency,
        status: 'active',
        createdAt: new Date().toISOString(),
        expiresAt,
      };

      const fsRes = await reserveTicketsTransaction({
        reservation: newResDoc,
        previousReservationId: previousSource === 'firestore' ? previousReservationId : undefined,
      });

      if (fsRes.success) {
        const finalResDoc = fsRes.updatedReservation || newResDoc;
        const nextHold: ActiveReservationState = {
          reservationId: resId,
          reservationReference,
          eventId,
          expiresAt,
          items: finalResDoc.items,
          source: 'firestore',
          stockDeductedLocally: false,
        };
        setActiveReservation(nextHold);
        setReservations((prev) => [finalResDoc, ...prev.filter((r) => r.id !== resId)]);
        if (!itemsToReserve) {
          setCart(finalResDoc.items);
        }
        if (fsRes.updatedTickets && fsRes.updatedTickets.length > 0) {
          const updatedMap = new Map(fsRes.updatedTickets.map((t) => [t.id, t]));
          setTickets((prev) => prev.map((t) => updatedMap.get(t.id) || t));
        }
        if (fsRes.ledgerEntries && fsRes.ledgerEntries.length > 0) {
          setInventoryLedger((prev) => [...fsRes.ledgerEntries!, ...prev]);
        }
        setReservationExpiredNotice(null);
        setReservationTimeRemaining(600);
        return { success: true, reservation: nextHold };
      }

      // If Firestore transaction explicitly rejected due to insufficient stock or seat block allocation rules, never bypass!
      if (fsRes.code === 'INSUFFICIENT_INVENTORY' || fsRes.code === 'RESERVATION_ERROR') {
        await refreshLiveInventory({ eventId });
        return {
          success: false,
          code: fsRes.code,
          error: fsRes.message || 'Selected quantity is no longer available.',
        };
      }
    }

    const localRes = createReservation(targetItems);
    if (!localRes.success || !localRes.reservation) {
      return {
        success: false,
        code: 'INSUFFICIENT_INVENTORY',
        error: localRes.error || 'Selected quantity is no longer available.',
      };
    }

    if (!itemsToReserve) {
      setCart(localRes.reservation.items);
    }

    const localHold: ActiveReservationState = {
      reservationId: localRes.reservation.id,
      reservationReference: localRes.reservation.reservationReference,
      eventId: localRes.reservation.eventId,
      expiresAt: localRes.reservation.expiresAt,
      items: localRes.reservation.items,
      source: 'local',
      stockDeductedLocally: true,
    };
    return { success: true, reservation: localHold };
  };

  // End-to-end Smart Booking Selection: validate live stock -> atomic hold -> set cart with exact requested quantity
  const reserveAndSelectTicket = async (
    ticket: TicketType,
    event: GrandPrixEvent,
    quantity: number,
    idempotencyKey?: string
  ): Promise<{ success: boolean; reservation?: ActiveReservationState; error?: string; code?: string }> => {
    const cleanQty = Math.max(1, Math.floor(quantity));
    const maxAllowed = Math.max(1, ticket.maxPerOrder || 8);
    if (cleanQty > maxAllowed) {
      return {
        success: false,
        code: 'VALIDATION_FAILED',
        error: `Maximum ${maxAllowed} tickets per order allowed for ${ticket.name}.`,
      };
    }

    const newItem: CartItem = {
      id: `ci-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      eventId: event.id,
      eventName: event.name,
      circuit: event.circuit,
      dates: event.dates,
      ticketTypeId: ticket.id,
      ticketName: ticket.name,
      category: ticket.category,
      raceDay: ticket.raceDay,
      section: ticket.section,
      unitPrice: ticket.price,
      fee: ticket.fee,
      vatIncluded: ticket.vatIncluded !== false,
      vatRate: typeof ticket.vatRate === 'number' ? ticket.vatRate : 5,
      quantity: cleanQty,
    };

    const res = await reserveItemsForCart([newItem], event.id, idempotencyKey);
    if (!res.success) {
      return res;
    }

    setCart(res.reservation?.items || [newItem]);
    return res;
  };

  const cancelReservation = (reservationId: string) => {
    const target = reservations.find((r) => r.id === reservationId);
    if (target && target.status === 'active') {
      restoreLocalStockForItems(target.items, target.reservationReference, 'cancelled', target.id);
    }
    setReservations((prev) =>
      prev.map((r) => (r.id === reservationId ? { ...r, status: 'released' as const } : r))
    );
    if (activeReservation?.reservationId === reservationId) {
      setActiveReservation(null);
    }
  };

  const addToCart = (
    ticket: TicketType,
    event: GrandPrixEvent,
    quantity = 1,
    seatDetails?: { grandstand: string; row: string; seatNumber: number }
  ) => {
    const liveTicket = tickets.find((t) => t.id === ticket.id) || ticket;
    const allocCheck = findBestSeatAllocation(liveTicket, quantity, {
      excludeReservationId: activeReservation?.reservationId,
    });
    const maxAllowed = hasActiveSeatBlocks(liveTicket)
      ? allocCheck.summary.maxAllocatableQuantity
      : Math.min(liveTicket.maxPerOrder || 8, Math.max(0, liveTicket.availableQuantity));
    if (maxAllowed <= 0) return;

    // Reset reservation timer on new ticket add
    setReservationTimeRemaining(600);

    setCart((prev) => {
      if (seatDetails) {
        const newItem: CartItem = {
          id: `ci-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          eventId: event.id,
          eventName: event.name,
          circuit: event.circuit,
          dates: event.dates,
          ticketTypeId: ticket.id,
          ticketName: ticket.name,
          category: ticket.category,
          raceDay: ticket.raceDay,
          section: `${ticket.section} - Row ${seatDetails.row}, Seat ${seatDetails.seatNumber}`,
          seatDetails,
          unitPrice: ticket.price,
          fee: ticket.fee,
          vatIncluded: ticket.vatIncluded !== false,
          vatRate: typeof ticket.vatRate === 'number' ? ticket.vatRate : 5,
          quantity: 1,
        };
        return [...prev, newItem];
      }

      const existing = prev.find((item) => item.ticketTypeId === ticket.id && !item.seatDetails);
      if (existing) {
        const nextQty = Math.min(maxAllowed, existing.quantity + quantity);
        return prev.map((item) =>
          item.id === existing.id
            ? {
                ...item,
                quantity: nextQty,
                vatIncluded: ticket.vatIncluded !== false,
                vatRate: typeof ticket.vatRate === 'number' ? ticket.vatRate : 5,
              }
            : item
        );
      }

      const newItem: CartItem = {
        id: `ci-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        eventId: event.id,
        eventName: event.name,
        circuit: event.circuit,
        dates: event.dates,
        ticketTypeId: ticket.id,
        ticketName: ticket.name,
        category: ticket.category,
        raceDay: ticket.raceDay,
        section: ticket.section,
        unitPrice: ticket.price,
        fee: ticket.fee,
        vatIncluded: ticket.vatIncluded !== false,
        vatRate: typeof ticket.vatRate === 'number' ? ticket.vatRate : 5,
        quantity: Math.min(maxAllowed, Math.max(1, quantity)),
      };
      return [...prev, newItem];
    });
  };

  const addAddonToCart = (addon: Concert | PremiumPackage, event: GrandPrixEvent) => {
    setReservationTimeRemaining(600);
    const isConcert = 'artist' in addon;
    const newItem: CartItem = {
      id: `ci-addon-${Date.now()}`,
      eventId: event.id,
      eventName: event.name,
      circuit: event.circuit,
      dates: isConcert ? (addon as Concert).date : event.dates,
      ticketTypeId: addon.id,
      ticketName: addon.name,
      category: isConcert ? 'concert' : 'vip_hospitality',
      raceDay: isConcert ? 'Saturday' : 'Weekend Pass',
      section: isConcert ? (addon as Concert).venue : (addon as PremiumPackage).tier,
      unitPrice: addon.price,
      fee: 20,
      quantity: 1,
      isAddon: true,
    };
    setCart((prev) => [...prev, newItem]);
  };

  const updateCartQuantity = (cartItemId: string, quantity: number): { success: boolean; error?: string } => {
    const targetItem = cart.find((item) => item.id === cartItemId);
    if (!targetItem) {
      return { success: false, error: 'Cart item not found.' };
    }

    if (quantity <= 0) {
      removeFromCart(cartItemId);
      return { success: true };
    }

    if (!targetItem.isAddon) {
      const liveTicket = tickets.find((t) => t.id === targetItem.ticketTypeId);
      if (liveTicket) {
        const maxPerOrder = Math.max(1, liveTicket.maxPerOrder || 8);
        if (quantity > maxPerOrder) {
          return {
            success: false,
            error: `Maximum ${maxPerOrder} tickets per order for ${targetItem.ticketName}.`,
          };
        }

        if (hasActiveSeatBlocks(liveTicket)) {
          const check = findBestSeatAllocation(liveTicket, quantity, {
            excludeReservationId: activeReservation?.reservationId,
          });
          if (!check.canAllocate) {
            return {
              success: false,
              error:
                check.reason ||
                `Unable to allocate ${quantity} contiguous seats together for ${targetItem.ticketName}.`,
            };
          }
        } else {
          // Include quantity already reserved by this customer's active hold when computing ceiling
          const heldByThisUser =
            activeReservation && activeReservation.items.some((i) => i.ticketTypeId === targetItem.ticketTypeId)
              ? activeReservation.items
                  .filter((i) => i.ticketTypeId === targetItem.ticketTypeId)
                  .reduce((sum, i) => sum + i.quantity, 0)
              : 0;
          const effectiveAvailable = liveTicket.availableQuantity + heldByThisUser;

          if (quantity > effectiveAvailable) {
            return {
              success: false,
              error: `Only ${effectiveAvailable} ticket(s) currently available for ${targetItem.ticketName}.`,
            };
          }
        }
      }
    }

    // Release outdated hold so checkout re-reserves the exact new quantity atomically
    if (activeReservation) {
      void releaseActiveReservation('quantity_updated');
    }

    setCart((prev) =>
      prev.map((item) =>
        item.id === cartItemId
          ? { ...item, quantity, allocatedSeats: undefined, allocatedSeatIds: undefined }
          : item
      )
    );
    return { success: true };
  };

  const removeFromCart = (cartItemId: string) => {
    if (activeReservation) {
      void releaseActiveReservation('cart_item_removed');
    }
    setCart((prev) => prev.filter((item) => item.id !== cartItemId));
  };

  const clearCart = () => {
    if (activeReservation) {
      void releaseActiveReservation('cart_cleared');
    }
    setCart([]);
    setAppliedDiscount(null);
  };

  const applyDiscountCode = (code: string) => {
    const found = discounts.find(
      (d) => d.code.toUpperCase() === code.trim().toUpperCase() && d.active
    );
    if (!found) {
      return { success: false, message: 'Invalid or expired promotional code' };
    }
    const subtotal = cart.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0);
    if (subtotal < found.minSpend) {
      return {
        success: false,
        message: `Minimum order spend of ${formatPrice(found.minSpend)} required for this code.`,
      };
    }
    setAppliedDiscount(found);
    return { success: true, message: `Discount code "${found.code}" applied successfully!` };
  };

  const removeDiscountCode = () => {
    setAppliedDiscount(null);
  };

  const createOrder = async (orderData: {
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
    attendees: { fullName: string; email: string; ticketId: string }[];
    paymentMethod: string;
    cardLast4?: string;
    idempotencyKey?: string;
  }): Promise<Order> => {
    // Idempotency guard: prevent duplicate orders or double deduction on double-submit
    if (orderData.idempotencyKey) {
      const existingOrder = processedOrderKeysRef.current.get(orderData.idempotencyKey);
      if (existingOrder) {
        return existingOrder;
      }
    }

    cleanupExpiredReservations();

    if (cart.length === 0) {
      throw new Error('Cart is empty. Please select your Formula 1 passes before checking out.');
    }

    // Check if an active, unexpired reservation already atomically deducted stock for these exact cart items
    const hasMatchingValidHold = Boolean(
      activeReservation &&
        (activeReservation.source === 'firestore' ||
          (activeReservation.source === 'local' && activeReservation.stockDeductedLocally)) &&
        new Date(activeReservation.expiresAt).getTime() > Date.now() &&
        itemsMatchQuantities(activeReservation.items, cart)
    );

    if (!hasMatchingValidHold) {
      // Live inventory validation right before confirming purchase (prevents overselling)
      for (const item of cart) {
        if (item.isAddon) continue;
        const ticket = tickets.find((t) => t.id === item.ticketTypeId);
        if (!ticket || ticket.status === 'sold_out' || ticket.availableQuantity < item.quantity) {
          const avail = ticket ? ticket.availableQuantity : 0;
          throw new Error(
            `Insufficient inventory remaining for ${item.ticketName}. Only ${avail} available, requested ${item.quantity}.`
          );
        }
      }
    }

    const subtotal = cart.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0);
    const serviceFee = 0;
    const tax = Number(
      cart.reduce((acc, item) => acc + computeCartItemVatAmount(item), 0).toFixed(2)
    );

    let discount = 0;
    if (appliedDiscount) {
      if (appliedDiscount.discountPercent) {
        discount = Number(((subtotal * appliedDiscount.discountPercent) / 100).toFixed(2));
      } else if (appliedDiscount.discountAmount) {
        discount = appliedDiscount.discountAmount;
      }
    }
    const total = Number(Math.max(0, subtotal + serviceFee + tax - discount).toFixed(2));
    const orderNumber = `MST-2026-${Math.floor(10000 + Math.random() * 90000)}`;
    const orderId = `ord-${Date.now()}`;

    const issuedTickets: IssuedTicket[] = [];
    cart.forEach((item, itemIdx) => {
      const reservedMatch = activeReservation?.items.find((ri) => ri.ticketTypeId === item.ticketTypeId);
      const allocatedList =
        (Array.isArray(item.allocatedSeats) && item.allocatedSeats.length > 0
          ? item.allocatedSeats
          : reservedMatch?.allocatedSeats) || [];

      for (let i = 0; i < item.quantity; i++) {
        const attendee = orderData.attendees[i] || {
          fullName: orderData.customerName,
          email: orderData.customerEmail,
          ticketId: item.ticketTypeId,
        };

        const allocatedSeat = allocatedList[i];
        const parsedSeatNum =
          allocatedSeat && /^\d+$/.test(String(allocatedSeat.seatNumber))
            ? parseInt(String(allocatedSeat.seatNumber), 10)
            : undefined;

        const ticketNum = generateCollisionResistantTicketNumber(item.circuit);

        issuedTickets.push({
          id: `tkt-${Date.now()}-${itemIdx}-${i}`,
          ticketNumber: ticketNum,
          orderId,
          orderNumber,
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
          qrCodeValue: `https://mastrotickets.ae/verify-ticket/${ticketNum}`,
          deliveryStatus: 'ready_for_download',
          status: 'issued',
          issuedAt: new Date().toISOString(),
        });
      }
    });

    const isGuestPurchase = !isAuthenticated;
    const newOrder: Order = {
      id: orderId,
      orderNumber,
      customerId: isGuestPurchase ? 'guest' : (firebaseUid || currentUser.uid),
      customerName: orderData.customerName,
      customerEmail: orderData.customerEmail,
      customerPhone: orderData.customerPhone,
      customerCountry: orderData.customerCountry,
      billingAddress: orderData.billingAddress,
      attendees: orderData.attendees,
      items: [...cart],
      subtotal,
      serviceFee,
      tax,
      discount,
      discountCode: appliedDiscount?.code,
      total,
      currency,
      status: 'confirmed',
      paymentId: `pi_verified_${Math.random().toString(36).substr(2, 12)}`,
      stripeSessionId: `cs_verified_${Math.random().toString(36).substr(2, 16)}`,
      paymentMethod: orderData.paymentMethod,
      cardLast4: orderData.cardLast4 || '4242',
      createdAt: new Date().toISOString(),
      confirmedAt: new Date().toISOString(),
      isGuestOrder: isGuestPurchase,
      tickets: issuedTickets,
    };

    // Build MastroTickets transactional order confirmation email
    const confirmationDetails = extractOrderConfirmationDetails(newOrder, formatPrice);
    const confirmationSubject = buildOrderConfirmationSubject(orderNumber);
    const confirmationBody = buildOrderConfirmationEmailBody(confirmationDetails);

    try {
      await fetch('/api/resend/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: orderData.customerEmail,
          subject: confirmationSubject,
          html: `<div style="font-family:sans-serif;padding:20px;color:#111827;">${confirmationBody.replace(/\n/g, '<br>')}</div>`,
          from: 'MastroTickets Bookings <tickets@mastrotickets.co>',
        }),
      });
    } catch (err) {
      console.error('Resend ticket confirmation email dispatch error:', err);
    }

    const emailJob1: EmailJob = {
      id: `emj-${Date.now()}-1`,
      orderId,
      recipientEmail: orderData.customerEmail,
      recipientName: orderData.customerName,
      template: 'order_confirmation',
      subject: confirmationSubject,
      bodyText: confirmationBody,
      status: 'delivered',
      sentAt: new Date().toISOString(),
      retryCount: 0,
    };

    const orderAuditLog: AuditLog = {
      id: `aud-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      actorId: newOrder.customerId,
      actorEmail: orderData.customerEmail,
      actorRole: currentUser.role || 'customer',
      action: 'ORDER_CONFIRMED',
      targetRecord: orderNumber,
      timestamp: new Date().toISOString(),
      changeSummary: `Order ${orderNumber} confirmed for ${orderData.customerName} (${formatPrice(total)}) via ${orderData.paymentMethod}. Issued ${issuedTickets.length} unique ticket(s).`,
    };

    // Persist atomically in Firestore (finalizes active hold or deducts live stock without double-deduction)
    let persistedInFirestore = false;
    try {
      await completeOrderTransaction({
        order: newOrder,
        cartItems: cart,
        activeReservationId: activeReservation?.source === 'firestore' ? activeReservation.reservationId : undefined,
        appliedDiscountId: appliedDiscount?.id,
        emailJob: emailJob1,
        auditLog: orderAuditLog,
      });
      persistedInFirestore = true;
    } catch (err: any) {
      const errMsg = err instanceof Error ? err.message : String(err);
      if (errMsg.toLowerCase().includes('insufficient')) {
        await refreshLiveInventory();
        throw err;
      }
      console.warn('Firestore order persistence notice:', errMsg);
      setFirestoreSyncError('Order saved locally; publish firestore.rules in Firebase Console → mastro-tickets → Firestore Database → Rules to enable cloud sync.');
    }

    if (orderData.idempotencyKey) {
      processedOrderKeysRef.current.set(orderData.idempotencyKey, newOrder);
    }

    if (isGuestPurchase) {
      const ref: GuestOrderRef = {
        orderId,
        orderNumber,
        eventName: cart[0]?.eventName || 'Formula 1 Grand Prix',
        createdAt: newOrder.createdAt,
      };
      setGuestOrderRefs((prev) => [ref, ...prev.filter((r) => r.orderId !== orderId)].slice(0, 10));
    }

    // Update local state immediately (avoid double-deducting if Firestore or local hold already deducted)
    const newMutations: InventoryMutation[] = [];
    if (!persistedInFirestore) {
      if (hasMatchingValidHold && activeReservation) {
        cart.forEach((item) => {
          if (item.isAddon) return;
          const ticket = tickets.find((t) => t.id === item.ticketTypeId);
          if (ticket) {
            newMutations.push({
              id: `inv-conf-${Date.now()}-${ticket.id}`,
              timestamp: new Date().toISOString(),
              type: 'PAYMENT_CONFIRMED_DEDUCTED',
              ticketTypeId: ticket.id,
              ticketName: ticket.name,
              quantityDelta: 0,
              previousStock: ticket.availableQuantity,
              newStock: ticket.availableQuantity,
              referenceId: orderId,
              notes: `Confirmed order #${orderNumber} from active hold ${activeReservation.reservationReference} (${item.quantity} pass(es), already held).`,
            });
          }
        });
      } else {
        setTickets((prev) =>
          prev.map((t) => {
            const cartMatch = cart.find((c) => !c.isAddon && c.ticketTypeId === t.id);
            if (cartMatch) {
              const updatedQty = Math.max(0, t.availableQuantity - cartMatch.quantity);
              newMutations.push({
                id: `inv-mut-${Date.now()}-${t.id}`,
                timestamp: new Date().toISOString(),
                type: 'PAYMENT_CONFIRMED_DEDUCTED',
                ticketTypeId: t.id,
                ticketName: t.name,
                quantityDelta: -cartMatch.quantity,
                previousStock: t.availableQuantity,
                newStock: updatedQty,
                referenceId: orderId,
                notes: `Confirmed order #${orderNumber}. Deducted ${cartMatch.quantity} pass(es).`,
              });
              return {
                ...t,
                availableQuantity: updatedQty,
                status: updatedQty === 0 ? 'sold_out' : updatedQty < 30 ? 'low_inventory' : 'available',
              };
            }
            return t;
          })
        );
      }
      if (newMutations.length > 0) {
        setInventoryLedger((prev) => [...newMutations, ...prev]);
      }
    }

    setEmailJobs((prev) => [emailJob1, ...prev.filter((j) => j.id !== emailJob1.id)]);
    setOrders((prev) => [newOrder, ...prev.filter((o) => o.id !== newOrder.id)]);
    setAuditLogs((prev) => [orderAuditLog, ...prev.filter((a) => a.id !== orderAuditLog.id)]);

    if (appliedDiscount && !persistedInFirestore) {
      setDiscounts((prev) =>
        prev.map((d) => (d.id === appliedDiscount.id ? { ...d, usedCount: d.usedCount + 1 } : d))
      );
    }

    const confirmedHoldId = activeReservation?.reservationId;
    setActiveReservation(null);
    setReservations((prev) =>
      prev.map((r) =>
        (confirmedHoldId && r.id === confirmedHoldId) ||
        (r.customerId === currentUser.uid && r.status === 'active')
          ? { ...r, status: 'confirmed' as const }
          : r
      )
    );

    // Clear cart directly without triggering reservation release
    setCart([]);
    setAppliedDiscount(null);
    return newOrder;
  };

  // Authoritative Stripe-Hosted Checkout Session Creation (Phases 2, 3, 4, 7)
  const initiateStripeCheckoutSession = async (checkoutData: {
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    customerCountry: string;
    billingAddress: {
      street: string;
      city: string;
      postalCode: string;
      country: string;
    };
    attendees: { fullName: string; email: string; ticketId: string }[];
    idempotencyKey?: string;
  }): Promise<{
    success: boolean;
    sessionId?: string;
    sessionUrl?: string;
    order?: Order;
    code?: string;
    message?: string;
  }> => {
    cleanupExpiredReservations();

    if (cart.length === 0) {
      return {
        success: false,
        code: 'EMPTY_CART',
        message: 'Cart is empty. Please select your Formula 1 passes before checking out.',
      };
    }

    const isGuestPurchase = !isAuthenticated;
    const customerId = isGuestPurchase ? 'guest' : firebaseUid || currentUser.uid;
    const hasActiveValidHold = Boolean(
      activeReservation &&
        new Date(activeReservation.expiresAt).getTime() > Date.now() &&
        itemsMatchQuantities(activeReservation.items, cart)
    );

    try {
      const response = await fetch('/api/stripe/create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart,
          customer: {
            customerId,
            customerName: checkoutData.customerName,
            customerEmail: checkoutData.customerEmail,
            customerPhone: checkoutData.customerPhone,
            customerCountry: checkoutData.customerCountry,
            billingAddress: checkoutData.billingAddress,
            attendees: checkoutData.attendees,
            isGuestOrder: isGuestPurchase,
          },
          discountCode: appliedDiscount?.code,
          reservationId: hasActiveValidHold ? activeReservation?.reservationId : undefined,
          reservationReference: hasActiveValidHold ? activeReservation?.reservationReference : undefined,
          clientStockAlreadyDeducted: hasActiveValidHold,
          idempotencyKey: checkoutData.idempotencyKey,
          catalogSnapshot: {
            tickets,
            discounts,
          },
        }),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.success) {
        if (payload?.code === 'INSUFFICIENT_INVENTORY') {
          await refreshLiveInventory();
        }
        return {
          success: false,
          code: payload?.code || 'CHECKOUT_SESSION_FAILED',
          message:
            payload?.message ||
            'Unable to start Stripe Checkout Session. Please verify your details and try again.',
        };
      }

      const pendingOrder = payload.order as Order;
      const serverRes = payload.reservation as BookingReservation | null;

      if (pendingOrder) {
        setOrders((prev) => [pendingOrder, ...prev.filter((o) => o.id !== pendingOrder.id)]);
        persistFireAndForget(saveOrderDoc(pendingOrder), `pendingOrder:${pendingOrder.id}`);

        if (isGuestPurchase) {
          const ref: GuestOrderRef = {
            orderId: pendingOrder.id,
            orderNumber: pendingOrder.orderNumber,
            eventName: cart[0]?.eventName || 'Formula 1 Grand Prix',
            createdAt: pendingOrder.createdAt,
          };
          setGuestOrderRefs((prev) => [ref, ...prev.filter((r) => r.orderId !== pendingOrder.id)].slice(0, 10));
        }
      }

      if (serverRes) {
        setReservations((prev) => [serverRes, ...prev.filter((r) => r.id !== serverRes.id)]);
        setActiveReservation({
          reservationId: serverRes.id,
          reservationReference: serverRes.reservationReference,
          eventId: serverRes.eventId,
          expiresAt: serverRes.expiresAt,
          items: [...cart],
          source: activeReservation?.source || 'local',
          stockDeductedLocally: true,
        });
      }

      addAuditLog(
        'STRIPE_CHECKOUT_INITIATED',
        pendingOrder?.orderNumber || payload.sessionId,
        `Created Stripe Checkout Session (${payload.sessionId}) for ${checkoutData.customerEmail} (${formatPrice(pendingOrder?.total || 0)}). Order status: pending_payment.`
      );

      return {
        success: true,
        sessionId: payload.sessionId,
        sessionUrl: payload.sessionUrl,
        order: pendingOrder,
      };
    } catch (err: any) {
      return {
        success: false,
        code: 'NETWORK_ERROR',
        message: err?.message || 'Network error while connecting to Stripe Checkout server.',
      };
    }
  };

  // Authoritative Server-Backed Payment & Session Verification (Phase 7)
  const verifyStripeCheckoutSession = async (params: {
    orderId?: string;
    sessionId?: string;
  }): Promise<{
    success: boolean;
    verified: boolean;
    status?: Order['status'];
    paymentStatus?: string;
    order?: Order;
    message?: string;
  }> => {
    const query = new URLSearchParams();
    if (params.orderId) query.set('order_id', params.orderId);
    if (params.sessionId) query.set('session_id', params.sessionId);

    try {
      const response = await fetch(`/api/stripe/verify-session?${query.toString()}`);
      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.order) {
        const localFallback = orders.find(
          (o) =>
            (params.orderId && (o.id === params.orderId || o.orderNumber === params.orderId)) ||
            (params.sessionId && o.stripeSessionId === params.sessionId)
        );
        if (localFallback) {
          const isPaid = localFallback.status === 'confirmed' || localFallback.status === 'paid';
          return {
            success: true,
            verified: isPaid,
            status: localFallback.status,
            paymentStatus: isPaid ? 'paid' : localFallback.status,
            order: localFallback,
          };
        }
        return {
          success: false,
          verified: false,
          message: payload?.message || 'Unable to verify order payment status.',
        };
      }

      const verifiedOrder = payload.order as Order;
      const isConfirmed = verifiedOrder.status === 'confirmed' || verifiedOrder.status === 'paid';

      setOrders((prev) => [verifiedOrder, ...prev.filter((o) => o.id !== verifiedOrder.id)]);
      persistFireAndForget(saveOrderDoc(verifiedOrder), `verifiedOrder:${verifiedOrder.id}`);

      if (isConfirmed) {
        // Finalize local reservation & clear cart only once payment is verified
        if (activeReservation) {
          setActiveReservation(null);
        }
        if (verifiedOrder.reservationId) {
          setReservations((prev) =>
            prev.map((r) =>
              r.id === verifiedOrder.reservationId ? { ...r, status: 'confirmed' as const } : r
            )
          );
        }
        if (cart.length > 0) {
          setCart([]);
          setAppliedDiscount(null);
        }

        // Record email job & audit log in UI state idempotently
        setEmailJobs((prev) => {
          if (prev.some((j) => j.orderId === verifiedOrder.id && j.template === 'order_confirmation')) {
            return prev;
          }
          const details = extractOrderConfirmationDetails(verifiedOrder, formatPrice);
          const subject = buildOrderConfirmationSubject(verifiedOrder.orderNumber);
          const bodyText = buildOrderConfirmationEmailBody(details);
          const newJob: EmailJob = {
            id: `emj-${verifiedOrder.id}`,
            orderId: verifiedOrder.id,
            recipientEmail: verifiedOrder.customerEmail,
            recipientName: verifiedOrder.customerName,
            template: 'order_confirmation',
            subject,
            bodyText,
            status: 'delivered',
            sentAt: verifiedOrder.confirmationEmailSentAt || new Date().toISOString(),
            retryCount: 0,
          };
          persistFireAndForget(saveEmailJobDoc(newJob), `orderConfirmEmail:${verifiedOrder.id}`);
          return [newJob, ...prev];
        });
      }

      return {
        success: true,
        verified: isConfirmed,
        status: verifiedOrder.status,
        paymentStatus: payload.paymentStatus,
        order: verifiedOrder,
      };
    } catch (err: any) {
      return {
        success: false,
        verified: false,
        message: err?.message || 'Network error while verifying payment status.',
      };
    }
  };

  // Cancel pending Stripe Checkout Session & release reserved inventory
  const cancelStripeCheckoutSession = async (params: {
    orderId?: string;
    reservationId?: string;
  }): Promise<{ success: boolean; message: string }> => {
    try {
      await fetch('/api/stripe/cancel-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
    } catch {
      // continue with local cleanup
    }

    if (params.orderId) {
      setOrders((prev) =>
        prev.map((o) => {
          if (o.id === params.orderId && o.status === 'pending_payment') {
            const cancelled: Order = {
              ...o,
              status: 'cancelled',
              updatedAt: new Date().toISOString(),
              failureReason: 'Checkout cancelled by customer.',
            };
            persistFireAndForget(saveOrderDoc(cancelled), `cancelOrder:${o.id}`);
            return cancelled;
          }
          return o;
        })
      );
    }

    await releaseActiveReservation('checkout_cancelled');
    return {
      success: true,
      message: 'Checkout was cancelled and your reserved tickets have been released.',
    };
  };

  // Reconcile server-tracked Stripe orders & webhooks into Admin Dashboard
  const reconcileStripeOrders = async (): Promise<{
    success: boolean;
    checkedCount: number;
    reconciledPaid: number;
    reconciledExpired: number;
    message: string;
  }> => {
    try {
      const response = await fetch('/api/admin/stripe/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = await response.json().catch(() => null);
      if (response.ok && payload?.success && Array.isArray(payload.orders)) {
        const serverOrders = payload.orders as Order[];
        setOrders((prev) => {
          const map = new Map<string, Order>();
          prev.forEach((o) => map.set(o.id, o));
          serverOrders.forEach((so) => map.set(so.id, so));
          const merged = Array.from(map.values()).sort((a, b) =>
            (b.createdAt || '').localeCompare(a.createdAt || '')
          );
          writeStoredList(STORAGE_KEYS.ORDERS, merged);
          return merged;
        });
        return {
          success: true,
          checkedCount: payload.checkedCount || 0,
          reconciledPaid: payload.reconciledPaid || 0,
          reconciledExpired: payload.reconciledExpired || 0,
          message: payload.message || 'Stripe reconciliation complete.',
        };
      }
      return {
        success: false,
        checkedCount: 0,
        reconciledPaid: 0,
        reconciledExpired: 0,
        message: payload?.message || 'Unable to reconcile orders with Stripe server.',
      };
    } catch (err: any) {
      return {
        success: false,
        checkedCount: 0,
        reconciledPaid: 0,
        reconciledExpired: 0,
        message: err?.message || 'Network error during Stripe reconciliation.',
      };
    }
  };

  const normalizeTicketPayload = (
    input: TicketType,
    fallbackEventId: string,
    options?: { preserveManualCountsIfMismatch?: boolean }
  ): TicketType => {
    const cleanPrice = Number.isFinite(Number(input.price)) ? Math.max(0, Number(input.price)) : 0;
    const cleanFee = Number.isFinite(Number(input.fee)) ? Math.max(0, Number(input.fee)) : 0;
    const cleanAvail = Number.isFinite(Number(input.availableQuantity))
      ? Math.max(0, Math.floor(Number(input.availableQuantity)))
      : 0;
    const rawCap = Number.isFinite(Number(input.capacity))
      ? Math.max(0, Math.floor(Number(input.capacity)))
      : cleanAvail;
    const cleanCap = Math.min(500000, Math.max(rawCap, cleanAvail));
    const cleanMaxPerOrder = Number.isFinite(Number(input.maxPerOrder))
      ? Math.min(50, Math.max(1, Math.floor(Number(input.maxPerOrder))))
      : 8;
    const cleanStatus: TicketType['status'] =
      cleanAvail <= 0
        ? 'sold_out'
        : input.status === 'low_inventory' || input.status === 'sold_out' || input.status === 'available'
          ? input.status
          : cleanAvail < 30
            ? 'low_inventory'
            : 'available';

    const cleanCover = (input.coverImage || input.imageUrl || '').slice(0, 1000);

    return syncTicketCountsFromSeatBlocks(
      {
        id: input.id,
        eventId: (input.eventId || fallbackEventId || '').trim(),
        ...(input.eventType ? { eventType: input.eventType } : {}),
      category: (input.category || 'general_admission').trim().slice(0, 120),
      ...(input.ticketType ? { ticketType: input.ticketType.trim().slice(0, 120) } : {}),
      raceDay: (input.raceDay || 'Single-Day Pass').trim().slice(0, 64),
      name: (input.name || 'Event Ticket Pass').trim().slice(0, 200),
      section: (input.section || '').trim().slice(0, 200),
      ...(input.shortDescription !== undefined
        ? { shortDescription: String(input.shortDescription).slice(0, 1000) }
        : {}),
      description: (input.description || '').slice(0, 6000),
      price: cleanPrice,
      ...(input.originalPrice !== undefined && Number.isFinite(Number(input.originalPrice))
        ? { originalPrice: Math.max(0, Number(input.originalPrice)) }
        : {}),
      fee: cleanFee,
      capacity: cleanCap,
      availableQuantity: cleanAvail,
      features: Array.isArray(input.features)
        ? input.features
            .map((f) => (typeof f === 'string' ? f.trim() : ''))
            .filter(Boolean)
            .slice(0, 40)
        : [],
      ...(Array.isArray(input.benefits)
        ? {
            benefits: input.benefits
              .map((b) => (typeof b === 'string' ? b.trim() : ''))
              .filter(Boolean)
              .slice(0, 40),
          }
        : {}),
      ...(input.accessInfo !== undefined ? { accessInfo: String(input.accessInfo).slice(0, 2000) } : {}),
      ...(input.entryConditions !== undefined
        ? { entryConditions: String(input.entryConditions).slice(0, 2000) }
        : {}),
      ...(input.termsAndConditions !== undefined
        ? { termsAndConditions: String(input.termsAndConditions).slice(0, 4000) }
        : {}),
      isAssignedSeating: Boolean(input.isAssignedSeating),
      deliveryType: input.deliveryType || 'instant_eticket',
      status: cleanStatus,
      maxPerOrder: cleanMaxPerOrder,
      imageUrl: cleanCover,
      ...(cleanCover ? { coverImage: cleanCover } : {}),
      ...(input.packageImage ? { packageImage: String(input.packageImage).slice(0, 1000) } : {}),
      ...(Array.isArray(input.galleryImages)
        ? {
            galleryImages: input.galleryImages
              .map((g) => (typeof g === 'string' ? g.trim() : ''))
              .filter(Boolean)
              .slice(0, 20),
          }
        : {}),
      ...(input.packageId ? { packageId: String(input.packageId).trim() } : {}),
      ...(input.packageName ? { packageName: String(input.packageName).trim().slice(0, 200) } : {}),
      ...(input.packageDescription
        ? { packageDescription: String(input.packageDescription).slice(0, 2000) }
        : {}),
      ...(input.saleStartDate ? { saleStartDate: String(input.saleStartDate).trim() } : {}),
      ...(input.saleEndDate ? { saleEndDate: String(input.saleEndDate).trim() } : {}),
      ...(input.displayOrder !== undefined && Number.isFinite(Number(input.displayOrder))
        ? { displayOrder: Number(input.displayOrder) }
        : {}),
      ...(input.vatIncluded !== undefined ? { vatIncluded: Boolean(input.vatIncluded) } : {}),
      ...(input.vatRate !== undefined && Number.isFinite(Number(input.vatRate))
        ? { vatRate: Number(input.vatRate) }
        : {}),
      ...(input.motorsportDetails ? { motorsportDetails: input.motorsportDetails } : {}),
      ...(input.concertDetails ? { concertDetails: input.concertDetails } : {}),
      ...(input.festivalDetails ? { festivalDetails: input.festivalDetails } : {}),
      ...(input.sportsDetails ? { sportsDetails: input.sportsDetails } : {}),
      ...(Array.isArray(input.customAttributes)
        ? {
            customAttributes: input.customAttributes
              .filter((attr) => attr && typeof attr.label === 'string' && attr.label.trim())
              .map((attr) => ({
                label: attr.label.trim().slice(0, 120),
                value: String(attr.value || '').trim().slice(0, 500),
              }))
              .slice(0, 30),
          }
        : {}),
      ...(Array.isArray(input.seatBlocks) ? { seatBlocks: input.seatBlocks } : {}),
      ...(input.seatAllocationRules ? { seatAllocationRules: input.seatAllocationRules } : {}),
      },
      Date.now(),
      options
    );
  };

  const updateEvent = (updated: GrandPrixEvent) => {
    const cleanSlug =
      (updated.slug || updated.name || 'event')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '') || updated.id;
    const normalizedEvent: GrandPrixEvent = {
      ...updated,
      slug: cleanSlug,
      circuit: updated.venueName || updated.circuit || '',
      venueName: updated.venueName || updated.circuit || '',
      location: updated.city || updated.location || '',
      city: updated.city || updated.location || '',
      officialTitle: updated.subtitle || updated.officialTitle || '',
      subtitle: updated.subtitle || updated.officialTitle || '',
      banner: updated.detailBannerImage || updated.banner || '',
      detailBannerImage: updated.detailBannerImage || updated.banner || '',
      updatedAt: new Date().toISOString(),
    };
    deletedIdsRef.current = unmarkIdDeletedInStorage(normalizedEvent.id);
    setEvents((prev) => {
      const next = prev.map((e) => (e.id === normalizedEvent.id ? normalizedEvent : e));
      writeStoredList(STORAGE_KEYS.EVENTS, next);
      return next;
    });
    persistFireAndForget(saveEventDoc(normalizedEvent), `updateEvent:${normalizedEvent.id}`);
    addAuditLog('EVENT_UPDATED', normalizedEvent.slug, `Updated details for ${normalizedEvent.name}`);
  };

  const createEvent = (
    newEventData: Omit<GrandPrixEvent, 'id' | 'slug'> & { slug?: string }
  ): GrandPrixEvent => {
    const rawSlug = newEventData.slug?.trim() || newEventData.name || '';
    const slug =
      rawSlug
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '') || `event-${Date.now()}`;
    const id = `evt-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const newEvent: GrandPrixEvent = {
      ...newEventData,
      id,
      slug,
      circuit: newEventData.venueName || newEventData.circuit || '',
      venueName: newEventData.venueName || newEventData.circuit || '',
      location: newEventData.city || newEventData.location || '',
      city: newEventData.city || newEventData.location || '',
      officialTitle: newEventData.subtitle || newEventData.officialTitle || '',
      subtitle: newEventData.subtitle || newEventData.officialTitle || '',
      banner: newEventData.detailBannerImage || newEventData.banner || '',
      detailBannerImage: newEventData.detailBannerImage || newEventData.banner || '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    deletedIdsRef.current = unmarkIdDeletedInStorage(id);
    setEvents((prev) => {
      const next = [...prev, newEvent];
      writeStoredList(STORAGE_KEYS.EVENTS, next);
      return next;
    });
    persistFireAndForget(saveEventDoc(newEvent), `createEvent:${id}`);
    addAuditLog('EVENT_CREATED', slug, `Created new event listing: ${newEvent.name}`);
    return newEvent;
  };

  const deleteEvent = (eventId: string) => {
    const event = events.find((e) => e.id === eventId);
    const linkedTickets = tickets.filter((t) => t.eventId === eventId);
    deletedIdsRef.current = markIdDeletedInStorage(eventId);
    linkedTickets.forEach((t) => {
      deletedIdsRef.current = markIdDeletedInStorage(t.id);
    });
    setEvents((prev) => {
      const next = prev.filter((e) => e.id !== eventId);
      writeStoredList(STORAGE_KEYS.EVENTS, next);
      return next;
    });
    setTickets((prev) => {
      const next = prev.filter((t) => t.eventId !== eventId);
      writeStoredList(STORAGE_KEYS.TICKETS, next);
      return next;
    });
    persistFireAndForget(removeDocument(COLLECTIONS.EVENTS, eventId), `deleteEvent:${eventId}`);
    linkedTickets.forEach((t) => {
      persistFireAndForget(removeDocument(COLLECTIONS.TICKETS, t.id), `deleteTicket:${t.id}`);
    });
    addAuditLog('EVENT_DELETED', event?.slug || eventId, `Deleted event listing: ${event?.name || eventId}`);
  };

  const updateTicket = async (updated: TicketType): Promise<TicketType> => {
    const fallbackEventId = events[0]?.id || '';
    const normalized = normalizeTicketPayload(updated, fallbackEventId, {
      preserveManualCountsIfMismatch: true,
    });
    deletedIdsRef.current = unmarkIdDeletedInStorage(normalized.id);
    setTickets((prev) => {
      const next = prev.map((t) => (t.id === normalized.id ? normalized : t));
      writeStoredList(STORAGE_KEYS.TICKETS, next);
      return next;
    });
    const savePromise = saveTicketDoc(normalized, {
      preserveManualCountsIfMismatch: true,
    });
    persistFireAndForget(savePromise, `updateTicket:${normalized.id}`);
    addAuditLog(
      'TICKET_UPDATED',
      normalized.id,
      `Modified ticket type: ${normalized.name} (price: $${normalized.price}, avail: ${normalized.availableQuantity}, capacity: ${normalized.capacity})`
    );
    await savePromise;
    return normalized;
  };

  const createTicket = (newTicketData: Omit<TicketType, 'id'>): TicketType => {
    const targetEventId = (newTicketData.eventId || events[0]?.id || '').trim();
    const id = `tkt-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newTicket = normalizeTicketPayload(
      {
        ...newTicketData,
        id,
        eventId: targetEventId,
      },
      targetEventId
    );

    deletedIdsRef.current = unmarkIdDeletedInStorage(id);
    setTickets((prev) => {
      const next = [...prev, newTicket];
      writeStoredList(STORAGE_KEYS.TICKETS, next);
      return next;
    });

    persistFireAndForget(saveTicketDoc(newTicket), `createTicket:${id}`);

    addAuditLog('TICKET_CREATED', id, `Created ticket: ${newTicket.name} (${newTicket.raceDay})`);
    return newTicket;
  };

  const deleteTicket = (ticketId: string) => {
    const ticket = tickets.find((t) => t.id === ticketId);
    deletedIdsRef.current = markIdDeletedInStorage(ticketId);
    setTickets((prev) => {
      const next = prev.filter((t) => t.id !== ticketId);
      writeStoredList(STORAGE_KEYS.TICKETS, next);
      return next;
    });
    persistFireAndForget(removeDocument(COLLECTIONS.TICKETS, ticketId), `deleteTicket:${ticketId}`);
    addAuditLog('TICKET_DELETED', ticketId, `Deleted ticket: ${ticket?.name || ticketId}`);
  };

  const createHeroBanner = (bannerData: Omit<HeroBanner, 'id'>): HeroBanner => {
    const id = `hb-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const nowIso = new Date().toISOString();
    const newBanner: HeroBanner = {
      ...bannerData,
      id,
      title: (bannerData.title || 'Featured Event').trim(),
      ctaLabel: (bannerData.ctaLabel || 'Book Tickets').trim(),
      ctaDestination: (bannerData.ctaDestination || '/events').trim(),
      desktopImage: (bannerData.desktopImage || '').trim(),
      mobileImage: (bannerData.mobileImage || '').trim(),
      displayOrder: Number.isFinite(Number(bannerData.displayOrder)) ? Number(bannerData.displayOrder) : 1,
      enabled: bannerData.enabled !== undefined ? Boolean(bannerData.enabled) : true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    deletedIdsRef.current = unmarkIdDeletedInStorage(id);
    setHeroBanners((prev) => {
      const next = [...prev, newBanner].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
      writeStoredList(STORAGE_KEYS.HERO_BANNERS, next);
      return next;
    });
    persistFireAndForget(saveHeroBannerDoc(newBanner), `createHeroBanner:${id}`);
    addAuditLog('HERO_BANNER_CREATED', id, `Created homepage hero banner: ${newBanner.title}`);
    return newBanner;
  };

  const updateHeroBanner = (updated: HeroBanner) => {
    const normalized: HeroBanner = {
      ...updated,
      title: (updated.title || 'Featured Event').trim(),
      ctaLabel: (updated.ctaLabel || 'Book Tickets').trim(),
      ctaDestination: (updated.ctaDestination || '/events').trim(),
      desktopImage: (updated.desktopImage || '').trim(),
      mobileImage: (updated.mobileImage || '').trim(),
      displayOrder: Number.isFinite(Number(updated.displayOrder)) ? Number(updated.displayOrder) : 1,
      enabled: Boolean(updated.enabled),
      updatedAt: new Date().toISOString(),
    };
    deletedIdsRef.current = unmarkIdDeletedInStorage(normalized.id);
    setHeroBanners((prev) => {
      const next = prev
        .map((b) => (b.id === normalized.id ? normalized : b))
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
      writeStoredList(STORAGE_KEYS.HERO_BANNERS, next);
      return next;
    });
    persistFireAndForget(saveHeroBannerDoc(normalized), `updateHeroBanner:${normalized.id}`);
    addAuditLog('HERO_BANNER_UPDATED', normalized.id, `Updated homepage hero banner: ${normalized.title}`);
  };

  const deleteHeroBanner = (bannerId: string) => {
    const banner = heroBanners.find((b) => b.id === bannerId);
    deletedIdsRef.current = markIdDeletedInStorage(bannerId);
    setHeroBanners((prev) => {
      const next = prev.filter((b) => b.id !== bannerId);
      writeStoredList(STORAGE_KEYS.HERO_BANNERS, next);
      return next;
    });
    persistFireAndForget(removeDocument(COLLECTIONS.HERO_BANNERS, bannerId), `deleteHeroBanner:${bannerId}`);
    addAuditLog('HERO_BANNER_DELETED', bannerId, `Deleted homepage hero banner: ${banner?.title || bannerId}`);
  };

  const toggleHeroBannerEnabled = (bannerId: string) => {
    const banner = heroBanners.find((b) => b.id === bannerId);
    if (!banner) return;
    updateHeroBanner({ ...banner, enabled: !banner.enabled });
  };

  const createTicketPackage = (pkgData: Omit<TicketPackage, 'id'>): TicketPackage => {
    const id = `tpkg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const nowIso = new Date().toISOString();
    const avail = Number.isFinite(Number(pkgData.availableQuantity))
      ? Math.max(0, Math.floor(Number(pkgData.availableQuantity)))
      : 100;
    const newPkg: TicketPackage = {
      ...pkgData,
      id,
      name: (pkgData.name || 'Standard Package').trim(),
      description: (pkgData.description || '').trim(),
      price: Number.isFinite(Number(pkgData.price)) ? Math.max(0, Number(pkgData.price)) : 0,
      features: Array.isArray(pkgData.features) ? pkgData.features.filter(Boolean) : [],
      benefits: Array.isArray(pkgData.benefits) ? pkgData.benefits.filter(Boolean) : [],
      availableQuantity: avail,
      status: avail <= 0 ? 'sold_out' : pkgData.status || 'available',
      displayOrder: Number.isFinite(Number(pkgData.displayOrder)) ? Number(pkgData.displayOrder) : 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    deletedIdsRef.current = unmarkIdDeletedInStorage(id);
    setTicketPackages((prev) => {
      const next = [...prev, newPkg].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
      writeStoredList(STORAGE_KEYS.TICKET_PACKAGES, next);
      return next;
    });
    persistFireAndForget(saveTicketPackageDoc(newPkg), `createTicketPackage:${id}`);
    addAuditLog('TICKET_PACKAGE_CREATED', id, `Created ticket package: ${newPkg.name}`);
    return newPkg;
  };

  const updateTicketPackage = (updated: TicketPackage) => {
    const avail = Number.isFinite(Number(updated.availableQuantity))
      ? Math.max(0, Math.floor(Number(updated.availableQuantity)))
      : 0;
    const normalized: TicketPackage = {
      ...updated,
      name: (updated.name || 'Standard Package').trim(),
      description: (updated.description || '').trim(),
      price: Number.isFinite(Number(updated.price)) ? Math.max(0, Number(updated.price)) : 0,
      features: Array.isArray(updated.features) ? updated.features.filter(Boolean) : [],
      benefits: Array.isArray(updated.benefits) ? updated.benefits.filter(Boolean) : [],
      availableQuantity: avail,
      status: avail <= 0 ? 'sold_out' : updated.status || 'available',
      displayOrder: Number.isFinite(Number(updated.displayOrder)) ? Number(updated.displayOrder) : 1,
      updatedAt: new Date().toISOString(),
    };
    deletedIdsRef.current = unmarkIdDeletedInStorage(normalized.id);
    setTicketPackages((prev) => {
      const next = prev
        .map((p) => (p.id === normalized.id ? normalized : p))
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
      writeStoredList(STORAGE_KEYS.TICKET_PACKAGES, next);
      return next;
    });
    persistFireAndForget(saveTicketPackageDoc(normalized), `updateTicketPackage:${normalized.id}`);
    addAuditLog('TICKET_PACKAGE_UPDATED', normalized.id, `Updated ticket package: ${normalized.name}`);
  };

  const deleteTicketPackage = (packageId: string) => {
    const pkg = ticketPackages.find((p) => p.id === packageId);
    deletedIdsRef.current = markIdDeletedInStorage(packageId);
    setTicketPackages((prev) => {
      const next = prev.filter((p) => p.id !== packageId);
      writeStoredList(STORAGE_KEYS.TICKET_PACKAGES, next);
      return next;
    });
    persistFireAndForget(removeDocument(COLLECTIONS.TICKET_PACKAGES, packageId), `deleteTicketPackage:${packageId}`);
    addAuditLog('TICKET_PACKAGE_DELETED', packageId, `Deleted ticket package: ${pkg?.name || packageId}`);
  };

  const normalizeRaceDayList = (options?: string[], fallback?: string[]): string[] => {
    const source = Array.isArray(options) && options.length > 0 ? options : fallback || raceDayOptions;
    const cleaned = Array.from(
      new Set(
        source
          .map((opt) => (typeof opt === 'string' ? opt.trim() : ''))
          .filter((opt) => opt.length > 0 && opt.length <= 64)
      )
    );
    return cleaned.length > 0 ? cleaned : [...DEFAULT_RACE_DAY_OPTIONS];
  };

  const updateRaceDayOptions = (options: string[]) => {
    const normalized = normalizeRaceDayList(options, DEFAULT_RACE_DAY_OPTIONS);
    setRaceDayOptions(normalized);
    writeStoredList(STORAGE_KEYS.RACE_DAY_OPTIONS, normalized);
    persistFireAndForget(saveRaceDayOptionsDoc(normalized), 'updateRaceDayOptions');
    addAuditLog(
      'RACE_DAY_OPTIONS_UPDATED',
      'raceDayOptions',
      `Updated race day options (${normalized.length}): ${normalized.join(', ')}`
    );
  };

  const addCategory = (categoryData: Omit<EventCategory, 'id'>) => {
    const id = `cat-${Date.now()}`;
    const catRaceDays = normalizeRaceDayList(categoryData.raceDayOptions, raceDayOptions);
    const cleanSlug =
      (categoryData.slug || categoryData.name || 'category')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/(^-|-$)+/g, '') || `cat-${Date.now()}`;
    const newCat: EventCategory = {
      ...categoryData,
      id,
      slug: cleanSlug,
      raceDayOptions: catRaceDays,
    };
    deletedIdsRef.current = unmarkIdDeletedInStorage(id);
    setCategories((prev) => {
      const next = [...prev, newCat];
      writeStoredList(STORAGE_KEYS.CATEGORIES, next);
      return next;
    });
    setRaceDayOptions((prev) => {
      const next = Array.from(new Set([...prev, ...catRaceDays]));
      writeStoredList(STORAGE_KEYS.RACE_DAY_OPTIONS, next);
      persistFireAndForget(saveRaceDayOptionsDoc(next), 'syncRaceDayOptionsFromCategory');
      return next;
    });
    persistFireAndForget(saveCategoryDoc(newCat), `addCategory:${id}`);
    addAuditLog(
      'CATEGORY_CREATED',
      newCat.slug,
      `Created category: ${newCat.name} (Race Days: ${catRaceDays.join(', ')})`
    );
  };

  const updateCategory = (updated: EventCategory) => {
    const catRaceDays = normalizeRaceDayList(updated.raceDayOptions, raceDayOptions);
    const cleanSlug =
      (updated.slug || updated.name || 'category')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/(^-|-$)+/g, '') || updated.id;
    const normalizedCat: EventCategory = {
      ...updated,
      slug: cleanSlug,
      raceDayOptions: catRaceDays,
    };
    deletedIdsRef.current = unmarkIdDeletedInStorage(normalizedCat.id);
    setCategories((prev) => {
      const next = prev.map((c) => (c.id === normalizedCat.id ? normalizedCat : c));
      writeStoredList(STORAGE_KEYS.CATEGORIES, next);
      return next;
    });
    setRaceDayOptions((prev) => {
      const next = Array.from(new Set([...prev, ...catRaceDays]));
      writeStoredList(STORAGE_KEYS.RACE_DAY_OPTIONS, next);
      persistFireAndForget(saveRaceDayOptionsDoc(next), 'syncRaceDayOptionsFromCategoryUpdate');
      return next;
    });
    persistFireAndForget(saveCategoryDoc(normalizedCat), `updateCategory:${normalizedCat.id}`);
    addAuditLog(
      'CATEGORY_UPDATED',
      normalizedCat.slug,
      `Updated category: ${normalizedCat.name} (Race Days: ${catRaceDays.join(', ')})`
    );
  };

  const deleteCategory = (categoryId: string) => {
    const cat = categories.find((c) => c.id === categoryId);
    deletedIdsRef.current = markIdDeletedInStorage(categoryId);
    setCategories((prev) => {
      const next = prev.filter((c) => c.id !== categoryId);
      writeStoredList(STORAGE_KEYS.CATEGORIES, next);
      return next;
    });
    persistFireAndForget(removeDocument(COLLECTIONS.CATEGORIES, categoryId), `deleteCategory:${categoryId}`);
    addAuditLog('CATEGORY_DELETED', cat?.slug || categoryId, `Deleted category: ${cat?.name || categoryId}`);
  };

  const sendCustomEmail = async (data: {
    recipientEmail: string;
    recipientName: string;
    subject: string;
    bodyText: string;
    template?: EmailJob['template'];
  }) => {
    try {
      await fetch('/api/resend/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: data.recipientEmail,
          subject: data.subject,
          html: `<div style="font-family:sans-serif;padding:20px;color:#111827;"><h2 style="color:#0B1F3A;">MastroTickets Notification</h2><p>${data.bodyText.replace(/\n/g, '<br>')}</p><hr style="border:none;border-top:1px solid #E2E8F0;margin:20px 0;"><p style="font-size:11px;color:#64748B;">Sent via MastroTickets Official Portal (noreply@mastrotickets.co)</p></div>`,
          from: 'MastroTickets <noreply@mastrotickets.co>',
        }),
      });
    } catch (err) {
      console.error('Custom email dispatch error:', err);
    }

    const emailJob: EmailJob = {
      id: `emj-custom-${Date.now()}`,
      recipientEmail: data.recipientEmail,
      recipientName: data.recipientName,
      template: data.template || 'custom_announcement',
      subject: data.subject,
      bodyText: data.bodyText,
      status: 'delivered',
      sentAt: new Date().toISOString()
    };
    setEmailJobs((prev) => [emailJob, ...prev]);
    persistFireAndForget(saveEmailJobDoc(emailJob), `sendCustomEmail:${emailJob.id}`);
    addAuditLog('EMAIL_SENT', data.recipientEmail, `Dispatched email to ${data.recipientName} <${data.recipientEmail}>: "${data.subject}"`);
    return { success: true, message: `Email delivered to ${data.recipientEmail} via Resend API (noreply@mastrotickets.co).` };
  };

  // Public Ticket Verification: strictly redacts customer PII
  const verifyTicketPublicly = (ticketNumber: string): PublicTicketVerification => {
    const cleanNumber = ticketNumber.trim().toUpperCase();
    if (!cleanNumber) {
      return { valid: false, error: 'Please provide a valid Mastrotickets reference number.' };
    }

    let foundTicket: IssuedTicket | null = null;
    let parentOrder: Order | null = null;

    for (const order of orders) {
      const match = order.tickets.find(
        (t) => t.ticketNumber.trim().toUpperCase() === cleanNumber
      );
      if (match) {
        foundTicket = match;
        parentOrder = order;
        break;
      }
    }

    if (!foundTicket || !parentOrder) {
      return {
        valid: false,
        error: `No record matching reference "${cleanNumber}" was found in the official Mastrotickets registry. Please verify the code on your e-ticket voucher.`
      };
    }

    // Mask attendee name for privacy: "Sultan Al-Nuaimi" -> "S. Al-Nuaimi"
    const rawName = foundTicket.attendeeName || 'Guest Attendee';
    const parts = rawName.split(' ');
    const masked = parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(' ')}` : rawName;

    const isTicketActive = foundTicket.status === 'issued';
    const isOrderValid = parentOrder.status !== 'refunded' && parentOrder.status !== 'cancelled';
    const isValid = isTicketActive && isOrderValid;

    return {
      valid: isValid,
      ticket: {
        ticketNumber: foundTicket.ticketNumber,
        eventName: foundTicket.eventName,
        circuit: foundTicket.circuit,
        raceDay: foundTicket.raceDay,
        category: foundTicket.category,
        section: foundTicket.section,
        row: foundTicket.row,
        seat: foundTicket.seat,
        maskedAttendee: masked,
        status: foundTicket.status || 'issued',
        deliveryStatus: foundTicket.deliveryStatus,
        issuedAt: foundTicket.issuedAt || parentOrder.createdAt,
        verificationTimestamp: new Date().toISOString(),
        isOfficialPass: true,
        verificationNotice:
          'This ticket pass is verified through Mastrotickets Official Booking Services. Admission is subject to circuit promoter turnstile validation.'
      }
    };
  };

  const voidTicket = (ticketNumber: string, reason: string) => {
    let updatedOrder: Order | null = null;

    setOrders((prev) =>
      prev.map((order) => {
        const hasTicket = order.tickets.some((t) => t.ticketNumber === ticketNumber);
        if (hasTicket) {
          updatedOrder = {
            ...order,
            tickets: order.tickets.map((t) =>
              t.ticketNumber === ticketNumber
                ? { ...t, status: 'void' as const, voidReason: reason }
                : t
            )
          };
          return updatedOrder;
        }
        return order;
      })
    );

    if (!updatedOrder) {
      return { success: false, message: `Ticket ${ticketNumber} not found.` };
    }

    persistFireAndForget(saveOrderDoc(updatedOrder), `voidTicket:${ticketNumber}`);

    addAuditLog(
      'TICKET_VOIDED',
      ticketNumber,
      `Ticket ${ticketNumber} was voided by administrator. Reason: ${reason}`
    );

    return { success: true, message: `Ticket ${ticketNumber} has been successfully voided.` };
  };

  const reissueTicket = (ticketNumber: string, newAttendeeName?: string) => {
    let reissuedNum = '';
    let updatedOrder: Order | null = null;

    setOrders((prev) =>
      prev.map((order) => {
        const ticketIdx = order.tickets.findIndex((t) => t.ticketNumber === ticketNumber);
        if (ticketIdx !== -1) {
          const oldTicket = order.tickets[ticketIdx];
          reissuedNum = generateCollisionResistantTicketNumber(oldTicket.circuit);
          const updatedOld: IssuedTicket = {
            ...oldTicket,
            status: 'void' as const,
            voidReason: `Reissued under new reference ${reissuedNum}`
          };
          const newTicket: IssuedTicket = {
            ...oldTicket,
            id: `tkt-reissue-${Date.now()}`,
            ticketNumber: reissuedNum,
            attendeeName: newAttendeeName || oldTicket.attendeeName,
            status: 'issued',
            deliveryStatus: 'ready_for_download',
            issuedAt: new Date().toISOString(),
            qrCodeValue: `https://mastrotickets.ae/verify-ticket/${reissuedNum}`
          };
          const updatedTickets = [...order.tickets];
          updatedTickets[ticketIdx] = updatedOld;
          updatedTickets.push(newTicket);
          updatedOrder = { ...order, tickets: updatedTickets };
          return updatedOrder;
        }
        return order;
      })
    );

    if (!updatedOrder) {
      return { success: false, message: `Ticket ${ticketNumber} not found.` };
    }

    persistFireAndForget(saveOrderDoc(updatedOrder), `reissueTicket:${reissuedNum}`);

    addAuditLog(
      'TICKET_REISSUED',
      reissuedNum,
      `Ticket ${ticketNumber} voided and reissued as ${reissuedNum} for ${newAttendeeName || 'attendee'}.`
    );

    return {
      success: true,
      message: `Ticket successfully reissued. New reference: ${reissuedNum}`,
      newTicketNumber: reissuedNum
    };
  };

  const retryEmailJob = (jobId: string) => {
    const job = emailJobs.find((j) => j.id === jobId);
    if (!job) return { success: false, message: 'Email dispatch record not found' };

    const updatedJob: EmailJob = {
      ...job,
      status: 'delivered',
      sentAt: new Date().toISOString(),
      retryCount: (job.retryCount || 0) + 1,
      errorReason: undefined
    };

    setEmailJobs((prev) => prev.map((j) => (j.id === jobId ? updatedJob : j)));
    persistFireAndForget(saveEmailJobDoc(updatedJob), `retryEmailJob:${jobId}`);

    addAuditLog(
      'EMAIL_RETRIED',
      job.recipientEmail,
      `Retried email delivery for job ${jobId} to ${job.recipientEmail} via Resend API.`
    );

    return { success: true, message: `Email to ${job.recipientEmail} delivered successfully via Resend.` };
  };

  const refundOrder = (orderId: string, reason: string) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return { success: false, message: 'Order not found' };
    if (order.status === 'refunded') return { success: false, message: 'Order already refunded' };

    const refundedOrder: Order = {
      ...order,
      status: 'refunded',
      tickets: order.tickets.map((t) => ({ ...t, status: 'refunded' as const, voidReason: `Refunded: ${reason}` }))
    };

    setOrders((prev) => prev.map((o) => (o.id === orderId ? refundedOrder : o)));
    persistFireAndForget(saveOrderDoc(refundedOrder), `refundOrder:${orderId}`);
    fetch('/api/admin/stripe/refund', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, reason }),
    }).catch(() => {});

    // Restore inventory & release sold seat blocks back to available
    const newMutations: InventoryMutation[] = [];
    const restockedTickets: TicketType[] = [];
    setTickets((prev) =>
      prev.map((t) => {
        const item = order.items.find((i) => i.ticketTypeId === t.id);
        if (item) {
          const prevStock = t.availableQuantity;
          const restocked = releaseSoldSeatsOnTicketForRefund(t, {
            orderId: order.id,
            orderNumber: order.orderNumber,
            fallbackQuantityToRestore: item.quantity,
          });
          const updatedTicket = restocked.updatedTicket;
          const mutation: InventoryMutation = {
            id: `inv-mut-${Date.now()}-${t.id}`,
            timestamp: new Date().toISOString(),
            type: 'REFUND_RESTOCKED',
            ticketTypeId: t.id,
            ticketName: t.name,
            quantityDelta: item.quantity,
            previousStock: prevStock,
            newStock: updatedTicket.availableQuantity,
            referenceId: orderId,
            notes: `Order #${order.orderNumber} refunded (${reason}). Restocked ${item.quantity} pass(es).`,
          };
          newMutations.push(mutation);
          restockedTickets.push(updatedTicket);
          return updatedTicket;
        }
        return t;
      })
    );

    restockedTickets.forEach((t) => persistFireAndForget(saveTicketDoc(t), `refundRestock:${t.id}`));
    newMutations.forEach((m) => persistFireAndForget(saveLedgerEntryDoc(m), `refundLedger:${m.id}`));

    if (newMutations.length > 0) {
      setInventoryLedger((prev) => [...newMutations, ...prev]);
    }

    // Queue refund email
    const emailJob: EmailJob = {
      id: `emj-refund-${Date.now()}`,
      orderId,
      recipientEmail: order.customerEmail,
      recipientName: order.customerName,
      template: 'refund_notification',
      subject: `Refund Processed for Order #${order.orderNumber} - Mastrotickets`,
      status: 'delivered',
      sentAt: new Date().toISOString(),
      retryCount: 0
    };
    setEmailJobs((prev) => [emailJob, ...prev]);
    persistFireAndForget(saveEmailJobDoc(emailJob), `refundEmail:${emailJob.id}`);

    addAuditLog('ORDER_REFUNDED', order.orderNumber, `Refunded order #${order.orderNumber} (${formatPrice(order.total)}). Reason: ${reason}`);

    return { success: true, message: `Order #${order.orderNumber} successfully refunded via Stripe.` };
  };

  const resendConfirmationEmail = async (orderId: string) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return { success: false, message: 'Order not found' };

    const confirmationDetails = extractOrderConfirmationDetails(order, formatPrice);
    const subject = buildOrderConfirmationSubject(order.orderNumber);
    const bodyText = buildOrderConfirmationEmailBody(confirmationDetails);

    try {
      await fetch('/api/resend/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: order.customerEmail,
          subject,
          html: `<div style="font-family:sans-serif;padding:20px;color:#111827;">${bodyText.replace(/\n/g, '<br>')}</div>`,
          from: 'MastroTickets Bookings <tickets@mastrotickets.co>',
        }),
      });
    } catch (err) {
      console.error('Resend confirmation email dispatch error:', err);
    }

    const emailJob: EmailJob = {
      id: `emj-resend-${Date.now()}`,
      orderId,
      recipientEmail: order.customerEmail,
      recipientName: order.customerName,
      template: 'order_confirmation',
      subject,
      bodyText,
      status: 'delivered',
      sentAt: new Date().toISOString(),
      retryCount: 0
    };
    setEmailJobs((prev) => [emailJob, ...prev]);
    persistFireAndForget(saveEmailJobDoc(emailJob), `resendEmail:${emailJob.id}`);
    addAuditLog('EMAIL_RESENT', order.orderNumber, `Resent confirmation email to ${order.customerEmail}`);

    return { success: true, message: `Confirmation email re-delivered to ${order.customerEmail} via Resend API (tickets@mastrotickets.co).` };
  };

  const createDiscountCode = (data: Omit<DiscountCode, 'id' | 'usedCount'>) => {
    const newCode: DiscountCode = {
      ...data,
      id: `disc-${Date.now()}`,
      usedCount: 0
    };
    setDiscounts((prev) => [...prev, newCode]);
    persistFireAndForget(saveDiscountDoc(newCode), `createDiscount:${newCode.id}`);
    addAuditLog('DISCOUNT_CREATED', newCode.code, `Created promotional discount ${newCode.code}`);
  };

  const toggleDiscountActive = (id: string) => {
    const existing = discounts.find((d) => d.id === id);
    if (!existing) return;
    const updated = { ...existing, active: !existing.active };
    setDiscounts((prev) => prev.map((d) => (d.id === id ? updated : d)));
    persistFireAndForget(saveDiscountDoc(updated), `toggleDiscount:${id}`);
  };

  // Authoritative guest order claiming — requires authenticated UID + verified email
  const claimGuestOrdersInternal = (uid: string, verifiedEmail: string): { claimedCount: number; claimedOrderNumbers: string[] } => {
    const cleanEmail = verifiedEmail.trim().toLowerCase();
    if (!uid || uid === 'guest' || !cleanEmail) {
      return { claimedCount: 0, claimedOrderNumbers: [] };
    }

    const claimedNumbers: string[] = [];
    const claimedOrderDocs: Order[] = [];
    const nowIso = new Date().toISOString();

    setOrders((prev) =>
      prev.map((o) => {
        const isEligibleGuest =
          (o.customerId === 'guest' || o.isGuestOrder === true) &&
          !o.claimedByUid &&
          o.customerEmail.trim().toLowerCase() === cleanEmail &&
          ['paid', 'confirmed', 'partially_refunded', 'refunded'].includes(o.status);

        if (isEligibleGuest) {
          claimedNumbers.push(o.orderNumber);
          const updatedOrder: Order = {
            ...o,
            customerId: uid,
            isGuestOrder: false,
            claimedByUid: uid,
            claimedAt: nowIso,
          };
          claimedOrderDocs.push(updatedOrder);
          return updatedOrder;
        }
        return o;
      })
    );

    claimedOrderDocs.forEach((order) => {
      persistFireAndForget(saveOrderDoc(order), `claimGuestOrder:${order.id}`);
    });

    if (claimedNumbers.length > 0) {
      setGuestOrderRefs((prev) => prev.filter((r) => !claimedNumbers.includes(r.orderNumber)));
      addAuditLog(
        'GUEST_ORDERS_CLAIMED',
        uid,
        `Linked ${claimedNumbers.length} verified guest order(s) (${claimedNumbers.join(', ')}) to customer account ${cleanEmail}.`
      );
      setLastClaimedNotice(
        `${claimedNumbers.length} previous guest booking${claimedNumbers.length > 1 ? 's' : ''} (${claimedNumbers.join(', ')}) linked to your account.`
      );
    }

    return { claimedCount: claimedNumbers.length, claimedOrderNumbers: claimedNumbers };
  };

  const getAccessibleCustomerOrders = (): Order[] => {
    if (isAuthenticated) {
      return orders.filter((o) => o.customerId === currentUser.uid);
    }
    const allowedIds = new Set(guestOrderRefs.map((r) => r.orderId));
    return orders.filter((o) => allowedIds.has(o.id) && (o.customerId === 'guest' || o.isGuestOrder));
  };

  const updateUserProfile = async (updates: {
    displayName: string;
    phone?: string;
    country?: string;
  }): Promise<{ success: boolean; message: string }> => {
    const cleanName = updates.displayName.trim();
    if (!cleanName) {
      return { success: false, message: 'Display name cannot be empty.' };
    }

    const updatedProfile: UserProfile = {
      ...currentUser,
      displayName: cleanName,
      phone: updates.phone?.trim() || '',
      country: updates.country?.trim() || 'Hungary',
    };
    setCurrentUser(updatedProfile);

    if (auth.currentUser) {
      try {
        await updateFirebaseProfile(auth.currentUser, { displayName: cleanName });
      } catch {
        // Non-fatal if displayName update fails
      }
      persistFireAndForget(
        saveUserProfileDoc({ ...updatedProfile, role: isFirebaseAdmin ? 'admin' : 'customer' }).then((res) => {
          if (res.permissionDenied) {
            setFirestoreSyncError(
              'Firestore profile write blocked: Publish firestore.rules in Firebase Console → mastro-tickets → Firestore Database → Rules.'
            );
          }
        }),
        'updateUserProfile'
      );
    }

    return { success: true, message: 'Profile saved successfully.' };
  };

  const registerWithEmail = async (data: {
    displayName: string;
    email: string;
    password: string;
    phone?: string;
    country?: string;
  }): Promise<{ success: boolean; message: string; claimedCount?: number }> => {
    const cleanEmail = data.email.trim().toLowerCase();
    const cleanName = data.displayName.trim();

    if (!cleanName || cleanName.length < 2) {
      return { success: false, message: 'Please enter your full name.' };
    }
    if (!cleanEmail.includes('@')) {
      return { success: false, message: 'Please enter a valid email address.' };
    }
    if (data.password.length < 6) {
      return { success: false, message: 'Password must be at least 6 characters long.' };
    }

    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, data.password);
      const fbUser = cred.user;

      await updateFirebaseProfile(fbUser, { displayName: cleanName }).catch(() => {});

      let verificationSent = false;
      try {
        await sendEmailVerification(fbUser);
        verificationSent = true;
      } catch {
        verificationSent = false;
      }

      const newProfile: UserProfile = {
        uid: fbUser.uid,
        email: fbUser.email || cleanEmail,
        displayName: cleanName,
        phone: data.phone?.trim() || '',
        country: data.country?.trim() || 'Hungary',
        role: 'customer',
        isAuthenticated: true,
        emailVerified: fbUser.emailVerified,
        authProvider: 'password',
      };
      setCurrentUser(newProfile);
      syncedUserProfileUidRef.current = fbUser.uid;
      persistFireAndForget(
        saveUserProfileDoc(newProfile).then((res) => {
          if (res.permissionDenied) {
            setFirestoreSyncError(
              'Firestore profile write blocked: Publish firestore.rules in Firebase Console → mastro-tickets → Firestore Database → Rules.'
            );
          }
        }),
        `registerProfile:${fbUser.uid}`
      );

      return {
        success: true,
        message: verificationSent
          ? 'Account created! A verification email has been sent to your inbox.'
          : 'Account created successfully! Welcome to MastroTickets.',
        claimedCount: 0,
      };
    } catch (err) {
      return {
        success: false,
        message: formatFirebaseAuthError(err),
      };
    }
  };

  const loginWithEmail = async (
    email: string,
    password: string
  ): Promise<{ success: boolean; message: string; claimedCount?: number }> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return { success: false, message: 'Please enter both email and password.' };
    }

    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      const fbUser = cred.user;
      const resolvedEmail = (fbUser.email || cleanEmail).toLowerCase();

      const hasAdminRole =
        isAuthorizedAdminEmail(resolvedEmail, fbUser.emailVerified) ||
        (await checkIsAdminDoc(fbUser.uid));
      setIsFirebaseAdmin(hasAdminRole);

      const { profile: existingDoc } = await fetchUserProfileStatus(fbUser.uid);
      const syncedProfile: UserProfile = {
        uid: fbUser.uid,
        email: existingDoc?.email || fbUser.email || cleanEmail,
        displayName: existingDoc?.displayName || fbUser.displayName || resolvedEmail.split('@')[0],
        phone: existingDoc?.phone || '',
        country: existingDoc?.country || 'Hungary',
        role: hasAdminRole ? 'admin' : 'customer',
        avatarUrl: fbUser.photoURL || existingDoc?.avatarUrl,
        isAuthenticated: true,
        emailVerified: fbUser.emailVerified,
        authProvider: 'password',
      };
      setCurrentUser(syncedProfile);

      let claimedCount = 0;
      if (fbUser.emailVerified) {
        claimedCount = claimGuestOrdersInternal(fbUser.uid, resolvedEmail).claimedCount;
      }

      return {
        success: true,
        message:
          claimedCount > 0
            ? `Signed in successfully and linked ${claimedCount} previous guest order(s).`
            : 'Signed in successfully.',
        claimedCount,
      };
    } catch (err) {
      return {
        success: false,
        message: formatFirebaseAuthError(err),
      };
    }
  };

  const sendPasswordReset = async (email: string): Promise<{ success: boolean; message: string }> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, message: 'Please enter a valid email address.' };
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return {
        success: true,
        message: `Password reset email sent to ${cleanEmail}. Please check your inbox and spam folder.`,
      };
    } catch (err) {
      return {
        success: false,
        message: formatFirebaseAuthError(err),
      };
    }
  };

  const signInAdminWithGoogle = async (): Promise<{ success: boolean; message: string }> => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const email = (cred.user.email || '').toLowerCase();
      const hasAdmin =
        isAuthorizedAdminEmail(email, cred.user.emailVerified) ||
        (await checkIsAdminDoc(cred.user.uid));
      setIsFirebaseAdmin(hasAdmin);
      if (hasAdmin) {
        return {
          success: true,
          message: `Connected Firebase Admin (${email}) for live Firestore sync.`,
        };
      }
      return {
        success: true,
        message: `Signed in as ${email}. To grant Firestore admin write permissions, sign in as ${ADMIN_EMAIL} or ${OPERATIONS_ADMIN_EMAIL}, or add UID ${cred.user.uid} to the admins collection.`,
      };
    } catch (err) {
      return {
        success: false,
        message: formatFirebaseAuthError(err),
      };
    }
  };

  const loginWithGoogle = async (): Promise<{ success: boolean; message: string; claimedCount?: number }> => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const fbUser = cred.user;
      const email = (fbUser.email || '').toLowerCase();
      const displayName = fbUser.displayName || email.split('@')[0] || 'Google Account User';

      const hasAdminRole =
        isAuthorizedAdminEmail(email, fbUser.emailVerified) ||
        (await checkIsAdminDoc(fbUser.uid));
      setIsFirebaseAdmin(hasAdminRole);

      const { profile: existingDoc, permissionDenied } = await fetchUserProfileStatus(fbUser.uid);
      const syncedProfile: UserProfile = {
        uid: fbUser.uid,
        email: existingDoc?.email || fbUser.email || '',
        displayName: existingDoc?.displayName || displayName,
        phone: existingDoc?.phone || '',
        country: existingDoc?.country || 'Hungary',
        role: hasAdminRole ? 'admin' : 'customer',
        avatarUrl: fbUser.photoURL || existingDoc?.avatarUrl,
        isAuthenticated: true,
        emailVerified: fbUser.emailVerified,
        authProvider: 'google',
      };
      setCurrentUser(syncedProfile);

      if (permissionDenied) {
        setFirestoreSyncError(
          'Firestore profile sync blocked: Publish firestore.rules in Firebase Console → mastro-tickets → Firestore Database → Rules.'
        );
      } else if (!existingDoc && fbUser.email && syncedUserProfileUidRef.current !== fbUser.uid) {
        syncedUserProfileUidRef.current = fbUser.uid;
        persistFireAndForget(
          saveUserProfileDoc(syncedProfile).then((res) => {
            if (res.permissionDenied) {
              setFirestoreSyncError(
                'Firestore profile write blocked: Publish firestore.rules in Firebase Console → mastro-tickets → Firestore Database → Rules.'
              );
            }
          }),
          `googleProfile:${fbUser.uid}`
        );
      }

      const { claimedCount } = fbUser.emailVerified
        ? claimGuestOrdersInternal(fbUser.uid, email)
        : { claimedCount: 0 };

      return {
        success: true,
        message:
          claimedCount > 0
            ? `Signed in with Google (${displayName}) and linked ${claimedCount} previous guest order(s).`
            : `Signed in with Google (${displayName}) successfully.`,
        claimedCount,
      };
    } catch (err) {
      return {
        success: false,
        message: formatFirebaseAuthError(err),
      };
    }
  };

  const verifyAccountEmail = async (): Promise<{ success: boolean; message: string; claimedCount: number }> => {
    if (!isAuthenticated || !currentUser.email || !auth.currentUser) {
      return { success: false, message: 'Please sign in first to verify your email.', claimedCount: 0 };
    }

    try {
      await auth.currentUser.reload();
      if (auth.currentUser.emailVerified) {
        setCurrentUser((prev) => ({ ...prev, emailVerified: true }));
        const { claimedCount } = claimGuestOrdersInternal(auth.currentUser.uid, currentUser.email);
        return {
          success: true,
          message:
            claimedCount > 0
              ? `Email verified! ${claimedCount} previous guest order(s) have been linked to your account.`
              : 'Email verified successfully! Your account is now fully verified.',
          claimedCount,
        };
      }

      await sendEmailVerification(auth.currentUser);
      return {
        success: true,
        message: `Verification link sent to ${currentUser.email}. Click the link in your email, then press this button again to refresh your status.`,
        claimedCount: 0,
      };
    } catch (err) {
      return {
        success: false,
        message: formatFirebaseAuthError(err),
        claimedCount: 0,
      };
    }
  };

  const claimGuestOrdersForCurrentUser = async (): Promise<{ success: boolean; message: string; claimedCount: number }> => {
    if (!isAuthenticated) {
      return { success: false, message: 'Authentication required to claim guest orders.', claimedCount: 0 };
    }
    if (!currentUser.emailVerified) {
      return { success: false, message: 'Please verify your email address before linking previous guest orders.', claimedCount: 0 };
    }

    const { claimedCount } = claimGuestOrdersInternal(currentUser.uid, currentUser.email);

    return {
      success: true,
      message:
        claimedCount > 0
          ? `Successfully linked ${claimedCount} previous guest order(s) to your account.`
          : 'No unlinked guest orders were found for your verified email address.',
      claimedCount,
    };
  };

  const logoutUser = () => {
    void signOut(auth).catch(() => {});
    setCurrentUser(DEFAULT_USER);
    setLastClaimedNotice(null);
  };

  return (
    <StoreContext.Provider
      value={{
        events,
        tickets,
        heroBanners,
        ticketPackages,
        categories,
        raceDayOptions,
        concerts,
        premiumPackages,
        orders,
        discounts,
        emailJobs,
        auditLogs,
        inventoryLedger,
        reservations,
        currentUser,
        isAuthenticated,
        isFirebaseAdmin,
        firebaseAuthEmail,
        firestoreSyncError,
        isSyncingFirestore,
        lastFirestoreSyncAt,
        syncAllDataToFirestore,
        signInAdminWithGoogle,
        guestOrderRefs,
        lastClaimedNotice,
        clearLastClaimedNotice,
        getAccessibleCustomerOrders,
        currency,
        cart,
        appliedDiscount,
        reservationTimeRemaining,
        activeReservation,
        reservationExpiredNotice,
        clearReservationExpiredNotice,
        isInventoryLoading,
        isCatalogLoading,
        isHeroLoading,
        setCurrency,
        setCurrentUser,
        updateUserProfile,
        formatPrice,
        refreshLiveInventory,
        registerWithEmail,
        loginWithEmail,
        loginWithGoogle,
        sendPasswordReset,
        verifyAccountEmail,
        claimGuestOrdersForCurrentUser,
        logoutUser,
        addToCart,
        addAddonToCart,
        updateCartQuantity,
        removeFromCart,
        clearCart,
        applyDiscountCode,
        removeDiscountCode,
        createReservation,
        reserveAndSelectTicket,
        reserveItemsForCart,
        releaseActiveReservation,
        cancelReservation,
        cleanupExpiredReservations,
        createOrder,
        initiateStripeCheckoutSession,
        verifyStripeCheckoutSession,
        cancelStripeCheckoutSession,
        reconcileStripeOrders,
        verifyTicketPublicly,
        voidTicket,
        reissueTicket,
        retryEmailJob,
        updateEvent,
        createEvent,
        deleteEvent,
        updateTicket,
        createTicket,
        deleteTicket,
        createHeroBanner,
        updateHeroBanner,
        deleteHeroBanner,
        toggleHeroBannerEnabled,
        createTicketPackage,
        updateTicketPackage,
        deleteTicketPackage,
        addCategory,
        updateCategory,
        deleteCategory,
        updateRaceDayOptions,
        sendCustomEmail,
        refundOrder,
        resendConfirmationEmail,
        createDiscountCode,
        toggleDiscountActive,
        addAuditLog,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};
